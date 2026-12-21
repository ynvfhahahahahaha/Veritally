<script setup lang="ts">
/**
 * 商单详情页：
 * 1. 状态流转——状态机单步前进（洽谈→接单→审稿→发布→验收→回款）+ 取消分支；
 *    置换单无回款环节（验收即完成），付费/寄拍佣金单验收后可回款；
 *    回款/取消不可逆，走确认框；其余前进步骤直接执行
 * 2. 编辑——复用 OrderFormDialog，保存后刷新详情并做排他冲突预警
 * 3. 三个 Tab（样品管理/关联作品/收支台账）本期为占位：
 *    样品录入二期接入（洽谈态「添加样品」置灰届时实现）；
 *    作品绑定在 Content 模块开发后接入；收支台账在流水模块开发后接入（Transaction.orderId 已建好）
 */
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import dayjs from 'dayjs';
import {
  CONTENT_FORM_LABELS,
  ORDER_PLATFORM_LABELS,
  ORDER_STATUS_LABELS,
  ORDER_TYPE_LABELS,
  PRICE_TYPE_LABELS,
  SETTLEMENT_STATUS_LABELS,
  OrderStatus,
  OrderType,
} from '@constratra/shared';
import type { OrderDetail, OrderItem } from '@/api/orders';
import { orderApi } from '@/api/orders';
import OrderFormDialog from '@/components/orders/OrderFormDialog.vue';
import { findExclusiveConflicts } from '@/utils/exclusive';
import { getNextLabel, getNextStatus } from '@/utils/order-status';

const route = useRoute();
const router = useRouter();

const loading = ref(false);
const detail = ref<OrderDetail | null>(null);
const editVisible = ref(false);

/** 路由参数 id（route.params 可能是 string | string[]，取 string） */
const orderId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''));

const ORDER_TYPE_TAG: Record<OrderType, string> = {
  [OrderType.PAID]: 'success',
  [OrderType.EXCHANGE]: 'info',
  [OrderType.COMMISSION]: 'warning',
};

const ORDER_STATUS_TAG: Record<OrderStatus, string> = {
  [OrderStatus.NEGOTIATING]: 'info',
  [OrderStatus.ACCEPTED]: 'primary',
  [OrderStatus.REVIEWING]: 'warning',
  [OrderStatus.PUBLISHED]: 'success',
  [OrderStatus.VERIFIED]: 'primary',
  [OrderStatus.PAID_OFF]: 'success',
  [OrderStatus.CANCELED]: 'danger',
};

async function fetchDetail(): Promise<void> {
  loading.value = true;
  try {
    detail.value = await orderApi.detail(orderId.value);
  } catch (error) {
    ElMessage.error((error as Error).message);
  } finally {
    loading.value = false;
  }
}

onMounted(fetchDetail);

/**
 * 下一步目标状态与按钮文案：共用 utils/order-status.ts 的状态机
 * （列表页快捷流转与详情页流转按钮共用，保证状态机只有一处定义）
 */
const nextStatus = computed<OrderStatus | null>(() =>
  detail.value ? getNextStatus(detail.value.status, detail.value.orderType) : null,
);

const nextLabel = computed<string>(() =>
  detail.value ? getNextLabel(detail.value.status, detail.value.orderType) : '',
);

/** 取消分支：任意非终态可取消（置换单验收后即终态，不可取消） */
const canCancel = computed<boolean>(() => {
  if (!detail.value) return false;
  const status = detail.value.status;
  if (status === OrderStatus.PAID_OFF || status === OrderStatus.CANCELED) return false;
  if (status === OrderStatus.VERIFIED && detail.value.orderType === OrderType.EXCHANGE) {
    return false;
  }
  return true;
});

/** 回款确认弹窗里的实收金额校验：与后端 DTO 保持同一正则（整数最多 8 位、小数最多 2 位） */
const RECEIVED_AMOUNT_PATTERN = /^\d{1,8}(\.\d{1,2})?$/;

/**
 * 前进流转：回款不可逆需填「实收金额」（默认带出约定报价，可修改；必填并校验格式），
 * 确认后后端同时把 settlementStatus 置为「已结清」；其余单步直接执行
 */
async function handleAdvance(): Promise<void> {
  if (!detail.value || !nextStatus.value) return;
  let receivedAmount: string | undefined;
  if (nextStatus.value === OrderStatus.PAID_OFF) {
    try {
      const { value } = await ElMessageBox.prompt(
        '回款后商单完结，结算状态将自动置为「已结清」。请输入实收金额：',
        '回款确认',
        {
          confirmButtonText: '确定回款',
          cancelButtonText: '再等等',
          inputValue: detail.value.amount ?? '',
          inputPlaceholder: '实收金额',
          inputPattern: RECEIVED_AMOUNT_PATTERN,
          inputErrorMessage: '金额格式不正确（整数最多 8 位，小数最多 2 位）',
        },
      );
      receivedAmount = String(value).trim();
    } catch {
      return;
    }
  }
  try {
    detail.value = await orderApi.updateStatus(detail.value.id, nextStatus.value, receivedAmount);
    ElMessage.success(`已流转到「${ORDER_STATUS_LABELS[nextStatus.value]}」`);
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

/** 取消：保留记录但不可再流转，需确认 */
async function handleCancel(): Promise<void> {
  if (!detail.value) return;
  try {
    await ElMessageBox.confirm('取消后商单保留记录但不可再流转，确定取消？', '取消商单', {
      confirmButtonText: '确定取消',
      cancelButtonText: '再想想',
      type: 'warning',
    });
  } catch {
    return;
  }
  try {
    detail.value = await orderApi.updateStatus(detail.value.id, OrderStatus.CANCELED);
    ElMessage.success('商单已取消');
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

/** 编辑保存回调：刷新详情 + 排他冲突预警（与列表页同一套匹配逻辑） */
async function onSaved(saved: OrderItem): Promise<void> {
  detail.value = await orderApi.detail(saved.id);
  // 不带分页参数 → 后端返回全量
  const result = await orderApi.list();
  const conflicts = findExclusiveConflicts(saved, result.items);
  if (conflicts.length === 0) return;
  const lines = conflicts.map(
    (order) =>
      `${order.brandName}（${order.exclusiveStart ? dayjs(order.exclusiveStart).format('YYYY-MM-DD') : ''} ~ ${order.exclusiveEnd ? dayjs(order.exclusiveEnd).format('YYYY-MM-DD') : ''}）`,
  );
  await ElMessageBox.alert(
    `以下商单与本次排他时间重叠，请确认是否为竞品冲突：\n\n${lines.join('\n')}`,
    '排他冲突提醒',
    { confirmButtonText: '知道了', type: 'warning' },
  );
}

/**
 * 返回上一级：优先浏览器后退（能回到进入详情前的页面，如日历视图），
 * 直接输入 URL 等没有上一级历史时才回商单列表页。
 * 注意：vue-router 5.4 没有 canGoBack()，用 history.state.back 判断上一级是否存在。
 */
function goBack(): void {
  const prev = router.options.history.state.back;
  if (prev) {
    router.back();
  } else {
    void router.replace({ name: 'orders' });
  }
}

async function handleDelete(): Promise<void> {
  if (!detail.value) return;
  try {
    await ElMessageBox.confirm(
      `确定删除商单「${detail.value.brandName}」？删除后不再在列表与统计中显示（软删除，数据保留，可联系恢复）。`,
      '删除确认',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
    );
  } catch {
    return;
  }
  try {
    await orderApi.remove(detail.value.id);
    ElMessage.success('商单已删除');
    goBack();
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

/** 排他信息文案：未开启显示「否」，开启显示起止区间 */
const exclusiveText = computed<string>(() => {
  const order = detail.value;
  if (!order || !order.isExclusive) return '否';
  const start = order.exclusiveStart ? dayjs(order.exclusiveStart).format('YYYY-MM-DD') : '—';
  const end = order.exclusiveEnd ? dayjs(order.exclusiveEnd).format('YYYY-MM-DD') : '—';
  return `是（${start} ~ ${end}）`;
});

/** 约定报价文案：置换单恒为 null 显示「—」 */
const amountText = computed<string>(() => {
  const order = detail.value;
  if (!order || order.amount === null || order.orderType === OrderType.EXCHANGE) return '—';
  return `¥${Number(order.amount).toFixed(2)}`;
});

/** 实收金额文案：仅回款时填写，未回款为 null 显示「—」 */
const receivedAmountText = computed<string>(() => {
  const order = detail.value;
  if (!order || order.receivedAmount === null) return '—';
  return `¥${Number(order.receivedAmount).toFixed(2)}`;
});

/** 平台文案：多选枚举转中文，顿号连接 */
const platformsText = computed<string>(() => {
  const order = detail.value;
  if (!order || order.platform.length === 0) return '—';
  return order.platform
    .map((platform) => ORDER_PLATFORM_LABELS[platform as keyof typeof ORDER_PLATFORM_LABELS])
    .join('、');
});
</script>

<template>
  <el-card v-loading="loading" shadow="never" class="page-card">
    <template #header>
      <div class="detail-header">
        <div class="header-left">
          <el-button link type="primary" @click="goBack">
            ← 返回
          </el-button>
          <template v-if="detail">
            <span class="brand-name">{{ detail.brandName }}</span>
            <el-tag :type="ORDER_TYPE_TAG[detail.orderType]">
              {{ ORDER_TYPE_LABELS[detail.orderType] }}
            </el-tag>
            <el-tag :type="ORDER_STATUS_TAG[detail.status]">
              {{ ORDER_STATUS_LABELS[detail.status] }}
            </el-tag>
          </template>
        </div>
        <div v-if="detail" class="header-actions">
          <el-button v-if="nextStatus" type="primary" @click="handleAdvance">
            {{ nextLabel }}
          </el-button>
          <el-button v-if="canCancel" type="danger" plain @click="handleCancel">取消商单</el-button>
          <el-button @click="editVisible = true">编辑</el-button>
          <el-button type="danger" plain @click="handleDelete">删除</el-button>
        </div>
      </div>
    </template>

    <template v-if="detail">
      <!-- 商单基础信息展示（附件/流水等字段随对应模块接入） -->
      <el-descriptions :column="2" border class="detail-info">
        <el-descriptions-item label="商单名">{{ detail.name || '—' }}</el-descriptions-item>
        <el-descriptions-item label="商单单号">{{ detail.orderNo || '—' }}</el-descriptions-item>
        <el-descriptions-item label="发布平台">{{ platformsText }}</el-descriptions-item>
        <el-descriptions-item label="约定报价">{{ amountText }}</el-descriptions-item>
        <el-descriptions-item label="实收金额">{{ receivedAmountText }}</el-descriptions-item>
        <el-descriptions-item label="报价类型">
          {{ detail.priceType ? PRICE_TYPE_LABELS[detail.priceType as keyof typeof PRICE_TYPE_LABELS] : '—' }}
        </el-descriptions-item>
        <el-descriptions-item label="内容形式">
          {{ detail.contentForm ? CONTENT_FORM_LABELS[detail.contentForm as keyof typeof CONTENT_FORM_LABELS] : '—' }}
        </el-descriptions-item>
        <el-descriptions-item label="交付截止">
          {{ detail.deliveryDeadline ? dayjs(detail.deliveryDeadline).format('YYYY-MM-DD') : '—' }}
        </el-descriptions-item>
        <el-descriptions-item label="结算状态">
          {{ SETTLEMENT_STATUS_LABELS[detail.settlementStatus as keyof typeof SETTLEMENT_STATUS_LABELS] }}
        </el-descriptions-item>
        <el-descriptions-item label="排他">{{ exclusiveText }}</el-descriptions-item>
        <el-descriptions-item label="自定义标签">
          {{ detail.tags.length > 0 ? detail.tags.join('、') : '—' }}
        </el-descriptions-item>
        <el-descriptions-item label="对接人">{{ detail.contact || '—' }}</el-descriptions-item>
        <el-descriptions-item label="Brief">{{ detail.brief || '—' }}</el-descriptions-item>
        <el-descriptions-item label="备注" :span="2">
          {{ detail.remark || '—' }}
        </el-descriptions-item>
      </el-descriptions>

      <!-- 三个 Tab 本期为占位，样品/作品/流水随对应模块分期接入 -->
      <el-tabs class="detail-tabs">
        <el-tab-pane label="样品管理">
          <el-empty description="样品录入二期接入（商单接单后可在此添加样品）" />
        </el-tab-pane>
        <el-tab-pane label="关联作品">
          <el-empty description="作品绑定在笔记模块开发后接入" />
        </el-tab-pane>
        <el-tab-pane label="收支台账">
          <el-empty description="流水挂商单在流水模块开发后接入" />
        </el-tab-pane>
      </el-tabs>
    </template>

    <OrderFormDialog v-model="editVisible" :order="detail" @saved="onSaved" />
  </el-card>
</template>

<style scoped>
.detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.brand-name {
  font-size: calc(17px * var(--app-ui-scale));
  font-weight: 600;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.detail-info {
  margin-bottom: 16px;
}

.detail-tabs {
  margin-top: 4px;
}
</style>

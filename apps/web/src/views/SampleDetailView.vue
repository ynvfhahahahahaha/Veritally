<script setup lang="ts">
/**
 * 样品详情页（镜像 OrderDetailView 的卡片结构，字段按样品模型简化）：
 * 1. 基础信息 descriptions：样品字段 + 所属商单（只读展示，改绑走编辑弹窗）
 * 2. 状态流转——与列表页同一状态机（utils/sample-status.ts），多分支：
 *    确认收货 / 已出片 / 寄回 / 自留；寄回弹窗可填寄回单号（选填），寄回时间缺省后端取当前时间
 * 3. 编辑——复用 SampleFormDialog，保存后刷新详情
 * 4. 删除——软删除，删除后返回上一级
 * 5. 列表页点击表格任意行进入本页（操作列按钮 @click.stop 不触发行点击）
 */
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import dayjs from 'dayjs';
import { SAMPLE_STATUS_LABELS, SampleStatus } from '@constratra/shared';
import type { SampleItem } from '@/api/samples';
import { samplesApi } from '@/api/samples';
import SampleFormDialog from '@/components/samples/SampleFormDialog.vue';
import { getAdvanceLabel, getNextStatuses } from '@/utils/sample-status';

const route = useRoute();
const router = useRouter();

const loading = ref(false);
const detail = ref<SampleItem | null>(null);
const editVisible = ref(false);

/** 路由参数 id（route.params 可能是 string | string[]，取 string） */
const sampleId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''));

/** 样品状态 tag 颜色：待收货灰 / 已收货蓝 / 已出片橙 / 已退回绿 / 自留灰（与列表页一致） */
const SAMPLE_STATUS_TAG: Record<SampleStatus, string> = {
  [SampleStatus.PENDING]: 'info',
  [SampleStatus.RECEIVED]: 'primary',
  [SampleStatus.PRODUCED]: 'warning',
  [SampleStatus.RETURNED]: 'success',
  [SampleStatus.KEPT]: 'info',
};

/** 下一步可选状态列表（终态为空数组，模板据此隐藏流转按钮）；与列表页共用同一状态机 */
const nextStatuses = computed<SampleStatus[]>(() =>
  detail.value ? getNextStatuses(detail.value.status) : [],
);

/** 所属商单文案：品牌方 + 商单名（与列表页/弹窗选项展示口径一致） */
const orderText = computed<string>(() => {
  const sample = detail.value;
  if (!sample) return '—';
  return sample.order.name
    ? `${sample.order.brandName}（${sample.order.name}）`
    : sample.order.brandName;
});

async function fetchDetail(): Promise<void> {
  loading.value = true;
  try {
    detail.value = await samplesApi.detail(sampleId.value);
  } catch (error) {
    ElMessage.error((error as Error).message);
  } finally {
    loading.value = false;
  }
}

onMounted(fetchDetail);

/**
 * 状态流转：与列表页快捷流转逻辑一致，按传入的目标状态执行。
 * 流转到寄回(RETURNED) 时弹输入框填「寄回快递单号」（选填，留空直接寄回），
 * 寄回时间缺省由后端取当前时间；其余单步（确认收货/已出片/自留）直接执行。
 */
async function handleAdvance(next: SampleStatus): Promise<void> {
  if (!detail.value) return;
  let returnTrackingNo: string | undefined;
  if (next === SampleStatus.RETURNED) {
    try {
      const { value } = await ElMessageBox.prompt(
        '寄回后样品状态变为「已退回」。可填写寄回快递单号作为凭证（选填）：',
        '寄回确认',
        {
          confirmButtonText: '确认寄回',
          cancelButtonText: '再等等',
          inputPlaceholder: '寄回快递单号（选填）',
          inputValidator: (input) =>
            input.trim().length <= 100 || '寄回单号长度不能超过 100 个字符',
        },
      );
      returnTrackingNo = String(value).trim() || undefined;
    } catch {
      return;
    }
  }
  try {
    detail.value = await samplesApi.updateStatus(
      detail.value.id,
      next,
      undefined,
      returnTrackingNo,
    );
    ElMessage.success(`已流转到「${SAMPLE_STATUS_LABELS[next]}」`);
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

/** 编辑保存回调：刷新详情 */
async function onSaved(saved: SampleItem): Promise<void> {
  detail.value = await samplesApi.detail(saved.id);
}

/** 删除样品（软删除）：确认 → 调接口 → 返回上一级 */
async function handleDelete(): Promise<void> {
  if (!detail.value) return;
  try {
    await ElMessageBox.confirm(
      `确定删除样品「${detail.value.sampleName}」？删除后不再在列表与统计中显示（软删除，数据保留，可联系恢复）。`,
      '删除确认',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
    );
  } catch {
    return;
  }
  try {
    await samplesApi.remove(detail.value.id);
    ElMessage.success('样品已删除');
    goBack();
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

/**
 * 返回上一级：优先浏览器后退（能回到进入详情前的页面），
 * 直接输入 URL 等没有上一级历史时才回样品列表页。
 * 注意：vue-router 5.4 没有 canGoBack()，用 history.state.back 判断上一级是否存在（与商单详情页一致）。
 */
function goBack(): void {
  const prev = router.options.history.state.back;
  if (prev) {
    router.back();
  } else {
    void router.replace({ name: 'samples' });
  }
}

/** 金额展示：Decimal 序列化字符串 → 两位小数；null 显示「—」 */
function formatMoney(amount: string | null): string {
  if (amount === null || amount === '') return '—';
  return `¥${Number(amount).toFixed(2)}`;
}

/** ISO → YYYY-MM-DD（存储为 UTC 零点，东八区展示仍是同一天） */
function formatDay(iso: string | null): string {
  return iso ? dayjs(iso).format('YYYY-MM-DD') : '—';
}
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
            <span class="sample-name">{{ detail.sampleName }}</span>
            <el-tag :type="SAMPLE_STATUS_TAG[detail.status]">
              {{ SAMPLE_STATUS_LABELS[detail.status] }}
            </el-tag>
            <el-tag :type="detail.needReturn ? 'warning' : 'info'">
              {{ detail.needReturn ? '需寄回' : '不需寄回' }}
            </el-tag>
          </template>
        </div>
        <div v-if="detail" class="header-actions">
          <!-- 流转按钮：按状态机展示下一步动作（多分支），终态不显示 -->
          <el-button v-for="next in nextStatuses" :key="next" type="primary" @click="handleAdvance(next)">
            {{ getAdvanceLabel(next) }}
          </el-button>
          <el-button @click="editVisible = true">编辑</el-button>
          <el-button type="danger" plain @click="handleDelete">删除</el-button>
        </div>
      </div>
    </template>

    <template v-if="detail">
      <!-- 样品基础信息（寄回时间/寄回单号由「寄回」流转动作写入，不在编辑弹窗维护） -->
      <el-descriptions :column="2" border class="detail-info">
        <el-descriptions-item label="样品名称">{{ detail.sampleName }}</el-descriptions-item>
        <el-descriptions-item label="所属商单">{{ orderText }}</el-descriptions-item>
        <el-descriptions-item label="样品价值">{{ formatMoney(detail.estimateCost) }}</el-descriptions-item>
        <el-descriptions-item label="是否需寄回">{{ detail.needReturn ? '需寄回' : '不需寄回' }}</el-descriptions-item>
        <el-descriptions-item label="寄出时间">{{ formatDay(detail.sendTime) }}</el-descriptions-item>
        <el-descriptions-item label="收货快递单号">{{ detail.trackingNo || '—' }}</el-descriptions-item>
        <el-descriptions-item label="收到时间">{{ formatDay(detail.receiveTime) }}</el-descriptions-item>
        <el-descriptions-item label="寄回时间">{{ formatDay(detail.returnTime) }}</el-descriptions-item>
        <el-descriptions-item label="寄回快递单号">{{ detail.returnTrackingNo || '—' }}</el-descriptions-item>
        <el-descriptions-item label="履约要求" :span="2">
          {{ detail.requirement || '—' }}
        </el-descriptions-item>
        <el-descriptions-item label="备注" :span="2">
          {{ detail.remark || '—' }}
        </el-descriptions-item>
      </el-descriptions>
    </template>

    <SampleFormDialog v-model="editVisible" :sample="detail" @saved="onSaved" />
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

.sample-name {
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
</style>

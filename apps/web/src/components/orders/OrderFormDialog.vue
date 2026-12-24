<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import dayjs from 'dayjs';
import {
  CONTENT_FORM_LABELS,
  ORDER_PLATFORM_LABELS,
  ORDER_TYPE_LABELS,
  PRICE_TYPE_LABELS,
  SETTLEMENT_STATUS_LABELS,
  ContentForm,
  OrderPlatform,
  OrderType,
  PriceType,
  SettlementStatus,
} from '@constratra/shared';
import type { OrderItem, OrderPayload } from '@/api/orders';
import { orderApi } from '@/api/orders';

const props = defineProps<{
  modelValue: boolean;
  order: OrderItem | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved', order: OrderItem, isEdit: boolean): void;
}>();

interface FormState {
  brandName: string;
  /** 商单名称（选填，与品牌方名称区分） */
  name: string;
  orderNo: string;
  orderType: OrderType;
  amount: string;
  /** 实收金额（选填）：已到账金额（如部分结算先收的定金） */
  receivedAmount: string;
  priceType: PriceType | '';
  contentForm: ContentForm | '';
  platforms: OrderPlatform[];
  deliveryDeadline: string;
  isExclusive: boolean;
  /** 排他时间区间（一体化 range 选择器）：[起始, 结束]（YYYY-MM-DD），未选为 null */
  exclusiveRange: [string, string] | null;
  /** 对接人（名字+微信合一，如「小李（微信：xl123）」） */
  contact: string;
  settlementStatus: SettlementStatus;
  tags: string[];
  brief: string;
  remark: string;
}

const formRef = ref<FormInstance>();
const saving = ref(false);

const form = reactive<FormState>({
  brandName: '',
  name: '',
  orderNo: '',
  orderType: OrderType.PAID,
  amount: '',
  receivedAmount: '',
  // 报价类型/内容形式用空串表示未选，提交时不传（后端置 null 或保持原值）
  priceType: '',
  contentForm: '',
  platforms: [],
  deliveryDeadline: '',
  isExclusive: false,
  exclusiveRange: null,
  contact: '',
  settlementStatus: SettlementStatus.UNSETTLED,
  tags: [],
  brief: '',
  remark: '',
});

const rules: FormRules<FormState> = {
  brandName: [
    { required: true, message: '请输入品牌名称', trigger: 'blur' },
    { max: 50, message: '品牌名称长度不能超过 50 个字符', trigger: 'blur' },
  ],
  platforms: [
    { required: true, type: 'array', min: 1, message: '请至少选择一个发布平台', trigger: 'change' },
  ],
  amount: [{ pattern: /^\d{1,8}(\.\d{1,2})?$/, message: '金额格式不正确（整数部分最多 8 位；小数最多 2 位）', trigger: 'blur' }],
  receivedAmount: [{ pattern: /^\d{1,8}(\.\d{1,2})?$/, message: '实收金额格式不正确（整数部分最多 8 位；小数最多 2 位）', trigger: 'blur' }],
  exclusiveRange: [
    {
      required: true,
      trigger: 'change',
      // 一体 range 选择器：必须两端都选且结束晚于起始（与后端 validateExclusiveRange 规则一致）
      validator: (_rule, value, callback) => {
        const range = value as [string, string] | null;
        if (!range || !range[0] || !range[1]) {
          callback(new Error('开启排他后需选择排他时间范围'));
          return;
        }
        if (range[0] >= range[1]) {
          callback(new Error('排他结束日期需晚于起始日期'));
          return;
        }
        callback();
      },
    },
  ],
};

const typeOptions = Object.values(OrderType).map((value) => ({
  value,
  label: ORDER_TYPE_LABELS[value],
}));

const platformOptions = Object.values(OrderPlatform).map((value) => ({
  value,
  label: ORDER_PLATFORM_LABELS[value],
}));

/** 结算状态选项（默认未结算，独立于商单流程状态） */
const settlementOptions = Object.values(SettlementStatus).map((value) => ({
  value,
  label: SETTLEMENT_STATUS_LABELS[value],
}));

const contentFormOptions = Object.values(ContentForm).map((value) => ({
  value,
  label: CONTENT_FORM_LABELS[value],
}));

const priceTypeOptions = Object.values(PriceType).map((value) => ({
  value,
  label: PRICE_TYPE_LABELS[value],
}));

/** 日期 YYYY-MM-DD → 当日 UTC 零点 ISO（约定：存 UTC，展示东八区） */
function toUtcDay(date: string): string {
  return dayjs(date).startOf('day').toISOString();
}

function toDayString(iso: string | null): string {
  return iso ? dayjs(iso).format('YYYY-MM-DD') : '';
}

// 打开弹窗时按 order 回填（编辑）或重置（新建）
watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return;
    const order = props.order;
    form.brandName = order?.brandName ?? '';
    form.name = order?.name ?? '';
    form.orderNo = order?.orderNo ?? '';
    form.orderType = order?.orderType ?? OrderType.PAID;
    form.amount = order?.amount ?? '';
    form.receivedAmount = order?.receivedAmount ?? '';
    form.priceType = order?.priceType ?? '';
    form.contentForm = order?.contentForm ?? '';
    form.platforms = order ? [...order.platform] : [];
    form.deliveryDeadline = toDayString(order?.deliveryDeadline ?? null);
    form.isExclusive = order?.isExclusive ?? false;
    // 排他起止回填为一体化区间：两端都有值才回填，否则置空
    form.exclusiveRange =
      order?.exclusiveStart && order?.exclusiveEnd
        ? [toDayString(order.exclusiveStart), toDayString(order.exclusiveEnd)]
        : null;
    form.contact = order?.contact ?? '';
    form.settlementStatus = order?.settlementStatus ?? SettlementStatus.UNSETTLED;
    form.tags = order ? [...order.tags] : [];
    form.brief = order?.brief ?? '';
    form.remark = order?.remark ?? '';
    // 清除校验结果，红色报错文字、校验失败的状态标记都会清掉；不会清空表单输入内容
    formRef.value?.clearValidate();
  },
);

async function handleSubmit(): Promise<void> {
  // 校验表单
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }
  // 校验通过，开始保存
  saving.value = true;
  try {
    const payload: OrderPayload = {
      brandName: form.brandName,
      name: form.name || undefined,
      orderNo: form.orderNo || undefined,
      contact: form.contact || undefined,
      platforms: form.platforms,
      brief: form.brief || undefined,
      amount: form.orderType === OrderType.EXCHANGE ? undefined : form.amount || undefined,
      receivedAmount:
        form.orderType === OrderType.EXCHANGE ? undefined : form.receivedAmount || undefined,
      orderType: form.orderType,
      settlementStatus: form.settlementStatus,
      contentForm: form.contentForm || undefined,
      priceType:
        form.orderType === OrderType.EXCHANGE ? undefined : form.priceType || undefined,
      tags: form.tags,
      deliveryDeadline: form.deliveryDeadline ? toUtcDay(form.deliveryDeadline) : undefined,
      isExclusive: form.isExclusive,
      exclusiveStart:
        form.isExclusive && form.exclusiveRange ? toUtcDay(form.exclusiveRange[0]) : undefined,
      exclusiveEnd:
        form.isExclusive && form.exclusiveRange ? toUtcDay(form.exclusiveRange[1]) : undefined,
      remark: form.remark || undefined,
    };
    const saved = props.order
      ? await orderApi.update(props.order.id, payload)
      : await orderApi.create(payload);
    ElMessage.success(props.order ? '商单已更新' : '商单已创建');
    // 保存成功后，触发 saved 事件
    emit('saved', saved, Boolean(props.order));
    // 关闭弹窗
    emit('update:modelValue', false);
  } catch (error) {
    ElMessage.error((error as Error).message);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <el-dialog :model-value="modelValue" :title="order ? '编辑商单' : '新建商单'" width="760px" destroy-on-close
    @update:model-value="emit('update:modelValue', $event)">
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
      <!-- 品牌方名称（必填）与商单名称（选填）并排 -->
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="品牌名称" prop="brandName">
            <el-input v-model="form.brandName" placeholder="请输入品牌方名称" maxlength="50" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="商单名称" prop="name">
            <el-input v-model="form.name" placeholder="选填，商单 / 项目名称" maxlength="50" />
          </el-form-item>
        </el-col>
      </el-row>

      <el-form-item label="商单单号" prop="orderNo">
        <el-input v-model="form.orderNo" placeholder="如品牌方 PO 单号" maxlength="50" />
      </el-form-item>

      <el-form-item label="合作类型" prop="orderType">
        <el-select v-model="form.orderType" class="full-width">
          <el-option v-for="opt in typeOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
        </el-select>
      </el-form-item>

      <!-- 约定报价 + 实收金额并排（非置换单）：实收金额选填，部分结算时可先填已收到的定金 -->
      <el-row v-if="form.orderType !== OrderType.EXCHANGE" :gutter="12">
        <el-col :span="12">
          <el-form-item label="约定报价" prop="amount">
            <el-input v-model="form.amount" placeholder="预报价金额（非实际流水）" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="实收金额" prop="receivedAmount">
            <el-input v-model="form.receivedAmount" placeholder="选填，已收款金额（如定金）" />
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item v-else label="约定报价">
        <div class="form-tip">置换单金额记在样品价值，商单不填金额</div>
      </el-form-item>

      <!-- 报价类型 + 内容形式并排；置换单不填报价类型（隐藏后内容形式占满整行） -->
      <el-row :gutter="12">
        <el-col v-if="form.orderType !== OrderType.EXCHANGE" :span="12">
          <el-form-item label="报价类型" prop="priceType">
            <el-select v-model="form.priceType" class="full-width" clearable placeholder="计费方式">
              <el-option v-for="opt in priceTypeOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="form.orderType !== OrderType.EXCHANGE ? 12 : 24">
          <el-form-item label="内容形式" prop="contentForm">
            <el-select v-model="form.contentForm" class="full-width" clearable placeholder="交付内容形态">
              <el-option v-for="opt in contentFormOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
        </el-col>
      </el-row>

      <el-form-item label="发布平台" prop="platforms">
        <el-select v-model="form.platforms" multiple class="full-width" placeholder="可多选">
          <el-option v-for="opt in platformOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
        </el-select>
      </el-form-item>

      <el-form-item label="交付截止" prop="deliveryDeadline">
        <el-date-picker v-model="form.deliveryDeadline" type="date" value-format="YYYY-MM-DD" placeholder="出片截止日期"
          class="full-width" />
      </el-form-item>

      <el-form-item label="排他">
        <el-switch v-model="form.isExclusive" />
      </el-form-item>

      <!-- 排他时间：一体化日期范围选择器（一个控件选起止），比两个单日期框省一行 -->
      <el-form-item v-if="form.isExclusive" label="排他时间" prop="exclusiveRange">
        <el-date-picker v-model="form.exclusiveRange" type="daterange" value-format="YYYY-MM-DD" range-separator="至"
          start-placeholder="排他起始" end-placeholder="排他结束" class="full-width" />
      </el-form-item>

      <el-form-item label="对接人" prop="contact">
        <el-input v-model="form.contact" placeholder="如：小李（微信：xl123）" maxlength="100" />
      </el-form-item>

      <!-- 结算状态 + 自定义标签并排；标签可输入回车自建 -->
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="结算状态" prop="settlementStatus">
            <el-select v-model="form.settlementStatus" class="full-width">
              <el-option v-for="opt in settlementOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="自定义标签" prop="tags">
            <el-select v-model="form.tags" multiple filterable allow-create default-first-option class="full-width"
              placeholder="输入后回车创建" />
          </el-form-item>
        </el-col>
      </el-row>

      <el-form-item label="Brief（拍摄需求）">
        <el-input v-model="form.brief" type="textarea" :rows="3" maxlength="2000" show-word-limit
          placeholder="品牌拍摄需求文案" />
      </el-form-item>

      <el-form-item label="备注">
        <el-input v-model="form.remark" type="textarea" :rows="2" maxlength="500" show-word-limit />
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="saving" @click="handleSubmit">保存</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.full-width {
  width: 100%;
}

.form-tip {
  font-size: calc(13px * var(--app-ui-scale));
  color: var(--app-text-secondary);
}
</style>

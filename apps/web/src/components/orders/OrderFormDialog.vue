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
  orderNo: string;
  bloggerName: string;
  orderType: OrderType;
  amount: string;
  priceType: PriceType | '';
  contentForm: ContentForm | '';
  platforms: OrderPlatform[];
  deliveryDeadline: string;
  isExclusive: boolean;
  exclusiveStart: string;
  exclusiveEnd: string;
  contactName: string;
  contactWechat: string;
  settlementStatus: SettlementStatus;
  tags: string[];
  brief: string;
  remark: string;
}

const formRef = ref<FormInstance>();
const saving = ref(false);

const form = reactive<FormState>({
  brandName: '',
  orderNo: '',
  bloggerName: '',
  orderType: OrderType.PAID,
  amount: '',
  // 报价类型/内容形式用空串表示未选，提交时不传（后端置 null 或保持原值）
  priceType: '',
  contentForm: '',
  platforms: [],
  deliveryDeadline: '',
  isExclusive: false,
  exclusiveStart: '',
  exclusiveEnd: '',
  contactName: '',
  contactWechat: '',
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
  exclusiveStart: [{ required: true, message: '开启排他后需填写排他起始时间', trigger: 'change' }],
  exclusiveEnd: [{ required: true, message: '开启排他后需填写排他结束时间', trigger: 'change' }],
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
    form.orderNo = order?.orderNo ?? '';
    form.bloggerName = order?.bloggerName ?? '';
    form.orderType = order?.orderType ?? OrderType.PAID;
    form.amount = order?.amount ?? '';
    form.priceType = order?.priceType ?? '';
    form.contentForm = order?.contentForm ?? '';
    form.platforms = order ? [...order.platform] : [];
    form.deliveryDeadline = toDayString(order?.deliveryDeadline ?? null);
    form.isExclusive = order?.isExclusive ?? false;
    form.exclusiveStart = toDayString(order?.exclusiveStart ?? null);
    form.exclusiveEnd = toDayString(order?.exclusiveEnd ?? null);
    form.contactName = order?.contactName ?? '';
    form.contactWechat = order?.contactWechat ?? '';
    form.settlementStatus = order?.settlementStatus ?? SettlementStatus.UNSETTLED;
    form.tags = order ? [...order.tags] : [];
    form.brief = order?.brief ?? '';
    form.remark = order?.remark ?? '';
    formRef.value?.clearValidate();
  },
);

async function handleSubmit(): Promise<void> {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }
  saving.value = true;
  try {
    const payload: OrderPayload = {
      brandName: form.brandName,
      orderNo: form.orderNo || undefined,
      bloggerName: form.bloggerName || undefined,
      contactName: form.contactName || undefined,
      contactWechat: form.contactWechat || undefined,
      platforms: form.platforms,
      brief: form.brief || undefined,
      amount: form.orderType === OrderType.EXCHANGE ? undefined : form.amount || undefined,
      orderType: form.orderType,
      settlementStatus: form.settlementStatus,
      contentForm: form.contentForm || undefined,
      priceType:
        form.orderType === OrderType.EXCHANGE ? undefined : form.priceType || undefined,
      tags: form.tags,
      deliveryDeadline: form.deliveryDeadline ? toUtcDay(form.deliveryDeadline) : undefined,
      isExclusive: form.isExclusive,
      exclusiveStart:
        form.isExclusive && form.exclusiveStart ? toUtcDay(form.exclusiveStart) : undefined,
      exclusiveEnd: form.isExclusive && form.exclusiveEnd ? toUtcDay(form.exclusiveEnd) : undefined,
      remark: form.remark || undefined,
    };
    const saved = props.order
      ? await orderApi.update(props.order.id, payload)
      : await orderApi.create(payload);
    ElMessage.success(props.order ? '商单已更新' : '商单已创建');
    emit('saved', saved, Boolean(props.order));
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
      <el-form-item label="品牌名称" prop="brandName">
        <el-input v-model="form.brandName" placeholder="品牌方名称" maxlength="50" />
      </el-form-item>

      <!-- 标识类新字段：单号/接单博主并排（接单博主 = 执行博主，区别于下方对接人） -->
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="商单单号" prop="orderNo">
            <el-input v-model="form.orderNo" placeholder="如品牌方 PO 单号" maxlength="50" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="接单博主" prop="bloggerName">
            <el-input v-model="form.bloggerName" placeholder="执行博主（非对接人）" maxlength="50" />
          </el-form-item>
        </el-col>
      </el-row>

      <el-form-item label="合作类型" prop="orderType">
        <el-select v-model="form.orderType" class="full-width">
          <el-option v-for="opt in typeOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
        </el-select>
      </el-form-item>

      <el-form-item v-if="form.orderType !== OrderType.EXCHANGE" label="约定报价" prop="amount">
        <el-input v-model="form.amount" placeholder="预报价金额（非实际流水）" />
      </el-form-item>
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

      <template v-if="form.isExclusive">
        <el-form-item label="排他起始" prop="exclusiveStart">
          <el-date-picker v-model="form.exclusiveStart" type="date" value-format="YYYY-MM-DD" placeholder="排他起始日期"
            class="full-width" />
        </el-form-item>
        <el-form-item label="排他结束" prop="exclusiveEnd">
          <el-date-picker v-model="form.exclusiveEnd" type="date" value-format="YYYY-MM-DD" placeholder="排他结束日期"
            class="full-width" />
        </el-form-item>
      </template>

      <el-form-item label="对接人">
        <div class="contact-row">
          <el-input v-model="form.contactName" placeholder="对接人" maxlength="50" />
          <el-input v-model="form.contactWechat" placeholder="微信" maxlength="50" />
        </div>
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
            <el-select v-model="form.tags" multiple filterable allow-create default-first-option
              class="full-width" placeholder="输入后回车创建" />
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

.contact-row {
  display: flex;
  gap: 12px;
  width: 100%;
}

.form-tip {
  font-size: calc(13px * var(--app-ui-scale));
  color: var(--app-text-secondary);
}
</style>

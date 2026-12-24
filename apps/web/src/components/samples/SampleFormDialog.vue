<script setup lang="ts">
/**
 * 样品新建/编辑弹窗：
 * - 结构镜像 orders/OrderFormDialog.vue（同一套 el-dialog 760px + label-position=top 风格）；
 * - 打开弹窗时按 sample 回填（编辑）或重置（新建），并刷新所属商单下拉选项。
 *
 * 字段对应后端 CreateSampleDto / UpdateSampleDto（apps/api/src/samples/dto/）：
 * - 新建后状态固定为 PENDING 待收货（后端写死，弹窗不选状态）；
 * - 寄回时间 / 寄回单号不在弹窗内维护（由列表页「寄回」流转动作填写 returnTime / returnTrackingNo）。
 */
import { reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormRules } from 'element-plus';
import dayjs from 'dayjs';
import type { SampleItem, SamplePayload } from '@/api/samples';
import { samplesApi } from '@/api/samples';
import { orderApi } from '@/api/orders';

const props = defineProps<{
  modelValue: boolean;
  /** 弹窗复用于新建/编辑：null = 新建，SampleItem = 编辑 */
  sample: SampleItem | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved', sample: SampleItem, isEdit: boolean): void;
}>();

interface FormState {
  /** 所属商单 id（必填，下拉选择，选项数据见 orderOptions） */
  orderId: string;
  /** 样品名称（必填，1-100 字符） */
  sampleName: string;
  /** 样品价值（选填，市场价仅记录不进流水；金额正则同商单） */
  estimateCost: string;
  /** 是否需寄回（借拍 true / 赠拍 false；新建缺省 true，置换样品多数要寄回） */
  needReturn: boolean;
  /** 品牌寄出时间（YYYY-MM-DD，提交时转当日 UTC 零点 ISO，与商单日期约定一致） */
  sendTime: string;
  /** 收货快递单号（品牌寄出方向，待收货阶段查物流用） */
  trackingNo: string;
  /** 收到样品时间（YYYY-MM-DD，选填：新建时通常未收到） */
  receiveTime: string;
  /** 履约要求（选填，1-1000 字符） */
  requirement: string;
  /** 备注（选填，0-500 字符） */
  remark: string;
}

const formRef = ref<FormInstance>();
const saving = ref(false);

const form = reactive<FormState>({
  orderId: '',
  sampleName: '',
  estimateCost: '',
  needReturn: true,
  sendTime: '',
  trackingNo: '',
  receiveTime: '',
  requirement: '',
  remark: '',
});

/** 校验规则：与后端 DTO 约束一一对应（金额正则同商单：整数最多 8 位、小数最多 2 位） */
const rules: FormRules<FormState> = {
  orderId: [{ required: true, message: '请选择所属商单', trigger: 'change' }],
  sampleName: [
    { required: true, message: '请输入样品名称', trigger: 'blur' },
    { max: 100, message: '样品名称长度不能超过 100 个字符', trigger: 'blur' },
  ],
  estimateCost: [
    {
      pattern: /^\d{1,8}(\.\d{1,2})?$/,
      message: '金额格式不正确（整数部分最多 8 位；小数最多 2 位）',
      trigger: 'blur',
    },
  ],
  trackingNo: [{ max: 100, message: '收货快递单号长度不能超过 100 个字符', trigger: 'blur' }],
  requirement: [{ max: 1000, message: '履约要求长度不能超过 1000 个字符', trigger: 'blur' }],
  remark: [{ max: 500, message: '备注长度不能超过 500 个字符', trigger: 'blur' }],
};

/** 所属商单下拉选项（value = 商单 id；label = 品牌方 + 商单名，与列表页展示口径一致） */
const orderOptions = ref<{ value: string; label: string }[]>([]);

/** 拉取当前用户全部未软删除商单作为下拉选项（orderApi.list 不传分页参数即返回全量） */
async function fetchOrderOptions(): Promise<void> {
  try {
    const all = await orderApi.list();
    orderOptions.value = all.items.map((order) => ({
      value: order.id,
      label: order.name ? `${order.brandName}（${order.name}）` : order.brandName,
    }));
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

/** ISO → YYYY-MM-DD（存 UTC 零点，东八区展示同一天）；空值回空串 */
function toDayString(iso: string | null): string {
  return iso ? dayjs(iso).format('YYYY-MM-DD') : '';
}

// 打开弹窗时：按 sample 回填（编辑）或重置（新建），并刷新商单下拉选项（每次打开都拉，新建商单后选项不缺失）
watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return;
    const sample = props.sample;
    form.orderId = sample?.orderId ?? '';
    form.sampleName = sample?.sampleName ?? '';
    form.estimateCost = sample?.estimateCost ?? '';
    form.needReturn = sample?.needReturn ?? true;
    form.sendTime = toDayString(sample?.sendTime ?? null);
    form.trackingNo = sample?.trackingNo ?? '';
    form.receiveTime = toDayString(sample?.receiveTime ?? null);
    form.requirement = sample?.requirement ?? '';
    form.remark = sample?.remark ?? '';
    formRef.value?.clearValidate();
    void fetchOrderOptions();
  },
);

/** 日期 YYYY-MM-DD → 当日 UTC 零点 ISO（约定：存 UTC，展示东八区） */
function toUtcDay(date: string): string {
  return dayjs(date).startOf('day').toISOString();
}

/** 保存：校验 → 组装 payload → 新建/编辑调接口 → 通知父组件刷新 */
async function handleSubmit(): Promise<void> {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }
  saving.value = true;
  try {
    // 空串字段约定：编辑时传 null 表示清空（UpdateSampleDto 对 null 跳过校验并落库 null），
    // 新建时传 undefined 表示不传（后端置 null）；日期空串同此规则
    const payload: SamplePayload = {
      orderId: form.orderId,
      sampleName: form.sampleName,
      needReturn: form.needReturn,
      estimateCost: form.estimateCost || (props.sample ? null : undefined),
      sendTime: form.sendTime ? toUtcDay(form.sendTime) : props.sample ? null : undefined,
      trackingNo: form.trackingNo || (props.sample ? null : undefined),
      receiveTime: form.receiveTime ? toUtcDay(form.receiveTime) : props.sample ? null : undefined,
      requirement: form.requirement || (props.sample ? null : undefined),
      remark: form.remark || (props.sample ? null : undefined),
    };
    const saved = props.sample
      ? await samplesApi.update(props.sample.id, payload)
      : await samplesApi.create(payload);
    ElMessage.success(props.sample ? '样品已更新' : '样品已创建');
    emit('saved', saved, Boolean(props.sample));
    emit('update:modelValue', false);
  } catch (error) {
    ElMessage.error((error as Error).message);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <el-dialog :model-value="modelValue" :title="sample ? '编辑样品' : '新建样品'" width="760px" destroy-on-close
    @update:model-value="emit('update:modelValue', $event)">
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
      <!-- 所属商单（必填下拉）+ 样品名称（必填）并排 -->
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="所属商单" prop="orderId">
            <el-select v-model="form.orderId" filterable class="full-width" placeholder="选择所属商单">
              <el-option v-for="opt in orderOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="样品名称" prop="sampleName">
            <el-input v-model="form.sampleName" placeholder="请输入样品名称" maxlength="100" />
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 样品价值（选填）+ 是否需寄回（开关）并排 -->
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="样品价值" prop="estimateCost">
            <el-input v-model="form.estimateCost" placeholder="市场价（仅记录，不进流水）" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <!-- 开关行加 class 让 switch 与同排 input 垂直居中对齐（label-top 布局下内容区高度不同） -->
          <el-form-item label="是否需寄回" class="switch-item">
            <el-switch v-model="form.needReturn" active-text="需寄回" inactive-text="不需寄回" />
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 品牌寄出时间 + 收货快递单号（寄出方向信息一组）并排 -->
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="寄出时间" prop="sendTime">
            <el-date-picker v-model="form.sendTime" type="date" value-format="YYYY-MM-DD" placeholder="品牌寄出日期"
              class="full-width" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="收货快递单号" prop="trackingNo">
            <el-input v-model="form.trackingNo" placeholder="品牌寄出方向的快递单号" maxlength="100" />
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 收到时间（选填，新建时通常未收到；占半行与上方两两并排节奏一致） -->
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="收到时间" prop="receiveTime">
            <el-date-picker v-model="form.receiveTime" type="date" value-format="YYYY-MM-DD" placeholder="收到样品日期"
              class="full-width" />
          </el-form-item>
        </el-col>
      </el-row>

      <el-form-item label="履约要求" prop="requirement">
        <el-input v-model="form.requirement" type="textarea" :rows="3" maxlength="1000" show-word-limit
          placeholder="品牌要求的出片 / 展示要点" />
      </el-form-item>

      <el-form-item label="备注" prop="remark">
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

/* 开关所在表单项：让 switch 与同排 input/date-picker 垂直居中
   （label-top 布局下内容区高度由控件决定，switch 只有 20px 会偏上；
   min-height 对齐全局 --el-component-size 与输入类控件等高） */
.switch-item :deep(.el-form-item__content) {
  display: flex;
  align-items: center;
  min-height: var(--el-input-height, var(--el-component-size));
}
</style>

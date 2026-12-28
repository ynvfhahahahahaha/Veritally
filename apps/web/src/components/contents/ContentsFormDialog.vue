<script setup lang="ts">
import type { ContentsItem } from '@/api/contents';
import { ContentForm, CONTENT_FORM_LABELS, CONTENTS_STATUS_LABELS, ContentsStatus, ORDER_PLATFORM_LABELS, OrderPlatform } from '@constratra/shared';
import { reactive, ref, watch } from 'vue';
import { orderApi } from '@/api/orders';
import { ElMessage, FormInstance, FormRules } from 'element-plus';
import { samplesApi } from '@/api/samples';

// 接收props
const props = defineProps<{
  modelValue: boolean;
  content: ContentsItem | null;
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved', content: ContentsItem, isEdit: boolean): void;
}>()

/** 是否正在保存 */
const saving = ref(false)

watch(() => props.modelValue, (newValue) => {
  if (!newValue) return
  // 初始化表单数据
  Object.assign(form, initForm())
  // 初始话可选商单
  void fetchOrderOptions()
  void fetchSampleOptions()
})

/**
 * 页面状态管理：定义页面上表单状态。
 * 必填/选填口径（与 rules / ContentPayload 一致，唯一来源见 rules 注释）：
 * 必填 = title / platforms / brandName；其余一律选填。
 */
interface FormState {
  /** 关联商单 id（选填） */
  orderId: string | null,
  /** 关联样品 id 列表（选填，可多选） */
  sampleId: string[] | null,
  /** 商单笔记标题（必填，1-100 字符） */
  title: string;
  /** 发布平台（必填，至少选一个，可多选） */
  platforms: OrderPlatform[];
  /** 内容形式（选填：图文/短视频/直播/合集） */
  contentForm: ContentForm | null,
  /** 品牌名称（必填，1-50 字符） */
  brandName: string | null,
  /** 是否报备广告（开关，新建缺省 false，不算输入无需校验） */
  isReported: boolean,
  /** 话题标签（选填，可回车创建新标签） */
  tags: string[];
  /** 发布状态（选填，新建缺省 DRAFT 草稿） */
  publishStatus: ContentsStatus,
  /** 发布日期（选填，YYYY-MM-DD） */
  publishDate: string | null,
  /** 笔记链接（选填，宽松 URL 校验） */
  contentUrl: string | null,
  /** 备注（选填，0-500 字符） */
  remark: string | null,
  /** 浏览量（选填，纯数字） */
  viewCount: string | null,
  /** 点赞量（选填，纯数字） */
  likeCount: string | null,
  /** 收藏量（选填，纯数字） */
  collectCount: string | null,
  /** 评论量（选填，纯数字） */
  commentCount: string | null,
  /** 分享量（选填，纯数字） */
  shareCount: string | null,
  /** 带来涨粉量（选填，纯数字） */
  followCount: string | null,
}

const formRef = ref<FormInstance>();
const form = reactive<FormState>(initForm())

// 初始化表单数据
function initForm(): FormState {
  return {
    orderId: null,
    sampleId: null,
    title: '',
    platforms: [],
    contentForm: null,
    brandName: null,
    isReported: false,
    tags: [],
    publishStatus: ContentsStatus.DRAFT,
    publishDate: null,
    contentUrl: null,
    remark: null,
    viewCount: null,
    likeCount: null,
    collectCount: null,
    commentCount: null,
    shareCount: null,
    followCount: null,
  }
}

/**
 * 表单校验规则——必填/选填口径全表（唯一来源，FormState / ContentPayload / 模板注释均对齐这里）：
 * - 必填（红 * 由 required 自动渲染）：商单标题 title / 品牌名称 brandName / 发布平台 platforms（至少一个）；
 * - 选填但有格式校验：笔记链接（宽松 URL）/ 备注（≤500 字符）/ 六项数据量（纯数字，空值自动跳过——
 *   async-validator 对非 required 规则在值为空时不触发，选填字段可放心写 pattern）；
 * - 选填无校验：关联商单 / 关联样品 / 内容形式 / 发布状态（默认草稿）/ 自定义标签 / 是否报备广告（开关）；
 * - 发布日期格式由 el-date-picker value-format="YYYY-MM-DD" 保证，无需额外校验；
 * - 选填字段不在 placeholder 里标「选填」字样，避免与红 * 两套标记并存（统一只认星号）。
 */
const rules: FormRules<FormState> = {
  title: [
    { required: true, message: '请输入商单标题', trigger: 'blur' },
    { max: 100, message: '商单标题长度不能超过 100 个字符', trigger: 'blur' },
  ],
  brandName: [
    { required: true, message: '请输入品牌名称', trigger: 'blur' },
    { max: 50, message: '品牌名称长度不能超过 50 个字符', trigger: 'blur' },
  ],
  platforms: [
    // required 对空数组同样判空（async-validator 将 [] 视为空值），无需再配 min: 1
    { required: true, type: 'array', message: '请至少选择一个发布平台', trigger: 'change' },
  ],
  contentUrl: [
    // 宽松 URL：允许省略协议（如 xhslink.com/xxx 短链），但要求至少一段带点的域名，避免随意输入
    { pattern: /^(https?:\/\/)?[\w-]+(\.[\w-]+)+[^\s]*$/i, message: '笔记链接格式不正确', trigger: 'blur' },
    { max: 500, message: '笔记链接长度不能超过 500 个字符', trigger: 'blur' },
  ],
  remark: [{ max: 500, message: '备注长度不能超过 500 个字符', trigger: 'blur' }],
  viewCount: [{ pattern: /^\d{1,12}$/, message: '浏览量需为纯数字', trigger: 'blur' }],
  likeCount: [{ pattern: /^\d{1,12}$/, message: '点赞量需为纯数字', trigger: 'blur' }],
  collectCount: [{ pattern: /^\d{1,12}$/, message: '收藏量需为纯数字', trigger: 'blur' }],
  commentCount: [{ pattern: /^\d{1,12}$/, message: '评论量需为纯数字', trigger: 'blur' }],
  shareCount: [{ pattern: /^\d{1,12}$/, message: '分享量需为纯数字', trigger: 'blur' }],
  followCount: [{ pattern: /^\d{1,12}$/, message: '涨粉量需为纯数字', trigger: 'blur' }],
};

const orderOptions = ref<{ value: string; label: string }[]>([])

// 获取当前用户下的所有商单选项
async function fetchOrderOptions(): Promise<void> {
  try {
    const result = await orderApi.list()
    orderOptions.value = result.items.map(item => ({
      value: item.id,
      label: item.name ? `${item.brandName}（${item.name}）` : item.brandName
    }))
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

const sampleOptions = ref<{ value: string, label: string }[]>([])

// 获取当前用户下的所有样品选项
async function fetchSampleOptions(): Promise<void> {
  try {
    const result = await samplesApi.list()
    sampleOptions.value = result.items.map(item => ({
      value: item.id,
      label: item.sampleName
    }))
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

// 平台选项
const platformOptions = Object.values(OrderPlatform).map(value => ({
  value,
  label: ORDER_PLATFORM_LABELS[value]
}))

// 内容形式选项（图文/短视频/直播/合集，选填可清空）
const contentFormOptions = Object.values(ContentForm).map(value => ({
  value,
  label: CONTENT_FORM_LABELS[value]
}))

const publishStatusOptions = Object.values(ContentsStatus).map(value => ({
  value,
  label: CONTENTS_STATUS_LABELS[value]
}))

// 提交
async function handleSubmit(): Promise<void> {
  // 校验表单
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }
  // TODO: 组装 payload 并调 contentsApi.create / update（后端 contents 模块尚未建立，等接入后实现）。
  // 组装约定同样品模块：必填 title/platforms/brandName 直接取值；
  // 选填空串字段「编辑传 null 清空 / 新建传 undefined 不传」，发布日期转当日 UTC 零点。
}
</script>
<template>
  <el-dialog :model-value="modelValue" :title="content ? '编辑笔记' : '新建笔记'" width="760px" destroy-on-close
    @update:model-value="emit('update:modelValue', $event)">
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
      <!-- 基础信息：关联商单（选填）| 关联样品（选填，可多选） -->
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="关联商单" prop="orderId">
            <el-select v-model="form.orderId" filterable class="full-width" placeholder="选择关联商单" clearable>
              <el-option v-for="opt in orderOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="关联样品" prop="sampleId">
            <el-select v-model="form.sampleId" multiple filterable class="full-width" placeholder="选择关联样品" clearable
              collapse-tags>
              <el-option v-for="opt in sampleOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 商单标题（必填）| 发布平台（必填，可多选） -->
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="商单标题" prop="title">
            <el-input v-model="form.title" placeholder="请输入商单标题" maxlength="100" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="发布平台" prop="platforms">
            <el-select v-model="form.platforms" multiple class="full-width" placeholder="可多选" collapse-tags>
              <el-option v-for="opt in platformOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 内容形式（选填）| 品牌名称（必填） -->
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="内容形式" prop="contentForm">
            <el-select v-model="form.contentForm" class="full-width" placeholder="选择内容形式" clearable>
              <el-option v-for="opt in contentFormOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="品牌名称" prop="brandName">
            <el-input v-model="form.brandName" placeholder="请输入品牌方名称" maxlength="50" />
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 是否报备广告（开关，默认不报备）| 发布状态（选填，默认草稿） -->
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="是否报备广告" class="switch-item">
            <el-switch v-model="form.isReported" active-text="报备广告" inactive-text="不报备广告" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="发布状态" prop="publishStatus">
            <el-select v-model="form.publishStatus" class="full-width" placeholder="选择发布状态">
              <el-option v-for="opt in publishStatusOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 发布日期（选填）| 笔记链接（选填） -->
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="发布日期" prop="publishDate">
            <el-date-picker v-model="form.publishDate" type="date" value-format="YYYY-MM-DD" placeholder="发布日期"
              class="full-width" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="笔记链接" prop="contentUrl">
            <el-input v-model="form.contentUrl" placeholder="笔记链接" />
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 自定义标签（选填，整行：多选 + 回车创建的标签可能较长，占半行容易挤压） -->
      <el-form-item label="自定义标签" prop="tags">
        <el-select v-model="form.tags" multiple filterable allow-create default-first-option class="full-width"
          placeholder="输入后回车创建，可多选" collapse-tags>
        </el-select>
      </el-form-item>

      <!-- 数据表现分组（六项均选填）：3 列 × 2 行，比两列排布省一行且更紧凑 -->
      <el-divider class="section-divider">数据表现</el-divider>
      <el-row :gutter="12">
        <el-col :span="8">
          <el-form-item label="浏览量" prop="viewCount">
            <el-input v-model="form.viewCount" placeholder="浏览量" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="点赞量" prop="likeCount">
            <el-input v-model="form.likeCount" placeholder="点赞量" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="收藏量" prop="collectCount">
            <el-input v-model="form.collectCount" placeholder="收藏量" />
          </el-form-item>
        </el-col>
      </el-row>
      <el-row :gutter="12">
        <el-col :span="8">
          <el-form-item label="评论量" prop="commentCount">
            <el-input v-model="form.commentCount" placeholder="评论量" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="分享量" prop="shareCount">
            <el-input v-model="form.shareCount" placeholder="分享量" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="涨粉量" prop="followCount">
            <el-input v-model="form.followCount" placeholder="涨粉量" />
          </el-form-item>
        </el-col>
      </el-row>

      <!-- 备注（选填，textarea 与样品弹窗惯例一致；选填统一只靠无红 * 区分，placeholder 不标「选填」） -->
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

/* 开关所在表单项：让 switch 与同排 input 垂直居中对齐
   （label-top 布局下内容区高度由控件决定，switch 只有 20px 会偏上；
   min-height 对齐全局 --el-input-height 与输入类控件等高，同 SampleFormDialog 做法） */
.switch-item :deep(.el-form-item__content) {
  display: flex;
  align-items: center;
  min-height: var(--el-input-height, var(--el-component-size));
}

/* 分组分隔线：弱化 Element Plus 默认样式，作为「数据表现」分组的轻量小标题 */
.section-divider {
  margin: 4px 0 16px;
}

.section-divider :deep(.el-divider__text) {
  font-size: calc(13px * var(--app-ui-scale, 1));
  font-weight: 500;
  color: var(--app-text-secondary, #909399);
}
</style>
<script setup lang="ts">
import type { ContentsItem, ContentsListParams } from '@/api/contents';
import { contentsApi } from '@/api/contents';
import { ElMessage } from 'element-plus';
import { reactive } from 'vue';
import { ref } from 'vue';
import ContentsFormDialog from '@/components/contents/ContentsFormDialog.vue';


// 列表是否加载中
const loading = ref(false);
// 是否显示弹窗
const dialogVisible = ref(false);
// 笔记列表
const contents = ref<ContentsItem[]>([])
const statsTick = reactive({
  total: 0,//笔记总数
  publishedMonth: 0,//本月已发布
  orderContentsTotal: 0,// 商单笔记总数
  orderContentsViewsTotal: 0,// 商单笔记查看总数
})
// 展示的数据，用于过渡动画
const displayStats = reactive({
  total: 0,//笔记总数
  publishedMonth: 0,//本月已发布
  orderContentsTotal: 0,// 商单笔记总数
  orderContentsViewsTotal: 0,// 商单笔记查看总数
})
const editingContent = ref<ContentsItem | null>(null)

// 筛选表单
interface FilterState {
  keyword: string;
}
// 创建默认筛选条件
function createDefaultFilters(): FilterState {
  return {
    keyword: '',
  }
}
// 筛选条件
const filters = reactive<FilterState>(createDefaultFilters())
// 分页字段
const pagination = reactive({
  page: 1, pageSize: 10, total: 0
})
// 重置筛选条件
function resetFilters() {
  Object.assign(filters, createDefaultFilters())
  // 刷新数据
  pagination.page = 1
  void fetchContents()
}
/** 把筛选表单翻译成接口查询参数 */
function buildParams(): ContentsListParams {
  const parmas: ContentsListParams = {}
  // 关键词去空格
  const keyword = filters.keyword.trim()
  if (keyword) {
    parmas.keyword = keyword
  }
  return parmas
}
// 请求商单笔记列表
async function fetchContents() {
  // 加载中
  loading.value = true;
  try {
    // 构建查询参数
    const params = buildParams();
    params.page = pagination.page
    params.pageSize = pagination.pageSize
    // 发请求
    const result = await contentsApi.list(params)
    contents.value = result.items
    pagination.total = result.total
  } catch (error) {
    ElMessage.error((error as Error).message);
  } finally {
    loading.value = false;
  }
}
// 重新搜索
function search(): void {
  pagination.page = 1
  void fetchContents()
}
// 打开新建弹窗
function openCreate(): void {
  editingContent.value = null
  dialogVisible.value = true
}
// 表单提交
function submitForm() {

}
</script>
<template>
  <div class="overview-panel">
    <div class="overview-card" style="--dot-color: #17b890; --stagger: 0ms">
      <span class="overview-label">
        <i class="overview-dot"></i>
        笔记总数
      </span>
      <span :key="statsTick.total" class="overview-value">
        {{ displayStats.total }}
        <span class="overview-unit">篇</span>
      </span>
    </div>
    <div class="overview-card" style="--dot-color: #10b981; --stagger: 60ms">
      <span class="overview-label">
        <i class="overview-dot"></i>
        本月已发布
      </span>
      <span :key="statsTick.publishedMonth" class="overview-value">
        {{ displayStats.publishedMonth }}
        <span class="overview-unit">篇</span>
      </span>
    </div>
    <div class="overview-card" style="--dot-color: #f59e0b; --stagger: 120ms">
      <span class="overview-label">
        <i class="overview-dot"></i>
        未使用
      </span>
      <span :key="statsTick.orderContentsTotal" class="overview-value">
        {{ displayStats.orderContentsTotal }}
        <span class="overview-unit">篇</span>
      </span>
    </div>
    <div class="overview-card" style="--dot-color: #0ea5a0; --stagger: 180ms">
      <span class="overview-label">
        <i class="overview-dot"></i>
        商单笔记总浏览量
      </span>
      <span :key="statsTick.orderContentsViewsTotal" class="overview-value">
        {{ displayStats.orderContentsViewsTotal }}
        <span class="overview-unit">件</span>
        <span class="overview-sub">价值合计 {{ }}</span>
      </span>

    </div>
  </div>
  <el-card shadow="never" class="page-card filter-card">
    <div class="filter-bar">
      <div class="filter-grid">
        <div class="filter-cell">
          <span class="filter-label">关键词</span>
          <el-input v-model="filters.keyword" placeholder="样品名称 / 商单名搜索" clearable class="filter-control" />
        </div>
        <div class="filter-cell">
          <span class="filter-label">关键词</span>
          <el-input v-model="filters.keyword" placeholder="样品名称 / 商单名搜索" clearable class="filter-control" />
        </div>
        <div class="filter-cell">
          <span class="filter-label">关键词</span>
          <el-input v-model="filters.keyword" placeholder="样品名称 / 商单名搜索" clearable class="filter-control" />
        </div>
        <div class="filter-cell">
          <span class="filter-label">关键词</span>
          <el-input v-model="filters.keyword" placeholder="样品名称 / 商单名搜索" clearable class="filter-control" />
        </div>
      </div>

      <!-- 操作按钮行：右对齐（无更多筛选，不需要左侧链接） -->
      <div class="filter-actions">
        <div class="filter-actions-right">
          <el-button @click="resetFilters">重置</el-button>
          <el-button type="primary" @click="search">查询</el-button>
          <el-button type="primary" @click="openCreate">新建商单</el-button>
        </div>
      </div>
    </div>
  </el-card>
  <el-card shadow="never" class="page-card">
    <template #header>笔记管理</template>
    <el-empty description="笔记管理功能将在后续步骤接入" />
    <ContentsFormDialog v-model="dialogVisible" :content="editingContent" @submit="submitForm" />
  </el-card>

</template>
<style scoped>
/* 4 个白色统计小卡：行距 16 / 列距 28（与下方 .filter-grid 列距一致，四列对齐） */
.overview-panel {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px 28px;
  margin-bottom: 16px;
}

.overview-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px 18px;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 4px 14px rgba(23, 184, 144, 0.1);
  overflow: hidden;
  /* 3D 倾斜：transform 全部由 CSS 变量组合（--tilt-x 由 JS 指针写，--lift 由 :hover 切换），
     仅左右倾斜（rotateY），上下倾斜已去掉；所有位移收在这一条 transform 里，避免 hover 规则覆盖变量 */
  transform: perspective(640px) rotateY(var(--tilt-x, 0deg)) translateY(var(--lift, 0px));
  transition:
    transform 250ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 200ms ease;
  /* 入场「果冻回弹」：back-out 缓动自带 overshoot；
     backwards 只负责入场前隐藏，结束后 transform 回到变量规则，hover 倾斜不被 fill 覆盖 */
  animation: overview-in 380ms cubic-bezier(0.34, 1.56, 0.64, 1) backwards;
  animation-delay: var(--stagger, 0ms);
}

.filter-card {
  margin-bottom: 16px;
}

.filter-card :deep(.el-card__body) {
  padding: 14px;
}

/* 筛选网格：一行 4 等分；minmax(0,1fr) 允许子项收缩防止撑破；
   列距 28 与上方 .overview-panel 一致，保持四列对齐且列间更疏朗 */
.filter-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px 28px;
}

/* 单个筛选项：label 在上（左对齐），控件在下占满整格 */
.filter-cell {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

/* 控件宽度统一跟随网格：input/select/日期范围取 100%（仅布局，外观全部走 Element Plus 默认样式） */
.filter-control {
  width: 100%;
}

/* 操作按钮行：独立一行，上与筛选网格虚线分隔；无更多筛选链接，按钮组右对齐 */
.filter-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding-top: 12px;
  border-top: 1px dashed var(--app-border);
}

.filter-actions-right {
  display: flex;
  align-items: center;
}
</style>
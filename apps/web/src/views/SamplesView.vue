<script setup lang="ts">
/**
 * 样品管理列表页：
 * 1. 总览四卡：样品总数（未结束状态）/ 待签收（已寄出）/ 未使用 / 闲置（已出片待寄回，带价值合计副行）
 * 2. 筛选卡：关键词 / 状态 / 是否需寄回 / 收到时间（4 项一行，无「更多筛选」折叠面板）
 * 3. 数据卡：样品表格 + 分页 + 新建/编辑弹窗（SampleFormDialog）
 * 4. 快捷流转：按状态机（utils/sample-status.ts）展示下一步动作，寄回弹窗可填寄回单号
 */
import { onMounted, onUnmounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import dayjs from 'dayjs';
import { SAMPLE_STATUS_LABELS, SampleStatus } from '@constratra/shared';
import type { SampleItem, SampleListParams, SampleStats } from '@/api/samples';
import { samplesApi } from '@/api/samples';
import SampleFormDialog from '@/components/samples/SampleFormDialog.vue';
import { getAdvanceLabel, getNextStatuses } from '@/utils/sample-status';

const router = useRouter();

const loading = ref(false);
const samples = ref<SampleItem[]>([]);
const dialogVisible = ref(false);
/** 弹窗复用于新建/编辑：null = 新建，SampleItem = 编辑 */
const editingSample = ref<SampleItem | null>(null);

/* ---------- 总览统计卡（顶部四卡；全局数据，不受筛选条件影响） ---------- */

/**
 * 统计卡展示值（count-up 动画的当前帧数值）：
 * - total：样品总数（未结束状态 = 待收货/已收货/已出片，不含已退回/自留）
 * - pending：待签收（品牌已寄出 = PENDING）
 * - unused：未使用（已收货未出片 = RECEIVED）
 * - idle：闲置（已出片且需寄回 = PRODUCED + needReturn=true，即「该寄回还没寄回」）
 * - idleValue：闲置样品价值合计（上述闲置样品的 estimateCost 求和；数字，展示时格式化）
 */
const displayStats = reactive({ total: 0, pending: 0, unused: 0, idle: 0, idleValue: 0 });

/** 是否开启了系统「减少动态效果」：开启时跳过 count-up 与指针倾斜（CSS 侧 prefers-reduced-motion 已处理） */
const reducedMotion =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** count-up 的 rAF 句柄：新一次动画开始前取消旧的，避免两个动画同时写同一批数值 */
let statsRaf = 0;

/** 数值滚动动画（一次性，~500ms，ease-out cubic）：从当前展示值过渡到目标值；数量类取整，金额类保留小数 */
function animateStats(next: SampleStats): void {
  const targets = {
    total: next.total,
    pending: next.pending,
    unused: next.unused,
    idle: next.idle,
    idleValue: Number(next.idleValue),
  };
  cancelAnimationFrame(statsRaf);
  if (reducedMotion) {
    Object.assign(displayStats, targets);
    return;
  }
  const start = { ...displayStats };
  const duration = 500;
  const startAt = performance.now();
  const tick = (now: number): void => {
    const progress = Math.min((now - startAt) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    displayStats.total = Math.round(start.total + (targets.total - start.total) * eased);
    displayStats.pending = Math.round(start.pending + (targets.pending - start.pending) * eased);
    displayStats.unused = Math.round(start.unused + (targets.unused - start.unused) * eased);
    displayStats.idle = Math.round(start.idle + (targets.idle - start.idle) * eased);
    displayStats.idleValue = start.idleValue + (targets.idleValue - start.idleValue) * eased;
    if (progress < 1) statsRaf = requestAnimationFrame(tick);
  };
  statsRaf = requestAnimationFrame(tick);
}

/** 上一次统计值：用于比对哪些字段发生变化（只让真正变化的数值弹跳） */
let lastStats: SampleStats | null = null;

/** 数值弹跳触发计数（按字段）：作为 .overview-value 的 :key，key 变化重挂载重播 value-pop */
const statsTick = reactive({ total: 0, pending: 0, unused: 0, idle: 0 });

/** 拉取总览统计：失败不弹错（不打断列表主流程），统计卡保持旧值 */
async function fetchStats(): Promise<void> {
  try {
    const next = await samplesApi.stats();
    // 与上一次比对，只让变化字段触发数值弹跳（首次加载不弹，入场动画已覆盖）
    if (lastStats) {
      if (next.total !== lastStats.total) statsTick.total += 1;
      if (next.pending !== lastStats.pending) statsTick.pending += 1;
      if (next.unused !== lastStats.unused) statsTick.unused += 1;
      if (next.idle !== lastStats.idle) statsTick.idle += 1;
    }
    lastStats = next;
    animateStats(next);
  } catch {
    // 统计接口失败静默处理：列表主流程的报错由 fetchSamples 负责提示
  }
}

/**
 * 统计卡指针跟随交互：仅左右 3D 倾斜。
 * 把指针水平位置归一化成 --tilt-x（rotateY 角度 ±8°），动画全部由样式层消费。
 */
function handleCardPointer(event: PointerEvent): void {
  if (reducedMotion) return;
  const card = event.currentTarget as HTMLElement;
  const rect = card.getBoundingClientRect();
  const nx = (event.clientX - rect.left) / rect.width - 0.5; // 水平归一化 [-0.5, 0.5]
  card.style.setProperty('--tilt-x', `${(nx * 16).toFixed(2)}deg`);
}

/** 指针离开卡片：倾斜角度归零（transform 过渡负责平滑回正） */
function handleCardLeave(event: PointerEvent): void {
  const card = event.currentTarget as HTMLElement;
  card.style.setProperty('--tilt-x', '0deg');
}

onUnmounted(() => cancelAnimationFrame(statsRaf));

/* ---------- 筛选栏 ---------- */

/** 筛选表单状态：全部可空，空值 = 不筛 */
interface FilterState {
  /** 样品名称 / 商单名关键词（后端 OR 模糊匹配 sampleName / order.brandName / order.name） */
  keyword: string;
  /** 样品状态多选 */
  statuses: string[];
  /** 是否需寄回：'' 不筛 | yes 需寄回 | no 不需寄回 */
  needReturn: '' | 'yes' | 'no';
  /** 收到时间区间，value-format="YYYY-MM-DD"，值为 [开始, 结束] */
  receivedRange: [string, string] | null;
}

/** 默认筛选值工厂：重置时用新对象整体覆盖 */
function createDefaultFilters(): FilterState {
  return { keyword: '', statuses: [], needReturn: '', receivedRange: null };
}

const filters = reactive<FilterState>(createDefaultFilters());

/** 列表分页状态：total 由后端返回 */
const pagination = reactive({ page: 1, pageSize: 10, total: 0 });

/** 状态筛选下拉选项（value/label 结构，枚举与文案来自 shared） */
const statusOptions = Object.values(SampleStatus).map((value) => ({
  value,
  label: SAMPLE_STATUS_LABELS[value],
}));

/** 是否需寄回筛选下拉选项 */
const needReturnOptions = [
  { value: 'yes', label: '需寄回' },
  { value: 'no', label: '不需寄回' },
];

/** 样品状态 tag 颜色：待收货灰 / 已收货蓝 / 已出片橙 / 已退回绿 / 自留灰 */
const SAMPLE_STATUS_TAG: Record<SampleStatus, string> = {
  [SampleStatus.PENDING]: 'info',
  [SampleStatus.RECEIVED]: 'primary',
  [SampleStatus.PRODUCED]: 'warning',
  [SampleStatus.RETURNED]: 'success',
  [SampleStatus.KEPT]: 'info',
};

/* ---------- 纯展示格式化（可保留，与商单页同款） ---------- */

/** 金额展示：Decimal 序列化字符串 → 两位小数；null 显示「—」 */
function formatMoney(amount: string | null): string {
  if (amount === null || amount === '') return '—';
  return `¥${Number(amount).toFixed(2)}`;
}

/** ISO → YYYY-MM-DD（存储为 UTC 零点，东八区展示仍是同一天） */
function formatDay(iso: string | null): string {
  return iso ? dayjs(iso).format('YYYY-MM-DD') : '—';
}

/** 统计卡金额展示：千分位 + 两位小数（如 ¥12,345.60） */
function formatStatMoney(value: number): string {
  return `¥${value.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/* ---------- 业务方法 ---------- */

/** 把筛选表单翻译成接口查询参数；收到时间按东八区整天转 UTC ISO（与表单日期约定一致） */
function buildParams(): SampleListParams {
  const params: SampleListParams = {};
  const keyword = filters.keyword.trim();
  if (keyword) params.keyword = keyword;
  if (filters.statuses.length > 0) params.statuses = filters.statuses as SampleStatus[];
  if (filters.needReturn) params.needReturn = filters.needReturn;
  if (filters.receivedRange) {
    params.receivedStart = dayjs(filters.receivedRange[0]).startOf('day').toISOString();
    params.receivedEnd = dayjs(filters.receivedRange[1]).endOf('day').toISOString();
  }
  return params;
}

/** 拉取样品列表：带当前筛选条件与分页参数 */
async function fetchSamples(): Promise<void> {
  loading.value = true;
  try {
    const params = buildParams();
    params.page = pagination.page;
    params.pageSize = pagination.pageSize;
    const result = await samplesApi.list(params);
    samples.value = result.items;
    pagination.total = result.total;
  } catch (error) {
    ElMessage.error((error as Error).message);
  } finally {
    loading.value = false;
  }
}

/** 查询按钮：筛选条件变化后从第一页重新查（防止落在超出新结果集页数的空页） */
function search(): void {
  pagination.page = 1;
  void fetchSamples();
}

/** 重置筛选并重新查询（整体恢复默认值 + 回第 1 页） */
function resetFilters(): void {
  Object.assign(filters, createDefaultFilters());
  pagination.page = 1;
  void fetchSamples();
}

/** 翻页/改每页数量：页码已由 v-model 更新，重新拉当前页 */
function onPageChange(): void {
  void fetchSamples();
}

/** 打开新建弹窗 */
function openCreate(): void {
  editingSample.value = null;
  dialogVisible.value = true;
}

/** 弹窗保存回调：刷新列表与总览统计 */
async function onSaved(_saved: SampleItem, _isEdit: boolean): Promise<void> {
  await fetchSamples();
  void fetchStats();
}

/** 打开编辑弹窗（纯 UI 状态切换：传入当前行 → 弹窗按 sample 回填） */
function openEdit(sample: SampleItem): void {
  editingSample.value = sample;
  dialogVisible.value = true;
}

/** 点击表格行打开样品详情页 */
function goDetail(id: string): void {
  void router.push({ name: 'sample-detail', params: { id } });
}

/**
 * 列表页快捷流转：与状态机（utils/sample-status.ts）一致，按按钮传入的目标状态执行。
 * 流转到寄回(RETURNED) 时弹输入框填「寄回快递单号」（选填，留空直接寄回），
 * 寄回时间缺省由后端取当前时间（后端 DTO 支持补传历史日期，列表页快捷流转先不填）；
 * 其余单步（确认收货/已出片/自留）直接执行。
 */
async function handleAdvance(sample: SampleItem, next: SampleStatus): Promise<void> {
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
    await samplesApi.updateStatus(sample.id, next, undefined, returnTrackingNo);
    ElMessage.success(`已流转到「${SAMPLE_STATUS_LABELS[next]}」`);
    await fetchSamples();
    void fetchStats();
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

/** 删除样品（软删除）：确认 → 调接口 → 删除当前页最后一条回退一页 → 刷新列表与统计 */
async function handleDelete(sample: SampleItem): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确定删除样品「${sample.sampleName}」？删除后不再在列表与统计中显示（软删除，数据保留，可联系恢复）。`,
      '删除确认',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
    );
  } catch {
    return;
  }
  try {
    await samplesApi.remove(sample.id);
    ElMessage.success('样品已删除');
    // 删除当前页最后一条后回退一页，避免停留在空页（第 1 页除外）
    if (pagination.page > 1 && samples.value.length === 1) {
      pagination.page -= 1;
    }
    await fetchSamples();
    void fetchStats();
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

// 挂载时并行拉取列表与总览统计（统计不受筛选影响，只在数据变更后单独刷新）
onMounted(() => {
  void fetchSamples();
  void fetchStats();
});
</script>

<template>
  <!-- 总览统计卡：4 个白色小卡。
       数据来自样品统计接口（全局口径，不受筛选条件影响）；
       动效与商单页同款：果冻回弹入场 + 指针左右 3D 倾斜 + count-up + 数据变化数值弹跳 + 色点呼吸 -->
  <div class="overview-panel">
    <div class="overview-card" style="--dot-color: #17b890; --stagger: 0ms" @pointermove="handleCardPointer"
      @pointerleave="handleCardLeave">
      <span class="overview-label">
        <i class="overview-dot"></i>
        样品总数（未结束）
      </span>
      <span :key="statsTick.total" class="overview-value">
        {{ displayStats.total }}
        <span class="overview-unit">件</span>
      </span>
    </div>
    <div class="overview-card" style="--dot-color: #10b981; --stagger: 60ms" @pointermove="handleCardPointer"
      @pointerleave="handleCardLeave">
      <span class="overview-label">
        <i class="overview-dot"></i>
        待签收（已寄出）
      </span>
      <span :key="statsTick.pending" class="overview-value">
        {{ displayStats.pending }}
        <span class="overview-unit">件</span>
      </span>
    </div>
    <div class="overview-card" style="--dot-color: #f59e0b; --stagger: 120ms" @pointermove="handleCardPointer"
      @pointerleave="handleCardLeave">
      <span class="overview-label">
        <i class="overview-dot"></i>
        未使用
      </span>
      <span :key="statsTick.unused" class="overview-value">
        {{ displayStats.unused }}
        <span class="overview-unit">件</span>
      </span>
    </div>
    <div class="overview-card" style="--dot-color: #0ea5a0; --stagger: 180ms" @pointermove="handleCardPointer"
      @pointerleave="handleCardLeave">
      <span class="overview-label">
        <i class="overview-dot"></i>
        闲置（已出片待寄回）
      </span>
      <span :key="statsTick.idle" class="overview-value">
        {{ displayStats.idle }}
        <span class="overview-unit">件</span>
        <!-- 副行：闲置样品的价值合计 -->
        <span class="overview-sub">价值合计 {{ formatStatMoney(displayStats.idleValue) }}</span>
      </span>

    </div>
  </div>

  <!-- 筛选卡片：独立于表格卡片。排版与商单页同款：一行 4 等分网格，label 在上、控件在下；
       样品筛选只有 4 项，无「更多筛选」折叠面板 -->
  <el-card shadow="never" class="page-card filter-card">
    <div class="filter-bar">
      <div class="filter-grid">
        <div class="filter-cell">
          <span class="filter-label">关键词</span>
          <el-input v-model="filters.keyword" placeholder="样品名称 / 商单名搜索" clearable class="filter-control"
            @keyup.enter="fetchSamples" />
        </div>
        <div class="filter-cell">
          <span class="filter-label">样品状态</span>
          <el-select v-model="filters.statuses" multiple collapse-tags class="filter-control" placeholder="全部">
            <el-option v-for="opt in statusOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
          </el-select>
        </div>
        <div class="filter-cell">
          <span class="filter-label">是否需寄回</span>
          <el-select v-model="filters.needReturn" clearable class="filter-control" placeholder="全部">
            <el-option v-for="opt in needReturnOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
          </el-select>
        </div>
        <div class="filter-cell">
          <span class="filter-label">收到时间</span>
          <el-date-picker v-model="filters.receivedRange" type="daterange" value-format="YYYY-MM-DD"
            start-placeholder="开始" end-placeholder="结束" class="filter-control" />
        </div>
      </div>

      <!-- 操作按钮行：右对齐（无更多筛选，不需要左侧链接） -->
      <div class="filter-actions">
        <div class="filter-actions-right">
          <el-button @click="resetFilters">重置</el-button>
          <el-button type="primary" @click="search">查询</el-button>
          <el-button type="primary" @click="openCreate">新建样品</el-button>
        </div>
      </div>
    </div>
  </el-card>

  <!-- 数据卡片：样品表格 + 分页 -->
  <el-card v-loading="loading" shadow="never" class="page-card">
    <template #header>
      <div class="card-header">
        <span>样品管理</span>
      </div>
    </template>

    <!-- 行点击打开样品详情（row-click 返回 (row, column, event)，只需要 row；显式标注参数类型避免隐式 any） -->
    <el-table :data="samples" @row-click="(row: SampleItem) => goDetail(row.id)">
      <!-- 样品名 + 商单名合并为一列：上下两行堆叠（样品名在上加粗加深，商单名在下次级样式，空则不显示）。
           超长单行省略（CSS ellipsis），鼠标悬停用 el-tooltip 显示完整文字 -->
      <el-table-column label="样品 / 商单" min-width="160">
        <template #default="{ row }">
          <div class="sample-stack">
            <el-tooltip :content="row.sampleName" placement="top" :show-after="200">
              <span class="sample-name-cell">{{ row.sampleName }}</span>
            </el-tooltip>
            <el-tooltip v-if="row.order.name" :content="row.order.name" placement="top" :show-after="200">
              <span class="sample-order-cell">{{ row.order.name }}</span>
            </el-tooltip>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="样品价值">
        <template #default="{ row }">
          {{ formatMoney(row.estimateCost) }}
        </template>
      </el-table-column>
      <el-table-column label="是否需寄回">
        <template #default="{ row }">
          <el-tag :type="row.needReturn ? 'warning' : 'info'" size="small">
            {{ row.needReturn ? '需寄回' : '不需寄回' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="状态">
        <template #default="{ row }">
          <el-tag :type="SAMPLE_STATUS_TAG[row.status as SampleStatus]">
            {{ SAMPLE_STATUS_LABELS[row.status as SampleStatus] }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="收到时间">
        <template #default="{ row }">
          {{ formatDay(row.receiveTime) }}
        </template>
      </el-table-column>
      <el-table-column label="寄回时间">
        <template #default="{ row }">
          {{ formatDay(row.returnTime) }}
        </template>
      </el-table-column>
      <!-- 操作列按钮全部 @click.stop：阻止事件冒泡，避免触发行点击打开详情 -->
      <el-table-column label="操作" width="250" fixed="right">
        <template #default="{ row }">
          <!-- 快捷流转按钮：按状态机展示下一步动作（确认收货/已出片/寄回/自留，部分状态多分支），终态不显示 -->
          <el-button v-for="next in getNextStatuses(row.status)" :key="next" link type="primary"
            @click.stop="handleAdvance(row, next)">
            {{ getAdvanceLabel(next) }}
          </el-button>
          <el-button link @click.stop="openEdit(row)">
            编辑
          </el-button>
          <el-button link type="danger" @click.stop="handleDelete(row)">
            删除
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <!-- 列表分页 -->
    <div class="table-pagination">
      <el-pagination v-model:current-page="pagination.page" v-model:page-size="pagination.pageSize"
        :total="pagination.total" :page-sizes="[10, 20, 50]" layout="total, sizes, prev, pager, next, jumper" background
        @change="onPageChange" />
    </div>

    <!-- 新建/编辑弹窗：v-model 控制显隐，sample 传编辑对象（null = 新建），保存成功后走 onSaved 刷新 -->
    <SampleFormDialog v-model="dialogVisible" :sample="editingSample" @saved="onSaved" />
  </el-card>
</template>

<style scoped>
.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

/* 筛选卡片：独立于表格卡片，与下方数据卡片保持 16px 间距，内边距收紧让浅灰块贴合卡片 */
.filter-card {
  margin-bottom: 16px;
}

.filter-card :deep(.el-card__body) {
  padding: 14px;
}

/* 列表分页器：右对齐、与表格留间距 */
.table-pagination {
  display: flex;
  justify-content: flex-end;
  padding-top: 14px;
}

/* ========== 总览统计卡（与商单页同款动效） ========== */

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

.overview-card:hover {
  --lift: -2px;
  box-shadow: 0 10px 22px rgba(23, 184, 144, 0.18);
}

.overview-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: calc(13px * var(--app-ui-scale));
  color: var(--app-text-secondary);
  line-height: 1.4;
}

.overview-dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--dot-color, var(--app-primary));
  /* 常驻柔和呼吸：负 stagger 作相位差（错开四卡节奏，同时避免首个周期空窗） */
  animation: dot-breathe 2.4s ease-in-out infinite;
  animation-delay: calc(var(--stagger, 0ms) * -1);
}

.overview-value {
  font-size: calc(26px * var(--app-ui-scale));
  font-weight: 700;
  line-height: 1.15;
  color: var(--app-text);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  /* 数值弹跳：首次挂载播一次；数据变化时由 :key 变化重挂载重播（240ms 一次性） */
  animation: value-pop 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.overview-unit {
  margin-left: 4px;
  font-size: calc(13px * var(--app-ui-scale));
  font-weight: 500;
  color: var(--app-text-secondary);
}

/* 闲置卡的副行：价值合计（次级样式，紧跟在数值下方） */
.overview-sub {
  font-size: calc(12px * var(--app-ui-scale));
  color: var(--app-text-secondary);
  line-height: 1.4;
  margin-left: 10px;
}

/* 入场：scale 0.92→1（back-out 缓动自然 overshoot 形成果冻回弹） */
@keyframes overview-in {
  from {
    opacity: 0;
    transform: scale(0.92);
  }

  to {
    opacity: 1;
    transform: scale(1);
  }
}

/* 色点呼吸脉动 */
@keyframes dot-breathe {

  0%,
  100% {
    opacity: 0.55;
    transform: scale(0.85);
  }

  50% {
    opacity: 1;
    transform: scale(1.15);
  }
}

/* 数值变化弹跳：先微缩再弹大最后落定 */
@keyframes value-pop {
  0% {
    transform: scale(0.94);
  }

  45% {
    transform: scale(1.06);
  }

  100% {
    transform: scale(1);
  }
}

/* 统计卡断点：≤1100px 两列，≤640px 单列 */
@media (max-width: 1100px) {
  .overview-panel {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .overview-panel {
    grid-template-columns: 1fr;
  }
}

/* 系统开启「减少动态效果」：关闭入场/悬停/呼吸/弹跳与过渡（JS 侧同时跳过 count-up 与指针变量） */
@media (prefers-reduced-motion: reduce) {

  .overview-card,
  .overview-dot,
  .overview-value {
    animation: none;
    transition: none;
  }

  .overview-card:hover {
    --lift: 0px;
  }
}

/* ========== 筛选卡片 ========== */

.filter-bar {
  display: flex;
  flex-direction: column;
  gap: 12px;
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

/* 筛选网格断点：≤1100px 3 列，≤768px 2 列，≤560px 1 列 */
@media (max-width: 1100px) {
  .filter-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 768px) {
  .filter-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .filter-grid {
    grid-template-columns: 1fr;
  }
}

/* ========== 表格 ========== */

/* 样品名 + 商单名合并列：两行堆叠，样品名在上加粗加深重点突出，商单名在下次级样式；
   各自单行省略，mouse 悬停用 el-tooltip 显示完整文本（不用列的 show-overflow-tooltip，双行结构检测不准） */
/* 列表行可点击（点击整行打开样品详情）：手型光标提示可点 */
.el-table :deep(.el-table__row) {
  cursor: pointer;
}

.sample-stack {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  line-height: 1.35;
}

.sample-name-cell {
  font-weight: 600;
  color: var(--app-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sample-order-cell {
  /* 左缩进让商单名与上方样品名错开，视觉上形成从属层级 */
  padding-left: 12px;
  font-size: calc(12px * var(--app-ui-scale));
  font-weight: 500;
  color: var(--app-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>

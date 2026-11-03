<script setup lang="ts">
/**
 * 商单列表页：
 * 1. 列表/日历双视图切换——日历按「交付截止时间」展示商单，是档期可视化工具
 * 2. 交付截止标红——已逾期（红）/ 3 天内临近截止（橙），仅对「未发布且未取消」的商单生效；
 *    发布后说明已履约，不再提醒（这是评审拍板替代「档期冲突弹窗」的方案）
 * 3. 排他冲突预警——保存商单后，与「开启排他且排他区间重叠」的已有商单做时间匹配，
 *    只列清单不做品类/AI 判断，是否竞品冲突由博主人工判断
 * 4. 新建商单保存成功后自动跳转商单详情页（产品规则：新增只填基础信息）
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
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
  ContentForm,
  OrderPlatform,
  OrderStatus,
  OrderType,
  PriceType,
  SettlementStatus,
} from '@constratra/shared';
import type { OrderItem, OrderListParams } from '@/api/orders';
import { orderApi } from '@/api/orders';
import OrderFormDialog from '@/components/orders/OrderFormDialog.vue';
import { findExclusiveConflicts } from '@/utils/exclusive';
import { CANCELED_COLOR, getOrderColor } from '@/utils/order-color';
import type { OrderColor } from '@/utils/order-color';
import { getNextLabel, getNextStatus } from '@/utils/order-status';

/** 临近截止阈值：交付截止日在 N 天内且未发布 → 橙色提醒 */
const DEADLINE_SOON_DAYS = 3;

const router = useRouter();
const route = useRoute();

const loading = ref(false);
const orders = ref<OrderItem[]>([]);
/** 视图状态同步进 URL（?view=calendar）：从详情页返回时能恢复离开时的视图 */
const viewMode = ref<'list' | 'calendar'>(route.query.view === 'calendar' ? 'calendar' : 'list');
const dialogVisible = ref(false);
/** 弹窗复用于新建/编辑：null = 新建，OrderItem = 编辑 */
const editingOrder = ref<OrderItem | null>(null);
/** el-calendar 当前展示的月份（v-model 双向绑定） */
const calendarDate = ref(new Date());

/* ---------- 筛选栏（列表/日历共用同一套筛选条件与数据源） ---------- */

/** 筛选表单状态：全部可空，空值 = 不筛 */
interface FilterState {
  orderNo: string;
  bloggerName: string;
  platforms: OrderPlatform[];
  statuses: OrderStatus[];
  settlementStatuses: SettlementStatus[];
  amountMin: number | null;
  amountMax: number | null;
  /** 日期范围用 value-format="YYYY-MM-DD"，值为 [开始, 结束] */
  createdAtRange: [string, string] | null;
  deadlineRange: [string, string] | null;
  contentForms: ContentForm[];
  orderTypes: OrderType[];
  priceTypes: PriceType[];
  tags: string[];
  /** 是否延期：'' 不筛 | yes 已延期 | no 未延期 */
  isOverdue: '' | 'yes' | 'no';
}

/** 默认筛选值工厂：重置时用新对象整体覆盖 */
function createDefaultFilters(): FilterState {
  return {
    orderNo: '',
    bloggerName: '',
    platforms: [],
    statuses: [],
    settlementStatuses: [],
    amountMin: null,
    amountMax: null,
    createdAtRange: null,
    deadlineRange: null,
    contentForms: [],
    orderTypes: [],
    priceTypes: [],
    tags: [],
    isOverdue: '',
  };
}

const filters = reactive<FilterState>(createDefaultFilters());
/** 「更多筛选」折叠面板展开状态 */
const filterExpanded = ref(false);
/** 全量自定义标签池（跨多次查询累积去重，筛选结果变化时标签选项不减少） */
const allTags = ref<string[]>([]);
/** 列表分页状态：total 由后端返回；日历视图不分页（全量取数，与分页状态互不影响） */
const pagination = reactive({ page: 1, pageSize: 10, total: 0 });

/** 把筛选表单翻译成接口查询参数；日期按东八区整天转 UTC ISO（与商单表单的日期约定一致） */
function buildParams(): OrderListParams {
  const params: OrderListParams = {};
  const orderNo = filters.orderNo.trim();
  const bloggerName = filters.bloggerName.trim();
  if (orderNo) params.orderNo = orderNo;
  if (bloggerName) params.bloggerName = bloggerName;
  if (filters.platforms.length > 0) params.platforms = filters.platforms;
  if (filters.statuses.length > 0) params.statuses = filters.statuses;
  if (filters.settlementStatuses.length > 0) params.settlementStatuses = filters.settlementStatuses;
  if (filters.amountMin !== null) params.amountMin = String(filters.amountMin);
  if (filters.amountMax !== null) params.amountMax = String(filters.amountMax);
  if (filters.createdAtRange) {
    params.createdAtStart = dayjs(filters.createdAtRange[0]).startOf('day').toISOString();
    params.createdAtEnd = dayjs(filters.createdAtRange[1]).endOf('day').toISOString();
  }
  if (filters.deadlineRange) {
    params.deadlineStart = dayjs(filters.deadlineRange[0]).startOf('day').toISOString();
    params.deadlineEnd = dayjs(filters.deadlineRange[1]).endOf('day').toISOString();
  }
  if (filters.contentForms.length > 0) params.contentForms = filters.contentForms;
  if (filters.orderTypes.length > 0) params.orderTypes = filters.orderTypes;
  if (filters.priceTypes.length > 0) params.priceTypes = filters.priceTypes;
  if (filters.tags.length > 0) params.tags = filters.tags;
  if (filters.isOverdue) params.isOverdue = filters.isOverdue;
  return params;
}

/** 累积收集商单的自定义标签到标签池（Set 去重后整体替换，保证响应式更新） */
function collectTags(list: OrderItem[]): void {
  const set = new Set(allTags.value);
  for (const order of list) {
    for (const tag of order.tags) set.add(tag);
  }
  allTags.value = [...set];
}

/** 重置筛选并重新查询（筛选变化后回到第一页，否则可能落在超出新结果集页数的空页） */
function resetFilters(): void {
  Object.assign(filters, createDefaultFilters());
  pagination.page = 1;
  void fetchOrders();
}

/** 查询按钮：筛选条件变化后从第一页重新查 */
function search(): void {
  pagination.page = 1;
  void fetchOrders();
}

/** 合作类型 tag 颜色：付费=绿（钱）、置换=灰、寄拍佣金=橙 */
const ORDER_TYPE_TAG: Record<OrderType, string> = {
  [OrderType.PAID]: 'success',
  [OrderType.EXCHANGE]: 'info',
  [OrderType.COMMISSION]: 'warning',
};

/** 筛选下拉选项（value/label 结构与表单弹窗共用枚举与文案） */
const platformOptions = Object.values(OrderPlatform).map((value) => ({
  value,
  label: ORDER_PLATFORM_LABELS[value],
}));

const statusOptions = Object.values(OrderStatus).map((value) => ({
  value,
  label: ORDER_STATUS_LABELS[value],
}));

const settlementOptions = Object.values(SettlementStatus).map((value) => ({
  value,
  label: SETTLEMENT_STATUS_LABELS[value],
}));

const contentFormOptions = Object.values(ContentForm).map((value) => ({
  value,
  label: CONTENT_FORM_LABELS[value],
}));

const typeOptions = Object.values(OrderType).map((value) => ({
  value,
  label: ORDER_TYPE_LABELS[value],
}));

const priceTypeOptions = Object.values(PriceType).map((value) => ({
  value,
  label: PRICE_TYPE_LABELS[value],
}));

/** 商单状态 tag 颜色：洽谈灰 / 接单蓝 / 审稿橙 / 发布绿 / 验收蓝 / 回款绿 / 取消红 */
const ORDER_STATUS_TAG: Record<OrderStatus, string> = {
  [OrderStatus.NEGOTIATING]: 'info',
  [OrderStatus.ACCEPTED]: 'primary',
  [OrderStatus.REVIEWING]: 'warning',
  [OrderStatus.PUBLISHED]: 'success',
  [OrderStatus.VERIFIED]: 'primary',
  [OrderStatus.PAID_OFF]: 'success',
  [OrderStatus.CANCELED]: 'danger',
};

/** 结算状态 tag 颜色：未结算灰 / 部分结算橙 / 已结清绿 */
const SETTLEMENT_STATUS_TAG: Record<SettlementStatus, string> = {
  [SettlementStatus.UNSETTLED]: 'info',
  [SettlementStatus.PARTIAL]: 'warning',
  [SettlementStatus.SETTLED]: 'success',
};

/**
 * 拉取商单：带当前筛选条件，并累积标签池（列表/日历共用同一数据源，筛选后两视图同步）。
 * 分页只作用于列表视图——日历色条需要全量数据（跨月排期），切换视图时重新取数。
 */
async function fetchOrders(): Promise<void> {
  loading.value = true;
  try {
    const params = buildParams();
    if (viewMode.value === 'list') {
      params.page = pagination.page;
      params.pageSize = pagination.pageSize;
    }
    const result = await orderApi.list(params);
    orders.value = result.items;
    if (viewMode.value === 'list') {
      pagination.total = result.total;
    }
    collectTags(result.items);
  } catch (error) {
    ElMessage.error((error as Error).message);
  } finally {
    loading.value = false;
  }
}

/** 翻页/改每页数量：页码已由 v-model 更新，重新拉当前页 */
function onPageChange(): void {
  void fetchOrders();
}

onMounted(fetchOrders);

// 切换列表/日历时同步 URL（replace 不产生历史，浏览器返回不会在视图间来回跳）
watch(viewMode, (mode) => {
  const query = mode === 'calendar' ? { view: 'calendar' } : {};
  void router.replace({ name: 'orders', query });
  // 日历需全量数据、列表走分页，切换时按当前视图重新取数
  void fetchOrders();
});

/** 金额展示：Decimal 序列化字符串 → 两位小数；置换单（null）显示「—」 */
function formatMoney(amount: string | null): string {
  if (amount === null || amount === '') return '—';
  return `¥${Number(amount).toFixed(2)}`;
}

/** ISO → YYYY-MM-DD（存储为 UTC 零点，东八区展示仍是同一天） */
function formatDay(iso: string | null): string {
  return iso ? dayjs(iso).format('YYYY-MM-DD') : '—';
}

type DeadlineWarn = 'overdue' | 'soon' | '';

/**
 * 交付截止提醒：
 * - 无截止时间 / 已取消 / 已发布（含验收、回款）→ 不提醒
 * - 截止已过 → overdue（红）；截止在 3 天内 → soon（橙）
 */
function deadlineWarn(order: OrderItem): DeadlineWarn {
  if (!order.deliveryDeadline || order.status === OrderStatus.CANCELED) return '';
  if (
    order.status === OrderStatus.PUBLISHED ||
    order.status === OrderStatus.VERIFIED ||
    order.status === OrderStatus.PAID_OFF
  ) {
    return '';
  }
  const days = dayjs(order.deliveryDeadline).startOf('day').diff(dayjs().startOf('day'), 'day');
  if (days < 0) return 'overdue';
  if (days <= DEADLINE_SOON_DAYS) return 'soon';
  return '';
}

function openCreate(): void {
  editingOrder.value = null;
  dialogVisible.value = true;
}

function openEdit(order: OrderItem): void {
  editingOrder.value = order;
  dialogVisible.value = true;
}

/**
 * 排他冲突预警：保存成功后与列表全量数据做时间重叠匹配（半开区间），
 * 命中则弹窗列出冲突清单，提醒博主人工判断是否竞品冲突（MVP 不做品类识别）。
 * 注意：冲突匹配必须用全量商单，不能用当前筛选后的列表（筛选状态下会漏报）。
 */
async function warnExclusiveConflicts(saved: OrderItem): Promise<void> {
  // 不带分页参数 → 后端返回全量
  const all = await orderApi.list();
  const conflicts = findExclusiveConflicts(saved, all.items);
  if (conflicts.length === 0) return;
  const lines = conflicts.map(
    (order) => `${order.brandName}（${formatDay(order.exclusiveStart)} ~ ${formatDay(order.exclusiveEnd)}）`,
  );
  await ElMessageBox.alert(
    `以下商单与本次排他时间重叠，请确认是否为竞品冲突：\n\n${lines.join('\n')}`,
    '排他冲突提醒',
    { confirmButtonText: '知道了', type: 'warning' },
  );
}

/** 弹窗保存回调：刷新列表 → 排他预警 → 新建的商单自动跳详情页 */
async function onSaved(saved: OrderItem, isEdit: boolean): Promise<void> {
  await fetchOrders();
  void warnExclusiveConflicts(saved);
  if (!isEdit) {
    void router.push({ name: 'order-detail', params: { id: saved.id } });
  }
}

/**
 * 列表页快捷流转：与详情页同一状态机（utils/order-status.ts）。
 * 回款不可逆需确认框；其余单步（接单/审稿/发布/验收）直接执行。
 * 置换单验收即终态、取消/回款为终态 → 不渲染按钮（模板 v-if getNextStatus）。
 */
async function handleAdvance(order: OrderItem): Promise<void> {
  const next = getNextStatus(order.status, order.orderType);
  if (!next) return;
  if (next === OrderStatus.PAID_OFF) {
    try {
      await ElMessageBox.confirm('回款后商单完结，确定已收到款项？', '回款确认', {
        confirmButtonText: '确定回款',
        cancelButtonText: '再等等',
        type: 'warning',
      });
    } catch {
      return;
    }
  }
  try {
    await orderApi.updateStatus(order.id, next);
    ElMessage.success(`已流转到「${ORDER_STATUS_LABELS[next]}」`);
    await fetchOrders();
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

async function handleDelete(order: OrderItem): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确定删除商单「${order.brandName}」？样品与作品绑定将一并删除，不可恢复。`,
      '删除确认',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
    );
  } catch {
    return;
  }
  try {
    await orderApi.remove(order.id);
    ElMessage.success('商单已删除');
    // 删除当前页最后一条后回退一页，避免停留在空页（第 1 页除外）
    if (pagination.page > 1 && orders.value.length === 1) {
      pagination.page -= 1;
    }
    await fetchOrders();
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

function goDetail(id: string): void {
  void router.push({ name: 'order-detail', params: { id } });
}

/** 日历色条的一个「天段」：同一天格子里可能堆叠多个商单 */
interface CalendarSegment {
  order: OrderItem;
  /** 是否排期区间首日（渲染左圆角，跨天连条） */
  isStart: boolean;
  /** 是否排期区间末日（渲染右圆角） */
  isEnd: boolean;
}

/** 每格最多渲染的色条数，超出折叠为「+N」占位 */
const MAX_CALENDAR_SEGMENTS = 4;

/**
 * 日历色条数据源：Map<YYYY-MM-DD, 色段[]>（el-calendar date-cell 的 data.day 即该格式）。
 * - 排他商单（isExclusive 且起止齐全）：从排他起始到结束逐日生成色段，跨天连成一条排期条
 * - 非排他商单：退化为「交付截止单日色块」（维持现有日历可见性）
 * - 无截止时间且无排他区间的商单不进日历
 */
const calendarSegments = computed(() => {
  const map = new Map<string, CalendarSegment[]>();
  const push = (day: string, segment: CalendarSegment): void => {
    const list = map.get(day);
    if (list) {
      list.push(segment);
    } else {
      map.set(day, [segment]);
    }
  };

  for (const order of orders.value) {
    const start =
      order.isExclusive && order.exclusiveStart
        ? dayjs(order.exclusiveStart).startOf('day')
        : null;
    const end =
      order.isExclusive && order.exclusiveEnd ? dayjs(order.exclusiveEnd).startOf('day') : null;
    if (start && end && !start.isAfter(end)) {
      // 排他区间逐日生成（含首尾）；后端已校验结束晚于起始，这里再兜底防死循环
      let cursor = start;
      while (!cursor.isAfter(end)) {
        push(cursor.format('YYYY-MM-DD'), {
          order,
          isStart: cursor.isSame(start, 'day'),
          isEnd: cursor.isSame(end, 'day'),
        });
        cursor = cursor.add(1, 'day');
      }
    } else if (order.deliveryDeadline) {
      const day = dayjs(order.deliveryDeadline).format('YYYY-MM-DD');
      push(day, { order, isStart: true, isEnd: true });
    }
  }
  return map;
});

/** 当前格可见的色段（超出上限截断） */
function visibleSegments(day: string): CalendarSegment[] {
  const list = calendarSegments.value.get(day);
  return list ? list.slice(0, MAX_CALENDAR_SEGMENTS) : [];
}

/** 当前格被折叠的色段数（超出上限的部分） */
function hiddenSegmentCount(day: string): number {
  const list = calendarSegments.value.get(day);
  return list ? list.length - MAX_CALENDAR_SEGMENTS : 0;
}

/** 商单色：取消的商单统一灰色（历史排期弱化），其余按 id 哈希取调色板 */
function segmentColor(order: OrderItem): OrderColor {
  return order.status === OrderStatus.CANCELED ? CANCELED_COLOR : getOrderColor(order.id);
}

/** 色条悬停提示：排他商单显示排期区间，非排他显示交付截止 */
function segmentTitle(order: OrderItem): string {
  if (order.isExclusive && order.exclusiveStart && order.exclusiveEnd) {
    return `${order.brandName}（${formatDay(order.exclusiveStart)} ~ ${formatDay(order.exclusiveEnd)}）`;
  }
  return `${order.brandName}（交付截止 ${formatDay(order.deliveryDeadline)}）`;
}
</script>

<template>
  <!-- 筛选卡片：独立于表格卡片，列表/日历共用同一套条件。
       排版：两行 + 字段分组（组间竖线分隔）；报价区间与时间字段在第二行，按钮右对齐；
       进阶字段收进「更多筛选」折叠面板（第三行，虚线上缘分隔）。 -->
  <el-card shadow="never" class="page-card filter-card">
    <div class="filter-bar">
      <!-- 第一行：标识字段 │ 业务枚举 -->
      <div class="filter-row">
        <div class="filter-group">
          <div class="filter-item">
            <span class="filter-label">单号</span>
            <el-input v-model="filters.orderNo" placeholder="模糊搜索" clearable class="filter-input"
              @keyup.enter="fetchOrders" />
          </div>
          <div class="filter-item">
            <span class="filter-label">接单博主</span>
            <el-input v-model="filters.bloggerName" placeholder="模糊搜索" clearable class="filter-input"
              @keyup.enter="fetchOrders" />
          </div>
        </div>
        <div class="filter-group">
          <div class="filter-item">
            <span class="filter-label">平台</span>
            <el-select v-model="filters.platforms" multiple collapse-tags class="filter-select" placeholder="全部">
              <el-option v-for="opt in platformOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </div>
          <div class="filter-item">
            <span class="filter-label">商单状态</span>
            <el-select v-model="filters.statuses" multiple collapse-tags class="filter-select" placeholder="全部">
              <el-option v-for="opt in statusOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </div>
          <div class="filter-item">
            <span class="filter-label">结算状态</span>
            <el-select v-model="filters.settlementStatuses" multiple collapse-tags class="filter-select"
              placeholder="全部">
              <el-option v-for="opt in settlementOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </div>
        </div>
      </div>

      <!-- 第二行：报价区间 │ 时间范围 + 操作按钮（右对齐） -->
      <div class="filter-row">
        <div class="filter-group">
          <div class="filter-item">
            <span class="filter-label">报价</span>
            <el-input-number v-model="filters.amountMin" :min="0" :max="99999999" :precision="2" :controls="false"
              placeholder="最低" class="filter-number" />
            <span class="filter-sep">—</span>
            <el-input-number v-model="filters.amountMax" :min="0" :max="99999999" :precision="2" :controls="false"
              placeholder="最高" class="filter-number" />
          </div>
        </div>
        <div class="filter-group">
          <div class="filter-item">
            <span class="filter-label">创建时间</span>
            <el-date-picker v-model="filters.createdAtRange" type="daterange" value-format="YYYY-MM-DD"
              start-placeholder="开始" end-placeholder="结束" class="filter-range" />
          </div>
          <div class="filter-item">
            <span class="filter-label">交付截止</span>
            <el-date-picker v-model="filters.deadlineRange" type="daterange" value-format="YYYY-MM-DD"
              start-placeholder="开始" end-placeholder="结束" class="filter-range" />
          </div>
        </div>
        <div class="filter-actions">
          <el-button link type="primary" class="filter-more" @click="filterExpanded = !filterExpanded">
            {{ filterExpanded ? '收起筛选' : '更多筛选' }}
            <span class="filter-caret" :class="{ expanded: filterExpanded }"></span>
          </el-button>
          <el-button @click="resetFilters">重置</el-button>
          <el-button type="primary" @click="search">查询</el-button>
        </div>
      </div>

      <!-- 进阶筛选折叠面板：审核/样品状态后端字段未就绪，先禁用占位（二期接入） -->
      <div v-show="filterExpanded" class="filter-extra">
        <div class="filter-row">
          <div class="filter-group">
            <div class="filter-item">
              <span class="filter-label">内容形式</span>
              <el-select v-model="filters.contentForms" multiple collapse-tags class="filter-select"
                placeholder="全部">
                <el-option v-for="opt in contentFormOptions" :key="opt.value" :label="opt.label"
                  :value="opt.value" />
              </el-select>
            </div>
            <div class="filter-item">
              <span class="filter-label">合作模式</span>
              <el-select v-model="filters.orderTypes" multiple collapse-tags class="filter-select" placeholder="全部">
                <el-option v-for="opt in typeOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
              </el-select>
            </div>
            <div class="filter-item">
              <span class="filter-label">报价类型</span>
              <el-select v-model="filters.priceTypes" multiple collapse-tags class="filter-select" placeholder="全部">
                <el-option v-for="opt in priceTypeOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
              </el-select>
            </div>
            <div class="filter-item">
              <span class="filter-label">审核状态</span>
              <el-tooltip content="稿件审核状态字段二期接入" placement="top">
                <el-select disabled class="filter-select" placeholder="二期开放" />
              </el-tooltip>
            </div>
          </div>
          <div class="filter-group">
            <div class="filter-item">
              <span class="filter-label">样品状态</span>
              <el-tooltip content="样品状态随样品模块二期接入" placement="top">
                <el-select disabled class="filter-select" placeholder="二期开放" />
              </el-tooltip>
            </div>
            <div class="filter-item">
              <span class="filter-label">标签</span>
              <el-select v-model="filters.tags" multiple collapse-tags class="filter-select" placeholder="全部">
                <el-option v-for="tag in allTags" :key="tag" :label="tag" :value="tag" />
              </el-select>
            </div>
            <div class="filter-item">
              <span class="filter-label">是否延期</span>
              <el-select v-model="filters.isOverdue" clearable class="filter-select-short" placeholder="全部">
                <el-option label="是" value="yes" />
                <el-option label="否" value="no" />
              </el-select>
            </div>
          </div>
        </div>
      </div>
    </div>
  </el-card>

  <!-- 数据卡片：列表/日历双视图 + 新建/编辑弹窗 -->
  <el-card v-loading="loading" shadow="never" class="page-card">
    <template #header>
      <div class="card-header">
        <span>商单管理</span>
        <div class="header-actions">
          <el-radio-group v-model="viewMode" size="small">
            <el-radio-button value="list">列表</el-radio-button>
            <el-radio-button value="calendar">日历</el-radio-button>
          </el-radio-group>
          <el-button type="primary" @click="openCreate">新建商单</el-button>
        </div>
      </div>
    </template>

    <el-table v-if="viewMode === 'list'" :data="orders">
      <el-table-column label="商单单号" width="150" show-overflow-tooltip>
        <template #default="{ row }">
          {{ (row as OrderItem).orderNo || '—' }}
        </template>
      </el-table-column>
      <el-table-column prop="brandName" label="品牌方" min-width="140" show-overflow-tooltip />
      <el-table-column label="接单博主" width="110" show-overflow-tooltip>
        <template #default="{ row }">
          {{ (row as OrderItem).bloggerName || '—' }}
        </template>
      </el-table-column>
      <el-table-column label="类型" width="120">
        <template #default="{ row }">
          <el-tag :type="ORDER_TYPE_TAG[row.orderType as OrderType]">
            {{ ORDER_TYPE_LABELS[row.orderType as OrderType] }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="平台" width="160">
        <template #default="{ row }">
          <el-tag
            v-for="platform in row.platform"
            :key="platform"
            class="platform-tag"
            type="info"
            size="small"
          >
            {{ ORDER_PLATFORM_LABELS[platform as keyof typeof ORDER_PLATFORM_LABELS] }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="ORDER_STATUS_TAG[row.status as OrderStatus]">
            {{ ORDER_STATUS_LABELS[row.status as OrderStatus] }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="结算状态" width="100">
        <template #default="{ row }">
          <el-tag :type="SETTLEMENT_STATUS_TAG[row.settlementStatus as SettlementStatus]">
            {{ SETTLEMENT_STATUS_LABELS[row.settlementStatus as SettlementStatus] }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="内容形式" width="90">
        <template #default="{ row }">
          {{ (row as OrderItem).contentForm ? CONTENT_FORM_LABELS[(row as OrderItem).contentForm as ContentForm] : '—' }}
        </template>
      </el-table-column>
      <el-table-column label="约定报价" width="120">
        <template #default="{ row }">
          <!-- 置换单商单金额恒为 null，显示「—」 -->
          {{ (row as OrderItem).orderType === OrderType.EXCHANGE ? '—' : formatMoney((row as OrderItem).amount) }}
        </template>
      </el-table-column>
      <el-table-column prop="deliveryDeadline" label="交付截止" width="170" sortable>
        <template #default="{ row }">
          <span class="deadline-cell">
            {{ formatDay((row as OrderItem).deliveryDeadline) }}
            <el-tag
              v-if="deadlineWarn(row as OrderItem) === 'overdue'"
              type="danger"
              size="small"
            >
              已逾期
            </el-tag>
            <el-tag
              v-else-if="deadlineWarn(row as OrderItem) === 'soon'"
              type="warning"
              size="small"
            >
              临近截止
            </el-tag>
          </span>
        </template>
      </el-table-column>
      <el-table-column label="对接人" width="130" show-overflow-tooltip>
        <template #default="{ row }">
          {{ (row as OrderItem).contactName || (row as OrderItem).contactWechat || '—' }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="270" fixed="right">
        <template #default="{ row }">
          <!-- 快捷流转按钮：按状态显示「接单/审稿/发布/验收/回款」，终态不显示 -->
          <el-button
            v-if="getNextStatus((row as OrderItem).status, (row as OrderItem).orderType)"
            link
            type="primary"
            @click="handleAdvance(row as OrderItem)"
          >
            {{ getNextLabel((row as OrderItem).status, (row as OrderItem).orderType) }}
          </el-button>
          <el-button link @click="goDetail((row as OrderItem).id)">
            查看
          </el-button>
          <el-button link @click="openEdit(row as OrderItem)">
            编辑
          </el-button>
          <el-button link type="danger" @click="handleDelete(row as OrderItem)">
            删除
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <!-- 列表分页：日历视图不分页（全量色条），故仅列表视图渲染 -->
    <div v-if="viewMode === 'list'" class="table-pagination">
      <el-pagination
        v-model:current-page="pagination.page"
        v-model:page-size="pagination.pageSize"
        :total="pagination.total"
        :page-sizes="[10, 20, 50]"
        layout="total, sizes, prev, pager, next, jumper"
        background
        @change="onPageChange"
      />
    </div>

    <!-- 日历视图：排期色条——排他商单按起止区间跨天色条，非排他按交付截止单日；点击跳详情 -->
    <el-calendar v-else v-model="calendarDate" class="orders-calendar">
      <template #date-cell="{ data }">
        <div class="calendar-cell">
          <span class="calendar-day">{{ data.day.split('-')[2] }}</span>
          <!-- 仅当月格渲染色条，前后月填充格留空 -->
          <template v-if="data.type === 'current-month'">
            <div
              v-for="segment in visibleSegments(data.day)"
              :key="`${segment.order.id}-${data.day}`"
              class="calendar-segment"
              :class="{ 'is-start': segment.isStart, 'is-end': segment.isEnd }"
              :style="{
                backgroundColor: segmentColor(segment.order).bg,
                color: segmentColor(segment.order).text,
              }"
              :title="segmentTitle(segment.order)"
              @click="goDetail(segment.order.id)"
            >
              {{ segment.order.brandName }}
            </div>
            <div v-if="hiddenSegmentCount(data.day) > 0" class="calendar-more">
              +{{ hiddenSegmentCount(data.day) }}
            </div>
          </template>
        </div>
      </template>
    </el-calendar>

    <OrderFormDialog v-model="dialogVisible" :order="editingOrder" @saved="onSaved" />
  </el-card>
</template>

<style scoped>
.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* 筛选卡片：独立于表格卡片，与下方数据卡片保持 16px 间距，内边距收紧让浅灰块贴合卡片 */
.filter-card {
  margin-bottom: 16px;
}

.filter-card :deep(.el-card__body) {
  padding: 14px;
}

/* 列表分页器：右对齐、与表格留间距；日历视图无分页不渲染此节点 */
.table-pagination {
  display: flex;
  justify-content: flex-end;
  padding-top: 14px;
}

/* 筛选栏：无底色，行式紧凑排布；标签右对齐、控件等宽，视觉成列 */
.filter-bar {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* 一行：字段组横向排列，窄屏自动折行 */
.filter-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 16px;
}

/* 字段组：语义分组（标识/业务枚举/时间…），组间浅色竖线分隔，组内字段紧凑 */
.filter-group {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 12px;
}

.filter-group + .filter-group {
  padding-left: 16px;
  border-left: 1px solid var(--app-border);
}

/* 两行首个分组统一固定宽度，让两行的第一条竖线垂直对齐：
   392px = 2 × (label 64 + gap 6 + input 120) + 组内 item gap 12（第一行标识组的实际宽度）。
   第二行报价组（2 × number 88 ≈ 270px）右侧自然留白，时间组被推到与第一行竖线对齐的位置；
   若第一行首组控件宽度调整，此值需同步重算。 */
.filter-row > .filter-group:first-child {
  width: 392px;
}

/* 字段：label 固定宽右对齐 + 控件固定宽，保证跨行对齐成列 */
.filter-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.filter-label {
  width: 64px;
  text-align: right;
  font-size: calc(13px * var(--app-ui-scale));
  color: var(--app-text-secondary);
  white-space: nowrap;
}

/* 控件尺寸统一：input/select/数字框/日期范围各自固定宽度 */
.filter-input {
  width: 120px;
}

.filter-select {
  width: 130px;
}

.filter-select-short {
  width: 110px;
}

.filter-number {
  width: 88px;
}

.filter-range {
  width: 220px;
}

.filter-sep {
  color: var(--app-text-secondary);
}

/* 控件高度拉齐：el-input-number 三档高度写死（30px）不吃全局 --el-component-size 放大，
   与放大的 input/select（≈35px）错位；input/select 的 wrapper 同样显式对齐兜底 */
.filter-bar :deep(.el-input-number) {
  height: var(--el-component-size);
}

.filter-bar :deep(.el-input__wrapper),
.filter-bar :deep(.el-select__wrapper) {
  min-height: var(--el-component-size);
}

/* 操作按钮组：推到行尾右对齐；层级：更多筛选（link）< 重置 < 查询（primary） */
.filter-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}

.filter-more {
  font-size: calc(13px * var(--app-ui-scale));
}

/* CSS 三角箭头（项目未装图标库），展开旋转 180° */
.filter-caret {
  display: inline-block;
  width: 0;
  height: 0;
  border-left: 4px solid transparent;
  border-right: 4px solid transparent;
  border-top: 5px solid currentColor;
  margin-left: 2px;
  transition: transform 0.2s ease;
}

.filter-caret.expanded {
  transform: rotate(180deg);
}

/* 进阶筛选折叠面板：虚线上缘与主筛选区隔，内部复用行/组排布 */
.filter-extra {
  padding-top: 10px;
  border-top: 1px dashed var(--app-border);
}

/* 窄屏：去掉组间竖线（折行后竖线悬空不好看），首组固定宽度一并恢复自适应 */
@media (max-width: 768px) {
  .filter-group + .filter-group {
    padding-left: 0;
    border-left: none;
  }
  .filter-row > .filter-group:first-child {
    width: auto;
  }
}

.platform-tag {
  margin-right: 4px;
}

.deadline-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.orders-calendar :deep(.el-calendar-day) {
  height: auto;
  min-height: 112px;
}

.calendar-cell {
  padding: 4px;
}

.calendar-day {
  display: block;
  margin-bottom: 4px;
  font-size: calc(13px * var(--app-ui-scale));
}

/* 排期色条：连续格子拼接成一条跨天排期条，首日左圆角、末日右圆角、中间日直角 */
.calendar-segment {
  margin-bottom: 2px;
  padding: 2px 6px;
  border-radius: 0;
  font-size: calc(12px * var(--app-ui-scale));
  line-height: calc(16px * var(--app-ui-scale));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.calendar-segment.is-start {
  border-top-left-radius: 4px;
  border-bottom-left-radius: 4px;
}

.calendar-segment.is-end {
  border-top-right-radius: 4px;
  border-bottom-right-radius: 4px;
}

.calendar-more {
  padding: 0 6px;
  font-size: calc(12px * var(--app-ui-scale));
  color: var(--app-text-secondary);
}
</style>

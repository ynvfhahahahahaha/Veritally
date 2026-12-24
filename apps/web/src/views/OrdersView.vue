<script setup lang="ts">
/**
 * 商单列表页：
 * 1. 列表/日历双视图切换——日历按「交付截止时间」展示商单，是档期可视化工具
 * 2. 交付截止标红——已逾期（红）/ 3 天内临近截止（橙），仅对「未发布且未取消」的商单生效；
 *    发布后说明已履约，不再提醒（这是评审拍板替代「档期冲突弹窗」的方案）
 * 3. 排他冲突预警——保存商单后，与「开启排他且排他区间重叠」的已有商单做时间匹配，
 *    只列清单不做品类/AI 判断，是否竞品冲突由博主人工判断；
 *    已失效的排他不提示（验收/回款/取消或排他结束日已过，口径见 utils/exclusive.ts），
 *    但日历上仍保留灰色弱化的色条记录
 * 4. 新建商单保存成功后自动跳转商单详情页（产品规则：新增只填基础信息）
 */
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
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
import type { OrderItem, OrderListParams, OrderStats } from '@/api/orders';
import { orderApi } from '@/api/orders';
import OrderFormDialog from '@/components/orders/OrderFormDialog.vue';
import { findExclusiveConflicts, isExclusiveExpired } from '@/utils/exclusive';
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

/* ---------- 总览统计卡（页面顶部四卡；全局数据，不受筛选条件影响） ---------- */

/**
 * 统计卡展示值（count-up 动画的当前帧数值）：
 * 数量类为整数，金额类为数字（展示时再格式化成千分位 + 两位小数）。
 * 与后端 OrderStats 对应：inProgress / monthNew 是笔数，pendingAmount / settledAmount 是金额。
 */
const displayStats = reactive({
  inProgress: 0,
  monthNew: 0,
  pendingAmount: 0,
  settledAmount: 0,
});

/** 「本月新签（2026年12月）」标签里的月份：按当前系统月份动态生成，不写死 */
const monthLabel = dayjs().format('YYYY年M月');

/** 是否开启了系统「减少动态效果」：开启时跳过 count-up 直接显示终值 */
const reducedMotion =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** count-up 的 rAF 句柄：新一次动画开始前取消旧的，避免两个动画同时写同一批数值 */
let statsRaf = 0;

/** 数值滚动动画（一次性，~500ms，ease-out cubic）：从当前展示值过渡到目标值 */
function animateStats(next: OrderStats): void {
  const targets = {
    inProgress: next.inProgress,
    monthNew: next.monthNew,
    pendingAmount: Number(next.pendingAmount),
    settledAmount: Number(next.settledAmount),
  };
  // 结束旧动画
  cancelAnimationFrame(statsRaf);
  //   `reducedMotion` 一般是读取系统 “减弱动画” 设置（无障碍）。
  // 用户关掉动画偏好时，直接赋值，跳过滚动效果，立刻变成目标数字
  if (reducedMotion) {
    Object.assign(displayStats, targets);
    return;
  }
  // 开始新动画
  const start = { ...displayStats };
  const duration = 500;
  // **高精度时间戳**：用于计算动画进度，避免帧率不一致导致的动画不一致
  const startAt = performance.now();
  const tick = (now: number): void => {
    const progress = Math.min((now - startAt) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    displayStats.inProgress = Math.round(
      start.inProgress + (targets.inProgress - start.inProgress) * eased,
    );
    displayStats.monthNew = Math.round(start.monthNew + (targets.monthNew - start.monthNew) * eased);
    displayStats.pendingAmount =
      start.pendingAmount + (targets.pendingAmount - start.pendingAmount) * eased;
    displayStats.settledAmount =
      start.settledAmount + (targets.settledAmount - start.settledAmount) * eased;
    if (progress < 1) statsRaf = requestAnimationFrame(tick);
  };
  statsRaf = requestAnimationFrame(tick);
}

/** 上一次统计值：用于比对哪些字段发生变化（只让真正变化的数值弹跳） */
let lastStats: OrderStats | null = null;

/**
 * 数值弹跳触发计数（按字段）：作为 .overview-value 的 :key，
 * key 变化会让元素重挂载从而重播 CSS value-pop 动画（不改 DOM 结构的通用技巧）。
 */
const statsTick = reactive({
  inProgress: 0,
  monthNew: 0,
  pendingAmount: 0,
  settledAmount: 0,
});

/** 拉取总览统计：失败不弹错（不打断列表主流程），统计卡保持旧值 */
async function fetchStats(): Promise<void> {
  try {
    const next = await orderApi.stats();
    // 与上一次比对，只让变化字段触发数值弹跳（首次加载不弹，入场动画已覆盖）
    if (lastStats) {
      if (next.inProgress !== lastStats.inProgress) statsTick.inProgress += 1;
      if (next.monthNew !== lastStats.monthNew) statsTick.monthNew += 1;
      if (next.pendingAmount !== lastStats.pendingAmount) statsTick.pendingAmount += 1;
      if (next.settledAmount !== lastStats.settledAmount) statsTick.settledAmount += 1;
    }
    lastStats = next;
    animateStats(next);
  } catch {
    // 统计接口失败静默处理：列表主流程的报错由 fetchOrders 负责提示
  }
}

/**
 * 统计卡指针跟随交互：仅左右 3D 倾斜（高光已整体去掉）。
 * 把指针水平位置归一化成 --tilt-x（rotateY 角度），动画全部由样式层消费：
 * - --tilt-x：rotateY 角度（±8°，卡片水平中心 = 0°；无上下 rotateX 倾斜）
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

/** 金额统计展示：千分位 + 两位小数（如 ¥12,345.60） */
function formatStatMoney(value: number): string {
  return `¥${value.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

onUnmounted(() => cancelAnimationFrame(statsRaf));

/* ---------- 筛选栏（列表/日历共用同一套筛选条件与数据源） ---------- */

/** 筛选表单状态：全部可空，空值 = 不筛 */
interface FilterState {
  /** 品牌/商单/单号合一关键词（后端 OR 模糊匹配 brandName / name / orderNo） */
  keyword: string;
  platforms: OrderPlatform[];
  statuses: OrderStatus[];
  settlementStatuses: SettlementStatus[];
  /** 报价区间用普通文本输入（与新建弹窗的「约定报价」同款 el-input），提交时校验格式 */
  amountMin: string;
  amountMax: string;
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
    keyword: '',
    platforms: [],
    statuses: [],
    settlementStatuses: [],
    amountMin: '',
    amountMax: '',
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
/** 全量自定义标签池（筛选下拉选项）：来源为后端 GET /orders/tags 全库查询，与分页/筛选条件互不影响 */
const allTags = ref<string[]>([]);
/** 列表分页状态：total 由后端返回；日历视图不分页（全量取数，与分页状态互不影响） */
const pagination = reactive({ page: 1, pageSize: 10, total: 0 });

/** 把筛选表单翻译成接口查询参数；日期按东八区整天转 UTC ISO（与商单表单的日期约定一致） */
function buildParams(): OrderListParams {
  const params: OrderListParams = {};
  const keyword = filters.keyword.trim();
  if (keyword) params.keyword = keyword;
  if (filters.platforms.length > 0) params.platforms = filters.platforms;
  if (filters.statuses.length > 0) params.statuses = filters.statuses;
  if (filters.settlementStatuses.length > 0) params.settlementStatuses = filters.settlementStatuses;
  // 金额格式与后端 DTO 校验一致（正整数最多 8 位、小数最多 2 位）：不合法输入不发送，避免 400
  const amountMin = filters.amountMin.trim();
  const amountMax = filters.amountMax.trim();
  if (/^\d{1,8}(\.\d{1,2})?$/.test(amountMin)) params.amountMin = amountMin;
  if (/^\d{1,8}(\.\d{1,2})?$/.test(amountMax)) params.amountMax = amountMax;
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

/**
 * 拉取全量自定义标签池（筛选下拉选项）。
 * 不能从当前列表收集（分页只覆盖当前页、筛选会过滤掉其他商单），必须走后端全库查询。
 */
async function fetchTags(): Promise<void> {
  try {
    const res = await orderApi.listTags();
    allTags.value = res.tags;
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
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
 * 拉取商单：带当前筛选条件（列表/日历共用同一数据源，筛选后两视图同步）。
 * 分页只作用于列表视图——日历色条需要全量数据（跨月排期），切换视图时重新取数。
 */
async function fetchOrders(): Promise<void> {
  // 正在加载中
  loading.value = true;
  try {
    // 构建查询参数
    const params = buildParams();
    // 如果是列表视图，添加分页参数
    if (viewMode.value === 'list') {
      params.page = pagination.page;
      params.pageSize = pagination.pageSize;
    }
    // 查询商单列表接口
    const result = await orderApi.list(params);
    // 更新商单列表
    orders.value = result.items;
    // 列表的话还要更新分页信息
    if (viewMode.value === 'list') {
      pagination.total = result.total;
    }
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

// 挂载时并行拉取列表、总览统计与全量标签池（统计与标签池不受筛选影响，只在数据变更后单独刷新）
onMounted(() => {
  // 查询商单列表
  void fetchOrders();
  // 查询总览统计
  void fetchStats();
  // 从接口获取所有的自定义标签池
  void fetchTags();
});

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
  // 新建时清空编辑订单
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

/** 弹窗保存回调：刷新列表 → 刷新总览统计 → 排他预警 → 新建的商单自动跳详情页 */
async function onSaved(saved: OrderItem, isEdit: boolean): Promise<void> {
  await fetchOrders();
  void fetchStats();
  // 新建/编辑可能引入新标签，刷新全量标签池让筛选下拉立即可选
  void fetchTags();
  void warnExclusiveConflicts(saved);
  if (!isEdit) {
    void router.push({ name: 'order-detail', params: { id: saved.id } });
  }
}

/** 回款确认弹窗里的实收金额校验：与后端 DTO 保持同一正则（整数最多 8 位、小数最多 2 位） */
const RECEIVED_AMOUNT_PATTERN = /^\d{1,8}(\.\d{1,2})?$/;

/**
 * 列表页快捷流转：与详情页同一状态机（utils/order-status.ts）。
 * 流转到回款(PAID_OFF)时弹输入框填「实收金额」（默认带出约定报价，可修改；必填且校验格式），
 * 后端会同时把 settlementStatus 置为「已结清」；其余单步（接单/审稿/发布/验收）直接执行。
 * 置换单验收即终态、取消/回款为终态 → 不渲染按钮（模板 v-if getNextStatus）。
 */
async function handleAdvance(order: OrderItem): Promise<void> {
  const next = getNextStatus(order.status, order.orderType);
  if (!next) return;
  let receivedAmount: string | undefined;
  if (next === OrderStatus.PAID_OFF) {
    try {
      const { value } = await ElMessageBox.prompt(
        '回款后商单完结，结算状态将自动置为「已结清」。请输入实收金额：',
        '回款确认',
        {
          confirmButtonText: '确定回款',
          cancelButtonText: '再等等',
          inputValue: order.amount ?? '',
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
    await orderApi.updateStatus(order.id, next, receivedAmount);
    ElMessage.success(`已流转到「${ORDER_STATUS_LABELS[next]}」`);
    await fetchOrders();
    void fetchStats();
  } catch (error) {
    ElMessage.error((error as Error).message);
  }
}

async function handleDelete(order: OrderItem): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确定删除商单「${order.brandName}」？删除后不再在列表与统计中显示（软删除，数据保留，可联系恢复）。`,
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
    void fetchStats();
    // 删除的商单可能带着唯一标签，刷新全量标签池让该标签从筛选下拉消失
    void fetchTags();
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

/** 商单色：失效排他（验收/回款/取消/排他结束日已过）与取消商单统一灰色弱化，其余按 id 哈希取调色板 */
function segmentColor(order: OrderItem): OrderColor {
  // 排他已失效（验收/回款/取消或排他结束日已过）→ 统一灰色弱化：历史记录保留但不抢眼
  if (isExclusiveExpired(order)) return CANCELED_COLOR;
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
  <!-- 总览统计卡：4 个白色小卡（进行中/本月新签/待收款总额/已结清金额）。
       数据来自 GET /orders/stats（全局口径，不受筛选条件影响）。
       动效（用户定稿）：错峰果冻回弹入场 + 指针左右 3D 倾斜跟随 + 数值卡 count-up + 数据变化数值弹跳 + 色点呼吸 -->
  <div class="overview-panel">
    <div class="overview-card" style="--dot-color: #17b890; --stagger: 0ms" @pointermove="handleCardPointer"
      @pointerleave="handleCardLeave">
      <span class="overview-label">
        <i class="overview-dot"></i>
        进行中
      </span>
      <span :key="statsTick.inProgress" class="overview-value">
        {{ displayStats.inProgress }}
        <span class="overview-unit">笔</span>
      </span>
    </div>
    <div class="overview-card" style="--dot-color: #10b981; --stagger: 60ms" @pointermove="handleCardPointer"
      @pointerleave="handleCardLeave">
      <span class="overview-label">
        <i class="overview-dot"></i>
        本月新签（{{ monthLabel }}）
      </span>
      <span :key="statsTick.monthNew" class="overview-value">
        {{ displayStats.monthNew }}
        <span class="overview-unit">笔</span>
      </span>
    </div>
    <div class="overview-card" style="--dot-color: #f59e0b; --stagger: 120ms" @pointermove="handleCardPointer"
      @pointerleave="handleCardLeave">
      <span class="overview-label">
        <i class="overview-dot"></i>
        待收款总额
      </span>
      <span :key="statsTick.pendingAmount" class="overview-value">
        {{ formatStatMoney(displayStats.pendingAmount) }}
      </span>
    </div>
    <div class="overview-card" style="--dot-color: #0ea5a0; --stagger: 180ms" @pointermove="handleCardPointer"
      @pointerleave="handleCardLeave">
      <span class="overview-label">
        <i class="overview-dot"></i>
        已结清金额
      </span>
      <span :key="statsTick.settledAmount" class="overview-value">
        {{ formatStatMoney(displayStats.settledAmount) }}
      </span>
    </div>
  </div>

  <!-- 筛选卡片：独立于表格卡片，列表/日历共用同一套条件。
       排版：一行 4 等分自适应网格，label 在上、控件在下（宽 100%）；
       进阶字段收进「更多筛选」折叠面板；操作按钮（更多筛选/重置/查询/新建）独立一行。 -->
  <el-card shadow="never" class="page-card filter-card">
    <div class="filter-bar">
      <!-- 主筛选：7 项 × 4 列网络；窄屏自动降列数 -->
      <div class="filter-grid">
        <div class="filter-cell">
          <span class="filter-label">品牌 / 商单</span>
          <el-input v-model="filters.keyword" placeholder="品牌名 / 商单名 / 单号模糊搜索" clearable class="filter-control"
            @keyup.enter="fetchOrders" />
        </div>
        <div class="filter-cell">
          <span class="filter-label">平台</span>
          <el-select v-model="filters.platforms" multiple collapse-tags class="filter-control" placeholder="全部">
            <el-option v-for="opt in platformOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
          </el-select>
        </div>
        <div class="filter-cell">
          <span class="filter-label">商单状态</span>
          <el-select v-model="filters.statuses" multiple collapse-tags class="filter-control" placeholder="全部">
            <el-option v-for="opt in statusOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
          </el-select>
        </div>
        <div class="filter-cell">
          <span class="filter-label">结算状态</span>
          <el-select v-model="filters.settlementStatuses" multiple collapse-tags class="filter-control"
            placeholder="全部">
            <el-option v-for="opt in settlementOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
          </el-select>
        </div>
        <div class="filter-cell">
          <span class="filter-label">报价区间</span>
          <div class="filter-range-pair">
            <el-input v-model="filters.amountMin" placeholder="最低" class="filter-number" @keyup.enter="fetchOrders" />
            <span class="filter-sep">—</span>
            <el-input v-model="filters.amountMax" placeholder="最高" class="filter-number" @keyup.enter="fetchOrders" />
          </div>
        </div>
        <div class="filter-cell">
          <span class="filter-label">创建时间</span>
          <el-date-picker v-model="filters.createdAtRange" type="daterange" value-format="YYYY-MM-DD"
            start-placeholder="开始" end-placeholder="结束" class="filter-control" />
        </div>
        <div class="filter-cell">
          <span class="filter-label">交付截止</span>
          <el-date-picker v-model="filters.deadlineRange" type="daterange" value-format="YYYY-MM-DD"
            start-placeholder="开始" end-placeholder="结束" class="filter-control" />
        </div>
      </div>

      <!-- 进阶筛选折叠面板 -->
      <div v-show="filterExpanded" class="filter-extra">
        <div class="filter-grid">
          <div class="filter-cell">
            <span class="filter-label">内容形式</span>
            <el-select v-model="filters.contentForms" multiple collapse-tags class="filter-control" placeholder="全部">
              <el-option v-for="opt in contentFormOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </div>
          <div class="filter-cell">
            <span class="filter-label">合作模式</span>
            <el-select v-model="filters.orderTypes" multiple collapse-tags class="filter-control" placeholder="全部">
              <el-option v-for="opt in typeOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </div>
          <div class="filter-cell">
            <span class="filter-label">报价类型</span>
            <el-select v-model="filters.priceTypes" multiple collapse-tags class="filter-control" placeholder="全部">
              <el-option v-for="opt in priceTypeOptions" :key="opt.value" :label="opt.label" :value="opt.value" />
            </el-select>
          </div>
          <div class="filter-cell">
            <span class="filter-label">标签</span>
            <el-select v-model="filters.tags" multiple collapse-tags class="filter-control" placeholder="全部">
              <el-option v-for="tag in allTags" :key="tag" :label="tag" :value="tag" />
            </el-select>
          </div>
          <div class="filter-cell">
            <span class="filter-label">是否延期</span>
            <el-select v-model="filters.isOverdue" clearable class="filter-control" placeholder="全部">
              <el-option label="是" value="yes" />
              <el-option label="否" value="no" />
            </el-select>
          </div>
        </div>
      </div>

      <!-- 操作按钮独立一行：左 = 更多筛选（link），右 = 重置 / 查询 / 新建商单 -->
      <div class="filter-actions">
        <el-button link type="primary" class="filter-more" @click="filterExpanded = !filterExpanded">
          {{ filterExpanded ? '收起筛选' : '更多筛选' }}
          <span class="filter-caret" :class="{ expanded: filterExpanded }"></span>
        </el-button>
        <div class="filter-actions-right">
          <el-button @click="resetFilters">重置</el-button>
          <el-button type="primary" @click="search">查询</el-button>
          <el-button type="primary" @click="openCreate">新建商单</el-button>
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
        </div>
      </div>
    </template>

    <!-- 行点击打开详情（row-click 返回 (row, column, event)，只需要 row；显式标注参数类型避免隐式 any） -->
    <el-table v-if="viewMode === 'list'" :data="orders" @row-click="(row: OrderItem) => goDetail(row.id)">
      <!-- 品牌方 + 商单名合并为一列：上下两行堆叠（品牌方在上加粗加深，商单名在下次级样式，空则不显示）。
           列收窄到 min-width 130，超长单行省略（CSS ellipsis），鼠标悬停用 el-tooltip 显示完整文字 -->
      <el-table-column label="品牌方 / 商单名" min-width="130">
        <template #default="{ row }">
          <div class="brand-stack">
            <el-tooltip :content="(row as OrderItem).brandName" placement="top" :show-after="200">
              <span class="brand-cell">{{ (row as OrderItem).brandName }}</span>
            </el-tooltip>
            <el-tooltip v-if="(row as OrderItem).name" :content="(row as OrderItem).name ?? ''" placement="top"
              :show-after="200">
              <span class="order-name-cell">{{ (row as OrderItem).name }}</span>
            </el-tooltip>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="类型">
        <template #default="{ row }">
          <el-tag :type="ORDER_TYPE_TAG[row.orderType as OrderType]">
            {{ ORDER_TYPE_LABELS[row.orderType as OrderType] }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="平台">
        <template #default="{ row }">
          <!-- 平台标签按平台主题色着色：类名 platform-tag--<平台枚举小写>，配色见 scoped 样式 -->
          <el-tag v-for="platform in row.platform" :key="platform" class="platform-tag"
            :class="`platform-tag--${String(platform).toLowerCase()}`" size="small">
            {{ ORDER_PLATFORM_LABELS[platform as keyof typeof ORDER_PLATFORM_LABELS] }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="状态">
        <template #default="{ row }">
          <el-tag :type="ORDER_STATUS_TAG[row.status as OrderStatus]">
            {{ ORDER_STATUS_LABELS[row.status as OrderStatus] }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="结算状态">
        <template #default="{ row }">
          <el-tag :type="SETTLEMENT_STATUS_TAG[row.settlementStatus as SettlementStatus]">
            {{ SETTLEMENT_STATUS_LABELS[row.settlementStatus as SettlementStatus] }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="内容形式">
        <template #default="{ row }">
          {{ (row as OrderItem).contentForm ? CONTENT_FORM_LABELS[(row as OrderItem).contentForm as ContentForm] : '—'
          }}
        </template>
      </el-table-column>
      <el-table-column label="约定报价">
        <template #default="{ row }">
          <!-- 置换单商单金额恒为 null，显示「—」 -->
          {{ (row as OrderItem).orderType === OrderType.EXCHANGE ? '—' : formatMoney((row as OrderItem).amount) }}
        </template>
      </el-table-column>
      <el-table-column label="实收金额">
        <template #default="{ row }">
          <!-- 实收金额仅确认回款时写入，未回款为 null，formatMoney 统一显示「—」 -->
          {{ formatMoney((row as OrderItem).receivedAmount) }}
        </template>
      </el-table-column>
      <el-table-column prop="deliveryDeadline" label="交付截止" sortable>
        <template #default="{ row }">
          <span class="deadline-cell">
            {{ formatDay((row as OrderItem).deliveryDeadline) }}
            <el-tag v-if="deadlineWarn(row as OrderItem) === 'overdue'" type="danger" size="small">
              已逾期
            </el-tag>
            <el-tag v-else-if="deadlineWarn(row as OrderItem) === 'soon'" type="warning" size="small">
              临近截止
            </el-tag>
          </span>
        </template>
      </el-table-column>
      <el-table-column label="对接人" show-overflow-tooltip>
        <template #default="{ row }">
          {{ (row as OrderItem).contact || '—' }}
        </template>
      </el-table-column>
      <!-- 操作列按钮全部 @click.stop：阻止事件冒泡，避免触发行点击打开详情 -->
      <el-table-column label="操作" width="220" fixed="right">
        <template #default="{ row }">
          <!-- 快捷流转按钮：按状态显示「接单/审稿/发布/验收/回款」，终态不显示 -->
          <el-button v-if="getNextStatus((row as OrderItem).status, (row as OrderItem).orderType)" link type="primary"
            @click.stop="handleAdvance(row as OrderItem)">
            {{ getNextLabel((row as OrderItem).status, (row as OrderItem).orderType) }}
          </el-button>
          <el-button link @click.stop="openEdit(row as OrderItem)">
            编辑
          </el-button>
          <el-button link type="danger" @click.stop="handleDelete(row as OrderItem)">
            删除
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <!-- 列表分页：日历视图不分页（全量色条），故仅列表视图渲染 -->
    <div v-if="viewMode === 'list'" class="table-pagination">
      <el-pagination v-model:current-page="pagination.page" v-model:page-size="pagination.pageSize"
        :total="pagination.total" :page-sizes="[10, 20, 50]" layout="total, sizes, prev, pager, next, jumper" background
        @change="onPageChange" />
    </div>

    <!-- 日历视图：排期色条——排他商单按起止区间跨天色条，非排他按交付截止单日；点击跳详情 -->
    <el-calendar v-else v-model="calendarDate" class="orders-calendar">
      <template #date-cell="{ data }">
        <div class="calendar-cell">
          <span class="calendar-day">{{ data.day.split('-')[2] }}</span>
          <!-- 仅当月格渲染色条，前后月填充格留空 -->
          <template v-if="data.type === 'current-month'">
            <div v-for="segment in visibleSegments(data.day)" :key="`${segment.order.id}-${data.day}`"
              class="calendar-segment" :class="{ 'is-start': segment.isStart, 'is-end': segment.isEnd }" :style="{
                backgroundColor: segmentColor(segment.order).bg,
                color: segmentColor(segment.order).text,
              }" :title="segmentTitle(segment.order)" @click="goDetail(segment.order.id)">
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

/* ========== 总览统计卡 ========== */

/* 薄荷绿渐变底板：4 个白色统计小卡浮在上面 */
.overview-panel {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  /* 行距 16 / 列距 28：列距与下方 .filter-grid 保持一致，四列对齐且更疏朗 */
  gap: 16px 28px;
  margin-bottom: 16px;
  /* padding: 18px; */
  border-radius: var(--app-radius-lg);
  /* background: linear-gradient(135deg, #c9f2e4 0%, #a8ead6 45%, #8fe3cb 100%); */
  /* box-shadow: 0 10px 26px rgba(23, 184, 144, 0.12); */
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
  /* 250ms 让倾斜跟随带一点磁滞感（灵动），离开时同样平滑回正 */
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

/* 报价区间：双输入框 + 分隔符一行排开 */
.filter-range-pair {
  display: flex;
  align-items: center;
  gap: 6px;
}

.filter-number {
  flex: 1;
  min-width: 0;
  width: auto;
}

/* 筛选栏控件全部走 Element Plus 默认样式（与新建商单弹窗的表单控件完全一致），
   不写 :deep 覆盖；高度/圆角/边框统一由全局 --el-component-size 与 --el-border-radius-base 控制 */

/* 进阶筛选折叠面板：虚线上缘与主筛选区隔 */
.filter-extra {
  padding-top: 12px;
  border-top: 1px dashed var(--app-border);
}

/* 操作按钮行：独立一行，上与筛选网格虚线分隔；左更多筛选、右按钮组 */
.filter-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 12px;
  border-top: 1px dashed var(--app-border);
}

.filter-actions-right {
  display: flex;
  align-items: center;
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

/* 表格品牌方 + 商单名合并列：两行堆叠，品牌方在上加粗加深重点突出，商单名在下次级样式；
   各自单行省略，mouse 悬停用原生 title 显示完整文本（不用列的 show-overflow-tooltip，双行结构检测不准） */
/* 列表行可点击（点击整行打开详情）：手型光标提示可点 */
.el-table :deep(.el-table__row) {
  cursor: pointer;
}

.brand-stack {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  line-height: 1.35;
}

.brand-cell {
  font-weight: 600;
  color: var(--app-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.order-name-cell {
  /* 左缩进让商单名与上方品牌方错开，视觉上形成从属层级 */
  padding-left: 12px;
  font-size: calc(12px * var(--app-ui-scale));
  font-weight: 500;
  color: var(--app-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.platform-tag {
  margin-right: 4px;
}

/* 平台标签主题色（浅底深字，各平台品牌色）：
   覆盖 Element Plus el-tag 的三个 CSS 变量即可着色，无需 :type
   抖音=黑、快手=橙红、小红书=红、视频号=橙、微博=红橙、哔哩哔哩=粉、知乎=蓝、今日头条=红、西瓜视频=红橙、其他=中性灰 */
.platform-tag--douyin {
  --el-tag-bg-color: #f2f3f5;
  --el-tag-border-color: #e4e6eb;
  --el-tag-text-color: #1f2329;
}

.platform-tag--kuaishou {
  --el-tag-bg-color: #fff1eb;
  --el-tag-border-color: #ffd8c7;
  --el-tag-text-color: #ff4906;
}

.platform-tag--xiaohongshu {
  --el-tag-bg-color: #ffeff0;
  --el-tag-border-color: #ffd4d6;
  --el-tag-text-color: #ff2442;
}

.platform-tag--videohao {
  --el-tag-bg-color: #fff4e6;
  --el-tag-border-color: #ffe0bf;
  --el-tag-text-color: #fa8c16;
}

.platform-tag--weibo {
  --el-tag-bg-color: #fff0ec;
  --el-tag-border-color: #ffd5c8;
  --el-tag-text-color: #e6162d;
}

.platform-tag--bilibili {
  --el-tag-bg-color: #fff0f5;
  --el-tag-border-color: #ffd3e2;
  --el-tag-text-color: #fb7299;
}

.platform-tag--zhihu {
  --el-tag-bg-color: #eaf3ff;
  --el-tag-border-color: #c9e0ff;
  --el-tag-text-color: #0066ff;
}

.platform-tag--toutiao {
  --el-tag-bg-color: #fff0f0;
  --el-tag-border-color: #ffd1d1;
  --el-tag-text-color: #f04142;
}

.platform-tag--xigua {
  --el-tag-bg-color: #fff1ee;
  --el-tag-border-color: #ffd6cc;
  --el-tag-text-color: #f85959;
}

.platform-tag--other {
  --el-tag-bg-color: #f4f4f5;
  --el-tag-border-color: #e9e9eb;
  --el-tag-text-color: #909399;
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

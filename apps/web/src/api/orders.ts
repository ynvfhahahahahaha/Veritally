import type {
  ContentForm,
  OrderPlatform,
  OrderStatus,
  OrderType,
  PriceType,
  SettlementStatus,
} from '@constratra/shared';
import { del, get, patch, post, put } from './request';

/** 金额为 Decimal 序列化字符串；时间为 ISO 字符串；空值为 null */
export interface OrderItem {
  id: string;
  /** 品牌方名称 */
  brandName: string;
  /** 商单名称，选填，存量商单为 null */
  name: string | null;
  orderNo: string | null;
  /** 对接人（名字+微信合一，如「小李（微信：xl123）」） */
  contact: string | null;
  platform: OrderPlatform[];
  brief: string | null;
  amount: string | null;
  /** 实收金额（确认回款时填写，Decimal 序列化字符串；未回款为 null） */
  receivedAmount: string | null;
  orderType: OrderType;
  status: OrderStatus;
  settlementStatus: SettlementStatus;
  contentForm: ContentForm | null;
  priceType: PriceType | null;
  tags: string[];
  deliveryDeadline: string | null;
  isExclusive: boolean;
  exclusiveStart: string | null;
  exclusiveEnd: string | null;
  remark: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SampleItem {
  id: string;
  sampleName: string;
  estimateCost: string | null;
  receiveTime: string | null;
  sendTime: string | null;
  requirement: string | null;
  status: string;
  remark: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDetail extends OrderItem {
  samples: SampleItem[];
}

/** 新建/编辑商单的提交载荷；空字段不传，由后端置空或保持原值 */
export interface OrderPayload {
  brandName: string;
  name?: string;
  orderNo?: string;
  contact?: string;
  platforms: OrderPlatform[];
  brief?: string;
  amount?: string;
  /** 实收金额（选填）：已到账金额（如部分结算先收的定金）；置换单不传 */
  receivedAmount?: string;
  orderType: OrderType;
  settlementStatus?: SettlementStatus;
  contentForm?: ContentForm;
  priceType?: PriceType;
  tags?: string[];
  deliveryDeadline?: string;
  isExclusive?: boolean;
  exclusiveStart?: string;
  exclusiveEnd?: string;
  remark?: string;
}

/** 商单列表筛选参数（全部可选）；时间字段传 ISO 字符串（东八区日期已转 UTC） */
export interface OrderListParams {
  orderNo?: string;
  /** 品牌/商单/单号合一的关键词搜索 */
  keyword?: string;
  platforms?: OrderPlatform[];
  statuses?: OrderStatus[];
  settlementStatuses?: SettlementStatus[];
  amountMin?: string;
  amountMax?: string;
  createdAtStart?: string;
  createdAtEnd?: string;
  deadlineStart?: string;
  deadlineEnd?: string;
  contentForms?: ContentForm[];
  orderTypes?: OrderType[];
  priceTypes?: PriceType[];
  tags?: string[];
  isOverdue?: 'yes' | 'no';
  /** 分页：与 pageSize 成对传入才生效；不传返回全量（日历视图用） */
  page?: number;
  pageSize?: number;
}

/** 商单列表返回结构：不传分页参数时 items 即全量 */
export interface OrderListResult {
  items: OrderItem[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * 商单总览统计（列表页顶部四个统计卡）：
 * 进行中（非终态数）/ 本月新签（东八区本月创建数）/ 待收款总额（未结算约定报价之和）/
 * 已结清金额（已结清订单的实收金额之和，无实收金额时回退约定报价）
 */
export interface OrderStats {
  inProgress: number;
  monthNew: number;
  /** Decimal 序列化字符串，两位小数 */
  pendingAmount: string;
  settledAmount: string;
}

export const orderApi = {
  /**
   * 商单列表。数组参数用 paramsSerializer: { indexes: null } 序列化成
   * ?statuses=A&statuses=B（默认是 statuses[]=A，Nest 端收不到 DTO 属性名）。
   */
  list(params?: OrderListParams): Promise<OrderListResult> {
    return get<OrderListResult>('/orders', { params, paramsSerializer: { indexes: null } });
  },
  stats(): Promise<OrderStats> {
    return get<OrderStats>('/orders/stats');
  },
  /** 全量自定义标签池（筛选下拉选项；来源全库而非当前页列表，与筛选条件互不影响） */
  listTags(): Promise<{ tags: string[] }> {
    return get<{ tags: string[] }>('/orders/tags');
  },
  detail(id: string): Promise<OrderDetail> {
    return get<OrderDetail>(`/orders/${id}`);
  },
  create(payload: OrderPayload): Promise<OrderItem> {
    return post<OrderItem>('/orders', payload);
  },
  update(id: string, payload: OrderPayload): Promise<OrderDetail> {
    return put<OrderDetail>(`/orders/${id}`, payload);
  },
  /** 状态流转：流转到回款(PAID_OFF) 时必须带实收金额，后端会同时把结算状态置为已结清 */
  updateStatus(id: string, status: OrderStatus, receivedAmount?: string): Promise<OrderDetail> {
    return patch<OrderDetail>(`/orders/${id}/status`, { status, receivedAmount });
  },
  remove(id: string): Promise<void> {
    return del<void>(`/orders/${id}`);
  },
};

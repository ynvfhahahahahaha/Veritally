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
  brandName: string;
  orderNo: string | null;
  bloggerName: string | null;
  contactName: string | null;
  contactWechat: string | null;
  platform: OrderPlatform[];
  brief: string | null;
  amount: string | null;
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
  attachments: string[];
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
  orderNo?: string;
  bloggerName?: string;
  contactName?: string;
  contactWechat?: string;
  platforms: OrderPlatform[];
  brief?: string;
  amount?: string;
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
  bloggerName?: string;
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

export const orderApi = {
  /**
   * 商单列表。数组参数用 paramsSerializer: { indexes: null } 序列化成
   * ?statuses=A&statuses=B（默认是 statuses[]=A，Nest 端收不到 DTO 属性名）。
   */
  list(params?: OrderListParams): Promise<OrderListResult> {
    return get<OrderListResult>('/orders', { params, paramsSerializer: { indexes: null } });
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
  updateStatus(id: string, status: OrderStatus): Promise<OrderDetail> {
    return patch<OrderDetail>(`/orders/${id}/status`, { status });
  },
  remove(id: string): Promise<void> {
    return del<void>(`/orders/${id}`);
  },
};

import type { SampleStatus } from '@constratra/shared';
import { del, get, patch, post, put } from './request';

/**
 * 样品模块 API（镜像 api/orders.ts 结构）。
 * 字段镜像后端 samples 模块返回的完整 Sample 结构（apps/api/prisma/schema.prisma model Sample）；
 * 时间为 ISO 字符串、金额（estimateCost）为 Decimal 序列化字符串、空值为 null。
 */
export interface SampleItem {
  id: string;
  /** 所属商单 id（弹窗改绑商单用） */
  orderId: string;
  /** 样品名称 */
  sampleName: string;
  /** 样品价值（市场价，仅记录不进流水） */
  estimateCost: string | null;
  /** 是否需寄回（借拍 true / 赠拍 false） */
  needReturn: boolean;
  /** 状态：PENDING 待收货 | RECEIVED 已收货 | PRODUCED 已出片 | RETURNED 已退回 | KEPT 自留 */
  status: SampleStatus;
  /** 品牌寄出时间 */
  sendTime: string | null;
  /** 收货快递单号（品牌寄出方向） */
  trackingNo: string | null;
  /** 收到样品时间 */
  receiveTime: string | null;
  /** 寄回时间（状态流转到 RETURNED 时写入） */
  returnTime: string | null;
  /** 寄回快递单号（状态流转到 RETURNED 时写入） */
  returnTrackingNo: string | null;
  /** 履约要求（品牌要求的出片/展示要点） */
  requirement: string | null;
  /** 备注 */
  remark: string | null;
  /** 所属商单摘要（列表展示用，由后端联表带出） */
  order: { id: string; brandName: string; name: string | null };
}

/**
 * 新建/编辑样品的提交载荷。
 * 约定与后端 UpdateSampleDto 一致：新建时空字段传 undefined（不传，后端置 null）；
 * 编辑时空字段传 null 表示清空（后端按 null 落库，undefined 才是保持原值）。
 */
export interface SamplePayload {
  /** 所属商单 id（新建必填；编辑可传以改绑商单，后端会重新校验归属） */
  orderId?: string;
  sampleName?: string;
  estimateCost?: string | null;
  needReturn?: boolean;
  /** 寄出时间：东八区日期转当日 UTC 零点 ISO */
  sendTime?: string | null;
  trackingNo?: string | null;
  /** 收到时间：东八区日期转当日 UTC 零点 ISO */
  receiveTime?: string | null;
  requirement?: string | null;
  remark?: string | null;
}

/** 样品列表筛选参数（全部可选）；时间字段传 ISO 字符串（东八区日期已转 UTC） */
export interface SampleListParams {
  /** 关键词：OR 模糊匹配 sampleName / 所属商单 brandName / 所属商单 name */
  keyword?: string;
  statuses?: SampleStatus[];
  /** 按所属商单精确筛选（商单详情页样品 Tab 用） */
  orderId?: string;
  /** 是否需寄回：yes 需寄回 | no 不需寄回 */
  needReturn?: 'yes' | 'no';
  receivedStart?: string;
  receivedEnd?: string;
  /** 分页：与 pageSize 成对传入才生效；不传返回全量 */
  page?: number;
  pageSize?: number;
}

/** 样品列表返回结构：不传分页参数时 items 即全量 */
export interface SampleListResult {
  items: SampleItem[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * 样品总览统计（列表页顶部四个统计卡数据源，全局口径不受筛选影响）：
 * total 样品总数（未结束）/ pending 待签收（已寄出）/ unused 未使用 / idle 闲置（已出片待寄回）/
 * idleValue 闲置样品价值合计（Decimal 序列化字符串，两位小数）
 */
export interface SampleStats {
  total: number;
  pending: number;
  unused: number;
  idle: number;
  idleValue: string;
}

export const samplesApi = {
  /**
   * 样品列表。数组参数用 paramsSerializer: { indexes: null } 序列化成
   * ?statuses=A&statuses=B（默认是 statuses[]=A，Nest 端收不到 DTO 属性名）。
   */
  list(params?: SampleListParams): Promise<SampleListResult> {
    return get<SampleListResult>('/samples', { params, paramsSerializer: { indexes: null } });
  },
  stats(): Promise<SampleStats> {
    return get<SampleStats>('/samples/stats');
  },
  detail(id: string): Promise<SampleItem> {
    return get<SampleItem>(`/samples/${id}`);
  },
  create(payload: SamplePayload): Promise<SampleItem> {
    return post<SampleItem>('/samples', payload);
  },
  update(id: string, payload: SamplePayload): Promise<SampleItem> {
    return put<SampleItem>(`/samples/${id}`, payload);
  },
  /**
   * 状态流转（单步前进，状态机见 utils/sample-status.ts）。
   * 流转到寄回(RETURNED) 时可带寄回时间（缺省后端取当前时间）与寄回快递单号。
   */
  updateStatus(
    id: string,
    status: SampleStatus,
    returnTime?: string,
    returnTrackingNo?: string,
  ): Promise<SampleItem> {
    return patch<SampleItem>(`/samples/${id}/status`, { status, returnTime, returnTrackingNo });
  },
  remove(id: string): Promise<void> {
    return del<void>(`/samples/${id}`);
  },
};

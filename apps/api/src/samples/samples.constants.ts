import { SampleStatus } from '@constratra/shared';

/**
 * 样品状态机：单步前进，无取消分支，不支持回退（MVP）。
 * - PENDING → RECEIVED        确认收货（service 在流转时自动补 receiveTime）
 * - RECEIVED → PRODUCED       已出片
 * - RECEIVED → RETURNED       收到后未拍直接寄回
 * - PRODUCED → RETURNED       已出片后寄回（终态；流转时可带 returnTime/returnTrackingNo）
 * - PRODUCED → KEPT           已出片后自留（终态）
 * 终态 RETURNED / KEPT 不可再流转。
 * needReturn 不参与流转限制：不需寄回的样品也可以走 RETURNED（不搞硬约束）。
 */
export const SAMPLE_STATUS_FLOW: Record<SampleStatus, SampleStatus[]> = {
  [SampleStatus.PENDING]: [SampleStatus.RECEIVED],
  [SampleStatus.RECEIVED]: [SampleStatus.PRODUCED, SampleStatus.RETURNED],
  [SampleStatus.PRODUCED]: [SampleStatus.RETURNED, SampleStatus.KEPT],
  [SampleStatus.RETURNED]: [],
  [SampleStatus.KEPT]: [],
};

/**
 * 未结束状态集合（总览「样品总数（未结束）」统计口径）：
 * 待收货 / 已收货 / 已出片；终态「已退回 / 自留」不计入。
 */
export const SAMPLE_OPEN_STATUSES = [
  SampleStatus.PENDING,
  SampleStatus.RECEIVED,
  SampleStatus.PRODUCED,
] as const;

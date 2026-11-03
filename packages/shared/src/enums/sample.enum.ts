/** 样品状态：待收货 → 已收货 → 已出片 → 已退回 / 自留（两个终态） */
export enum SampleStatus {
  PENDING = 'PENDING',
  RECEIVED = 'RECEIVED',
  PRODUCED = 'PRODUCED',
  RETURNED = 'RETURNED',
  KEPT = 'KEPT',
}

export const SAMPLE_STATUS_LABELS: Record<SampleStatus, string> = {
  [SampleStatus.PENDING]: '待收货',
  [SampleStatus.RECEIVED]: '已收货',
  [SampleStatus.PRODUCED]: '已出片',
  [SampleStatus.RETURNED]: '已退回',
  [SampleStatus.KEPT]: '自留',
};

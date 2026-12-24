import { SAMPLE_STATUS_LABELS, SampleStatus } from '@constratra/shared';

/**
 * 样品状态机「下一步」可选状态（单步前进，无取消分支，不支持回退——MVP 约定）：
 * - PENDING → RECEIVED      确认收货（后端流转时自动补 receiveTime，不覆盖手填值）
 * - RECEIVED → PRODUCED    已出片（收到后完成拍摄）
 * - RECEIVED → RETURNED    收到后未拍直接寄回
 * - PRODUCED → RETURNED    已出片后寄回（终态；流转时可带寄回时间/寄回单号）
 * - PRODUCED → KEPT        已出片后自留（终态）
 * 终态 RETURNED / KEPT 无下一步。
 * 列表页快捷流转与（未来）详情页流转共用此函数，保证状态机只有一处定义。
 * 注意：必须与后端 apps/api/src/samples/samples.constants.ts 的 SAMPLE_STATUS_FLOW 保持同步。
 */
const NEXT_STATUSES: Record<SampleStatus, SampleStatus[]> = {
  [SampleStatus.PENDING]: [SampleStatus.RECEIVED],
  [SampleStatus.RECEIVED]: [SampleStatus.PRODUCED, SampleStatus.RETURNED],
  [SampleStatus.PRODUCED]: [SampleStatus.RETURNED, SampleStatus.KEPT],
  [SampleStatus.RETURNED]: [],
  [SampleStatus.KEPT]: [],
};

/** 流转按钮文案覆盖：寄回/自留是动作语义，比枚举中文名（已退回/自留）更贴合按钮场景；其余直接用枚举中文名 */
const ADVANCE_LABEL_OVERRIDE: Partial<Record<SampleStatus, string>> = {
  [SampleStatus.RETURNED]: '寄回',
  [SampleStatus.KEPT]: '自留',
};

/** 下一步可选状态列表（终态返回空数组，模板据此隐藏流转按钮） */
export function getNextStatuses(status: SampleStatus): SampleStatus[] {
  return NEXT_STATUSES[status] ?? [];
}

/** 流转按钮文案：确认收货 / 已出片 / 寄回 / 自留 */
export function getAdvanceLabel(next: SampleStatus): string {
  return ADVANCE_LABEL_OVERRIDE[next] ?? SAMPLE_STATUS_LABELS[next];
}

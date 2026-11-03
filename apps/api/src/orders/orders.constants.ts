import { OrderStatus } from '@constratra/shared';

/**
 * 商单状态机：单步前进 + 取消分支。
 * 特殊规则（service 内按类型拦截）：
 * - VERIFIED → PAID_OFF 仅限付费/寄拍佣金单，置换单验收即完成（终态）
 * - CANCELED / PAID_OFF 为终态，不可再流转
 */
export const ORDER_STATUS_FLOW: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.NEGOTIATING]: [OrderStatus.ACCEPTED, OrderStatus.CANCELED],
  [OrderStatus.ACCEPTED]: [OrderStatus.REVIEWING, OrderStatus.CANCELED],
  [OrderStatus.REVIEWING]: [OrderStatus.PUBLISHED, OrderStatus.CANCELED],
  [OrderStatus.PUBLISHED]: [OrderStatus.VERIFIED, OrderStatus.CANCELED],
  [OrderStatus.VERIFIED]: [OrderStatus.PAID_OFF, OrderStatus.CANCELED],
  [OrderStatus.PAID_OFF]: [],
  [OrderStatus.CANCELED]: [],
};

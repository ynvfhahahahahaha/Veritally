import { ORDER_STATUS_LABELS, OrderStatus, OrderType } from '@constratra/shared';

/**
 * 商单状态机「下一步」目标状态（单步前进）：
 * - 洽谈→接单、接单→审稿、审稿→发布、发布→验收
 * - 付费/寄拍佣金单：验收→回款
 * - 置换单：验收即完成（终态），无下一步
 * - 取消/回款为终态，无下一步
 *
 * 列表页快捷流转与详情页流转按钮共用此函数，保证状态机只有一处定义。
 */
export function getNextStatus(status: OrderStatus, orderType: OrderType): OrderStatus | null {
  const singleStep: Partial<Record<OrderStatus, OrderStatus>> = {
    [OrderStatus.NEGOTIATING]: OrderStatus.ACCEPTED,
    [OrderStatus.ACCEPTED]: OrderStatus.REVIEWING,
    [OrderStatus.REVIEWING]: OrderStatus.PUBLISHED,
    [OrderStatus.PUBLISHED]: OrderStatus.VERIFIED,
  };
  if (orderType === OrderType.EXCHANGE) {
    return singleStep[status] ?? null;
  }
  if (status === OrderStatus.VERIFIED) return OrderStatus.PAID_OFF;
  return singleStep[status] ?? null;
}

/** 流转按钮文案：回款显示「回款」，其余用目标状态中文名（如「接单」）；无下一步返回空串 */
export function getNextLabel(status: OrderStatus, orderType: OrderType): string {
  const next = getNextStatus(status, orderType);
  if (!next) return '';
  return next === OrderStatus.PAID_OFF ? '回款' : ORDER_STATUS_LABELS[next];
}

import type { OrderItem } from '@/api/orders';

/** 排他判定所需的最小字段集 */
export interface ExclusiveTarget {
  id?: string;
  isExclusive: boolean;
  exclusiveStart: string | null;
  exclusiveEnd: string | null;
}

/**
 * 排他冲突预警（简化版）：只做时间区间重叠匹配（半开区间），
 * 不做品类/AI 竞品识别——是否竞品冲突由博主人工判断。
 */
export function findExclusiveConflicts(
  target: ExclusiveTarget,
  orders: OrderItem[],
): OrderItem[] {
  if (!target.isExclusive || !target.exclusiveStart || !target.exclusiveEnd) {
    return [];
  }
  const start = new Date(target.exclusiveStart).getTime();
  const end = new Date(target.exclusiveEnd).getTime();
  return orders.filter(
    (order) =>
      order.id !== target.id &&
      order.isExclusive &&
      order.exclusiveStart !== null &&
      order.exclusiveEnd !== null &&
      new Date(order.exclusiveStart).getTime() < end &&
      new Date(order.exclusiveEnd).getTime() > start,
  );
}

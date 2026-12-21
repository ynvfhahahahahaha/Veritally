import dayjs from 'dayjs';
import { OrderStatus } from '@constratra/shared';
import type { OrderItem } from '@/api/orders';

/** 排他判定所需的最小字段集 */
export interface ExclusiveTarget {
  id?: string;
  isExclusive: boolean;
  exclusiveStart: string | null;
  exclusiveEnd: string | null;
  /** 商单流程状态：用于判断排他是否已失效（已验收/已回款/已取消 → 失效） */
  status?: OrderStatus;
}

/**
 * 排他失效状态集合（用户拍板「验收即失效」）：
 * - 验收 VERIFIED：内容已交付完成，排他义务结束
 * - 回款 PAID_OFF / 取消 CANCELED：终态
 * 处于这些状态的商单，其排他区间不再参与冲突提示（日历仍保留灰色弱化记录）
 */
const EXPIRED_STATUSES: ReadonlySet<OrderStatus> = new Set([
  OrderStatus.VERIFIED,
  OrderStatus.PAID_OFF,
  OrderStatus.CANCELED,
]);

/**
 * 排他是否已失效（全站唯一判定口径：冲突预警与日历灰色弱化共用）：
 * 1) 状态失效：已验收 / 已回款 / 已取消
 * 2) 自然过期：排他结束日期已过——排他结束日当天仍有效，次日零时起过期
 *    （exclusiveEnd 存 UTC 零点；与「今天东八区零点」比较，与冲突匹配的半开区间语义一致）
 * 未开启排他或无结束时间 → 不判失效（返回 false）。
 */
export function isExclusiveExpired(order: {
  status?: OrderStatus;
  isExclusive: boolean;
  exclusiveEnd: string | null;
}): boolean {
  if (!order.isExclusive) return false;
  if (order.status && EXPIRED_STATUSES.has(order.status)) return true;
  if (!order.exclusiveEnd) return false;
  return new Date(order.exclusiveEnd).getTime() < dayjs().startOf('day').valueOf();
}

/**
 * 排他冲突预警（简化版）：只做时间区间重叠匹配（半开区间），
 * 不做品类/AI 竞品识别——是否竞品冲突由博主人工判断。
 * 已失效的排他不参与匹配：
 * - target 本身失效（编辑的是已验收/已回款/已取消商单，或区间已过期）→ 直接返回空
 * - 候选商单失效（状态失效或排他已过期）→ 不提示
 */
export function findExclusiveConflicts(
  target: ExclusiveTarget,
  orders: OrderItem[],
): OrderItem[] {
  if (!target.isExclusive || !target.exclusiveStart || !target.exclusiveEnd) {
    return [];
  }
  if (isExclusiveExpired(target)) {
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
      !isExclusiveExpired(order) &&
      new Date(order.exclusiveStart).getTime() < end &&
      new Date(order.exclusiveEnd).getTime() > start,
  );
}

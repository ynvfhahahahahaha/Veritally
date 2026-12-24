import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ORDER_STATUS_LABELS, OrderStatus, OrderType, SettlementStatus } from '@constratra/shared';
import type { Order, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateOrderDto } from './dto/create-order.dto.js';
import type { QueryOrderDto } from './dto/query-order.dto.js';
import type { UpdateOrderDto } from './dto/update-order.dto.js';
import type { UpdateOrderStatusDto } from './dto/update-order-status.dto.js';
import { ORDER_STATUS_FLOW } from './orders.constants.js';

/** 交付完成的终态集合：进入这些状态说明已履约，不算延期 */
const DELIVERED_STATUSES = [
  OrderStatus.PUBLISHED,
  OrderStatus.VERIFIED,
  OrderStatus.PAID_OFF,
  OrderStatus.CANCELED,
] as const;

/** 商单列表返回结构：不传分页参数时 page=1、pageSize=total（即全量返回） */
export interface OrderListResult {
  items: Order[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * 商单总览统计（列表页顶部四个统计卡数据源）：
 * - inProgress    进行中（跟进中）：所有非终态商单数（排除已取消、已回款）
 * - monthNew      本月新签：createdAt 落在东八区当前自然月内的商单数
 * - pendingAmount 待收款总额：结算状态=未结算(UNSETTLED) 的约定报价之和
 * - settledAmount 已结清金额：结算状态=已结清(SETTLED) 的实收金额(receivedAmount)之和；
 *                  实收金额为空（手动置已结清/存量数据）时回退约定报价 amount
 * 金额为 Decimal 序列化字符串（两位小数）；置换单 amount 恒 null 天然不参与金额合计。
 */
export interface OrderStats {
  inProgress: number;
  monthNew: number;
  pendingAmount: string;
  settledAmount: string;
}

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 商单列表（默认创建时间倒序；筛选参数全可选，不传 = 不过滤）。
   * 分页规则：page/pageSize 成对传入 → skip/take 分页返回；不传 → 全量返回
   * （日历视图、排他冲突全量匹配用），响应结构统一为 { items, total, page, pageSize }。
   */
  async list(userId: string, query: QueryOrderDto = {}): Promise<OrderListResult> {
    // deletedAt: null 过滤软删除商单（软删除见 remove()，所有读路径都必须带上这个条件）
    const where: Prisma.OrderWhereInput = { userId, deletedAt: null };

    // 单号：模糊匹配（contains，大小写不敏感）
    if (query.orderNo) {
      where.orderNo = { contains: query.orderNo, mode: 'insensitive' };
    }

    // 品牌/商单/单号合一关键词：OR 三字段模糊匹配（找单第一直觉是品牌名，单号是自填记不住）
    if (query.keyword) {
      where.OR = [
        { brandName: { contains: query.keyword, mode: 'insensitive' } },
        { name: { contains: query.keyword, mode: 'insensitive' } },
        { orderNo: { contains: query.keyword, mode: 'insensitive' } },
      ];
    }

    // 多选枚举筛选：数组列用 hasSome（命中任一值即匹配），标量列用 in
    if (query.platforms?.length) {
      where.platform = { hasSome: query.platforms };
    }
    if (query.statuses?.length) {
      where.status = { in: query.statuses };
    }
    if (query.settlementStatuses?.length) {
      where.settlementStatus = { in: query.settlementStatuses };
    }
    if (query.contentForms?.length) {
      where.contentForm = { in: query.contentForms };
    }
    if (query.orderTypes?.length) {
      where.orderType = { in: query.orderTypes };
    }
    if (query.priceTypes?.length) {
      where.priceType = { in: query.priceTypes };
    }
    if (query.tags?.length) {
      where.tags = { hasSome: query.tags };
    }

    // 金额区间：Decimal 列直接与字符串比较（Prisma 自动转 Decimal）；amount 为 null 的置换单自然不命中
    if (query.amountMin !== undefined || query.amountMax !== undefined) {
      where.amount = {
        ...(query.amountMin !== undefined ? { gte: query.amountMin } : {}),
        ...(query.amountMax !== undefined ? { lte: query.amountMax } : {}),
      };
    }

    // 时间区间：前端把 YYYY-MM-DD 转成当日 UTC 零点 ISO 传入，这里直接 new Date
    if (query.createdAtStart !== undefined || query.createdAtEnd !== undefined) {
      where.createdAt = {
        ...(query.createdAtStart !== undefined ? { gte: new Date(query.createdAtStart) } : {}),
        ...(query.createdAtEnd !== undefined ? { lte: new Date(query.createdAtEnd) } : {}),
      };
    }
    if (query.deadlineStart !== undefined || query.deadlineEnd !== undefined) {
      where.deliveryDeadline = {
        ...(query.deadlineStart !== undefined ? { gte: new Date(query.deadlineStart) } : {}),
        ...(query.deadlineEnd !== undefined ? { lte: new Date(query.deadlineEnd) } : {}),
      };
    }

    // 是否延期（派生条件，无独立字段）：截止已过 + 未进入交付完成态
    if (query.isOverdue) {
      const overdue: Prisma.OrderWhereInput = {
        deliveryDeadline: { lt: new Date() },
        status: { notIn: [...DELIVERED_STATUSES] },
      };
      where.AND = [{ ...(query.isOverdue === 'yes' ? overdue : { NOT: overdue }) }];
    }

    const total = await this.prisma.client.order.count({ where });
    const isPaged = query.page !== undefined && query.pageSize !== undefined;
    const page = isPaged ? query.page! : 1;
    const pageSize = isPaged ? query.pageSize! : total;

    const items = await this.prisma.client.order.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...(isPaged ? { skip: (page - 1) * pageSize, take: pageSize } : {}),
    });

    return { items, total, page, pageSize };
  }

  /**
   * 总览统计（GET /orders/stats）：四个统计卡一次查询返回。
   * 所有条件强制带 userId（多租户隔离红线）。
   * 东八区本月 1 日 00:00 转 UTC：先取 UTC+8 下的年月，再用 Date.UTC - 8h 还原，
   * 不依赖服务器时区（Render 上服务器是 UTC，本地是东八区，结果必须一致）。
   */
  async stats(userId: string): Promise<OrderStats> {
    const now = new Date();
    const cstNow = new Date(now.getTime() + 8 * 60 * 60 * 1000);
    const monthStartUtc = new Date(
      Date.UTC(cstNow.getUTCFullYear(), cstNow.getUTCMonth(), 1) - 8 * 60 * 60 * 1000,
    );

    const [inProgress, monthNew, pendingAgg, settledRows] = await Promise.all([
      this.prisma.client.order.count({
        where: {
          userId,
          deletedAt: null,
          status: { notIn: [OrderStatus.CANCELED, OrderStatus.PAID_OFF] },
        },
      }),
      this.prisma.client.order.count({
        where: { userId, deletedAt: null, createdAt: { gte: monthStartUtc } },
      }),
      this.prisma.client.order.aggregate({
        where: { userId, deletedAt: null, settlementStatus: SettlementStatus.UNSETTLED },
        _sum: { amount: true },
      }),
      // 已结清金额按「实收金额」统计，不能用约定报价：回款时填的 receivedAmount 才是实际到账。
      // 手动把结算状态改成已结清 / 存量数据没有实收金额（null）时，回退用约定报价 amount 兜底，避免漏统计。
      this.prisma.client.order.findMany({
        where: { userId, deletedAt: null, settlementStatus: SettlementStatus.SETTLED },
        select: { amount: true, receivedAmount: true },
      }),
    ]);

    const formatSum = (sum: { amount: Prisma.Decimal | null }): string =>
      sum.amount ? sum.amount.toFixed(2) : '0.00';

    const settledAmount = settledRows.reduce(
      (sum, row) => sum + Number(row.receivedAmount ?? row.amount ?? 0),
      0,
    );

    return {
      inProgress,
      monthNew,
      pendingAmount: formatSum(pendingAgg._sum),
      settledAmount: settledAmount.toFixed(2),
    };
  }

  /**
   * 全量自定义标签池（列表页标签筛选下拉的选项数据源）。
   * 必须查全库而不是查当前页/当前筛选结果——筛选选项池和筛选条件互相独立，
   * 否则翻页未覆盖的商单、被其他条件过滤掉的商单上的标签永远不会出现。
   * 软删除商单的标签不进入选项；排序按中文 locale 保证下拉展示稳定。
   */
  async listTags(userId: string): Promise<{ tags: string[] }> {
    const rows = await this.prisma.client.order.findMany({
      where: { userId, deletedAt: null },
      select: { tags: true },
    });
    const set = new Set<string>();
    for (const row of rows) {
      for (const tag of row.tags) set.add(tag);
    }
    return { tags: [...set].sort((a, b) => a.localeCompare(b, 'zh-CN')) };
  }

  /** 新建商单：状态固定为洽谈，结算状态默认未结算 */
  async create(userId: string, dto: CreateOrderDto): Promise<Order> {
    const { platforms, isExclusive, exclusiveStart, exclusiveEnd } = dto;
    if (dto.orderType === OrderType.EXCHANGE && dto.amount != null) {
      throw new BadRequestException('置换单金额记在样品价值，商单不填金额');
    }
    this.validateExclusiveRange(exclusiveStart, exclusiveEnd);

    return this.prisma.client.order.create({
      data: {
        userId,
        brandName: dto.brandName,
        name: dto.name ?? null,
        orderNo: dto.orderNo ?? null,
        contact: dto.contact ?? null,
        platform: platforms,
        brief: dto.brief ?? null,
        amount: dto.orderType === OrderType.EXCHANGE ? null : (dto.amount ?? null),
        // 实收金额选填（部分结算可先填定金）；置换单不收钱恒 null
        receivedAmount: dto.orderType === OrderType.EXCHANGE ? null : (dto.receivedAmount ?? null),
        orderType: dto.orderType,
        status: OrderStatus.NEGOTIATING,
        settlementStatus: dto.settlementStatus ?? SettlementStatus.UNSETTLED,
        contentForm: dto.contentForm ?? null,
        priceType: dto.orderType === OrderType.EXCHANGE ? null : (dto.priceType ?? null),
        tags: dto.tags ?? [],
        deliveryDeadline: dto.deliveryDeadline ?? null,
        isExclusive: isExclusive === true,
        exclusiveStart: isExclusive === true ? (exclusiveStart ?? null) : null,
        exclusiveEnd: isExclusive === true ? (exclusiveEnd ?? null) : null,
        remark: dto.remark ?? null,
      },
    });
  }

  /** 商单详情（含样品） */
  async detail(userId: string, id: string): Promise<Order> {
    return this.findOwned(userId, id);
  }

  /** 编辑商单基础信息（不含状态），未传字段保持不变 */
  async update(userId: string, id: string, dto: UpdateOrderDto): Promise<Order> {
    const existing = await this.findOwned(userId, id);
    const nextType = dto.orderType ?? (existing.orderType as OrderType);

    // 置换单恒不填金额：用户显式传金额报错，类型切到置换则强制清空
    if (nextType === OrderType.EXCHANGE) {
      if (dto.amount != null) {
        throw new BadRequestException('置换单金额记在样品价值，商单不填金额');
      }
    }

    const nextIsExclusive = dto.isExclusive ?? existing.isExclusive;
    const nextStart =
      dto.exclusiveStart ?? (dto.isExclusive === false ? null : existing.exclusiveStart);
    const nextEnd = dto.exclusiveEnd ?? (dto.isExclusive === false ? null : existing.exclusiveEnd);
    if (nextIsExclusive) {
      if (!nextStart || !nextEnd) {
        throw new BadRequestException('开启排他后需填写排他起始与结束时间');
      }
      this.validateExclusiveRange(nextStart, nextEnd);
    }

    const data: Prisma.OrderUpdateInput = {};
    if (dto.brandName !== undefined) data.brandName = dto.brandName;
    if (dto.name !== undefined) data.name = dto.name ?? null;
    if (dto.orderNo !== undefined) data.orderNo = dto.orderNo ?? null;
    if (dto.contact !== undefined) data.contact = dto.contact ?? null;
    if (dto.platforms !== undefined) data.platform = dto.platforms;
    if (dto.brief !== undefined) data.brief = dto.brief ?? null;
    if (dto.deliveryDeadline !== undefined) data.deliveryDeadline = dto.deliveryDeadline ?? null;
    if (dto.remark !== undefined) data.remark = dto.remark ?? null;
    if (dto.settlementStatus !== undefined) data.settlementStatus = dto.settlementStatus;
    if (dto.contentForm !== undefined) data.contentForm = dto.contentForm ?? null;
    if (dto.priceType !== undefined) {
      data.priceType = nextType === OrderType.EXCHANGE ? null : (dto.priceType ?? null);
    }
    if (dto.tags !== undefined) data.tags = dto.tags;
    if (dto.amount !== undefined) data.amount = nextType === OrderType.EXCHANGE ? null : dto.amount;
    // 实收金额可独立编辑（如后续补记定金/尾款）；置换单恒 null
    if (dto.receivedAmount !== undefined) {
      data.receivedAmount = nextType === OrderType.EXCHANGE ? null : dto.receivedAmount;
    }
    if (dto.orderType !== undefined) {
      data.orderType = dto.orderType;
      data.amount = dto.orderType === OrderType.EXCHANGE ? null : (dto.amount ?? null);
      // 类型切到置换：报价类型一并清空（置换单不填报价类型）
      data.priceType = dto.orderType === OrderType.EXCHANGE ? null : (dto.priceType ?? null);
      // 类型切到置换：实收金额一并清空（置换单不涉及收付款）
      if (dto.orderType === OrderType.EXCHANGE) data.receivedAmount = null;
    }
    if (dto.isExclusive !== undefined) {
      data.isExclusive = dto.isExclusive;
      if (dto.isExclusive === false) {
        data.exclusiveStart = null;
        data.exclusiveEnd = null;
      }
    }
    if (dto.exclusiveStart !== undefined) data.exclusiveStart = dto.exclusiveStart ?? null;
    if (dto.exclusiveEnd !== undefined) data.exclusiveEnd = dto.exclusiveEnd ?? null;

    await this.prisma.client.order.updateMany({ where: { id, userId, deletedAt: null }, data });
    return this.findOwned(userId, id);
  }

  /** 状态流转：单步前进 / 取消；置换单验收即完成 */
  async updateStatus(userId: string, id: string, dto: UpdateOrderStatusDto): Promise<Order> {
    const existing = await this.findOwned(userId, id);
    const current = existing.status as OrderStatus;
    const next = dto.status;
    const isExchange = (existing.orderType as OrderType) === OrderType.EXCHANGE;

    if (current === next) {
      throw new BadRequestException('状态未变化');
    }
    const allowed = ORDER_STATUS_FLOW[current];
    if (!allowed.includes(next)) {
      throw new BadRequestException(
        `当前状态「${ORDER_STATUS_LABELS[current]}」不能流转到「${ORDER_STATUS_LABELS[next]}」`,
      );
    }
    if (next === OrderStatus.PAID_OFF && isExchange) {
      throw new BadRequestException('置换单无回款环节');
    }
    if (current === OrderStatus.VERIFIED && isExchange) {
      throw new BadRequestException('置换单已验收完成，不可再流转');
    }

    // 流转到回款（终态）：必须填实收金额，并同步把结算状态置为「已结清」。
    // 实收金额 = 实际到账金额，可能与约定报价不同（扣点/议价等）；不填则拒绝，防止漏记。
    const data: Prisma.OrderUpdateInput = { status: next };
    if (next === OrderStatus.PAID_OFF) {
      if (dto.receivedAmount === undefined || dto.receivedAmount === '') {
        throw new BadRequestException('确认回款需填写实收金额');
      }
      data.receivedAmount = dto.receivedAmount;
      data.settlementStatus = SettlementStatus.SETTLED;
    }

    await this.prisma.client.order.updateMany({ where: { id, userId, deletedAt: null }, data });
    return this.findOwned(userId, id);
  }

  /**
   * 删除商单（软删除）：只打 deletedAt 标记不物理删除，出问题可在数据库把 deletedAt 置回 null 恢复。
   * 注意：已不再触发 DB 级联删除样品/作品绑定（关联数据随商单一起被软删除过滤掉）。
   * 恢复方式：UPDATE "Order" SET "deletedAt" = NULL WHERE id = '<订单 id>'。
   */
  async remove(userId: string, id: string): Promise<void> {
    const result = await this.prisma.client.order.updateMany({
      where: { id, userId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (result.count === 0) {
      throw new NotFoundException('商单不存在');
    }
  }

  /** 归属校验：商单必须属于当前用户且未被软删除，否则 404 */
  private async findOwned(userId: string, id: string): Promise<Order> {
    const order = await this.prisma.client.order.findFirst({
      where: { id, userId, deletedAt: null },
      include: { samples: true },
    });
    if (!order) {
      throw new NotFoundException('商单不存在');
    }
    return order;
  }

  private validateExclusiveRange(start?: string | Date | null, end?: string | Date | null): void {
    if (start && end && new Date(start).getTime() >= new Date(end).getTime()) {
      throw new BadRequestException('排他结束时间需晚于起始时间');
    }
  }
}

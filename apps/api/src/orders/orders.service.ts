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

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 商单列表（默认创建时间倒序；筛选参数全可选，不传 = 不过滤）。
   * 分页规则：page/pageSize 成对传入 → skip/take 分页返回；不传 → 全量返回
   * （日历视图、排他冲突全量匹配用），响应结构统一为 { items, total, page, pageSize }。
   */
  async list(userId: string, query: QueryOrderDto = {}): Promise<OrderListResult> {
    const where: Prisma.OrderWhereInput = { userId };

    // 单号/博主：模糊匹配（contains，大小写不敏感）
    if (query.orderNo) {
      where.orderNo = { contains: query.orderNo, mode: 'insensitive' };
    }
    if (query.bloggerName) {
      where.bloggerName = { contains: query.bloggerName, mode: 'insensitive' };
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
        orderNo: dto.orderNo ?? null,
        bloggerName: dto.bloggerName ?? null,
        contactName: dto.contactName ?? null,
        contactWechat: dto.contactWechat ?? null,
        platform: platforms,
        brief: dto.brief ?? null,
        amount: dto.orderType === OrderType.EXCHANGE ? null : (dto.amount ?? null),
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
    if (dto.orderNo !== undefined) data.orderNo = dto.orderNo ?? null;
    if (dto.bloggerName !== undefined) data.bloggerName = dto.bloggerName ?? null;
    if (dto.contactName !== undefined) data.contactName = dto.contactName ?? null;
    if (dto.contactWechat !== undefined) data.contactWechat = dto.contactWechat ?? null;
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
    if (dto.orderType !== undefined) {
      data.orderType = dto.orderType;
      data.amount = dto.orderType === OrderType.EXCHANGE ? null : (dto.amount ?? null);
      // 类型切到置换：报价类型一并清空（置换单不填报价类型）
      data.priceType = dto.orderType === OrderType.EXCHANGE ? null : (dto.priceType ?? null);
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

    await this.prisma.client.order.updateMany({ where: { id, userId }, data });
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

    await this.prisma.client.order.updateMany({ where: { id, userId }, data: { status: next } });
    return this.findOwned(userId, id);
  }

  /** 删除商单（DB 级联删除样品与作品绑定） */
  async remove(userId: string, id: string): Promise<void> {
    const result = await this.prisma.client.order.deleteMany({ where: { id, userId } });
    if (result.count === 0) {
      throw new NotFoundException('商单不存在');
    }
  }

  /** 归属校验：商单必须属于当前用户，否则 404 */
  private async findOwned(userId: string, id: string): Promise<Order> {
    const order = await this.prisma.client.order.findFirst({
      where: { id, userId },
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

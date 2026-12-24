import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { SAMPLE_STATUS_LABELS, SampleStatus } from '@constratra/shared';
import type { Prisma, Sample } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateSampleDto } from './dto/create-sample.dto.js';
import type { QuerySampleDto } from './dto/query-sample.dto.js';
import type { UpdateSampleDto } from './dto/update-sample.dto.js';
import type { UpdateSampleStatusDto } from './dto/update-sample-status.dto.js';
import { SAMPLE_OPEN_STATUSES, SAMPLE_STATUS_FLOW } from './samples.constants.js';

/** 列表/详情联表带出的所属商单摘要字段（品牌方 + 商单名） */
const ORDER_SUMMARY_SELECT = { id: true, brandName: true, name: true } as const;

/** 样品 + 所属商单摘要（列表行/详情返回结构） */
type SampleWithOrder = Sample & {
  order: { id: string; brandName: string; name: string | null };
};

/** 样品列表返回结构：不传分页参数时 page=1、pageSize=total（即全量返回） */
export interface SampleListResult {
  items: SampleWithOrder[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * 样品总览统计（列表页顶部四个统计卡数据源，口径用户已确认）：
 * - total     样品总数（未结束）：状态 ∈ 待收货/已收货/已出片（终态已退回/自留不计）
 * - pending   待签收（已寄出）：状态 = 待收货(PENDING)
 * - unused    未使用：状态 = 已收货(RECEIVED)（收到货但还没出片）
 * - idle      闲置：状态 = 已出片(PRODUCED) 且 needReturn = true（「该寄回还没寄回」）
 * - idleValue 闲置样品价值合计：上述闲置样品的 estimateCost 求和（Decimal 序列化字符串）
 * 口径随查询条件变化的筛选不算在内——统计永远是全局口径，不受列表筛选影响。
 */
export interface SampleStats {
  total: number;
  pending: number;
  unused: number;
  idle: number;
  idleValue: string;
}

@Injectable()
export class SamplesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 样品列表（默认创建时间倒序；筛选参数全可选，不传 = 不过滤）。
   * 分页规则与商单一致：page/pageSize 成对传入 → skip/take 分页；不传 → 全量返回
   * （商单详情页「样品管理」Tab 全量取该商单样品用），响应结构统一 { items, total, page, pageSize }。
   */
  async list(userId: string, query: QuerySampleDto = {}): Promise<SampleListResult> {
    // deletedAt: null 过滤软删除样品；所属商单被软删除的样品一并隐藏（与商单列表口径一致）
    const where: Prisma.SampleWhereInput = {
      userId,
      deletedAt: null,
      order: { deletedAt: null },
    };

    // 关键词：OR 模糊匹配样品名 / 所属商单品牌方 / 所属商单名（列表里样品名和商单名同列展示）
    if (query.keyword) {
      where.OR = [
        { sampleName: { contains: query.keyword, mode: 'insensitive' } },
        { order: { brandName: { contains: query.keyword, mode: 'insensitive' } } },
        { order: { name: { contains: query.keyword, mode: 'insensitive' } } },
      ];
    }

    if (query.statuses?.length) {
      where.status = { in: query.statuses };
    }
    if (query.orderId) {
      where.orderId = query.orderId;
    }
    if (query.needReturn) {
      where.needReturn = query.needReturn === 'yes';
    }

    // 收到时间区间：前端把 YYYY-MM-DD 转成当日 UTC 零点/末刻 ISO 传入，这里直接 new Date
    if (query.receivedStart !== undefined || query.receivedEnd !== undefined) {
      where.receiveTime = {
        ...(query.receivedStart !== undefined ? { gte: new Date(query.receivedStart) } : {}),
        ...(query.receivedEnd !== undefined ? { lte: new Date(query.receivedEnd) } : {}),
      };
    }

    const total = await this.prisma.client.sample.count({ where });
    const isPaged = query.page !== undefined && query.pageSize !== undefined;
    const page = isPaged ? query.page! : 1;
    const pageSize = isPaged ? query.pageSize! : total;

    const items = await this.prisma.client.sample.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: { order: { select: ORDER_SUMMARY_SELECT } },
      ...(isPaged ? { skip: (page - 1) * pageSize, take: pageSize } : {}),
    });

    return { items, total, page, pageSize };
  }

  /**
   * 总览统计（GET /samples/stats）：四卡 + 闲置价值合计一次查询返回。
   * 所有条件强制带 userId（多租户隔离红线）；口径见 SampleStats 接口注释。
   */
  async stats(userId: string): Promise<SampleStats> {
    // 基础条件三处共用：当前用户 + 未软删除 + 所属商单未软删除
    const base: Prisma.SampleWhereInput = {
      userId,
      deletedAt: null,
      order: { deletedAt: null },
    };

    const [total, pending, unused, idle, idleAgg] = await Promise.all([
      this.prisma.client.sample.count({
        where: { ...base, status: { in: [...SAMPLE_OPEN_STATUSES] } },
      }),
      this.prisma.client.sample.count({
        where: { ...base, status: SampleStatus.PENDING },
      }),
      this.prisma.client.sample.count({
        where: { ...base, status: SampleStatus.RECEIVED },
      }),
      this.prisma.client.sample.count({
        where: { ...base, status: SampleStatus.PRODUCED, needReturn: true },
      }),
      this.prisma.client.sample.aggregate({
        where: { ...base, status: SampleStatus.PRODUCED, needReturn: true },
        _sum: { estimateCost: true },
      }),
    ]);

    const idleValue = idleAgg._sum.estimateCost ? idleAgg._sum.estimateCost.toFixed(2) : '0.00';

    return { total, pending, unused, idle, idleValue };
  }

  /** 新建样品：状态固定为待收货；needReturn 缺省 true（借拍默认要寄回） */
  async create(userId: string, dto: CreateSampleDto): Promise<SampleWithOrder> {
    // 所属商单必须属于当前用户且未软删除（防越权挂到别人的商单上）
    await this.assertOrderOwned(userId, dto.orderId);

    const created = await this.prisma.client.sample.create({
      data: {
        userId,
        orderId: dto.orderId,
        sampleName: dto.sampleName,
        estimateCost: dto.estimateCost ?? null,
        needReturn: dto.needReturn ?? true,
        sendTime: dto.sendTime ? new Date(dto.sendTime) : null,
        trackingNo: dto.trackingNo || null,
        receiveTime: dto.receiveTime ? new Date(dto.receiveTime) : null,
        requirement: dto.requirement ?? null,
        status: SampleStatus.PENDING,
        remark: dto.remark ?? null,
      },
    });
    return this.findOwned(userId, created.id);
  }

  /** 样品详情（含所属商单摘要） */
  async detail(userId: string, id: string): Promise<SampleWithOrder> {
    return this.findOwned(userId, id);
  }

  /**
   * 编辑样品基础信息（不含状态），未传字段保持不变。
   * 可清空字段传 null / 空串 → 落库 null；传 undefined（未传）→ 保持原值。
   */
  async update(userId: string, id: string, dto: UpdateSampleDto): Promise<SampleWithOrder> {
    await this.findOwned(userId, id);

    // 改绑商单时重新校验归属
    if (dto.orderId !== undefined) {
      await this.assertOrderOwned(userId, dto.orderId);
    }

    const data: Prisma.SampleUncheckedUpdateInput = {};
    if (dto.orderId !== undefined) data.orderId = dto.orderId;
    if (dto.sampleName !== undefined) data.sampleName = dto.sampleName;
    if (dto.estimateCost !== undefined) data.estimateCost = dto.estimateCost ?? null;
    if (dto.needReturn !== undefined) data.needReturn = dto.needReturn;
    if (dto.sendTime !== undefined) data.sendTime = dto.sendTime ? new Date(dto.sendTime) : null;
    if (dto.trackingNo !== undefined) data.trackingNo = dto.trackingNo || null;
    if (dto.receiveTime !== undefined) {
      data.receiveTime = dto.receiveTime ? new Date(dto.receiveTime) : null;
    }
    if (dto.requirement !== undefined) data.requirement = dto.requirement ?? null;
    if (dto.remark !== undefined) data.remark = dto.remark ?? null;

    await this.prisma.client.sample.updateMany({ where: { id, userId, deletedAt: null }, data });
    return this.findOwned(userId, id);
  }

  /**
   * 状态流转：单步前进（规则见 SAMPLE_STATUS_FLOW），终态不可流转。
   * 附加规则：
   * - 流转到 RECEIVED：receiveTime 为空时自动补当前时间（不覆盖用户手填的收到时间）
   * - 流转到 RETURNED：写入 returnTime（可传历史日期，缺省当前时间）与 returnTrackingNo（可选）
   */
  async updateStatus(
    userId: string,
    id: string,
    dto: UpdateSampleStatusDto,
  ): Promise<SampleWithOrder> {
    const existing = await this.findOwned(userId, id);
    const current = existing.status as SampleStatus;
    const next = dto.status;

    if (current === next) {
      throw new BadRequestException('状态未变化');
    }
    const allowed = SAMPLE_STATUS_FLOW[current];
    if (!allowed.includes(next)) {
      throw new BadRequestException(
        `当前状态「${SAMPLE_STATUS_LABELS[current]}」不能流转到「${SAMPLE_STATUS_LABELS[next]}」`,
      );
    }

    const data: Prisma.SampleUncheckedUpdateInput = { status: next };
    // 确认收货：收到时间未填过时补当前时间
    if (next === SampleStatus.RECEIVED && !existing.receiveTime) {
      data.receiveTime = new Date();
    }
    // 寄回流转：记录寄回时间（缺省当前时间）与寄回快递单号
    if (next === SampleStatus.RETURNED) {
      data.returnTime = dto.returnTime ? new Date(dto.returnTime) : new Date();
      if (dto.returnTrackingNo !== undefined) {
        data.returnTrackingNo = dto.returnTrackingNo || null;
      }
    }

    await this.prisma.client.sample.updateMany({ where: { id, userId, deletedAt: null }, data });
    return this.findOwned(userId, id);
  }

  /**
   * 删除样品（软删除）：只打 deletedAt 标记不物理删除，可联系恢复。
   * 恢复方式：UPDATE "Sample" SET "deletedAt" = NULL WHERE id = '<样品 id>'。
   */
  async remove(userId: string, id: string): Promise<void> {
    const result = await this.prisma.client.sample.updateMany({
      where: { id, userId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (result.count === 0) {
      throw new NotFoundException('样品不存在');
    }
  }

  /** 归属校验：样品必须属于当前用户且未被软删除，否则 404 */
  private async findOwned(userId: string, id: string): Promise<SampleWithOrder> {
    const sample = await this.prisma.client.sample.findFirst({
      where: { id, userId, deletedAt: null },
      include: { order: { select: ORDER_SUMMARY_SELECT } },
    });
    if (!sample) {
      throw new NotFoundException('样品不存在');
    }
    return sample;
  }

  /** 校验商单归属：商单必须属于当前用户且未软删除，否则 400（新建/改绑样品时用） */
  private async assertOrderOwned(userId: string, orderId: string): Promise<void> {
    const order = await this.prisma.client.order.findFirst({
      where: { id: orderId, userId, deletedAt: null },
      select: { id: true },
    });
    if (!order) {
      throw new BadRequestException('所属商单不存在');
    }
  }
}

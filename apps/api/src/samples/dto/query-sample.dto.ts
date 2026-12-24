import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { SampleStatus } from '@constratra/shared';

/**
 * 单值 query 参数归一化为数组。
 * 踩坑（与 query-order.dto 同款，勿改）：Express query parser 只在同名 key 重复出现时才解析成数组——
 * 单选一个值时 URL 是 ?statuses=PENDING，解析结果是字符串 'PENDING'，过 @IsArray 会直接 400。
 * 踩坑 2：class-transformer 0.5 的 @Transform 回调收到单参数对象 { value, key, obj, type, options }，
 * 不是旧版位置参数，必须解构 params.value。
 * 全局 ValidationPipe 已开 transform: true，此装饰器生效。
 */
function toArray(params: { value: unknown }): unknown {
  const { value } = params;
  if (value === undefined || value === null) return value;
  return Array.isArray(value) ? value : [value];
}

/**
 * 样品列表筛选参数（全部可选，不传 = 不过滤）。
 * 数组参数约定：前端 axios 用 paramsSerializer: { indexes: null } 序列化成
 * ?statuses=A&statuses=B（多值时 parser 自动成数组），单值靠上面的 toArray 归一化。
 */
export class QuerySampleDto {
  /** 关键词：OR 模糊匹配 sampleName / 所属商单 brandName / 所属商单 name */
  @IsOptional()
  @IsString()
  keyword?: string;

  /** 样品状态多选：PENDING | RECEIVED | PRODUCED | RETURNED | KEPT */
  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsEnum(SampleStatus, { each: true, message: '样品状态不正确' })
  statuses?: SampleStatus[];

  /** 按所属商单精确筛选（商单详情页的样品 Tab 传此参数） */
  @IsOptional()
  @IsString()
  orderId?: string;

  /** 是否需寄回：yes = 需寄回（needReturn=true），no = 不需寄回 */
  @IsOptional()
  @IsIn(['yes', 'no'], { message: '是否需寄回参数不正确' })
  needReturn?: 'yes' | 'no';

  /** 收到时间范围（ISO 字符串，前端转 UTC 后传入） */
  @IsOptional()
  @IsDateString({}, { message: '收到时间格式不正确' })
  receivedStart?: string;

  @IsOptional()
  @IsDateString({}, { message: '收到时间格式不正确' })
  receivedEnd?: string;

  /**
   * 分页（可选）：page/pageSize 成对传入时分页返回 { items, total, page, pageSize }；
   * 不传则返回全量（商单详情页样品 Tab 用）。
   * query 参数是字符串，@Type 先转 number 再校验。
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '页码不正确' })
  @Min(1, { message: '页码需大于 0' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '每页数量不正确' })
  @Min(1, { message: '每页数量需大于 0' })
  @Max(100, { message: '每页数量最大 100' })
  pageSize?: number;
}

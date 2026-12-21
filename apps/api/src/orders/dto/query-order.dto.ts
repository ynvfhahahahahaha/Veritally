import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  ContentForm,
  OrderPlatform,
  OrderStatus,
  OrderType,
  PriceType,
  SettlementStatus,
} from '@constratra/shared';

/**
 * 单值 query 参数归一化为数组。
 * 踩坑：Express query parser 只在同名 key 重复出现时才解析成数组——
 * 单选一个值时 URL 是 ?platforms=DOUYIN，解析结果是字符串 'DOUYIN'，
 * 直接过 @IsArray 会报 "platforms must be an array"。
 * 踩坑 2：class-transformer 0.5 改了 @Transform 签名——transformFn 收到的是
 * 单参数对象 { value, key, obj, type, options }，不是旧版 (value, key, ...) 位置参数。
 * 按位置参数写会拿到整个对象（报错表现为：数组元素变成参数对象，@IsEnum 报「值不正确」）。
 * 全局 ValidationPipe 已开 transform: true，此装饰器生效。
 */
function toArray(params: { value: unknown }): unknown {
  const { value } = params;
  if (value === undefined || value === null) return value;
  return Array.isArray(value) ? value : [value];
}

/**
 * 商单列表筛选参数（全部可选，不传 = 不过滤）。
 * 数组参数约定：前端 axios 用 paramsSerializer: { indexes: null } 序列化成
 * ?statuses=A&statuses=B（多值时 parser 自动成数组），单值靠上面的 toArray 归一化。
 */
export class QueryOrderDto {
  @IsOptional()
  @IsString()
  orderNo?: string;

  /** 品牌/商单/单号合一的关键词搜索：OR 模糊匹配 brandName / name / orderNo */
  @IsOptional()
  @IsString()
  keyword?: string;

  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsEnum(OrderPlatform, { each: true, message: '平台不正确' })
  platforms?: OrderPlatform[];

  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsEnum(OrderStatus, { each: true, message: '商单状态不正确' })
  statuses?: OrderStatus[];

  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsEnum(SettlementStatus, { each: true, message: '结算状态不正确' })
  settlementStatuses?: SettlementStatus[];

  @IsOptional()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/, { message: '最低报价格式不正确' })
  amountMin?: string;

  @IsOptional()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/, { message: '最高报价格式不正确' })
  amountMax?: string;

  /** 创建时间范围（ISO 字符串，前端转 UTC 后传入） */
  @IsOptional()
  @IsDateString({}, { message: '创建时间格式不正确' })
  createdAtStart?: string;

  @IsOptional()
  @IsDateString({}, { message: '创建时间格式不正确' })
  createdAtEnd?: string;

  /** 交付截止范围（ISO 字符串，前端转 UTC 后传入） */
  @IsOptional()
  @IsDateString({}, { message: '交付截止格式不正确' })
  deadlineStart?: string;

  @IsOptional()
  @IsDateString({}, { message: '交付截止格式不正确' })
  deadlineEnd?: string;

  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsEnum(ContentForm, { each: true, message: '内容形式不正确' })
  contentForms?: ContentForm[];

  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsEnum(OrderType, { each: true, message: '合作模式不正确' })
  orderTypes?: OrderType[];

  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsEnum(PriceType, { each: true, message: '报价类型不正确' })
  priceTypes?: PriceType[];

  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsString({ each: true, message: '标签不正确' })
  tags?: string[];

  /** 是否延期：yes = 交付截止已过且未交付完成（未发布/验收/回款/取消），no = 其余 */
  @IsOptional()
  @IsIn(['yes', 'no'], { message: '是否延期不正确' })
  isOverdue?: 'yes' | 'no';

  /**
   * 分页（可选）：page/pageSize 成对传入时分页返回 { items, total, page, pageSize }；
   * 不传则返回全量（日历视图与排他冲突全量匹配用）。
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

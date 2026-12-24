import { IsBoolean, IsDateString, IsOptional, IsString, Length, Matches } from 'class-validator';

/**
 * 编辑样品基础信息（不含状态；全字段可选，未传字段保持不变）。
 * 可清空字段约定：传 null 表示清空（@IsOptional 对 null 同样跳过校验），
 * 传 undefined / 不传 表示保持不变（service 里按 !== undefined 判断）。
 */
export class UpdateSampleDto {
  /** 改绑所属商单（可选；改了会重新校验商单属主） */
  @IsOptional()
  @IsString()
  orderId?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100, { message: '样品名称长度需为 1-100 个字符' })
  sampleName?: string;

  @IsOptional()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/, { message: '样品价值格式不正确' })
  estimateCost?: string | null;

  @IsOptional()
  @IsBoolean({ message: '是否需寄回不正确' })
  needReturn?: boolean;

  /** 品牌寄出时间（ISO 字符串）；传 null 清空 */
  @IsOptional()
  @IsDateString({}, { message: '寄出时间格式不正确' })
  sendTime?: string | null;

  /** 收货快递单号；传 null 或空串清空 */
  @IsOptional()
  @IsString()
  @Length(0, 100, { message: '收货快递单号长度需为 0-100 个字符' })
  trackingNo?: string | null;

  /** 收到样品时间（ISO 字符串）；传 null 清空 */
  @IsOptional()
  @IsDateString({}, { message: '收到时间格式不正确' })
  receiveTime?: string | null;

  @IsOptional()
  @IsString()
  @Length(1, 1000, { message: '履约要求长度需为 1-1000 个字符' })
  requirement?: string | null;

  @IsOptional()
  @IsString()
  @Length(0, 500, { message: '备注长度需为 0-500 个字符' })
  remark?: string | null;
}

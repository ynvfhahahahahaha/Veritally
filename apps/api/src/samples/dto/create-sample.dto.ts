import {
  IsBoolean,
  IsDateString,
  IsDefined,
  IsOptional,
  IsString,
  Length,
  Matches,
} from 'class-validator';

/** 新建样品（归属商单必填；新建后状态固定为 PENDING 待收货） */
export class CreateSampleDto {
  /** 所属商单 id（必填，service 校验商单属主且未软删除） */
  @IsDefined({ message: '所属商单不能为空' })
  @IsString()
  orderId: string;

  @IsDefined({ message: '样品名称不能为空' })
  @IsString()
  @Length(1, 100, { message: '样品名称长度需为 1-100 个字符' })
  sampleName: string;

  /** 样品价值（市场价，仅记录不进流水）；格式与商单金额 DTO 同正则：整数最多 8 位、小数最多 2 位 */
  @IsOptional()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/, { message: '样品价值格式不正确' })
  estimateCost?: string;

  /** 是否需寄回（借拍 true / 赠拍 false）；不传时 service 缺省为 true */
  @IsOptional()
  @IsBoolean({ message: '是否需寄回不正确' })
  needReturn?: boolean;

  /** 品牌寄出时间（ISO 字符串） */
  @IsOptional()
  @IsDateString({}, { message: '寄出时间格式不正确' })
  sendTime?: string;

  /** 收货快递单号（品牌寄出方向） */
  @IsOptional()
  @IsString()
  @Length(0, 100, { message: '收货快递单号长度需为 0-100 个字符' })
  trackingNo?: string;

  /** 收到样品时间（ISO 字符串） */
  @IsOptional()
  @IsDateString({}, { message: '收到时间格式不正确' })
  receiveTime?: string;

  @IsOptional()
  @IsString()
  @Length(1, 1000, { message: '履约要求长度需为 1-1000 个字符' })
  requirement?: string;

  @IsOptional()
  @IsString()
  @Length(0, 500, { message: '备注长度需为 0-500 个字符' })
  remark?: string;
}

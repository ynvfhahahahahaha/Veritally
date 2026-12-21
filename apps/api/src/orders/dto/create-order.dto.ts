import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';
import {
  ContentForm,
  OrderPlatform,
  OrderType,
  PriceType,
  SettlementStatus,
} from '@constratra/shared';

export class CreateOrderDto {
  @IsDefined({ message: '品牌名称不能为空' })
  @IsString()
  @Length(1, 50, { message: '品牌名称长度需为 1-50 个字符' })
  brandName: string;

  @IsOptional()
  @IsString()
  @Length(1, 50, { message: '商单名称长度需为 1-50 个字符' })
  name?: string;

  @IsOptional()
  @IsString()
  @Length(1, 50, { message: '商单单号长度需为 1-50 个字符' })
  orderNo?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100, { message: '对接人长度需为 1-100 个字符' })
  contact?: string;

  @IsDefined({ message: '发布平台不能为空' })
  @IsArray()
  @ArrayMinSize(1, { message: '请至少选择一个发布平台' })
  @IsEnum(OrderPlatform, { each: true, message: '发布平台不正确' })
  platforms: OrderPlatform[];

  @IsOptional()
  @IsString()
  @Length(1, 2000, { message: '需求文案长度需为 1-2000 个字符' })
  brief?: string;

  @IsOptional()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/, { message: '金额格式不正确' })
  amount?: string;

  /** 实收金额（选填）：已到账金额（如部分结算时先收的定金）；置换单不填 */
  @IsOptional()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/, { message: '实收金额格式不正确' })
  receivedAmount?: string;

  @IsDefined({ message: '合作类型不能为空' })
  @IsEnum(OrderType, { message: '合作类型不正确' })
  orderType: OrderType;

  @IsOptional()
  @IsEnum(SettlementStatus, { message: '结算状态不正确' })
  settlementStatus?: SettlementStatus;

  @IsOptional()
  @IsEnum(ContentForm, { message: '内容形式不正确' })
  contentForm?: ContentForm;

  @IsOptional()
  @IsEnum(PriceType, { message: '报价类型不正确' })
  priceType?: PriceType;

  @IsOptional()
  @IsArray()
  @IsString({ each: true, message: '标签不正确' })
  tags?: string[];

  @IsOptional()
  @IsDateString({}, { message: '交付截止时间格式不正确' })
  deliveryDeadline?: string;

  @IsOptional()
  @IsBoolean({ message: '排他开关不正确' })
  isExclusive?: boolean;

  @ValidateIf((o: CreateOrderDto) => o.isExclusive === true)
  @IsDefined({ message: '开启排他后需填写排他起始时间' })
  @IsDateString({}, { message: '排他起始时间格式不正确' })
  exclusiveStart?: string;

  @ValidateIf((o: CreateOrderDto) => o.isExclusive === true)
  @IsDefined({ message: '开启排他后需填写排他结束时间' })
  @IsDateString({}, { message: '排他结束时间格式不正确' })
  exclusiveEnd?: string;

  @IsOptional()
  @IsString()
  @Length(0, 500, { message: '备注长度需为 0-500 个字符' })
  remark?: string;
}

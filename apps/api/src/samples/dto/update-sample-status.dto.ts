import { IsDateString, IsDefined, IsEnum, IsOptional, IsString, Length } from 'class-validator';
import { SampleStatus } from '@constratra/shared';

/**
 * 样品状态流转参数。
 * 状态机规则见 samples.constants.ts 的 SAMPLE_STATUS_FLOW：
 * 单步前进，终态 RETURNED / KEPT 不可再流转。
 */
export class UpdateSampleStatusDto {
  @IsDefined({ message: '状态不能为空' })
  @IsEnum(SampleStatus, { message: '样品状态不正确' })
  status: SampleStatus;

  /**
   * 寄回时间（仅流转到 RETURNED 时有意义）：不传则 service 自动取当前时间。
   * 允许补填历史寄回日期（如事后补记）。
   */
  @IsOptional()
  @IsDateString({}, { message: '寄回时间格式不正确' })
  returnTime?: string;

  /** 寄回快递单号（仅流转到 RETURNED 时写入） */
  @IsOptional()
  @IsString()
  @Length(0, 100, { message: '寄回快递单号长度需为 0-100 个字符' })
  returnTrackingNo?: string;
}

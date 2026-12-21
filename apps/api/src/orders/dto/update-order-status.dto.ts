import { IsDefined, IsEnum, IsOptional, Matches } from 'class-validator';
import { OrderStatus } from '@constratra/shared';

export class UpdateOrderStatusDto {
  @IsDefined({ message: '状态不能为空' })
  @IsEnum(OrderStatus, { message: '商单状态不正确' })
  status: OrderStatus;

  /**
   * 实收金额（仅流转到 PAID_OFF 回款时必填）：实际到账金额，与约定报价 amount 可能不同（有扣点/议价等）。
   * 格式规则与 amount 保持一致（整数最多 8 位、小数最多 2 位）。
   */
  @IsOptional()
  @Matches(/^\d{1,8}(\.\d{1,2})?$/, { message: '实收金额格式不正确' })
  receivedAmount?: string;
}

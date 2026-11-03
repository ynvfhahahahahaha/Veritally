import { IsDefined, IsEnum } from 'class-validator';
import { OrderStatus } from '@constratra/shared';

export class UpdateOrderStatusDto {
  @IsDefined({ message: '状态不能为空' })
  @IsEnum(OrderStatus, { message: '商单状态不正确' })
  status: OrderStatus;
}

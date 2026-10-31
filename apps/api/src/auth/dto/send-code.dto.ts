import { IsDefined, Matches } from 'class-validator';

export class SendCodeDto {
  @IsDefined({ message: '手机号不能为空' })
  @Matches(/^1[3-9]\d{9}$/, { message: '手机号格式不正确' })
  phone: string;
}

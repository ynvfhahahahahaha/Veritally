import { IsDefined, IsString, Length, Matches } from 'class-validator';

export class LoginDto {
  // @IsDefined 兜底：class-validator 默认跳过 undefined 字段的校验
  @IsDefined({ message: '手机号不能为空' })
  @Matches(/^1[3-9]\d{9}$/, { message: '手机号格式不正确' })
  phone: string;

  @IsDefined({ message: '密码不能为空' })
  @IsString()
  @Length(6, 32, { message: '密码长度需为 6-32 位' })
  password: string;
}

import { IsDefined, IsString, Length, Matches } from 'class-validator';

export class RegisterDto {
  @IsDefined({ message: '手机号不能为空' })
  @Matches(/^1[3-9]\d{9}$/, { message: '手机号格式不正确' })
  phone: string;

  @IsDefined({ message: '验证码不能为空' })
  @Matches(/^\d{6}$/, { message: '验证码为 6 位数字' })
  code: string;

  @IsDefined({ message: '密码不能为空' })
  @IsString()
  @Length(6, 32, { message: '密码长度需为 6-32 位' })
  password: string;

  @IsDefined({ message: '昵称不能为空' })
  @IsString()
  @Length(1, 30, { message: '昵称长度需为 1-30 个字符' })
  nickname: string;
}

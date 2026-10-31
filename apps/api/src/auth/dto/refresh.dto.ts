import { IsDefined, IsJWT } from 'class-validator';

export class RefreshDto {
  @IsDefined({ message: 'refreshToken 不能为空' })
  @IsJWT({ message: 'refreshToken 格式不正确' })
  refreshToken: string;
}

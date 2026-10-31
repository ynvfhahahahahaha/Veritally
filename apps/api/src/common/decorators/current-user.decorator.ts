import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** JWT 解析后的当前用户（由 JwtStrategy.validate 注入 request.user） */
export interface JwtUser {
  userId: string;
  phone: string;
}

/**
 * @CurrentUser() 从请求中取当前登录用户。
 * 租户隔离约定：所有业务接口的查询必须基于 user.userId 过滤，禁止接受前端传入的 userId。
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): JwtUser => {
    const request = ctx.switchToHttp().getRequest<{ user: JwtUser }>();
    return request.user;
  },
);

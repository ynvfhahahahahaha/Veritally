import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtUser } from '../../common/decorators/current-user.decorator.js';
import { PrismaService } from '../../prisma/prisma.service.js';

interface AccessPayload {
  sub: string;
  phone: string;
}

/** access token 校验策略（Authorization: Bearer <token>） */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_ACCESS_SECRET ?? '',
    });
  }

  async validate(payload: AccessPayload): Promise<JwtUser> {
    // 查库确认用户仍存在（防删号后旧 token 继续有效）
    const user = await this.prisma.client.user.findUnique({
      where: { id: payload.sub },
      select: { id: true },
    });
    if (!user) {
      throw new UnauthorizedException('用户不存在');
    }
    return { userId: payload.sub, phone: payload.phone };
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { Redis } from 'ioredis';
import { PrismaService } from '../prisma/prisma.service.js';
import { REDIS_CLIENT } from '../redis/redis.module.js';
import { AUTH_CONSTANTS } from './auth.constants.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RefreshDto } from './dto/refresh.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { SendCodeDto } from './dto/send-code.dto.js';
import { SMS_PROVIDER } from './sms/sms.provider.interface.js';
import type { SMSProvider } from './sms/sms.provider.interface.js';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Inject(SMS_PROVIDER) private readonly smsProvider: SMSProvider,
  ) {}

  /** 发送注册验证码：60 秒冷却，Redis 存 5 分钟 */
  async sendCode(dto: SendCodeDto): Promise<void> {
    const { phone } = dto;
    // 防御：空值直接拦截，避免 undefined 进入 Redis key
    if (!phone) {
      throw new BadRequestException('手机号不能为空');
    }
    const cooldownKey = AUTH_CONSTANTS.REDIS_KEYS.smsCooldown(phone);
    if (await this.redis.exists(cooldownKey)) {
      throw new BadRequestException(
        `验证码发送过于频繁，请 ${AUTH_CONSTANTS.SMS_COOLDOWN_SECONDS} 秒后重试`,
      );
    }

    const code = AUTH_CONSTANTS.MOCK_CODE;
    await this.smsProvider.sendCode(phone, code);
    await this.redis.set(
      AUTH_CONSTANTS.REDIS_KEYS.smsCode(phone),
      code,
      'EX',
      AUTH_CONSTANTS.SMS_CODE_TTL_SECONDS,
    );
    await this.redis.set(cooldownKey, '1', 'EX', AUTH_CONSTANTS.SMS_COOLDOWN_SECONDS);
  }

  /** 注册：验证码比对（一次性）→ 查重 → bcrypt 入库 → 签发双 token */
  async register(dto: RegisterDto): Promise<AuthTokens> {
    const { phone, code, password, nickname } = dto;
    console.log('【register收到dto】', dto);
    // 防御：必填项空值直接拦截，避免 undefined 进入 Redis key / Prisma
    if (!phone) {
      throw new BadRequestException('手机号不能为空');
    }
    if (!code) {
      throw new BadRequestException('验证码不能为空');
    }
    if (!password) {
      throw new BadRequestException('密码不能为空');
    }
    if (!nickname) {
      throw new BadRequestException('昵称不能为空');
    }

    const codeKey = AUTH_CONSTANTS.REDIS_KEYS.smsCode(phone);
    const savedCode = await this.redis.get(codeKey);
    if (!savedCode || savedCode !== code) {
      throw new BadRequestException('验证码错误或已过期');
    }
    await this.redis.del(codeKey);

    const existing = await this.prisma.client.user.findUnique({ where: { phone } });
    if (existing) {
      throw new BadRequestException('该手机号已注册');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await this.prisma.client.user.create({
      data: { phone, password: passwordHash, nickname },
    });

    return this.issueTokens(user.id, phone);
  }

  /** 登录：Redis 限流（5 次失败锁 15 分钟）→ bcrypt 比对 → 签发双 token */
  async login(dto: LoginDto): Promise<AuthTokens> {
    const { phone, password } = dto;
    // 防御：空值直接拦截，避免 undefined 进入限流 key / Prisma
    if (!phone) {
      throw new BadRequestException('手机号不能为空');
    }
    if (!password) {
      throw new BadRequestException('密码不能为空');
    }

    const failKey = AUTH_CONSTANTS.REDIS_KEYS.loginFail(phone);
    const failCount = Number((await this.redis.get(failKey)) ?? 0);
    if (failCount >= AUTH_CONSTANTS.LOGIN_FAIL_LIMIT) {
      throw new ForbiddenException(
        `登录失败次数过多，请 ${AUTH_CONSTANTS.LOGIN_FAIL_TTL_SECONDS / 60} 分钟后重试`,
      );
    }

    const user = await this.prisma.client.user.findUnique({ where: { phone } });
    const passwordOk = user ? await bcrypt.compare(password, user.password) : false;
    if (!user || !passwordOk) {
      const newCount = await this.redis.incr(failKey);
      if (newCount === 1) {
        await this.redis.expire(failKey, AUTH_CONSTANTS.LOGIN_FAIL_TTL_SECONDS);
      }
      throw new UnauthorizedException('手机号或密码错误');
    }

    await this.redis.del(failKey);
    return this.issueTokens(user.id, phone);
  }

  /** 刷新：验 refresh JWT → 比对库中哈希（支持登出撤销）→ 签发新 access */
  async refresh(dto: RefreshDto): Promise<AuthTokens> {
    const { refreshToken } = dto;
    // 防御：空值直接拦截，避免 undefined 进入验签
    if (!refreshToken) {
      throw new BadRequestException('refreshToken 不能为空');
    }

    let payload: { sub: string };
    try {
      payload = await this.jwtService.verifyAsync<{ sub: string }>(refreshToken, {
        secret: process.env.JWT_REFRESH_SECRET ?? '',
      });
    } catch {
      throw new UnauthorizedException('refreshToken 无效或已过期');
    }

    const user = await this.prisma.client.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.refreshTokenHash || user.refreshTokenHash !== this.hashToken(refreshToken)) {
      throw new UnauthorizedException('refreshToken 已失效，请重新登录');
    }

    return this.issueTokens(user.id, user.phone);
  }

  /** 登出：清 refreshTokenHash，使 refresh token 失效 */
  async logout(userId: string): Promise<void> {
    await this.prisma.client.user.update({
      where: { id: userId },
      data: { refreshTokenHash: null },
    });
  }

  /** 当前用户信息 */
  profile(
    userId: string,
  ): Promise<{ id: string; phone: string; nickname: string; createdAt: Date } | null> {
    return this.prisma.client.user.findUnique({
      where: { id: userId },
      select: { id: true, phone: true, nickname: true, createdAt: true },
    });
  }

  /** 签发 access + refresh，并把 refresh 的 sha256 哈希入库（用于校验与撤销） */
  private async issueTokens(userId: string, phone: string): Promise<AuthTokens> {
    const accessToken = await this.jwtService.signAsync(
      { sub: userId, phone },
      {
        secret: process.env.JWT_ACCESS_SECRET ?? '',
        expiresIn: AUTH_CONSTANTS.ACCESS_TOKEN_EXPIRES_IN,
      },
    );
    const refreshToken = await this.jwtService.signAsync(
      { sub: userId, phone },
      {
        secret: process.env.JWT_REFRESH_SECRET ?? '',
        expiresIn: AUTH_CONSTANTS.REFRESH_TOKEN_EXPIRES_IN,
      },
    );

    await this.prisma.client.user.update({
      where: { id: userId },
      data: { refreshTokenHash: this.hashToken(refreshToken) },
    });

    return { accessToken, refreshToken };
  }

  /** refresh token 本身高熵且已签名，sha256 仅用于库中比对撤销 */
  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}

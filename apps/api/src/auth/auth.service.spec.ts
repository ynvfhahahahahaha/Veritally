import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { REDIS_CLIENT } from '../redis/redis.module.js';
import { AuthService } from './auth.service.js';
import { SMS_PROVIDER } from './sms/sms.provider.interface.js';

// bcrypt 是 native 模块，单测中 mock 掉保证速度与确定性
vi.mock('bcrypt', () => ({
  hash: vi
    .fn<(password: string, rounds: number) => Promise<string>>()
    .mockResolvedValue('hashed-password'),
  compare: vi.fn<(password: string, hash: string) => Promise<boolean>>().mockResolvedValue(true),
}));

/** user.update 的调用参数结构（用于断言 refreshTokenHash 入库） */
interface UserUpdateArgs {
  where: { id: string };
  data: { refreshTokenHash: string | null };
}

describe('AuthService', () => {
  let service: AuthService;

  const prismaMock = {
    client: {
      user: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn<(args: UserUpdateArgs) => Promise<unknown>>(),
      },
    },
  };
  const jwtMock = { signAsync: vi.fn(), verifyAsync: vi.fn() };
  const redisMock = {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    exists: vi.fn(),
    incr: vi.fn(),
    expire: vi.fn(),
  };
  const smsMock = { sendCode: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: JwtService, useValue: jwtMock },
        { provide: REDIS_CLIENT, useValue: redisMock },
        { provide: SMS_PROVIDER, useValue: smsMock },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  describe('register', () => {
    it('验证码错误时抛 400', async () => {
      redisMock.get.mockResolvedValue('654321');

      await expect(
        service.register({
          phone: '13800138000',
          code: '123456',
          password: 'abc123',
          nickname: '测试博主',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('手机号已注册时抛 400', async () => {
      redisMock.get.mockResolvedValue('123456');
      prismaMock.client.user.findUnique.mockResolvedValue({ id: 'u1' });

      await expect(
        service.register({
          phone: '13800138000',
          code: '123456',
          password: 'abc123',
          nickname: '测试博主',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('注册成功后签发双 token 并入库 refresh 哈希', async () => {
      redisMock.get.mockResolvedValue('123456');
      prismaMock.client.user.findUnique.mockResolvedValue(null);
      prismaMock.client.user.create.mockResolvedValue({ id: 'u1' });
      jwtMock.signAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token');

      const result = await service.register({
        phone: '13800138000',
        code: '123456',
        password: 'abc123',
        nickname: '测试博主',
      });

      expect(result).toEqual({ accessToken: 'access-token', refreshToken: 'refresh-token' });
      // 验证码用后即删
      expect(redisMock.del).toHaveBeenCalledWith('sms:code:13800138000');
      // refresh 哈希（64 位 hex）入库
      const updateCall = prismaMock.client.user.update.mock.calls[0][0];
      expect(updateCall.data.refreshTokenHash).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  describe('login', () => {
    const loginDto = { phone: '13800138000', password: 'abc123' };

    it('失败次数达到 5 次时直接 403', async () => {
      redisMock.get.mockResolvedValue('5');

      await expect(service.login(loginDto)).rejects.toThrow(ForbiddenException);
      expect(prismaMock.client.user.findUnique).not.toHaveBeenCalled();
    });

    it('密码错误时计数并抛 401', async () => {
      redisMock.get.mockResolvedValue(null);
      prismaMock.client.user.findUnique.mockResolvedValue({ id: 'u1', password: 'hash' });
      const compareMock = bcrypt.compare as Mock<
        (password: string, hash: string) => Promise<boolean>
      >;
      compareMock.mockResolvedValueOnce(false);
      redisMock.incr.mockResolvedValue(2);

      await expect(service.login(loginDto)).rejects.toThrow(UnauthorizedException);
      expect(redisMock.incr).toHaveBeenCalledWith('login:fail:13800138000');
    });

    it('登录成功清空失败计数并返回双 token', async () => {
      redisMock.get.mockResolvedValue('3');
      prismaMock.client.user.findUnique.mockResolvedValue({
        id: 'u1',
        password: 'hash',
        phone: '13800138000',
      });
      jwtMock.signAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token');

      const result = await service.login(loginDto);

      expect(result.accessToken).toBe('access-token');
      expect(redisMock.del).toHaveBeenCalledWith('login:fail:13800138000');
    });
  });

  describe('refresh', () => {
    it('哈希不匹配（已登出/泄露）时抛 401', async () => {
      jwtMock.verifyAsync.mockResolvedValue({ sub: 'u1' });
      prismaMock.client.user.findUnique.mockResolvedValue({
        id: 'u1',
        refreshTokenHash: 'other-hash',
      });

      await expect(service.refresh({ refreshToken: 'some.jwt.token' })).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('refresh token 无效时抛 401', async () => {
      jwtMock.verifyAsync.mockRejectedValue(new Error('invalid'));

      await expect(service.refresh({ refreshToken: 'bad.token' })).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});

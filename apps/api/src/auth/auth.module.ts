import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { MockSMSProvider } from './sms/mock-sms.provider.js';
import { SMS_PROVIDER } from './sms/sms.provider.interface.js';
import { JwtStrategy } from './strategies/jwt.strategy.js';

@Module({
  imports: [
    PassportModule,
    // 不配默认 secret：access/refresh 双密钥在签名/验证时显式传入
    JwtModule.register({}),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, { provide: SMS_PROVIDER, useClass: MockSMSProvider }],
})
export class AuthModule {}

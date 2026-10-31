import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { JwtUser } from '../common/decorators/current-user.decorator.js';
import { AuthService } from './auth.service.js';
import type { AuthTokens } from './auth.service.js';
// DTO 必须值导入：emitDecoratorMetadata 才能把真实类写入 design:paramtypes（ValidationPipe 依赖）
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { SendCodeDto } from './dto/send-code.dto.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('sms-code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '发送注册验证码（开发环境固定 123456，见后端控制台）' })
  sendCode(@Body() dto: SendCodeDto): Promise<void> {
    return this.authService.sendCode(dto);
  }

  @Post('register')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '手机号注册，返回双 token' })
  register(@Body() dto: RegisterDto): Promise<AuthTokens> {
    return this.authService.register(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '手机号+密码登录，连续失败 5 次锁定 15 分钟' })
  login(@Body() dto: LoginDto): Promise<AuthTokens> {
    return this.authService.login(dto);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '用 refreshToken 换新 accessToken' })
  refresh(@Body() dto: RefreshDto): Promise<AuthTokens> {
    return this.authService.refresh(dto);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '退出登录（撤销 refresh token）' })
  logout(@CurrentUser() user: JwtUser): Promise<void> {
    return this.authService.logout(user.userId);
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '当前用户信息' })
  profile(
    @CurrentUser() user: JwtUser,
  ): Promise<{ id: string; phone: string; nickname: string; createdAt: Date } | null> {
    return this.authService.profile(user.userId);
  }
}

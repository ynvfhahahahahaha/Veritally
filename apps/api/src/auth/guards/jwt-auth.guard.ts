import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** 需要登录的接口挂 @UseGuards(JwtAuthGuard) */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}

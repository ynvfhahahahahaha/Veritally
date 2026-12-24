import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module.js';
import { RequestLoggerMiddleware } from './common/middleware/request-logger.middleware.js';
import { HealthController } from './health/health.controller.js';
import { OrdersModule } from './orders/orders.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RedisModule } from './redis/redis.module.js';
import { SamplesModule } from './samples/samples.module.js';

@Module({
  imports: [
    // 加载 .env（isGlobal），须放在依赖 process.env 的模块之前
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    RedisModule,
    AuthModule,
    OrdersModule,
    SamplesModule,
  ],
  // 平台健康探针端点（GET /api/health），详见 HealthController 注释
  controllers: [HealthController],
})
export class AppModule implements NestModule {
  /** 全局 HTTP 访问日志（类中间件经 MiddlewareConsumer 注册，保留 DI 能力） */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestLoggerMiddleware).forRoutes('*');
  }
}

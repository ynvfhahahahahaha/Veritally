import 'reflect-metadata';
// ↑ 必须为文件第一行语句：class-validator 装饰器与 Nest DI 依赖 Reflect 元数据，
//   ESM 按 import 声明顺序求值，reflect-metadata 必须先于 @nestjs/* 与业务模块执行

// TS 6 编译 emitDecoratorMetadata 时生成 Reflect.metadata(k, v) 调用（Decorator Metadata 提案 API），
// reflect-metadata 0.2.x 不提供该方法 → design:paramtypes / design:type 元数据静默丢失，
// 导致 Nest ValidationPipe 拿不到 DTO 类型（metatype），@Body() 参数被转换为 undefined。
// 桥接：按 TS 编译产物的调用形式（__decorate 数组中的 (target, key) 装饰器）翻译为 defineMetadata。
if (typeof Reflect.metadata !== 'function') {
  Object.defineProperty(Reflect, 'metadata', {
    value:
      (metadataKey: string, metadataValue: unknown) =>
      (target: object, propertyKey?: string | symbol): void => {
        if (propertyKey === undefined) {
          Reflect.defineMetadata(metadataKey, metadataValue, target);
        } else {
          Reflect.defineMetadata(metadataKey, metadataValue, target, propertyKey);
        }
      },
    writable: false,
    configurable: true,
  });
}

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { TransformInterceptor } from './common/interceptors/transform.interceptor.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // 所有接口统一挂 /api 前缀
  app.setGlobalPrefix('api');

  // 全局参数校验：剥离未声明字段 + 自动类型转换
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  // 统一响应与异常格式 { code, message, data }
  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());

  // Swagger 文档
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Constratra API')
    .setDescription('簿主——博主台账 SaaS 接口文档')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();

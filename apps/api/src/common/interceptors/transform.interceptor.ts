import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/** 统一成功响应格式 */
export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T | null;
}

/**
 * 统一响应拦截器：把 controller 返回值包装为 { code: 0, message: 'ok', data }
 * 失败响应由 HttpExceptionFilter 处理。
 */
@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<T, ApiResponse<T>> {
  intercept(_context: ExecutionContext, next: CallHandler<T>): Observable<ApiResponse<T>> {
    return next.handle().pipe(map((data) => ({ code: 0, message: 'ok', data: data ?? null })));
  }
}

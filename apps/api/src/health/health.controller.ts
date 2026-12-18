import { Controller, Get } from '@nestjs/common';

/**
 * 健康检查端点（GET /api/health）。
 *
 * 为什么需要：Render 等 PaaS 平台的健康探针默认 GET /，
 * 本项目全局前缀为 /api、根路径无任何路由会返回 404，
 * 探针会判定实例 unhealthy 导致部署失败/实例反复重启，故单独提供此端点。
 *
 * 实现约定：只做存活检查（进程能响应即 200），不探测 DB/Redis——
 * 避免数据库短暂抖动被平台误判为实例故障而触发自动重启；
 * 基础设施故障由业务请求的报错与平台数据库自身的监控暴露。
 */
@Controller('health')
export class HealthController {
  @Get()
  check(): { status: string } {
    return { status: 'ok' };
  }
}

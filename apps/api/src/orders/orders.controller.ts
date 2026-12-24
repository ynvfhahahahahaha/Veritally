import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { JwtUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { OrdersService } from './orders.service.js';
// DTO 必须值导入：emitDecoratorMetadata 才能把真实类写入 design:paramtypes（ValidationPipe 依赖）
import { CreateOrderDto } from './dto/create-order.dto.js';
import { QueryOrderDto } from './dto/query-order.dto.js';
import { UpdateOrderDto } from './dto/update-order.dto.js';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto.js';

@ApiTags('orders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @ApiOperation({
    summary:
      '商单列表（支持筛选：单号/博主/平台/状态/结算状态/报价/时间/内容形式/合作模式/报价类型/标签/是否延期；传 page/pageSize 分页，不传返回全量）',
  })
  list(@CurrentUser() user: JwtUser, @Query() query: QueryOrderDto) {
    return this.ordersService.list(user.userId, query);
  }

  // 注意：stats 路由必须声明在 @Get(':id') 之前，否则 'stats' 会被 :id 动态参数匹配走
  @Get('stats')
  @ApiOperation({
    summary: '总览统计（进行中数/本月新签数/待收款总额/已结清金额）',
  })
  stats(@CurrentUser() user: JwtUser) {
    return this.ordersService.stats(user.userId);
  }

  // 注意：tags 路由同样必须声明在 @Get(':id') 之前，否则 'tags' 会被 :id 动态参数匹配走
  @Get('tags')
  @ApiOperation({ summary: '全量自定义标签池（筛选下拉选项数据源）' })
  listTags(@CurrentUser() user: JwtUser) {
    return this.ordersService.listTags(user.userId);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '新建商单（状态固定为洽谈）' })
  create(@CurrentUser() user: JwtUser, @Body() dto: CreateOrderDto) {
    return this.ordersService.create(user.userId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: '商单详情（含样品）' })
  detail(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.ordersService.detail(user.userId, id);
  }

  @Put(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '编辑商单基础信息（不含状态）' })
  update(@CurrentUser() user: JwtUser, @Param('id') id: string, @Body() dto: UpdateOrderDto) {
    return this.ordersService.update(user.userId, id, dto);
  }

  @Patch(':id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '商单状态流转（单步前进/取消；置换单验收即完成）' })
  updateStatus(
    @CurrentUser() user: JwtUser,
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateStatus(user.userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '删除商单（级联删除样品与作品绑定）' })
  remove(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.ordersService.remove(user.userId, id);
  }
}

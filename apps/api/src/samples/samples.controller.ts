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
import { SamplesService } from './samples.service.js';
// DTO 必须值导入：emitDecoratorMetadata 才能把真实类写入 design:paramtypes（ValidationPipe 依赖）
import { CreateSampleDto } from './dto/create-sample.dto.js';
import { QuerySampleDto } from './dto/query-sample.dto.js';
import { UpdateSampleDto } from './dto/update-sample.dto.js';
import { UpdateSampleStatusDto } from './dto/update-sample-status.dto.js';

@ApiTags('samples')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('samples')
export class SamplesController {
  constructor(private readonly samplesService: SamplesService) {}

  @Get()
  @ApiOperation({
    summary:
      '样品列表（筛选：关键词/状态/所属商单/是否需寄回/收到时间；传 page/pageSize 分页，不传返回全量）',
  })
  list(@CurrentUser() user: JwtUser, @Query() query: QuerySampleDto) {
    return this.samplesService.list(user.userId, query);
  }

  // 注意：stats 路由必须声明在 @Get(':id') 之前，否则 'stats' 会被 :id 动态参数匹配走
  @Get('stats')
  @ApiOperation({
    summary: '样品总览统计（样品总数/待签收/未使用/闲置/闲置价值合计）',
  })
  stats(@CurrentUser() user: JwtUser) {
    return this.samplesService.stats(user.userId);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '新建样品（状态固定为待收货）' })
  create(@CurrentUser() user: JwtUser, @Body() dto: CreateSampleDto) {
    return this.samplesService.create(user.userId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: '样品详情（含所属商单摘要）' })
  detail(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.samplesService.detail(user.userId, id);
  }

  @Put(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '编辑样品基础信息（不含状态）' })
  update(@CurrentUser() user: JwtUser, @Param('id') id: string, @Body() dto: UpdateSampleDto) {
    return this.samplesService.update(user.userId, id, dto);
  }

  @Patch(':id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '样品状态流转（单步前进；寄回可带寄回时间/单号）' })
  updateStatus(
    @CurrentUser() user: JwtUser,
    @Param('id') id: string,
    @Body() dto: UpdateSampleStatusDto,
  ) {
    return this.samplesService.updateStatus(user.userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: '删除样品（软删除）' })
  remove(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.samplesService.remove(user.userId, id);
  }
}

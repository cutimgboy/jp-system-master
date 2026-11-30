import { Controller, Get, Post, Put, Delete, Param, Body, BadRequestException, NotFoundException, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { DepositFeedConfigEntity } from './entities/deposit-feed-config.entity';

/** 轮播文案支持配置的币种（与 admin/src/mock/platformData.ts depositFeedCurrencyOptions 一致） */
const SUPPORTED_FEED_CURRENCIES = ['USD', 'VND', 'THB', 'IDR', 'PHP', 'INR'];

function formatDateTime(value?: Date | string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 解析非负数值（金额），非法时回退默认值 */
function parseAmount(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : fallback;
}

/** 解析非负整数（展示顺序），非法时回退默认值 */
function parseOrder(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isInteger(num) && num >= 0 ? num : fallback;
}

/** 解析短文本（时间/昵称/国籍），超长截断 */
function parseText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

/**
 * 后台管理端：前端数据配置-用户入金数据配置
 * 对应 admin/src/pages/frontend-config/DepositFeedConfig.tsx：
 * - GET    /admin/frontend-config/deposit-feed      列表（按 displayOrder 升序）
 * - POST   /admin/frontend-config/deposit-feed      新增动态
 * - PUT    /admin/frontend-config/deposit-feed/:id  更新（全量编辑 / 排序 / 上下线）
 * - DELETE /admin/frontend-config/deposit-feed/:id  删除动态
 */
@Controller('admin/frontend-config/deposit-feed')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminDepositFeedConfigController {
  constructor(
    @InjectRepository(DepositFeedConfigEntity)
    private readonly repository: Repository<DepositFeedConfigEntity>,
  ) {}

  /** 列表（按展示顺序排序，前端轮播顺序一致） */
  @Get()
  async list() {
    const rows = await this.repository.find({ order: { displayOrder: 'ASC', id: 'ASC' } });
    return { code: 0, msg: '请求成功', data: rows.map((row) => this.mapDto(row)) };
  }

  /** 新增动态；body: { time, maskedName, nationality, currency, amount, rewardAmount, displayOrder?, enabled? } */
  @Post()
  async create(@Body() body: Record<string, unknown>) {
    const currency = typeof body['currency'] === 'string' && SUPPORTED_FEED_CURRENCIES.includes(body['currency'])
      ? body['currency']
      : 'USD';
    const entity = this.repository.create({
      showTime: parseText(body['time'], 8),
      maskedName: parseText(body['maskedName'], 32),
      nationality: parseText(body['nationality'], 32),
      currency,
      amount: parseAmount(body['amount']),
      rewardAmount: parseAmount(body['rewardAmount']),
      displayOrder: parseOrder(body['displayOrder'], 0),
      enabled: body['enabled'] === false ? 0 : 1,
    });
    const saved = await this.repository.save(entity);
    return { code: 0, msg: '新增成功', data: this.mapDto(saved) };
  }

  /** 更新动态（编辑 / 排序 / 上下线共用，仅更新传入字段） */
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    const rowId = Number(id);
    if (!Number.isInteger(rowId) || rowId <= 0) {
      throw new BadRequestException('记录 ID 不合法');
    }
    const entity = await this.repository.findOne({ where: { id: rowId } });
    if (!entity) {
      throw new NotFoundException('入金动态不存在');
    }

    if (body['time'] !== undefined) entity.showTime = parseText(body['time'], 8);
    if (body['maskedName'] !== undefined) entity.maskedName = parseText(body['maskedName'], 32);
    if (body['nationality'] !== undefined) entity.nationality = parseText(body['nationality'], 32);
    if (body['currency'] !== undefined) {
      if (typeof body['currency'] !== 'string' || !SUPPORTED_FEED_CURRENCIES.includes(body['currency'])) {
        throw new BadRequestException('币种不支持');
      }
      entity.currency = body['currency'];
    }
    if (body['amount'] !== undefined) entity.amount = parseAmount(body['amount']);
    if (body['rewardAmount'] !== undefined) entity.rewardAmount = parseAmount(body['rewardAmount']);
    if (body['displayOrder'] !== undefined) {
      if (!Number.isInteger(Number(body['displayOrder'])) || Number(body['displayOrder']) < 0) {
        throw new BadRequestException('展示顺序须为非负整数');
      }
      entity.displayOrder = Number(body['displayOrder']);
    }
    if (body['enabled'] !== undefined) {
      if (typeof body['enabled'] !== 'boolean') {
        throw new BadRequestException('上下线状态须为布尔值');
      }
      entity.enabled = body['enabled'] ? 1 : 0;
    }

    const saved = await this.repository.save(entity);
    return { code: 0, msg: '保存成功', data: this.mapDto(saved) };
  }

  /** 删除动态 */
  @Delete(':id')
  async remove(@Param('id') id: string) {
    const rowId = Number(id);
    if (!Number.isInteger(rowId) || rowId <= 0) {
      throw new BadRequestException('记录 ID 不合法');
    }
    const entity = await this.repository.findOne({ where: { id: rowId } });
    if (!entity) {
      throw new NotFoundException('入金动态不存在');
    }
    await this.repository.remove(entity);
    return { code: 0, msg: '删除成功', data: null };
  }

  /** 实体 → 前端 DTO（与 admin mock DepositFeedItem 字段同构） */
  private mapDto(row: DepositFeedConfigEntity) {
    return {
      id: row.id,
      time: row.showTime,
      maskedName: row.maskedName,
      nationality: row.nationality,
      currency: row.currency,
      amount: Number(row.amount),
      rewardAmount: Number(row.rewardAmount),
      displayOrder: row.displayOrder,
      enabled: row.enabled === 1,
      createdTime: formatDateTime(row.createdAt),
    };
  }
}

/**
 * APP 端公开只读接口：入金动态轮播数据
 * - GET /api/frontend-config/deposit-feed
 * 无需登录；仅返回已上线（enabled=1）条目，按展示顺序升序，与 app 前端
 * services/depositFeed.ts 的约定结构（DepositFeedItem）一致。
 */
@Controller('api/frontend-config/deposit-feed')
export class PublicDepositFeedController {
  constructor(
    @InjectRepository(DepositFeedConfigEntity)
    private readonly repository: Repository<DepositFeedConfigEntity>,
  ) {}

  @Get()
  async list() {
    const rows = await this.repository.find({
      where: { enabled: 1 },
      order: { displayOrder: 'ASC', id: 'ASC' },
    });
    return { code: 0, msg: '请求成功', data: rows.map((row) => this.mapPublicDto(row)) };
  }

  /** 实体 → APP 端 DTO（不暴露后台管理字段） */
  private mapPublicDto(row: DepositFeedConfigEntity) {
    return {
      id: row.id,
      time: row.showTime,
      maskedName: row.maskedName,
      nationality: row.nationality,
      currency: row.currency,
      amount: Number(row.amount),
      rewardAmount: Number(row.rewardAmount),
      displayOrder: row.displayOrder,
    };
  }
}

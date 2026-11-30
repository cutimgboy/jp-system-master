import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotifyConfigEntity } from './entities/notify-config.entity';
import { AlertLevel } from './alert.types';

/** 单个渠道参数 */
export interface ChannelConfig {
  enabled: boolean;
  /** 每分钟限流条数 */
  rateLimitPerMin: number;
  /** 最大尝试次数（含首次），耗尽进死信 */
  maxAttempts: number;
  /** 重试退避秒数（第 N 次失败后等待 backoffSec[N-1]） */
  backoffSec: number[];
}

/** 路由目标（telegram 用 chatId/threadId，feishu 用 webhookKey） */
export interface RouteTarget {
  channel: 'telegram' | 'feishu';
  chatId?: string;
  threadId?: string;
  webhookKey?: string;
}

/** 路由配置：rules 顺序匹配（事件类型精确 → module:level → module:* → *），p0Broadcast P0 级追加广播 */
export interface RoutesConfig {
  rules: Array<{ match: string; targets: RouteTarget[] }>;
  p0Broadcast: RouteTarget[];
  /** 静默时段（Asia/Ho_Chi_Minh），allowLevels 之外的级别跳过发送；null 表示不启用 */
  quietHours: { start: string; end: string; allowLevels: string[] } | null;
}

/** 默认渠道参数 */
export const DEFAULT_CHANNEL_CONFIG: ChannelConfig = {
  enabled: true,
  rateLimitPerMin: 60,
  maxAttempts: 3,
  backoffSec: [60, 300, 1500],
};

const DEFAULT_ROUTES: RoutesConfig = {
  rules: [
    { match: '*', targets: [{ channel: 'feishu', webhookKey: 'TEST' }] },
  ],
  p0Broadcast: [{ channel: 'feishu', webhookKey: 'TEST' }],
  quietHours: null,
};

const DEFAULT_TEMPLATES = {
  roleNames: {
    super_admin: '超级管理员',
    finance: '资金',
    risk: '风控',
    ops: '运营',
    cs: '客服',
    viewer: '只读',
  },
};

/**
 * 通知配置服务：读 notify_configs 表，30s 内存缓存
 * 表为空时（首次启动）自动写入种子配置，便于开箱联调
 */
@Injectable()
export class AlertConfigService implements OnModuleInit {
  private readonly logger = new Logger(AlertConfigService.name);
  /** 30s TTL 内存缓存 */
  private static readonly CACHE_TTL_MS = 30_000;
  private readonly cache = new Map<string, { value: Record<string, unknown>; expireAt: number }>();

  constructor(
    @InjectRepository(NotifyConfigEntity)
    private readonly configRepository: Repository<NotifyConfigEntity>,
  ) {}

  /** 首次启动播种默认配置（仅表为空时） */
  async onModuleInit(): Promise<void> {
    try {
      const count = await this.configRepository.count();
      if (count > 0) return;
      const seedRows: Array<Omit<NotifyConfigEntity, 'id' | 'updateTime'>> = [
        { key: 'global', value: { enabled: true }, remark: '全局开关（enabled=false 时只落库不入队发送）', updatedBy: null },
        { key: 'channels', value: {
          telegram: { enabled: true, rateLimitPerMin: 15, maxAttempts: 3, backoffSec: [60, 300, 1500] },
          feishu: { enabled: true, rateLimitPerMin: 80, maxAttempts: 3, backoffSec: [60, 300, 1500] },
        }, remark: '渠道参数：限流/重试退避', updatedBy: null },
        { key: 'routes', value: DEFAULT_ROUTES as unknown as Record<string, unknown>, remark: '路由规则 + P0 广播 + 静默时段', updatedBy: null },
        { key: 'events', value: {}, remark: '事件级开关：eventType → false 关闭发送', updatedBy: null },
        { key: 'templates', value: DEFAULT_TEMPLATES as unknown as Record<string, unknown>, remark: '渲染模板（角色中文名映射等）', updatedBy: null },
      ];
      // TypeORM 对 json 列的 insert 深部分类型签名过于严格，这里统一收窄
      await this.configRepository.insert(seedRows as unknown as Parameters<typeof this.configRepository.insert>[0]);
      this.logger.log('notify_configs 为空，已写入默认种子配置');
    } catch (error) {
      this.logger.error(`通知配置播种失败: ${error?.['message'] ?? error}`);
    }
  }

  /** 读原始配置（带 30s 缓存），缺失时返回 null */
  private async getRaw(key: string): Promise<Record<string, unknown> | null> {
    const cached = this.cache.get(key);
    if (cached && cached.expireAt > Date.now()) {
      return cached.value;
    }
    const row = await this.configRepository.findOne({ where: { key } });
    const value = (row?.value ?? null) as Record<string, unknown> | null;
    if (value) {
      this.cache.set(key, { value, expireAt: Date.now() + AlertConfigService.CACHE_TTL_MS });
    } else {
      this.cache.delete(key);
    }
    return value;
  }

  /** 全局开关（env STAFF_ALERT_ENABLED=false 在 emit 层单独拦截） */
  async getGlobal(): Promise<{ enabled: boolean }> {
    const raw = await this.getRaw('global');
    return { enabled: raw?.['enabled'] !== false };
  }

  /** 渠道参数（合并默认值） */
  async getChannels(): Promise<Record<string, ChannelConfig>> {
    const raw = (await this.getRaw('channels')) ?? {};
    const merged: Record<string, ChannelConfig> = {};
    for (const [name, cfg] of Object.entries(raw)) {
      merged[name] = { ...DEFAULT_CHANNEL_CONFIG, ...(cfg as Partial<ChannelConfig>) };
    }
    return merged;
  }

  /** 事件级开关：未配置视为开启 */
  async getEventSwitch(eventType: string): Promise<boolean> {
    const raw = (await this.getRaw('events')) ?? {};
    return raw?.[eventType] !== false;
  }

  /**
   * 事件级阈值/参数配置：返回该事件在 events 配置下的原始对象（缺省返回 null）。
   * 形如 notify_configs key='events'：{ "svc.timeout": { "slaMinutes": 1 }, "fx.spike": { "changePct": 5 } }
   */
  async getEventThreshold(eventType: string): Promise<Record<string, unknown> | null> {
    const raw = (await this.getRaw('events')) ?? {};
    const cfg = raw?.[eventType];
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return null;
    return cfg as Record<string, unknown>;
  }

  /** 路由配置（合并默认值） */
  async getRoutes(): Promise<RoutesConfig> {
    const raw = (await this.getRaw('routes')) as Partial<RoutesConfig> | null;
    if (!raw) return DEFAULT_ROUTES;
    return {
      rules: Array.isArray(raw.rules) ? raw.rules : DEFAULT_ROUTES.rules,
      p0Broadcast: Array.isArray(raw.p0Broadcast) ? raw.p0Broadcast : DEFAULT_ROUTES.p0Broadcast,
      quietHours: raw.quietHours ?? null,
    };
  }

  /** 渲染模板（角色中文名映射等） */
  async getTemplates(): Promise<Record<string, Record<string, string>>> {
    return ((await this.getRaw('templates')) ?? DEFAULT_TEMPLATES) as Record<string, Record<string, string>>;
  }

  /** 渠道级静默时段（存于 routes.quietHours，供 Worker 直接取用） */
  async getQuietHours(): Promise<RoutesConfig['quietHours']> {
    return (await this.getRoutes()).quietHours;
  }

  /** 后台可写的配置键白名单 */
  static readonly WRITABLE_KEYS = ['global', 'channels', 'routes', 'events', 'templates'] as const;

  /** 读取全部配置行（后台配置页用，不走缓存） */
  async getAllConfigs(): Promise<NotifyConfigEntity[]> {
    return this.configRepository.find({ order: { key: 'ASC' } });
  }

  /** 写入配置（upsert）并立即失效内存缓存；失败抛出由控制器转 HTTP 错误 */
  async updateConfig(
    key: string,
    value: Record<string, unknown>,
    updatedBy: string | null,
    remark?: string,
  ): Promise<NotifyConfigEntity> {
    const row = await this.configRepository.findOne({ where: { key } });
    if (row) {
      row.value = value;
      if (remark !== undefined) row.remark = remark;
      if (updatedBy) row.updatedBy = updatedBy;
      await this.configRepository.save(row);
    } else {
      await this.configRepository.insert({
        key,
        value,
        remark: remark ?? null,
        updatedBy,
      } as unknown as Parameters<typeof this.configRepository.insert>[0]);
    }
    this.cache.delete(key);
    return (await this.configRepository.findOne({ where: { key } }))!;
  }

  /** 手动失效内存缓存（单键或全量） */
  invalidateCache(key?: string): void {
    if (key) this.cache.delete(key);
    else this.cache.clear();
  }
}

/** 便捷导出：级别类型守卫（emit 入参容错） */
export function normalizeLevel(level: string): AlertLevel {
  return level === 'P0' || level === 'P2' ? level : 'P1';
}

import { Injectable } from '@nestjs/common';
import { AdminAlertEvent } from './alert.types';
import { AlertConfigService, RouteTarget, RoutesConfig } from './alert-config.service';
import { ChannelTarget } from './channels/channel-adapter';

/** 解析结果：渠道 + 发送目标 */
export interface ResolvedRoute {
  channel: 'telegram' | 'feishu';
  target: ChannelTarget;
}

/**
 * 路由解析服务：
 * - rules 顺序匹配：事件类型精确 → `module:level` → `module:*` → `*`（首个命中生效）
 * - P0 事件追加 p0Broadcast 目标（按渠道+目标去重）
 * - 渠道级开关（TELEGRAM_BOT_ENABLED / FEISHU_ENABLED=false）或目标缺必要字段 → 不返回该渠道；
 *   token/webhook URL 缺失留给渠道适配器抛错（走重试 + 死信，便于配置错误可观测）
 */
@Injectable()
export class AlertRoutingService {
  constructor(private readonly config: AlertConfigService) {}

  async resolve(event: AdminAlertEvent): Promise<ResolvedRoute[]> {
    const routes: RoutesConfig = await this.config.getRoutes();

    // 1) rules 顺序匹配
    const matched = routes.rules.find((rule) => this.matchRule(rule.match, event));
    const targets: RouteTarget[] = [...(matched?.targets ?? [])];

    // 2) P0 追加广播目标
    if (event.level === 'P0') {
      for (const t of routes.p0Broadcast) {
        if (!targets.some((x) => x.channel === t.channel && this.targetLabel(x) === this.targetLabel(t))) {
          targets.push(t);
        }
      }
    }

    // 3) 渠道级开关与目标字段校验
    const resolved: ResolvedRoute[] = [];
    for (const t of targets) {
      if (t.channel === 'telegram') {
        if (process.env.TELEGRAM_BOT_ENABLED === 'false') continue;
        if (!t.chatId) continue;
        resolved.push({ channel: 'telegram', target: { chatId: t.chatId, threadId: t.threadId } });
      } else if (t.channel === 'feishu') {
        if (process.env.FEISHU_ENABLED === 'false') continue;
        if (!t.webhookKey) continue;
        resolved.push({ channel: 'feishu', target: { webhookKey: t.webhookKey } });
      }
    }
    return resolved;
  }

  /** 规则匹配：'*' 通配 / 'module:level' / 'module:*' / 事件类型精确 */
  private matchRule(match: string, event: AdminAlertEvent): boolean {
    if (match === '*') return true;
    if (match === event.eventType) return true;
    if (match.includes(':')) {
      const [mod, level] = match.split(':');
      return mod === event.module && (level === '*' || level === event.level);
    }
    return false;
  }

  /** 目标去重标识 */
  private targetLabel(t: RouteTarget): string {
    if (t.channel === 'telegram') return `${t.chatId}${t.threadId ? ':' + t.threadId : ''}`;
    return t.webhookKey ?? '';
  }
}

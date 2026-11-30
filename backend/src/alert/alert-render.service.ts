import { Injectable } from '@nestjs/common';
import { AdminAlertEvent, AlertLevel } from './alert.types';
import { AlertConfigService } from './alert-config.service';

/** 级别 → 图标/颜色 */
const LEVEL_STYLE: Record<AlertLevel, { icon: string; color: string; sla: string }> = {
  P0: { icon: '🔴', color: 'red', sla: '立即处理' },
  P1: { icon: '🟠', color: 'orange', sla: '5分钟内' },
  P2: { icon: '🔵', color: 'blue', sla: '可聚合' },
};

/**
 * 消息渲染服务：
 * - renderTelegram：HTML 文本（parse_mode=HTML）
 * - renderFeishuCard：飞书 interactive 卡片（header 颜色按级别，恢复通知绿色）
 * - maskSensitive：对渲染后的文本统一脱敏（手机号/银行卡等长数字/邮箱）
 */
@Injectable()
export class AlertRenderService {
  constructor(private readonly config: AlertConfigService) {}

  /** Telegram HTML 正文（🔴P0/🟠P1/🔵P2 前缀，含状态/需操作人/SLA/payload 逐行） */
  async renderTelegram(event: AdminAlertEvent): Promise<string> {
    const style = LEVEL_STYLE[event.level];
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const operator = await this.operatorNames(event.mentionRoles);
    const lines = [
      `${style.icon} 【${esc(event.level)}】${esc(event.title)}`,
      ``,
      `事件ID: <code>${esc(event.eventId)}</code>`,
      `模块: ${esc(event.module)}`,
      `事件类型: ${esc(event.eventType)}`,
      `级别: ${esc(event.level)}`,
      `摘要: ${esc(event.summary)}`,
      `发生时间: ${this.formatHCM(event.occurredAt)}（胡志明时间）`,
      `当前状态: ${esc(this.statusText(event))}`,
      `需操作人: ${esc(operator)}`,
      `SLA: ${style.sla}`,
      `恢复通知: ${event.recoverOf ? '是' : '否'}`,
    ];
    const payloadLines = Object.entries(event.payload ?? {});
    if (payloadLines.length > 0) {
      lines.push(``, `―― payload ――`);
      for (const [k, v] of payloadLines) {
        lines.push(`${esc(k)}: ${esc(this.valueToString(v))}`);
      }
    }
    return lines.join('\n');
  }

  /** 飞书 interactive 卡片（P0→red P1→orange P2→blue，恢复通知 header 绿色，附管理端深链按钮） */
  async renderFeishuCard(event: AdminAlertEvent): Promise<Record<string, unknown>> {
    const style = LEVEL_STYLE[event.level];
    const recovered = !!event.recoverOf;
    const operator = await this.operatorNames(event.mentionRoles);
    const fields: Array<Record<string, unknown>> = [
      this.field('事件ID', event.eventId),
      this.field('模块', event.module),
      this.field('事件类型', event.eventType),
      this.field('级别', event.level),
      this.field('当前状态', this.statusText(event)),
      this.field('SLA', style.sla),
      this.field('发生时间', `${this.formatHCM(event.occurredAt)}（胡志明时间）`),
      this.field('需操作人', operator),
      this.field('恢复通知', recovered ? '是' : '否'),
    ];
    const elements: Array<Record<string, unknown>> = [
      { tag: 'div', fields },
      { tag: 'div', text: { tag: 'lark_md', content: `**摘要**：${event.summary}` } },
    ];
    const payloadLines = Object.entries(event.payload ?? {});
    if (payloadLines.length > 0) {
      elements.push({
        tag: 'div',
        text: { tag: 'lark_md', content: `**payload**\n${payloadLines.map(([k, v]) => `${k}: ${this.valueToString(v)}`).join('\n')}` },
      });
    }
    // 深链按钮（管理端地址 + 模块默认深链/事件自带深链）
    const baseUrl = process.env.ADMIN_BASE_URL || 'http://localhost:5176';
    if (event.deepLink) {
      elements.push({
        tag: 'action',
        actions: [{
          tag: 'button',
          text: { tag: 'plain_text', content: event.needApproval ? '▶ 前往审批' : '▶ 前往处理' },
          type: 'primary',
          url: `${baseUrl}${event.deepLink}`,
        }],
      });
    }
    elements.push({
      tag: 'note',
      elements: [{ tag: 'plain_text', content: `恢复通知：${recovered ? '是' : '否'} · SLA ${style.sla}` }],
    });

    return {
      config: { wide_screen_mode: true },
      header: {
        template: recovered ? 'green' : style.color,
        title: { tag: 'plain_text', content: `${style.icon} 【${event.level}】${event.title}${recovered ? '（已恢复）' : ''}` },
      },
      elements,
    };
  }

  /**
   * 统一脱敏（对渲染后的 text 执行）：
   * - 手机号 1[3-9]\d{9}：保留前 3 后 4 → 138****5678
   * - 银行卡/长数字（≥12 位）：保留前 6 后 4
   * - 邮箱：保留前 2 位 + ***@域名
   */
  maskSensitive(text: string): string {
    return text
      // 邮箱
      .replace(/([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, (_m, user: string, domain: string) =>
        `${user.slice(0, 2)}***@${domain}`)
      // 手机号（前后不能紧邻数字，避免误伤长数字串）
      .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, (m) => `${m.slice(0, 3)}****${m.slice(7)}`)
      // 银行卡/长数字
      .replace(/(?<!\d)\d{12,}(?!\d)/g, (m) => `${m.slice(0, 6)}****${m.slice(-4)}`);
  }

  /** 飞书卡片脱敏：仅处理文本字段（header 标题/fields/正文/note），按钮 URL 不动 */
  maskFeishuCard(card: Record<string, unknown>): Record<string, unknown> {
    const header = card['header'] as Record<string, unknown> | undefined;
    const title = header?.['title'] as Record<string, unknown> | undefined;
    if (typeof title?.['content'] === 'string') {
      title['content'] = this.maskSensitive(title['content']);
    }
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (node && typeof node === 'object') {
        const obj = node as Record<string, unknown>;
        for (const [k, v] of Object.entries(obj)) {
          if ((k === 'content' || k === 'text') && typeof v === 'string') {
            obj[k] = this.maskSensitive(v);
          } else if (k !== 'url') {
            walk(v);
          }
        }
      }
    };
    walk(card['elements']);
    return card;
  }

  /** 需操作人展示名：角色键经 templates.roleNames 翻译成中文名（缺省回退角色键），无角色时为值班同学 */
  private async operatorNames(mentionRoles?: string[]): Promise<string> {
    if (!mentionRoles?.length) return '值班同学';
    const templates = await this.config.getTemplates();
    const roleNames = templates?.['roleNames'] ?? {};
    return mentionRoles.map((key) => roleNames[key] ?? key).join('、');
  }

  /** 状态文案：open → 待处理；恢复 → 已恢复，历时 X */
  private statusText(event: AdminAlertEvent): string {
    if (!event.recoverOf) return '待处理';
    const from = event.occurredAt instanceof Date ? event.occurredAt.getTime() : new Date(event.occurredAt).getTime();
    const durationSec = Math.max(0, Math.floor((Date.now() - from) / 1000));
    return `已恢复，历时 ${this.formatDuration(durationSec)}`;
  }

  /** 历时时长格式化 */
  private formatDuration(sec: number): string {
    if (sec < 60) return `${sec}秒`;
    if (sec < 3600) return `${Math.floor(sec / 60)}分${sec % 60}秒`;
    return `${Math.floor(sec / 3600)}小时${Math.floor((sec % 3600) / 60)}分`;
  }

  /** Asia/Ho_Chi_Minh 时区格式化（yyyy-MM-dd HH:mm:ss） */
  formatHCM(date: Date): string {
    const text = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    }).format(date);
    return text.replace(/\//g, '-');
  }

  /** Asia/Ho_Chi_Minh 时区 yyyymmdd（死信自举去重键用） */
  formatHCMDateId(date: Date): string {
    return this.formatHCM(date).slice(0, 10).replace(/-/g, '');
  }

  /** 字段节点（飞书 div.fields） */
  private field(label: string, value: string): Record<string, unknown> {
    return {
      is_short: true,
      text: { tag: 'lark_md', content: `**${label}**\n${value}` },
    };
  }

  /** payload 值转展示字符串 */
  private valueToString(v: unknown): string {
    if (v === null || v === undefined) return '';
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  }
}

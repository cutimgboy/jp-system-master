import { Injectable, Logger } from '@nestjs/common';
import { ChannelAdapter, ChannelTarget, OutgoingMessage, SendResult } from './channel-adapter';

interface TelegramApiResponse {
  ok?: boolean;
  error_code?: number;
  description?: string;
}

/**
 * Telegram 渠道适配器：
 * - POST https://api.telegram.org/bot{token}/sendMessage，parse_mode=HTML，附深链 inline keyboard 按钮
 * - 成功判定 res.data.ok === true
 * - TELEGRAM_BOT_TOKEN 未配置 → send 抛错（Worker 按退避重试，耗尽进死信）
 */
@Injectable()
export class TelegramChannel implements ChannelAdapter {
  readonly channel = 'telegram' as const;
  private readonly logger = new Logger(TelegramChannel.name);

  async send(target: ChannelTarget, msg: OutgoingMessage): Promise<SendResult> {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) {
      throw new Error('TELEGRAM_BOT_TOKEN 未配置');
    }
    if (!target.chatId) {
      throw new Error('telegram 目标缺少 chatId');
    }

    // 深链按钮：需审批事件文案区分
    const baseUrl = process.env.ADMIN_BASE_URL || 'http://localhost:5176';
    const body: Record<string, unknown> = {
      chat_id: target.chatId,
      text: msg.text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    };
    if (target.threadId) {
      body.message_thread_id = target.threadId;
    }
    if (msg.deepLink) {
      body.reply_markup = {
        inline_keyboard: [[
          {
            text: msg.needApproval ? '▶ 前往审批' : '▶ 前往处理',
            url: `${baseUrl}${msg.deepLink}`,
          },
        ]],
      };
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => ({}))) as TelegramApiResponse;
    const ok = data.ok === true;
    if (!ok) {
      this.logger.warn(`telegram 发送失败: chat=${target.chatId} http=${res.status} ${data.description ?? ''}`);
    }
    return {
      ok,
      httpStatus: res.status,
      respSummary: (data.description ?? (ok ? 'OK' : 'unknown error')).slice(0, 280),
    };
  }
}

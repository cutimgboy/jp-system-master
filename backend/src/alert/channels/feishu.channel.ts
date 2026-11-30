import { Injectable, Logger } from '@nestjs/common';
import { createHmac } from 'crypto';
import { ChannelAdapter, ChannelTarget, OutgoingMessage, SendResult } from './channel-adapter';

interface FeishuApiResponse {
  code?: number;
  msg?: string;
}

/**
 * 飞书群机器人渠道适配器（自定义机器人 webhook + 加签）：
 * - URL 从环境变量 FEISHU_WEBHOOK_URL_{webhookKey} 读取，密钥从 FEISHU_SECRET_{webhookKey} 读取
 * - 签名：HmacSHA256(key = "{timestamp}\n{secret}") 对空串签名，base64
 * - 成功判定 res.data.code === 0
 * - URL 未配置（env 缺失）→ 抛错（Worker 按退避重试，耗尽进死信）
 */
@Injectable()
export class FeishuChannel implements ChannelAdapter {
  readonly channel = 'feishu' as const;
  private readonly logger = new Logger(FeishuChannel.name);

  async send(target: ChannelTarget, msg: OutgoingMessage): Promise<SendResult> {
    const key = target.webhookKey ?? '';
    const url = process.env[`FEISHU_WEBHOOK_URL_${key}`];
    if (!url) {
      throw new Error(`FEISHU_WEBHOOK_URL_${key} 未配置`);
    }
    if (!msg.card) {
      throw new Error('飞书渠道缺少 interactive 卡片');
    }

    // 加签（机器人开启签名校验时必需）
    const secret = process.env[`FEISHU_SECRET_${key}`] ?? '';
    const timestamp = Math.floor(Date.now() / 1000);
    const sign = createHmac('sha256', `${timestamp}\n${secret}`).update('').digest('base64');

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        timestamp,
        sign,
        msg_type: 'interactive',
        card: msg.card,
      }),
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => ({}))) as FeishuApiResponse;
    const ok = data.code === 0;
    if (!ok) {
      this.logger.warn(`飞书发送失败: key=${key} http=${res.status} code=${data.code} ${data.msg ?? ''}`);
    }
    return {
      ok,
      httpStatus: res.status,
      respSummary: (data.msg ?? (ok ? 'success' : 'unknown error')).slice(0, 280),
    };
  }
}

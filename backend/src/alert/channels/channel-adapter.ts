import { AlertChannel, AlertLevel } from '../alert.types';

/** 单次发送结果（send 内部不抛异常时返回；失败也可通过抛异常表达，由 Worker 统一捕获） */
export interface SendResult {
  /** 渠道业务层是否成功（telegram: data.ok===true；feishu: data.code===0） */
  ok: boolean;
  /** 渠道 HTTP 响应码（网络异常未到达时为 undefined） */
  httpStatus?: number;
  /** 响应摘要（写入 notify_send_logs.resp_summary） */
  respSummary: string;
}

/** 发送目标：telegram 用 {chatId, threadId?}；feishu 用 {webhookKey}（对应 FEISHU_WEBHOOK_URL_{key} 环境变量） */
export interface ChannelTarget {
  chatId?: string;
  threadId?: string;
  webhookKey?: string;
}

/** 渲染完成待发送的消息 */
export interface OutgoingMessage {
  title: string;
  /** 渲染并脱敏后的正文文本（telegram HTML） */
  text: string;
  /** 飞书 interactive 卡片（telegram 不传） */
  card?: Record<string, unknown>;
  eventId: string;
  deepLink?: string;
  needApproval?: boolean;
  level: AlertLevel;
}

/** 渠道适配器接口：新增渠道（如钉钉/Slack）实现本接口并在 AlertModule 注册即可 */
export interface ChannelAdapter {
  readonly channel: AlertChannel;
  send(target: ChannelTarget, msg: OutgoingMessage): Promise<SendResult>;
}

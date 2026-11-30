import apiClient, { extractData, isSuccessResponse } from '../utils/api';
import { tx, getCurrentLanguage } from '../i18n/text';

// 专属客服聊天：后端 customer-service 模块（api/service/chat/*）。
// 客服名称/头像/招呼语/问题引导按用户开户国家配置（后台-前端数据配置-开户国家配置）下发。

/** 默认招呼语（与后端 FALLBACK_AGENT_INFO.greeting 一致，作为 i18n key 翻译） */
export const DEFAULT_SERVICE_GREETING = '您好，我是您的专属客服，有任何问题都可以随时联系我。';

export interface ServiceChatInfo {
  agentName: string;
  agentAvatar: string | null;
  greeting: string;
  guideQuestions: string[];
}

export interface ServiceChatMessage {
  id: number;
  userId: number;
  sender: 'user' | 'agent';
  msgType: 'text' | 'image';
  content: string;
  imageUrl: string | null;
  agentName: string | null;
  createTime: string;
}

/** 获取客服信息（国家维度配置 + 按当前语言选取招呼语），失败时返回兜底值保证页面可用 */
export async function fetchServiceInfo(): Promise<ServiceChatInfo> {
  const fallback: ServiceChatInfo = {
    agentName: 'VIP专属客服',
    agentAvatar: null,
    greeting: tx(DEFAULT_SERVICE_GREETING),
    guideQuestions: ['如何入金？', '如何提现？', '交易手续费是多少？'],
  };
  try {
    const language = encodeURIComponent(getCurrentLanguage());
    const response = await apiClient.get(`/api/service/chat/info?lang=${language}`);
    const data = extractData<ServiceChatInfo>(response);
    if (!data) return fallback;
    return {
      agentName: String(data.agentName || fallback.agentName),
      agentAvatar: data.agentAvatar || null,
      greeting: String(data.greeting || fallback.greeting),
      guideQuestions: Array.isArray(data.guideQuestions) && data.guideQuestions.length
        ? data.guideQuestions
        : fallback.guideQuestions,
    };
  } catch {
    return fallback;
  }
}

/** 拉取聊天记录（afterId 增量） */
export async function fetchServiceMessages(afterId = 0): Promise<ServiceChatMessage[]> {
  const response = await apiClient.get(`/api/service/chat/messages${afterId > 0 ? `?afterId=${afterId}` : ''}`);
  const data = extractData<ServiceChatMessage[]>(response);
  return Array.isArray(data) ? data : [];
}

/** 用户未读客服消息数（入口红点），未登录/异常返回 0 */
export async function fetchServiceUnread(): Promise<number> {
  try {
    const response = await apiClient.get('/api/service/chat/unread');
    const data = extractData<{ unread?: number }>(response);
    return data?.unread ?? 0;
  } catch {
    return 0;
  }
}

/** 发送消息（text/image） */
export async function sendServiceMessage(params: { msgType: 'text' | 'image'; content?: string; imageUrl?: string }): Promise<ServiceChatMessage | null> {
  const response = await apiClient.post('/api/service/chat/send', params);
  return isSuccessResponse(response) ? extractData<ServiceChatMessage>(response) : null;
}

/** 上传聊天图片，返回可保存的相对 URL（/uploads/...） */
export async function uploadServiceImage(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const response = await apiClient.post('/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  const payload = isSuccessResponse(response) ? extractData<{ url: string }>(response) : null;
  if (!payload?.url) throw new Error('upload failed');
  return payload.url;
}

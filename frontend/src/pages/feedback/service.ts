import { apiClient, extractData, isSuccessResponse } from '../../utils/api';

/** 反馈处理状态：pending-待处理，processing-处理中，replied-已回复，closed-已关闭 */
export type FeedbackStatus = 'pending' | 'processing' | 'replied' | 'closed';

export interface FeedbackReply {
  id: number;
  content: string;
  isOfficial: boolean;
  author: string | null;
  createTime: string;
}

export interface FeedbackItem {
  id: number;
  content: string;
  images: string[] | null;
  status: FeedbackStatus;
  createTime: string;
  updateTime: string;
  replies: FeedbackReply[];
}

/** 提交意见反馈（内容 + 最多4张截图 URL） */
export async function submitFeedback(content: string, images: string[]): Promise<boolean> {
  const response = await apiClient.post('/user/feedback', { content, images });
  return isSuccessResponse(response);
}

/** 我的反馈列表（含官方回复） */
export async function fetchMyFeedback(): Promise<FeedbackItem[]> {
  const response = await apiClient.get('/user/feedback/list');
  return extractData<FeedbackItem[]>(response) || [];
}

/** 上传反馈截图，返回可保存的相对 URL（/uploads/...） */
export async function uploadFeedbackImage(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const response = await apiClient.post('/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  const payload = isSuccessResponse(response) ? extractData<{ url: string }>(response) : null;
  if (!payload?.url) {
    throw new Error('upload failed');
  }
  return payload.url;
}

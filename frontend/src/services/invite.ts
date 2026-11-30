import { apiClient, extractData, isSuccessResponse } from '../utils/api';
import type { InviteRuntime } from '../mock/inviteData';
import { devWarnOnce } from '../utils/devLog';

/** 我的邀请信息（后端 GET /user/invite/info） */
export interface InviteInfo {
  inviteCode: string;
  inviteLink: string;
  inviteeCount: number;
}

/** 邀请码校验结果（后端 GET /user/invite/check） */
export interface InviteCheckResult {
  valid: boolean;
  message: string;
  /** 有效时返回邀请人昵称，用于绿色提示展示 */
  inviterNickname?: string | null;
}

// 用户级本地缓存：key 绑定当前登录用户 id（JWT sub），只缓存该用户自己的邀请信息，
// 切换账号互不串数据；后台未返回邀请码时绝不回退演示码，仅允许用本人缓存兜底
const INVITE_CACHE_PREFIX = 'inviteInfoCache:';

const currentUserId = (): string | null => {
  const token = localStorage.getItem('token');
  if (!token) return null;
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.sub != null ? String(payload.sub) : null;
  } catch {
    return null;
  }
};

const readInviteCache = (userId: string): InviteInfo | null => {
  try {
    const raw = localStorage.getItem(`${INVITE_CACHE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as InviteInfo;
    return parsed?.inviteCode ? parsed : null;
  } catch {
    return null;
  }
};

const writeInviteCache = (userId: string, info: InviteInfo): void => {
  try {
    localStorage.setItem(`${INVITE_CACHE_PREFIX}${userId}`, JSON.stringify(info));
  } catch {
    /* 缓存写入失败不影响主流程 */
  }
};

const buildInviteLink = (code: string) => {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/r/${code}`;
  }
  return `https://www.jpmtrading.com/r/${code}`;
};

/**
 * 获取我的专属邀请码与邀请链接（后台管理系统-用户管理的邀请码数据）。
 * - 获取成功：返回真实数据并写入该用户的本地缓存；
 * - 未登录 / 接口异常 / 后台未配置邀请码：绝不回退演示邀请码，仅返回该用户自己的缓存（可为 null）。
 */
export async function fetchInviteInfo(): Promise<InviteInfo | null> {
  const userId = currentUserId();
  if (!userId) return null;
  try {
    const response = await apiClient.get('/user/invite/info');
    if (isSuccessResponse(response)) {
      const data = extractData<InviteInfo>(response);
      if (data?.inviteCode) {
        const info: InviteInfo = {
          inviteCode: data.inviteCode,
          // 链接统一用当前环境 origin 构建（后端返回的固定域名链接仅作兜底），保证二维码在任意环境可扫码直达落地页
          inviteLink: buildInviteLink(data.inviteCode) || data.inviteLink,
          inviteeCount: data.inviteeCount ?? 0,
        };
        writeInviteCache(userId, info);
        return info;
      }
    }
  } catch (error) {
    devWarnOnce('[invite] 邀请信息接口不可用，尝试该用户本地缓存:', error);
  }
  return readInviteCache(userId);
}

/**
 * 实时校验邀请码（开户页失焦时调用，不落库）。
 * 未登录或接口异常返回 null → 前端不提示，绑定结果由后端保存草稿时兜底。
 */
export async function checkInviteCode(code: string): Promise<InviteCheckResult | null> {
  if (!localStorage.getItem('token')) return null;
  try {
    const response = await apiClient.get(`/user/invite/check?code=${encodeURIComponent(code)}`);
    if (!isSuccessResponse(response)) return null;
    return extractData<InviteCheckResult>(response) ?? null;
  } catch {
    return null;
  }
}

/**
 * 邀请奖励运行时（后端 GET /user/invite/rewards）。
 * 未登录或接口异常时返回 null（页面显示空态），绝不回退本地演示数据。
 */
export async function fetchInviteRewards(): Promise<InviteRuntime | null> {
  if (!localStorage.getItem('token')) return null;
  try {
    const response = await apiClient.get('/user/invite/rewards');
    if (!isSuccessResponse(response)) return null;
    const data = extractData<InviteRuntime>(response);
    if (!data?.friends) return null;
    return data;
  } catch (error) {
    devWarnOnce('[invite] 邀请奖励接口不可用，显示空态:', error);
    return null;
  }
}

/**
 * 领取邀请档位奖励（后端 POST /user/invite/claim）。
 * 成功返回领取金额；失败（未达标/已领取/接口异常）返回 null。
 */
export async function claimInviteRewardApi(friendId: string, level: number): Promise<number | null> {
  if (!localStorage.getItem('token')) return null;
  try {
    const response = await apiClient.post('/user/invite/claim', { friendId: Number(friendId), level });
    if (!isSuccessResponse(response)) return null;
    const data = extractData<{ amount?: number }>(response);
    return typeof data?.amount === 'number' ? data.amount : null;
  } catch (error) {
    devWarnOnce('[invite] 领取邀请奖励失败:', error);
    return null;
  }
}

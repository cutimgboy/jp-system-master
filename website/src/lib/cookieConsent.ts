'use client';

/**
 * Cookie 同意状态：存储于 localStorage，供当前及未来的统计/营销脚本
 * 在执行前读取（如 analytics 脚本仅在 consent.analytics 为 true 时加载）。
 */

export const COOKIE_CONSENT_KEY = 'jpm.cookie-consent.v1';

/** 打开 Cookie 设置弹窗的全局事件名（页脚"Cookie 设置"按钮触发） */
export const COOKIE_CONSENT_OPEN_EVENT = 'cookie-consent:open';

export interface CookieConsent {
  necessary: true;
  analytics: boolean;
  marketing: boolean;
  updatedAt: string;
}

export function readCookieConsent(): CookieConsent | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CookieConsent;
    if (typeof parsed.analytics !== 'boolean' || typeof parsed.marketing !== 'boolean') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCookieConsent(prefs: { analytics: boolean; marketing: boolean }): CookieConsent {
  const consent: CookieConsent = {
    necessary: true,
    analytics: prefs.analytics,
    marketing: prefs.marketing,
    updatedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(consent));
  } catch {
    // localStorage 不可用时静默忽略（隐私模式等场景）
  }
  // 通知同页监听者（如埋点模块）同意状态已更新
  window.dispatchEvent(new CustomEvent('cookie-consent:change', { detail: consent }));
  return consent;
}

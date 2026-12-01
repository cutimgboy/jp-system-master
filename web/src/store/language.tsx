import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiClient, USER_KEY } from '../lib/api';
import { findLanguage, toApiLanguage } from '../lib/languages';
import { hasLanguageTable, isRtlLang, loadLanguageTable, normalizeLanguage, setCurrentLanguage, translate } from '../i18n';
import { useAuth } from './auth';

const LANGUAGE_KEY = 'jpm_web_language';

interface LanguageContextValue {
  language: string;
  setLanguage: (code: string) => void;
  /** 翻译中文原文；未提供对应语言文案时回退中文 */
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

/** 初始化语言：本地手动选择 > 用户设置 > 浏览器语言 > 中文 */
function initialLanguage(storedUserLanguage?: string | null): string {
  const saved = localStorage.getItem(LANGUAGE_KEY);
  if (saved) return normalizeLanguage(saved);
  if (storedUserLanguage) return normalizeLanguage(storedUserLanguage);
  const browser = typeof navigator !== 'undefined' ? navigator.language : '';
  if (browser) {
    const normalized = normalizeLanguage(browser);
    const matched = findLanguage(normalized);
    if (matched.code === normalized) return normalized;
  }
  return 'zh-Hans';
}

/** 首屏启动（Provider 尚未挂载）时使用：从本地缓存读取用户设置的语言 */
export function detectBootstrapLanguage(): string {
  let storedUserLanguage: string | null = null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (raw) storedUserLanguage = (JSON.parse(raw) as { language?: string } | null)?.language ?? null;
  } catch {
    storedUserLanguage = null;
  }
  return initialLanguage(storedUserLanguage);
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { user, updateUser } = useAuth();
  const [language, setLanguageState] = useState(() => initialLanguage(user?.language));
  // 词典异步加载完成后自增，触发整棵子树重渲染
  const [tableVersion, setTableVersion] = useState(0);

  // 模块级同步，供非组件工具函数（如相对时间格式化）读取
  setCurrentLanguage(language);

  useEffect(() => {
    setCurrentLanguage(language);
    document.documentElement.lang = language;
    document.documentElement.dir = isRtlLang(language) ? 'rtl' : 'ltr';
    if (hasLanguageTable(language)) return;
    let cancelled = false;
    void loadLanguageTable(language).then(() => {
      if (!cancelled) setTableVersion((version) => version + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  // 登录用户的后台语言设置变化时同步到本地（本地手动选择优先，仅在未本地保存时跟随）
  useEffect(() => {
    if (!user?.language) return;
    if (localStorage.getItem(LANGUAGE_KEY)) return;
    setLanguageState(normalizeLanguage(user.language));
  }, [user?.language]);

  // 页面标题跟随语言：词典未就绪时先显示中文，加载完成后更新（含首屏与切换语言）
  useEffect(() => {
    document.title = `JPM Trading · ${translate(language, 'Web 交易终端')}`;
  }, [language, tableVersion]);

  const setLanguage = useCallback(
    (code: string) => {
      const next = normalizeLanguage(code);
      localStorage.setItem(LANGUAGE_KEY, next);
      setCurrentLanguage(next);
      // 词典未就绪时先加载再切换，避免界面短暂回退成中文原文
      void loadLanguageTable(next).then(() => setLanguageState(next));
      apiClient
        .patch('/user/language', { language: toApiLanguage(next) })
        .then(() => updateUser({ language: next }))
        .catch(() => {
          // 静默失败，保留本地选择
        });
    },
    [updateUser],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      t: (key, vars) => translate(language, key, vars),
    }),
    [language, setLanguage, tableVersion],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useI18n(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useI18n must be used within LanguageProvider');
  return context;
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  ChevronDown,
  Download,
  Globe,
  Headphones,
  LogOut,
  Moon,
  MonitorDown,
  Search,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import { apiClient, extractData, resolveAvatarUrl } from '../../lib/api';
import { fetchCached, queryKeys } from '../../lib/query';
import { formatSigned, maskPhone, startOfLocalDay } from '../../lib/format';
import { LANGUAGES, findLanguage } from '../../lib/languages';
import { currencyDisplayName } from '../../lib/currency-name';
import { applyTheme, getTheme, type ThemeMode } from '../../lib/theme';
import { usePwaInstall } from '../../lib/pwa';
import type { AssetDetail, AccountType, ClosedOrder, OpenOrder, TradeStats } from '../../lib/types';
import { useAuth } from '../../store/auth';
import { useAccount } from '../../store/account';
import { useCurrency } from '../../store/currency';
import { useI18n } from '../../store/language';
import { MessagesDrawer } from './MessagesDrawer';
import { SearchModal } from './SearchModal';

type PopoverKey = 'asset' | 'download' | 'language' | 'avatar' | null;

export function Topbar() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { accountType, setAccountType } = useAccount();
  const { format, currencyCode, setCurrencyCode, options } = useCurrency();
  const { language, setLanguage, t } = useI18n();

  const [popover, setPopover] = useState<PopoverKey>(null);
  const { installed: pwaInstalled, install: installPwa } = usePwaInstall();
  const [installHint, setInstallHint] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [theme, setTheme] = useState<ThemeMode>(() => getTheme());
  const [assetDetail, setAssetDetail] = useState<AssetDetail | null>(null);
  const [stats, setStats] = useState<TradeStats | null>(null);
  const [todayOpenCount, setTodayOpenCount] = useState(0);
  const [todayClosedCount, setTodayClosedCount] = useState(0);
  const [todayWins, setTodayWins] = useState(0);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const popoverRef = useRef<HTMLDivElement>(null);

  const fetchSummary = useCallback(async () => {
    // 与首页共用缓存：同一账号同一时间只发一份请求
    const load = <T,>(key: string, url: string, params: Record<string, unknown>) =>
      fetchCached<T | null>(key, async () => extractData<T>(await apiClient.get(url, { params })), 15000);
    const [detailRes, statsRes, openRes, pageRes] = await Promise.allSettled([
      load<AssetDetail>(queryKeys.assetDetail(accountType), '/account/asset-detail', { accountType }),
      load<TradeStats>(queryKeys.tradeStats(accountType), '/trade/stats', { accountType }),
      load<OpenOrder[]>(queryKeys.openOrders(accountType), '/trade/orders/open', { accountType }),
      load<{ items?: ClosedOrder[]; list?: ClosedOrder[] }>(queryKeys.closedOrders(accountType), '/trade/orders/page', {
        accountType,
        page: 1,
        limit: 50,
      }),
    ]);
    if (detailRes.status === 'fulfilled' && detailRes.value) {
      setAssetDetail(detailRes.value);
    }
    if (statsRes.status === 'fulfilled' && statsRes.value) {
      setStats(statsRes.value);
    }
    // 今日开仓笔数：用于与 APP 持仓页「今日交易笔数」口径一致
    if (openRes.status === 'fulfilled' && Array.isArray(openRes.value)) {
      const start = startOfLocalDay();
      setTodayOpenCount(
        openRes.value.filter((order) => {
          const openedAt = new Date(order.openTime).getTime();
          return Number.isFinite(openedAt) && openedAt >= start;
        }).length,
      );
    }
    // 今日平仓笔数与盈利笔数：用于「今日交易胜率 / 笔数」
    if (pageRes.status === 'fulfilled' && pageRes.value) {
      const page = pageRes.value;
      const items = page.items ?? page.list ?? [];
      const start = startOfLocalDay();
      const today = items.filter((order) => {
        const closedAt = new Date(order.closeTime).getTime();
        return Number.isFinite(closedAt) && closedAt >= start;
      });
      setTodayClosedCount(today.length);
      setTodayWins(today.filter((order) => order.result === 'win').length);
    }
  }, [accountType]);

  useEffect(() => {
    void fetchSummary();
    // 页面隐藏时暂停轮询，切回前台立即补一次，避免后台标签页持续请求
    const timer = window.setInterval(() => {
      if (!document.hidden) void fetchSummary();
    }, 30000);
    const onVisibilityChange = () => {
      if (!document.hidden) void fetchSummary();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [fetchSummary]);

  const fetchUnread = useCallback(async () => {
    try {
      const response = await apiClient.get('/api/user/messages', { params: { limit: 1 } });
      const data = extractData<{ unreadCount: number }>(response);
      setUnread(Number(data?.unreadCount) || 0);
    } catch {
      setUnread(0);
    }
  }, []);

  useEffect(() => {
    void fetchUnread();
    // 未读消息同样在页面隐藏时暂停轮询
    const timer = window.setInterval(() => {
      if (!document.hidden) void fetchUnread();
    }, 60000);
    const onVisibilityChange = () => {
      if (!document.hidden) void fetchUnread();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [fetchUnread]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    if (popover !== 'download' || qrDataUrl) return;
    let cancelled = false;
    // 二维码库按需加载：只有打开「下载 App」浮层时才下载这段代码
    void (async () => {
      try {
        const { default: QRCode } = await import('qrcode');
        const dataUrl = await QRCode.toDataURL(window.location.origin, {
          width: 320,
          margin: 1,
          color: { dark: '#0b0b0f', light: '#ffffff' },
        });
        if (!cancelled) setQrDataUrl(dataUrl);
      } catch {
        if (!cancelled) setQrDataUrl('');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [popover, qrDataUrl]);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  };

  const handleLanguage = (code: string) => {
    setLanguage(code);
    setPopover(null);
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const isDemo = accountType === 'demo';
  const balance = Number(assetDetail?.balance ?? 0);
  // 已激活赠金：账户未入金时赠金不计入净值（与 APP 持仓页一致）
  const activeBonus = balance > 0 ? Number(assetDetail?.unlockedBonus ?? 0) : 0;
  // 真实账户展示净值（余额 + 已激活赠金）；模拟账户展示可用余额
  const netValue = isDemo ? balance : balance + activeBonus;
  const withdrawable = Math.max(0, balance - Math.min(Number(assetDetail?.frozenBalance ?? 0), balance));
  const todayTradeCount = todayOpenCount + todayClosedCount;
  const todayWinRate = todayClosedCount > 0 ? Math.round((todayWins / todayClosedCount) * 100) : 0;
  const todayPnl = Number(stats?.todayProfitLoss ?? 0);
  const summaryFields = isDemo
    ? [
        { label: t('今日交易胜率'), value: `${todayWinRate}%` },
        { label: t('今日交易笔数'), value: t('{n} 笔', { n: todayTradeCount }) },
      ]
    : [
        { label: t('可用余额'), value: format(assetDetail?.availableBalance ?? 0) },
        { label: t('可取余额'), value: format(withdrawable) },
        { label: t('已解锁赠金'), value: format(activeBonus) },
      ];
  const displayName = user?.nickname || maskPhone(user?.phone) || user?.email || t('交易者');
  const avatarSrc = useMemo(() => resolveAvatarUrl(user?.avatar), [user?.avatar]);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarSrc]);

  return (
    <>
      <header
        className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b px-4 backdrop-blur-xl sm:gap-3 sm:px-5"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'color-mix(in srgb, var(--bg-base) 86%, transparent)',
        }}
      >
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="flex h-9 w-full min-w-0 max-w-[380px] items-center gap-2 rounded-xl border px-3 text-start transition-colors hover:bg-[var(--bg-hover)]"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-tertiary)' }}
        >
          <Search size={15} />
          <span className="flex-1 truncate text-[12.5px]">{t('搜索交易品种代码或名称')}</span>
          <kbd
            className="hidden shrink-0 rounded border px-1.5 py-0.5 text-[10px] sm:block"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-tertiary)' }}
          >
            ⌘K
          </kbd>
        </button>

        <div className="flex-1" />

        <div className="relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setPopover((prev) => (prev === 'asset' ? null : 'asset'))}
            className="flex h-9 items-center gap-2 rounded-xl border px-3 transition-colors hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: accountType === 'real' ? 'var(--up)' : 'var(--text-tertiary)' }}
            />
            <span className="whitespace-nowrap text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              {accountType === 'real' ? t('真实') : t('模拟')}
            </span>
            <span className="tabular text-[12.5px] font-semibold">{format(netValue)}</span>
            <span className="tabular text-[11px]" style={{ color: todayPnl >= 0 ? 'var(--up)' : 'var(--down)' }}>
              {formatSigned(todayPnl) === '--' ? '' : `${todayPnl >= 0 ? '+' : ''}${format(todayPnl)}`}
            </span>
            <ChevronDown size={13} style={{ color: 'var(--text-tertiary)' }} />
          </button>

          {popover === 'asset' ? (
            <div
              className="animate-fade-in absolute right-0 top-11 w-[320px] rounded-2xl border p-4"
              style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
            >
              <div className="flex items-center justify-between">
                <span className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                  {t('账户资产')}
                </span>
                <div className="flex rounded-lg p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
                  {(['real', 'demo'] as AccountType[]).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setAccountType(type)}
                      className="rounded-md px-2 py-1 text-[11px] font-medium transition-colors"
                      style={{
                        background: accountType === type ? 'var(--bg-panel)' : 'transparent',
                        color: accountType === type ? 'var(--text-primary)' : 'var(--text-tertiary)',
                      }}
                    >
                      {type === 'real' ? t('真实') : t('模拟')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3">
                <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  {isDemo ? t('可用余额') : t('净值（含赠金）')}
                </p>
                <p className="tabular mt-1 text-[24px] font-semibold leading-8">{format(netValue)}</p>
                <p className="tabular mt-0.5 text-[12px]" style={{ color: todayPnl >= 0 ? 'var(--up)' : 'var(--down)' }}>
                  {t('今日盈亏')} {todayPnl >= 0 ? '+' : ''}
                  {format(todayPnl)}
                </p>
              </div>

              <div className={`mt-3 grid gap-2 ${isDemo ? 'grid-cols-2' : 'grid-cols-3'}`}>
                {summaryFields.map((item) => (
                  <div key={item.label} className="panel-2 px-3 py-2">
                    <p className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                      {item.label}
                    </p>
                    <p className="tabular mt-0.5 whitespace-nowrap text-[13px] font-medium">{item.value}</p>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex items-center justify-between rounded-xl px-1 py-1">
                <span className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  <Globe size={12} /> {t('展示币种')}
                </span>
                <select
                  value={currencyCode}
                  onChange={(event) => setCurrencyCode(event.target.value)}
                  className="rounded-lg border bg-transparent px-2 py-1 text-[11px] outline-none"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                >
                  {options.map((option) => (
                    <option key={option.code} value={option.code} style={{ background: 'var(--bg-panel)' }}>
                      {option.code} · {currencyDisplayName(option.code, option.name)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <button type="button" className="btn-primary h-8 text-[12px]" onClick={() => { setPopover(null); navigate('/funds?action=deposit'); }}>
                  {t('入金')}
                </button>
                <button type="button" className="btn-ghost h-8 text-[12px]" onClick={() => { setPopover(null); navigate('/funds?action=withdraw'); }}>
                  {t('出金')}
                </button>
                <button type="button" className="btn-ghost h-8 text-[12px]" onClick={() => { setPopover(null); navigate('/funds/ledger'); }}>
                  {t('明细')}
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <button
          type="button"
          className="icon-btn relative"
          title={t('消息中心')}
          onClick={() => setMessagesOpen(true)}
        >
          <Bell size={18} />
          {unread > 0 ? (
            <span
              className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-semibold text-white"
              style={{ background: 'var(--down)' }}
            >
              {unread > 99 ? '99+' : unread}
            </span>
          ) : null}
        </button>

        <button type="button" className="icon-btn" title={t('在线客服')} onClick={() => navigate('/support')}>
          <Headphones size={18} />
        </button>

        <div className="relative">
          <button
            type="button"
            className="icon-btn"
            title={t('下载 APP')}
            onClick={() => {
              setInstallHint('');
              setPopover((prev) => (prev === 'download' ? null : 'download'));
            }}
          >
            <Download size={18} />
          </button>
          {popover === 'download' ? (
            <div
              className="animate-fade-in absolute right-0 top-11 w-[230px] rounded-2xl border p-4 text-center"
              style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
            >
              <div className="mx-auto flex h-[150px] w-[150px] items-center justify-center overflow-hidden rounded-xl bg-white p-2">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={t('下载 APP 二维码')} className="h-full w-full" />
                ) : (
                  <div className="skeleton h-full w-full" />
                )}
              </div>
              <p className="mt-3 text-[12px] font-medium">{t('扫码下载 APP')}</p>
              <p className="mt-1 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                {t('随时随地查看行情与持仓')}
              </p>
              {pwaInstalled ? (
                <p className="mt-3 border-t pt-3 text-[10.5px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-tertiary)' }}>
                  {t('已安装到电脑')}
                </p>
              ) : (
                <div className="mt-3 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
                  <button
                    type="button"
                    className="btn-ghost flex h-8 w-full items-center justify-center gap-1.5 text-[11.5px]"
                    onClick={() => {
                      void installPwa().then((result) => {
                        setInstallHint(result === 'unavailable' ? t('请在 Chrome / Edge 等浏览器中打开以安装') : '');
                      });
                    }}
                  >
                    <MonitorDown size={13} />
                    {t('安装到电脑')}
                  </button>
                  {installHint ? (
                    <p className="mt-1.5 text-[10.5px] leading-4" style={{ color: 'var(--text-tertiary)' }}>
                      {installHint}
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}
        </div>

        <div className="relative">
          <button
            type="button"
            className="icon-btn"
            title={t('切换语言')}
            onClick={() => setPopover((prev) => (prev === 'language' ? null : 'language'))}
          >
            <Globe size={18} />
          </button>
          {popover === 'language' ? (
            <div
              className="animate-fade-in absolute right-0 top-11 max-h-[360px] w-[220px] overflow-y-auto rounded-2xl border p-1.5"
              style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
            >
              <p className="px-2 py-1.5 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                 {t('当前：{name}', { name: findLanguage(language).nativeLabel })}
              </p>
              {LANGUAGES.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => void handleLanguage(item.code)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-start text-[12px] transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <span style={{ color: language === item.code ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                    {item.nativeLabel}
                  </span>
                  {language === item.code ? <Check size={13} style={{ color: 'var(--brand-to)' }} /> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <button type="button" className="icon-btn" title={theme === 'dark' ? t('切换浅色') : t('切换深色')} onClick={toggleTheme}>
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setPopover((prev) => (prev === 'avatar' ? null : 'avatar'))}
            className="flex h-9 items-center gap-2 rounded-xl px-1.5 transition-colors hover:bg-[var(--bg-hover)]"
          >
            {avatarSrc && !avatarFailed ? (
              <img
                src={avatarSrc}
                alt={displayName}
                className="h-7 w-7 shrink-0 rounded-full object-cover"
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <span
                className="flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                style={{ backgroundImage: 'linear-gradient(135deg, var(--brand-from), var(--brand-to))' }}
              >
                {displayName.slice(0, 1).toUpperCase()}
              </span>
            )}
          </button>
          {popover === 'avatar' ? (
            <div
              className="animate-fade-in absolute right-0 top-11 w-[210px] rounded-2xl border p-1.5"
              style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
            >
              <div className="px-2.5 py-2">
                <p className="truncate text-[12.5px] font-medium">{displayName}</p>
                <p className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  ID {user?.id ?? '--'}
                </p>
              </div>
              <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
              {[
                { label: t('个人资料'), to: '/me', icon: Wallet },
                { label: t('资金明细'), to: '/funds', icon: Wallet },
                { label: t('设置'), to: '/settings', icon: Sun },
              ].map((item) => (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => {
                    setPopover(null);
                    navigate(item.to);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <item.icon size={14} />
                  {item.label}
                </button>
              ))}
              <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--down)' }}
              >
                <LogOut size={14} />
                {t('退出登录')}
              </button>
            </div>
          ) : null}
        </div>
      </header>

      {popover ? (
        <div
          className="fixed inset-0 z-20"
          onClick={() => {
            setPopover(null);
            setSearchOpen(false);
          }}
        />
      ) : null}

      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <MessagesDrawer
        open={messagesOpen}
        onClose={() => {
          setMessagesOpen(false);
          void fetchUnread();
        }}
        onUnreadChange={setUnread}
      />
      {messagesOpen ? (
        <button
          type="button"
          className="icon-btn fixed bottom-6 right-6 z-[66] shadow-lg"
          style={{ background: 'var(--bg-panel-2)' }}
          onClick={() => setMessagesOpen(false)}
        >
          <X size={16} />
        </button>
      ) : null}
    </>
  );
}

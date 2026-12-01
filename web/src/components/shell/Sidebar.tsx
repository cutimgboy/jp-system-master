import { useEffect, useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  ChevronDown,
  Headphones,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  Trophy,
  User,
  Wallet,
} from 'lucide-react';
import { resolveAvatarUrl } from '../../lib/api';
import { prefetchRoute } from '../../lib/prefetch';
import { useAccount } from '../../store/account';
import { useAuth } from '../../store/auth';
import { useCurrency } from '../../store/currency';
import { useI18n } from '../../store/language';
import type { AccountType } from '../../lib/types';

interface NavItem {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  to: string;
}

interface NavGroup {
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    items: [
      { id: 'dashboard', label: '首页', icon: LayoutDashboard, to: '/' },
      { id: 'markets', label: '行情', icon: BarChart3, to: '/markets' },
      { id: 'trade', label: '交易', icon: ArrowLeftRight, to: '/trade' },
      { id: 'funds', label: '资金', icon: Wallet, to: '/funds' },
    ],
  },
  {
    items: [
      { id: 'campaigns', label: '活动', icon: Sparkles, to: '/campaigns' },
      { id: 'leaderboard', label: '排行榜', icon: Trophy, to: '/leaderboard' },
      { id: 'support', label: '客服', icon: Headphones, to: '/support' },
    ],
  },
  {
    items: [
      { id: 'profile', label: '我的', icon: User, to: '/me' },
      { id: 'settings', label: '设置', icon: Settings, to: '/settings' },
    ],
  },
];

const COLLAPSE_KEY = 'jpm_web_sidebar_collapsed';

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const { accountType, setAccountType, currentAccount } = useAccount();
  const { format } = useCurrency();
  const { user } = useAuth();
  const { t } = useI18n();
  const avatarSrc = useMemo(() => resolveAvatarUrl(user?.avatar), [user?.avatar]);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarSrc]);

  useEffect(() => {
    document.documentElement.style.setProperty('--nav-w', collapsed ? '72px' : '240px');
  }, [collapsed]);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      localStorage.setItem(COLLAPSE_KEY, prev ? '0' : '1');
      return !prev;
    });
    setAccountMenuOpen(false);
  };

  const handleAccountSwitch = (type: AccountType) => {
    setAccountType(type);
    setAccountMenuOpen(false);
  };

  return (
    <aside
      className="fixed inset-y-0 start-0 z-40 flex flex-col border-e transition-[width] duration-200"
      style={{
        width: 'var(--nav-w)',
        background: 'var(--bg-panel)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex h-14 shrink-0 items-center gap-2.5 px-4">
        <img
          src="/brand-icon.png"
          alt="JPM Trading"
          className="h-8 w-8 shrink-0 rounded-[10px] object-cover"
          draggable={false}
        />
        {!collapsed ? (
          <div className="min-w-0 flex-1 leading-none">
            <p className="truncate text-[14px] font-semibold tracking-wide">JPM Trading</p>
            <p className="mt-1 text-[10px] tracking-[0.1em] leading-4" style={{ color: 'var(--text-tertiary)' }}>
              {t('跟上我，去投资全世界')}
            </p>
          </div>
        ) : null}
      </div>

      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 pb-2 pt-2">
        {NAV_GROUPS.map((group, groupIndex) => (
          <div key={groupIndex}>
            {groupIndex > 0 ? (
              <div className="mx-2 my-2 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
            ) : null}
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.id}
                  to={item.to}
                  title={collapsed ? t(item.label) : undefined}
                  end={item.to === '/'}
                  onMouseEnter={() => prefetchRoute(item.to)}
                  onFocus={() => prefetchRoute(item.to)}
                  className="mb-0.5 flex h-10 items-center gap-3 rounded-[12px] px-2.5 text-[13px] font-medium transition-colors"
                  style={({ isActive: linkActive }) => ({
                    background: linkActive ? 'linear-gradient(90deg, rgba(108,72,245,0.24), rgba(139,92,246,0.08))' : 'transparent',
                    color: linkActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: linkActive ? 'inset 2px 0 0 var(--brand-to)' : 'none',
                  })}
                >
                  <Icon size={18} strokeWidth={1.8} className="shrink-0" />
                  {!collapsed ? <span className="truncate">{t(item.label)}</span> : null}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="relative shrink-0 border-t p-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
        <button
          type="button"
          onClick={() => setAccountMenuOpen((prev) => !prev)}
          className="flex w-full items-center gap-2.5 rounded-[12px] px-2 py-2 text-start transition-colors hover:bg-[var(--bg-hover)]"
        >
          {avatarSrc && !avatarFailed ? (
            <img
              src={avatarSrc}
              alt={t('用户头像')}
              className="h-8 w-8 shrink-0 rounded-full object-cover"
              onError={() => setAvatarFailed(true)}
            />
          ) : (
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold"
              style={{ background: 'var(--bg-panel-2)', color: 'var(--text-secondary)' }}
            >
              {accountType === 'real' ? 'R' : 'S'}
            </span>
          )}
          {!collapsed ? (
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[12px] font-medium">
                {accountType === 'real' ? t('真实账户') : t('模拟账户')}
                <ChevronDown size={12} style={{ color: 'var(--text-tertiary)' }} />
              </span>
              <span className="tabular mt-0.5 block truncate text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                {format(Number(currentAccount?.balance ?? 0))}
              </span>
            </span>
          ) : null}
        </button>

        {accountMenuOpen ? (
          <div
            className="animate-fade-in absolute bottom-16 left-2.5 right-2.5 overflow-hidden rounded-2xl border p-1.5"
            style={{ background: 'var(--bg-panel-2)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
          >
            {(['real', 'demo'] as AccountType[]).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => handleAccountSwitch(type)}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-[12.5px] hover:bg-[var(--bg-hover)]"
                style={{ color: accountType === type ? 'var(--text-primary)' : 'var(--text-secondary)' }}
              >
                <span>{type === 'real' ? t('真实账户') : t('模拟账户')}</span>
                {accountType === type ? <span style={{ color: 'var(--brand-to)' }}>●</span> : null}
              </button>
            ))}
          </div>
        ) : null}

        <button type="button" onClick={toggleCollapse} className="icon-btn mt-1 w-full justify-start px-2.5" title={t('收起导航')}>
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          {!collapsed ? <span className="ms-2 text-[12px]">{t('收起导航')}</span> : null}
        </button>
      </div>
    </aside>
  );
}

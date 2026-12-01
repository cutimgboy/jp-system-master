import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, Sparkles, Trophy, Wallet } from 'lucide-react';
import { localeOf } from '../../i18n';
import { useI18n } from '../../store/language';

const QUICK_ACTIONS = [
  { label: '交易下单', icon: ArrowLeftRight, to: '/trade' },
  { label: '资金管理', icon: Wallet, to: '/funds' },
  { label: '活动中心', icon: Sparkles, to: '/campaigns' },
  { label: '社区排行', icon: Trophy, to: '/leaderboard' },
];

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div>
      <p className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
        {label}
      </p>
      <p className="tabular mt-0.5 text-[17px] font-semibold" style={{ color }}>
        {value}
      </p>
    </div>
  );
}

export function GreetingHeader({
  name,
  tradeableCount,
  upCount,
  downCount,
  closedMarketCount,
}: {
  name: string;
  tradeableCount: number;
  upCount: number;
  downCount: number;
  closedMarketCount: number;
}) {
  const [now, setNow] = useState(() => new Date());
  const navigate = useNavigate();
  const { t, language } = useI18n();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const hour = now.getHours();
  const greeting =
    hour < 6 ? t('凌晨好') : hour < 12 ? t('早上好') : hour < 14 ? t('中午好') : hour < 18 ? t('下午好') : t('晚上好');
  const monthDay = now.toLocaleDateString(localeOf(language), { month: 'long', day: 'numeric' });
  const weekday = now.toLocaleDateString(localeOf(language), { weekday: 'short' });

  return (
    <div className="card relative flex h-full flex-col justify-between overflow-hidden p-6">
      <span
        aria-hidden
        className="pointer-events-none absolute -right-24 -top-28 h-64 w-64 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(108,72,245,0.24), transparent 68%)' }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute -bottom-32 right-24 h-64 w-64 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(34,197,94,0.09), transparent 70%)' }}
      />

      <div className="relative">
        <h1 className="text-[26px] font-semibold leading-9 tracking-tight">
          {greeting}，
          <span
            style={{
              backgroundImage: 'linear-gradient(92deg, var(--text-primary) 35%, var(--brand-to))',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              color: 'transparent',
            }}
          >
            {name}
          </span>
        </h1>
        <p className="mt-1.5 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
          {monthDay} {weekday} {t('目前有 {n} 个品种可正常交易。', { n: tradeableCount })}
        </p>
      </div>

      <div className="relative mt-5 flex flex-wrap items-center gap-x-10 gap-y-3">
        <Stat label={t('上涨品种')} value={String(upCount)} color="var(--up)" />
        <Stat label={t('下跌品种')} value={String(downCount)} color="var(--down)" />
        <Stat label={t('交易中')} value={String(tradeableCount)} color="var(--up)" />
        <Stat label={t('休市中')} value={String(closedMarketCount)} color="var(--text-tertiary)" />
      </div>

      <div className="relative mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {QUICK_ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.label}
              type="button"
              onClick={() => navigate(action.to)}
              className="flex h-9 items-center justify-center gap-1.5 rounded-xl border text-[11.5px] transition-colors hover:border-[var(--border-strong)]"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)', color: 'var(--text-secondary)' }}
            >
              <Icon size={13} style={{ color: 'var(--brand-to)' }} />
              {t(action.label)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

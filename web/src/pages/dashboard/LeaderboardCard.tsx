import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Crown, Medal, Trophy } from 'lucide-react';
import { EmptyState } from '../../components/ui/Card';
import { formatNumber } from '../../lib/format';
import type { WeeklyBoardEntry, WeeklyBoardWeek } from '../../lib/types';
import { useCurrency } from '../../store/currency';
import { useI18n } from '../../store/language';
import { useAuth } from '../../store/auth';

type BoardKey = 'profit' | 'winrate' | 'amount';

const BOARD_TABS: Array<{ key: BoardKey; label: string }> = [
  { key: 'profit', label: '盈亏榜' },
  { key: 'winrate', label: '胜率榜' },
  { key: 'amount', label: '交易量' },
];

const RANK_STYLE = [
  { color: '#f5c451', background: 'rgba(245,196,81,0.16)' },
  { color: '#c7ccd6', background: 'rgba(199,204,214,0.14)' },
  { color: '#d08a5a', background: 'rgba(208,138,90,0.16)' },
];

export function LeaderboardCard({ board, userId }: { board: WeeklyBoardWeek | null; userId?: number }) {
  const navigate = useNavigate();
  const { format } = useCurrency();
  const { t } = useI18n();
  const { user } = useAuth();
  const avatar = user?.avatar?.trim() || '';
  const [tab, setTab] = useState<BoardKey>('profit');

  const entries = useMemo<WeeklyBoardEntry[]>(() => {
    const daily = board?.boards?.[tab]?.daily ?? [];
    const latest = [...daily].reverse().find((day) => day.entries.length > 0);
    return latest?.entries.slice(0, 3) ?? [];
  }, [board, tab]);

  const myEntry = useMemo(() => {
    const daily = board?.boards?.[tab]?.daily ?? [];
    const latest = [...daily].reverse().find((day) => day.entries.length > 0);
    return latest?.entries.find((entry) => Number(entry.userId) === Number(userId)) ?? null;
  }, [board, tab, userId]);

  const displayValue = (entry: WeeklyBoardEntry) => {
    if (tab === 'winrate') return `${formatNumber(entry.winRate, 1)}%`;
    if (tab === 'amount') return format(entry.amountUsd);
    return `${entry.profitUsd >= 0 ? '+' : ''}${format(entry.profitUsd)}`;
  };

  const valueColor = (entry: WeeklyBoardEntry) => {
    if (tab === 'winrate') return 'var(--text-primary)';
    if (tab === 'amount') return 'var(--text-primary)';
    return (entry.profitUsd ?? 0) >= 0 ? 'var(--up)' : 'var(--down)';
  };

  return (
    <div className="card flex h-full flex-col p-5">
      <header className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
            style={{ background: 'rgba(245,196,81,0.14)' }}
          >
            <Trophy size={16} style={{ color: '#f5c451' }} />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-semibold leading-5">{t('本周全球交易竞技场')}</h2>
            <p className="mt-0.5 truncate text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
              {board?.rangeText ?? t('本周')} · {t('{n} 位交易者参赛', { n: board?.participants ?? 0 })}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/leaderboard')}
          className="flex shrink-0 items-center gap-1 text-[11.5px] transition-opacity hover:opacity-80"
          style={{ color: 'var(--text-tertiary)' }}
        >
          {t('完整榜单')} <ArrowUpRight size={13} />
        </button>
      </header>

      <div className="mt-3 flex rounded-xl p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
        {BOARD_TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className="h-7 flex-1 rounded-lg text-[11px] font-medium transition-colors"
            style={{
              background: tab === item.key ? 'var(--bg-panel)' : 'transparent',
              color: tab === item.key ? 'var(--text-primary)' : 'var(--text-tertiary)',
              boxShadow: tab === item.key ? '0 1px 4px rgba(0,0,0,0.16)' : undefined,
            }}
          >
            {t(item.label)}
          </button>
        ))}
      </div>

      {entries.length === 0 ? (
        <div className="flex-1">
          <EmptyState title={t('本周榜单统计中')} hint={t('完成交易即可参与排名')} />
        </div>
      ) : (
        <div className="mt-2 flex-1 overflow-y-auto">
          {entries.map((entry, index) => (
            <div
              key={`${entry.userId}-${entry.rank}`}
              className="flex items-center gap-2.5 rounded-xl px-2 py-2"
              style={{
                marginTop: index === 0 ? 0 : 2,
                background:
                  index === 0
                    ? 'linear-gradient(90deg, rgba(245,196,81,0.14), rgba(245,196,81,0.02))'
                    : undefined,
              }}
            >
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[10.5px] font-semibold"
                style={RANK_STYLE[index] ?? { color: 'var(--text-tertiary)', background: 'var(--bg-panel-2)' }}
              >
                {index === 0 ? <Crown size={13} /> : entry.rank}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1">
                  <span className="truncate text-[12px] font-medium">
                    {entry.nickname || t('用户{n}', { n: entry.userId })}
                  </span>
                  {index === 0 ? <Medal size={10} style={{ color: '#f5c451' }} /> : null}
                </span>
                <span className="mt-0.5 block text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                  {t('{n} 笔 · 胜率 {rate}%', { n: entry.trades, rate: formatNumber(entry.winRate, 1) })}
                </span>
              </span>
              <span className="tabular shrink-0 text-[12.5px] font-semibold" style={{ color: valueColor(entry) }}>
                {displayValue(entry)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div
        className="mt-2 flex items-center justify-between rounded-xl border px-2.5 py-2"
        style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
      >
        <span className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
          {avatar ? (
            <img
              src={avatar}
              alt={t('头像')}
              className="h-5 w-5 shrink-0 rounded-full object-cover"
              style={{ border: '1px solid var(--border-subtle)' }}
            />
          ) : (
            <span
              className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-semibold"
              style={{ background: 'var(--bg-panel)', color: myEntry ? 'var(--brand-to)' : 'var(--text-secondary)' }}
            >
              {myEntry ? myEntry.rank : '-'}
            </span>
          )}
          {t('我的排名')}
        </span>
        <span className="tabular text-[11.5px] font-medium" style={{ color: myEntry ? valueColor(myEntry) : undefined }}>
          {myEntry ? displayValue(myEntry) : t('未上榜')}
        </span>
      </div>
    </div>
  );
}

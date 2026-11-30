'use client';

import { useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { ChevronDown, Users, Trophy } from 'lucide-react';
import {
  useWeeklyBoard,
  useDepositFeed,
  nationalityFlag,
  localizedNationality,
  formatDepositAmount,
  type BoardKey,
  type LeaderboardEntry,
} from '@/hooks/useLeaderboard';

const BOARD_TABS: Array<{ key: BoardKey; labelKey: string }> = [
  { key: 'winrate', labelKey: 'tabs.winRate' },
  { key: 'profit', labelKey: 'tabs.profit' },
  { key: 'amount', labelKey: 'tabs.amount' },
];

/** 榜单指标列的值与颜色 */
function metricValue(entry: LeaderboardEntry, board: BoardKey): string {
  if (board === 'winrate') return `${entry.winRate.toFixed(2)}%`;
  if (board === 'profit')
    return `+$${entry.profitUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `$${entry.amountUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

function RankBadge({ rank }: { rank: number }) {
  if (rank > 3) {
    return (
      <span className="w-7 h-7 rounded-full bg-gray-100 text-text-secondary flex items-center justify-center text-sm font-bold tabular-nums flex-shrink-0">
        {rank}
      </span>
    );
  }
  const bg =
    rank === 1 ? 'bg-amber-400' : rank === 2 ? 'bg-slate-300' : 'bg-orange-400/80';
  return (
    <span
      className={`w-7 h-7 rounded-full ${bg} text-black flex items-center justify-center text-sm font-bold flex-shrink-0 shadow-[0_0_12px_rgba(251,191,36,0.35)]`}
    >
      {rank}
    </span>
  );
}

/**
 * 排行榜页核心区：三榜单切换 + Top3 领奖台 + 完整榜单列表。
 * 数据来自后台"前端数据配置-本周交易榜配置"。
 */
export function LeaderboardBoard() {
  const t = useTranslations('markets.leaderboard');
  const locale = useLocale();
  const board = useWeeklyBoard();
  const [active, setActive] = useState<BoardKey>('profit');
  const entries = board.boards[active];

  return (
    <section className="bg-white py-16 px-4">
      <div className="max-w-5xl mx-auto">
        {/* 奖池 / 参与人数 / 统计周期 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-5 text-center">
            <Trophy className="w-5 h-5 text-amber-500 mx-auto" />
            <p className="text-xs text-text-secondary uppercase tracking-wider mt-2">
              {t('page.prize')}
            </p>
            <p className="text-2xl font-bold text-primary-dark mt-1">$3,000</p>
          </div>
          <div className="rounded-2xl border border-gray-100 bg-gray-50 p-5 text-center">
            <Users className="w-5 h-5 text-primary-blue mx-auto" />
            <p className="text-xs text-text-secondary uppercase tracking-wider mt-2">
              {t('page.participants')}
            </p>
            <p className="text-2xl font-bold text-primary-dark mt-1 tabular-nums">
              {board.participants.toLocaleString('en-US')}
            </p>
          </div>
          <div className="rounded-2xl border border-gray-100 bg-gray-50 p-5 text-center">
            <p className="text-xs text-text-secondary uppercase tracking-wider mt-6">
              {t('page.weekRange')}
            </p>
            <p className="text-2xl font-bold text-primary-dark mt-1">
              {board.rangeText || '—'}
            </p>
          </div>
        </div>

        {/* 榜单类型切换 */}
        <div className="mt-8 grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-gray-100">
          {BOARD_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActive(tab.key)}
              className={`py-2.5 rounded-xl text-sm font-medium transition-all duration-300 ${
                active === tab.key
                  ? 'bg-white text-primary-blue shadow-card'
                  : 'text-text-secondary hover:text-primary-dark'
              }`}
            >
              {t(tab.labelKey)}
            </button>
          ))}
        </div>

        {/* Top3 领奖台 */}
        {entries.length >= 3 && (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {entries.slice(0, 3).map((entry) => (
              <div
                key={`podium-${entry.rank}`}
                className={`rounded-2xl border p-5 text-center transition-all duration-300 hover:-translate-y-1 ${
                  entry.rank === 1
                    ? 'border-amber-200 bg-gradient-to-b from-amber-50 to-white shadow-hover'
                    : 'border-gray-100 bg-white shadow-card'
                }`}
              >
                <div className="flex justify-center">
                  <RankBadge rank={entry.rank} />
                </div>
                <p className="mt-3 text-lg font-bold text-text-primary flex items-center justify-center gap-1.5">
                  <span className="text-xl">{nationalityFlag(entry.nationality)}</span>
                  {entry.nickname}
                </p>
                <p className="text-xs text-text-secondary mt-1">
                  {localizedNationality(entry.nationality, locale)}
                </p>
                <p
                  className={`mt-3 text-xl font-bold tabular-nums ${
                    active === 'profit' ? 'text-green' : 'text-primary-blue'
                  }`}
                >
                  {metricValue(entry, active)}
                </p>
                <p className="text-xs text-text-secondary mt-2">
                  {t('table.trades')} · {entry.trades}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* 榜单列表 */}
        <div className="mt-8 rounded-2xl border border-gray-100 shadow-card overflow-hidden">
          <div className="grid grid-cols-[3rem_1fr_5rem_1fr] sm:grid-cols-[3.5rem_1fr_6rem_1fr] gap-2 px-5 py-3 bg-gray-50 text-xs font-semibold text-text-secondary uppercase tracking-wider">
            <div>#</div>
            <div>{t('table.user')}</div>
            <div className="text-center">{t('table.trades')}</div>
            <div className="text-right">
              {active === 'winrate'
                ? t('table.winRate')
                : active === 'profit'
                  ? t('table.profit')
                  : t('table.amount')}
            </div>
          </div>
          {entries.length === 0 ? (
            <div className="px-5 py-12 text-center text-text-secondary text-sm">
              {t('empty')}
            </div>
          ) : (
            entries.map((entry, idx) => (
              <div
                key={`row-${entry.rank}-${entry.nickname}`}
                className={`grid grid-cols-[3rem_1fr_5rem_1fr] sm:grid-cols-[3.5rem_1fr_6rem_1fr] gap-2 px-5 py-3.5 items-center hover:bg-gray-50 transition-colors ${
                  idx > 0 ? 'border-t border-gray-100' : ''
                }`}
              >
                <div>
                  <RankBadge rank={entry.rank} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-text-primary truncate flex items-center gap-1.5">
                    <span>{nationalityFlag(entry.nationality)}</span>
                    {entry.nickname}
                  </p>
                  <p className="text-xs text-text-secondary mt-0.5">
                    {localizedNationality(entry.nationality, locale)}
                  </p>
                </div>
                <div className="text-center text-sm text-text-primary tabular-nums">
                  {entry.trades}
                </div>
                <div
                  className={`text-right text-sm font-semibold tabular-nums ${
                    active === 'profit' ? 'text-green' : 'text-primary-blue'
                  }`}
                >
                  {metricValue(entry, active)}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * 入金动态区：后台"前端数据配置-用户入金数据配置"的轮播文案列表。
 */
export function DepositFeedSection() {
  const t = useTranslations('markets.leaderboard');
  const locale = useLocale();
  const items = useDepositFeed();

  return (
    <section className="bg-gray-50 py-16 px-4">
      <div className="max-w-5xl mx-auto">
        <div className="text-center">
          <h2 className="text-2xl md:text-3xl font-bold text-primary-dark">
            {t('deposit.title')}
          </h2>
          <p className="text-text-secondary text-sm mt-2">
            {t('deposit.subtitle')}
          </p>
        </div>

        <div className="mt-10 rounded-2xl border border-gray-100 shadow-card overflow-hidden bg-white">
          {items.length === 0 ? (
            <div className="px-5 py-12 text-center text-text-secondary text-sm">
              {t('empty')}
            </div>
          ) : (
            items.map((item, idx) => (
              <div
                key={`${item.maskedName}-${idx}`}
                className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-4 ${
                  idx > 0 ? 'border-t border-gray-100' : ''
                }`}
              >
                <span className="text-xs text-text-secondary w-16 flex-shrink-0">
                  {item.time}
                </span>
                <span className="text-sm font-medium text-text-primary flex items-center gap-1.5 min-w-0">
                  <span>{nationalityFlag(item.nationality)}</span>
                  {item.maskedName}
                  <span className="text-text-secondary font-normal">
                    · {localizedNationality(item.nationality, locale)}
                  </span>
                </span>
                <span className="text-sm text-text-primary sm:ml-auto">
                  {t('deposit.deposited')}{' '}
                  <span className="font-semibold text-primary-blue tabular-nums">
                    {formatDepositAmount(item.amount, item.currency)}
                  </span>
                </span>
                <span className="text-sm text-text-primary">
                  {t('deposit.unlocked')}{' '}
                  <span className="font-semibold text-green tabular-nums">
                    {formatDepositAmount(item.rewardAmount, item.currency)}
                  </span>
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

/** 免责与合规声明（可折叠） */
export function LeaderboardDisclaimer() {
  const t = useTranslations('markets.leaderboard.disclaimer');
  const [open, setOpen] = useState(false);
  const items = [
    { key: 'data', label: t('data') },
    { key: 'antiCheat', label: t('antiCheat') },
    { key: 'interpretation', label: t('interpretation') },
  ];

  return (
    <section className="bg-white py-12 px-4">
      <div className="max-w-5xl mx-auto">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="w-full flex items-center justify-between rounded-2xl border border-gray-100 bg-gray-50 px-5 py-4 text-left hover:border-gray-200 transition-colors"
        >
          <span className="text-sm font-medium text-text-primary">
            {t('title')}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-text-secondary transition-transform duration-300 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
        {open && (
          <div className="mt-3 space-y-3 rounded-2xl border border-gray-100 bg-gray-50 px-5 py-4">
            {items.map((item) => (
              <p key={item.key} className="text-xs text-text-secondary leading-relaxed">
                {item.label}
              </p>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

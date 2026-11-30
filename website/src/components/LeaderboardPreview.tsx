'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronRight, Trophy } from 'lucide-react';
import {
  useWeeklyBoard,
  nationalityFlag,
} from '@/hooks/useLeaderboard';

/**
 * 一级市场页 hero 右侧的排行榜预览卡片：
 * 展示后台"前端数据配置-本周交易榜"盈利榜 Top3 + 参与人数，
 * 点击跳转完整排行榜页（/markets/leaderboard）。
 */
export default function LeaderboardPreview() {
  const t = useTranslations('markets.leaderboard');
  const board = useWeeklyBoard();
  const top3 = board.boards.profit.slice(0, 3);

  return (
    <div className="w-full lg:w-[380px] flex-shrink-0 rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-sm p-5">
      {/* 卡片头 */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-full bg-amber-400/15 flex items-center justify-center">
            <Trophy className="w-4 h-4 text-amber-400" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-white leading-tight">
              {t('preview.title')}
            </h3>
            <p className="text-[11px] text-white/50 leading-tight mt-0.5">
              {board.rangeText}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-white/50 leading-tight">
            {t('preview.participants')}
          </p>
          <p className="text-sm font-bold text-white tabular-nums">
            {board.participants.toLocaleString('en-US')}
          </p>
        </div>
      </div>

      {/* 盈利榜 Top3 */}
      <div className="mt-4 space-y-2">
        {top3.map((entry) => (
          <div
            key={`${entry.rank}-${entry.nickname}`}
            className="flex items-center gap-3 rounded-xl bg-white/[0.04] border border-white/[0.06] px-3 py-2.5"
          >
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                entry.rank === 1
                  ? 'bg-amber-400 text-black'
                  : entry.rank === 2
                    ? 'bg-slate-300 text-black'
                    : 'bg-orange-400/80 text-black'
              }`}
            >
              {entry.rank}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white truncate flex items-center gap-1.5">
                <span>{nationalityFlag(entry.nationality)}</span>
                {entry.nickname}
              </p>
            </div>
            <span className="text-sm font-semibold text-green tabular-nums flex-shrink-0">
              +${entry.profitUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })}
            </span>
          </div>
        ))}
        {top3.length === 0 && (
          <p className="py-4 text-center text-xs text-white/50">
            {t('empty')}
          </p>
        )}
      </div>

      {/* 查看完整榜单 */}
      <Link
        href="/markets/leaderboard"
        className="mt-4 flex items-center justify-center gap-1 w-full py-2.5 rounded-xl text-sm font-medium text-blue-800 bg-primary-blue/10 hover:bg-primary-blue/15 transition-colors"
      >
        {t('preview.viewAll')}
        <ChevronRight className="w-4 h-4" />
      </Link>
    </div>
  );
}

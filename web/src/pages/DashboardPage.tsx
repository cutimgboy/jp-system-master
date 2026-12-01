import { useMemo } from 'react';
import { useQuotes } from '../hooks/useQuotes';
import { useDashboardData } from '../hooks/useDashboardData';
import { calcOpenOrdersPnl, getHolidaySymbols, resolveHotProducts } from '../lib/market';
import { maskPhone, startOfLocalDay, todayKey } from '../lib/format';
import { useAuth } from '../store/auth';
import { useAccount } from '../store/account';
import { useI18n } from '../store/language';
import { GreetingHeader } from './dashboard/GreetingHeader';
import { AssetOverviewCard } from './dashboard/AssetOverviewCard';
import { WorldIndexMapCard } from './dashboard/WorldIndexMapCard';
import { TaskCard } from './dashboard/TaskCard';
import { HotTradesCard } from './dashboard/HotTradesCard';
import { OpenPositionsCard } from './dashboard/OpenPositionsCard';
import { SentimentCard } from './dashboard/SentimentCard';
import { LeaderboardCard } from './dashboard/LeaderboardCard';
import { DailyReportCard } from './dashboard/DailyReportCard';

export default function DashboardPage() {
  const { user } = useAuth();
  const { accountType } = useAccount();
  const { t } = useI18n();
  const quoteState = useQuotes();
  const data = useDashboardData(accountType, user?.id);

  const quotesLoading = quoteState.status === 'connecting' && quoteState.quotes.length === 0;
  const holidaySymbols = useMemo(() => getHolidaySymbols(data.holidays, todayKey()), [data.holidays]);
  const hotProducts = useMemo(
    () => resolveHotProducts(quoteState.quotes, data.hotCodes),
    [quoteState.quotes, data.hotCodes],
  );
  const floating = useMemo(() => {
    const priceMap = new Map<string, number>();
    quoteState.quotes.forEach((quote) => priceMap.set(quote.code, Number(quote.price)));
    return calcOpenOrdersPnl(data.openOrders, priceMap);
  }, [data.openOrders, quoteState.quotes]);

  const displayName = user?.nickname || maskPhone(user?.phone) || t('交易者');
  // 可正常交易品种数 = 全部行情品种 - 当日休市品种
  const tradeableCount = Math.max(0, quoteState.quotes.length - holidaySymbols.size);
  const upCount = useMemo(
    () => quoteState.quotes.filter((quote) => Number(quote.changePercent) > 0).length,
    [quoteState.quotes],
  );
  const downCount = useMemo(
    () => quoteState.quotes.filter((quote) => Number(quote.changePercent) < 0).length,
    [quoteState.quotes],
  );
  const floatingPnl = floating.ready ? floating.total : 0;
  // 今日开仓单数：资产卡「今日交易胜率/笔数」与 APP 持仓页口径一致
  const todayOpenCount = useMemo(() => {
    const start = startOfLocalDay();
    return data.openOrders.filter((order) => {
      const openedAt = new Date(order.openTime).getTime();
      return Number.isFinite(openedAt) && openedAt >= start;
    }).length;
  }, [data.openOrders]);

  return (
    <div className="mx-auto w-full max-w-[1560px]">
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="xl:col-span-8 xl:min-h-[176px]">
            <GreetingHeader
              name={displayName}
              tradeableCount={tradeableCount}
              upCount={upCount}
              downCount={downCount}
              closedMarketCount={holidaySymbols.size}
            />
          </div>
          <div className="xl:col-span-4 xl:min-h-[176px]">
            <AssetOverviewCard
              detail={data.assetDetail}
              stats={data.stats}
              floatingPnl={floatingPnl}
              todayOpenCount={todayOpenCount}
              todayClosedCount={data.closedToday.count}
              todayWins={data.closedToday.wins}
              loading={data.loading}
            />
          </div>
        </div>

        <WorldIndexMapCard
          byCode={quoteState.byCode}
          loading={quotesLoading}
          holidaySymbols={holidaySymbols}
        />

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="xl:col-span-4 xl:h-[360px]">
            <TaskCard
              newbie={data.newbie}
              challenge={data.challenge}
              loading={data.loading}
              onRefresh={data.reload}
            />
          </div>
          <div className="xl:col-span-8 xl:h-[360px]">
            <HotTradesCard products={hotProducts} loading={quotesLoading} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="xl:col-span-4 xl:h-[330px]">
            <OpenPositionsCard orders={data.openOrders} byCode={quoteState.byCode} loading={data.loading} />
          </div>
          <div className="xl:col-span-8 xl:h-[330px]">
            <DailyReportCard quotes={quoteState.quotes} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="xl:col-span-4 xl:h-[320px]">
            <LeaderboardCard board={data.board} userId={user?.id} />
          </div>
          <div className="xl:col-span-8 xl:h-[320px]">
            <SentimentCard items={hotProducts} />
          </div>
        </div>

        <p className="pb-2 text-center text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
          {t('行情与账户数据均为实时口径 · 交易有风险，请理性决策')}
        </p>
      </div>
    </div>
  );
}

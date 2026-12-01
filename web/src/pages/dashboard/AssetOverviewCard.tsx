import { useNavigate } from 'react-router-dom';
import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, TrendingDown, TrendingUp } from 'lucide-react';
import type { AccountType, AssetDetail, TradeStats } from '../../lib/types';
import { useAccount } from '../../store/account';
import { useCurrency } from '../../store/currency';
import { useI18n } from '../../store/language';
import { Skeleton } from '../../components/ui/Card';
import { FieldInfo } from '../../components/ui/InfoTip';

export function AssetOverviewCard({
  detail,
  stats,
  floatingPnl,
  todayOpenCount,
  todayClosedCount,
  todayWins,
  loading,
}: {
  detail: AssetDetail | null;
  stats: TradeStats | null;
  floatingPnl: number;
  todayOpenCount: number;
  todayClosedCount: number;
  todayWins: number;
  loading: boolean;
}) {
  const navigate = useNavigate();
  const { accountType, setAccountType } = useAccount();
  const { format, currencyCode } = useCurrency();
  const { t } = useI18n();

  const isDemo = accountType === 'demo';
  const balance = Number(detail?.balance ?? 0);
  // 已激活赠金：账户未入金时赠金处于待激活状态，不计入净值（与 APP 持仓页一致）
  const activeBonus = balance > 0 ? Number(detail?.unlockedBonus ?? 0) : 0;
  // 真实账户展示净值（余额+已激活赠金+浮动盈亏）；模拟账户展示可用余额
  const mainValue = isDemo ? balance : balance + activeBonus + floatingPnl;
  // 今日盈亏与 APP 一致，使用后台按用户国家时区下发的值
  const todayPnl = Number(stats?.todayProfitLoss ?? 0);
  const pnlUp = todayPnl >= 0;
  const PnlIcon = pnlUp ? TrendingUp : TrendingDown;
  // 可取余额 = 真实余额 - 持仓冻结（不含赠金）
  const withdrawable = Math.max(0, balance - Math.min(Number(detail?.frozenBalance ?? 0), balance));
  const todayTradeCount = todayOpenCount + todayClosedCount;
  const todayWinRate = todayClosedCount > 0 ? Math.round((todayWins / todayClosedCount) * 100) : 0;

  const realFields = [
    { field: '可用余额', label: t('可用余额'), value: format(detail?.availableBalance ?? 0) },
    {
      field: '今日交易胜率/笔数',
      label: t('今日交易胜率/笔数'),
      value: `${todayWinRate}% · ${t('{n} 笔', { n: todayTradeCount })}`,
    },
    { field: '可取余额', label: t('可取余额'), value: format(withdrawable) },
    { field: '已解锁赠金', label: t('已解锁赠金'), value: format(activeBonus), link: '/funds' },
  ];
  const demoFields = [
    { field: '今日交易胜率/笔数', label: t('今日交易胜率'), value: `${todayWinRate}%` },
    { field: '今日交易胜率/笔数', label: t('今日交易笔数'), value: t('{n} 笔', { n: todayTradeCount }) },
  ];
  const fields = isDemo ? demoFields : realFields;

  return (
    <div className="card relative flex h-full flex-col overflow-hidden p-5">
      <span
        aria-hidden
        className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(108,72,245,0.16), transparent 70%)' }}
      />

      <div className="relative flex items-center justify-between">
        <span className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
          {t('账户资产')}
        </span>
        <div className="relative">
          <select
            value={accountType}
            onChange={(event) => setAccountType(event.target.value as AccountType)}
            className="h-7 appearance-none rounded-lg border bg-transparent ps-2 pe-6 text-[11px] outline-none"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--bg-panel-2)',
              color: 'var(--text-secondary)',
            }}
          >
            <option value="real" style={{ background: 'var(--bg-panel)' }}>
              {t('真实账户')}
            </option>
            <option value="demo" style={{ background: 'var(--bg-panel)' }}>
              {t('模拟账户')}
            </option>
          </select>
          <ChevronDown size={11} className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-tertiary)' }} />
        </div>
      </div>

      {loading && !detail ? (
        <div className="relative mt-3 space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-28" />
        </div>
      ) : (
        <div className="relative mt-2">
          <p className="flex items-center gap-1 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
            {isDemo ? t('可用余额') : t('净值')} · {currencyCode}
            <FieldInfo field={isDemo ? '可用余额' : '净值'} />
          </p>
          <div className="mt-0.5 flex items-baseline justify-between gap-2">
            <p className="tabular text-[30px] font-semibold leading-9 tracking-tight">{format(mainValue)}</p>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="flex items-center gap-1 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                {t('今日盈亏')}
                <FieldInfo field="今日盈亏" size={10} />
              </span>
              <span
                className="tabular inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium"
                style={{
                  background: pnlUp
                    ? 'color-mix(in srgb, var(--up) 12%, transparent)'
                    : 'color-mix(in srgb, var(--down) 12%, transparent)',
                  color: pnlUp ? 'var(--up)' : 'var(--down)',
                }}
              >
                <PnlIcon size={11} />
                {pnlUp ? '+' : ''}
                {format(todayPnl)}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="relative mt-auto grid grid-cols-2 gap-x-4 gap-y-3 pt-4">
        {fields.map((item) => (
          <div key={item.label}>
            <p className="flex items-center gap-1 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
              {item.label}
              <FieldInfo field={item.field} size={10} />
            </p>
            {'link' in item && item.link ? (
              <button
                type="button"
                onClick={() => navigate(item.link as string)}
                className="tabular mt-0.5 block text-[13px] font-medium underline decoration-dotted underline-offset-2 transition-opacity hover:opacity-75"
              >
                {item.value}
              </button>
            ) : (
              <p className="tabular mt-0.5 text-[13px] font-medium">{item.value}</p>
            )}
          </div>
        ))}
      </div>

      <div className="relative mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => navigate('/funds?action=deposit')}
          className="btn-primary flex h-9 items-center justify-center gap-1.5 rounded-xl text-[12px]"
        >
          <ArrowDownToLine size={13} /> {t('入金')}
        </button>
        <button
          type="button"
          onClick={() => navigate('/funds?action=withdraw')}
          className="btn-ghost flex h-9 items-center justify-center gap-1.5 rounded-xl text-[12px]"
        >
          <ArrowUpFromLine size={13} /> {t('出金')}
        </button>
      </div>
    </div>
  );
}

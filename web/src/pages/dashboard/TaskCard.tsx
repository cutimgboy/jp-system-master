import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChartCandlestick, ChevronRight, Gift, Loader2, Lock, Rocket, Smartphone, Sparkles, Timer, TrendingUp, UserRound, Wallet } from 'lucide-react';
import { EmptyState, Skeleton } from '../../components/ui/Card';
import { claimOrigin, useClaimFeedback } from '../../hooks/useClaimFeedback';
import { apiClient } from '../../lib/api';
import { NEWBIE_CATEGORIES, NEWBIE_TASK_META, resolveNewbieTarget } from '../../lib/newbie';
import type { ChallengeRuntime, NewbieRuntime } from '../../lib/types';
import { useCurrency } from '../../store/currency';
import { useI18n } from '../../store/language';

const HERO_STYLE = {
  borderColor: 'var(--border-subtle)',
  background: 'linear-gradient(135deg, rgba(108,72,245,0.14), rgba(139,92,246,0.04))',
};

/** 新手节点图标（与 APP 端分类一致） */
const NODE_ICONS: Record<string, typeof Gift> = {
  开户: UserRound,
  新手互动: Smartphone,
  模拟交易: ChartCandlestick,
  入金: Wallet,
  真实交易: TrendingUp,
};

export function TaskCard({
  newbie,
  challenge,
  loading,
  onRefresh,
}: {
  newbie: NewbieRuntime | null;
  challenge: ChallengeRuntime | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  const navigate = useNavigate();
  const { format } = useCurrency();
  const { t } = useI18n();
  const { notify, fail, layer } = useClaimFeedback();
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const [claiming, setClaiming] = useState<string | null>(null);

  // 新手启航与交易进阶挑战互斥：新手活动未结束（启用且有剩余天数）时只展示新手任务
  const newbieActive = Boolean(newbie?.enabled) && (newbie?.daysLeft ?? 0) > 0;
  const planLabel = newbieActive ? t('新手启航计划') : challenge?.enabled ? t('交易进阶挑战') : t('活动中心');
  const planSubtitle = newbieActive
    ? t('完成节点任务，最高领 {amount} 赠金', { amount: format(newbie?.totalReward ?? 0) })
    : t('周/月双周期挑战，瓜分 {amount} 奖池', { amount: format(challenge?.rewardPool ?? 0) });

  // 按 APP 端节点分类归组，节点内保留全部任务（可滚动查看）
  const newbieNodes = useMemo(() => {
    if (!newbie) return [];
    return NEWBIE_CATEGORIES.map((category) => {
      const tasks = newbie.tasks
        .filter((task) => (NEWBIE_TASK_META[task.id]?.category ?? '') === category.key)
        .map((task) => ({ ...task, meta: NEWBIE_TASK_META[task.id] }));
      return {
        ...category,
        tasks,
        claimedCount: tasks.filter((task) => task.status === 'claimed').length,
        hasClaimable: tasks.some((task) => task.status === 'claimable'),
      };
    }).filter((node) => node.tasks.length > 0);
  }, [newbie]);

  const newbieClaimable = newbie?.tasks.filter((task) => task.status === 'claimable').length ?? 0;

  const activeChallenge = challenge ? challenge[period] : null;
  const challengeTasks = useMemo(() => {
    if (!activeChallenge) return [];
    const order = { claimable: 0, todo: 1, claimed: 2 } as const;
    return [...activeChallenge.tasks].sort((a, b) => order[a.status] - order[b.status]).slice(0, 3);
  }, [activeChallenge]);

  const claimNewbie = async (taskId: string, reward: number, origin: { x: number; y: number } | null) => {
    setClaiming(taskId);
    try {
      await apiClient.post(`/user/newbie/tasks/${taskId}/claim`);
      onRefresh();
      notify(format(reward), 'bonus', origin);
    } catch {
      fail(t('领取失败，请稍后再试'));
    } finally {
      setClaiming(null);
    }
  };

  const claimChallenge = async (taskId: string, reward: number, origin: { x: number; y: number } | null) => {
    setClaiming(taskId);
    try {
      const apiPeriod = period === 'weekly' ? 'week' : 'month';
      await apiClient.post(`/user/challenge/tasks/${apiPeriod}/${taskId}/claim`);
      onRefresh();
      notify(format(reward), 'bonus', origin);
    } catch {
      fail(t('领取失败，请稍后再试'));
    } finally {
      setClaiming(null);
    }
  };

  const progress = newbieActive
    ? newbie && newbie.totalReward > 0
      ? Math.min(100, (newbie.claimedTotal / newbie.totalReward) * 100)
      : 0
    : challenge && challenge.rewardPool > 0
      ? Math.min(100, ((activeChallenge?.claimedTotal ?? 0) / challenge.rewardPool) * 100)
      : 0;

  return (
    <div className="card flex h-full flex-col p-5">
      <header className="flex items-start justify-between">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
            style={{
              background: 'linear-gradient(135deg, var(--brand-from), var(--brand-to))',
              boxShadow: '0 6px 16px rgba(108,72,245,0.28)',
            }}
          >
            <Rocket size={16} color="#fff" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold leading-5">{planLabel}</h2>
            <p className="mt-0.5 text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
              {planSubtitle}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate(newbieActive ? '/campaigns?tab=newbie' : '/campaigns?tab=challenge')}
          className="flex items-center gap-0.5 text-[11.5px] transition-opacity hover:opacity-80"
          style={{ color: 'var(--text-tertiary)' }}
        >
          {t('全部')} <ChevronRight size={13} />
        </button>
      </header>

      {loading && !newbie && !challenge ? (
        <div className="mt-4 space-y-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : newbieActive && newbie ? (
        <>
          <div className="mt-3 rounded-2xl border px-3 py-2.5" style={HERO_STYLE}>
            <div className="flex items-center justify-between text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
              <span>{t('活动进度')}</span>
              <span className="flex items-center gap-1">
                <Timer size={10} />
                {t('剩余 {n} 天', { n: newbie.daysLeft })}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <div>
                <p className="tabular num-bonus text-[16px] font-semibold leading-6">{format(newbie.claimedTotal)}</p>
                <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                  {t('已领取')}
                </p>
              </div>
              <div>
                <p className="tabular text-[16px] font-semibold leading-6">{format(newbie.remainingReward)}</p>
                <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                  {t('待领取')}
                </p>
              </div>
              <div>
                <p className="tabular text-[16px] font-semibold leading-6" style={{ color: newbieClaimable ? 'var(--brand-to)' : undefined }}>
                  {newbieClaimable}
                </p>
                <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                  {t('可领取任务')}
                </p>
              </div>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--bg-panel-2)' }}>
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{ width: `${progress}%`, backgroundImage: 'linear-gradient(90deg, var(--brand-from), var(--brand-to))' }}
              />
            </div>
          </div>

          <div className="mt-2 max-h-[252px] flex-1 space-y-2 overflow-y-auto pe-0.5">
            {newbieNodes.map((node) => {
              const NodeIcon = NODE_ICONS[node.key] ?? Gift;
              const nodeProgress = node.tasks.length > 0 ? (node.claimedCount / node.tasks.length) * 100 : 0;
              return (
                <section
                  key={node.key}
                  className="overflow-hidden rounded-2xl border"
                  style={{
                    borderColor: node.hasClaimable ? 'rgba(108,72,245,0.38)' : 'var(--border-subtle)',
                    background: 'var(--bg-panel)',
                  }}
                >
                  <div
                    className="flex items-center justify-between gap-2 px-3 py-2"
                    style={{
                      background: node.hasClaimable
                        ? 'linear-gradient(90deg, rgba(108,72,245,0.16), rgba(139,92,246,0.04))'
                        : 'var(--bg-panel-2)',
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg"
                        style={{
                          background: node.hasClaimable ? 'rgba(108,72,245,0.2)' : 'var(--bg-panel)',
                          color: node.hasClaimable ? 'var(--brand-to)' : 'var(--text-secondary)',
                        }}
                      >
                        <NodeIcon size={12} />
                      </span>
                      <span className="truncate text-[12px] font-semibold">{t(node.key)}</span>
                      {node.hasClaimable ? (
                        <span
                          className="shrink-0 rounded-full px-1.5 text-[9px] font-medium leading-4"
                          style={{ background: 'var(--brand-to)', color: '#fff' }}
                        >
                          {t('可领取')}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="tabular text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                        {node.claimedCount}/{node.tasks.length}
                      </span>
                      <span
                        className="hidden h-1 w-14 overflow-hidden rounded-full sm:block"
                        style={{ background: 'var(--bg-panel)' }}
                      >
                        <span
                          className="block h-full rounded-full transition-[width] duration-500"
                          style={{ width: `${nodeProgress}%`, backgroundImage: 'linear-gradient(90deg, var(--brand-from), var(--brand-to))' }}
                        />
                      </span>
                      <span
                        className="tabular text-[10.5px] font-semibold"
                        style={{ color: node.claimedCount === node.tasks.length ? 'var(--up)' : 'var(--brand-to)' }}
                      >
                        +{format(node.cumulativeReward)}
                      </span>
                    </div>
                  </div>

                  <div>
                    {node.tasks.map((task, index) => {
                      const claimable = task.status === 'claimable';
                      const claimed = task.status === 'claimed';
                      const name = t(task.meta?.name ?? task.id);
                      return (
                        <div
                          key={task.id}
                          className="relative flex items-center gap-2.5 px-3 py-2 transition-colors hover:bg-[var(--bg-hover)]"
                          style={{
                            background: claimable ? 'rgba(108,72,245,0.06)' : undefined,
                            borderTop: index > 0 ? '1px solid var(--border-subtle)' : undefined,
                          }}
                        >
                          {claimable ? (
                            <span
                              className="absolute left-0 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-e-full"
                              style={{ background: 'var(--brand-to)' }}
                            />
                          ) : null}
                          <span
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                            style={{
                              background: claimed
                                ? 'rgba(34,197,94,0.12)'
                                : claimable
                                  ? 'rgba(108,72,245,0.14)'
                                  : 'var(--bg-panel-2)',
                              color: claimed ? 'var(--up)' : claimable ? 'var(--brand-to)' : 'var(--text-tertiary)',
                            }}
                          >
                            {claimed ? <Check size={12} /> : <Gift size={12} />}
                          </span>
                          <button
                            type="button"
                            onClick={() => navigate(resolveNewbieTarget(task.id))}
                            className="min-w-0 flex-1 truncate text-start text-[12px]"
                            style={{ color: claimed ? 'var(--text-tertiary)' : 'var(--text-primary)' }}
                            title={name}
                          >
                            {name}
                          </button>
                          <span
                            className="tabular shrink-0 whitespace-nowrap text-[10.5px] font-medium"
                            style={{ color: claimed ? 'var(--text-tertiary)' : 'var(--brand-to)' }}
                          >
                            +{format(task.reward)}
                          </span>
                          {/* 操作列按最小宽度自适应：译文较长（如西语 Completar）时撑开，不再压到奖励金额上 */}
                          <span className="flex min-w-[54px] shrink-0 items-center justify-end">
                            {claimed ? (
                              <span className="flex items-center gap-0.5 whitespace-nowrap text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                                <Check size={10} />
                                {t('已领取')}
                              </span>
                            ) : claimable ? (
                              <button
                                type="button"
                                onClick={(event) => void claimNewbie(task.id, task.reward, claimOrigin(event))}
                                disabled={claiming === task.id}
                                className="btn-primary flex h-[26px] items-center justify-center whitespace-nowrap rounded-lg px-3 text-[10.5px]"
                              >
                                {claiming === task.id ? <Loader2 size={11} className="animate-spin" /> : t('领取')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => navigate(resolveNewbieTarget(task.id))}
                                className="btn-ghost h-[26px] whitespace-nowrap rounded-lg px-2.5 text-[10.5px]"
                              >
                                {t('去完成')}
                              </button>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      ) : !challenge || !challenge.enabled ? (
        <EmptyState title={t('挑战活动暂未开放')} hint={t('敬请期待更多挑战玩法')} />
      ) : !challenge.unlocked ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: 'var(--bg-panel-2)' }}>
            <Lock size={16} style={{ color: 'var(--text-tertiary)' }} />
          </span>
          <p className="text-[12px] font-medium">{t('完成首笔真实交易即可解锁')}</p>
          <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
            {t('解锁后参与周/月挑战，赢取最高 {amount} 奖励', { amount: format(challenge.rewardPool) })}
          </p>
          <button type="button" onClick={() => navigate('/trade')} className="btn-primary mt-1 h-8 px-4 text-[11.5px]">
            {t('去交易')}
          </button>
        </div>
      ) : (
        <>
          <div className="mt-3 rounded-2xl border px-3 py-2.5" style={HERO_STYLE}>
            <div className="flex items-center justify-between">
              <div className="flex rounded-lg p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
                {(['weekly', 'monthly'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setPeriod(item)}
                    className="rounded-md px-2 py-0.5 text-[10.5px]"
                    style={{
                      background: period === item ? 'var(--bg-panel)' : 'transparent',
                      color: period === item ? 'var(--text-primary)' : 'var(--text-tertiary)',
                    }}
                  >
                    {item === 'weekly' ? t('周挑战') : t('月挑战')}
                  </button>
                ))}
              </div>
              <span className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                <Timer size={10} />
                {t('{days} 天 {hours} 小时后重置', {
                  days: activeChallenge?.countdown.days ?? 0,
                  hours: activeChallenge?.countdown.hours ?? 0,
                })}
              </span>
            </div>
            <div className="mt-2 flex items-end justify-between">
              <div>
                <p className="tabular num-bonus text-[16px] font-semibold leading-6">
                  {format(activeChallenge?.claimedTotal ?? 0)}
                </p>
                <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                  {t('已领取')}
                </p>
              </div>
              <div className="text-end">
                <p className="tabular text-[16px] font-semibold leading-6">{format(challenge.rewardPool)}</p>
                <p className="flex items-center justify-end gap-1 text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                  <Sparkles size={9} />
                  {t('挑战奖池')}
                </p>
              </div>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--bg-panel-2)' }}>
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{ width: `${progress}%`, backgroundImage: 'linear-gradient(90deg, var(--brand-from), var(--brand-to))' }}
              />
            </div>
          </div>

          <div className="mt-2 flex-1 space-y-2 overflow-y-auto">
            {challengeTasks.map((task) => (
              <div
                key={task.id}
                className="rounded-xl border px-2.5 py-2"
                style={{
                  borderColor: task.status === 'claimable' ? 'var(--brand-to)' : 'var(--border-subtle)',
                  background: task.status === 'claimable' ? 'rgba(108,72,245,0.07)' : 'var(--bg-panel)',
                }}
              >
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium">{task.name}</span>
                  <span
                    className="tabular text-[10px]"
                    style={{ color: task.completed ? 'var(--up)' : 'var(--text-tertiary)' }}
                  >
                    {task.progress}/{task.target}
                  </span>
                  {task.status === 'claimed' ? (
                    <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                      {t('已领取')}
                    </span>
                  ) : task.status === 'claimable' ? (
                    <button
                      type="button"
                      onClick={(event) => void claimChallenge(task.id, task.reward, claimOrigin(event))}
                      disabled={claiming === task.id}
                      className="btn-primary flex h-6 items-center px-2 text-[10px]"
                    >
                      {claiming === task.id ? <Loader2 size={10} className="animate-spin" /> : t('领取')}
                    </button>
                  ) : (
                    <span className="tabular text-[10px] font-medium" style={{ color: 'var(--brand-to)' }}>
                      +{format(task.reward)}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full" style={{ background: 'var(--bg-panel-2)' }}>
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, (task.progress / Math.max(1, task.target)) * 100)}%`,
                      background: task.completed ? 'var(--up)' : 'var(--brand-to)',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {layer}
    </div>
  );
}

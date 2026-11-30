import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, DataTable, Modal, StatCard, StatusBadge } from '../../components/AdminUI';
import { InfoField, SectionCard } from './shared';
import { apiClient, extractData } from '../../utils/api';
import {
  inviteLevelRewards,
  inviteRebateStatusText,
  registerChannelText,
  type InviteWeekRecord,
  type MockInviteFriend,
  type MockUser,
} from '../../mock/userManagement';

const levelText = (level: number) => (level > 0 ? `L${level} 达成` : '未达成');
const levelTone = (level: number): 'slate' | 'blue' | 'violet' | 'green' =>
  level === 3 ? 'green' : level === 2 ? 'violet' : level === 1 ? 'blue' : 'slate';

const rewardStatusText: Record<MockInviteFriend['rewardStatus'], string> = {
  claimed: '已领取',
  unclaimed: '未领取',
  expired: '已失效',
};
const rewardStatusTone: Record<MockInviteFriend['rewardStatus'], 'green' | 'yellow' | 'slate'> = {
  claimed: 'green',
  unclaimed: 'yellow',
  expired: 'slate',
};

const weekStatusTone: Record<InviteWeekRecord['status'], 'slate' | 'yellow' | 'green'> = {
  unsettled: 'slate',
  pending_review: 'yellow',
  paid: 'green',
};

const fmtUsd = (value: number) => `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function InviteTab({ user }: { user: MockUser }) {
  const [friends, setFriends] = useState<MockInviteFriend[]>([]);
  const [loading, setLoading] = useState(true);
  const [rewardTab, setRewardTab] = useState<'invite' | 'trade'>('invite');
  const [detail, setDetail] = useState<MockInviteFriend | null>(null);
  // 深链定位：/users/:id?rewardTab=trade → 直达「交易奖励」分类（供交易返佣奖励页的明细跳转）
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (searchParams.get('rewardTab') === 'trade') {
      setRewardTab('trade');
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void fetchFriends();
    const timer = window.setInterval(() => {
      if (!document.hidden) void fetchFriends(true);
    }, 8000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const fetchFriends = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      // 目标接口：GET /admin/users/:id/invite-friends
      const response = await apiClient.get(`/admin/users/${user.id}/invite-friends`);
      const payload = extractData<MockInviteFriend[]>(response);
      setFriends(Array.isArray(payload) ? payload : []);
    } catch {
      // 接口异常时展示空态，绝不回退静态演示数据
      if (!silent) setFriends([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const stats = useMemo(() => {
    const claimedReward = friends.reduce(
      (sum, friend) => sum + friend.claimedLevels.reduce((s, level) => s + (inviteLevelRewards[level] ?? 0), 0),
      0,
    );
    const pendingReward = friends.reduce((sum, friend) => sum + (friend.claimableReward ?? 0), 0);
    const totalRebate = friends.reduce((sum, friend) => sum + friend.monthRebate, 0);
    const weekRebate = friends.reduce((sum, friend) => sum + friend.weekRebate, 0);
    return {
      total: friends.length,
      depositUsers: friends.filter((friend) => friend.totalDeposit > 0).length,
      tradeUsers: friends.filter((friend) => friend.hasRealTrade).length,
      claimedReward,
      pendingReward,
      totalRebate,
      weekRebate,
    };
  }, [friends]);

  const rewardTone = rewardTab === 'invite' ? 'blue' : 'cyan';

  /** 邀请归属：优先后端详情字段（inviterId/inviterName/invitedAt），回退演示数据 invitedBy */
  const inviter = user.inviterId
    ? { id: user.inviterId, name: user.inviterName ?? `用户${user.inviterId}`, boundAt: user.invitedAt ?? null }
    : user.invitedBy
      ? { id: user.invitedBy.inviterId, name: user.invitedBy.inviterNickname, boundAt: user.invitedBy.bindTime }
      : null;

  return (
    <div className="space-y-4">
      {/* 邀请关系总览：我的专属邀请码 + 邀请归属 + 已邀请人数 */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-md border border-slate-200 bg-white px-4 py-3 text-sm">
        <span className="font-semibold text-slate-950">邀请关系</span>
        <span className="text-slate-500">
          我的邀请码：
          <span className="font-mono font-semibold text-slate-900">{user.ownInviteCode || '-'}</span>
        </span>
        {inviter ? (
          <span className="text-slate-500">
            邀请人：
            <Link to={`/users/${inviter.id}`} className="font-medium text-blue-700 hover:underline">
              {inviter.name}（UID {inviter.id}）
            </Link>
          </span>
        ) : (
          <span className="text-slate-500">自然注册（无邀请人）</span>
        )}
        {inviter?.boundAt && <span className="text-slate-500">绑定时间：{inviter.boundAt}</span>}
        <span className="text-slate-500">已邀请好友：{(user.inviteeCount ?? stats.total).toLocaleString()} 人</span>
      </div>

      <div className="flex gap-1 rounded-md border border-slate-200 bg-white p-1">
        {(
          [
            { key: 'invite', label: '邀请奖励' },
            { key: 'trade', label: '交易奖励' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            onClick={() => setRewardTab(tab.key)}
            className={`rounded px-4 py-1.5 text-sm font-medium transition ${
              rewardTab === tab.key ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {rewardTab === 'invite' ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <StatCard label="邀请用户" value={stats.total.toLocaleString()} tone="blue" />
          <StatCard label="入金用户（邀请）" value={stats.depositUsers.toLocaleString()} tone="cyan" />
          <StatCard label="已领取奖励（邀请）" value={fmtUsd(stats.claimedReward)} tone="green" />
          <StatCard label="待领取奖励（邀请）" value={fmtUsd(stats.pendingReward)} tone="yellow" />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
          <StatCard label="交易用户（邀请）" value={stats.tradeUsers.toLocaleString()} tone="cyan" />
          <StatCard label="累计返佣" value={fmtUsd(stats.totalRebate)} tone="green" />
          <StatCard label="本周返佣" value={fmtUsd(stats.weekRebate)} tone="blue" />
          <StatCard label="本月返佣" value={fmtUsd(stats.totalRebate)} tone="violet" />
          <StatCard label="返佣比例" value="15%" tone={rewardTone as 'cyan'} />
        </div>
      )}

      <SectionCard title={rewardTab === 'invite' ? '邀请奖励明细' : '交易奖励（返佣）明细'}>
        <DataTable
          loading={loading}
          rows={friends}
          rowKey={(row) => row.id}
          emptyText="该用户暂无邀请好友记录"
          columns={
            rewardTab === 'invite'
              ? [
                  {
                    key: 'friend',
                    title: '好友（点击跳转详情）',
                    frozen: 'left',
                    render: (friend) => (
                      <Link to={`/users/${friend.friendId}`} className="block hover:underline">
                        <div className="font-medium text-blue-700 hover:text-blue-800">{friend.friendNickname}</div>
                        <div className="text-xs text-slate-500">
                          UID {friend.friendId} · {registerChannelText[friend.registerChannel]}
                        </div>
                      </Link>
                    ),
                  },
                  {
                    key: 'level',
                    title: '等级状态',
                    render: (friend) => (
                      <div className="flex flex-col gap-1">
                        <StatusBadge tone={levelTone(friend.level)}>{levelText(friend.level)}</StatusBadge>
                        {!friend.inviteValid && <StatusBadge tone="red">归因已过期</StatusBadge>}
                      </div>
                    ),
                  },
                  {
                    key: 'rewardAmount',
                    title: '已获得奖励额度',
                    render: (friend) => {
                      const claimed = friend.claimedLevels.reduce(
                        (sum, level) => sum + (inviteLevelRewards[level] ?? 0),
                        0,
                      );
                      return claimed > 0 ? (
                        <span className="font-medium text-emerald-700">{fmtUsd(claimed)}</span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      );
                    },
                  },
                  {
                    key: 'rewardStatus',
                    title: '奖励状态',
                    render: (friend) => (
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge tone={rewardStatusTone[friend.rewardStatus]}>
                          {rewardStatusText[friend.rewardStatus]}
                        </StatusBadge>
                        {friend.rewardStatus === 'unclaimed' && friend.claimableReward != null && (
                          <span className="text-xs text-slate-500">可领 {fmtUsd(friend.claimableReward)}</span>
                        )}
                        {friend.rewardStatus === 'expired' && friend.expiredReward > 0 && (
                          <span className="text-xs text-slate-500">失效 {fmtUsd(friend.expiredReward)}</span>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: 'condition',
                    title: '达成条件',
                    render: (friend) => {
                      const nextLevel = friend.level + 1;
                      if (nextLevel > 3) return <span className="text-xs text-slate-400">已达最高档</span>;
                      return (
                        <div className="text-xs">
                          <div className="text-slate-700">{friend.levelConditions[nextLevel - 1]}</div>
                          {friend.level > 0 && (
                            <div className="mt-0.5 text-slate-400">
                              已达成：{friend.levelConditions.slice(0, friend.level).join('；')}
                            </div>
                          )}
                        </div>
                      );
                    },
                  },
                  { key: 'registerTime', title: '注册时间', render: (friend) => friend.registerTime },
                  { key: 'attributedTime', title: '归因时间（首次点击）', render: (friend) => friend.attributedTime },
                  {
                    key: 'action',
                    title: '操作',
                    frozen: 'right',
                    render: (friend) => (
                      <div className="flex gap-1">
                        <Button className="h-8 px-2 text-xs" onClick={() => setDetail(friend)}>
                          明细
                        </Button>
                        <Link
                          to={`/users/${friend.friendId}`}
                          className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 transition hover:bg-slate-50"
                        >
                          查看好友
                        </Link>
                      </div>
                    ),
                  },
                ]
              : [
                  {
                    key: 'friend',
                    title: '好友（点击跳转详情）',
                    frozen: 'left',
                    render: (friend) => (
                      <Link to={`/users/${friend.friendId}`} className="block hover:underline">
                        <div className="font-medium text-blue-700 hover:text-blue-800">{friend.friendNickname}</div>
                        <div className="text-xs text-slate-500">UID {friend.friendId}</div>
                      </Link>
                    ),
                  },
                  {
                    key: 'netDeposit',
                    title: '净入金',
                    render: (friend) => fmtUsd(friend.netDeposit),
                  },
                  {
                    key: 'totalDeposit',
                    title: '累计入金',
                    render: (friend) => fmtUsd(friend.totalDeposit),
                  },
                  {
                    key: 'totalWithdrawal',
                    title: '累计出金',
                    render: (friend) => fmtUsd(friend.totalWithdrawal),
                  },
                  {
                    key: 'totalProfitLoss',
                    title: '累计总盈亏（订单层面，含赠金出资）',
                    render: (friend) => (
                      <span className={friend.totalProfitLoss >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                        {friend.totalProfitLoss >= 0 ? '+' : '-'}
                        {fmtUsd(Math.abs(friend.totalProfitLoss))}
                      </span>
                    ),
                  },
                  {
                    key: 'customerLoss',
                    title: '累计真实客损（真实出资部分扣减，去除赠金）',
                    render: (friend) => (friend.customerLoss > 0 ? fmtUsd(friend.customerLoss) : '-'),
                  },
                  {
                    key: 'weekRebate',
                    title: '本周返佣额度',
                    render: (friend) => (friend.weekRebate > 0 ? fmtUsd(friend.weekRebate) : '-'),
                  },
                  {
                    key: 'monthRebate',
                    title: '本月返佣额度',
                    render: (friend) => (friend.monthRebate > 0 ? fmtUsd(friend.monthRebate) : '-'),
                  },
                  {
                    key: 'action',
                    title: '操作',
                    frozen: 'right',
                    render: (friend) => (
                      <div className="flex gap-1">
                        <Button
                          className="h-8 px-2 text-xs"
                          onClick={() => setDetail(friend)}
                          disabled={friend.weeklyRecords.length === 0}
                        >
                          明细
                        </Button>
                        <Link
                          to={`/users/${friend.friendId}`}
                          className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 transition hover:bg-slate-50"
                        >
                          查看好友
                        </Link>
                      </div>
                    ),
                  },
                ]
          }
        />
      </SectionCard>

      <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-500">
        <p>
          邀请奖励口径：档位条件与 APP 邀请活动一致——L1：单笔入金 ≥ 50 USD 且有效交易 ≥ 5 笔（奖励 5 USD）；L2：单笔入金 ≥ 200 USD
          且有效交易 ≥ 30 笔（奖励 25 USD）；L3：单笔入金 ≥ 500 USD 且有效交易 ≥ 100 笔（奖励 80 USD）。
          直接达成 L3 一生只领取最高档 80 USD，不逐档补发；从 L1 逐步升级达成可叠加拿取；更高档达成后未领取的低档奖励作废；
          各档领取有效期为自达成日起 1 年（非自然年），超期未领自动作废；奖励不自动发放，须邀请人手动领取，每日结算到账。
        </p>
        <p className="mt-1.5">
          交易奖励口径：返佣 = 好友已平仓订单的真实客损（亏损中真实出资扣减部分，去除赠金出资；盈利单按出资比例负向计提抵减）× 15%。
          「累计总盈亏」为订单层面盈亏（开仓出资含赠金）；「累计真实客损」仅统计真实出资部分的扣减。
          返佣逐笔计提、按周（周一为起点，UTC）汇总净额，T+7 个工作日（美国节假日日历）财务审核后于周一发放上周净额；
          当周净客损为 0 或负值时不产生返佣；每名好友累计返佣上限 1,000 USD / 自然年（按订单日归属）。
        </p>
      </div>

      {detail && rewardTab === 'invite' && (
        <Modal title={`邀请奖励明细 I${detail.id}`} onClose={() => setDetail(null)} widthClass="max-w-md">
          <div className="divide-y divide-slate-100">
            <InfoField label="邀请人" value={`${user.nickname}（UID ${user.id}）`} />
            <InfoField label="好友" value={`${detail.friendNickname}（UID ${detail.friendId}）`} />
            <InfoField label="归因时间（首次点击链接）" value={detail.attributedTime} />
            <InfoField label="好友注册时间" value={detail.registerTime} />
            <InfoField label="注册方式" value={registerChannelText[detail.registerChannel]} />
            <InfoField
              label="归因状态"
              value={detail.inviteValid ? '有效期内' : '已过期（超 10 年）'}
              tone={detail.inviteValid ? undefined : 'danger'}
            />
            <InfoField label="当前达成档位" value={levelText(detail.level)} />
            <InfoField label="达成条件" value={detail.levelConditions.join('；')} />
            <InfoField
              label="已领取奖励"
              value={
                detail.claimedLevels.length > 0
                  ? detail.claimedLevels
                      .map((level) => `L${level}（${fmtUsd(inviteLevelRewards[level] ?? 0)}）`)
                      .join(' + ')
                  : '未领取'
              }
            />
            <InfoField
              label="奖励状态"
              value={
                detail.rewardStatus === 'unclaimed'
                  ? detail.claimableReward != null
                    ? `未领取（可领 ${fmtUsd(detail.claimableReward)}）`
                    : '未领取（暂无已达成且可领的档位）'
                  : detail.rewardStatus === 'expired'
                    ? `已失效（失效金额 ${fmtUsd(detail.expiredReward)}）`
                    : '已领取'
              }
              tone={detail.rewardStatus === 'claimed' ? 'success' : detail.rewardStatus === 'expired' ? 'danger' : undefined}
            />
            <InfoField
              label="好友累计净入金"
              value={fmtUsd(detail.netDeposit)}
            />
          </div>
        </Modal>
      )}

      {detail && rewardTab === 'trade' && (
        <Modal
          title={`交易返佣明细 I${detail.id} · ${detail.friendNickname}`}
          onClose={() => setDetail(null)}
          widthClass="max-w-3xl"
        >
          <div className="mb-3 grid gap-2 sm:grid-cols-3">
            <div className="rounded-md border border-slate-200 p-2.5">
              <div className="text-xs text-slate-500">累计真实客损（去除赠金）</div>
              <div className="text-sm font-semibold text-rose-700">{fmtUsd(detail.customerLoss)}</div>
            </div>
            <div className="rounded-md border border-slate-200 p-2.5">
              <div className="text-xs text-slate-500">本月返佣（15%）</div>
              <div className="text-sm font-semibold text-emerald-700">{fmtUsd(detail.monthRebate)}</div>
            </div>
            <div className="rounded-md border border-slate-200 p-2.5">
              <div className="text-xs text-slate-500">累计总盈亏（订单层面，含赠金出资）</div>
              <div className={`text-sm font-semibold ${detail.totalProfitLoss >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {detail.totalProfitLoss >= 0 ? '+' : '-'}
                {fmtUsd(Math.abs(detail.totalProfitLoss))}
              </div>
            </div>
          </div>
          <DataTable
            rows={detail.weeklyRecords}
            rowKey={(row) => row.weekLabel}
            emptyText="暂无周结算记录"
            columns={[
              { key: 'weekLabel', title: '周区间', render: (row) => <span className="font-medium text-slate-950">{row.weekLabel}</span> },
              { key: 'orderCount', title: '真实交易笔数', render: (row) => row.orderCount.toLocaleString() },
              {
                key: 'customerLoss',
                title: '真实客损（去除赠金）',
                render: (row) => (row.customerLoss > 0 ? <span className="text-rose-700">{fmtUsd(row.customerLoss)}</span> : '-'),
              },
              {
                key: 'rebate',
                title: '返佣额度（15%）',
                render: (row) => (row.rebate > 0 ? <span className="font-medium text-emerald-700">{fmtUsd(row.rebate)}</span> : '-'),
              },
              {
                key: 'status',
                title: '结算状态',
                render: (row) => (
                  <StatusBadge tone={weekStatusTone[row.status]}>{inviteRebateStatusText[row.status]}</StatusBadge>
                ),
              },
            ]}
          />
          <p className="mt-3 text-xs leading-5 text-slate-400">
            结算规则：开仓出资按账户资金构成等比例拆分真实资金与赠金，好友订单盈亏为订单层面口径（含赠金出资）；
            返佣仅按亏损单中真实出资扣减部分正向计提，盈利单按出资比例负向计提抵减（去除赠金部分）；
            逐笔计提后按周（周一为起点，UTC）汇总净额生成结算单，T+7 个工作日（美国节假日日历）财务审核，
            审核通过后于周一发放上周净额至邀请人账户；当周净客损为 0 或负值时不产生返佣。
          </p>
        </Modal>
      )}
    </div>
  );
}

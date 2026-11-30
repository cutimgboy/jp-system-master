import { useEffect, useMemo, useState } from 'react';
import { Button, DataTable, InfoTip, Modal, StatusBadge } from '../../components/AdminUI';
import { InfoField, SectionCard } from './shared';
import { apiClient, extractData } from '../../utils/api';
import {
  bonusClaimStateText,
  bonusClaimStateTone,
  bonusEntryTypeText,
  bonusSourceText,
  formatLocalApprox,
  formatUsdPrimary,
  type BonusEntryType,
  type BonusSource,
  type MockBonusFlow,
  type MockUser,
} from '../../mock/userManagement';

/** 金额：USD 主行 + 用户本币换算行（与资产详情口径一致） */
function BonusAmount({ vnd, nationality, signed, negative }: { vnd: number; nationality?: string | null; signed?: boolean; negative?: boolean }) {
  const local = formatLocalApprox(vnd, nationality);
  return (
    <div>
      <div className={negative ? 'text-rose-700' : signed ? 'text-emerald-700' : undefined}>
        {negative ? '-' : signed ? '+' : ''}
        {formatUsdPrimary(vnd)}
      </div>
      {local && <div className="text-xs text-slate-500">≈ {local.replace(/^≈ /, '')}</div>}
    </div>
  );
}

const typeFilters: Array<{ label: string; value: BonusEntryType | 'all' }> = [
  { label: '全部类型', value: 'all' },
  { label: '新增', value: 'grant' },
  { label: '扣除', value: 'deduct' },
];

const sourceFilters: Array<{ label: string; value: BonusSource | 'all' }> = [
  { label: '全部来源', value: 'all' },
  { label: '活动发放', value: 'activity' },
  { label: '任务奖励', value: 'task' },
  { label: '邀请奖励', value: 'invite' },
  { label: '人工发放', value: 'manual' },
  { label: '交易扣除', value: 'trade_deduct' },
  { label: '人工扣除', value: 'manual_deduct' },
];

function SummaryCard({ label, value, nationality, info }: { label: string; value: number; nationality?: string | null; info?: string }) {
  const local = formatLocalApprox(value, nationality);
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3">
      <div className="mb-1.5 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
        {label}
        {info && <InfoTip text={info} />}
      </div>
      <div className="text-base font-semibold text-slate-950">{formatUsdPrimary(value)}</div>
      {local && <div className="mt-0.5 text-xs text-slate-500">{local}</div>}
    </div>
  );
}

function claimStateCell(item: MockBonusFlow) {
  if (item.entryType !== 'grant') {
    return <span className="text-xs text-slate-400">—</span>;
  }
  // claimState 为 null 的发放记录（活动奖励发放/解锁/降级）均已计入赠金余额口径
  if (!item.claimState) {
    return <StatusBadge tone="green">已入账</StatusBadge>;
  }
  return (
    <div>
      <StatusBadge tone={bonusClaimStateTone[item.claimState]}>{bonusClaimStateText[item.claimState]}</StatusBadge>
      {item.claimState === 'claimable' && item.claimDeadline && (
        <div className="mt-0.5 text-xs text-slate-500">截止 {item.claimDeadline}</div>
      )}
      {item.claimState === 'claimable' && !item.claimDeadline && (
        <div className="mt-0.5 text-xs text-slate-400">未入账，不计入赠金余额</div>
      )}
    </div>
  );
}

export function BonusTab({ user }: { user: MockUser }) {
  const [records, setRecords] = useState<MockBonusFlow[]>([]);
  const [pendingClaim, setPendingClaim] = useState(0);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<BonusEntryType | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<BonusSource | 'all'>('all');
  const [detail, setDetail] = useState<MockBonusFlow | null>(null);

  useEffect(() => {
    void fetchRecords();
    // 赠金发放/解锁/扣减后自动同步（页面隐藏时暂停），与主资产卡轮询节奏一致
    const timer = window.setInterval(() => {
      if (!document.hidden) void fetchRecords(true);
    }, 8000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const fetchRecords = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      // 目标接口：GET /admin/users/:id/bonus-records → { records, pendingClaim }
      const response = await apiClient.get(`/admin/users/${user.id}/bonus-records`);
      const payload = extractData<{ records?: MockBonusFlow[]; pendingClaim?: number }>(response);
      setRecords(Array.isArray(payload?.records) ? payload.records : []);
      setPendingClaim(Number(payload?.pendingClaim) || 0);
    } catch {
      // 接口异常时展示空态，绝不回退静态演示数据
      if (!silent) {
        setRecords([]);
        setPendingClaim(0);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const nationality = user.profile.nationality;
  const summary = useMemo(() => {
    // 与后端「已入账」口径一致（bonus.service.ts listRecords creditedOnly）：
    // claimState=credited 的发放 + claimState 为 NULL 的活动/邀请直发（资金已进入待解锁口径）；
    // 解锁/退回留痕（refType=admin，claimState=NULL）不参与求和，避免重复计数
    // （留痕记录的 source 会继承原发放来源如 activity，必须用 refType 排除）
    const credited = records.filter(
      (item) =>
        item.entryType === 'grant' &&
        item.refType !== 'admin' &&
        (item.claimState === 'credited' ||
          (!item.claimState && (item.source === 'activity' || item.source === 'invite'))),
    );
    const claimable = records.filter((item) => item.entryType === 'grant' && item.claimState === 'claimable');
    const expired = records.filter((item) => item.entryType === 'grant' && item.claimState === 'expired');
    const deducts = records.filter((item) => item.entryType === 'deduct');
    return {
      credited: credited.reduce((sum, item) => sum + item.amount, 0) - deducts.reduce((sum, item) => sum + item.amount, 0),
      // 台账中待领取（人工发放等）+ 任务已达成未领取（newbie_task_claims.claimable，台账尚未写入）
      claimable: claimable.reduce((sum, item) => sum + item.amount, 0) + pendingClaim,
      grant: credited.reduce((sum, item) => sum + item.amount, 0),
      deduct: deducts.reduce((sum, item) => sum + item.amount, 0),
      expired: expired.reduce((sum, item) => sum + item.amount, 0),
    };
  }, [records, pendingClaim]);

  const filtered = useMemo(
    () =>
      [...records]
        // 解锁/退回留痕（refType=admin）仅为审计用途，列表不展示
        .filter((item) => item.refType !== 'admin')
        .filter((item) => {
          if (typeFilter !== 'all' && item.entryType !== typeFilter) return false;
          if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
          return true;
        })
        .sort((a, b) => (a.createTime < b.createTime ? 1 : -1)),
    [records, typeFilter, sourceFilter],
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <SummaryCard label="已入账赠金" value={summary.credited} nationality={nationality} info="已实际入账的赠金净额 = 累计发放（含领取确认与活动直发）− 累计扣减。与赠金余额口径一致。" />
        <SummaryCard label="待领取赠金" value={summary.claimable} nationality={nationality} info="活动/任务已达成、但用户尚未在 APP 端点击领取的赠金。用户领取后转入待解锁，超时未领取会过期作废。" />
        <SummaryCard label="累计发放赠金" value={summary.grant} nationality={nationality} info="历史上所有已入账的赠金发放合计（不含过期未领取部分），含活动奖励（新手启航/每月打卡/交易进阶挑战）、人工发放等来源。注：邀请奖励已改为现金直发真实余额，不再计入赠金台账（历史记录保留）。" />
        <SummaryCard label="累计扣减赠金" value={summary.deduct} nationality={nationality} info="历史上所有赠金扣减合计：含赠金出资订单交易亏损产生的扣减与后台人工扣减，仅影响赠金余额，不涉及真实资金。" />
      </div>

      <SectionCard
        title="赠金明细记录"
        extra={
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as BonusEntryType | 'all')}
            >
              {typeFilters.map((item) => (
                <option key={String(item.value)} value={item.value}>{item.label}</option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
              value={sourceFilter}
              onChange={(event) => setSourceFilter(event.target.value as BonusSource | 'all')}
            >
              {sourceFilters.map((item) => (
                <option key={String(item.value)} value={item.value}>{item.label}</option>
              ))}
            </select>
            <Button className="h-9 px-3" onClick={() => void fetchRecords()} disabled={loading}>
              刷新
            </Button>
          </div>
        }
      >
        <DataTable
          loading={loading}
          rows={filtered}
          rowKey={(row) => row.id}
          emptyText="暂无赠金记录"
          columns={[
            { key: 'id', title: '记录号', frozen: 'left', render: (item) => `B${item.id}` },
            {
              key: 'entryType',
              title: '状态',
              render: (item) => (
                <StatusBadge tone={item.entryType === 'grant' ? 'green' : 'red'}>
                  {bonusEntryTypeText[item.entryType]}
                </StatusBadge>
              ),
            },
            {
              key: 'source',
              title: '来源',
              render: (item) => (
                <StatusBadge tone={item.entryType === 'grant' ? 'violet' : 'slate'}>
                  {bonusSourceText[item.source]}
                </StatusBadge>
              ),
            },
            {
              key: 'amount',
              title: '金额',
              render: (item) => (
                <BonusAmount vnd={item.amount} nationality={nationality} signed={item.entryType === 'grant'} negative={item.entryType === 'deduct'} />
              ),
            },
            {
              key: 'balanceAfter',
              title: '变动后赠金余额',
              render: (item) => <BonusAmount vnd={item.balanceAfter} nationality={nationality} />,
            },
            { key: 'claimState', title: '领取状态', render: claimStateCell },
            { key: 'ref', title: '关联对象', render: (item) => `${item.refType.toUpperCase()}-${item.refId}` },
            { key: 'remark', title: '备注', render: (item) => <span className="text-xs text-slate-600">{item.remark}</span> },
            { key: 'time', title: '时间', render: (item) => item.createTime },
            {
              key: 'action',
              title: '操作',
              frozen: 'right',
              render: (item) => (
                <Button className="h-8 px-2 text-xs" onClick={() => setDetail(item)}>
                  明细
                </Button>
              ),
            },
          ]}
        />
      </SectionCard>

      {detail && (
        <Modal title={`赠金明细 B${detail.id}`} onClose={() => setDetail(null)} widthClass="max-w-md">
          <div className="divide-y divide-slate-100">
            <InfoField label="状态" value={bonusEntryTypeText[detail.entryType]} tone={detail.entryType === 'grant' ? 'success' : 'danger'} />
            <InfoField label="来源" value={bonusSourceText[detail.source]} />
            <InfoField
              label="金额"
              value={<BonusAmount vnd={detail.amount} nationality={nationality} signed={detail.entryType === 'grant'} negative={detail.entryType === 'deduct'} />}
            />
            <InfoField label="变动后赠金余额" value={<BonusAmount vnd={detail.balanceAfter} nationality={nationality} />} />
            <InfoField
              label="领取状态"
              value={
                detail.entryType === 'grant' && detail.claimState ? (
                  <div>
                    <div>{bonusClaimStateText[detail.claimState]}</div>
                    {detail.claimState === 'claimable' && detail.claimDeadline && (
                      <div className="text-xs font-normal text-slate-500">领取截止：{detail.claimDeadline}</div>
                    )}
                    {detail.claimState === 'claimable' && (
                      <div className="text-xs font-normal text-slate-500">未入账，不计入赠金余额</div>
                    )}
                  </div>
                ) : (
                  '不适用'
                )
              }
            />
            <InfoField label="关联对象" value={`${detail.refType.toUpperCase()}-${detail.refId}`} />
            <InfoField label="操作人" value={detail.operatorId ? `管理员 ${detail.operatorId}` : '系统'} />
            <InfoField label="备注" value={detail.remark || '-'} />
            <InfoField label="时间" value={detail.createTime} />
          </div>
        </Modal>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Modal } from '../../components/AdminUI';
import { Button, DataTable, StatusBadge } from '../../components/AdminUI';
import { exportCsv } from '../../utils/exportCsv';
import { apiClient, extractData, isSuccessResponse } from '../../utils/api';
import { InfoField, SectionCard } from './shared';
import {
  formatLocalApprox,
  formatUsdPrimary,
  fundBizTypeText,
  fundBizTypeTone,
  type FundBizType,
  type MockFundFlow,
  type MockUser,
} from '../../mock/userManagement';

const bizTypeFilters: Array<{ label: string; value: FundBizType | 'all' }> = [
  { label: '全部类型', value: 'all' },
  { label: '入金', value: 'deposit' },
  { label: '出金', value: 'withdraw' },
  { label: '交易盈亏', value: 'profit' },
  { label: '返佣', value: 'rebate' },
  { label: '活动奖励', value: 'activity_reward' },
  { label: '人工调账', value: 'adjust' },
  { label: '条件单冻结', value: 'conditional_freeze' },
];

const bizTypeGroups: Partial<Record<FundBizType, FundBizType | 'all'>> = {
  deposit: 'deposit',
  deposit_makeup: 'deposit',
  deposit_refund: 'deposit',
  deposit_chargeback: 'deposit',
  withdraw: 'withdraw',
  withdrawal_apply: 'withdraw',
  profit: 'profit',
  loss: 'profit',
  rebate: 'rebate',
  activity_reward: 'activity_reward',
  bonus: 'activity_reward',
  adjust: 'adjust',
  conditional_freeze: 'conditional_freeze',
};

const statusMeta: Record<number, { text: string; tone: 'yellow' | 'green' | 'red' }> = {
  0: { text: '处理中', tone: 'yellow' },
  1: { text: '成功', tone: 'green' },
  2: { text: '失败', tone: 'red' },
};

export function FundFlowTab({ user }: { user: MockUser }) {
  const [flows, setFlows] = useState<MockFundFlow[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<FundBizType | 'all'>('all');
  // 账户分类 Tab：真实 / 模拟分开展示资金历史，不再混排（默认真实账户）
  const [accountTab, setAccountTab] = useState<'real' | 'demo'>('real');
  const [detail, setDetail] = useState<MockFundFlow | null>(null);

  useEffect(() => {
    void fetchFlows();
    // 订单/出入金结算后自动同步（页面隐藏时暂停），与主资产卡轮询节奏一致
    const timer = window.setInterval(() => {
      if (!document.hidden) void fetchFlows(true);
    }, 8000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const fetchFlows = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      // 目标接口：GET /admin/users/:id/flows
      const response = await apiClient.get(`/admin/users/${user.id}/flows`);
      if (!isSuccessResponse(response)) throw new Error('接口返回失败');
      const records = extractData<MockFundFlow[]>(response);
      setFlows(Array.isArray(records) ? records : []);
    } catch {
      // 接口异常时展示空态，绝不回退静态演示数据（避免误展示其他用户的流水）
      if (!silent) setFlows([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const filtered = useMemo(
    () =>
      flows.filter((flow) => {
        if (flow.accountType !== accountTab) return false;
        if (typeFilter !== 'all' && bizTypeGroups[flow.bizType] !== typeFilter) return false;
        return true;
      }),
    [flows, typeFilter, accountTab],
  );

  return (
    <div className="space-y-4">
      <SectionCard
        title="资金流水"
        extra={
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as FundBizType | 'all')}
            >
              {bizTypeFilters.map((item) => (
                <option key={String(item.value)} value={item.value}>{item.label}</option>
              ))}
            </select>
            <Button
              className="h-9"
              disabled={!filtered.length}
              onClick={() => {
                exportCsv(
                  `资金流水_UID${user.id}_${new Date().toISOString().slice(0, 10)}`,
                  ['流水号', '账户', '类型', '方向', '金额(USD)', '手续费(USD)', '实际到账(USD)', '变动后余额(USD)', '关联单号', '状态', '时间'],
                  filtered.map((flow) => [
                    `F${flow.id}`,
                    flow.accountType === 'real' ? '真实' : '模拟',
                    fundBizTypeText[flow.bizType],
                    flow.direction === 'in' ? '收入' : '支出',
                    Number(flow.amount.toFixed(2)),
                    flow.feeUsd != null ? Number(flow.feeUsd.toFixed(2)) : '-',
                    flow.actualAmountUsd != null ? Number(flow.actualAmountUsd.toFixed(2)) : '-',
                    Number(flow.balanceAfter.toFixed(2)),
                    `${flow.refType.toUpperCase()}-${flow.refId}`,
                    statusMeta[flow.status].text,
                    flow.createTime,
                  ]),
                );
              }}
            >
              <Download className="h-4 w-4" />
              导出 CSV
            </Button>
          </div>
        }
      >
        {/* 账户分类 Tab：真实 / 模拟资金历史分开列表 */}
        <div className="flex flex-wrap gap-1 border-b border-slate-200 px-3">
          {([
            { key: 'real' as const, label: '真实账户' },
            { key: 'demo' as const, label: '模拟账户' },
          ]).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setAccountTab(tab.key)}
              className={`rounded-t-md border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                accountTab === tab.key
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
              <span className="ml-1.5 text-xs text-slate-400">
                {flows.filter((flow) => flow.accountType === tab.key).length}
              </span>
            </button>
          ))}
        </div>
        <DataTable
          loading={loading}
          rows={filtered}
          rowKey={(row) => row.id}
          emptyText="暂无资金流水"
          columns={[
            { key: 'id', title: '流水号', frozen: 'left', render: (flow) => flow.flowNo ?? `F${flow.id}` },
            {
              key: 'bizType',
              title: '类型',
              render: (flow) => (
                <StatusBadge tone={fundBizTypeTone[flow.bizType]}>{fundBizTypeText[flow.bizType]}</StatusBadge>
              ),
            },
            {
              key: 'amount',
              title: '金额（USD）',
              render: (flow) => {
                const local = formatLocalApprox(flow.amount, user.profile.nationality);
                return (
                  <div>
                    <div className={flow.direction === 'in' ? 'font-medium text-emerald-700' : 'font-medium text-rose-700'}>
                      {flow.direction === 'in' ? '+' : '-'}
                      {formatUsdPrimary(flow.amount)}
                    </div>
                    {local && <div className="text-xs text-slate-500">{local}</div>}
                  </div>
                );
              },
            },
            {
              key: 'feeUsd',
              title: '手续费（USD）',
              render: (flow) =>
                flow.feeUsd != null ? (
                  <span className="font-mono text-xs text-slate-700">{formatUsdPrimary(flow.feeUsd)}</span>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                ),
            },
            {
              key: 'actualAmountUsd',
              title: '实际到账（USD）',
              render: (flow) =>
                flow.actualAmountUsd != null ? (
                  <div className="text-slate-800">{formatUsdPrimary(flow.actualAmountUsd)}</div>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                ),
            },
            {
              key: 'balanceAfter',
              title: '变动后余额',
              render: (flow) => {
                const local = formatLocalApprox(flow.balanceAfter, user.profile.nationality);
                return (
                  <div>
                    <div className="text-slate-800">{formatUsdPrimary(flow.balanceAfter)}</div>
                    {local && <div className="text-xs text-slate-500">{local}</div>}
                  </div>
                );
              },
            },
            {
              key: 'ref',
              title: '关联单号',
              render: (flow) => (
                <div>
                  <div className="font-mono text-xs">{`${flow.refType.toUpperCase()}-${flow.refId}`}</div>
                  {/* 入金展示 Visa 收单网关流水，出金展示 OCT 原路退回流水 */}
                  {flow.channelRef && (
                    <div className="text-xs text-slate-400">
                      {flow.bizType === 'deposit' ? 'Visa 收单' : 'OCT 原路退回'} · {flow.channelRef}
                    </div>
                  )}
                </div>
              ),
            },
            {
              key: 'status',
              title: '状态',
              render: (flow) => {
                // 条件单冻结/解冻：0=冻结中（资金占用），1=已解冻（撤单/过期/失败），备注区分是否已触发
                const meta =
                  flow.bizType === 'conditional_freeze'
                    ? flow.status === 0
                      ? { text: '冻结中', tone: 'yellow' as const }
                      : { text: '已解冻', tone: 'green' as const }
                    : statusMeta[flow.status];
                return <StatusBadge tone={meta.tone}>{meta.text}</StatusBadge>;
              },
            },
            { key: 'createTime', title: '时间', render: (flow) => flow.createTime },
            {
              key: 'action',
              title: '操作',
              frozen: 'right',
              render: (flow) => (
                <Button className="h-8 px-2 text-xs" onClick={() => setDetail(flow)}>
                  明细
                </Button>
              ),
            },
          ]}
        />
      </SectionCard>

      {detail && (
        <Modal title={`流水明细 ${detail.flowNo ?? `F${detail.id}`}`} onClose={() => setDetail(null)} widthClass="max-w-md">
          <div className="divide-y divide-slate-100">
            <InfoField label="账户类型" value={detail.accountType === 'real' ? '真实账户' : '模拟账户'} />
            <InfoField label="业务类型" value={fundBizTypeText[detail.bizType]} />
            <InfoField
              label="金额（USD）"
              value={
                <div>
                  <div>
                    {detail.direction === 'in' ? '+' : '-'}
                    {formatUsdPrimary(detail.amount)}
                  </div>
                  {formatLocalApprox(detail.amount, user.profile.nationality) && (
                    <div className="text-xs font-normal text-slate-500">
                      {formatLocalApprox(detail.amount, user.profile.nationality)}
                    </div>
                  )}
                </div>
              }
              tone={detail.direction === 'in' ? 'success' : 'danger'}
            />
            {detail.feeUsd != null && (
              <InfoField label="手续费（USD）" value={formatUsdPrimary(detail.feeUsd)} />
            )}
            {detail.actualAmountUsd != null && (
              <InfoField
                label={detail.bizType === 'withdraw' ? '实际打款金额（USD）' : '实际到账金额（USD）'}
                value={formatUsdPrimary(detail.actualAmountUsd)}
              />
            )}
            <InfoField label="变动前余额" value={formatUsdPrimary(detail.balanceBefore)} />
            <InfoField label="变动后余额" value={formatUsdPrimary(detail.balanceAfter)} />
            <InfoField label="关联对象" value={`${detail.refType.toUpperCase()}-${detail.refId}`} />
            {/* 入金展示 Visa 收单网关流水，出金展示 OCT 原路退回流水 */}
            {detail.channelRef && (
              <InfoField
                label="渠道流水号"
                value={`${detail.bizType === 'deposit' ? 'Visa 收单' : 'OCT 原路退回'} · ${detail.channelRef}`}
              />
            )}
            <InfoField label="操作人" value={detail.operatorId ? `管理员 ${detail.operatorId}` : '系统'} />
            <InfoField label="备注" value={detail.remark || '-'} />
            <InfoField label="时间" value={detail.createTime} />
          </div>
        </Modal>
      )}
    </div>
  );
}

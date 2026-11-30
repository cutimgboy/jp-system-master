import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, DataTable, StatusBadge } from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData } from '../../utils/api';
import { InfoField, SectionCard } from '../user-management/shared';
import {
  newbieCategoryText,
  rewardRecordStatusText,
  type CampaignConfig,
  type CampaignKey,
  type CampaignRewardRecord,
} from '../../mock/operations';

/** 区块分类 Tab（任务配置 / 参与人员 / 奖励明细等切换） */
export function SectionTabs<K extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ key: K; label: string }>;
  active: K;
  onChange: (key: K) => void;
}) {
  return (
    <div className="flex gap-1 border-b border-slate-200">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onChange(tab.key)}
          className={`-mb-px border-b-2 px-4 py-2.5 text-sm transition ${
            tab.key === active
              ? 'border-blue-600 font-medium text-blue-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/** 活动开关与规则卡（子模块共用） */
export function CampaignToggleCard({
  campaign,
  onToggle,
}: {
  campaign: CampaignConfig;
  onToggle: (campaign: CampaignConfig) => void;
}) {
  return (
    <SectionCard title="活动配置">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-950">{campaign.name}</span>
            <StatusBadge tone={campaign.enabled ? 'green' : 'slate'}>
              {campaign.enabled ? '进行中' : '已停用'}
            </StatusBadge>
          </div>
          <p className="mt-1 text-xs text-slate-600">{campaign.description}</p>
          <div className="mt-2 divide-y divide-slate-100">
            <InfoField label="适用范围" value={campaign.scope} />
            <InfoField label="预算/名额" value={campaign.budgetNote} />
            {campaign.rules.map((rule) => (
              <div key={rule} className="py-1 text-xs text-slate-500">· {rule}</div>
            ))}
          </div>
        </div>
        <Button
          variant={campaign.enabled ? 'danger' : 'success'}
          onClick={() => onToggle(campaign)}
        >
          {campaign.enabled ? '停用活动' : '启用活动'}
        </Button>
      </div>
      <p className="mt-3 text-xs text-slate-400">
        口径提醒：本期所有活动默认全开，用户/地区范围由后台配置，不补发历史权益。
      </p>
    </SectionCard>
  );
}

/** 奖励明细区块（子模块共用） */
export function RewardRecordsSection({
  records,
  actions,
}: {
  records: CampaignRewardRecord[];
  actions?: ReactNode;
}) {
  return (
    <SectionCard title="奖励明细">
      <DataTable
        loading={false}
        rows={records}
        rowKey={(row) => row.id}
        emptyText="暂无奖励发放记录"
        actions={actions}
        columns={[
          { key: 'id', title: '记录号', frozen: 'left', render: (record) => <span className="font-mono text-xs text-slate-500">RW{record.id}</span> },
          {
            key: 'user',
            title: '用户',
            frozen: 'left',
            render: (record) => (
              <div>
                <Link to={`/users/${record.userId}`} className="font-medium text-slate-950 hover:text-blue-700">
                  {record.nickname}
                </Link>
                <div className="text-xs text-slate-500">UID {record.userId}</div>
              </div>
            ),
          },
          {
            key: 'taskCategory',
            title: '任务分类',
            render: (record) =>
              record.taskCategory ? (
                <StatusBadge tone="blue">{newbieCategoryText[record.taskCategory]}</StatusBadge>
              ) : (
                <span className="text-slate-400">-</span>
              ),
          },
          { key: 'taskName', title: '任务名称', render: (record) => record.taskName ?? record.source },
          { key: 'amount', title: '金额（USD）', render: (record) => <span className="font-medium text-emerald-700">${record.amount.toFixed(2)}</span> },
          {
            key: 'status',
            title: '状态',
            render: (record) => (
              <StatusBadge tone={record.status === 'unclaimed' ? 'yellow' : record.status === 'claimed' ? 'green' : 'blue'}>
                {rewardRecordStatusText[record.status]}
              </StatusBadge>
            ),
          },
          { key: 'time', title: '时间', render: (record) => record.time },
          { key: 'note', title: '备注', render: (record) => record.note || '-' },
        ]}
      />
      <p className="mt-3 text-xs text-slate-500">发放口径：奖励以活动奖励入金形式到账；游客仅在演示环境可领奖，上线后需注册方可参与。</p>
    </SectionCard>
  );
}

// ── 活动运行时配置（生命周期 / 审计留痕）——数据源 GET /admin/campaigns/runtime/:key ──

/** GET /admin/campaigns/runtime/:key 返回结构；后端暂无数据源的字段为 null，页面展示 '-' */
interface CampaignRuntimeData {
  key: CampaignKey;
  name: string;
  /** 活动启停：null 表示该活动暂无启停配置（如邀请/返佣） */
  enabled: boolean | null;
  paused: boolean | null;
  startTime: string | null;
  endTime: string | null;
  auditLogs: Array<{ id: number; time: string; operator: string; action: string; detail: string }>;
  /** 参与人数（对应 claim/participant 表 distinct 用户数） */
  participantCount: number;
  /** 奖励发放笔数 */
  claimCount: number;
  /** 累计发放金额（USD） */
  issuedRewardUsd: number;
}

export function CampaignRuntimeSection({
  campaignKey,
  campaignName,
  campaign,
  onToggle,
}: {
  campaignKey: CampaignKey;
  campaignName: string;
  /** 活动配置内容（名称/简介/范围/预算/规则），传入后并入生命周期卡展示（替代独立的活动配置卡） */
  campaign?: CampaignConfig | null;
  /** 停用/启用活动按钮回调（页面侧打开确认弹窗），随 campaign 一起传入时展示 */
  onToggle?: () => void;
}) {
  const [cfg, setCfg] = useState<CampaignRuntimeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  useEffect(() => {
    void reload();
  }, [campaignKey]);

  const reload = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get(`/admin/campaigns/runtime/${campaignKey}`);
      setCfg(extractData<CampaignRuntimeData>(response));
    } catch {
      // 接口失败 → 空态，不回退演示数据
      setCfg(null);
    } finally {
      setLoading(false);
    }
  };

  // 暂停/恢复 = 活动启停（PUT /admin/campaigns/:key { enabled }；邀请/返佣暂无启停配置，不展示按钮）
  const togglePause = async () => {
    if (!cfg || cfg.enabled === null) return;
    const nextEnabled = !cfg.paused;
    setToggling(true);
    try {
      await apiClient.put(`/admin/campaigns/${campaignKey}`, { enabled: nextEnabled });
      setToast({
        message: nextEnabled
          ? `${campaignName} 已恢复，用户端重新开放参与与领取`
          : `${campaignName} 已暂停，用户端将展示"活动暂未开放"`,
        type: nextEnabled ? 'success' : 'warning',
      });
      await reload();
    } catch {
      setToast({ message: `${nextEnabled ? '恢复' : '暂停'}活动失败，请稍后重试`, type: 'error' });
    } finally {
      setToggling(false);
    }
  };

  if (loading || !cfg) return null;

  // 生命周期状态：暂停优先于启停判断；启停未配置展示 '-'
  const lifecycle =
    cfg.paused === true
      ? { text: '已暂停', tone: 'yellow' as const }
      : cfg.enabled === true
        ? { text: '进行中', tone: 'green' as const }
        : { text: '-', tone: 'slate' as const };

  return (
    <div className="space-y-4">
      <SectionCard title="生命周期">
        {/* 活动配置内容并入（名称/简介/范围/预算/规则 + 停用启用入口） */}
        {campaign && (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-950">{campaign.name}</span>
                  <StatusBadge tone={campaign.enabled ? 'green' : 'slate'}>
                    {campaign.enabled ? '进行中' : '已停用'}
                  </StatusBadge>
                </div>
                <p className="mt-1 text-xs text-slate-600">{campaign.description}</p>
                <div className="mt-2 divide-y divide-slate-100">
                  <InfoField label="适用范围" value={campaign.scope} />
                  <InfoField label="预算/名额" value={campaign.budgetNote} />
                  {campaign.rules.map((rule) => (
                    <div key={rule} className="py-1 text-xs text-slate-500">· {rule}</div>
                  ))}
                </div>
              </div>
              {onToggle && (
                <Button
                  variant={campaign.enabled ? 'danger' : 'success'}
                  className="h-9 px-3 text-sm"
                  onClick={onToggle}
                >
                  {campaign.enabled ? '停用活动' : '启用活动'}
                </Button>
              )}
            </div>
            <p className="mt-3 text-xs text-slate-400">口径提醒：本期所有活动默认全开，用户/地区范围由后台配置，不补发历史权益。</p>
            <div className="my-3 border-t border-slate-200" />
          </>
        )}
        <div className="divide-y divide-slate-100">
          <InfoField
            label="活动状态"
            value={
              <div className="flex items-center gap-2">
                <StatusBadge tone={lifecycle.tone}>{lifecycle.text}</StatusBadge>
              </div>
            }
          />
          <InfoField label="参与人数" value={cfg.participantCount.toLocaleString()} />
          <InfoField label="奖励发放笔数" value={cfg.claimCount.toLocaleString()} />
          <InfoField label="累计发放金额（USD）" value={`$${cfg.issuedRewardUsd.toFixed(2)}`} />
          <InfoField
            label="暂停说明"
            value={
              cfg.paused === true
                ? '活动已暂停：用户端展示"活动暂未开放"，达标奖励停止领取'
                : cfg.paused === false
                  ? '活动未暂停，正常参与与领取'
                  : '-'
            }
          />
        </div>
        {(campaign && onToggle) || cfg.enabled !== null ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {campaign && onToggle && (
              <Button
                variant={campaign.enabled ? 'danger' : 'success'}
                className="h-8 px-3 text-xs"
                onClick={onToggle}
              >
                {campaign.enabled ? '停用活动' : '启用活动'}
              </Button>
            )}
            {cfg.enabled !== null && (
              <Button
                variant={cfg.paused ? 'success' : 'danger'}
                className="h-8 px-3 text-xs"
                disabled={toggling}
                onClick={() => void togglePause()}
              >
                {cfg.paused ? '恢复活动' : '暂停活动'}
              </Button>
            )}
          </div>
        ) : null}
        <p className="mt-2 text-xs text-slate-400">
          启停状态为真实数据（与各活动配置联动）。已达标未领取奖励的处理以各活动规则为准（无宽限期/跨月作废）。
        </p>
      </SectionCard>

      <SectionCard title="配置审计留痕">
        <DataTable
          loading={false}
          rows={cfg.auditLogs}
          rowKey={(log) => log.id}
          emptyText="暂无配置变更记录"
          columns={[
            { key: 'time', title: '操作时间', frozen: 'left', render: (log) => <span className="font-mono text-xs text-slate-500">{log.time}</span> },
            { key: 'operator', title: '操作人', render: (log) => log.operator },
            {
              key: 'action',
              title: '操作',
              render: (log) => (
                <StatusBadge tone={log.action === '活动上线' || log.action === '恢复活动' || log.action === '月度自动开启' ? 'green' : log.action === '暂停活动' ? 'yellow' : 'blue'}>
                  {log.action}
                </StatusBadge>
              ),
            },
            { key: 'detail', title: '变更明细', render: (log) => <span className="text-xs text-slate-600">{log.detail}</span> },
          ]}
        />
        <p className="mt-2 text-xs text-slate-400">
          配置审计留痕接入前展示空态；接入后所有生命周期与范围变更将记录操作人、时间与变更前后值，全程可追溯。
        </p>
      </SectionCard>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

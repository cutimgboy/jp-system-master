import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FlaskConical, Megaphone, Pencil, Plus, RefreshCw, Send, Trash2, Upload } from 'lucide-react';
import { Toast } from '../components/Toast';
import {
  Button,
  DataTable,
  Modal,
  Pagination,
  StatCard,
  StatusBadge,
  fieldClass,
  textareaClass,
} from '../components/AdminUI';
import { apiClient, extractData } from '../utils/api';
import { InfoField } from './user-management/shared';
import { instrumentLanguages, instrumentLangText, type InstrumentLang } from '../mock/platformData';

type ToastState = { message: string; type: 'success' | 'error' | 'warning' };

/** 与品种信息管理一致的多语言集合（11 语种，英语为兜底语言） */
const SUPPORTED_LANGS = instrumentLanguages;
type SupportedLang = InstrumentLang;

const LANG_LABEL = instrumentLangText;

/** 语言标签：英语必填兜底，其余选填 */
const langFieldHint = (lang: SupportedLang) =>
  lang === 'en' ? `${LANG_LABEL[lang]}（必填，兜底语言）` : `${LANG_LABEL[lang]}（未填写时用英语兜底）`;

/** 场景分组 */
const SCENE_GROUP_TEXT: Record<string, { label: string; tone: 'blue' | 'cyan' | 'green' | 'yellow' | 'violet' | 'slate' }> = {
  account: { label: '账户与安全', tone: 'blue' },
  fund: { label: '资金', tone: 'green' },
  trade: { label: '交易', tone: 'cyan' },
  activity: { label: '活动营销', tone: 'yellow' },
  review: { label: '审核', tone: 'violet' },
  system: { label: '系统', tone: 'slate' },
  manual: { label: '人工群发', tone: 'yellow' },
};

/** 模板类型：auto=系统自动触发（不可删除、不可群发）、manual=人工群发（仅运营群发可用） */
const TRIGGER_TYPE_BADGE: Record<string, { label: string; tone: 'blue' | 'yellow' }> = {
  auto: { label: '系统自动', tone: 'blue' },
  manual: { label: '人工群发', tone: 'yellow' },
};

const TRIGGER_TYPE_TEXT: Record<string, string> = {
  auto: '业务触发',
  test: '测试发送',
  broadcast: '运营群发',
  manual: '人工单发',
};

/** APP 跳转页面选项（与后端 notification-admin.controller JUMP_PAGE_LABEL 保持一致） */
export const JUMP_PAGE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'home', label: 'APP 首页（启动默认页）' },
  { value: 'market', label: '行情列表' },
  { value: 'trade', label: '交易下单页（品种详情，可配 jumpParams.code 定位品种）' },
  { value: 'orders', label: '持仓与订单页' },
  { value: 'assets', label: '我的资产（资金记录）' },
  { value: 'deposit', label: '充值页' },
  { value: 'withdraw', label: '提现页' },
  { value: 'invite', label: '邀请返佣（推广中心）' },
  { value: 'newbie', label: '新手任务中心' },
  { value: 'challenge', label: '交易进阶挑战' },
  { value: 'checkin', label: '每日签到' },
  { value: 'kyc', label: '实名认证' },
  { value: 'profile/security', label: '账户与安全（修改密码）' },
];

const JUMP_PAGE_LABEL_MAP: Record<string, string> = Object.fromEntries(
  JUMP_PAGE_OPTIONS.map((item) => [item.value, item.label]),
);

/** Web 端跳转页面选项（与后端 notification-jump.ts WEB_JUMP_ROUTES、web/src/App.tsx 路由一致） */
export const WEB_JUMP_PAGE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: '按 APP 跳转页自动映射' },
  { value: 'none', label: '不跳转（仅查看消息）' },
  { value: '/', label: 'Web 首页' },
  { value: '/markets', label: '行情列表' },
  { value: '/trade', label: '交易页（可配 jumpParams.code 定位品种）' },
  { value: '/funds', label: '资金账户（充值/提现/资金流水）' },
  { value: '/campaigns', label: '活动中心' },
  { value: '/campaigns?tab=newbie', label: '活动中心 · 新手任务' },
  { value: '/campaigns?tab=challenge', label: '活动中心 · 交易挑战' },
  { value: '/campaigns?tab=checkin', label: '活动中心 · 每日签到' },
  { value: '/campaigns?tab=invite', label: '活动中心 · 邀请好友' },
  { value: '/campaigns?tab=rebate', label: '活动中心 · 返佣明细' },
  { value: '/leaderboard', label: '排行榜' },
  { value: '/support', label: '在线客服' },
  { value: '/me', label: '我的账户' },
  { value: '/account-open', label: '开户' },
  { value: '/settings', label: '设置' },
];

const WEB_JUMP_PAGE_LABEL_MAP: Record<string, string> = Object.fromEntries(
  WEB_JUMP_PAGE_OPTIONS.filter((item) => item.value && item.value !== 'none').map((item) => [item.value, item.label]),
);

interface PushTemplate {
  id: number;
  templateCode: string;
  sceneGroup: string;
  triggerType: string;
  nameCn: string;
  nameVi: string;
  /** 列表摘要模式仅含标题预览；编辑/群发预览时通过详情接口获取全量文案 */
  titleI18n?: Record<string, string> | null;
  bodyI18n?: Record<string, string> | null;
  titlePreview?: Record<string, string> | null;
  jumpPage: string;
  jumpPageLabel?: string;
  jumpPageWeb?: string | null;
  jumpPageWebLabel?: string | null;
  jumpParams?: Record<string, unknown> | null;
  variables: Array<{ key: string; desc: string }>;
  channelSwitch: { push?: boolean; inbox?: boolean } | null;
  isEnabled: boolean;
  freqPerDay: number;
  updateTime: string;
}

interface PushRecordRow {
  id: number;
  userId: number;
  nickname: string;
  templateCode: string;
  sceneGroup: string;
  title: string;
  body: string;
  language: string;
  jumpPage: string;
  triggerType: string;
  relatedNo: string | null;
  status: string;
  failReason: string | null;
  readAt: string | null;
  createTime: string;
}

interface RecordsPage {
  total: number;
  page: number;
  pageSize: number;
  items: PushRecordRow[];
}

interface SendStats {
  todaySent: number;
  todayRead: number;
  todayFailed: number;
  totalSent: number;
  readRate: number;
}

const formatTime = (value: string | null | undefined) => (value ? value.replace('T', ' ').slice(0, 19) : '-');

/* ------------------------------------------------------------------ */
/* 1. 推送模板：多语言编辑 / 启停 / 频控 / 通道开关 / 测试发送              */
/* ------------------------------------------------------------------ */

export function PushTemplateManagement() {
  const [templates, setTemplates] = useState<PushTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'auto' | 'manual'>('all');
  const [filterGroup, setFilterGroup] = useState('all');
  const [editTarget, setEditTarget] = useState<PushTemplate | null>(null);
  const [testTarget, setTestTarget] = useState<PushTemplate | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const fetchTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiClient.get('/admin/notifications/templates');
      setTemplates(extractData<PushTemplate[]>(response) ?? []);
    } catch {
      setToast({ message: '模板列表加载失败，请确认后端服务已启动', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTemplates();
  }, [fetchTemplates]);

  const filtered = useMemo(
    () =>
      templates.filter(
        (row) =>
          (typeFilter === 'all' || (row.triggerType || 'auto') === typeFilter) &&
          (filterGroup === 'all' || row.sceneGroup === filterGroup),
      ),
    [templates, typeFilter, filterGroup],
  );

  /** 模板列表客户端分页（模板随语言/场景增长后避免全量 DOM 渲染） */
  const [tplPage, setTplPage] = useState(1);
  const TPL_PAGE_SIZE = 15;
  const pagedTemplates = useMemo(
    () => filtered.slice((tplPage - 1) * TPL_PAGE_SIZE, tplPage * TPL_PAGE_SIZE),
    [filtered, tplPage],
  );
  const tplTotalPages = Math.max(Math.ceil(filtered.length / TPL_PAGE_SIZE), 1);
  useEffect(() => {
    setTplPage(1);
  }, [typeFilter, filterGroup]);

  const stats = useMemo(
    () => ({
      total: templates.length,
      enabled: templates.filter((row) => row.isEnabled).length,
      manual: templates.filter((row) => (row.triggerType || 'auto') === 'manual').length,
      langs: SUPPORTED_LANGS.length,
    }),
    [templates],
  );

  /** 编辑弹窗需要全量 18语文案：打开时按需拉取详情（列表默认仅返回摘要） */
  const openEdit = async (row: PushTemplate) => {
    try {
      const response = await apiClient.get(`/admin/notifications/templates/${row.templateCode}`);
      setEditTarget(extractData<PushTemplate>(response) ?? row);
    } catch {
      setEditTarget(row);
    }
  };

  const handleToggle = async (template: PushTemplate) => {
    try {
      await apiClient.put(`/admin/notifications/templates/${template.templateCode}`, { isEnabled: !template.isEnabled });
      setTemplates((prev) =>
        prev.map((row) => (row.templateCode === template.templateCode ? { ...row, isEnabled: !row.isEnabled } : row)),
      );
      setToast({ message: `模板「${template.nameCn}」已${template.isEnabled ? '停用' : '启用'}`, type: 'success' });
    } catch {
      setToast({ message: '操作失败', type: 'error' });
    }
  };

  const handleDelete = async (template: PushTemplate) => {
    if (!window.confirm(`确认删除人工模板「${template.nameCn}」？删除后不可恢复。`)) {
      return;
    }
    try {
      await apiClient.post(`/admin/notifications/templates/${template.templateCode}/delete`, {});
      setTemplates((prev) => prev.filter((row) => row.templateCode !== template.templateCode));
      setToast({ message: `模板「${template.nameCn}」已删除`, type: 'success' });
    } catch {
      setToast({ message: '删除失败（系统自动模板不可删除）', type: 'error' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="模板总数" value={`${stats.total} 个`} tone="blue" />
        <StatCard label="系统自动" value={`${stats.total - stats.manual} 个`} tone="cyan" />
        <StatCard label="人工群发" value={`${stats.manual} 个`} tone="violet" />
        <StatCard label="启用中" value={`${stats.enabled} 个`} tone="green" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* 模板类型 Tab：系统自动 / 人工群发 */}
        <div className="flex rounded-md border border-slate-200 bg-white p-0.5">
          {([['all', '全部'], ['auto', '系统自动'], ['manual', '人工群发']] as const).map(([value, label]) => (
            <button
              key={value}
              onClick={() => setTypeFilter(value)}
              className={`rounded px-3 py-1.5 text-xs transition ${
                typeFilter === value ? 'bg-blue-600 font-medium text-white' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <select className={`${fieldClass} w-40 bg-white`} value={filterGroup} onChange={(e) => setFilterGroup(e.target.value)}>
          <option value="all">全部场景分组</option>
          {Object.entries(SCENE_GROUP_TEXT).map(([key, item]) => (
            <option key={key} value={key}>{item.label}</option>
          ))}
        </select>
        {filtered.length !== templates.length && (
          <span className="text-xs text-slate-400">筛选出 {filtered.length}/{templates.length} 个模板</span>
        )}
        <div className="ml-auto flex gap-2">
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            新建人工模板
          </Button>
          <Button onClick={() => void fetchTemplates()}>
            刷新
          </Button>
        </div>
      </div>

      <DataTable
        loading={loading}
        rows={pagedTemplates}
        rowKey={(row) => row.templateCode}
        emptyText={typeFilter === 'manual' ? '暂无人工群发模板，点击右上角「新建人工模板」创建' : '暂无推送模板'}
        columns={[
          {
            key: 'name',
            title: '模板名称',
            frozen: 'left',
            render: (row) => (
              <div className="min-w-[200px]">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-950">{row.nameCn}</span>
                  <StatusBadge tone={row.isEnabled ? 'green' : 'slate'}>{row.isEnabled ? '启用' : '停用'}</StatusBadge>
                </div>
                <p className="mt-0.5 font-mono text-xs text-slate-400">{row.templateCode}</p>
              </div>
            ),
          },
          {
            key: 'triggerType',
            title: '模板类型',
            render: (row) => {
              const item = TRIGGER_TYPE_BADGE[row.triggerType || 'auto'] ?? TRIGGER_TYPE_BADGE.auto;
              return <StatusBadge tone={item.tone}>{item.label}</StatusBadge>;
            },
          },
          {
            key: 'sceneGroup',
            title: '场景分组',
            render: (row) => {
              const item = SCENE_GROUP_TEXT[row.sceneGroup] ?? { label: row.sceneGroup, tone: 'slate' as const };
              return <StatusBadge tone={item.tone}>{item.label}</StatusBadge>;
            },
          },
          {
            key: 'title',
            title: '推送标题',
            render: (row) => (
              <div className="min-w-[240px] max-w-[360px]">
                <p className="truncate text-sm text-slate-800">{row.titlePreview?.['zh-CN'] ?? row.titleI18n?.['zh-CN'] ?? '-'}</p>
              </div>
            ),
          },
          {
            key: 'jump',
            title: '跳转页面',
            render: (row) => (
              <div>
                <span className="text-xs text-slate-700">APP：{row.jumpPageLabel || JUMP_PAGE_LABEL_MAP[row.jumpPage] || row.jumpPage || 'home'}</span>
                <p className="font-mono text-xs text-slate-400">{row.jumpPage || 'home'}</p>
                <span className="text-xs text-slate-700">
                  Web：
                  {row.jumpPageWeb
                    ? row.jumpPageWeb === 'none'
                      ? '不跳转'
                      : row.jumpPageWebLabel || WEB_JUMP_PAGE_LABEL_MAP[row.jumpPageWeb] || row.jumpPageWeb
                    : '按 APP 自动映射'}
                </span>
                {row.jumpPageWeb && row.jumpPageWeb !== 'none' && (
                  <p className="font-mono text-xs text-slate-400">{row.jumpPageWeb}</p>
                )}
                {row.jumpParams && Object.keys(row.jumpParams).length > 0 && (
                  <p className="font-mono text-xs text-slate-400">{JSON.stringify(row.jumpParams)}</p>
                )}
              </div>
            ),
          },
          {
            key: 'variables',
            title: '变量',
            render: (row) => (
              <div className="flex max-w-[220px] flex-wrap gap-1">
                {row.variables.length === 0 && <span className="text-xs text-slate-400">无</span>}
                {row.variables.map((item) => (
                  <span key={item.key} title={item.desc} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-500">
                    {`{{${item.key}}}`}
                  </span>
                ))}
              </div>
            ),
          },
          {
            key: 'freq',
            title: '每日频控',
            render: (row) => <span className="font-mono text-xs">{row.freqPerDay > 0 ? `${row.freqPerDay} 条/日` : '不限'}</span>,
          },
          {
            key: 'channel',
            title: '通道',
            render: (row) => (
              <div className="flex gap-1">
                <StatusBadge tone={row.channelSwitch?.push ? 'blue' : 'slate'}>Push</StatusBadge>
                <StatusBadge tone={row.channelSwitch?.inbox ? 'green' : 'slate'}>站内信</StatusBadge>
              </div>
            ),
          },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            className: 'w-52',
            render: (row) => (
              <div className="flex gap-1.5">
                <Button className="h-8 px-2 text-xs" onClick={() => void openEdit(row)}>
                  <Pencil className="h-3.5 w-3.5" />
                  编辑
                </Button>
                <Button className="h-8 px-2 text-xs" onClick={() => setTestTarget(row)}>
                  <FlaskConical className="h-3.5 w-3.5" />
                  测试
                </Button>
                <Button variant={row.isEnabled ? 'danger' : 'primary'} className="h-8 px-2 text-xs" onClick={() => void handleToggle(row)}>
                  {row.isEnabled ? '停用' : '启用'}
                </Button>
                {(row.triggerType || 'auto') === 'manual' && (
                  <Button variant="danger" className="h-8 w-8 px-0" onClick={() => void handleDelete(row)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      {tplTotalPages > 1 && (
        <Pagination
          page={tplPage}
          totalPages={tplTotalPages}
          onPageChange={setTplPage}
        />
      )}

      <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-700">
        <p>
          <span className="rounded bg-blue-600 px-1.5 py-0.5 text-white">系统自动</span>
          由业务节点自动触发（入金/出金审核、交易开平仓与结算、活动奖励、返佣、KYC 审核等），不可删除；文案按用户语言（中/越/英）自动匹配，
          bizKey 幂等去重防重复，每日频控仅对业务触发生效。
        </p>
        <p className="mt-1.5">
          <span className="rounded bg-amber-500 px-1.5 py-0.5 text-white">人工群发</span>
          由运营人员在「运营群发」页手动向批量用户发送，需先在此新建模板；两类型相互独立、互不干扰。
        </p>
      </div>

      {editTarget && (
        <EditTemplateModal
          template={editTarget}
          onClose={() => setEditTarget(null)}
          onSaved={(saved) => {
            setTemplates((prev) => prev.map((row) => (row.templateCode === saved.templateCode ? saved : row)));
            setEditTarget(null);
            setToast({ message: '模板已保存', type: 'success' });
          }}
        />
      )}

      {testTarget && (
        <TestSendModal
          template={testTarget}
          onClose={() => setTestTarget(null)}
          onSent={(message) => {
            setTestTarget(null);
            setToast({ message, type: 'success' });
          }}
        />
      )}

      {createOpen && (
        <CreateTemplateModal
          onClose={() => setCreateOpen(false)}
          onCreated={(created) => {
            setTemplates((prev) => [...prev, created]);
            setCreateOpen(false);
            setTypeFilter('manual');
            setToast({ message: '人工模板已创建，可在「运营群发」页使用', type: 'success' });
          }}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

/** 新建人工群发模板弹窗：编码 + 名称 + 三语文案 + 变量 + 频控/通道 */
function CreateTemplateModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (created: PushTemplate) => void;
}) {
  const [nameCn, setNameCn] = useState('');
  const [langTab, setLangTab] = useState<SupportedLang>('en');
  const [titleI18n, setTitleI18n] = useState<Record<string, string>>(() =>
    Object.fromEntries(SUPPORTED_LANGS.map((l) => [l, ''])),
  );
  const [bodyI18n, setBodyI18n] = useState<Record<string, string>>(() =>
    Object.fromEntries(SUPPORTED_LANGS.map((l) => [l, ''])),
  );
  const [jumpPage, setJumpPage] = useState('home');
  const [jumpPageWeb, setJumpPageWeb] = useState('');
  const [tradeCode, setTradeCode] = useState('');
  const [variables, setVariables] = useState('');
  const [freqPerDay, setFreqPerDay] = useState('0');
  const [channel, setChannel] = useState({ push: true, inbox: true });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!nameCn.trim()) {
      setError('请填写模板名称（中文）');
      return;
    }
    // 英语为兜底语言必填；其余语言选填，未填写时后端用英语补齐
    if (!titleI18n.en?.trim()) {
      setError('请填写英语推送标题（其他语言未填写时将使用英语内容）');
      return;
    }
    if (!bodyI18n.en?.trim()) {
      setError('请填写英语推送内容（其他语言未填写时将使用英语内容）');
      return;
    }
    const parsedVariables: Array<{ key: string; desc: string }> = [];
    for (const line of variables.split('\n')) {
      const text = line.trim();
      if (!text) continue;
      const sepIndex = text.search(/[:：=]/);
      if (sepIndex <= 0) {
        setError(`变量格式不正确：「${text}」，应为 变量名:说明，每行一个`);
        return;
      }
      parsedVariables.push({ key: text.slice(0, sepIndex).trim(), desc: text.slice(sepIndex + 1).trim() });
    }
    if ((jumpPage === 'trade' || jumpPageWeb === '/trade') && !tradeCode.trim()) {
      setError('跳转页面为交易下单页（APP 或 Web）时，必须填写品种代码（例如 BTC、ETH、SOL、DOGE）');
      return;
    }
    const freq = Number(freqPerDay);
    if (!Number.isInteger(freq) || freq < 0 || freq > 100) {
      setError('每日频控须为 0 ~ 100 的整数（0 = 不限）');
      return;
    }
    setSaving(true);
    try {
      const response = await apiClient.post('/admin/notifications/templates', {
        // 模板编码由系统自动生成（字母开头 2~63 位，字母/数字/下划线），无需人工填写
        templateCode: `tpl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
        nameCn: nameCn.trim(),
        nameVi: nameCn.trim(),
        titleI18n,
        bodyI18n,
        jumpPage,
        jumpPageWeb,
        jumpParams: jumpPage === 'trade' || jumpPageWeb === '/trade' ? { code: tradeCode.trim().toUpperCase() } : undefined,
        variables: parsedVariables,
        freqPerDay: freq,
        channelSwitch: channel,
      });
      const created = extractData<PushTemplate>(response);
      if (created) onCreated(created);
    } catch (err) {
      const message = (err as { response?: { data?: { msg?: string } } })?.response?.data?.msg;
      setError(message || '创建失败，请重试');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="新建人工群发模板"
      onClose={onClose}
      widthClass="max-w-3xl"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" onClick={() => void submit()} disabled={saving}>
            创建
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-slate-600">
        <div className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
          人工群发模板仅用于「运营群发」页手动向批量用户发送，与系统自动推送模板相互独立。
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-500">模板名称（中文）</label>
            <input className={fieldClass} value={nameCn} onChange={(e) => setNameCn(e.target.value)} placeholder="例如：双十一活动通知" />
            <p className="mt-1 text-xs text-slate-400">模板编码由系统自动生成，创建后不可修改</p>
          </div>
          <div className="min-w-0">
            <label className="mb-1 block text-xs text-slate-500">跳转页面（APP 消息点击跳转）</label>
            <select className={`${fieldClass} w-full min-w-0 bg-white`} value={jumpPage} onChange={(e) => setJumpPage(e.target.value)}>
              {JUMP_PAGE_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.value === item.label ? item.value : `${item.value} — ${item.label}`}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label className="mb-1 block text-xs text-slate-500">跳转页面（Web 端消息点击跳转）</label>
            <select
              className={`${fieldClass} w-full min-w-0 bg-white`}
              value={jumpPageWeb}
              onChange={(e) => setJumpPageWeb(e.target.value)}
            >
              {WEB_JUMP_PAGE_OPTIONS.map((item) => (
                <option key={item.value || 'auto'} value={item.value}>
                  {item.value ? `${item.value} — ${item.label}` : item.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-400">Web 与 APP 页面不一致，需单独配置；留空则按 APP 跳转页自动映射</p>
          </div>
        </div>
        {(jumpPage === 'trade' || jumpPageWeb === '/trade') && (
          <div>
            <label className="mb-1 block text-xs text-slate-500">跳转品种代码（消息点击后定位到该品种下单页）</label>
            <input
              className={`${fieldClass} w-full min-w-0 font-mono uppercase`}
              value={tradeCode}
              onChange={(e) => setTradeCode(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
              placeholder="例如：BTC / ETH / SOL / DOGE"
            />
          </div>
        )}

        {/* 多语言 Tab */}
        <div>
          <div className="flex gap-1 border-b border-slate-200">
            {SUPPORTED_LANGS.map((lang) => (
              <button
                key={lang}
                className={`-mb-px border-b-2 px-3 py-2 text-sm ${
                  langTab === lang ? 'border-blue-600 font-medium text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
                onClick={() => setLangTab(lang)}
              >
                {LANG_LABEL[lang]}
                {lang === 'en' && !titleI18n[lang]?.trim() && <span className="ml-1 text-rose-400">*</span>}
              </button>
            ))}
          </div>
          <div className="mt-3 space-y-3">
            <div>
              <label className="mb-1 block text-xs text-slate-500">推送标题（{langFieldHint(langTab)}）</label>
              <input
                className={fieldClass}
                value={titleI18n[langTab] ?? ''}
                onChange={(e) => setTitleI18n({ ...titleI18n, [langTab]: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">推送内容（{langFieldHint(langTab)}）</label>
              <textarea
                className={textareaClass}
                rows={3}
                value={bodyI18n[langTab] ?? ''}
                onChange={(e) => setBodyI18n({ ...bodyI18n, [langTab]: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-500">模板变量（选填，每行一个，格式：变量名:说明）</label>
          <textarea
            className={textareaClass}
            rows={2}
            value={variables}
            onChange={(e) => setVariables(e.target.value)}
            placeholder={'bonusAmount:奖励金额\ndaysLeft:活动剩余天数'}
          />
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-500">每日频控（0 = 不限）</label>
            <input className={fieldClass} value={freqPerDay} onChange={(e) => setFreqPerDay(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">发送通道</label>
            <div className="flex h-9 items-center gap-4">
              <label className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={channel.push} onChange={(e) => setChannel({ ...channel, push: e.target.checked })} />
                APP Push
              </label>
              <label className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={channel.inbox} onChange={(e) => setChannel({ ...channel, inbox: e.target.checked })} />
                站内信（必达）
              </label>
            </div>
          </div>
        </div>

        {error && <p className="text-xs text-rose-600">{error}</p>}
      </div>
    </Modal>
  );
}
function EditTemplateModal({
  template,
  onClose,
  onSaved,
}: {
  template: PushTemplate;
  onClose: () => void;
  onSaved: (saved: PushTemplate) => void;
}) {
  const [langTab, setLangTab] = useState<SupportedLang>('en');
  const [titleI18n, setTitleI18n] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(SUPPORTED_LANGS.map((l) => [l, ''])),
    ...(template.titleI18n ?? {}),
  }));
  const [bodyI18n, setBodyI18n] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(SUPPORTED_LANGS.map((l) => [l, ''])),
    ...(template.bodyI18n ?? {}),
  }));
  const [freqPerDay, setFreqPerDay] = useState(String(template.freqPerDay));
  const [channel, setChannel] = useState({ push: template.channelSwitch?.push !== false, inbox: template.channelSwitch?.inbox !== false });
  const [jumpPage, setJumpPage] = useState(template.jumpPage || 'home');
  const [jumpPageWeb, setJumpPageWeb] = useState(template.jumpPageWeb ?? '');
  const [tradeCode, setTradeCode] = useState(String((template.jumpParams as { code?: string } | null | undefined)?.code ?? ''));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    // 英语为兜底语言必填；其余语言选填，未填写时后端用英语补齐
    if (!titleI18n.en?.trim()) {
      setError('请填写英语推送标题（其他语言未填写时将使用英语内容）');
      return;
    }
    if (!bodyI18n.en?.trim()) {
      setError('请填写英语推送内容（其他语言未填写时将使用英语内容）');
      return;
    }
    const freq = Number(freqPerDay);
    if (!Number.isInteger(freq) || freq < 0 || freq > 100) {
      setError('每日频控须为 0 ~ 100 的整数（0 = 不限）');
      return;
    }
    if ((jumpPage === 'trade' || jumpPageWeb === '/trade') && !tradeCode.trim()) {
      setError('跳转页面为交易下单页（APP 或 Web）时，必须填写品种代码（例如 BTC、ETH）');
      return;
    }
    setSaving(true);
    try {
      const response = await apiClient.put(`/admin/notifications/templates/${template.templateCode}`, {
        titleI18n,
        bodyI18n,
        freqPerDay: freq,
        channelSwitch: channel,
        jumpPage,
        jumpPageWeb,
        jumpParams:
          jumpPage === 'trade' || jumpPageWeb === '/trade' ? { code: tradeCode.trim().toUpperCase() } : undefined,
      });
      const saved = extractData<PushTemplate>(response);
      if (saved) onSaved(saved);
    } catch {
      setError('保存失败，请重试');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`编辑推送模板 · ${template.nameCn}`}
      onClose={onClose}
      widthClass="max-w-3xl"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" onClick={() => void submit()} disabled={saving}>
            保存
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-slate-600">
        <div className="grid gap-x-6 text-xs text-slate-500 md:grid-cols-2">
          <InfoField label="模板编码" value={<span className="font-mono">{template.templateCode}</span>} />
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="min-w-0">
            <label className="mb-1 block text-xs text-slate-500">跳转页面（APP）</label>
            <select className={`${fieldClass} w-full min-w-0 bg-white`} value={jumpPage} onChange={(e) => setJumpPage(e.target.value)}>
              {JUMP_PAGE_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.value} — {item.label}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label className="mb-1 block text-xs text-slate-500">跳转页面（Web）</label>
            <select
              className={`${fieldClass} w-full min-w-0 bg-white`}
              value={jumpPageWeb}
              onChange={(e) => setJumpPageWeb(e.target.value)}
            >
              {WEB_JUMP_PAGE_OPTIONS.map((item) => (
                <option key={item.value || 'auto'} value={item.value}>
                  {item.value ? `${item.value} — ${item.label}` : item.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-400">留空则按 APP 跳转页自动映射；保存后仅对新发送消息生效</p>
          </div>
        </div>
        {(jumpPage === 'trade' || jumpPageWeb === '/trade') && (
          <div>
            <label className="mb-1 block text-xs text-slate-500">跳转品种代码</label>
            <input
              className={`${fieldClass} w-full min-w-0 font-mono uppercase`}
              value={tradeCode}
              onChange={(e) => setTradeCode(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())}
              placeholder="例如：BTC / ETH"
            />
          </div>
        )}

        {template.variables.length > 0 && (
          <div className="rounded-md bg-amber-50 px-3 py-2">
            <p className="text-xs font-medium text-amber-700">可用变量（保存后由系统按业务数据填充）</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {template.variables.map((item) => (
                <span key={item.key} className="rounded bg-white px-1.5 py-0.5 font-mono text-xs text-amber-700 ring-1 ring-amber-200">
                  {`{{${item.key}}}`} <span className="font-sans text-slate-400">{item.desc}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* 多语言 Tab */}
        <div>
          <div className="flex gap-1 border-b border-slate-200">
            {SUPPORTED_LANGS.map((lang) => (
              <button
                key={lang}
                className={`-mb-px border-b-2 px-3 py-2 text-sm ${
                  langTab === lang ? 'border-blue-600 font-medium text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
                onClick={() => setLangTab(lang)}
              >
                {LANG_LABEL[lang]}
                {lang === 'en' && !titleI18n[lang]?.trim() && <span className="ml-1 text-rose-400">*</span>}
              </button>
            ))}
          </div>
          <div className="mt-3 space-y-3">
            <div>
              <label className="mb-1 block text-xs text-slate-500">推送标题（{langFieldHint(langTab)}）</label>
              <input
                className={fieldClass}
                value={titleI18n[langTab] ?? ''}
                onChange={(e) => setTitleI18n({ ...titleI18n, [langTab]: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">推送内容（{langFieldHint(langTab)}）</label>
              <textarea
                className={textareaClass}
                rows={3}
                value={bodyI18n[langTab] ?? ''}
                onChange={(e) => setBodyI18n({ ...bodyI18n, [langTab]: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-500">每日频控（0 = 不限，仅对业务触发生效）</label>
            <input className={fieldClass} value={freqPerDay} onChange={(e) => setFreqPerDay(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">发送通道</label>
            <div className="flex h-9 items-center gap-4">
              <label className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={channel.push} onChange={(e) => setChannel({ ...channel, push: e.target.checked })} />
                APP Push
              </label>
              <label className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={channel.inbox} onChange={(e) => setChannel({ ...channel, inbox: e.target.checked })} />
                站内信（必达）
              </label>
            </div>
          </div>
        </div>

        {error && <p className="text-xs text-rose-600">{error}</p>}
      </div>
    </Modal>
  );
}

/** 测试发送弹窗 */
function TestSendModal({
  template,
  onClose,
  onSent,
}: {
  template: PushTemplate;
  onClose: () => void;
  onSent: (message: string) => void;
}) {
  const [userId, setUserId] = useState('80000000');
  const [vars, setVars] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (!userId.trim() || !Number(userId)) {
      setError('请填写有效的测试用户 userId');
      return;
    }
    setSending(true);
    try {
      const response = await apiClient.post('/admin/notifications/test-send', {
        templateCode: template.templateCode,
        userId: Number(userId),
        vars,
      });
      const data = extractData<{ sent: number }>(response);
      onSent(`测试发送完成：已写入 ${data?.sent ?? 0} 条（站内信 + 发送记录）`);
    } catch {
      setError('发送失败，请确认用户 ID 存在后重试');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      title={`测试发送 · ${template.nameCn}`}
      onClose={onClose}
      widthClass="max-w-xl"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" onClick={() => void submit()} disabled={sending}>
            发送
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-slate-600">
        <div>
          <label className="mb-1 block text-xs text-slate-500">测试用户 userId（消息将按该用户语言渲染）</label>
          <input className={fieldClass} value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="例如：80000000" />
        </div>
        {template.variables.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs text-slate-500">变量默认值（可覆盖）</p>
            {template.variables.map((item) => (
              <div key={item.key} className="flex items-center gap-2">
                <span className="w-44 shrink-0 truncate font-mono text-xs text-slate-500" title={item.desc}>{`{{${item.key}}}`}</span>
                <input
                  className={fieldClass}
                  value={vars[item.key] ?? ''}
                  onChange={(e) => setVars({ ...vars, [item.key]: e.target.value })}
                  placeholder={item.desc}
                />
              </div>
            ))}
          </div>
        )}
        {error && <p className="text-xs text-rose-600">{error}</p>}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* 2. 发送记录：统计 + 筛选 + 分页                                        */
/* ------------------------------------------------------------------ */

export function PushRecordManagement() {
  const [rows, setRows] = useState<PushRecordRow[]>([]);
  const [stats, setStats] = useState<SendStats | null>(null);
  const [templates, setTemplates] = useState<PushTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [detailTarget, setDetailTarget] = useState<PushRecordRow | null>(null);
  const [filter, setFilter] = useState({
    sceneGroup: 'all',
    templateCode: 'all',
    status: 'all',
    triggerType: 'all',
    userId: '',
    start: '',
    end: '',
  });

  const fetchRows = useCallback(
    async (targetPage = page, targetSize = pageSize) => {
      setLoading(true);
      try {
        const query = new URLSearchParams({
          page: String(targetPage),
          pageSize: String(targetSize),
        });
        if (filter.sceneGroup !== 'all') query.set('sceneGroup', filter.sceneGroup);
        if (filter.templateCode !== 'all') query.set('templateCode', filter.templateCode);
        if (filter.status !== 'all') query.set('status', filter.status);
        if (filter.triggerType !== 'all') query.set('triggerType', filter.triggerType);
        if (filter.userId.trim()) query.set('userId', filter.userId.trim());
        if (filter.start) query.set('start', filter.start);
        if (filter.end) query.set('end', filter.end);
        const response = await apiClient.get(`/admin/notifications/records?${query.toString()}`);
        const data = extractData<RecordsPage>(response);
        setRows(data?.items ?? []);
        setTotal(data?.total ?? 0);
      } catch {
        setToast({ message: '发送记录加载失败，请确认后端服务已启动', type: 'error' });
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page, pageSize, filter],
  );

  const fetchStats = useCallback(async () => {
    try {
      const response = await apiClient.get('/admin/notifications/records/stats');
      setStats(extractData<SendStats>(response));
    } catch {
      // 统计失败不阻塞列表
    }
  }, []);

  useEffect(() => {
    void fetchRows(page, pageSize);
    void fetchStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, filter]);

  useEffect(() => {
    apiClient
      .get('/admin/notifications/templates')
      .then((response) => setTemplates(extractData<PushTemplate[]>(response) ?? []))
      .catch(() => setTemplates([]));
  }, []);

  const totalPages = Math.max(Math.ceil(total / pageSize), 1);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-5">
        <StatCard label="今日发送" value={`${(stats?.todaySent ?? 0).toLocaleString()} 条`} tone="blue" />
        <StatCard label="今日已读" value={`${(stats?.todayRead ?? 0).toLocaleString()} 条`} tone="cyan" />
        <StatCard label="今日失败" value={`${(stats?.todayFailed ?? 0).toLocaleString()} 条`} tone="red" />
        <StatCard label="今日触达率" value={`${stats?.readRate ?? 0}%`} tone="green" />
        <StatCard label="累计发送" value={`${(stats?.totalSent ?? 0).toLocaleString()} 条`} tone="violet" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          className={`${fieldClass} w-36 bg-white`}
          value={filter.sceneGroup}
          onChange={(e) => {
            setPage(1);
            setFilter({ ...filter, sceneGroup: e.target.value });
          }}
        >
          <option value="all">全部场景分组</option>
          {Object.entries(SCENE_GROUP_TEXT).map(([key, item]) => (
            <option key={key} value={key}>{item.label}</option>
          ))}
        </select>
        <select
          className={`${fieldClass} w-48 bg-white`}
          value={filter.templateCode}
          onChange={(e) => {
            setPage(1);
            setFilter({ ...filter, templateCode: e.target.value });
          }}
        >
          <option value="all">全部模板</option>
          {templates.map((template) => (
            <option key={template.templateCode} value={template.templateCode}>
              {template.nameCn}
            </option>
          ))}
        </select>
        <select
          className={`${fieldClass} w-32 bg-white`}
          value={filter.status}
          onChange={(e) => {
            setPage(1);
            setFilter({ ...filter, status: e.target.value });
          }}
        >
          <option value="all">全部状态</option>
          <option value="sent">已发送</option>
          <option value="failed">发送失败</option>
        </select>
        <select
          className={`${fieldClass} w-32 bg-white`}
          value={filter.triggerType}
          onChange={(e) => {
            setPage(1);
            setFilter({ ...filter, triggerType: e.target.value });
          }}
        >
          <option value="all">全部触发</option>
          <option value="auto">业务触发</option>
          <option value="test">测试发送</option>
          <option value="broadcast">运营群发</option>
          <option value="manual">人工单发</option>
        </select>
        <input
          className={`${fieldClass} w-32 bg-white`}
          value={filter.userId}
          placeholder="用户 ID"
          onChange={(e) => {
            setPage(1);
            setFilter({ ...filter, userId: e.target.value });
          }}
        />
        <input
          type="date"
          className={`${fieldClass} w-40 bg-white`}
          value={filter.start}
          onChange={(e) => {
            setPage(1);
            setFilter({ ...filter, start: e.target.value });
          }}
        />
        <span className="text-xs text-slate-400">至</span>
        <input
          type="date"
          className={`${fieldClass} w-40 bg-white`}
          value={filter.end}
          onChange={(e) => {
            setPage(1);
            setFilter({ ...filter, end: e.target.value });
          }}
        />
      </div>

      <DataTable
        loading={loading}
        rows={rows}
        rowKey={(row) => row.id}
        emptyText="暂无发送记录"
        columns={[
          {
            key: 'time',
            title: '发送时间',
            frozen: 'left',
            render: (row) => <span className="font-mono text-xs">{formatTime(row.createTime)}</span>,
          },
          {
            key: 'user',
            title: '接收用户',
            render: (row) => (
              <div>
                <span className="text-sm text-slate-950">{row.nickname}</span>
                <p className="font-mono text-xs text-slate-400">ID {row.userId}</p>
              </div>
            ),
          },
          {
            key: 'content',
            title: '推送内容',
            render: (row) => (
              <div className="min-w-[240px] max-w-[360px]">
                <p className="truncate text-sm text-slate-950">{row.title}</p>
                <p className="truncate text-xs text-slate-400">{row.body}</p>
              </div>
            ),
          },
          {
            key: 'sceneGroup',
            title: '场景',
            render: (row) => {
              const item = SCENE_GROUP_TEXT[row.sceneGroup] ?? { label: row.sceneGroup, tone: 'slate' as const };
              return <StatusBadge tone={item.tone}>{item.label}</StatusBadge>;
            },
          },
          { key: 'language', title: '语言', render: (row) => <span className="font-mono text-xs">{row.language}</span> },
          { key: 'triggerType', title: '触发方式', render: (row) => <span className="text-xs text-slate-600">{TRIGGER_TYPE_TEXT[row.triggerType] ?? row.triggerType}</span> },
          {
            key: 'status',
            title: '状态',
            render: (row) => (
              <div>
                <StatusBadge tone={row.status === 'sent' ? 'green' : 'red'}>{row.status === 'sent' ? '已发送' : '失败'}</StatusBadge>
                {row.failReason && <p className="mt-1 max-w-[180px] truncate text-xs text-rose-500">{row.failReason}</p>}
              </div>
            ),
          },
          {
            key: 'read',
            title: '已读',
            render: (row) => <span className="font-mono text-xs text-blue-600">{row.readAt ? formatTime(row.readAt) : '未读'}</span>,
          },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (row) => (
              <Button className="h-8 px-2 text-xs" onClick={() => setDetailTarget(row)}>
                详情
              </Button>
            ),
          },
        ]}
      />

      <Pagination
        page={page}
        totalPages={totalPages}
        total={total}
        limit={pageSize}
        onPageChange={(next) => setPage(next)}
        onLimitChange={(next) => {
          setPage(1);
          setPageSize(next);
        }}
      />

      {detailTarget && (
        <Modal
          title="推送记录详情"
          onClose={() => setDetailTarget(null)}
          widthClass="max-w-2xl"
          footer={<Button onClick={() => setDetailTarget(null)}>关闭</Button>}
        >
          <div className="space-y-3">
            <div className="grid gap-x-6 text-xs text-slate-500 md:grid-cols-2">
              <InfoField label="接收用户" value={`${detailTarget.nickname}（ID ${detailTarget.userId}）`} />
              <InfoField label="模板编码" value={<span className="font-mono">{detailTarget.templateCode}</span>} />
              <InfoField label="场景分组" value={SCENE_GROUP_TEXT[detailTarget.sceneGroup]?.label ?? detailTarget.sceneGroup} />
              <InfoField label="语言" value={detailTarget.language} />
              <InfoField label="触发方式" value={TRIGGER_TYPE_TEXT[detailTarget.triggerType] ?? detailTarget.triggerType} />
              <InfoField label="跳转页面" value={<span className="font-mono">{detailTarget.jumpPage || 'home'}</span>} />
              {detailTarget.relatedNo && <InfoField label="关联单号" value={<span className="font-mono">{detailTarget.relatedNo}</span>} />}
              <InfoField label="发送时间" value={formatTime(detailTarget.createTime)} />
              <InfoField label="阅读时间" value={detailTarget.readAt ? formatTime(detailTarget.readAt) : '未读'} />
              <InfoField
                label="状态"
                value={<StatusBadge tone={detailTarget.status === 'sent' ? 'green' : 'red'}>{detailTarget.status === 'sent' ? '已发送' : '发送失败'}</StatusBadge>}
              />
            </div>
            <div className="rounded-md bg-slate-50 px-4 py-3 text-sm text-slate-700">
              <p className="text-xs text-slate-400">推送标题</p>
              <p className="mt-1">{detailTarget.title}</p>
              <p className="mt-2 text-xs text-slate-400">推送内容</p>
              <p className="mt-1">{detailTarget.body}</p>
            </div>
            {detailTarget.failReason && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
                失败原因：{detailTarget.failReason}
              </div>
            )}
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3. 运营群发：双栏布局（左栏：选模板 → 定人群 → 发送设置；               */
/*    右栏 sticky：消息预览 + 确认并发送汇总）。仅支持人工群发模板          */
/* ------------------------------------------------------------------ */

/** 系统固定人群选项（与后端 resolveAudienceIds 人群口径一致） */
const FIXED_AUDIENCES: Array<{ value: 'all' | 'demo' | 'deposited' | 'real_traders' | 'country'; label: string; desc: string }> = [
  { value: 'all', label: '注册用户', desc: '全部启用中的注册用户' },
  { value: 'demo', label: '模拟交易用户（未入金）', desc: '尚无真实账户入金记录的用户' },
  { value: 'deposited', label: '入金用户', desc: '真实账户累计充值大于 0 的用户' },
  { value: 'real_traders', label: '真实交易用户', desc: '有真实账户成交订单的用户' },
  { value: 'country', label: '国家地区用户', desc: '按开户资料国家/地区圈选' },
];

interface AudiencePayload {
  type: 'all' | 'demo' | 'deposited' | 'real_traders' | 'country' | 'custom';
  country?: string;
  userIds?: number[];
}

interface ScheduledTask {
  id: number;
  templateCode: string;
  templateName: string;
  title: string;
  audienceType: string;
  audienceText: string;
  language: string;
  scheduleTime: string;
  status: 'pending' | 'queued' | 'sent' | 'cancelled' | 'failed';
  sentCount: number;
  failReason: string | null;
  createTime: string;
}

const SCHEDULED_STATUS: Record<string, { label: string; tone: 'yellow' | 'green' | 'blue' | 'slate' | 'red' }> = {
  pending: { label: '待发送', tone: 'yellow' },
  queued: { label: '发送中', tone: 'blue' },
  sent: { label: '已发送', tone: 'green' },
  cancelled: { label: '已撤回', tone: 'slate' },
  failed: { label: '发送失败', tone: 'red' },
};

/** 解析用户 ID 列表：取每行第一列纯数字（逗号/分号/Tab 分隔均可），首行非数字按表头跳过 */
function parseUserIds(text: string): { ids: number[]; skipped: number } {
  const ids: number[] = [];
  let skipped = 0;
  let headerChecked = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const firstCol = line.split(/[,;\t]/)[0].trim().replace(/^"|"$/g, '');
    if (!headerChecked) {
      headerChecked = true;
      if (!/^\d+$/.test(firstCol)) continue; // 表头行
    }
    if (/^\d+$/.test(firstCol)) ids.push(Number(firstCol));
    else skipped += 1;
  }
  return { ids: [...new Set(ids)], skipped };
}

/** Date → datetime-local 输入值（本地时区） */
function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function PushBroadcastManagement() {
  const [templates, setTemplates] = useState<PushTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  // 步骤 1：模板
  const [templateCode, setTemplateCode] = useState('');
  // 步骤 2：预览语言
  const [previewLang, setPreviewLang] = useState<SupportedLang>('zh-CN');
  // 步骤 3：人群
  const [audienceMode, setAudienceMode] = useState<'fixed' | 'custom'>('fixed');
  const [fixedType, setFixedType] = useState<(typeof FIXED_AUDIENCES)[number]['value']>('all');
  const [countries, setCountries] = useState<string[]>([]);
  const [country, setCountry] = useState('');
  const [customText, setCustomText] = useState('');
  const [customIds, setCustomIds] = useState<number[]>([]);
  const [customWarn, setCustomWarn] = useState('');
  const [language, setLanguage] = useState('all');
  const [audienceCount, setAudienceCount] = useState<number | null>(null);
  const [countLoading, setCountLoading] = useState(false);
  // 步骤 4：发送
  const [sendMode, setSendMode] = useState<'now' | 'scheduled'>('now');
  const [scheduleTime, setScheduleTime] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  // 定时发送任务列表
  const [scheduledTasks, setScheduledTasks] = useState<ScheduledTask[]>([]);
  const [scheduledLoading, setScheduledLoading] = useState(true);

  const fetchScheduled = useCallback(async () => {
    setScheduledLoading(true);
    try {
      const response = await apiClient.get('/admin/notifications/scheduled');
      setScheduledTasks(extractData<{ items: ScheduledTask[] }>(response)?.items ?? []);
    } catch {
      setScheduledTasks([]);
    } finally {
      setScheduledLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiClient.get('/admin/notifications/templates?triggerType=manual'),
      apiClient.get('/admin/notifications/audience-countries').catch(() => null),
    ])
      .then(([templateRes, countryRes]) => {
        const list = (extractData<PushTemplate[]>(templateRes) ?? []).filter((row) => row.isEnabled);
        setTemplates(list);
        setTemplateCode((prev) => prev || list[0]?.templateCode || '');
        if (countryRes) setCountries(extractData<string[]>(countryRes) ?? []);
      })
      .catch(() => setToast({ message: '人工模板列表加载失败，请确认后端服务已启动', type: 'error' }))
      .finally(() => setLoading(false));
    void fetchScheduled();
  }, [fetchScheduled]);

  // 流失名单一键「送入群发」：来自数据中心留存页的 userIds，预填自定义人群
  const location = useLocation();
  useEffect(() => {
    const state = location.state as { userIds?: number[] } | null;
    if (state?.userIds?.length) {
      setAudienceMode('custom');
      handleCustomText(state.userIds.join(','));
      window.history.replaceState({}, '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedSummary = templates.find((row) => row.templateCode === templateCode) ?? null;

  // 多语言预览需要全量文案：选中模板后按需拉取详情（列表默认仅返回摘要）
  const [selectedDetail, setSelectedDetail] = useState<PushTemplate | null>(null);
  useEffect(() => {
    if (!templateCode) {
      setSelectedDetail(null);
      return;
    }
    let alive = true;
    apiClient
      .get(`/admin/notifications/templates/${templateCode}`)
      .then((response) => {
        if (alive) setSelectedDetail(extractData<PushTemplate>(response) ?? null);
      })
      .catch(() => {
        if (alive) setSelectedDetail(null);
      });
    return () => {
      alive = false;
    };
  }, [templateCode]);
  // 详情未就绪时回退摘要（预览语言缺省回退中文/英文，摘要已含）
  const selectedTemplate = selectedDetail ?? selectedSummary;

  // 当前人群请求体（未选择完整则 null）
  const audience = useMemo<AudiencePayload | null>(() => {
    if (audienceMode === 'fixed') {
      if (fixedType === 'country') {
        if (!country.trim()) return null;
        return { type: 'country', country: country.trim() };
      }
      return { type: fixedType };
    }
    if (!customIds.length) return null;
    return { type: 'custom', userIds: customIds };
  }, [audienceMode, fixedType, country, customIds]);
  const audienceKey = JSON.stringify(audience);

  // 预计覆盖人数（防抖 400ms）
  useEffect(() => {
    if (!audienceKey || audienceKey === 'null') {
      setAudienceCount(null);
      return;
    }
    const timer = setTimeout(async () => {
      setCountLoading(true);
      try {
        const response = await apiClient.post('/admin/notifications/audience-count', {
          audience: JSON.parse(audienceKey) as AudiencePayload,
          language: language === 'all' ? undefined : language,
        });
        setAudienceCount(extractData<{ count: number }>(response)?.count ?? null);
      } catch {
        setAudienceCount(null);
      } finally {
        setCountLoading(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [audienceKey, language]);

  /** 解析结果应用（>10000 个提示过大并清空） */
  const applyParsedIds = (ids: number[], skipped: number, source: string) => {
    if (ids.length > 10000) {
      setCustomWarn(`${source}解析出 ${ids.length} 个用户 ID，超过 10000 个上限，请拆分后导入`);
      setCustomIds([]);
      return;
    }
    setCustomIds(ids);
    setCustomWarn(skipped > 0 ? `已解析 ${ids.length} 个有效用户 ID（去重后），跳过 ${skipped} 行无效数据` : '');
  };

  const handleCustomText = (text: string) => {
    setCustomText(text);
    const { ids, skipped } = parseUserIds(text);
    applyParsedIds(ids, skipped, '粘贴内容');
  };

  const handleCsvFile = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const { ids, skipped } = parseUserIds(String(reader.result ?? ''));
      applyParsedIds(ids, skipped, `文件「${file.name}」`);
    };
    reader.readAsText(file);
  };

  const validateBeforeSend = (): string => {
    if (!selectedTemplate) return '请先选择推送模板';
    if (audienceMode === 'fixed' && fixedType === 'country' && !country.trim()) return '请选择国家/地区';
    if (audienceMode === 'custom' && customIds.length === 0) return '请粘贴或导入至少一个有效用户 ID';
    if (sendMode === 'scheduled') {
      if (!scheduleTime) return '请选择定时发送时间';
      const time = new Date(scheduleTime).getTime();
      if (Number.isNaN(time)) return '定时发送时间格式不正确';
      if (time <= Date.now() + 60_000) return '定时发送时间须晚于当前时间 1 分钟以上';
    }
    return '';
  };

  const submit = async () => {
    const problem = validateBeforeSend();
    if (problem) {
      setError(problem);
      setConfirmOpen(false);
      return;
    }
    setSending(true);
    try {
      const response = await apiClient.post('/admin/notifications/broadcast', {
        templateCode,
        language: language === 'all' ? undefined : language,
        audience,
        scheduleTime: sendMode === 'scheduled' ? new Date(scheduleTime).toISOString() : undefined,
      });
      const data = extractData<{ sent?: number; scheduled?: boolean; queued?: boolean }>(response);
      setConfirmOpen(false);
      if (data?.scheduled) {
        setToast({ message: '已创建定时发送任务，到点自动发送；可在页面下方「定时发送任务」中查看或撤回', type: 'success' });
        void fetchScheduled();
      } else if (data?.queued) {
        setToast({ message: '群发任务已提交，后台分批发送中；可在「定时发送任务」页查看「发送中」任务进度，完成后在「发送记录」查看结果', type: 'success' });
        void fetchScheduled();
      } else {
        setToast({ message: `群发完成：已向 ${data?.sent ?? 0} 位用户发送，可在「发送记录」页查看结果`, type: 'success' });
      }
    } catch (err) {
      const message = (err as { response?: { data?: { msg?: string } } })?.response?.data?.msg;
      setError(message || '群发失败，请重试');
      setConfirmOpen(false);
    } finally {
      setSending(false);
    }
  };

  const handleCancelTask = async (task: ScheduledTask) => {
    if (!window.confirm(`确认撤回定时任务 #${task.id}（${task.templateName}，计划 ${formatTime(task.scheduleTime)} 发送）？`)) {
      return;
    }
    try {
      await apiClient.post(`/admin/notifications/scheduled/${task.id}/cancel`, {});
      setToast({ message: `定时任务 #${task.id} 已撤回`, type: 'success' });
      void fetchScheduled();
    } catch (err) {
      const message = (err as { response?: { data?: { msg?: string } } })?.response?.data?.msg;
      setToast({ message: message || '撤回失败，请重试', type: 'error' });
    }
  };

  // 三语预览（未填变量原样展示占位符）
  const previewTitle = selectedTemplate?.titleI18n?.[previewLang] ?? selectedTemplate?.titleI18n?.['zh-CN'] ?? '';
  const previewBody = selectedTemplate?.bodyI18n?.[previewLang] ?? selectedTemplate?.bodyI18n?.['zh-CN'] ?? '';

  const audienceText =
    audienceMode === 'fixed'
      ? fixedType === 'country'
        ? `国家/地区用户（${country || '未选择'}）`
        : FIXED_AUDIENCES.find((item) => item.value === fixedType)?.label ?? fixedType
      : `自定义用户群体（${customIds.length} 人）`;
  const languageText = language === 'all' ? '按用户语言自动匹配' : LANG_LABEL[language as SupportedLang];
  const sendModeText = sendMode === 'now' ? '立即发送' : `定时发送 · ${formatTime(scheduleTime)}`;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-700">
        面向批量用户的运营手动推送。仅可使用「推送模板」中
        <span className="mx-1 rounded bg-amber-500 px-1.5 py-0.5 text-white">人工群发</span>
        类型的模板；支持立即发送与定时发送（待发送任务可撤回）。发送后写入用户 APP 消息中心与发送记录。
      </div>

      {loading ? (
        <div className="rounded-md border border-slate-200 bg-white py-16 text-center text-sm text-slate-400">加载中...</div>
      ) : templates.length === 0 ? (
        <div className="flex flex-col items-center rounded-md border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <Megaphone className="mb-3 h-10 w-10 text-slate-300" />
          <p className="text-sm font-medium text-slate-700">还没有可用的人工群发模板</p>
          <p className="mt-1 text-xs text-slate-400">请先到「消息管理 → 推送模板」页点击「新建人工模板」创建</p>
        </div>
      ) : (
        <>
          <div className="grid items-start gap-4 lg:grid-cols-3">
            {/* 左栏（约 2/3）：选模板 → 定人群 → 发送设置 */}
            <div className="space-y-4 lg:col-span-2">
              {/* 步骤 1：选择推送模板（下拉） */}
              <div className="rounded-md border border-slate-200 bg-white p-4">
                <StepHeader index={1} title="选择推送模板" desc="从人工群发模板中选择（仅显示启用中的模板）" />
                <select
                  className={`${fieldClass} mt-3 w-full bg-white`}
                  value={templateCode}
                  onChange={(e) => setTemplateCode(e.target.value)}
                >
                  {templates.map((template) => (
                    <option key={template.templateCode} value={template.templateCode}>
                      {`${template.nameCn}（${template.templateCode}）`}
                    </option>
                  ))}
                </select>
                {selectedTemplate && (
                  <div className="mt-2.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-slate-950">{selectedTemplate.nameCn}</span>
                      <span className="font-mono text-slate-400">{selectedTemplate.templateCode}</span>
                      <StatusBadge tone={selectedTemplate.isEnabled ? 'green' : 'slate'}>{selectedTemplate.isEnabled ? '启用' : '停用'}</StatusBadge>
                    </div>
                    <p className="mt-1.5 text-slate-500">
                      APP 跳转：{selectedTemplate.jumpPageLabel || JUMP_PAGE_LABEL_MAP[selectedTemplate.jumpPage] || selectedTemplate.jumpPage || 'home'}
                      <span className="ml-2 font-mono text-slate-400">{selectedTemplate.jumpPage || 'home'}</span>
                      <span className="ml-3">
                        Web 跳转：
                        {selectedTemplate.jumpPageWeb
                          ? selectedTemplate.jumpPageWeb === 'none'
                            ? '不跳转'
                            : selectedTemplate.jumpPageWebLabel ||
                              WEB_JUMP_PAGE_LABEL_MAP[selectedTemplate.jumpPageWeb] ||
                              selectedTemplate.jumpPageWeb
                          : '按 APP 自动映射'}
                      </span>
                      <span className="ml-3">变量：{selectedTemplate.variables.length === 0 ? '无' : selectedTemplate.variables.map((item) => `{{${item.key}}}`).join(' ')}</span>
                    </p>
                  </div>
                )}
              </div>

              {/* 步骤 2：选择发送人群 */}
              {selectedTemplate && (
                <div className="rounded-md border border-slate-200 bg-white p-4">
                  <StepHeader index={2} title="选择发送人群" desc="系统固定人群或导入自定义用户，实时统计预计覆盖人数" />
                  <div className="mt-3 space-y-3">
                    {/* 人群类型 Tab */}
                    <div className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
                      {([['fixed', '系统固定人群'], ['custom', '自定义用户群体']] as const).map(([value, label]) => (
                        <button
                          key={value}
                          onClick={() => setAudienceMode(value)}
                          className={`flex-1 rounded px-3 py-1.5 text-xs transition ${
                            audienceMode === value ? 'bg-blue-600 font-medium text-white' : 'text-slate-500 hover:bg-white hover:text-slate-700'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {audienceMode === 'fixed' ? (
                      <div className="space-y-2">
                        <div className="grid gap-2 sm:grid-cols-2">
                          {FIXED_AUDIENCES.map((item) => {
                            const active = fixedType === item.value;
                            return (
                              <button
                                key={item.value}
                                onClick={() => setFixedType(item.value)}
                                className={`flex items-center gap-2 rounded-md border px-3 py-2 text-left transition ${
                                  active ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                <span
                                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                    active ? 'border-blue-600' : 'border-slate-300'
                                  }`}
                                >
                                  {active && <span className="h-2 w-2 rounded-full bg-blue-600" />}
                                </span>
                                <span className="min-w-0">
                                  <span className={`block truncate text-sm ${active ? 'font-medium text-slate-950' : 'text-slate-700'}`}>{item.label}</span>
                                  <span className="block truncate text-xs text-slate-400">{item.desc}</span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        {fixedType === 'country' && (
                          <div>
                            <label className="mb-1 block text-xs text-slate-500">国家 / 地区</label>
                            <select className={`${fieldClass} bg-white`} value={country} onChange={(e) => setCountry(e.target.value)}>
                              <option value="">请选择国家/地区</option>
                              {countries.map((item) => (
                                <option key={item} value={item}>{item}</option>
                              ))}
                            </select>
                            {countries.length === 0 && <p className="mt-1 text-xs text-slate-400">暂无可选国家（用户尚未填写开户资料）</p>}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div>
                          <label className="mb-1 block text-xs text-slate-500">粘贴用户 ID（每行一个，或逗号分隔）</label>
                          <textarea
                            className={textareaClass}
                            rows={4}
                            value={customText}
                            onChange={(e) => handleCustomText(e.target.value)}
                            placeholder={'80000000\n80000001\n或 80000000,80000001'}
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-600 transition hover:border-blue-400 hover:text-blue-600">
                            <Upload className="h-3.5 w-3.5" />
                            上传 CSV 文件（取每行第一列用户 ID，自动跳过表头）
                            <input type="file" accept=".csv,.txt" className="hidden" onChange={(e) => handleCsvFile(e.target.files?.[0] ?? null)} />
                          </label>
                          {customIds.length > 0 && <span className="text-xs text-emerald-600">已解析 {customIds.length} 个有效用户 ID</span>}
                        </div>
                        {customWarn && <p className="text-xs text-amber-600">{customWarn}</p>}
                      </div>
                    )}

                    {/* 发送语言 */}
                    <div>
                      <label className="mb-1 block text-xs text-slate-500">发送语言</label>
                      <select className={`${fieldClass} bg-white`} value={language} onChange={(e) => setLanguage(e.target.value)}>
                        <option value="all">按用户语言自动匹配</option>
                        {SUPPORTED_LANGS.map((lang) => (
                          <option key={lang} value={lang}>{LANG_LABEL[lang]}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* 步骤 3：发送设置 */}
              {selectedTemplate && (
                <div className="rounded-md border border-slate-200 bg-white p-4">
                  <StepHeader index={3} title="发送设置" desc="立即发送实时送达；定时发送到点自动执行，待发送任务可撤回" />
                  <div className="mt-3 space-y-3">
                    <div className="flex gap-2">
                      {([['now', '立即发送'], ['scheduled', '定时发送']] as const).map(([value, label]) => (
                        <button
                          key={value}
                          onClick={() => setSendMode(value)}
                          className={`rounded-md border px-3 py-1.5 text-xs transition ${
                            sendMode === value ? 'border-blue-600 bg-blue-50 font-medium text-blue-700' : 'border-slate-200 text-slate-500 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {sendMode === 'scheduled' && (
                      <div>
                        <label className="mb-1 block text-xs text-slate-500">定时发送时间（须晚于当前时间 1 分钟以上）</label>
                        <input
                          type="datetime-local"
                          className={`${fieldClass} w-64 bg-white`}
                          value={scheduleTime}
                          min={toLocalInputValue(new Date(Date.now() + 2 * 60_000))}
                          onChange={(e) => setScheduleTime(e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 右栏（约 1/3，sticky）：消息预览 + 确认并发送 */}
            <div className="space-y-4 lg:col-span-1 lg:sticky lg:top-4">
              {/* 消息预览（语言 tab 压缩高度） */}
              {selectedTemplate && (
                <div className="rounded-md border border-slate-200 bg-white p-4">
                  <div className="text-sm font-semibold text-slate-800">消息预览</div>
                  <p className="mt-0.5 text-xs text-slate-400">切换语言查看三语文案，占位符在发送时按用户数据渲染</p>
                  <div className="mt-2 flex gap-1 border-b border-slate-200">
                    {SUPPORTED_LANGS.map((lang) => (
                      <button
                        key={lang}
                        className={`-mb-px border-b-2 px-2.5 py-1.5 text-xs ${
                          previewLang === lang ? 'border-blue-600 font-medium text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                        }`}
                        onClick={() => setPreviewLang(lang)}
                      >
                        {LANG_LABEL[lang]}
                      </button>
                    ))}
                  </div>
                  {/* 手机风格消息预览 */}
                  <div className="mt-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="mb-2 text-center text-[10px] text-slate-400">APP 消息中心</p>
                      <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-950">{previewTitle || '推送标题'}</p>
                          <span className="shrink-0 text-[10px] text-slate-400">现在</span>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-slate-600">{previewBody || '推送内容预览'}</p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 步骤 4：确认并发送（汇总信息 + 发送按钮） */}
              {selectedTemplate && (
                <div className="rounded-md border border-slate-200 bg-white p-4">
                  <StepHeader index={4} title="确认并发送" desc="核对汇总信息后发送" />
                  <div className="mt-3 space-y-1.5 rounded-md bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                    <p>模板：<span className="font-medium text-slate-800">{selectedTemplate.nameCn}</span><span className="ml-2 font-mono">{selectedTemplate.templateCode}</span></p>
                    <p>人群：{audienceText}</p>
                    <p>语言：{languageText}</p>
                    <p>发送方式：{sendModeText}</p>
                    <p>
                      预计覆盖：
                      <span className="mx-1 font-semibold text-blue-600">
                        {countLoading ? '…' : audienceMode === 'fixed' && fixedType === 'country' && !country ? '-' : (audienceCount ?? '-')}
                      </span>
                      人
                      {audienceMode === 'fixed' && fixedType === 'country' && !country && <span className="ml-1 text-slate-400">（请先选择国家/地区）</span>}
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    className="mt-3 w-full"
                    onClick={() => {
                      const problem = validateBeforeSend();
                      if (problem) {
                        setError(problem);
                        return;
                      }
                      setError('');
                      setConfirmOpen(true);
                    }}
                    disabled={sending}
                  >
                    <Send className="h-4 w-4" />
                    {sendMode === 'now' ? '发送群发' : '创建定时任务'}
                  </Button>
                  {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
                </div>
              )}
            </div>
          </div>

          {/* 发送确认弹窗 */}
          {confirmOpen && selectedTemplate && (
            <Modal
              title={sendMode === 'now' ? '确认发送群发？' : '确认创建定时发送任务？'}
              onClose={() => setConfirmOpen(false)}
              widthClass="max-w-md"
              footer={
                <>
                  <Button onClick={() => setConfirmOpen(false)}>再检查一下</Button>
                  <Button variant="primary" onClick={() => void submit()} disabled={sending}>
                    {sendMode === 'now' ? '确认发送' : '确认创建'}
                  </Button>
                </>
              }
            >
              <div className="space-y-2 text-sm text-slate-600">
                <p>{sendMode === 'now' ? '即将向以下人群发送推送，发送后不可撤回：' : '到点后系统将自动向以下人群发送推送：'}</p>
                <div className="rounded-md bg-slate-50 px-3 py-2 text-xs">
                  <p>模板：{selectedTemplate.nameCn}（{selectedTemplate.templateCode}）</p>
                  <p className="mt-1">标题：{previewTitle}</p>
                  <p className="mt-1">内容：{previewBody}</p>
                  <p className="mt-1">人群：{audienceText}</p>
                  <p className="mt-1">语言：{languageText}</p>
                  <p className="mt-1">发送方式：{sendModeText}</p>
                  {audienceCount !== null && <p className="mt-1">预计覆盖：{audienceCount} 人</p>}
                </div>
              </div>
            </Modal>
          )}
        </>
      )}

      {/* 定时发送任务列表（表格卡样式，与页面其它表格一致） */}
      <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <div className="text-sm font-semibold text-slate-800">定时发送任务</div>
            <p className="mt-0.5 text-xs text-slate-400">待发送任务在计划时间到点自动执行，可提前撤回</p>
          </div>
          <Button className="h-8 px-2 text-xs" onClick={() => void fetchScheduled()}>
            <RefreshCw className="h-3.5 w-3.5" />
            刷新
          </Button>
        </div>
        <div className="px-4 py-3">
          <DataTable
            loading={scheduledLoading}
            rows={scheduledTasks}
            rowKey={(row) => row.id}
            emptyText="暂无定时发送任务，创建后将在计划时间自动发送"
            columns={[
              {
                key: 'template',
                title: '推送模板',
                frozen: 'left',
                render: (row) => (
                  <div className="min-w-[160px]">
                    <p className="truncate text-sm text-slate-950">{row.templateName}</p>
                    <p className="font-mono text-xs text-slate-400">{row.templateCode}</p>
                  </div>
                ),
              },
              { key: 'audience', title: '人群', render: (row) => <span className="text-xs text-slate-600">{row.audienceText}</span> },
              { key: 'language', title: '语言', render: (row) => <span className="font-mono text-xs">{row.language === 'all' ? '全部语言' : row.language}</span> },
              { key: 'scheduleTime', title: '计划发送时间', render: (row) => <span className="font-mono text-xs">{formatTime(row.scheduleTime)}</span> },
              {
                key: 'status',
                title: '状态',
                render: (row) => {
                  const item = SCHEDULED_STATUS[row.status] ?? { label: row.status, tone: 'slate' as const };
                  return (
                    <div>
                      <StatusBadge tone={item.tone}>{item.label}</StatusBadge>
                      {row.failReason && <p className="mt-1 max-w-[180px] truncate text-xs text-rose-500" title={row.failReason}>{row.failReason}</p>}
                    </div>
                  );
                },
              },
              { key: 'sentCount', title: '已发送人数', render: (row) => <span className="font-mono text-xs">{row.status === 'sent' ? row.sentCount : '-'}</span> },
              {
                key: 'action',
                title: '操作',
                frozen: 'right',
                render: (row) =>
                  row.status === 'pending' ? (
                    <Button variant="danger" className="h-8 px-2 text-xs" onClick={() => void handleCancelTask(row)}>
                      撤回
                    </Button>
                  ) : (
                    <span className="text-xs text-slate-300">-</span>
                  ),
              },
            ]}
          />
        </div>
      </div>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

/** 步骤标题 */
function StepHeader({ index, title, desc }: { index: number; title: string; desc: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">{index}</span>
      <span className="text-sm font-medium text-slate-950">{title}</span>
      <span className="truncate text-xs text-slate-400">{desc}</span>
    </div>
  );
}

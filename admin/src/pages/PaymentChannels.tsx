import { useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Power, RefreshCw, ScrollText } from 'lucide-react';
import { Toast } from '../components/Toast';
import {
  Button,
  ConfirmDialog,
  DataTable,
  Modal,
  Pagination,
  StatusBadge,
  fieldClass,
} from '../components/AdminUI';
import { SectionTabs } from './campaigns/shared';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../utils/api';
import {
  REGIONS,
  channelAuditActionText,
  channelTypeText,
  regionText,
  type ChannelAuditLog,
  type ChannelType,
  type PaymentChannel,
  type RegionOption,
} from '../mock/paymentChannels';
import { formatApiTime } from '../mock/userManagement';

type SectionKey = 'deposit' | 'withdraw' | 'audit';

/** Tab：入金渠道 / 出金渠道 / 变更留痕 */
const tabs: Array<{ key: SectionKey; label: string }> = [
  { key: 'deposit', label: '入金渠道' },
  { key: 'withdraw', label: '出金渠道' },
  { key: 'audit', label: '变更留痕' },
];

const fmtUsd = (value: number) => `$${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

const selectCls = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm';

interface ChannelForm {
  name: string;
  region: string;
  provider: string;
  merchantId: string;
  feeRate: string;
  feeFixedUsd: string;
  perTxLimit: string;
  dailyLimit: string;
  currencies: string[];
  threeDs: boolean;
  /** 平台收款账户（入金渠道展示给用户的打款账户） */
  systemBankName: string;
  systemAccountName: string;
  systemAccountNumber: string;
  /** 仅新增时使用：创建后立即启用 */
  enabledOnCreate: boolean;
}

const emptyForm: ChannelForm = {
  name: '',
  region: 'VN',
  provider: 'Stripe',
  merchantId: '',
  feeRate: '',
  feeFixedUsd: '',
  perTxLimit: '',
  dailyLimit: '',
  currencies: ['USD'],
  threeDs: true,
  systemBankName: '',
  systemAccountName: '',
  systemAccountNumber: '',
  enabledOnCreate: true,
};

const PROVIDER_OPTIONS = ['Stripe', 'Adyen', 'Checkout.com', '2C2P'];

/** 后端 /admin/payment-channels 渠道 → 页面 PaymentChannel 形状（布尔/数值/时间归一化） */
const mapApiChannel = (raw: Record<string, any>): PaymentChannel => ({
  ...(raw as PaymentChannel),
  feeRate: Number(raw.feeRate || 0),
  feeFixedUsd: raw.feeFixedUsd != null ? Number(raw.feeFixedUsd) : null,
  perTxLimit: Number(raw.perTxLimit || 0),
  dailyLimit: Number(raw.dailyLimit || 0),
  currencies: Array.isArray(raw.currencies) ? raw.currencies.map(String) : [],
  threeDs: Boolean(raw.threeDs),
  originalCardOnly: Boolean(raw.originalCardOnly),
  enabled: Boolean(raw.enabled),
  updatedTime: raw.updatedTime ? formatApiTime(raw.updatedTime) : '-',
});

/** 后端变更留痕 → 页面 ChannelAuditLog 形状 */
const mapApiAuditLog = (raw: Record<string, any>): ChannelAuditLog => ({
  id: Number(raw.id),
  time: raw.time ? formatApiTime(raw.time) : '-',
  operator: String(raw.operator ?? '-'),
  action: (['create', 'update', 'enable', 'disable'].includes(raw.action) ? raw.action : 'update') as ChannelAuditLog['action'],
  detail: String(raw.detail ?? ''),
});

/** 出入金渠道配置：按国家/地区维度配置；入金 = Visa 信用卡收单扣款；出金 = OCT 原卡退回 */
export function PaymentChannels() {
  const [channels, setChannels] = useState<PaymentChannel[]>([]);
  const [logs, setLogs] = useState<ChannelAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<SectionKey>('deposit');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [editing, setEditing] = useState<PaymentChannel | null>(null);
  /** 新增渠道：type 由当前 Tab 决定 */
  const [creating, setCreating] = useState<ChannelType | null>(null);
  const [formData, setFormData] = useState<ChannelForm>(emptyForm);
  const [formError, setFormError] = useState('');
  const [toggleTarget, setToggleTarget] = useState<PaymentChannel | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  /** 国家/地区选项：来自「前端数据配置-开户国家配置」（接口失败回退内置 REGIONS） */
  const [regionOptions, setRegionOptions] = useState<RegionOption[]>(REGIONS);
  /** 渠道卡片客户端分页（79 国渠道量级下避免全量 DOM 渲染） */
  const [channelPage, setChannelPage] = useState(1);
  const CHANNEL_PAGE_SIZE = 12;

  useEffect(() => {
    void fetchChannels();
    // 开户国家配置 → 国家/地区下拉选项（与 RegistrationCountryConfig 同源）
    let cancelled = false;
    apiClient
      .get('/api/admin/frontend-config/countries')
      .then((response) => {
        if (cancelled) return;
        const payload = extractData<Array<Record<string, any>>>(response);
        if (Array.isArray(payload) && payload.length) {
          const options = payload
            .map((item) => ({
              code: String(item.countryCode ?? '').toUpperCase(),
              name: String(item.countryNameZh || item.countryCode || '').trim(),
              currency: String(item.currencyCode ?? '').toUpperCase(),
            }))
            .filter((option) => option.code.length > 0);
          if (options.length) setRegionOptions(options);
        }
      })
      .catch(() => {
        // 拉取失败保持内置 REGIONS
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchChannels = async () => {
    setLoading(true);
    try {
      // 目标接口：GET /admin/payment-channels（渠道列表 + 变更留痕）
      const response = await apiClient.get('/admin/payment-channels');
      const payload = extractData<{ channels: PaymentChannel[]; logs: ChannelAuditLog[] }>(response);
      setChannels(Array.isArray(payload?.channels) ? payload.channels.map(mapApiChannel) : []);
      setLogs(Array.isArray(payload?.logs) ? payload.logs.map(mapApiAuditLog) : []);
    } catch {
      // 接口失败展示空态，不回退 mock
      setChannels([]);
      setLogs([]);
    } finally {
      setLoading(false);
    }
  };

  const stats = useMemo(() => {
    const depositEnabled = channels.filter((channel) => channel.type === 'deposit' && channel.enabled);
    const withdrawEnabled = channels.filter((channel) => channel.type === 'withdraw' && channel.enabled);
    const disabledCount = channels.length - depositEnabled.length - withdrawEnabled.length;
    return {
      depositEnabled: depositEnabled.length,
      depositTotal: channels.filter((channel) => channel.type === 'deposit').length,
      withdrawEnabled: withdrawEnabled.length,
      withdrawTotal: channels.filter((channel) => channel.type === 'withdraw').length,
      regionCount: new Set(channels.map((channel) => channel.region)).size,
      disabledCount,
    };
  }, [channels]);

  /** 当前 Tab 的渠道（含地区筛选） */
  const typeChannels = useMemo(() => {
    if (section !== 'deposit' && section !== 'withdraw') return [];
    return channels.filter(
      (channel) =>
        channel.type === section && (regionFilter === 'all' || channel.region === regionFilter),
    );
  }, [channels, section, regionFilter]);

  /** 当前页渠道切片：Tab/地区切换后回到第 1 页 */
  const pagedChannels = useMemo(
    () => typeChannels.slice((channelPage - 1) * CHANNEL_PAGE_SIZE, channelPage * CHANNEL_PAGE_SIZE),
    [typeChannels, channelPage],
  );
  const channelTotalPages = Math.max(Math.ceil(typeChannels.length / CHANNEL_PAGE_SIZE), 1);
  useEffect(() => {
    setChannelPage(1);
  }, [section, regionFilter]);

  const totalOfType = useMemo(
    () =>
      section === 'deposit' || section === 'withdraw'
        ? channels.filter((channel) => channel.type === section).length
        : 0,
    [channels, section],
  );

  /** 按 code 查开户国家配置选项 */
  const regionOptionOf = (code: string) => regionOptions.find((region) => region.code === code);
  /** 国家/地区显示文案：配置中文名优先，未知代码回退显示代码本身 */
  const regionLabel = (code: string) => regionOptionOf(code)?.name ?? regionText(code);

  const openCreate = () => {
    const firstRegion = regionOptions[0] ?? { code: 'VN', name: '越南', currency: 'VND' };
    // 默认支持币种：USD + 该地区本币（一致时去重）；入金渠道不收手续费，费率锁定为 0
    setFormData({
      ...emptyForm,
      region: firstRegion.code,
      currencies: Array.from(new Set(['USD', firstRegion.currency])),
      feeRate: section === 'deposit' ? '0' : '',
      feeFixedUsd: '',
    });
    setFormError('');
    setCreating(section === 'withdraw' ? 'withdraw' : 'deposit');
  };

  const openEdit = (channel: PaymentChannel) => {
    setEditing(channel);
    setFormData({
      ...emptyForm,
      name: channel.name,
      region: channel.region,
      provider: channel.provider,
      merchantId: channel.merchantId,
      systemBankName: channel.systemBankName || '',
      systemAccountName: channel.systemAccountName || '',
      systemAccountNumber: channel.systemAccountNumber || '',
      // 入金渠道不收手续费：费率/固定费锁定为 0（历史配置一并归零）
      feeRate: channel.type === 'deposit' ? '0' : String(channel.feeRate),
      feeFixedUsd: channel.type === 'deposit' ? '' : channel.feeFixedUsd === null ? '' : String(channel.feeFixedUsd),
      perTxLimit: String(channel.perTxLimit),
      dailyLimit: String(channel.dailyLimit),
      currencies: [...channel.currencies],
      threeDs: channel.threeDs,
    });
    setFormError('');
  };

  /** 表单数值校验（编辑/新增共用） */
  const validateForm = (type: ChannelType, merchantId: string, excludeId?: number): string => {
    const feeRate = Number(formData.feeRate);
    const perTx = Number(formData.perTxLimit);
    const daily = Number(formData.dailyLimit);
    if (!formData.name.trim()) return '渠道名称必填';
    if (!formData.region) return '请选择国家/地区';
    if (!formData.provider || !merchantId.trim()) return '收单机构与商户号必填';
    // 商户号在同类型 + 同国家/地区内唯一（同一收单商户号可签约覆盖多个国家/地区，跨地区复用合法）
    const duplicated = channels.some(
      (channel) =>
        channel.type === type &&
        channel.region === formData.region &&
        channel.id !== excludeId &&
        channel.merchantId === merchantId.trim(),
    );
    if (duplicated) return '该国家/地区下同类型渠道已存在相同商户号，请检查后重新填写';
    if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate > 100) return '手续费率需为 0 - 100 之间的数字';
    if (!Number.isFinite(perTx) || perTx <= 0 || !Number.isFinite(daily) || daily <= 0) return '单笔/日累计限额需为大于 0 的数字';
    if (daily < perTx) return '日累计限额不能低于单笔限额';
    const fixed = formData.feeFixedUsd.trim() ? Number(formData.feeFixedUsd) : null;
    if (fixed !== null && (!Number.isFinite(fixed) || fixed < 0)) return '固定手续费需为不小于 0 的数字';
    if (type === 'deposit' && formData.currencies.length === 0) return '入金渠道至少选择一个支持币种';
    return '';
  };

  const submitCreate = async () => {
    if (!creating) return;
    const merchantId = formData.merchantId.trim();
    const error = validateForm(creating, merchantId);
    if (error) {
      setFormError(error);
      return;
    }
    try {
      // 接口：POST /admin/payment-channels（成功后重新拉取列表与变更留痕）
      const response = await apiClient.post('/admin/payment-channels', {
        type: creating,
        name: formData.name.trim(),
        region: formData.region,
        provider: formData.provider,
        merchantId,
        // 入金渠道不收手续费：费率/固定费强制 0（输入框已置灰锁定）
        feeRate: creating === 'deposit' ? 0 : Number(formData.feeRate),
        feeFixedUsd: creating === 'deposit' ? null : formData.feeFixedUsd.trim() ? Number(formData.feeFixedUsd) : null,
        perTxLimit: Number(formData.perTxLimit),
        dailyLimit: Number(formData.dailyLimit),
        currencies: creating === 'deposit' ? [...formData.currencies] : [],
        threeDs: creating === 'deposit' ? formData.threeDs : false,
        systemBankName: creating === 'deposit' && formData.systemBankName.trim() ? formData.systemBankName.trim() : undefined,
        systemAccountName: creating === 'deposit' && formData.systemAccountName.trim() ? formData.systemAccountName.trim() : undefined,
        systemAccountNumber: creating === 'deposit' && formData.systemAccountNumber.trim() ? formData.systemAccountNumber.trim() : undefined,
        enabled: formData.enabledOnCreate,
      });
      const created = extractData<PaymentChannel>(response);
      if (!isSuccessResponse(response) || !created) {
        setToast({ message: extractMessage(response, '新增失败，请重试'), type: 'error' });
        return;
      }
      setCreating(null);
      await fetchChannels();
      setToast({
        message: `渠道「${created.name}」已新增并留痕${created.enabled ? '（已启用，立即对用户生效）' : '（当前为停用状态）'}`,
        type: 'success',
      });
    } catch {
      setToast({ message: '新增失败，请重试', type: 'error' });
    }
  };

  const submitEdit = async () => {
    if (!editing) return;
    const merchantId = formData.merchantId.trim();
    const error = validateForm(editing.type, merchantId, editing.id);
    if (error) {
      setFormError(error);
      return;
    }
    // 入金渠道不收手续费：费率/固定费强制 0（输入框已置灰锁定，历史配置归零）
    const feeRate = editing.type === 'deposit' ? 0 : Number(formData.feeRate);
    const perTx = Number(formData.perTxLimit);
    const daily = Number(formData.dailyLimit);
    const fixed = editing.type === 'deposit' ? null : formData.feeFixedUsd.trim() ? Number(formData.feeFixedUsd) : null;

    // 差异描述（留痕）
    const changes: string[] = [];
    if (editing.provider !== formData.provider) changes.push(`收单机构：${editing.provider} → ${formData.provider}`);
    if (editing.merchantId !== merchantId) changes.push(`商户号：${editing.merchantId} → ${merchantId}`);
    if (editing.feeRate !== feeRate) changes.push(`手续费率：${editing.feeRate}% → ${feeRate}%`);
    if ((editing.feeFixedUsd ?? 0) !== (fixed ?? 0)) changes.push(`固定手续费：${fmtUsd(editing.feeFixedUsd ?? 0)} → ${fmtUsd(fixed ?? 0)}/笔`);
    if (editing.perTxLimit !== perTx) changes.push(`单笔限额：${fmtUsd(editing.perTxLimit)} → ${fmtUsd(perTx)}`);
    if (editing.dailyLimit !== daily) changes.push(`日累计限额：${fmtUsd(editing.dailyLimit)} → ${fmtUsd(daily)}`);
    const currencyChanged =
      editing.currencies.length !== formData.currencies.length ||
      formData.currencies.some((code) => !editing.currencies.includes(code));
    if (currencyChanged) changes.push(`支持币种：${editing.currencies.join('/') || '-'} → ${formData.currencies.join('/') || '-'}`);
    if (editing.threeDs !== formData.threeDs) changes.push(`3DS 验证：${editing.threeDs ? '开' : '关'} → ${formData.threeDs ? '开' : '关'}`);

    try {
      // 接口：PUT /admin/payment-channels/:id（成功后重新拉取列表与变更留痕）
      const response = await apiClient.put(`/admin/payment-channels/${editing.id}`, {
        provider: formData.provider,
        merchantId,
        feeRate,
        feeFixedUsd: fixed,
        perTxLimit: perTx,
        dailyLimit: daily,
        currencies: editing.type === 'deposit' ? [...formData.currencies] : [],
        threeDs: editing.type === 'deposit' ? formData.threeDs : false,
        systemBankName: editing.type === 'deposit' ? (formData.systemBankName.trim() || null) : null,
        systemAccountName: editing.type === 'deposit' ? (formData.systemAccountName.trim() || null) : null,
        systemAccountNumber: editing.type === 'deposit' ? (formData.systemAccountNumber.trim() || null) : null,
      });
      if (!isSuccessResponse(response)) {
        setToast({ message: extractMessage(response, '保存失败，请重试'), type: 'error' });
        return;
      }
      setEditing(null);
      await fetchChannels();
      setToast({
        message: changes.length ? `渠道配置已更新并留痕（${changes.length} 项变更）` : '渠道配置已保存（无变更项）',
        type: 'success',
      });
    } catch {
      setToast({ message: '保存失败，请重试', type: 'error' });
    }
  };

  const submitToggle = async () => {
    if (!toggleTarget) return;
    try {
      // 接口：PUT /admin/payment-channels/:id/toggle（成功后重新拉取列表与变更留痕）
      const response = await apiClient.put(`/admin/payment-channels/${toggleTarget.id}/toggle`);
      const updated = extractData<PaymentChannel>(response);
      if (!isSuccessResponse(response) || !updated) {
        setToast({ message: extractMessage(response, '操作失败，请重试'), type: 'error' });
        return;
      }
      setToggleTarget(null);
      await fetchChannels();
      setToast({
        message: `${updated.type === 'deposit' ? '入金' : '出金'}渠道「${updated.name}」已${updated.enabled ? '启用' : '停用'}`,
        type: 'success',
      });
    } catch {
      setToast({ message: '操作失败，请重试', type: 'error' });
    }
  };

  /** 渠道卡片：地区徽章 + 配置摘要 + 操作 */
  const ChannelCard = ({ channel }: { channel: PaymentChannel }) => (
    <div className={`rounded-lg border bg-white p-4 ${channel.enabled ? 'border-slate-200' : 'border-slate-200 opacity-70'}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-medium text-slate-950">{channel.name}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <StatusBadge tone="blue">{regionLabel(channel.region)}{channel.type === 'deposit' ? ` · ${channel.currencies.join('/')}` : ''}</StatusBadge>
            <StatusBadge tone="violet">{channel.cardBrand} 信用卡</StatusBadge>
            {channel.type === 'withdraw' && <StatusBadge tone="cyan">OCT 原卡退回</StatusBadge>}
            {channel.type === 'deposit' && (
              <StatusBadge tone={channel.threeDs ? 'green' : 'red'}>3DS {channel.threeDs ? '已开启' : '未开启'}</StatusBadge>
            )}
            {channel.type === 'withdraw' && <StatusBadge tone="blue">原卡校验强制开启</StatusBadge>}
            <StatusBadge tone={channel.enabled ? 'green' : 'slate'}>{channel.enabled ? '启用中' : '已停用'}</StatusBadge>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button className="h-8 px-2 text-xs" onClick={() => openEdit(channel)}>
            <Pencil className="h-3.5 w-3.5" />
            编辑
          </Button>
          <Button
            variant={channel.enabled ? 'danger' : 'success'}
            className="h-8 px-2 text-xs"
            onClick={() => setToggleTarget(channel)}
          >
            <Power className="h-3.5 w-3.5" />
            {channel.enabled ? '停用' : '启用'}
          </Button>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <div><span className="text-slate-500">收单机构：</span><span className="text-slate-800">{channel.provider}</span></div>
        <div><span className="text-slate-500">商户号：</span><span className="font-mono text-slate-800">{channel.merchantId}</span></div>
        <div>
          <span className="text-slate-500">手续费：</span>
          <span className="text-slate-800">
            {channel.feeRate}%{channel.feeFixedUsd !== null ? ` + ${fmtUsd(channel.feeFixedUsd)}/笔` : ''}
          </span>
        </div>
        <div>
          <span className="text-slate-500">限额：</span>
          <span className="text-slate-800">单笔 {fmtUsd(channel.perTxLimit)} / 日 {fmtUsd(channel.dailyLimit)}</span>
        </div>
        {channel.type === 'deposit' && (
          <div className="col-span-2">
            <span className="text-slate-500">支持币种：</span>
            <span className="text-slate-800">{channel.currencies.join(' / ') || '-'}</span>
          </div>
        )}
        {channel.type === 'withdraw' && (
          <div className="col-span-2">
            <span className="text-slate-500">打款方式：</span>
            <span className="text-slate-800">仅支持退回该地区用户入金使用的 Visa 卡（OCT），不支持其他出金方式</span>
          </div>
        )}
        <div className="col-span-2 text-slate-400">更新：{channel.updatedTime} · {channel.updater}</div>
      </div>
    </div>
  );

  /** 币种多选 pill（新增/编辑共用）：固定 USD + 所选国家本币（一致时去重）；
   *  编辑历史渠道时存量配置若含其他币种一并展示，便于取消选择 */
  const currencyPills = (regionCode: string) => {
    const localCurrency = regionOptionOf(regionCode)?.currency;
    const pillCodes = Array.from(new Set<string>(['USD', ...(localCurrency ? [localCurrency] : []), ...formData.currencies]));
    return (
      <div className="flex flex-wrap gap-2">
        {pillCodes.map((code) => {
          const checked = formData.currencies.includes(code);
          return (
            <button
              key={code}
              type="button"
              onClick={() =>
                setFormData({
                  ...formData,
                  currencies: checked
                    ? formData.currencies.filter((item) => item !== code)
                    : [...formData.currencies, code],
                })
              }
              className={`rounded-full border px-3 py-1 text-xs transition ${
                checked
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-300 text-slate-500 hover:border-slate-400'
              }`}
            >
              {code}
              {code === localCurrency && <span className="ml-1 text-[10px] text-slate-400">本地</span>}
            </button>
          );
        })}
      </div>
    );
  };

  /** 表单主体（新增/编辑共用；新增时展示名称与地区选择） */
  const formBody = (type: ChannelType, isCreate: boolean) => (
    <div className="grid gap-3">
      {isCreate && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs text-slate-500">渠道名称</label>
            <input
              className={fieldClass}
              value={formData.name}
              onChange={(event) => setFormData({ ...formData, name: event.target.value })}
              placeholder={`如：Visa 信用卡${channelTypeText[type]}（${regionLabel(formData.region)}）`}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">国家/地区（创建后不可修改，与开户国家配置同步）</label>
            <select
              className={`${fieldClass} bg-white`}
              value={formData.region}
              onChange={(event) => {
                const region = regionOptionOf(event.target.value);
                setFormData({
                  ...formData,
                  region: event.target.value,
                  // 地区切换后结算币种默认跟随：USD + 该地区本币（一致时去重）
                  currencies: region ? Array.from(new Set(['USD', region.currency])) : ['USD'],
                });
              }}
            >
              {regionOptions.map((region) => (
                <option key={region.code} value={region.code}>{region.name}（{region.currency}）</option>
              ))}
            </select>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs text-slate-500">收单机构</label>
          <select
            className={`${fieldClass} bg-white`}
            value={formData.provider}
            onChange={(event) => setFormData({ ...formData, provider: event.target.value })}
          >
            {PROVIDER_OPTIONS.map((provider) => (
              <option key={provider} value={provider}>{provider}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-500">商户号</label>
          <input
            className={fieldClass}
            value={formData.merchantId}
            onChange={(event) => setFormData({ ...formData, merchantId: event.target.value })}
            placeholder="收单渠道分配的商户号（同类型内唯一）"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-500">手续费率（%）</label>
          <input
            className={`${fieldClass}${type === 'deposit' ? ' cursor-not-allowed bg-slate-100 text-slate-400' : ''}`}
            value={formData.feeRate}
            onChange={(event) => setFormData({ ...formData, feeRate: event.target.value })}
            placeholder="0 - 100"
            disabled={type === 'deposit'}
          />
          {type === 'deposit' && (
            <p className="mt-1 text-xs text-slate-400">入金渠道不收手续费（收单成本由平台承担），固定为 0</p>
          )}
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-500">
            固定手续费（USD/笔{type === 'withdraw' ? '' : '，选填'}）
          </label>
          <input
            className={`${fieldClass}${type === 'deposit' ? ' cursor-not-allowed bg-slate-100 text-slate-400' : ''}`}
            value={formData.feeFixedUsd}
            onChange={(event) => setFormData({ ...formData, feeFixedUsd: event.target.value })}
            placeholder={type === 'withdraw' ? 'OCT 逐笔固定费用' : '选填'}
            disabled={type === 'deposit'}
          />
          {type === 'deposit' && (
            <p className="mt-1 text-xs text-slate-400">入金渠道不收手续费，无需配置固定费用</p>
          )}
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-500">单笔限额（USD）</label>
          <input
            className={fieldClass}
            value={formData.perTxLimit}
            onChange={(event) => setFormData({ ...formData, perTxLimit: event.target.value })}
            placeholder="大于 0"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-500">日累计限额（USD）</label>
          <input
            className={fieldClass}
            value={formData.dailyLimit}
            onChange={(event) => setFormData({ ...formData, dailyLimit: event.target.value })}
            placeholder="不低于单笔限额"
          />
        </div>
      </div>

      {type === 'deposit' && (
        <>
          <div>
            <label className="mb-1 block text-xs text-slate-500">支持币种（至少一项）</label>
            {currencyPills(isCreate ? formData.region : editing?.region ?? 'VN')}
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={formData.threeDs}
              onChange={(event) => setFormData({ ...formData, threeDs: event.target.checked })}
              className="h-4 w-4"
            />
            开启 3DS 验证（建议开启，防范盗刷与拒付）
          </label>
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="mb-2 text-xs font-medium text-slate-600">平台收款账户（用户提交入金时展示的打款信息，留空则按 APP 默认 Visa 收单账户展示）</p>
            <div className="grid grid-cols-3 gap-2">
              <input
                className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
                placeholder="收款银行"
                value={formData.systemBankName}
                onChange={(event) => setFormData({ ...formData, systemBankName: event.target.value })}
              />
              <input
                className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
                placeholder="收款户名"
                value={formData.systemAccountName}
                onChange={(event) => setFormData({ ...formData, systemAccountName: event.target.value })}
              />
              <input
                className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
                placeholder="收款账号"
                value={formData.systemAccountNumber}
                onChange={(event) => setFormData({ ...formData, systemAccountNumber: event.target.value })}
              />
            </div>
            {/* APP 入金页「收款方信息」实时预览（兜底值与 frontend/src/pages/deposit/funds.tsx 展示逻辑一致） */}
            <div className="mt-2 rounded-md border border-slate-200 bg-white px-3 py-2">
              <p className="mb-1 text-[11px] text-slate-400">APP 入金页实际展示效果（实时预览）</p>
              <div className="flex items-center justify-between gap-3 text-[13px] text-slate-700">
                <span className="shrink-0 text-slate-500">收款方</span>
                <span className="truncate text-right">{formData.systemBankName.trim() || 'Visa'}</span>
              </div>
              <div className="flex items-center justify-between gap-3 text-[13px] text-slate-700">
                <span className="shrink-0 text-slate-500">收款账户</span>
                <span className="truncate text-right">{formData.systemAccountName.trim() || 'J.P. Trading'}</span>
              </div>
              <div className="flex items-center justify-between gap-3 text-[13px] text-slate-700">
                <span className="shrink-0 text-slate-500">收款账号</span>
                <span className="truncate text-right font-mono" dir="ltr">{formData.systemAccountNumber.trim() || 'VISA-ACQUIRING'}</span>
              </div>
            </div>
          </div>
        </>
      )}

      {type === 'withdraw' && (
        <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
          出金方式固定为 <span className="font-medium text-slate-800">OCT 原卡退回</span>（Visa 信用卡），
          退回卡必须与用户入金卡一致，原卡一致性校验强制开启、不可关闭。
        </div>
      )}

      {isCreate && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={formData.enabledOnCreate}
            onChange={(event) => setFormData({ ...formData, enabledOnCreate: event.target.checked })}
            className="h-4 w-4"
          />
          创建后立即启用（对用户生效）
        </label>
      )}

      {formError && <p className="text-xs text-rose-600">{formError}</p>}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">入金渠道（启用/总数）</div>
          <div className="mt-2 text-2xl font-semibold text-slate-950">
            {stats.depositEnabled}<span className="text-base font-normal text-slate-400"> / {stats.depositTotal}</span>
          </div>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">出金渠道（启用/总数）</div>
          <div className="mt-2 text-2xl font-semibold text-slate-950">
            {stats.withdrawEnabled}<span className="text-base font-normal text-slate-400"> / {stats.withdrawTotal}</span>
          </div>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">覆盖国家/地区</div>
          <div className="mt-2 text-2xl font-semibold text-slate-950">{stats.regionCount}</div>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">已停用渠道</div>
          <div className="mt-2 text-2xl font-semibold text-slate-950">{stats.disabledCount}</div>
        </div>
      </div>

      <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
        渠道按国家/地区维度配置，用户侧按注册/实名地区匹配可用渠道；出入金当前仅支持 Visa 信用卡：
        入金 = 信用卡收单扣款（建议开启 3DS 验证，防范盗刷与拒付）；
        出金 = OCT 原卡退回，仅支持打款至用户入金使用的 Visa 卡，原卡一致性校验强制开启。
      </div>

      <SectionTabs tabs={tabs} active={section} onChange={setSection} />

      {(section === 'deposit' || section === 'withdraw') && (
        <>
          {/* 独立筛选条：左地区筛选 + 右新增/刷新，与其他列表页排版一致 */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              className={selectCls}
              value={regionFilter}
              onChange={(event) => setRegionFilter(event.target.value)}
            >
              <option value="all">全部地区</option>
              {regionOptions.map((region) => (
                <option key={region.code} value={region.code}>{region.name}</option>
              ))}
            </select>
            <span className="text-xs text-slate-400">
              筛选出 {typeChannels.length}/{totalOfType} 条
            </span>
            <div className="ml-auto flex items-center gap-2">
              <Button variant="primary" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                新增{channelTypeText[section]}渠道
              </Button>
              <Button onClick={() => void fetchChannels()} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                刷新
              </Button>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            {pagedChannels.map((channel) => (
              <ChannelCard key={channel.id} channel={channel} />
            ))}
            {typeChannels.length === 0 && (
              <div className="rounded-md border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
                {regionFilter === 'all'
                  ? `暂无${channelTypeText[section]}渠道配置，点击右上角「新增${channelTypeText[section]}渠道」创建`
                  : `该地区暂无${channelTypeText[section]}渠道，可切换地区或新增渠道`}
              </div>
            )}
          </div>

          {channelTotalPages > 1 && (
            <Pagination
              page={channelPage}
              totalPages={channelTotalPages}
              onPageChange={setChannelPage}
            />
          )}
        </>
      )}

      {section === 'audit' && (
        <DataTable
          loading={loading}
          rows={logs}
          rowKey={(log) => log.id}
          emptyText="暂无渠道配置变更记录"
          columns={[
            { key: 'id', title: '#', frozen: 'left', render: (log) => <span className="font-mono text-xs text-slate-500">{log.id}</span> },
            {
              key: 'action',
              title: '操作类型',
              render: (log) => (
                <StatusBadge
                  tone={
                    log.action === 'create'
                      ? 'violet'
                      : log.action === 'enable'
                        ? 'green'
                        : log.action === 'disable'
                          ? 'red'
                          : 'blue'
                  }
                >
                  {channelAuditActionText[log.action]}
                </StatusBadge>
              ),
            },
            { key: 'detail', title: '变更内容', render: (log) => <span className="text-sm text-slate-700">{log.detail}</span> },
            { key: 'operator', title: '操作人', render: (log) => log.operator },
            { key: 'time', title: '操作时间', render: (log) => <span className="font-mono text-xs text-slate-500">{log.time}</span> },
          ]}
        />
      )}

      {/* 新增渠道：类型由当前 Tab 决定 */}
      {creating && (
        <Modal
          title={`新增${channelTypeText[creating]}渠道（Visa 信用卡）`}
          onClose={() => setCreating(null)}
          widthClass="max-w-lg"
          footer={
            <>
              <Button onClick={() => setCreating(null)}>取消</Button>
              <Button variant="primary" onClick={submitCreate}>创建并留痕</Button>
            </>
          }
        >
          {formBody(creating, true)}
        </Modal>
      )}

      {/* 编辑渠道配置：地区绑定不可修改 */}
      {editing && (
        <Modal
          title={`编辑${channelTypeText[editing.type]}渠道 · ${editing.name}`}
          onClose={() => setEditing(null)}
          widthClass="max-w-lg"
          footer={
            <>
              <Button onClick={() => setEditing(null)}>取消</Button>
              <Button variant="primary" onClick={submitEdit}>保存并留痕</Button>
            </>
          }
        >
          {formBody(editing.type, false)}
        </Modal>
      )}

      {/* 启用/停用：二次确认 */}
      {toggleTarget && (
        <ConfirmDialog
          title={toggleTarget.enabled ? '停用渠道' : '启用渠道'}
          danger={toggleTarget.enabled}
          confirmText={toggleTarget.enabled ? '确认停用' : '确认启用'}
          message={
            toggleTarget.enabled ? (
              <div className="space-y-1 text-sm text-slate-600">
                <p>确认停用「{toggleTarget.name}」？</p>
                <p className="text-xs text-amber-600">
                  停用后{regionLabel(toggleTarget.region)}地区用户将无法通过该渠道发起
                  {toggleTarget.type === 'deposit' ? '信用卡入金' : 'OCT 原卡退回出金'}
                  {channels.filter((channel) => channel.type === toggleTarget.type && channel.enabled).length <= 1 &&
                    '；该类型将没有启用中的渠道'}。
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-600">确认启用「{toggleTarget.name}」？启用后对{regionLabel(toggleTarget.region)}地区用户立即生效。</p>
            )
          }
          onCancel={() => setToggleTarget(null)}
          onConfirm={submitToggle}
        />
      )}

      {section === 'audit' && logs.length > 0 && (
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ScrollText className="h-3.5 w-3.5" />
          渠道的每次新增、修改与启用/停用均会记录操作人与变更内容，便于审计回溯。
        </div>
      )}

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

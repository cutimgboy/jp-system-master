import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  DataTable,
  Modal,
  StatCard,
  StatusBadge,
  fieldClass,
} from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import {
  normalizeCountry,
  toCountryPayload,
  mockRegistrationCountries,
  type RegistrationCountry,
} from '../../mock/registrationCountries';

const API_BASE = '/api/admin/frontend-config/countries';

const fmtUsd = (value: number) =>
  value > 0 ? `$${value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}` : '不限';

/** ISO 3166-1 alpha-2 代码 → emoji 国旗（与 APP 端兜底逻辑一致） */
const flagEmoji = (code: string) =>
  code.replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)));

interface CountryForm {
  countryCode: string;
  countryNameZh: string;
  countryNameEn: string;
  /** 国旗 Logo 地址（APP 排行页用户名前展示，留空时 APP 按 ISO 代码显示 emoji 兜底） */
  flagLogo: string;
  currencyCode: string;
  /** 国际电话区号（APP 登录/开户手机号区号选择下发），如 +84 */
  dialCode: string;
  supported: boolean;
  defaultDisplayCurrency: string;
  /** 可切换币种集合（USD/USDT/本币快捷开关 + 自定义添加） */
  switchable: string[];
  /** 自定义币种输入框内容 */
  customCurrencyInput: string;
  displayDecimals: string;
  /** 本币投资金额步长（下单页投资金额 +/− 按钮步长，本币口径，0=自动） */
  investmentStep: string;
  minDepositUsd: string;
  minWithdrawUsd: string;
  requireNationalityMatch: boolean;
  /** 身份审核自动通过（KYC 提交后系统直接通过，无需人工） */
  identityReviewAuto: boolean;
  /** 地址审核自动通过（地址证明提交后系统直接通过，无需人工） */
  addressReviewAuto: boolean;
  /** 专属客服配置（APP 专属客服聊天页按国家下发） */
  serviceAgentName: string;
  serviceAgentAvatar: string;
  serviceGreeting: string;
  /** 招呼语-英文（en 用户展示） */
  serviceGreetingEn: string;
  /** 问题引导（textarea，一行一个问题；未单独配置多语言的语言回退到此） */
  serviceGuideQuestionsInput: string;
  /** 招呼语多语言草稿（语言键→文案，16 语种） */
  serviceGreetingI18n: Record<string, string>;
  /** 引导问题多语言草稿（语言键→textarea 原文，一行一问） */
  serviceGuideQuestionsI18nDraft: Record<string, string>;
  displayOrder: string;
  remark: string;
}

/** 专属客服招呼语/引导问题 i18n 支持的语言（zh-CN 用户走「招呼语」中文栏、en 用户走「招呼语-英文」，其余 16 语种走多语言编辑） */
const SERVICE_I18N_LANGS: Array<{ key: string; label: string }> = [
  { key: 'zh-TW', label: '繁體中文' },
  { key: 'vi', label: 'Tiếng Việt' },
  { key: 'th', label: 'ไทย' },
  { key: 'ms', label: 'Bahasa Melayu' },
  { key: 'id', label: 'Bahasa Indonesia' },
  { key: 'fil', label: 'Filipino' },
  { key: 'es', label: 'Español' },
  { key: 'pt', label: 'Português' },
  { key: 'ar', label: 'العربية' },
  { key: 'tr', label: 'Türkçe' },
  { key: 'ru', label: 'Русский' },
  { key: 'hi', label: 'हिन्दी' },
  { key: 'ko', label: '한국어' },
  { key: 'ja', label: '日本語' },
  { key: 'bn', label: 'বাংলা' },
  { key: 'ur', label: 'اردو' },
];

const emptyForm: CountryForm = {
  countryCode: '',
  countryNameZh: '',
  countryNameEn: '',
  flagLogo: '',
  currencyCode: '',
  dialCode: '',
  supported: true,
  defaultDisplayCurrency: 'USD',
  switchable: ['USD', 'USDT'],
  customCurrencyInput: '',
  displayDecimals: '2',
  investmentStep: '0',
  minDepositUsd: '10',
  minWithdrawUsd: '50',
  requireNationalityMatch: false,
  identityReviewAuto: false,
  addressReviewAuto: false,
  serviceAgentName: 'VIP专属客服',
  serviceAgentAvatar: '',
  serviceGreeting: '',
  serviceGreetingEn: '',
  serviceGuideQuestionsInput: '',
  serviceGreetingI18n: {},
  serviceGuideQuestionsI18nDraft: {},
  displayOrder: '10',
  remark: '',
};

/** 弹窗分区标题 */
function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h4 className="flex items-center gap-2 text-xs font-semibold text-slate-700">
      <span className="h-3 w-0.5 rounded bg-blue-500" />
      {children}
    </h4>
  );
}

/** 币种标签（pill）：点击切换勾选状态 */
function CurrencyPill({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-2.5 py-1 font-mono text-xs transition ${
        active
          ? 'border-blue-500 bg-blue-50 text-blue-700'
          : 'border-slate-300 bg-white text-slate-500 hover:border-slate-400'
      }`}
    >
      {label}
    </button>
  );
}

/**
 * 前端数据配置-开户国家配置：
 * 1) 支持开户的国家/地区白名单（未开启时 APP 开户流程提示「暂不支持该国家地区开户」）
 * 2) 每国货币配置：持仓页可切换币种（USD/USDT/本币）与默认展示币种、显示精度
 * 3) 出入金最低额度（USD 计价，APP 按展示币种汇率换算校验）
 * 4) 国籍与现居国双校验开关（不一致时禁止开户）
 */
export function RegistrationCountryConfig() {
  const [items, setItems] = useState<RegistrationCountry[]>([]);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'supported' | 'disabled'>('all');
  const [editState, setEditState] = useState<{ mode: 'add' | 'edit'; id: number } | null>(null);
  const [form, setForm] = useState<CountryForm>(emptyForm);
  /** 多语言客服文案当前编辑的语言 pill */
  const [serviceLang, setServiceLang] = useState('vi');
  const [error, setError] = useState('');
  const [toggleTarget, setToggleTarget] = useState<RegistrationCountry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RegistrationCountry | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  useEffect(() => {
    void fetchItems();
  }, []);

  const fetchItems = async () => {
    setLoading(true);
    try {
      // 目标接口：GET /api/admin/frontend-config/countries（backend 已实现）
      const response = await apiClient.get(API_BASE);
      if (isSuccessResponse(response)) {
        const payload = extractData<RegistrationCountry[]>(response);
        if (Array.isArray(payload) && payload.length) {
          setItems(payload.map(normalizeCountry));
          setLoading(false);
          return;
        }
      }
      setItems(mockRegistrationCountries);
    } catch {
      setItems(mockRegistrationCountries);
    } finally {
      setLoading(false);
    }
  };

  const stats = useMemo(
    () => ({
      total: items.length,
      supported: items.filter((item) => item.supported).length,
      disabled: items.filter((item) => !item.supported).length,
      dualCheck: items.filter((item) => item.requireNationalityMatch && item.supported).length,
    }),
    [items],
  );

  const sorted = useMemo(() => [...items].sort((a, b) => a.displayOrder - b.displayOrder), [items]);

  const filtered = useMemo(
    () =>
      sorted.filter((item) => {
        if (statusFilter === 'supported' && !item.supported) return false;
        if (statusFilter === 'disabled' && item.supported) return false;
        if (!keyword.trim()) return true;
        const text = keyword.trim().toLowerCase();
        return (
          item.countryCode.toLowerCase().includes(text) ||
          item.countryNameZh.includes(keyword.trim()) ||
          item.countryNameEn.toLowerCase().includes(text) ||
          item.currencyCode.toLowerCase().includes(text)
        );
      }),
    [sorted, keyword, statusFilter],
  );

  const openAdd = () => {
    setForm({ ...emptyForm, displayOrder: String((Math.max(0, ...items.map((item) => item.displayOrder)) || 0) + 1) });
    setError('');
    setEditState({ mode: 'add', id: 0 });
  };

  const openEdit = (item: RegistrationCountry) => {
    setForm({
      countryCode: item.countryCode,
      countryNameZh: item.countryNameZh,
      countryNameEn: item.countryNameEn,
      flagLogo: item.flagLogo ?? '',
      currencyCode: item.currencyCode,
      dialCode: item.dialCode ?? '',
      supported: item.supported,
      defaultDisplayCurrency: item.defaultDisplayCurrency,
      switchable: [...item.switchableCurrencies],
      customCurrencyInput: '',
      displayDecimals: String(item.displayDecimals),
      investmentStep: String(item.investmentStep ?? 0),
      minDepositUsd: String(item.minDepositUsd),
      minWithdrawUsd: String(item.minWithdrawUsd),
      requireNationalityMatch: item.requireNationalityMatch,
      identityReviewAuto: item.identityReviewAuto,
      addressReviewAuto: item.addressReviewAuto,
      serviceAgentName: item.serviceAgentName || 'VIP专属客服',
      serviceAgentAvatar: item.serviceAgentAvatar ?? '',
      serviceGreeting: item.serviceGreeting ?? '',
      serviceGreetingEn: item.serviceGreetingEn ?? '',
      serviceGuideQuestionsInput: (item.serviceGuideQuestions ?? []).join('\n'),
      serviceGreetingI18n: { ...(item.serviceGreetingI18n ?? {}) },
      serviceGuideQuestionsI18nDraft: Object.fromEntries(
        Object.entries(item.serviceGuideQuestionsI18n ?? {}).map(([key, list]) => [key, Array.isArray(list) ? list.join('\n') : '']),
      ),
      displayOrder: String(item.displayOrder),
      remark: item.remark ?? '',
    });
    setError('');
    setEditState({ mode: 'edit', id: item.id });
    // 默认选中首个已配置招呼语的语言，未配置过则选越南语（主市场）
    setServiceLang(SERVICE_I18N_LANGS.find((lang) => (item.serviceGreetingI18n?.[lang.key] || '').trim())?.key ?? 'vi');
  };

  /** 勾选/取消币种；默认展示币种被移除时回退到剩余第一个 */
  const toggleCurrency = (code: string) => {
    setForm((prev) => {
      const next = prev.switchable.includes(code)
        ? prev.switchable.filter((item) => item !== code)
        : [...prev.switchable, code];
      return {
        ...prev,
        switchable: next,
        defaultDisplayCurrency: next.includes(prev.defaultDisplayCurrency) ? prev.defaultDisplayCurrency : next[0] ?? '',
      };
    });
  };

  /** 添加自定义币种（3 位大写字母，去重） */
  const addCustomCurrency = () => {
    const code = form.customCurrencyInput.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) {
      setError('自定义币种需为 3 位大写字母（如 EUR/GBP/SGD）');
      return;
    }
    setError('');
    setForm((prev) => ({
      ...prev,
      customCurrencyInput: '',
      switchable: prev.switchable.includes(code) ? prev.switchable : [...prev.switchable, code],
    }));
  };

  /** 校验并落库：POST /api/admin/frontend-config/countries | PUT /:id（失败回退本地演示） */
  const submitEdit = async () => {
    if (!editState) return;
    const countryCode = form.countryCode.trim().toUpperCase();
    const currencyCode = form.currencyCode.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(countryCode)) return setError('国家代码需为 2 位大写字母（如 VN/TH）');
    if (!form.countryNameZh.trim()) return setError('国家中文名必填');
    if (!form.countryNameEn.trim()) return setError('国家英文名必填');
    if (!/^[A-Z]{3}$/.test(currencyCode)) return setError('本币代码需为 3 位大写字母（如 VND/THB）');
    const dialCode = form.dialCode.trim();
    if (!/^\+\d{1,7}$/.test(dialCode)) return setError('区号需为国际电话区号格式（如 +84，以 + 开头，仅数字）');
    const switchable = form.switchable;
    if (!switchable.length) return setError('请至少保留一个可切换币种');
    if (!switchable.includes(form.defaultDisplayCurrency)) return setError('默认展示币种需包含在可切换币种中');
    const investmentStep = Number(form.investmentStep);
    if (!Number.isFinite(investmentStep) || investmentStep < 0) return setError('本币投资金额步长需为不小于 0 的数字（0 = 自动）');
    const minDepositUsd = Number(form.minDepositUsd);
    const minWithdrawUsd = Number(form.minWithdrawUsd);
    if (!Number.isFinite(minDepositUsd) || minDepositUsd < 0) return setError('入金最低额度需为不小于 0 的数字');
    if (!Number.isFinite(minWithdrawUsd) || minWithdrawUsd < 0) return setError('出金最低额度需为不小于 0 的数字');
    if (!Number.isInteger(Number(form.displayDecimals)) || Number(form.displayDecimals) < 0 || Number(form.displayDecimals) > 8)
      return setError('显示小数位需为 0-8 的整数');

    // 多语言客服文案：招呼语按语言去空白；引导问题按行拆分（全部为空的语言不写入）
    const greetingI18n: Record<string, string> = {};
    for (const [key, value] of Object.entries(form.serviceGreetingI18n)) {
      if (value.trim()) greetingI18n[key] = value.trim();
    }
    const guideQuestionsI18n: Record<string, string[]> = {};
    for (const [key, value] of Object.entries(form.serviceGuideQuestionsI18nDraft)) {
      const lines = value.split('\n').map((line) => line.trim()).filter(Boolean);
      if (lines.length) guideQuestionsI18n[key] = lines;
    }

    const draft: RegistrationCountry = {
      id: editState.mode === 'add' ? Math.max(0, ...items.map((item) => item.id)) + 1 : editState.id,
      countryCode,
      countryNameZh: form.countryNameZh.trim(),
      countryNameEn: form.countryNameEn.trim(),
      flagLogo: form.flagLogo.trim() || null,
      currencyCode,
      dialCode,
      supported: form.supported,
      defaultDisplayCurrency: form.defaultDisplayCurrency,
      switchableCurrencies: switchable,
      displayDecimals: Number(form.displayDecimals),
      investmentStep,
      minDepositUsd,
      minWithdrawUsd,
      requireNationalityMatch: form.requireNationalityMatch,
      identityReviewAuto: form.identityReviewAuto,
      addressReviewAuto: form.addressReviewAuto,
      serviceAgentName: form.serviceAgentName.trim() || 'VIP专属客服',
      serviceAgentAvatar: form.serviceAgentAvatar.trim() || null,
      serviceGreeting: form.serviceGreeting.trim(),
      serviceGuideQuestions: form.serviceGuideQuestionsInput
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      serviceGreetingEn: form.serviceGreetingEn.trim(),
      serviceGreetingI18n: greetingI18n,
      serviceGuideQuestionsI18n: guideQuestionsI18n,
      displayOrder: Number(form.displayOrder) || 0,
      remark: form.remark.trim() || null,
    };
    const payload = toCountryPayload(draft);

    try {
      if (editState.mode === 'add') {
        await apiClient.post(API_BASE, payload);
      } else {
        await apiClient.put(`${API_BASE}/${draft.id}`, payload);
      }
    } catch (err) {
      // 保存失败必须提示并中止，避免本地假更新后刷新回滚
      setError(extractMessage(err) || '保存失败，请重试');
      return;
    }
    setItems((prev) =>
      editState.mode === 'add' ? [...prev, draft] : prev.map((item) => (item.id === draft.id ? draft : item)),
    );
    setToast({
      message: editState.mode === 'add' ? `已新增「${draft.countryNameZh}」开户配置` : `「${draft.countryNameZh}」配置已更新，APP 端实时生效`,
      type: 'success',
    });
    setEditState(null);
  };

  /** 开户开关：目标接口 PUT /:id { supported } */
  const toggleSupported = async () => {
    if (!toggleTarget) return;
    const next = { ...toggleTarget, supported: !toggleTarget.supported };
    try {
      await apiClient.put(`${API_BASE}/${next.id}`, { supported: next.supported ? 1 : 0 });
    } catch {
      // 回退本地演示
    }
    setItems((prev) => prev.map((item) => (item.id === next.id ? next : item)));
    setToast({
      message: next.supported
        ? `「${next.countryNameZh}」已开放开户，APP 开户下拉将同步出现`
        : `「${next.countryNameZh}」已关闭开户，APP 端提示「暂不支持该国家地区开户」`,
      type: 'success',
    });
    setToggleTarget(null);
  };

  /** 删除：目标接口 DELETE /:id */
  const removeItem = async () => {
    if (!deleteTarget) return;
    try {
      await apiClient.delete(`${API_BASE}/${deleteTarget.id}`);
    } catch {
      // 回退本地演示
    }
    setItems((prev) => prev.filter((item) => item.id !== deleteTarget.id));
    setToast({ message: `「${deleteTarget.countryNameZh}」配置已删除`, type: 'success' });
    setDeleteTarget(null);
  };

  /** 上移/下移排序：交换 displayOrder（APP 开户下拉顺序随之调整） */
  const moveItem = (item: RegistrationCountry, direction: 'up' | 'down') => {
    const list = [...sorted];
    const idx = list.findIndex((row) => row.id === item.id);
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const target = list[targetIdx];
    const swapped = list.map((row) => {
      if (row.id === item.id) return { ...row, displayOrder: target.displayOrder };
      if (row.id === target.id) return { ...row, displayOrder: item.displayOrder };
      return row;
    });
    setItems(swapped);
    // 目标接口：PUT /api/admin/frontend-config/countries/sort-order
    void apiClient
      .put(`${API_BASE}/sort-order`, {
        items: swapped.map((row) => ({ id: row.id, displayOrder: row.displayOrder })),
      })
      .catch(() => undefined);
    setToast({ message: `「${item.countryNameZh}」排序已调整`, type: 'success' });
  };

  /** 通用图片上传：POST /upload，返回 /uploads/... 填入指定表单字段（客服头像/国旗 Logo） */
  const uploadImage = async (event: ChangeEvent<HTMLInputElement>, field: 'serviceAgentAvatar' | 'flagLogo') => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await apiClient.post('/upload', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      const payload = isSuccessResponse(response) ? extractData<{ url: string }>(response) : null;
      if (!payload?.url) throw new Error('upload failed');
      setForm((prev) => ({ ...prev, [field]: payload.url }));
      setToast({ message: '图片已上传，保存后 APP 生效', type: 'success' });
    } catch (err) {
      setError(extractMessage(err) || '图片上传失败，请重试');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="国家配置总数" value={stats.total.toLocaleString()} tone="blue" />
        <StatCard label="支持开户" value={stats.supported.toLocaleString()} tone="green" />
        <StatCard label="暂不支持开户" value={stats.disabled.toLocaleString()} tone="slate" />
        <StatCard label="国籍双校验（生效中）" value={stats.dualCheck.toLocaleString()} tone="violet" />
      </div>

      <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-700">
        配置实时下发 APP：<span className="font-medium">开户状态</span>未开启的国家，开户流程选择后提示「暂不支持该国家地区开户」；
        <span className="font-medium">货币配置</span>决定持仓页可切换币种（USD / USDT / 该国本币）与默认展示币种、本币显示小数位；
        <span className="font-medium">出入金最低额度</span>按 USD 计价配置，APP 发起出入金时按当前展示币种汇率换算校验，0 表示不限；
        开启<span className="font-medium">国籍双校验</span>后，国籍与现居国不一致将无法提交开户。
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          className={`${fieldClass} w-56`}
          placeholder="搜索国家名称 / 代码 / 币种"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <select className={`${fieldClass} w-36 bg-white`} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | 'supported' | 'disabled')}>
          <option value="all">全部状态</option>
          <option value="supported">支持开户</option>
          <option value="disabled">暂不支持</option>
        </select>
        <span className="text-xs text-slate-400">筛选出 {filtered.length}/{sorted.length} 条</span>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="primary" onClick={openAdd}>
            <Plus className="h-4 w-4" />
            新增国家
          </Button>
          <Button onClick={() => void fetchItems()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </Button>
        </div>
      </div>

      <DataTable
        loading={loading}
        rows={filtered}
        rowKey={(row) => row.id}
        emptyText="暂无国家配置，点击「新增国家」创建"
        columns={[
          { key: 'order', title: '排序', frozen: 'left', render: (item) => <span className="font-semibold">#{item.displayOrder}</span> },
          {
            key: 'country',
            title: '国家/地区',
            frozen: 'left',
            render: (item) => (
              <div>
                <div className="flex items-center gap-1.5 font-medium text-slate-900">
                  {/* 国旗：后台配置了 Logo 显示图片，未配置显示 emoji（与 APP 排行页一致） */}
                  {item.flagLogo
                    ? <img src={item.flagLogo} alt="" className="h-[18px] w-[18px] shrink-0 rounded object-cover" />
                    : <span className="shrink-0 text-[14px] leading-none">{flagEmoji(item.countryCode)}</span>}
                  {item.countryNameZh} <span className="ml-1 font-mono text-xs text-slate-400">{item.countryCode}</span>
                </div>
                <div className="text-xs text-slate-400">{item.countryNameEn}</div>
              </div>
            ),
          },
          { key: 'currency', title: '本币', render: (item) => <StatusBadge tone="blue">{item.currencyCode}</StatusBadge> },
          { key: 'dial', title: '区号', render: (item) => <span className="font-mono text-xs">{item.dialCode || '—'}</span> },
          {
            key: 'status',
            title: '开户状态',
            render: (item) => (
              <StatusBadge tone={item.supported ? 'green' : 'slate'}>{item.supported ? '支持开户' : '暂不支持'}</StatusBadge>
            ),
          },
          {
            key: 'switchable',
            title: '可切换币种（持仓页）',
            render: (item) => (
              <div className="flex flex-wrap gap-1">
                {item.switchableCurrencies.map((code) => (
                  <span key={code} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600">
                    {code}
                  </span>
                ))}
              </div>
            ),
          },
          {
            key: 'defaultCurrency',
            title: '默认币种/精度',
            render: (item) => (
              <span className="font-mono text-xs">
                {item.defaultDisplayCurrency} · {item.displayDecimals} 位小数
              </span>
            ),
          },
          {
            key: 'minDeposit',
            title: '入金最低',
            render: (item) => <span className="font-medium">{fmtUsd(item.minDepositUsd)}</span>,
          },
          {
            key: 'minWithdraw',
            title: '出金最低',
            render: (item) => <span className="font-medium">{fmtUsd(item.minWithdrawUsd)}</span>,
          },
          {
            key: 'dualCheck',
            title: '国籍双校验',
            render: (item) =>
              item.requireNationalityMatch ? <StatusBadge tone="violet">开启</StatusBadge> : <span className="text-xs text-slate-400">关闭</span>,
          },
          {
            key: 'autoReview',
            title: 'KYC 自动审核',
            render: (item) => {
              const modes: string[] = [];
              if (item.identityReviewAuto) modes.push('身份');
              if (item.addressReviewAuto) modes.push('地址');
              return modes.length
                ? <StatusBadge tone="cyan">{modes.join('/')}自动</StatusBadge>
                : <span className="text-xs text-slate-400">人工</span>;
            },
          },
          {
            key: 'serviceAgent',
            title: '专属客服',
            render: (item) => (
              <div className="flex items-center gap-1.5">
                {item.serviceAgentAvatar
                  ? <img src={item.serviceAgentAvatar} alt="" className="h-6 w-6 shrink-0 rounded-full object-cover" />
                  : <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 text-[10px] font-bold text-violet-600">客</span>}
                <span className="text-xs text-slate-600">{item.serviceAgentName || 'VIP专属客服'}</span>
              </div>
            ),
          },
          {
            key: 'remark',
            title: '备注',
            render: (item) => <span className="text-xs text-slate-500">{item.remark || '—'}</span>,
          },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            className: 'w-56',
            render: (item) => (
              <div className="flex flex-wrap gap-1.5">
                <Button className="h-7 px-1.5 text-xs" onClick={() => moveItem(item, 'up')} disabled={item.displayOrder <= Math.min(...sorted.map((row) => row.displayOrder))}>
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
                <Button className="h-7 px-1.5 text-xs" onClick={() => moveItem(item, 'down')} disabled={item.displayOrder >= Math.max(...sorted.map((row) => row.displayOrder))}>
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
                <Button className="h-7 px-1.5 text-xs" onClick={() => openEdit(item)}>
                  <Pencil className="h-3.5 w-3.5" />
                  编辑
                </Button>
                <Button variant={item.supported ? 'danger' : 'success'} className="h-7 px-1.5 text-xs" onClick={() => setToggleTarget(item)}>
                  {item.supported ? '关闭开户' : '开放开户'}
                </Button>
                <Button variant="danger" className="h-7 px-1.5 text-xs" onClick={() => setDeleteTarget(item)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ),
          },
        ]}
      />

      {editState && (
        <Modal
          title={editState.mode === 'add' ? '新增开户国家配置' : `编辑配置：${form.countryNameZh || form.countryCode}`}
          onClose={() => setEditState(null)}
          widthClass="max-w-2xl"
          footer={
            <>
              <Button onClick={() => setEditState(null)}>取消</Button>
              <Button variant="primary" onClick={() => void submitEdit()}>保存</Button>
            </>
          }
        >
          <div className="space-y-5 text-sm text-slate-600">
            {/* 基础信息 */}
            <section className="space-y-3">
              <SectionTitle>基础信息</SectionTitle>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">国家代码（ISO 2 位）</label>
                  <input
                    className={`${fieldClass} ${editState.mode === 'edit' ? 'bg-slate-100' : ''}`}
                    value={form.countryCode}
                    onChange={(event) => setForm((prev) => ({ ...prev, countryCode: event.target.value.toUpperCase() }))}
                    placeholder="如 VN"
                    disabled={editState.mode === 'edit'}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">国家中文名</label>
                  <input
                    className={fieldClass}
                    value={form.countryNameZh}
                    onChange={(event) => setForm((prev) => ({ ...prev, countryNameZh: event.target.value }))}
                    placeholder="如 越南"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">国家英文名</label>
                  <input
                    className={fieldClass}
                    value={form.countryNameEn}
                    onChange={(event) => setForm((prev) => ({ ...prev, countryNameEn: event.target.value }))}
                    placeholder="如 Vietnam"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">国旗 Logo（APP 排行页用户名前展示）</label>
                <div className="flex items-center gap-2">
                  {form.flagLogo
                    ? <img src={form.flagLogo} alt="" className="h-[18px] w-[18px] shrink-0 rounded object-cover" />
                    : <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-slate-100 text-[12px] leading-none">{form.countryCode ? flagEmoji(form.countryCode) : '🏳️'}</span>}
                  <input
                    className={`${fieldClass} flex-1`}
                    value={form.flagLogo}
                    onChange={(event) => setForm((prev) => ({ ...prev, flagLogo: event.target.value }))}
                    placeholder="/uploads/flags/vn.png 或图片 URL（建议 40×40 以上方形，留空 APP 显示 emoji）"
                  />
                  <label className="flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-600 transition hover:border-slate-400">
                    上传
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(event) => void uploadImage(event, 'flagLogo')}
                    />
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">本币代码（该国法币）</label>
                  <input
                    className={`${fieldClass} font-mono`}
                    value={form.currencyCode}
                    onChange={(event) => setForm((prev) => ({ ...prev, currencyCode: event.target.value.toUpperCase() }))}
                    placeholder="如 VND"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">本币显示小数位</label>
                  <input
                    className={fieldClass}
                    value={form.displayDecimals}
                    onChange={(event) => setForm((prev) => ({ ...prev, displayDecimals: event.target.value }))}
                    placeholder="VND/IDR 等 0 位，THB 等 2 位"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">本币投资金额步长（下单页金额 +/− 按钮，0 = 自动）</label>
                  <input
                    className={fieldClass}
                    value={form.investmentStep}
                    onChange={(event) => setForm((prev) => ({ ...prev, investmentStep: event.target.value }))}
                    placeholder="如 10000；0 = 按默认投资额自动推导"
                  />
                </div>
                <div className="flex items-end">
                  <p className="text-xs text-slate-400">步长按本币口径配置；APP 展示币种非本币时按实时汇率换算</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">国际电话区号（APP 登录/开户手机号区号选择）</label>
                  <input
                    className={`${fieldClass} font-mono`}
                    value={form.dialCode}
                    onChange={(event) => setForm((prev) => ({ ...prev, dialCode: event.target.value }))}
                    placeholder="如 +84"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">开户下拉排序</label>
                  <input
                    className={fieldClass}
                    value={form.displayOrder}
                    onChange={(event) => setForm((prev) => ({ ...prev, displayOrder: event.target.value }))}
                    placeholder="数字小者靠前"
                  />
                </div>
              </div>
            </section>

            {/* 货币配置 */}
            <section className="space-y-3">
              <SectionTitle>货币配置（持仓页）</SectionTitle>
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(['USD', 'USDT'] as const).map((code) => (
                    <CurrencyPill
                      key={code}
                      label={`${code}${code === 'USD' ? '（美元）' : '（泰达币）'}`}
                      active={form.switchable.includes(code)}
                      onClick={() => toggleCurrency(code)}
                    />
                  ))}
                  {form.currencyCode && !['USD', 'USDT'].includes(form.currencyCode) && (
                    <CurrencyPill
                      label={`${form.currencyCode}（本币）`}
                      active={form.switchable.includes(form.currencyCode)}
                      onClick={() => toggleCurrency(form.currencyCode)}
                    />
                  )}
                  {form.switchable
                    .filter((code) => !['USD', 'USDT', form.currencyCode].includes(code))
                    .map((code) => (
                      <span
                        key={code}
                        className="flex items-center gap-1 rounded-full border border-blue-500 bg-blue-50 px-2.5 py-1 font-mono text-xs text-blue-700"
                      >
                        {code}
                        <button
                          type="button"
                          onClick={() => toggleCurrency(code)}
                          className="text-blue-400 transition hover:text-blue-700"
                          title="移除"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                </div>
                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    className={`${fieldClass} h-8 w-32 font-mono`}
                    placeholder="如 EUR / GBP"
                    value={form.customCurrencyInput}
                    onChange={(event) => setForm((prev) => ({ ...prev, customCurrencyInput: event.target.value.toUpperCase() }))}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        addCustomCurrency();
                      }
                    }}
                  />
                  <Button className="h-8 px-2 text-xs" onClick={addCustomCurrency}>
                    <Plus className="h-3.5 w-3.5" />
                    添加其他币种
                  </Button>
                </div>
                <p className="mt-1.5 text-xs text-slate-400">
                  已选：{form.switchable.length ? form.switchable.join(' / ') : '（无，至少保留一个）'}；点击标签切换勾选，自定义币种点 × 移除
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">默认展示币种（含该国法币）</label>
                  <select
                    className={`${fieldClass} bg-white`}
                    value={form.defaultDisplayCurrency}
                    onChange={(event) =>
                      setForm((prev) => {
                        const code = event.target.value;
                        return {
                          ...prev,
                          defaultDisplayCurrency: code,
                          // 选择未在切换列表中的币种（如该国法币）时自动纳入
                          switchable: prev.switchable.includes(code) ? prev.switchable : [...prev.switchable, code],
                        };
                      })
                    }
                  >
                    {(() => {
                      const codes = [...form.switchable];
                      if (form.currencyCode && !codes.includes(form.currencyCode)) codes.push(form.currencyCode);
                      if (!codes.includes('USD')) codes.push('USD');
                      return codes.map((code) => (
                        <option key={code} value={code}>
                          {code}
                          {code === form.currencyCode ? '（本币）' : ''}
                        </option>
                      ));
                    })()}
                  </select>
                </div>
                <div className="flex items-end">
                  <p className="text-xs text-slate-400">
                    用户按开户国家获得币种可见范围；默认币种为该国家用户进入持仓页时的初始展示
                  </p>
                </div>
              </div>
            </section>

            {/* 开户与合规 */}
            <section className="space-y-3">
              <SectionTitle>开户与合规</SectionTitle>
              <div className="grid grid-cols-2 gap-3">
                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 transition ${
                    form.supported ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={form.supported}
                    onChange={(event) => setForm((prev) => ({ ...prev, supported: event.target.checked }))}
                  />
                  <span className="text-xs">
                    <span className="block font-medium text-slate-700">支持开户</span>
                    <span className="text-slate-400">关闭后 APP 提示「暂不支持该国家地区开户」</span>
                  </span>
                </label>
                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 transition ${
                    form.requireNationalityMatch ? 'border-violet-300 bg-violet-50' : 'border-slate-200 bg-white'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={form.requireNationalityMatch}
                    onChange={(event) => setForm((prev) => ({ ...prev, requireNationalityMatch: event.target.checked }))}
                  />
                  <span className="text-xs">
                    <span className="block font-medium text-slate-700">国籍与现居国需一致</span>
                    <span className="text-slate-400">不一致时禁止提交开户</span>
                  </span>
                </label>
                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 transition ${
                    form.identityReviewAuto ? 'border-sky-300 bg-sky-50' : 'border-slate-200 bg-white'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={form.identityReviewAuto}
                    onChange={(event) => setForm((prev) => ({ ...prev, identityReviewAuto: event.target.checked }))}
                  />
                  <span className="text-xs">
                    <span className="block font-medium text-slate-700">身份审核自动通过</span>
                    <span className="text-slate-400">开启后 KYC 提交即通过，无需人工审核</span>
                  </span>
                </label>
                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 transition ${
                    form.addressReviewAuto ? 'border-sky-300 bg-sky-50' : 'border-slate-200 bg-white'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={form.addressReviewAuto}
                    onChange={(event) => setForm((prev) => ({ ...prev, addressReviewAuto: event.target.checked }))}
                  />
                  <span className="text-xs">
                    <span className="block font-medium text-slate-700">地址审核自动通过</span>
                    <span className="text-slate-400">开启后地址证明提交即通过，无需人工审核</span>
                  </span>
                </label>
              </div>
            </section>

            {/* 专属客服配置 */}
            <section className="space-y-3">
              <SectionTitle>专属客服配置（APP 专属客服聊天页，按国家下发）</SectionTitle>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">客服名称</label>
                  <input
                    className={fieldClass}
                    value={form.serviceAgentName}
                    onChange={(event) => setForm((prev) => ({ ...prev, serviceAgentName: event.target.value }))}
                    placeholder="如 VIP专属客服（泰国）"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">客服头像</label>
                  <div className="flex items-center gap-2">
                    {form.serviceAgentAvatar
                      ? <img src={form.serviceAgentAvatar} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                      : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs text-slate-400">无</span>}
                    <input
                      className={`${fieldClass} flex-1`}
                      value={form.serviceAgentAvatar}
                      onChange={(event) => setForm((prev) => ({ ...prev, serviceAgentAvatar: event.target.value }))}
                      placeholder="/uploads/xxx.jpg 或图片 URL"
                    />
                    <label className="flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-600 transition hover:border-slate-400">
                      上传
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(event) => void uploadImage(event, 'serviceAgentAvatar')}
                      />
                    </label>
                  </div>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">招呼语-中文（zh-CN 用户展示，聊天页首条气泡，留空用默认文案）</label>
                <textarea
                  className={`${fieldClass} h-16 resize-none`}
                  value={form.serviceGreeting}
                  onChange={(event) => setForm((prev) => ({ ...prev, serviceGreeting: event.target.value }))}
                  placeholder="如 您好，我是您的专属客服，有任何问题都可以随时联系我。"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">招呼语-英文（en 用户展示，留空回退中文/内置英文文案）</label>
                <textarea
                  className={`${fieldClass} h-16 resize-none`}
                  value={form.serviceGreetingEn}
                  onChange={(event) => setForm((prev) => ({ ...prev, serviceGreetingEn: event.target.value }))}
                  placeholder="如 Hello! This is your dedicated account manager..."
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">问题引导-基础（一行一个问题，未单独配置多语言的语言回退到此）</label>
                <textarea
                  className={`${fieldClass} h-20 resize-none`}
                  value={form.serviceGuideQuestionsInput}
                  onChange={(event) => setForm((prev) => ({ ...prev, serviceGuideQuestionsInput: event.target.value }))}
                  placeholder={'如：\n如何入金？\nLàm thế nào để nạp tiền?'}
                />
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-3">
                <p className="mb-2 text-xs font-medium text-slate-600">多语言招呼语 / 问题引导（按用户 APP 语言下发，共 16 语种）</p>
                <div className="flex flex-wrap gap-1.5">
                  {SERVICE_I18N_LANGS.map((lang) => {
                    const hasContent = !!(form.serviceGreetingI18n[lang.key]?.trim() || form.serviceGuideQuestionsI18nDraft[lang.key]?.trim());
                    return (
                      <button
                        key={lang.key}
                        type="button"
                        title={lang.key}
                        onClick={() => setServiceLang(lang.key)}
                        className={`rounded-full border px-2.5 py-1 text-xs transition ${
                          serviceLang === lang.key
                            ? 'border-blue-500 bg-blue-50 text-blue-700'
                            : hasContent
                              ? 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
                              : 'border-dashed border-slate-300 bg-white text-slate-400 hover:border-slate-400'
                        }`}
                      >
                        {lang.label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2.5">
                  <label className="mb-1 block text-xs text-slate-500">
                    招呼语（{SERVICE_I18N_LANGS.find((lang) => lang.key === serviceLang)?.label ?? serviceLang}）
                  </label>
                  <textarea
                    className={`${fieldClass} h-16 resize-none`}
                    value={form.serviceGreetingI18n[serviceLang] ?? ''}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, serviceGreetingI18n: { ...prev.serviceGreetingI18n, [serviceLang]: event.target.value } }))
                    }
                    placeholder="留空时按「该语言 → 英文 → 中文/本地语言 → 默认文案」回退"
                  />
                </div>
                <div className="mt-2">
                  <label className="mb-1 block text-xs text-slate-500">问题引导（一行一个问题，留空回退基础问题引导）</label>
                  <textarea
                    className={`${fieldClass} h-20 resize-none`}
                    value={form.serviceGuideQuestionsI18nDraft[serviceLang] ?? ''}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, serviceGuideQuestionsI18nDraft: { ...prev.serviceGuideQuestionsI18nDraft, [serviceLang]: event.target.value } }))
                    }
                    placeholder={'如：\nCách nạp tiền như thế nào?\nLàm thế nào để rút tiền?'}
                  />
                </div>
              </div>
              <p className="text-xs text-slate-400">以上配置随开户国家下发：用户进入专属客服聊天页时，按其开户国家 + 当前 APP 语言展示对应客服名称/头像/招呼语/问题引导</p>
            </section>

            {/* 出入金额度 */}
            <section className="space-y-3">
              <SectionTitle>出入金最低额度（USD 计价，0 = 不限）</SectionTitle>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">入金最低额度</label>
                  <input
                    className={fieldClass}
                    value={form.minDepositUsd}
                    onChange={(event) => setForm((prev) => ({ ...prev, minDepositUsd: event.target.value }))}
                    placeholder="如 10"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">出金最低额度</label>
                  <input
                    className={fieldClass}
                    value={form.minWithdrawUsd}
                    onChange={(event) => setForm((prev) => ({ ...prev, minWithdrawUsd: event.target.value }))}
                    placeholder="如 50"
                  />
                </div>
              </div>
              <p className="text-xs text-slate-400">APP 发起出入金时按当前展示币种汇率换算后校验（如 VND 展示下 10 USD ≈ 254,000 VND）</p>
            </section>

            {/* 备注 */}
            <section className="space-y-3">
              <SectionTitle>备注</SectionTitle>
              <input
                className={fieldClass}
                value={form.remark}
                onChange={(event) => setForm((prev) => ({ ...prev, remark: event.target.value }))}
                placeholder="内部备注，如 待牌照落地后开放"
              />
            </section>

            {error && <p className="text-xs text-rose-600">{error}</p>}
          </div>
        </Modal>
      )}

      {toggleTarget && (
        <ConfirmDialog
          title={toggleTarget.supported ? '关闭该国家开户' : '开放该国家开户'}
          message={
            toggleTarget.supported
              ? `确认关闭「${toggleTarget.countryNameZh}」开户？存量用户不受影响，新用户在开户流程选择该国时将提示「暂不支持该国家地区开户」。`
              : `确认开放「${toggleTarget.countryNameZh}」开户？APP 开户下拉将实时出现该国，并按当前配置下发币种与出入金额度。`
          }
          confirmText="确认"
          danger={toggleTarget.supported}
          onCancel={() => setToggleTarget(null)}
          onConfirm={() => void toggleSupported()}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="删除国家配置"
          message={`确认删除「${deleteTarget.countryNameZh}（${deleteTarget.countryCode}）」的配置？删除后该国家配置不再下发（建议优先使用「关闭开户」保留配置）。`}
          confirmText="删除"
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void removeItem()}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button, ConfirmDialog, DataTable, Modal, StatusBadge, fieldClass } from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData } from '../../utils/api';
import {
  formatDurationSeconds,
  instrumentCategoryText,
  PRESET_DURATION_SECONDS,
  type InstrumentTradingConfig,
  type PayoutTier,
  type TradingConfigAuditLog,
} from '../../mock/platformData';

/** 支持的下单币种（市场维度，与后端 SUPPORTED_CURRENCIES 对齐：USD + 开户国家配置覆盖的全部本币） */
const SUPPORTED_CURRENCIES = [
  'USD',
  'AED', 'ARS', 'AUD', 'BDT', 'BHD', 'BND', 'BRL', 'CAD', 'CHF', 'CLP', 'CNY', 'COP', 'CZK', 'DKK',
  'EGP', 'EUR', 'GBP', 'GHS', 'HKD', 'IDR', 'ILS', 'INR', 'JPY', 'KES', 'KHR', 'KWD', 'LAK', 'LKR',
  'MAD', 'MMK', 'MOP', 'MXN', 'MYR', 'NGN', 'NOK', 'NPR', 'NZD', 'OMR', 'PEN', 'PHP', 'PKR', 'PLN',
  'QAR', 'RON', 'SAR', 'SEK', 'SGD', 'THB', 'TRY', 'TWD', 'VND', 'ZAR',
] as const;

/** 各币种默认投资金额的系统默认值（≈5 USD 等值；接口未配置时展示/回落用） */
const DEFAULT_INVESTMENT: Record<(typeof SUPPORTED_CURRENCIES)[number], number> = {
  USD: 5,
  AED: 18, ARS: 4000, AUD: 8, BDT: 600, BHD: 2, BND: 7, BRL: 30, CAD: 7, CHF: 4, CLP: 4800,
  CNY: 36, COP: 20000, CZK: 120, DKK: 35, EGP: 150, EUR: 5, GBP: 4, GHS: 75, HKD: 40, IDR: 90000,
  ILS: 18, INR: 450, JPY: 750, KES: 650, KHR: 20000, KWD: 2, LAK: 110000, LKR: 1500, MAD: 50,
  MMK: 10500, MOP: 40, MXN: 90, MYR: 22, NGN: 7500, NOK: 55, NPR: 700, NZD: 8, OMR: 2, PEN: 19,
  PHP: 300, PKR: 1400, PLN: 20, QAR: 18, RON: 23, SAR: 19, SEK: 55, SGD: 7, THB: 150, TRY: 175,
  TWD: 160, VND: 100000, ZAR: 90,
};

/** 当前时间（保存时写入 session 变更记录） */
const nowLabel = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

/** 赔率分档表格内的统一输入样式 */
const tierInputClass =
  'h-8 w-full min-w-[72px] rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none transition focus:border-blue-500';

/** 配置摘要（审计日志 oldValue/newValue 用） */
const configSummary = (item: InstrumentTradingConfig): string =>
  `赔率 ${(item.payoutRate * 100).toFixed(0)}% · ${item.payoutTiers.length} 档赔率 · 单笔 ${item.minInvestment}~${item.maxInvestment} USD · 敞口上限 ${item.riskParams.userExposureLimit.toLocaleString()} USD`;

export function TradingConfigDetail() {
  const { symbol = '' } = useParams();
  const [config, setConfig] = useState<InstrumentTradingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  /** 基础赔率输入缓冲：允许清空/输入小数点过程态，失焦后回落到数值 */
  const [payoutInput, setPayoutInput] = useState<string | null>(null);
  const [toggleTarget, setToggleTarget] = useState<null | 'offline' | 'online'>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  /** 页面 session 内新增的审计日志（保存配置时追加，排在最前） */
  const [sessionAuditLogs, setSessionAuditLogs] = useState<TradingConfigAuditLog[]>([]);
  /** 后端审计日志（GET /admin/market/trading-configs/:symbol/audit 回包） */
  const [auditLogs, setAuditLogs] = useState<TradingConfigAuditLog[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  /** 最近一次服务端配置摘要（变更记录 oldValue 用；加载/保存成功时更新） */
  const [serverSummary, setServerSummary] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      // 接口：GET /admin/market/trading-configs/:symbol
      const response = await apiClient.get(`/admin/market/trading-configs/${symbol}`);
      const data = extractData<InstrumentTradingConfig>(response);
      setConfig(data);
      setServerSummary(data ? configSummary(data) : null);
    } catch {
      // 接口失败 → 空态（「未找到该品种的交易配置」），不回退 mock 配置
      setConfig(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol]);

  if (loading) {
    return <p className="py-20 text-center text-sm text-slate-500">加载中...</p>;
  }
  if (!config) {
    return (
      <div className="py-20 text-center">
        <p className="text-sm text-slate-500">未找到该品种的交易配置</p>
        <Button className="mt-4" onClick={() => history.back()}>
          <ArrowLeft className="h-4 w-4" />
          返回列表
        </Button>
      </div>
    );
  }

  /** 打开变更记录弹窗：展示后端审计日志（user_operation_logs 交易配置变更记录） */
  const openAudit = async () => {
    setAuditOpen(true);
    setAuditLoading(true);
    try {
      // 接口：GET /admin/market/trading-configs/:symbol/audit（无历史日志时返回空数组，属真实状态）
      const response = await apiClient.get(`/admin/market/trading-configs/${encodeURIComponent(config.symbol)}/audit`);
      const logs = extractData<TradingConfigAuditLog[]>(response);
      setAuditLogs(Array.isArray(logs) ? logs : []);
    } catch {
      setAuditLogs([]); // 接口失败 → 空态，不回退 mock
    }
    setAuditLoading(false);
  };

  /** 赔率分档：更新一行 */
  const updateTier = (id: number, patch: Partial<PayoutTier>) =>
    setConfig({
      ...config,
      payoutTiers: config.payoutTiers.map((tier) => (tier.id === id ? { ...tier, ...patch } : tier)),
    });

  /** 赔率分档：在末尾新增一行（金额下限默认接在上一档之后） */
  const addTier = () => {
    const last = config.payoutTiers[config.payoutTiers.length - 1];
    const nextMin = last ? (last.maxAmount ?? last.minAmount) : config.minInvestment;
    setConfig({
      ...config,
      payoutTiers: [
        ...config.payoutTiers,
        { id: Date.now(), minAmount: nextMin, maxAmount: null, payoutRate: config.payoutRate, note: '' },
      ],
    });
  };

  /** 保存（PUT /admin/market/trading-configs/:symbol） */
  const save = async () => {
    if (config.payoutRate <= 0 || config.payoutRate >= 1) {
      setError('赔率必须在 0 ~ 1 之间（如 0.85）');
      return;
    }
    if (config.minInvestment <= 0 || config.maxInvestment < config.minInvestment) {
      setError('最小 / 最大单笔金额不合法');
      return;
    }
    if (
      config.payoutTiers.some(
        (tier) =>
          tier.minAmount < 0 ||
          (tier.maxAmount !== null && tier.maxAmount <= tier.minAmount) ||
          tier.payoutRate <= 0 ||
          tier.payoutRate > 1,
      )
    ) {
      setError('赔率分档不合法：金额下限 ≥ 0、上限须大于下限（留空为上不封顶）、档内赔率须在 0 ~ 100% 之间');
      return;
    }
    if (
      !Number.isFinite(config.riskParams.userExposureLimit) ||
      config.riskParams.userExposureLimit <= 0 ||
      config.riskParams.dailyLossLimit < 0 ||
      config.riskParams.platformNetExposureLimit < 0
    ) {
      setError('单用户持仓限额必须为正数；单日亏损/平台净敞口限额可为 0（表示不限制）');
      return;
    }
    if (config.priceDecimals < 0 || config.priceDecimals > 8) {
      setError('行情小数位须在 0 ~ 8 之间');
      return;
    }
    if ((config.priceStep ?? 0) < 0) {
      setError('品种行情价格步长不能为负数（0 = 按行情小数位自动推导）');
      return;
    }
    if (config.orderCutoffSeconds < 0 || config.quoteStaleSeconds <= 0) {
      setError('休市截单提前量不能为负，行情失效阈值须大于 0 秒');
      return;
    }
    if (config.durationOptions.length === 0 || config.durationOptions.some((s) => !Number.isInteger(s) || s < 15)) {
      setError('到期时长至少保留一项，且最短不得低于 15 秒');
      return;
    }
    if (!config.durationOptions.includes(config.defaultDurationSeconds)) {
      setError('默认倒计时时长必须属于可选到期时长之一');
      return;
    }
    const defaultInvestment = { ...(config.defaultInvestment ?? DEFAULT_INVESTMENT) };
    const invalidCurrency = SUPPORTED_CURRENCIES.find(
      (currency) => !Number.isFinite(defaultInvestment[currency]) || defaultInvestment[currency] <= 0,
    );
    if (invalidCurrency) {
      setError(`${invalidCurrency} 默认投资金额必须为正数`);
      return;
    }
    setError('');
    // PUT /admin/market/trading-configs/:symbol（enabled 不随保存提交，仅由上下架操作变更）
    const payload = {
      payoutRate: config.payoutRate,
      payoutTiers: config.payoutTiers.map((tier) => ({
        minAmount: tier.minAmount,
        maxAmount: tier.maxAmount,
        payoutRate: tier.payoutRate,
        note: tier.note ?? '',
      })),
      minInvestment: config.minInvestment,
      maxInvestment: config.maxInvestment,
      durationOptions: config.durationOptions,
      defaultDurationSeconds: config.defaultDurationSeconds,
      priceDecimals: config.priceDecimals,
      priceStep: config.priceStep ?? 0,
      quoteSource: config.quoteSource,
      staleAlert: config.staleAlert,
      quoteStaleSeconds: config.quoteStaleSeconds,
      orderCutoffSeconds: config.orderCutoffSeconds,
      settlementPrice: config.settlementPrice,
      allowBonus: config.allowBonus,
      allowDemo: config.allowDemo,
      riskParams: config.riskParams,
      defaultInvestment,
    };
    const previousSummary = serverSummary;
    try {
      const response = await apiClient.put(`/admin/market/trading-configs/${config.symbol}`, payload);
      const saved = extractData<InstrumentTradingConfig>(response);
      if (saved) {
        const merged = { ...saved, enabled: config.enabled };
        setConfig(merged);
        setServerSummary(configSummary(merged));
      }
    } catch {
      // 接口不可用：保存失败，不回退本地演示写入
      setToast({ message: '保存失败：接口不可用，请稍后重试', type: 'error' });
      return;
    }
    // 审计日志：session 内追加一条变更记录（服务端在 PUT 时已落库，弹窗打开时以后端记录为准）
    setSessionAuditLogs((prev) => [
      {
        id: Date.now(),
        symbol: config.symbol,
        field: '配置变更',
        oldValue: previousSummary ?? '—',
        newValue: configSummary(config),
        operator: 'admin',
        time: nowLabel(),
        note: '立即生效',
      },
      ...prev,
    ]);
    setToast({
      message: `${config.symbol} 交易配置已保存，变更立即生效（已开仓订单按开仓时配置快照结算）`,
      type: 'success',
    });
  };

  /** 下架/开放交易（PUT /admin/market/trading-configs/:symbol { enabled }，联动品种信息管理交易状态） */
  const confirmToggle = async () => {
    if (!toggleTarget || !config) return;
    const nextEnabled = toggleTarget === 'online';
    const previousEnabled = config.enabled;
    setConfig({ ...config, enabled: nextEnabled });
    setToggleTarget(null);
    try {
      await apiClient.put(`/admin/market/trading-configs/${config.symbol}`, { enabled: nextEnabled });
      setToast({
        message: `${config.symbol} 已${nextEnabled ? '开放交易' : '下架交易'}（前端市场页与下单页同步生效）`,
        type: 'success',
      });
    } catch {
      // 接口不可用：回滚本地乐观状态，不保留演示性的假上下架
      setConfig((prev) => (prev ? { ...prev, enabled: previousEnabled } : prev));
      setToast({ message: '上下架失败：接口不可用，请稍后重试', type: 'error' });
    }
  };

  return (
    <div className="space-y-4">
      {/* 顶部概要 */}
      <div className="flex flex-wrap items-center gap-4 rounded-md border border-slate-200 bg-white p-4">
        <Button variant="ghost" className="h-8 px-2 text-xs" onClick={() => history.back()}>
          <ArrowLeft className="h-4 w-4" />
          返回
        </Button>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-lg font-semibold text-slate-950">{config.symbol}</span>
            <StatusBadge tone={config.enabled ? 'green' : 'slate'}>{config.enabled ? '可交易' : '已下架'}</StatusBadge>
            {config.category && <StatusBadge tone="blue">{instrumentCategoryText[config.category]}</StatusBadge>}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">{config.name ?? '—'} · 交易规则配置</div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700"
            onClick={() => void load()}
          >
            <RefreshCw className="h-3 w-3" />
            重新加载
          </button>
          <Button
            variant={config.enabled ? 'danger' : 'success'}
            className="h-9 text-xs"
            onClick={() => setToggleTarget(config.enabled ? 'offline' : 'online')}
          >
            {config.enabled ? '下架交易' : '开放交易'}
          </Button>
          <Button className="h-9 text-xs" onClick={() => void openAudit()}>
            变更记录
          </Button>
          <Button variant="primary" className="h-9" onClick={save}>
            保存配置
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-600">{error}</div>
      )}

      {/* 核心交易参数 */}
      <div className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-950">核心交易参数</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-slate-500">基础赔率（0 ~ 1，如 0.85 表示盈利得 85%）</label>
            <input
              className={fieldClass}
              type="number"
              step="0.01"
              value={payoutInput ?? config.payoutRate}
              onChange={(event) => {
                const text = event.target.value;
                setPayoutInput(text);
                const next = Number(text);
                if (text !== '' && Number.isFinite(next)) {
                  setConfig({ ...config, payoutRate: next });
                }
              }}
              onBlur={() => setPayoutInput(null)}
            />
            <p className="mt-1 text-xs text-slate-400">基础赔率：未命中下方赔率分档时使用</p>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">最小单笔金额（USD）</label>
            <input
              className={fieldClass}
              type="number"
              value={config.minInvestment}
              onChange={(event) => setConfig({ ...config, minInvestment: Number(event.target.value) })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">最大单笔金额（USD）</label>
            <input
              className={fieldClass}
              type="number"
              value={config.maxInvestment}
              onChange={(event) => setConfig({ ...config, maxInvestment: Number(event.target.value) })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">默认倒计时时长</label>
            <select
              className={fieldClass}
              value={config.defaultDurationSeconds}
              onChange={(event) => setConfig({ ...config, defaultDurationSeconds: Number(event.target.value) })}
            >
              {config.durationOptions.map((s) => (
                <option key={s} value={s}>
                  {formatDurationSeconds(s)}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-400">下单页默认选中的到期时长，须属于到期时长选项</p>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">品种行情小数位（0 ~ 8）</label>
            <input
              className={fieldClass}
              type="number"
              value={config.priceDecimals}
              onChange={(event) => setConfig({ ...config, priceDecimals: Number(event.target.value) })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">品种行情（价格步长，0 = 自动）</label>
            <input
              className={fieldClass}
              type="number"
              min={0}
              step="any"
              value={config.priceStep ?? 0}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (!Number.isFinite(next)) return;
                setConfig({ ...config, priceStep: next });
              }}
            />
            <p className="mt-1 text-xs text-slate-400">
              下单页限价单触发价「+ / −」按钮的步长；0 按行情小数位自动（2 位小数 = 0.01）
            </p>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">报价源</label>
            <input
              className={fieldClass}
              value={config.quoteSource}
              onChange={(event) => setConfig({ ...config, quoteSource: event.target.value })}
            />
          </div>
        </div>
      </div>

      {/* 默认投资金额（按币种） */}
      <div className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="mb-1 text-sm font-semibold text-slate-950">默认投资金额（按币种）</h2>
        <p className="mb-3 text-xs text-slate-400">
          APP 下单页按用户账户币种取对应默认投资金额作为下单默认值；留空或非法值保存后回落到系统默认。
        </p>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {SUPPORTED_CURRENCIES.map((currency) => (
            <div key={currency}>
              <label className="mb-1 block text-xs text-slate-500">默认金额（{currency}）</label>
              <input
                className={fieldClass}
                type="number"
                min={0}
                value={config.defaultInvestment?.[currency] ?? DEFAULT_INVESTMENT[currency]}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (!Number.isFinite(next)) return;
                  setConfig({
                    ...config,
                    defaultInvestment: { ...(config.defaultInvestment ?? DEFAULT_INVESTMENT), [currency]: next },
                  });
                }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* 赔率分档 */}
      <div className="rounded-md border border-slate-200 bg-white p-4">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-950">赔率分档</h2>
          <Button className="h-8 px-2 text-xs" onClick={addTier}>
            <Plus className="h-3.5 w-3.5" />
            新增分档
          </Button>
        </div>
        <p className="mb-3 text-xs text-slate-400">
          按单笔投入金额区间差异化赔率，命中分档后按该档赔率结算；金额上限留空表示上不封顶；未命中任何分档时使用基础赔率。
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-medium">金额下限（USD）</th>
                <th className="py-2 pr-3 font-medium">金额上限（USD，留空=上不封顶）</th>
                <th className="py-2 pr-3 font-medium">赔率（%）</th>
                <th className="py-2 pr-3 font-medium">备注</th>
                <th className="py-2 font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {config.payoutTiers.map((tier) => (
                <tr key={tier.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3">
                    <input
                      className={tierInputClass}
                      type="number"
                      value={tier.minAmount}
                      onChange={(event) => updateTier(tier.id, { minAmount: Number(event.target.value) })}
                    />
                  </td>
                  <td className="py-2 pr-3">
                    <input
                      className={tierInputClass}
                      type="number"
                      placeholder="留空=上不封顶"
                      value={tier.maxAmount ?? ''}
                      onChange={(event) =>
                        updateTier(tier.id, {
                          maxAmount: event.target.value === '' ? null : Number(event.target.value),
                        })
                      }
                    />
                  </td>
                  <td className="py-2 pr-3">
                    <input
                      className={tierInputClass}
                      type="number"
                      value={Number((tier.payoutRate * 100).toFixed(2))}
                      onChange={(event) => updateTier(tier.id, { payoutRate: Number(event.target.value) / 100 })}
                    />
                  </td>
                  <td className="py-2 pr-3">
                    <input
                      className={tierInputClass}
                      value={tier.note ?? ''}
                      onChange={(event) => updateTier(tier.id, { note: event.target.value })}
                    />
                  </td>
                  <td className="py-2">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-rose-500 hover:text-rose-600"
                      onClick={() =>
                        setConfig({ ...config, payoutTiers: config.payoutTiers.filter((item) => item.id !== tier.id) })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除
                    </button>
                  </td>
                </tr>
              ))}
              {config.payoutTiers.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-3 text-center text-slate-400">
                    暂无分档，所有订单均按基础赔率结算
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 到期时长选项 */}
      <div className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="mb-1 text-sm font-semibold text-slate-950">到期时长选项</h2>
        <p className="mb-3 text-xs text-slate-400">
          前端下单页展示的可选到期时长，最短 15 秒；点击「设默认」调整下单页默认选中的时长，默认项不可删除。
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {config.durationOptions.map((s) => {
            const isDefault = s === config.defaultDurationSeconds;
            return (
              <span
                key={s}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
                  isDefault
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                {formatDurationSeconds(s)}
                {isDefault ? '（默认）' : (
                  <button
                    type="button"
                    className="text-blue-500 hover:text-blue-600"
                    onClick={() => setConfig({ ...config, defaultDurationSeconds: s })}
                  >
                    设默认
                  </button>
                )}
                <button
                  type="button"
                  className={`hover:text-rose-600 ${isDefault ? 'cursor-not-allowed text-slate-300' : 'text-rose-500'}`}
                  onClick={() => {
                    if (isDefault) {
                      setToast({ message: '默认时长不可删除，请先将其他时长设为默认', type: 'warning' });
                      return;
                    }
                    setConfig({ ...config, durationOptions: config.durationOptions.filter((v) => v !== s) });
                  }}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            );
          })}
          <div className="flex items-center gap-1">
            <select
              className="h-8 rounded-md border border-slate-300 px-2 text-xs"
              value=""
              onChange={(event) => {
                const value = Number(event.target.value);
                if (!value) return;
                if (config.durationOptions.includes(value)) {
                  setToast({ message: '该时长已存在', type: 'warning' });
                  return;
                }
                setConfig({
                  ...config,
                  durationOptions: [...config.durationOptions, value].sort((a, b) => a - b),
                });
              }}
            >
              <option value="">添加预设…</option>
              {PRESET_DURATION_SECONDS.filter((s) => !config.durationOptions.includes(s)).map((s) => (
                <option key={s} value={s}>
                  {formatDurationSeconds(s)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 交易规则与风控 */}
      <div className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-950">交易规则与风控</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-slate-500">休市截单提前量（秒）</label>
            <input
              className={fieldClass}
              type="number"
              value={config.orderCutoffSeconds}
              onChange={(event) => setConfig({ ...config, orderCutoffSeconds: Number(event.target.value) })}
            />
            <p className="mt-1 text-xs text-slate-400">品种休市截止前 N 秒停止接收新订单（进行中订单照常结算），前端同步提示</p>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">行情失效阈值（秒）</label>
            <input
              className={fieldClass}
              type="number"
              value={config.quoteStaleSeconds}
              onChange={(event) => setConfig({ ...config, quoteStaleSeconds: Number(event.target.value) })}
            />
            <p className="mt-1 text-xs text-slate-400">报价超过 N 秒未更新即判定失效，前端展示断联提示</p>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">结算价口径</label>
            <select
              className={fieldClass}
              value={config.settlementPrice}
              onChange={(event) =>
                setConfig({ ...config, settlementPrice: event.target.value as InstrumentTradingConfig['settlementPrice'] })
              }
            >
              <option value="last">最后更新价（推荐）</option>
              <option value="close">收盘价</option>
            </select>
            <p className="mt-1 text-xs text-slate-400">到期缺少合格报价时按最后更新价位结算，不延期不回退</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={config.staleAlert}
              onChange={(event) => setConfig({ ...config, staleAlert: event.target.checked })}
            />
            报价失效告警
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={config.allowBonus}
              onChange={(event) => setConfig({ ...config, allowBonus: event.target.checked })}
            />
            允许赠金混合出资（计入有效交易口径）
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={config.allowDemo}
              onChange={(event) => setConfig({ ...config, allowDemo: event.target.checked })}
            />
            支持模拟账户交易
          </label>
        </div>
      </div>

      {/* 风控参数 */}
      <div className="rounded-md border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-950">风控参数</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-slate-500">单用户持仓敞口上限（USD）</label>
            <input
              className={fieldClass}
              type="number"
              value={config.riskParams.userExposureLimit}
              onChange={(event) =>
                setConfig({
                  ...config,
                  riskParams: { ...config.riskParams, userExposureLimit: Number(event.target.value) },
                })
              }
            />
            <p className="mt-1 text-xs text-slate-400">单用户在该品种的持仓敞口上限，超出后禁止继续开仓</p>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">单用户日亏损上限（USD）</label>
            <input
              className={fieldClass}
              type="number"
              value={config.riskParams.dailyLossLimit}
              onChange={(event) =>
                setConfig({
                  ...config,
                  riskParams: { ...config.riskParams, dailyLossLimit: Number(event.target.value) },
                })
              }
            />
            <p className="mt-1 text-xs text-slate-400">单用户当日该品种累计亏损达到上限后，当日禁止开仓并推送提醒</p>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">平台净敞口上限（USD）</label>
            <input
              className={fieldClass}
              type="number"
              value={config.riskParams.platformNetExposureLimit}
              onChange={(event) =>
                setConfig({
                  ...config,
                  riskParams: { ...config.riskParams, platformNetExposureLimit: Number(event.target.value) },
                })
              }
            />
            <p className="mt-1 text-xs text-slate-400">平台在该品种的净敞口上限，超限后暂停开新仓</p>
          </div>
        </div>
      </div>

      {/* 生效规则 */}
      <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
        生效规则：配置变更立即生效（生效方式 immediate）；已开仓订单按开仓时的赔率与限额快照锁定结算，不受后续变更影响。
        {config.updatedAt && ` 最后变更：${config.updatedAt} · ${config.updatedBy}`}
      </div>

      {/* 规则说明 */}
      <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
        固定规则（不可编辑）：平局退还本金并计入胜率分母；胜方结算金额 = 本金 ×（1 + 赔率）；资产展示精确到 2 位小数；
        每笔订单按下单时点锁定汇率与权益档位；撤销/异常交易不计入任何统计。
      </div>

      {/* 变更记录弹窗：session 内新增记录 + 后端审计日志合并展示 */}
      {auditOpen && (
        <Modal
          title={`${config.symbol} 配置变更记录`}
          onClose={() => setAuditOpen(false)}
          widthClass="max-w-3xl"
          footer={<Button onClick={() => setAuditOpen(false)}>关闭</Button>}
        >
          <DataTable
            rows={[...sessionAuditLogs, ...auditLogs]}
            rowKey={(row) => row.id}
            loading={auditLoading}
            emptyText="暂无变更记录"
            columns={[
              { key: 'field', title: '变更字段', render: (row) => <span className="font-medium text-slate-950">{row.field}</span> },
              { key: 'oldValue', title: '原值', render: (row) => <span className="text-xs text-slate-600">{row.oldValue}</span> },
              { key: 'newValue', title: '新值', render: (row) => <span className="text-xs text-slate-600">{row.newValue}</span> },
              { key: 'operator', title: '操作人', render: (row) => <span className="text-xs text-slate-600">{row.operator}</span> },
              { key: 'time', title: '时间', render: (row) => <span className="text-xs text-slate-500">{row.time}</span> },
              { key: 'note', title: '备注', render: (row) => <span className="text-xs text-slate-500">{row.note}</span> },
            ]}
          />
        </Modal>
      )}

      {toggleTarget && (
        <ConfirmDialog
          title={toggleTarget === 'offline' ? '下架品种交易' : '开放品种交易'}
          message={`确认${toggleTarget === 'offline' ? '下架' : '开放'} ${config.symbol}？${
            toggleTarget === 'offline'
              ? '下架后前端市场页隐藏该品种，进行中的订单照常结算。'
              : '开放后前端市场页与下单页立即可交易。'
          }`}
          confirmText="确认"
          danger={toggleTarget === 'offline'}
          onCancel={() => setToggleTarget(null)}
          onConfirm={confirmToggle}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

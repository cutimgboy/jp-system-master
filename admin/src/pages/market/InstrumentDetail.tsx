import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Button, fieldClass, StatusBadge } from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData, API_BASE_URL } from '../../utils/api';
import { SectionCard } from '../user-management/shared';
import {
  instrumentCategoryText,
  instrumentLangText,
  instrumentLanguages,
  tradingHoursSummary,
  weekKeys,
  weekText,
  type InstrumentInfo,
  type InstrumentLang,
  type LangText,
  type TradingDay,
  type TradingSegment,
} from '../../mock/platformData';

type Section = 'base' | 'tdk' | 'info' | 'faq' | 'hours' | 'company' | 'coin' | 'quote';

/** 行情数据分区：K 线周期选项（对应后端 /api/quote/kline 支持的 interval） */
const quoteIntervals = [
  { value: '1m', label: '1 分钟' },
  { value: '5m', label: '5 分钟' },
  { value: '15m', label: '15 分钟' },
  { value: '1h', label: '1 小时' },
  { value: '1d', label: '1 天' },
] as const;

type QuoteKlineRow = {
  time: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  price?: number;
  volume?: number;
};

type AdminQuoteSnapshot = {
  symbol?: string;
  bid?: number | string;
  ask?: number | string;
  status?: string;
  delayStatus?: string;
  updatedTime?: string;
  source?: string;
};

/** 行情数据源选项（trading_settings.quote_source，与品种交易配置 / 品种行情数据页口径一致） */
const quoteSourceOptions: string[] = ['主行情源 A', '主行情源 B', '备用行情源', '模拟行情源'];

type CompanyForm = {
  companyName: string;
  isinCode: string;
  ceo: string;
  marketCn: string;
  marketEn: string;
  countryCn: string;
  countryEn: string;
  countryVn: string;
  website: string;
  listingDate: string;
  fiscalYearEnd: string;
  issuePrice: string;
  foundedYear: string;
  employees: string;
  address: string;
  city: string;
  provinceCn: string;
  provinceEn: string;
  zipCode: string;
  phone: string;
  descriptionCn: string;
  descriptionVn: string;
};

type CoinForm = {
  marketCapRank: string;
  marketCap: string;
  fullyDilutedMarketCap: string;
  circulatingSupply: string;
  maxSupply: string;
  totalSupply: string;
  launchDate: string;
  allTimeHigh: string;
  allTimeLow: string;
  descriptionCn: string;
  descriptionVn: string;
};

type InstrumentsInfoResponse = {
  stockInfo: Record<string, unknown> | null;
  cryptoInfo: Record<string, unknown> | null;
};

const emptyCompanyForm: CompanyForm = {
  companyName: '',
  isinCode: '',
  ceo: '',
  marketCn: '',
  marketEn: '',
  countryCn: '',
  countryEn: '',
  countryVn: '',
  website: '',
  listingDate: '',
  fiscalYearEnd: '',
  issuePrice: '',
  foundedYear: '',
  employees: '',
  address: '',
  city: '',
  provinceCn: '',
  provinceEn: '',
  zipCode: '',
  phone: '',
  descriptionCn: '',
  descriptionVn: '',
};

const emptyCoinForm: CoinForm = {
  marketCapRank: '',
  marketCap: '',
  fullyDilutedMarketCap: '',
  circulatingSupply: '',
  maxSupply: '',
  totalSupply: '',
  launchDate: '',
  allTimeHigh: '',
  allTimeLow: '',
  descriptionCn: '',
  descriptionVn: '',
};

// 后端字段可能为 null/数字，统一转成表单字符串；null → 空串
const toInputText = (value: unknown): string =>
  value === null || value === undefined ? '' : String(value);

// date input 只接受 YYYY-MM-DD，截掉可能附带的时间部分
const toInputDate = (value: unknown): string => {
  const text = toInputText(value);
  return text.length > 10 ? text.slice(0, 10) : text;
};

const fillCompanyForm = (info: Record<string, unknown>): CompanyForm => ({
  companyName: toInputText(info.companyName),
  isinCode: toInputText(info.isinCode),
  ceo: toInputText(info.ceo),
  marketCn: toInputText(info.marketCn),
  marketEn: toInputText(info.marketEn),
  countryCn: toInputText(info.countryCn),
  countryEn: toInputText(info.countryEn),
  countryVn: toInputText(info.countryVn),
  website: toInputText(info.website),
  listingDate: toInputDate(info.listingDate),
  fiscalYearEnd: toInputDate(info.fiscalYearEnd),
  issuePrice: toInputText(info.issuePrice),
  foundedYear: toInputText(info.foundedYear),
  employees: toInputText(info.employees),
  address: toInputText(info.address),
  city: toInputText(info.city),
  provinceCn: toInputText(info.provinceCn),
  provinceEn: toInputText(info.provinceEn),
  zipCode: toInputText(info.zipCode),
  phone: toInputText(info.phone),
  descriptionCn: toInputText(info.descriptionCn),
  descriptionVn: toInputText(info.descriptionVn),
});

const fillCoinForm = (info: Record<string, unknown>): CoinForm => ({
  marketCapRank: toInputText(info.marketCapRank),
  marketCap: toInputText(info.marketCap),
  fullyDilutedMarketCap: toInputText(info.fullyDilutedMarketCap),
  circulatingSupply: toInputText(info.circulatingSupply),
  maxSupply: toInputText(info.maxSupply),
  totalSupply: toInputText(info.totalSupply),
  launchDate: toInputDate(info.launchDate),
  allTimeHigh: toInputText(info.allTimeHigh),
  allTimeLow: toInputText(info.allTimeLow),
  descriptionCn: toInputText(info.descriptionCn),
  descriptionVn: toInputText(info.descriptionVn),
});

// PUT 为全量 upsert：省略字段会被清空为 null，因此保存时始终提交全部字段（空值 → null）
const normalizeText = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

const normalizeInt = (value: string): number | null => {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isNaN(parsed) ? null : parsed;
};

const normalizeDecimal = (value: string): number | null => {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
};

export function InstrumentDetail() {
  const { id = '' } = useParams();
  const [instrument, setInstrument] = useState<InstrumentInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<Section>('base');
  const [lang, setLang] = useState<InstrumentLang>('zh-CN');
  const [faqOpenId, setFaqOpenId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [companyForm, setCompanyForm] = useState<CompanyForm>(emptyCompanyForm);
  const [coinForm, setCoinForm] = useState<CoinForm>(emptyCoinForm);
  // 行情数据分区：实时快照 + K 线（周期可切换，来自行情服务公共接口）
  const [quoteInterval, setQuoteInterval] = useState<(typeof quoteIntervals)[number]['value']>('5m');
  const [quoteKlines, setQuoteKlines] = useState<QuoteKlineRow[]>([]);
  const [quoteSnapshot, setQuoteSnapshot] = useState<AdminQuoteSnapshot | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteFailed, setQuoteFailed] = useState(false);
  // 行情数据源（trading_settings.quote_source，可在行情数据分区切换行情链路）
  const [quoteSource, setQuoteSource] = useState('');
  const [quoteSourceSaving, setQuoteSourceSaving] = useState(false);

  // 加载当前品种行情数据源：GET /admin/market/trading-configs/:symbol → quoteSource
  useEffect(() => {
    if (!instrument?.symbol) return;
    let cancelled = false;
    apiClient
      .get(`/admin/market/trading-configs/${encodeURIComponent(instrument.symbol)}`)
      .then((response) => {
        if (cancelled) return;
        const config = extractData<{ quoteSource?: string }>(response);
        setQuoteSource(config?.quoteSource || '');
      })
      .catch(() => {
        if (!cancelled) setQuoteSource('');
      });
    return () => {
      cancelled = true;
    };
  }, [instrument?.symbol]);

  /** 切换行情数据源：PUT /admin/market/trading-configs/:symbol { quoteSource }，失败回退旧值 */
  const changeQuoteSource = async (next: string) => {
    if (!instrument || next === quoteSource) return;
    const prev = quoteSource;
    setQuoteSource(next);
    setQuoteSourceSaving(true);
    try {
      await apiClient.put(`/admin/market/trading-configs/${encodeURIComponent(instrument.symbol)}`, { quoteSource: next });
      setToast({ message: `行情数据源已切换为「${next}」，品种交易配置 / 品种行情数据页同步生效`, type: 'success' });
    } catch {
      setQuoteSource(prev);
      setToast({ message: '行情数据源保存失败，请确认后端服务已启动', type: 'error' });
    } finally {
      setQuoteSourceSaving(false);
    }
  };

  const loadQuoteData = async () => {
    if (!instrument?.symbol) return;
    setQuoteLoading(true);
    setQuoteFailed(false);
    try {
      // 行情快照：GET /admin/market/quotes（批量，前端按 symbol 过滤本品种）
      const quotesResponse = await apiClient.get('/admin/market/quotes');
      const quotes = extractData<AdminQuoteSnapshot[]>(quotesResponse);
      setQuoteSnapshot(quotes?.find((item) => item.symbol === instrument.symbol) ?? null);
    } catch {
      setQuoteSnapshot(null);
    }
    try {
      // K 线：GET /api/quote/kline/:code?interval=&limit=（行情服务公共接口，支持 end_time 分页）
      const klineResponse = await apiClient.get(`/api/quote/kline/${encodeURIComponent(instrument.symbol)}`, {
        params: { interval: quoteInterval, limit: 60 },
      });
      const payload = extractData<{ data?: QuoteKlineRow[] } | QuoteKlineRow[]>(klineResponse);
      const rows = Array.isArray(payload) ? payload : payload?.data ?? [];
      setQuoteKlines(Array.isArray(rows) ? rows.slice(-60) : []);
    } catch {
      setQuoteKlines([]);
      setQuoteFailed(true);
    } finally {
      setQuoteLoading(false);
    }
  };

  useEffect(() => {
    void loadQuoteData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instrument?.symbol, quoteInterval]);

  const load = async () => {
    setLoading(true);
    try {
      // 接口：GET /admin/market/instruments/:id（失败 → 未找到，不回退 mock）
      const response = await apiClient.get(`/admin/market/instruments/${id}`);
      setInstrument(extractData<InstrumentInfo>(response));
    } catch {
      setInstrument(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // 品种信息（公司信息 / 币种信息）独立接口加载；失败不阻塞页面，表单留空
  useEffect(() => {
    if (!instrument) return;
    const symbol = instrument.symbol;
    const category = instrument.category;
    let cancelled = false;
    const loadInfo = async () => {
      try {
        // 接口：GET /admin/market/instruments-info/{symbol}（后端自动归一化 .US 后缀）
        const response = await apiClient.get(`/admin/market/instruments-info/${symbol}`);
        const data = extractData<InstrumentsInfoResponse>(response);
        if (cancelled || !data) return;
        if (category === 'stock' && data.stockInfo) {
          setCompanyForm(fillCompanyForm(data.stockInfo));
        } else if (category === 'crypto' && data.cryptoInfo) {
          setCoinForm(fillCoinForm(data.cryptoInfo));
        }
      } catch {
        // GET 失败不阻塞页面，表单保持留空
      }
    };
    void loadInfo();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instrument?.symbol, instrument?.category]);

  if (loading) {
    return <p className="py-20 text-center text-sm text-slate-500">加载中...</p>;
  }
  if (!instrument) {
    return (
      <div className="py-20 text-center">
        <p className="text-sm text-slate-500">未找到该品种</p>
        <Button className="mt-4" onClick={() => history.back()}>
          <ArrowLeft className="h-4 w-4" />
          返回列表
        </Button>
      </div>
    );
  }

  /**
   * 保存：serverPatch 存在时调用 PUT /admin/market/instruments/:id 落库
   *（基础信息 / 品种简介 / 品种 Logo / 交易时间）；TDK / FAQ 板块后端无存储列，保存按钮明确提示不支持在线修改。
   */
  const persist = async (message: string, serverPatch?: Record<string, unknown>) => {
    if (!serverPatch || !instrument) {
      setToast({ message: '该配置暂不支持在线修改', type: 'warning' });
      return;
    }
    try {
      const response = await apiClient.put(`/admin/market/instruments/${instrument.id}`, serverPatch);
      const saved = extractData<InstrumentInfo>(response);
      // Logo 已由后端真实存储（含移除后空串），直接采用服务端返回值，不再回退旧值
      if (saved) setInstrument(saved);
      setToast({ message, type: 'success' });
    } catch {
      setToast({ message: '保存失败，请确认后端服务已启动', type: 'error' });
    }
  };

  /**
   * 上传品种 Logo：POST /upload（multipart，后台账号 token 与用户 token 同一 JWT 守卫体系）拿到
   * /uploads/... 相对地址后 PUT instruments/:id { logo } 落库
   */
  const uploadLogo = async (file: File) => {
    if (!instrument) return;
    const form = new FormData();
    form.append('file', file);
    try {
      const uploadRes = await apiClient.post('/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = extractData<{ url?: string }>(uploadRes)?.url ?? '';
      if (!url) throw new Error('上传接口未返回地址');
      await persist('品种 Logo 已更新，APP 端接口即时生效', { logo: url });
    } catch {
      setToast({ message: 'Logo 上传失败，请确认图片为 JPG/PNG/WebP/SVG 且不超过 5MB', type: 'error' });
    }
  };

  /** 保存公司信息：PUT /admin/market/instruments-info/stock/{symbol}（全量 upsert，空值提交 null 以支持清空） */
  const saveCompanyInfo = async () => {
    if (!instrument) return;
    const payload = {
      companyName: normalizeText(companyForm.companyName),
      isinCode: normalizeText(companyForm.isinCode),
      ceo: normalizeText(companyForm.ceo),
      marketCn: normalizeText(companyForm.marketCn),
      marketEn: normalizeText(companyForm.marketEn),
      countryCn: normalizeText(companyForm.countryCn),
      countryEn: normalizeText(companyForm.countryEn),
      countryVn: normalizeText(companyForm.countryVn),
      website: normalizeText(companyForm.website),
      listingDate: normalizeText(companyForm.listingDate),
      fiscalYearEnd: normalizeText(companyForm.fiscalYearEnd),
      issuePrice: normalizeDecimal(companyForm.issuePrice),
      foundedYear: normalizeInt(companyForm.foundedYear),
      employees: normalizeInt(companyForm.employees),
      address: normalizeText(companyForm.address),
      city: normalizeText(companyForm.city),
      provinceCn: normalizeText(companyForm.provinceCn),
      provinceEn: normalizeText(companyForm.provinceEn),
      zipCode: normalizeText(companyForm.zipCode),
      phone: normalizeText(companyForm.phone),
      descriptionCn: normalizeText(companyForm.descriptionCn),
      descriptionVn: normalizeText(companyForm.descriptionVn),
    };
    try {
      await apiClient.put(`/admin/market/instruments-info/stock/${instrument.symbol}`, payload);
      setToast({ message: '公司信息已保存，APP 端即时生效', type: 'success' });
    } catch {
      setToast({ message: '公司信息保存失败，请确认后端服务已启动', type: 'error' });
    }
  };

  /** 保存币种信息：PUT /admin/market/instruments-info/crypto/{symbol}（全量 upsert，空值提交 null 以支持清空） */
  const saveCoinInfo = async () => {
    if (!instrument) return;
    const payload = {
      marketCapRank: normalizeInt(coinForm.marketCapRank),
      marketCap: normalizeText(coinForm.marketCap),
      fullyDilutedMarketCap: normalizeText(coinForm.fullyDilutedMarketCap),
      circulatingSupply: normalizeText(coinForm.circulatingSupply),
      maxSupply: normalizeText(coinForm.maxSupply),
      totalSupply: normalizeText(coinForm.totalSupply),
      launchDate: normalizeText(coinForm.launchDate),
      allTimeHigh: normalizeDecimal(coinForm.allTimeHigh),
      allTimeLow: normalizeDecimal(coinForm.allTimeLow),
      descriptionCn: normalizeText(coinForm.descriptionCn),
      descriptionVn: normalizeText(coinForm.descriptionVn),
    };
    try {
      await apiClient.put(`/admin/market/instruments-info/crypto/${instrument.symbol}`, payload);
      setToast({ message: '币种信息已保存，APP 端即时生效', type: 'success' });
    } catch {
      setToast({ message: '币种信息保存失败，请确认后端服务已启动', type: 'error' });
    }
  };

  const renderCompanyField = (
    label: string,
    key: keyof CompanyForm,
    options?: { type?: 'text' | 'number' | 'date'; step?: string },
  ) => (
    <div>
      <label className="mb-1 block text-xs text-slate-500">{label}</label>
      <input
        className={fieldClass}
        type={options?.type ?? 'text'}
        step={options?.step}
        value={companyForm[key]}
        onChange={(event) =>
          setCompanyForm((prev) => {
            const next: CompanyForm = { ...prev };
            next[key] = event.target.value;
            return next;
          })
        }
      />
    </div>
  );

  const renderCoinField = (
    label: string,
    key: keyof CoinForm,
    options?: { type?: 'text' | 'number' | 'date'; step?: string },
  ) => (
    <div>
      <label className="mb-1 block text-xs text-slate-500">{label}</label>
      <input
        className={fieldClass}
        type={options?.type ?? 'text'}
        step={options?.step}
        value={coinForm[key]}
        onChange={(event) =>
          setCoinForm((prev) => {
            const next: CoinForm = { ...prev };
            next[key] = event.target.value;
            return next;
          })
        }
      />
    </div>
  );

  const sections: Array<{ key: Section; label: string }> = [
    { key: 'base', label: '基础信息' },
    { key: 'tdk', label: 'TDK 配置' },
    { key: 'info', label: '品种简介' },
    { key: 'faq', label: 'FAQ 配置' },
    { key: 'hours', label: '交易时间' },
    { key: 'quote', label: '行情数据' },
  ];
  if (instrument.category === 'stock') {
    sections.push({ key: 'company', label: '公司信息' });
  }
  if (instrument.category === 'crypto') {
    sections.push({ key: 'coin', label: '币种信息' });
  }

  return (
    <div className="space-y-4">
      {/* 顶部概要 */}
      <div className="flex flex-wrap items-center gap-4 rounded-md border border-slate-200 bg-white p-4">
        <Button variant="ghost" className="h-8 px-2 text-xs" onClick={() => history.back()}>
          <ArrowLeft className="h-4 w-4" />
          返回
        </Button>
        {instrument.logo ? (
          <img
            src={instrument.logo.startsWith('blob:') ? instrument.logo : `${API_BASE_URL}${instrument.logo}`}
            alt={instrument.symbol}
            className="h-10 w-10 rounded-full object-cover"
          />
        ) : (
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-900 text-sm font-semibold text-white">
            {instrument.symbol.slice(0, 2)}
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-lg font-semibold text-slate-950">{instrument.symbol}</span>
            <StatusBadge tone="blue">{instrumentCategoryText[instrument.category]}</StatusBadge>
          </div>
          <div className="mt-0.5 text-xs text-slate-500">{instrument.names['zh-CN']} · {instrument.names.en}</div>
        </div>
        <div className="ml-auto text-right text-xs text-slate-400">
          <div>更新时间 {instrument.updatedAt}</div>
          <button
            type="button"
            className="mt-1 inline-flex items-center gap-1 text-blue-600 hover:text-blue-700"
            onClick={() => void load()}
          >
            <RefreshCw className="h-3 w-3" />
            重新加载
          </button>
        </div>
      </div>

      {/* 分区 Tab */}
      <div className="flex gap-1 overflow-x-auto rounded-md border border-slate-200 bg-white p-1">
        {sections.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setSection(item.key)}
            className={`whitespace-nowrap rounded-md px-4 py-2 text-sm transition ${
              section === item.key ? 'bg-slate-900 font-medium text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* 语言切换（TDK / 简介分区共用，基础信息用于名称；公司信息 / 币种信息 / 行情数据不使用多语言切换） */}
      {section !== 'faq' && section !== 'hours' && section !== 'company' && section !== 'coin' && section !== 'quote' && (
        <div className="flex flex-wrap gap-1.5">
          {instrumentLanguages.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLang(code)}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                lang === code
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
              }`}
            >
              {instrumentLangText[code]}
            </button>
          ))}
        </div>
      )}

      {section === 'base' && (
        <SectionCard
          title="品种基础信息"
          extra={
            <Button variant="primary" onClick={() => persist('基础信息已保存', { names: instrument.names, category: instrument.category, sortOrder: instrument.sortOrder })}>
              保存
            </Button>
          }
        >
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-slate-500">品种 Logo</label>
              <div className="flex items-center gap-3">
                {instrument.logo ? (
                  <img
                    src={`${API_BASE_URL}${instrument.logo}`}
                    alt="logo"
                    className="h-12 w-12 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-900 text-sm font-semibold text-white">
                    {instrument.symbol.slice(0, 2)}
                  </div>
                )}
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void uploadLogo(file);
                  }}
                />
                <Button className="h-8 px-2 text-xs" onClick={() => logoInputRef.current?.click()}>
                  上传图片
                </Button>
                {instrument.logo && (
                  <Button
                    variant="ghost"
                    className="h-8 px-2 text-xs text-rose-600"
                    onClick={() => persist('品种 Logo 已移除', { logo: '' })}
                  >
                    移除
                  </Button>
                )}
              </div>
              <input
                className={`${fieldClass} mt-2 text-xs`}
                placeholder="上传 Logo 后显示图片地址"
                readOnly
                value={instrument.logo.startsWith('blob:') ? '' : instrument.logo}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">品种代码（不可修改）</label>
              <input className={`${fieldClass} font-mono`} value={instrument.symbol} readOnly disabled />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">分类</label>
              <select
                className={fieldClass}
                value={instrument.category}
                onChange={(event) =>
                  setInstrument({ ...instrument, category: event.target.value as InstrumentInfo['category'] })
                }
              >
                {(Object.keys(instrumentCategoryText) as Array<InstrumentInfo['category']>).map((key) => (
                  <option key={key} value={key}>
                    {instrumentCategoryText[key]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">展示排序（分类内，越小越靠前）</label>
              <input
                className={fieldClass}
                type="number"
                value={instrument.sortOrder}
                onChange={(event) => setInstrument({ ...instrument, sortOrder: Number(event.target.value) })}
              />
            </div>
          </div>
          <div className="mt-4">
            <label className="mb-1 block text-xs text-slate-500">
              品种名称（{instrumentLangText[lang]}）
            </label>
            <input
              className={fieldClass}
              value={instrument.names[lang]}
              onChange={(event) =>
                setInstrument({ ...instrument, names: { ...instrument.names, [lang]: event.target.value } })
              }
            />
          </div>
          <p className="mt-3 text-xs text-slate-400">切换上方语言标签可分别编辑 11 种语言名称，点击「保存」统一生效。</p>
        </SectionCard>
      )}

      {section === 'tdk' && (
        <SectionCard
          title={`TDK 配置（${instrumentLangText[lang]}）`}
          extra={
            <Button variant="primary" onClick={() => persist('TDK 配置已保存，官网与 APP 品种详情页即时生效', { tdk: instrument.tdk })}>
              保存
            </Button>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs text-slate-500">Title</label>
              <input
                className={`${fieldClass} h-11 w-full`}
                value={instrument.tdk?.[lang]?.title ?? ''}
                onChange={(event) =>
                  setInstrument({
                    ...instrument,
                    tdk: {
                      ...instrument.tdk,
                      [lang]: {
                        ...instrument.tdk?.[lang],
                        title: event.target.value,
                        description: instrument.tdk?.[lang]?.description ?? '',
                        keywords: instrument.tdk?.[lang]?.keywords ?? '',
                      },
                    },
                  })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Description</label>
              <textarea
                className={`${fieldClass} min-h-[150px] w-full leading-relaxed`}
                value={instrument.tdk?.[lang]?.description ?? ''}
                onChange={(event) =>
                  setInstrument({
                    ...instrument,
                    tdk: {
                      ...instrument.tdk,
                      [lang]: {
                        ...instrument.tdk?.[lang],
                        title: instrument.tdk?.[lang]?.title ?? '',
                        description: event.target.value,
                        keywords: instrument.tdk?.[lang]?.keywords ?? '',
                      },
                    },
                  })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">Keywords（英文逗号分隔）</label>
              <input
                className={`${fieldClass} h-11 w-full`}
                value={instrument.tdk?.[lang]?.keywords ?? ''}
                onChange={(event) =>
                  setInstrument({
                    ...instrument,
                    tdk: {
                      ...instrument.tdk,
                      [lang]: {
                        ...instrument.tdk?.[lang],
                        title: instrument.tdk?.[lang]?.title ?? '',
                        description: instrument.tdk?.[lang]?.description ?? '',
                        keywords: event.target.value,
                      },
                    },
                  })
                }
              />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-400">TDK 用于品种独立落地页的 SEO 配置，11 种语言独立维护。</p>
        </SectionCard>
      )}

      {section === 'info' && (
        <SectionCard
          title={`品种简介（${instrumentLangText[lang]}）`}
          extra={
            <Button variant="primary" onClick={() => persist('品种简介已保存', { info: instrument.info })}>
              保存
            </Button>
          }
        >
          <textarea
            className={`${fieldClass} min-h-[300px] w-full leading-relaxed`}
            placeholder="APP 前端品种详情页顶部展示的简介文案"
            value={instrument.info[lang]}
            onChange={(event) =>
              setInstrument({ ...instrument, info: { ...instrument.info, [lang]: event.target.value } })
            }
          />
        </SectionCard>
      )}

      {section === 'faq' && (
        <div className="space-y-3">
          {instrument.faqs.map((faq, index) => (
            <SectionCard
              key={faq.id}
              title={`FAQ ${index + 1} · ${faq.q['zh-CN'] || '（未填写）'}`}
              extra={
                <Button
                  variant="ghost"
                  className="h-8 px-2 text-xs text-rose-600"
                  onClick={() =>
                    persist('FAQ 已删除', { faqs: instrument.faqs.filter((item) => item.id !== faq.id) })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  删除
                </Button>
              }
            >
              <button
                type="button"
                className="mb-3 w-full rounded-md bg-slate-50 px-3 py-2 text-left text-xs text-slate-600"
                onClick={() => setFaqOpenId(faqOpenId === faq.id ? null : faq.id)}
              >
                {faqOpenId === faq.id ? '收起编辑 ▲' : '展开编辑 11 种语言 ▼'}
              </button>
              {faqOpenId === faq.id && (
                <>
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {instrumentLanguages.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => setLang(code)}
                        className={`rounded-full border px-3 py-1 text-xs transition ${
                          lang === code
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                        }`}
                      >
                        {instrumentLangText[code]}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block text-xs text-slate-500">问题（{instrumentLangText[lang]}）</label>
                      <input
                        className={fieldClass}
                        value={faq.q[lang]}
                        onChange={(event) =>
                          setInstrument({
                            ...instrument,
                            faqs: instrument.faqs.map((item) =>
                              item.id === faq.id ? { ...item, q: { ...item.q, [lang]: event.target.value } } : item,
                            ),
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-slate-500">回答（{instrumentLangText[lang]}）</label>
                      <textarea
                        className={`${fieldClass} min-h-[72px]`}
                        value={faq.a[lang]}
                        onChange={(event) =>
                          setInstrument({
                            ...instrument,
                            faqs: instrument.faqs.map((item) =>
                              item.id === faq.id ? { ...item, a: { ...item.a, [lang]: event.target.value } } : item,
                            ),
                          })
                        }
                      />
                    </div>
                  </div>
                </>
              )}
            </SectionCard>
          ))}
          <Button
            onClick={() => {
              const nextId = instrument.faqs.reduce((max, item) => Math.max(max, item.id), 0) + 1;
              setInstrument({
                ...instrument,
                faqs: [
                  ...instrument.faqs,
                  {
                    id: nextId,
                    q: Object.fromEntries(instrumentLanguages.map((code) => [code, ''])) as LangText,
                    a: Object.fromEntries(instrumentLanguages.map((code) => [code, ''])) as LangText,
                  },
                ],
              });
              setToast({ message: '已新增 FAQ 条目，填写内容后点击"保存全部 FAQ"落库', type: 'success' });
            }}
          >
            <Plus className="h-4 w-4" />
            新增 FAQ
          </Button>
          <div className="pt-1">
            <Button variant="primary" onClick={() => persist('FAQ 已保存，官网与 APP 品种详情页即时生效', { faqs: instrument.faqs })}>
              保存全部 FAQ
            </Button>
          </div>
        </div>
      )}

      {section === 'hours' && (
        <SectionCard
          title="交易时间配置（GMT+8 北京时间）"
          extra={
            <Button variant="primary" onClick={() => persist('交易时间配置已保存，APP 端即时生效', { tradingHours: instrument.tradingHours })}>
              保存
            </Button>
          }
        >
          <div className="space-y-3">
            {weekKeys.map((weekKey) => {
              const dayConfig = instrument.tradingHours[weekKey];
              const updateDay = (updater: (d: TradingDay) => TradingDay) =>
                setInstrument({
                  ...instrument,
                  tradingHours: {
                    ...instrument.tradingHours,
                    [weekKey]: updater(dayConfig),
                  },
                });
              const renderSegment = (
                label: string,
                segment: TradingSegment,
                updateSegment: (s: TradingSegment) => void,
              ) => (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="flex w-16 cursor-pointer items-center gap-1.5 text-slate-600">
                    <input
                      type="checkbox"
                      checked={segment.enabled}
                      onChange={(event) =>
                        updateSegment({ ...segment, enabled: event.target.checked })
                      }
                    />
                    {label}
                  </label>
                  {segment.enabled && (
                    <>
                      <input
                        className="w-24 rounded-md border border-slate-300 px-2 py-1 text-center"
                        placeholder="09:00"
                        value={segment.start}
                        onChange={(event) => updateSegment({ ...segment, start: event.target.value })}
                      />
                      <span className="text-slate-400">至</span>
                      <input
                        className="w-24 rounded-md border border-slate-300 px-2 py-1 text-center"
                        placeholder="12:00（可填 次日06:00）"
                        value={segment.end}
                        onChange={(event) => updateSegment({ ...segment, end: event.target.value })}
                      />
                    </>
                  )}
                </div>
              );
              return (
                <div key={weekKey} className="rounded-md border border-slate-200 p-3">
                  <div className="flex items-center gap-3">
                    <span className="w-12 text-sm font-medium text-slate-950">{weekText[weekKey]}</span>
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={dayConfig.closed}
                        onChange={(event) =>
                          updateDay((d) => ({
                            ...d,
                            closed: event.target.checked,
                            morning: { ...d.morning, enabled: event.target.checked ? false : d.morning.enabled },
                            afternoon: { ...d.afternoon, enabled: event.target.checked ? false : d.afternoon.enabled },
                          }))
                        }
                      />
                      全天休市
                    </label>
                  </div>
                  {!dayConfig.closed && (
                    <div className="mt-2 space-y-2 border-l-2 border-slate-100 pl-3">
                      {renderSegment('上午', dayConfig.morning, (s) => updateDay((d) => ({ ...d, morning: s })))}
                      {renderSegment('下午', dayConfig.afternoon, (s) => updateDay((d) => ({ ...d, afternoon: s })))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-slate-400">当前摘要：{tradingHoursSummary(instrument.tradingHours)}</p>
        </SectionCard>
      )}

      {section === 'company' && (
        <SectionCard
          title="公司信息"
          extra={
            <Button variant="primary" onClick={() => void saveCompanyInfo()}>
              保存
            </Button>
          }
        >
          <p className="mb-3 text-xs text-slate-400">
            保存后 APP 交易页该品种的信息模块即时同步；字段为空时 APP 自动隐藏该行。
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            {renderCompanyField('公司名称', 'companyName')}
            {renderCompanyField('ISIN 代码', 'isinCode')}
            {renderCompanyField('CEO', 'ceo')}
            {renderCompanyField('所属市场（中文）', 'marketCn')}
            {renderCompanyField('所属市场（英文）', 'marketEn')}
            {renderCompanyField('国家（中文）', 'countryCn')}
            {renderCompanyField('国家（英文）', 'countryEn')}
            {renderCompanyField('国家（越南文）', 'countryVn')}
            {renderCompanyField('网址', 'website')}
            {renderCompanyField('上市日期', 'listingDate', { type: 'date' })}
            {renderCompanyField('财年截止', 'fiscalYearEnd', { type: 'date' })}
            {renderCompanyField('发行价格', 'issuePrice', { type: 'number', step: '0.01' })}
            {renderCompanyField('成立年份', 'foundedYear', { type: 'number' })}
            {renderCompanyField('员工数量', 'employees', { type: 'number' })}
          </div>
          <p className="mt-3 text-xs text-slate-400">
            日期格式 YYYY-MM-DD；发行价格/成立年份/员工数量保存为数字，其余未填字段保存为 null 并在 APP 端隐藏。
          </p>
        </SectionCard>
      )}

      {section === 'quote' && (
        <SectionCard
          title="行情数据（实时快照 + 历史 K 线）"
          extra={
            <Button onClick={() => void loadQuoteData()} disabled={quoteLoading}>
              <RefreshCw className={`h-4 w-4 ${quoteLoading ? 'animate-spin' : ''}`} />
              刷新
            </Button>
          }
        >
          {/* 行情数据源选择：切换后 trading_settings.quote_source 落库，品种交易配置 / 品种行情数据页同步展示 */}
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-3">
            <label className="text-xs font-medium text-slate-600">行情数据源</label>
            <select
              className={fieldClass}
              value={quoteSource}
              disabled={quoteSourceSaving}
              onChange={(event) => void changeQuoteSource(event.target.value)}
            >
              {quoteSource
                ? Array.from(new Set([quoteSource, ...quoteSourceOptions])).map((source) => (
                    <option key={source} value={source}>
                      {source}
                    </option>
                  ))
                : <option value="">加载中...</option>}
            </select>
            <span className="text-xs text-slate-400">选择该品种对应的行情链路，切换后即时生效，便于后续切换不同行情链路。</span>
          </div>
          {/* 实时快照摘要（GET /admin/market/quotes 按品种过滤） */}
          <div className="mb-4 grid gap-3 md:grid-cols-4">
            <div className="rounded-md border border-slate-200 p-3">
              <div className="text-xs text-slate-500">买价 Bid</div>
              <div className="font-mono text-lg text-slate-950">{quoteSnapshot?.bid ?? '—'}</div>
            </div>
            <div className="rounded-md border border-slate-200 p-3">
              <div className="text-xs text-slate-500">卖价 Ask</div>
              <div className="font-mono text-lg text-slate-950">{quoteSnapshot?.ask ?? '—'}</div>
            </div>
            <div className="rounded-md border border-slate-200 p-3">
              <div className="text-xs text-slate-500">行情状态</div>
              <div className="mt-1">
                <StatusBadge tone={quoteSnapshot?.status === 'live' ? 'green' : quoteSnapshot ? 'yellow' : 'slate'}>
                  {quoteSnapshot?.status === 'live' ? '实时' : quoteSnapshot ? '失效' : '无快照'}
                </StatusBadge>
              </div>
            </div>
            <div className="rounded-md border border-slate-200 p-3">
              <div className="text-xs text-slate-500">最新报价时间</div>
              <div className="text-sm text-slate-950">{quoteSnapshot?.updatedTime ?? '—'}</div>
            </div>
          </div>
          {/* K 线周期切换 */}
          <div className="mb-3 flex items-center gap-1.5">
            {quoteIntervals.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setQuoteInterval(item.value)}
                className={`rounded-md px-3 py-1.5 text-xs transition ${
                  quoteInterval === item.value
                    ? 'bg-slate-900 font-medium text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
            <span className="ml-2 text-xs text-slate-400">
              最近 60 根 · GET /api/quote/kline/{instrument.symbol}
            </span>
          </div>
          {quoteFailed ? (
            <p className="py-6 text-center text-sm text-slate-500">行情数据加载失败，请确认后端行情服务已启动</p>
          ) : quoteKlines.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">{quoteLoading ? '加载中...' : '暂无该周期的 K 线数据'}</p>
          ) : (
            <div className="max-h-[420px] overflow-y-auto rounded-md border border-slate-200">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">时间</th>
                    <th className="px-3 py-2 text-right font-medium">开</th>
                    <th className="px-3 py-2 text-right font-medium">高</th>
                    <th className="px-3 py-2 text-right font-medium">低</th>
                    <th className="px-3 py-2 text-right font-medium">收</th>
                    <th className="px-3 py-2 text-right font-medium">成交量</th>
                  </tr>
                </thead>
                <tbody>
                  {[...quoteKlines].reverse().map((row) => {
                    const close = row.close ?? row.price ?? 0;
                    const open = row.open ?? close;
                    return (
                      <tr key={row.time} className="border-t border-slate-100">
                        <td className="px-3 py-1.5 font-mono text-slate-600">
                          {new Date(row.time * 1000).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono">{open}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-rose-600">{row.high ?? '—'}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-emerald-600">{row.low ?? '—'}</td>
                        <td className={`px-3 py-1.5 text-right font-mono font-medium ${close >= open ? 'text-rose-600' : 'text-emerald-600'}`}>{close}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-slate-500">{row.volume ?? 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      {section === 'coin' && (
        <SectionCard
          title="币种信息"
          extra={
            <Button variant="primary" onClick={() => void saveCoinInfo()}>
              保存
            </Button>
          }
        >
          <p className="mb-3 text-xs text-slate-400">
            保存后 APP 交易页该品种的信息模块即时同步；字段为空时 APP 自动隐藏该行。
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            {renderCoinField('市值排名（APP 显示 NO.x）', 'marketCapRank', { type: 'number' })}
            {renderCoinField('市值', 'marketCap')}
            {renderCoinField('完全稀释市值', 'fullyDilutedMarketCap')}
            {renderCoinField('流通数量（如 1980万枚）', 'circulatingSupply')}
            {renderCoinField('最大供给量', 'maxSupply')}
            {renderCoinField('总量', 'totalSupply')}
            {renderCoinField('发行日期', 'launchDate', { type: 'date' })}
            {renderCoinField('历史最高价', 'allTimeHigh', { type: 'number', step: '0.00000001' })}
            {renderCoinField('历史最低价', 'allTimeLow', { type: 'number', step: '0.00000001' })}
          </div>
          <p className="mt-3 text-xs text-slate-400">
            市值/供给量支持带单位文案（如 1980万枚）；未填字段保存为 null 并在 APP 端隐藏。
          </p>
        </SectionCard>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

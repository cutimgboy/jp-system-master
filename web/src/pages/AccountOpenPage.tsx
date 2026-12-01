import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock,
  ImagePlus,
  Loader2,
  X,
} from 'lucide-react';
import { Card, CardHeader, Skeleton, Tag } from '../components/ui/Card';
import { API_BASE_URL, apiClient, extractData, extractMessage } from '../lib/api';
import { LANGUAGES } from '../lib/languages';
import { useI18n } from '../store/language';

/* ────────────────────────────── 类型与常量 ────────────────────────────── */

type AccountOpenStep =
  | 'country'
  | 'personal'
  | 'employment'
  | 'suitability'
  | 'knowledge'
  | 'identity'
  | 'address'
  | 'done';

const ACCOUNT_OPEN_STEPS: AccountOpenStep[] = [
  'country',
  'personal',
  'employment',
  'suitability',
  'knowledge',
  'identity',
  'address',
];

const STEP_LABELS: Record<Exclude<AccountOpenStep, 'done'>, string> = {
  country: '国家信息',
  personal: '个人信息',
  employment: '就业信息',
  suitability: '适用性评估',
  knowledge: '知识评估',
  identity: '身份验证',
  address: '地址验证',
};

interface Country {
  code: string;
  zh: string;
  en: string;
  flag: string;
}

interface CountryConfig {
  countryCode: string;
  countryNameZh?: string;
  countryNameEn?: string;
  supported?: number;
  requireNationalityMatch?: number;
}

interface AccountOpenRecord {
  country: string | null;
  nationality: string | null;
  acceptNotUs: number | boolean | null;
  acceptPrivacy: number | boolean | null;
  acceptNotPep: number | boolean | null;
  inviteCode: string | null;
  fullName: string | null;
  birthDate: string | null;
  language: string | null;
  employmentStatus: string | null;
  industry: string | null;
  jobTitle: string | null;
  sourceOfFunds: string | null;
  companyName: string | null;
  investAnswers: Record<string, string> | null;
  knowledgeAnswers: Record<string, string> | null;
  idType: string | null;
  idNumber: string | null;
  idFront: string | null;
  idBack: string | null;
  selfie: string | null;
  identitySkipped: number | null;
  detailAddress: string | null;
  city: string | null;
  zipCode: string | null;
  addressProof: string | null;
  addressSkipped: number | null;
  kycStatus: number;
  kycRemark: string | null;
  addressStatus: number;
  addressRemark: string | null;
  currentStep: string | null;
  submitted: number | null;
}

interface OpenData {
  country?: Country;
  nationality?: Country;
  acceptNotUs: boolean;
  acceptPrivacy: boolean;
  acceptNotPep: boolean;
  inviteCode?: string;
  fullName?: string;
  birthDate?: string;
  language?: string;
  employmentStatus?: string;
  industry?: string;
  jobTitle?: string;
  sourceOfFunds?: string;
  companyName?: string;
  investAnswers?: Record<string, string>;
  knowledgeAnswers?: Record<string, string>;
  idType?: string;
  idNumber?: string;
  idFront?: string;
  idBack?: string;
  selfie?: string;
  identitySkipped?: boolean;
  kycStatus?: number;
  addressStatus?: number;
  detailAddress?: string;
  city?: string;
  zipCode?: string;
  addressProof?: string;
  addressSkipped?: boolean;
}

interface DraftFlags {
  identitySkipped?: boolean;
  addressSkipped?: boolean;
  submitIdentity?: boolean;
  submitAddress?: boolean;
}

const DEFAULT_DATA: OpenData = {
  acceptNotUs: true,
  acceptPrivacy: true,
  acceptNotPep: true,
};

const KYC_REJECTED = 2;
const ADDRESS_REJECTED = 2;

const COUNTRY_NAME_ALIASES: Record<string, string> = {
  中国大陆: '中国',
  阿联酋: '阿拉伯联合酋长国',
};

/** 接口不可用时的兜底国家列表（常用开户国家/地区） */
const FALLBACK_COUNTRIES: Array<Pick<Country, 'code' | 'zh' | 'en'>> = [
  { code: 'VN', zh: '越南', en: 'Vietnam' },
  { code: 'CN', zh: '中国', en: 'China' },
  { code: 'HK', zh: '中国香港', en: 'Hong Kong' },
  { code: 'MO', zh: '中国澳门', en: 'Macao' },
  { code: 'TW', zh: '中国台湾', en: 'Taiwan' },
  { code: 'TH', zh: '泰国', en: 'Thailand' },
  { code: 'ID', zh: '印度尼西亚', en: 'Indonesia' },
  { code: 'MY', zh: '马来西亚', en: 'Malaysia' },
  { code: 'SG', zh: '新加坡', en: 'Singapore' },
  { code: 'PH', zh: '菲律宾', en: 'Philippines' },
  { code: 'IN', zh: '印度', en: 'India' },
  { code: 'PK', zh: '巴基斯坦', en: 'Pakistan' },
  { code: 'BD', zh: '孟加拉国', en: 'Bangladesh' },
  { code: 'US', zh: '美国', en: 'United States' },
  { code: 'GB', zh: '英国', en: 'United Kingdom' },
  { code: 'AU', zh: '澳大利亚', en: 'Australia' },
  { code: 'CA', zh: '加拿大', en: 'Canada' },
  { code: 'NZ', zh: '新西兰', en: 'New Zealand' },
  { code: 'JP', zh: '日本', en: 'Japan' },
  { code: 'KR', zh: '韩国', en: 'South Korea' },
  { code: 'RU', zh: '俄罗斯', en: 'Russia' },
  { code: 'BR', zh: '巴西', en: 'Brazil' },
  { code: 'MX', zh: '墨西哥', en: 'Mexico' },
  { code: 'TR', zh: '土耳其', en: 'Turkey' },
  { code: 'AE', zh: '阿拉伯联合酋长国', en: 'United Arab Emirates' },
  { code: 'SA', zh: '沙特阿拉伯', en: 'Saudi Arabia' },
  { code: 'EG', zh: '埃及', en: 'Egypt' },
  { code: 'NG', zh: '尼日利亚', en: 'Nigeria' },
  { code: 'ZA', zh: '南非', en: 'South Africa' },
  { code: 'FR', zh: '法国', en: 'France' },
  { code: 'DE', zh: '德国', en: 'Germany' },
  { code: 'IT', zh: '意大利', en: 'Italy' },
  { code: 'ES', zh: '西班牙', en: 'Spain' },
  { code: 'PT', zh: '葡萄牙', en: 'Portugal' },
  { code: 'NL', zh: '荷兰', en: 'Netherlands' },
  { code: 'CH', zh: '瑞士', en: 'Switzerland' },
];

const EMPLOYMENT_STATUS_OPTIONS = [
  { value: 'employed', label: '受雇' },
  { value: 'unemployed', label: '待业' },
  { value: 'selfEmployed', label: '自雇' },
  { value: 'retired', label: '退休' },
  { value: 'student', label: '学生' },
];

const INDUSTRY_OPTIONS = [
  '会计',
  '武器和美国国防',
  '艺术品及古董商',
  '行政/秘书',
  '餐饮/酒店业',
  '赌场',
  '媒体服务',
  '教育',
  '紧急服务',
  '工程',
  '金融服务',
  '医疗/健康服务',
  '人力资源',
  '互联网',
  '进出口',
  '保险',
  '法律服务',
  '法律/律师',
  '休闲旅游',
  '制造业',
  '营销服务',
  '药品',
  '物业建筑/房地产',
  '零售服务',
  '销售',
  '社会关怀服务',
  '电信',
  '交通运输/物流',
  '非营利',
  '工会和对外贸易协会',
  '贵金属/宝石',
  '其他',
];

const POSITION_OPTIONS = ['CEO/C级高管', '高级经理', '经理', '主管', '员工'];

const SOURCE_OPTIONS_FULL = [
  '就业/工资收入',
  '投资收益/股息',
  '养老金',
  '遗产/馈赠',
  '家庭支持',
  '财产性收入',
  '商业/财产出售收益',
  '政府支持',
];

function getSourceOptions(status?: string): string[] {
  if (status === 'retired') return SOURCE_OPTIONS_FULL.filter((item) => item !== '就业/工资收入');
  if (status === 'student') {
    return SOURCE_OPTIONS_FULL.filter((item) => item !== '就业/工资收入' && item !== '养老金');
  }
  return SOURCE_OPTIONS_FULL;
}

const GOAL_OPTIONS = ['短期交易', '投机', '对冲', '长期投资'];

const ASSET_THRESHOLDS: Record<string, { income: number[]; savings: number[]; invest: number[] }> = {
  VND: {
    income: [10_000_000, 60_000_000, 2_200_000_000, 3_200_000_000],
    savings: [5_000_000, 50_000_000, 2_000_000_000, 9_000_000_000],
    invest: [120_000_000, 2_400_000_000, 12_200_000_000],
  },
  AUD: {
    income: [500, 3_000, 110_000, 160_000],
    savings: [250, 2_500, 100_000, 450_000],
    invest: [6_000, 120_000, 600_000],
  },
  USD: {
    income: [500, 3_000, 110_000, 160_000],
    savings: [250, 2_500, 100_000, 450_000],
    invest: [6_000, 120_000, 600_000],
  },
};

const ASSET_DEFAULTS: Record<string, string> = { income: '2', savings: '2', annualInvest: '2' };

const KNOWLEDGE_QUESTIONS = [
  {
    id: 'q1',
    title: '二元期权的收益与亏损金额是预先固定的，与标的资产的价格涨跌幅度无关。',
    answer: 'true',
  },
  {
    id: 'q2',
    title: '交易二元期权并不赋予您持有标的资产的权利，您仅拥有在到期时获得固定回报（或损失）的权利。',
    answer: 'true',
  },
];

/* ────────────────────────────── 工具函数 ────────────────────────────── */

function flagOf(code: string): string {
  if (!/^[A-Za-z]{2}$/.test(code)) return '🌐';
  return String.fromCodePoint(...code.toUpperCase().split('').map((ch) => 127397 + ch.charCodeAt(0)));
}

function fallbackCountry(item: Pick<Country, 'code' | 'zh' | 'en'>): Country {
  return { ...item, flag: flagOf(item.code) };
}

function configToCountry(config: CountryConfig): Country {
  const code = (config.countryCode || '').toUpperCase();
  return {
    code,
    zh: config.countryNameZh || config.countryNameEn || code,
    en: config.countryNameEn || config.countryNameZh || code,
    flag: flagOf(code),
  };
}

function findCountryByName(name: string | null | undefined, options: Country[]): Country | undefined {
  if (!name) return undefined;
  const candidates = [name, COUNTRY_NAME_ALIASES[name], name.replace(/\s+/g, '')].filter(
    (value): value is string => Boolean(value),
  );
  const hit = options.find(
    (country) => candidates.includes(country.zh) || candidates.includes(country.en) || candidates.includes(country.code),
  );
  return hit ?? { code: '', zh: name, en: name, flag: '🌐' };
}

function boolOf(value: number | boolean | null | undefined): boolean {
  return value === 1 || value === true;
}

function recordToData(record: AccountOpenRecord, options: Country[]): OpenData {
  return {
    ...DEFAULT_DATA,
    country: findCountryByName(record.country, options),
    nationality: findCountryByName(record.nationality, options) ?? findCountryByName(record.country, options),
    acceptNotUs: record.acceptNotUs == null ? true : boolOf(record.acceptNotUs),
    acceptPrivacy: record.acceptPrivacy == null ? true : boolOf(record.acceptPrivacy),
    acceptNotPep: record.acceptNotPep == null ? true : boolOf(record.acceptNotPep),
    inviteCode: record.inviteCode ?? undefined,
    fullName: record.fullName ?? undefined,
    birthDate: record.birthDate ?? undefined,
    language: record.language ?? undefined,
    employmentStatus: record.employmentStatus ?? undefined,
    industry: record.industry ?? undefined,
    jobTitle: record.jobTitle ?? undefined,
    sourceOfFunds: record.sourceOfFunds ?? undefined,
    companyName: record.companyName ?? undefined,
    investAnswers: record.investAnswers ?? {},
    knowledgeAnswers: record.knowledgeAnswers ?? {},
    idType: record.idType ?? undefined,
    idNumber: record.idNumber ?? undefined,
    idFront: record.idFront ?? undefined,
    idBack: record.idBack ?? undefined,
    selfie: record.selfie ?? undefined,
    identitySkipped: record.identitySkipped ? true : undefined,
    kycStatus: typeof record.kycStatus === 'number' ? record.kycStatus : undefined,
    addressStatus: typeof record.addressStatus === 'number' ? record.addressStatus : undefined,
    detailAddress: record.detailAddress ?? undefined,
    city: record.city ?? undefined,
    zipCode: record.zipCode ?? undefined,
    addressProof: record.addressProof ?? undefined,
    addressSkipped: record.addressSkipped ? true : undefined,
  };
}

function getCurrency(code?: string): string {
  if (code === 'VN') return 'VND';
  if (code === 'AU') return 'AUD';
  return 'USD';
}

const fmt = (n: number) => n.toLocaleString('en-US');

function bandLabels(currency: string, thresholds: number[], maxFirstLabel: string, maxFirst = false): string[] {
  const labels: string[] = [];
  if (maxFirst) {
    labels.push(`${maxFirstLabel} ${currency} ${fmt(thresholds[0])}`);
  } else {
    labels.push(`${currency} 0 - ${fmt(thresholds[0])}`);
  }
  for (let i = 0; i < thresholds.length - 1; i += 1) {
    labels.push(`${currency} ${fmt(thresholds[i])} - ${fmt(thresholds[i + 1])}`);
  }
  labels.push(`${currency} ${fmt(thresholds[thresholds.length - 1])} +`);
  return labels;
}

/** APP 以 DD/MM/YYYY 落库，日期控件用 YYYY-MM-DD */
function toDateInputValue(value?: string): string {
  const match = value?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return '';
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function fromDateInputValue(value: string): string {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function isValidBirthDate(value?: string): boolean {
  if (!value || value.length !== 10) return false;
  const day = Number(value.slice(0, 2));
  const month = Number(value.slice(3, 5));
  const year = Number(value.slice(6, 10));
  if (!day || !month || year < 1900) return false;
  if (month > 12 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return false;
  const now = new Date();
  return now >= new Date(year + 18, month - 1, day);
}

function isStepComplete(step: AccountOpenStep, data: OpenData): boolean {
  switch (step) {
    case 'country':
      return Boolean(data.country);
    case 'personal':
      return Boolean(data.fullName?.trim() && data.birthDate);
    case 'employment': {
      if (!data.employmentStatus || !data.sourceOfFunds) return false;
      const employed = data.employmentStatus === 'employed' || data.employmentStatus === 'selfEmployed';
      return employed ? Boolean(data.industry && data.jobTitle) : true;
    }
    case 'suitability': {
      const answers = data.investAnswers ?? {};
      return Boolean(answers.goal) && ['income', 'savings', 'annualInvest'].some((key) => answers[key] !== undefined);
    }
    case 'knowledge': {
      const answers = data.knowledgeAnswers ?? {};
      return (answers.q1 ?? 'true') === 'true' && (answers.q2 ?? 'true') === 'true';
    }
    case 'identity':
      return Boolean(
        data.identitySkipped ||
          (data.idType &&
            data.idNumber &&
            data.idFront &&
            (data.idType === 'passport' || data.idBack)),
      );
    case 'address':
      return Boolean(data.addressSkipped || (data.detailAddress && data.city && data.addressProof));
    case 'done':
      return true;
    default:
      return false;
  }
}

function firstIncompleteStep(data: OpenData): AccountOpenStep {
  for (const step of ACCOUNT_OPEN_STEPS) {
    if (!isStepComplete(step, data)) return step;
  }
  return 'address';
}

function buildInvestDisplay(data: OpenData, maxFirstLabel: string): Array<{ question: string; answer: string }> {
  const answers = data.investAnswers ?? {};
  const currency = getCurrency(data.country?.code);
  const thresholds = ASSET_THRESHOLDS[currency];
  const display: Array<{ question: string; answer: string }> = [];
  if (answers.goal) {
    display.push({ question: '您开通此交易账户的主要目的是什么?', answer: answers.goal });
  }
  const fields: Array<{ key: 'income' | 'savings' | 'annualInvest'; question: string; labels: string[] }> = [
    {
      key: 'income',
      question: '您的年收入是多少?',
      labels: bandLabels(currency, thresholds.income, maxFirstLabel),
    },
    {
      key: 'savings',
      question: '您的储蓄、投资及证券价值（不包括物业）是?',
      labels: bandLabels(currency, thresholds.savings, maxFirstLabel),
    },
    {
      key: 'annualInvest',
      question: '您打算每年投资多少?',
      labels: bandLabels(currency, thresholds.invest, maxFirstLabel, true),
    },
  ];
  for (const field of fields) {
    const value = answers[field.key] ?? ASSET_DEFAULTS[field.key];
    if (value === undefined) continue;
    display.push({ question: field.question, answer: field.labels[Number(value)] ?? field.labels[0] ?? '' });
  }
  return display;
}

function serializeDraft(data: OpenData, step: AccountOpenStep, language: string, flags: DraftFlags, maxFirstLabel: string) {
  return {
    step,
    data: {
      country: data.country?.zh ?? undefined,
      nationality: data.nationality?.zh ?? data.country?.zh ?? undefined,
      acceptNotUs: data.acceptNotUs,
      acceptPrivacy: data.acceptPrivacy,
      acceptNotPep: data.acceptNotPep,
      inviteCode: data.inviteCode,
      fullName: data.fullName,
      birthDate: data.birthDate,
      language: data.language ?? language,
      employmentStatus: data.employmentStatus,
      industry: data.industry,
      jobTitle: data.jobTitle,
      sourceOfFunds: data.sourceOfFunds,
      companyName: data.companyName,
      investAnswers: data.investAnswers,
      investAnswersDisplay: buildInvestDisplay(data, maxFirstLabel),
      knowledgeAnswers: data.knowledgeAnswers,
      idType: data.idType,
      idNumber: data.idNumber,
      idFront: data.idFront,
      idBack: data.idBack,
      selfie: data.selfie,
      detailAddress: data.detailAddress,
      city: data.city,
      zipCode: data.zipCode,
      addressProof: data.addressProof,
    },
    ...flags,
  };
}

function statusInfo(status?: number): { label: string; tone: 'default' | 'brand' | 'up' | 'down' | 'warn' } {
  if (status === 0) return { label: '审核中', tone: 'warn' };
  if (status === 1) return { label: '已通过', tone: 'up' };
  if (status === 2) return { label: '已拒绝', tone: 'down' };
  return { label: '未提交', tone: 'default' };
}

function resolveFileUrl(url?: string): string {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/.test(url)) return url;
  return `${API_BASE_URL}${url}`;
}

/* ────────────────────────────── 通用控件 ────────────────────────────── */

const inputStyle = {
  borderColor: 'var(--border-subtle)',
  background: 'var(--bg-panel-2)',
  color: 'var(--text-primary)',
} as const;

const inputClass =
  'w-full rounded-xl border px-3.5 py-2.5 text-[13px] outline-none transition placeholder:text-[var(--text-tertiary)] focus:border-[var(--brand-to)]';

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
        {label}
      </div>
      {children}
      {error ? (
        <p className="mt-1.5 text-[11px]" style={{ color: 'var(--down)' }}>
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function TextInput({
  value,
  onChange,
  placeholder,
  type = 'text',
  maxLength,
  disabled,
}: {
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  maxLength?: number;
  disabled?: boolean;
}) {
  return (
    <input
      type={type}
      value={value ?? ''}
      maxLength={maxLength}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className={inputClass}
      style={inputStyle}
    />
  );
}

function SelectInput({
  value,
  onChange,
  options,
  placeholder,
}: {
  value?: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
}) {
  return (
    <select
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value)}
      className={inputClass}
      style={inputStyle}
    >
      <option value="">{placeholder ?? ''}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value} style={{ background: 'var(--bg-panel-2)' }}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

function CheckboxRow({
  checked,
  onToggle,
  children,
}: {
  checked: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" onClick={onToggle} className="flex w-full items-start gap-2.5 text-start">
      <span
        className="mt-[1px] flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition"
        style={{
          borderColor: checked ? 'var(--brand-from)' : 'var(--border-strong)',
          background: checked ? 'var(--brand-from)' : 'transparent',
        }}
      >
        {checked ? <Check size={11} strokeWidth={3} className="text-white" /> : null}
      </span>
      <span className="text-[12px] leading-5" style={{ color: 'var(--text-secondary)' }}>
        {children}
      </span>
    </button>
  );
}

function ChipGroup({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: string; label: string }>;
  value?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className="rounded-full border px-3.5 py-2 text-[12px] transition"
            style={{
              borderColor: active ? 'var(--brand-from)' : 'var(--border-subtle)',
              background: active ? 'rgba(108,72,245,0.16)' : 'var(--bg-panel-2)',
              color: active ? '#c4b5fd' : 'var(--text-secondary)',
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function UploadBox({
  value,
  onChange,
  label,
}: {
  value?: string;
  onChange: (url: string) => void;
  label: string;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (file?: File) => {
    if (!file || uploading) return;
    setError('');
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await apiClient.post('/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const payload = extractData<{ url?: string }>(response);
      if (payload?.url) {
        onChange(payload.url);
      } else {
        setError(t('上传失败，请重试'));
      }
    } catch (err) {
      setError(extractMessage(err, t('上传失败，请重试')));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          void handleFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {value ? (
        <div className="relative overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border-subtle)' }}>
          <img src={resolveFileUrl(value)} alt={label} className="h-28 w-full object-cover" />
          {uploading ? (
            <div className="absolute inset-0 flex items-center justify-center bg-black/50">
              <Loader2 className="h-5 w-5 animate-spin text-white" />
            </div>
          ) : null}
          <button
            type="button"
            disabled={uploading}
            onClick={() => onChange('')}
            className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="flex h-24 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed text-[12px] transition"
          style={{
            borderColor: 'var(--border-strong)',
            background: 'var(--bg-panel-2)',
            color: 'var(--text-tertiary)',
          }}
        >
          {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
          <span>{uploading ? t('上传中...') : label}</span>
        </button>
      )}
      {error ? (
        <p className="mt-1 text-[11px]" style={{ color: 'var(--down)' }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Banner({
  tone,
  title,
  detail,
  action,
}: {
  tone: 'warn' | 'up' | 'down';
  title: string;
  detail?: string;
  action?: ReactNode;
}) {
  const palette = {
    warn: { border: 'rgba(245,158,11,0.35)', bg: 'rgba(245,158,11,0.12)', color: '#f59e0b' },
    up: { border: 'rgba(34,197,94,0.35)', bg: 'rgba(34,197,94,0.12)', color: 'var(--up)' },
    down: { border: 'rgba(239,68,68,0.35)', bg: 'rgba(239,68,68,0.12)', color: 'var(--down)' },
  }[tone];
  const Icon = tone === 'up' ? CheckCircle2 : tone === 'warn' ? Clock : CircleAlert;
  return (
    <div
      className="flex items-start gap-2.5 rounded-xl border px-4 py-3"
      style={{ borderColor: palette.border, background: palette.bg }}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: palette.color }} />
      <div className="min-w-0 flex-1 text-[12px] leading-5" style={{ color: palette.color }}>
        <p>{title}</p>
        {detail ? <p className="mt-0.5 opacity-80">{detail}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/* ────────────────────────────── 页面 ────────────────────────────── */

export default function AccountOpenPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, language } = useI18n();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState<AccountOpenStep>('country');
  const [data, setData] = useState<OpenData>(DEFAULT_DATA);
  const [record, setRecord] = useState<AccountOpenRecord | null>(null);
  const [configCountries, setConfigCountries] = useState<CountryConfig[]>([]);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [countryError, setCountryError] = useState('');
  const countryConfigCache = useRef(new Map<string, CountryConfig>());

  const maxFirstLabel = t('最多');

  /* 国家下拉数据源：后台配置优先，接口异常回退静态常用列表 */
  const countryOptions = useMemo<Country[]>(() => {
    const base = configCountries.length
      ? configCountries.map(configToCountry)
      : FALLBACK_COUNTRIES.map(fallbackCountry);
    const extras = [data.country, data.nationality].filter(
      (item): item is Country => Boolean(item && item.code && !base.some((option) => option.code === item.code)),
    );
    return [...base, ...extras];
  }, [configCountries, data.country, data.nationality]);

  /* 首次加载：国家配置 + 服务端开户草稿/审核状态 */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [configResult, recordResult] = await Promise.allSettled([
        apiClient.get('/api/config/countries'),
        apiClient.get('/user/account-open'),
      ]);
      if (cancelled) return;
      let configs: CountryConfig[] = [];
      if (configResult.status === 'fulfilled') {
        const list = extractData<CountryConfig[]>(configResult.value);
        if (Array.isArray(list) && list.length) configs = list;
      }
      const saved = recordResult.status === 'fulfilled' ? extractData<AccountOpenRecord>(recordResult.value) : null;
      setConfigCountries(configs);
      const options = configs.length ? configs.map(configToCountry) : FALLBACK_COUNTRIES.map(fallbackCountry);

      const requested = searchParams.get('step');
      const requestedStep = ACCOUNT_OPEN_STEPS.includes(requested as AccountOpenStep)
        ? (requested as AccountOpenStep)
        : null;

      if (saved) {
        setRecord(saved);
        const parsed = recordToData(saved, options);
        setData({ ...parsed, language: parsed.language ?? language });
        if (saved.submitted) {
          if (requestedStep === 'identity' || requestedStep === 'address') {
            setStep(requestedStep);
          } else if (saved.kycStatus === KYC_REJECTED) {
            setStep('identity');
          } else if (saved.addressStatus === ADDRESS_REJECTED) {
            setStep('address');
          } else {
            setStep('done');
          }
        } else {
          const allowedIndex = ACCOUNT_OPEN_STEPS.indexOf(firstIncompleteStep(parsed));
          const savedStep = ACCOUNT_OPEN_STEPS.includes(saved.currentStep as AccountOpenStep)
            ? (saved.currentStep as AccountOpenStep)
            : null;
          const wanted = requestedStep ?? savedStep;
          if (wanted && ACCOUNT_OPEN_STEPS.indexOf(wanted) <= allowedIndex) {
            setStep(wanted);
          } else {
            setStep(ACCOUNT_OPEN_STEPS[allowedIndex]);
          }
        }
      } else {
        setData((previous) => ({ ...previous, language: previous.language ?? language }));
        const allowedIndex = ACCOUNT_OPEN_STEPS.indexOf(firstIncompleteStep(DEFAULT_DATA));
        if (requestedStep && ACCOUNT_OPEN_STEPS.indexOf(requestedStep) <= allowedIndex) {
          setStep(requestedStep);
        }
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // 仅首次挂载拉取；language 变化不需要重新拉取草稿
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* 顺序锁定兜底：当前步骤超过最早未完成步骤时自动回落 */
  useEffect(() => {
    if (loading || step === 'done') return;
    const allowed = ACCOUNT_OPEN_STEPS.indexOf(firstIncompleteStep(data));
    if (ACCOUNT_OPEN_STEPS.indexOf(step) > allowed) {
      setStep(ACCOUNT_OPEN_STEPS[allowed]);
    }
  }, [step, data, loading]);

  /* 知识评估默认选中"正确"并写入表单（与 APP 一致） */
  useEffect(() => {
    if (step !== 'knowledge') return;
    setData((previous) =>
      previous.knowledgeAnswers && Object.keys(previous.knowledgeAnswers).length
        ? previous
        : { ...previous, knowledgeAnswers: { q1: 'true', q2: 'true' } },
    );
  }, [step]);

  /* 身份验证默认证件类型 */
  useEffect(() => {
    if (step !== 'identity') return;
    setData((previous) => (previous.idType ? previous : { ...previous, idType: 'idCard' }));
  }, [step]);

  /* 保存/上传提示自动消失 */
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const update = (patch: Partial<OpenData>) => {
    setData((previous) => ({ ...previous, ...patch }));
  };

  const ensureCountryConfig = async (code?: string): Promise<CountryConfig | null> => {
    if (!code) return null;
    const key = code.toUpperCase();
    const cached = countryConfigCache.current.get(key);
    if (cached) return cached;
    const fromList = configCountries.find((item) => item.countryCode?.toUpperCase() === key);
    try {
      const response = await apiClient.get(`/api/config/countries/${key}`);
      const detail = extractData<CountryConfig>(response);
      if (detail) {
        countryConfigCache.current.set(key, detail);
        return detail;
      }
    } catch {
      // 接口异常时退回列表数据（无列表数据则不额外校验）
    }
    if (fromList) {
      countryConfigCache.current.set(key, fromList);
      return fromList;
    }
    return null;
  };

  /** 保存草稿；成功返回记录，失败展示内联提示 */
  const persist = async (
    stepToSave: AccountOpenStep,
    flags: DraftFlags = {},
    override?: OpenData,
  ): Promise<AccountOpenRecord | null> => {
    setSaving(true);
    setNotice(null);
    try {
      const payload = serializeDraft(override ?? data, stepToSave, language, flags, maxFirstLabel);
      const response = await apiClient.post('/user/account-open', payload);
      const saved = extractData<AccountOpenRecord>(response);
      if (saved) {
        setRecord(saved);
        setData((previous) => ({
          ...previous,
          kycStatus: typeof saved.kycStatus === 'number' ? saved.kycStatus : previous.kycStatus,
          addressStatus: typeof saved.addressStatus === 'number' ? saved.addressStatus : previous.addressStatus,
          identitySkipped: saved.identitySkipped ? true : previous.identitySkipped,
          addressSkipped: saved.addressSkipped ? true : previous.addressSkipped,
        }));
      }
      return saved;
    } catch (error) {
      setNotice({ type: 'error', text: extractMessage(error, t('保存失败，请重试')) });
      return null;
    } finally {
      setSaving(false);
    }
  };

  /* ── 派生状态 ── */

  const employed = data.employmentStatus === 'employed' || data.employmentStatus === 'selfEmployed';
  const effectiveInvestAnswers = { ...ASSET_DEFAULTS, ...(data.investAnswers ?? {}) };
  const identityReadOnly = data.kycStatus === 0 || data.kycStatus === 1;
  const identityRejected = data.kycStatus === KYC_REJECTED;
  const addressReadOnly = data.addressStatus === 0 || data.addressStatus === 1;
  const addressRejected = data.addressStatus === ADDRESS_REJECTED;

  const stepValid = (() => {
    switch (step) {
      case 'country':
        return Boolean(data.country && data.acceptNotUs && data.acceptPrivacy && data.acceptNotPep);
      case 'personal':
        return Boolean(data.fullName?.trim()) && isValidBirthDate(data.birthDate);
      case 'employment':
        return Boolean(
          data.employmentStatus &&
            data.sourceOfFunds &&
            (!employed || (data.industry && data.jobTitle)),
        );
      case 'suitability':
        return Boolean(effectiveInvestAnswers.goal);
      case 'knowledge':
        return KNOWLEDGE_QUESTIONS.every(
          (question) => (data.knowledgeAnswers?.[question.id] ?? question.answer) === question.answer,
        );
      case 'identity':
        return Boolean(
          data.idType &&
            data.idNumber?.trim() &&
            data.idFront &&
            (data.idType === 'passport' || data.idBack),
        );
      case 'address':
        return Boolean(
          data.detailAddress?.trim() &&
            data.city?.trim() &&
            data.zipCode?.trim() &&
            data.addressProof,
        );
      default:
        return true;
    }
  })();

  const completedCount = ACCOUNT_OPEN_STEPS.filter((item) => isStepComplete(item, data)).length;
  const progress = step === 'done' ? 100 : Math.round((completedCount / ACCOUNT_OPEN_STEPS.length) * 100);

  const canJumpTo = (target: AccountOpenStep): boolean => {
    if (target === 'done') return false;
    if (record?.submitted) return target === 'identity' || target === 'address';
    const currentIndex = ACCOUNT_OPEN_STEPS.indexOf(step);
    const targetIndex = ACCOUNT_OPEN_STEPS.indexOf(target);
    return targetIndex >= 0 && targetIndex < currentIndex && isStepComplete(target, data);
  };

  /* ── 操作 ── */

  const goNext = async () => {
    if (!stepValid || saving) return;
    if (step === 'country') {
      const config = await ensureCountryConfig(data.country?.code);
      if (config && config.supported === 0) {
        setCountryError(t('暂不支持该国家地区开户'));
        return;
      }
      if (
        config?.requireNationalityMatch === 1 &&
        data.nationality?.code !== data.country?.code
      ) {
        setCountryError(t('该国家/地区要求国籍与现居国家/地区一致，请调整国籍后继续'));
        return;
      }
      setCountryError('');
      const saved = await persist('country');
      if (!saved) return;
      setStep('personal');
      return;
    }
    if (step === 'suitability') {
      const nextData: OpenData = {
        ...data,
        investAnswers: { ...ASSET_DEFAULTS, ...(data.investAnswers ?? {}) },
      };
      setData(nextData);
      const saved = await persist('suitability', {}, nextData);
      if (!saved) return;
      setStep('knowledge');
      return;
    }
    if (step === 'knowledge') {
      const nextData: OpenData = {
        ...data,
        knowledgeAnswers: {
          q1: data.knowledgeAnswers?.q1 ?? 'true',
          q2: data.knowledgeAnswers?.q2 ?? 'true',
        },
      };
      setData(nextData);
      const saved = await persist('knowledge', {}, nextData);
      if (!saved) return;
      setStep('identity');
      return;
    }
    if (step === 'identity') {
      if (identityReadOnly) {
        setStep('address');
        return;
      }
      const saved = await persist('identity', { submitIdentity: true });
      if (!saved) return;
      setNotice({
        type: 'success',
        text:
          saved.kycStatus === 1
            ? t('身份验证已审核通过，无需再次提交')
            : t('身份验证材料已提交，正在审核中，请耐心等待'),
      });
      setStep('address');
      return;
    }
    if (step === 'address') {
      if (addressReadOnly) {
        setStep('done');
        return;
      }
      const saved = await persist('done', { submitAddress: true });
      if (!saved) return;
      setNotice({
        type: 'success',
        text:
          saved.addressStatus === 1
            ? t('地址验证已审核通过，无需再次提交')
            : t('地址验证材料已提交，正在审核中，请耐心等待'),
      });
      setStep('done');
      return;
    }
    const index = ACCOUNT_OPEN_STEPS.indexOf(step);
    const saved = await persist(step);
    if (!saved) return;
    setStep(ACCOUNT_OPEN_STEPS[index + 1] ?? 'done');
  };

  const goBackStep = () => {
    const index = ACCOUNT_OPEN_STEPS.indexOf(step);
    if (index > 0) setStep(ACCOUNT_OPEN_STEPS[index - 1]);
  };

  const skipIdentity = async () => {
    const saved = await persist('identity', { identitySkipped: true });
    if (!saved) return;
    setStep('address');
  };

  const skipAddress = async () => {
    const saved = await persist('done', { addressSkipped: true });
    if (!saved) return;
    setStep('done');
  };

  const changeEmploymentStatus = (value: string) => {
    if (data.employmentStatus === value) return;
    update({ employmentStatus: value, industry: undefined, jobTitle: undefined, sourceOfFunds: undefined });
  };

  const chooseCountry = (kind: 'country' | 'nationality', code: string) => {
    const selected = countryOptions.find((option) => option.code === code);
    setCountryError('');
    if (!selected) return;
    if (kind === 'country') {
      const follows = !data.nationality || data.nationality.code === data.country?.code;
      update({ country: selected, nationality: follows ? selected : data.nationality });
    } else {
      update({ nationality: selected });
    }
  };

  /* ── 各步骤内容 ── */

  const countryName = (country?: Country) =>
    !country ? '-' : language.startsWith('zh') ? country.zh : country.en || country.zh;

  const renderCountry = () => (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('现居住国家/地区')}>
          <SelectInput
            value={data.country?.code}
            placeholder={t('选择居住国家/地区')}
            options={countryOptions.map((option) => ({
              value: option.code,
              label: `${option.flag} ${countryName(option)}`,
            }))}
            onChange={(code) => chooseCountry('country', code)}
          />
        </Field>
        <Field label={t('你的国籍')} hint={t('默认跟随现居住国家/地区')}>
          <SelectInput
            value={data.nationality?.code}
            placeholder={t('选择国籍')}
            options={countryOptions.map((option) => ({
              value: option.code,
              label: `${option.flag} ${countryName(option)}`,
            }))}
            onChange={(code) => chooseCountry('nationality', code)}
          />
        </Field>
      </div>

      {data.country ? (
        <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
          {t('账户基础货币 USD')}
        </p>
      ) : null}

      <div className="space-y-3 rounded-xl border px-4 py-4" style={{ borderColor: 'var(--border-subtle)' }}>
        <CheckboxRow checked={data.acceptNotUs} onToggle={() => update({ acceptNotUs: !data.acceptNotUs })}>
          {t('我不是美国公民或美国税务居民')}
        </CheckboxRow>
        {!data.acceptNotUs ? (
          <p className="ps-[28px] text-[11px] leading-4" style={{ color: 'var(--down)' }}>
            {t('根据法规的要求，我们不能接受美国公民或者美国纳税者开户')}
          </p>
        ) : null}
        <CheckboxRow checked={data.acceptPrivacy} onToggle={() => update({ acceptPrivacy: !data.acceptPrivacy })}>
          {t('您同意根据JPMTrading的')}
          <span className="font-medium" style={{ color: '#a58dff' }}>
            {t('隐私政策')}
          </span>
          {t('接收新闻、信息和其他营销讯息')}
        </CheckboxRow>
        <CheckboxRow checked={data.acceptNotPep} onToggle={() => update({ acceptNotPep: !data.acceptNotPep })}>
          {t('我不是政治敏感人物')}
        </CheckboxRow>
      </div>

      <Field label={t('邀请码（选填）')} hint={t('填写邀请码可绑定邀请关系')}>
        <TextInput
          value={data.inviteCode}
          maxLength={32}
          placeholder={t('请输入')}
          onChange={(value) => update({ inviteCode: value.trim() })}
        />
      </Field>

      {countryError ? (
        <p className="rounded-lg px-3 py-2 text-[12px]" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--down)' }}>
          {countryError}
        </p>
      ) : null}
    </div>
  );

  const renderPersonal = () => (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('完整姓名')}>
          <TextInput
            value={data.fullName}
            maxLength={50}
            placeholder={t('请输入您的完整姓名')}
            onChange={(value) => update({ fullName: value })}
          />
        </Field>
        <Field
          label={t('出生日期')}
          error={
            data.birthDate && !isValidBirthDate(data.birthDate)
              ? t('请输入完整且真实的出生日期，年满18岁方可开户')
              : undefined
          }
        >
          <TextInput
            type="date"
            value={toDateInputValue(data.birthDate)}
            onChange={(value) => update({ birthDate: fromDateInputValue(value) })}
          />
        </Field>
      </div>
      <Field label={t('语言')}>
        <SelectInput
          value={data.language}
          placeholder={t('请选择语言')}
          options={LANGUAGES.map((item) => ({ value: item.code, label: `${item.label} / ${item.nativeLabel}` }))}
          onChange={(value) => update({ language: value })}
        />
      </Field>
    </div>
  );

  const renderEmployment = () => (
    <div className="space-y-5">
      <Field label={t('您目前的就业状况如何？')}>
        <ChipGroup
          value={data.employmentStatus}
          options={EMPLOYMENT_STATUS_OPTIONS.map((item) => ({ value: item.value, label: t(item.label) }))}
          onChange={changeEmploymentStatus}
        />
      </Field>

      {employed ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('您的所属行业是？')}>
            <SelectInput
              value={data.industry}
              placeholder={t('请选择行业')}
              options={INDUSTRY_OPTIONS.map((item) => ({ value: item, label: t(item) }))}
              onChange={(value) => update({ industry: value })}
            />
          </Field>
          <Field label={t('您所属职位是？')}>
            <SelectInput
              value={data.jobTitle}
              placeholder={t('请选择职位')}
              options={POSITION_OPTIONS.map((item) => ({ value: item, label: t(item) }))}
              onChange={(value) => update({ jobTitle: value })}
            />
          </Field>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('交易来源')}>
          <SelectInput
            value={data.sourceOfFunds}
            placeholder={t('请选择交易来源')}
            options={getSourceOptions(data.employmentStatus).map((item) => ({ value: item, label: t(item) }))}
            onChange={(value) => update({ sourceOfFunds: value })}
          />
        </Field>
        {employed ? (
          <Field label={t('公司名称')} hint={t('选填')}>
            <TextInput
              value={data.companyName}
              maxLength={100}
              placeholder={t('请输入公司名称')}
              onChange={(value) => update({ companyName: value })}
            />
          </Field>
        ) : null}
      </div>
    </div>
  );

  const currency = getCurrency(data.country?.code);
  const thresholds = ASSET_THRESHOLDS[currency];
  const assetFields: Array<{ key: 'income' | 'savings' | 'annualInvest'; question: string; labels: string[] }> = [
    {
      key: 'income',
      question: t('您的年收入是多少?'),
      labels: bandLabels(currency, thresholds.income, maxFirstLabel),
    },
    {
      key: 'savings',
      question: t('您的储蓄、投资及证券价值（不包括物业）是?'),
      labels: bandLabels(currency, thresholds.savings, maxFirstLabel),
    },
    {
      key: 'annualInvest',
      question: t('您打算每年投资多少?'),
      labels: bandLabels(currency, thresholds.invest, maxFirstLabel, true),
    },
  ];

  const renderSuitability = () => (
    <div className="space-y-5">
      <Field label={t('您开通此交易账户的主要目的是什么?')}>
        <ChipGroup
          value={data.investAnswers?.goal}
          options={GOAL_OPTIONS.map((item) => ({ value: item, label: t(item) }))}
          onChange={(value) => update({ investAnswers: { ...(data.investAnswers ?? {}), goal: value } })}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {assetFields.map((field) => (
          <Field key={field.key} label={field.question}>
            <SelectInput
              value={effectiveInvestAnswers[field.key]}
              options={field.labels.map((label, index) => ({ value: String(index), label }))}
              onChange={(value) =>
                update({ investAnswers: { ...(data.investAnswers ?? {}), [field.key]: value } })
              }
            />
          </Field>
        ))}
      </div>
    </div>
  );

  const renderKnowledge = () => (
    <div className="space-y-6">
      {KNOWLEDGE_QUESTIONS.map((question) => {
        const answer = data.knowledgeAnswers?.[question.id] ?? question.answer;
        const wrong = answer !== question.answer;
        return (
          <div key={question.id}>
            <p className="text-[13px] font-medium leading-6" style={{ color: 'var(--text-primary)' }}>
              {t(question.title)}
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {[
                { value: 'true', label: t('正确') },
                { value: 'false', label: t('错误') },
              ].map((option) => {
                const active = answer === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => update({ knowledgeAnswers: { ...(data.knowledgeAnswers ?? {}), [question.id]: option.value } })}
                    className="flex items-center justify-between rounded-xl border px-4 py-3 text-[12px] transition"
                    style={{
                      borderColor: active ? 'var(--brand-from)' : 'var(--border-subtle)',
                      background: active ? 'rgba(108,72,245,0.12)' : 'var(--bg-panel-2)',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {option.label}
                    <span
                      className="flex h-[18px] w-[18px] items-center justify-center rounded-full border"
                      style={{
                        borderColor: active ? 'var(--brand-from)' : 'var(--border-strong)',
                        background: active ? 'var(--brand-from)' : 'transparent',
                      }}
                    >
                      {active ? <Check size={11} strokeWidth={3} className="text-white" /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
            {wrong ? (
              <p className="mt-2 flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--down)' }}>
                <CircleAlert className="h-3.5 w-3.5" />
                {t('回答错误，请重新选择')}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );

  const renderIdentity = () => (
    <div className="space-y-5">
      {data.kycStatus === 0 ? (
        <Banner tone="warn" title={t('身份验证材料已提交，正在审核中，请耐心等待')} />
      ) : null}
      {data.kycStatus === 1 ? (
        <Banner tone="up" title={t('身份验证已审核通过，无需再次提交')} />
      ) : null}
      {identityRejected ? (
        <Banner
          tone="down"
          title={t('您的实名认证未通过，请更新证件信息后重新提交')}
          detail={record?.kycRemark ? `${t('拒绝原因')}：${record.kycRemark}` : undefined}
        />
      ) : null}

      <fieldset disabled={identityReadOnly} className={identityReadOnly ? 'space-y-5 opacity-60' : 'space-y-5'}>
        <Field label={t('证件名称')} hint={t('证件信息需与认证名称保持一致')}>
          <div
            className="rounded-xl border px-3.5 py-2.5 text-[13px]"
            style={{ ...inputStyle, color: data.fullName?.trim() ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
          >
            {data.fullName?.trim() || t('请先在个人信息中填写完整名称')}
          </div>
        </Field>

        <Field label={t('证件类型')}>
          <ChipGroup
            value={data.idType}
            onChange={(value) => update({ idType: value })}
            options={[
              { value: 'idCard', label: t('身份证') },
              { value: 'passport', label: t('护照') },
              { value: 'driverLicense', label: t('驾驶证') },
            ]}
          />
        </Field>

        <Field label={t('证件号码')}>
          <TextInput
            value={data.idNumber}
            maxLength={30}
            placeholder={t('请输入证件号码')}
            onChange={(value) => update({ idNumber: value })}
          />
        </Field>

        <Field label={t('证件照片')} hint={t('请上传清晰、完整的证件照片，边角无遮挡')}>
          <div className="grid grid-cols-2 gap-3">
            <UploadBox value={data.idFront} label={t('证件正面')} onChange={(value) => update({ idFront: value })} />
            {data.idType !== 'passport' ? (
              <UploadBox value={data.idBack} label={t('证件反面')} onChange={(value) => update({ idBack: value })} />
            ) : null}
          </div>
        </Field>

        <Field label={t('手持证件照')} hint={t('选填')}>
          <UploadBox value={data.selfie} label={t('上传手持证件照')} onChange={(value) => update({ selfie: value })} />
        </Field>
      </fieldset>
    </div>
  );

  const renderAddress = () => (
    <div className="space-y-5">
      {data.addressStatus === 0 ? (
        <Banner tone="warn" title={t('地址验证材料已提交，正在审核中，请耐心等待')} />
      ) : null}
      {data.addressStatus === 1 ? (
        <Banner tone="up" title={t('地址验证已审核通过，无需再次提交')} />
      ) : null}
      {addressRejected ? (
        <Banner
          tone="down"
          title={t('您的地址验证未通过，请更新地址证明后重新提交')}
          detail={record?.addressRemark ? `${t('拒绝原因')}：${record.addressRemark}` : undefined}
        />
      ) : null}

      <fieldset disabled={addressReadOnly} className={addressReadOnly ? 'space-y-5 opacity-60' : 'space-y-5'}>
        <Field label={t('详细地址')}>
          <TextInput
            value={data.detailAddress}
            placeholder={t('街道、门牌号、公寓、单元等')}
            onChange={(value) => update({ detailAddress: value })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('城市')}>
            <TextInput value={data.city} placeholder={t('请输入城市')} onChange={(value) => update({ city: value })} />
          </Field>
          <Field label={t('邮政编码')}>
            <TextInput
              value={data.zipCode}
              maxLength={12}
              placeholder={t('请输入邮政编码')}
              onChange={(value) => update({ zipCode: value })}
            />
          </Field>
        </div>
        <Field
          label={t('地址证明')}
          hint={t('近3个月内的水电账单、银行对账单或政府信函，需显示您的姓名与地址')}
        >
          <UploadBox
            value={data.addressProof}
            label={t('上传地址证明')}
            onChange={(value) => update({ addressProof: value })}
          />
        </Field>
      </fieldset>
    </div>
  );

  const renderDone = () => {
    const kyc = statusInfo(data.kycStatus);
    const address = statusInfo(data.addressStatus);
    const pending = data.kycStatus === 0 || data.addressStatus === 0;
    const rejectedTarget = data.kycStatus === KYC_REJECTED ? 'identity' : data.addressStatus === ADDRESS_REJECTED ? 'address' : null;

    const rows: Array<{ label: string; value: ReactNode }> = [
      { label: t('居住国家/地区'), value: countryName(data.country) },
      { label: t('完整姓名'), value: data.fullName || '-' },
      { label: t('出生日期'), value: data.birthDate || '-' },
      {
        label: t('就业状况'),
        value:
          t(EMPLOYMENT_STATUS_OPTIONS.find((item) => item.value === data.employmentStatus)?.label ?? '-'),
      },
      { label: t('开户目的'), value: data.investAnswers?.goal ? t(data.investAnswers.goal) : '-' },
      { label: t('身份验证'), value: <Tag tone={kyc.tone}>{t(kyc.label)}</Tag> },
      { label: t('地址验证'), value: <Tag tone={address.tone}>{t(address.label)}</Tag> },
    ];

    return (
      <div className="space-y-5">
        {rejectedTarget ? (
          <Banner
            tone="down"
            title={
              rejectedTarget === 'identity'
                ? t('您的实名认证未通过，请更新证件信息后重新提交')
                : t('您的地址验证未通过，请更新地址证明后重新提交')
            }
            detail={
              rejectedTarget === 'identity'
                ? record?.kycRemark
                  ? `${t('拒绝原因')}：${record.kycRemark}`
                  : undefined
                : record?.addressRemark
                  ? `${t('拒绝原因')}：${record.addressRemark}`
                  : undefined
            }
            action={
              <button
                type="button"
                className="btn-ghost px-3 py-1.5 text-[11px]"
                onClick={() => setStep(rejectedTarget)}
              >
                {t('重新提交')}
              </button>
            }
          />
        ) : pending ? (
          <Banner
            tone="warn"
            title={t('开户资料已提交，正在审核中，请耐心等待')}
            detail={t('审核完成后可在「我的」页面查看结果')}
          />
        ) : (
          <Banner tone="up" title={t('开户资料审核已通过')} detail={t('立即入金，去交易全球热门资产！')} />
        )}

        <div className="flex flex-col items-center py-4 text-center">
          <div
            className="flex h-16 w-16 items-center justify-center rounded-2xl"
            style={{ backgroundImage: 'linear-gradient(135deg, var(--brand-from), var(--brand-to))' }}
          >
            {record?.kycStatus === 1 ? (
              <CheckCircle2 className="h-8 w-8 text-white" />
            ) : (
              <Clock className="h-8 w-8 text-white" />
            )}
          </div>
          <h2 className="mt-4 text-[20px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {record?.kycStatus === 1 ? t('恭喜您') : t('开户完成')}
          </h2>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            {record?.kycStatus === 1 ? t('真实账户已开通') : t('您的开户资料已提交')}
          </p>
        </div>

        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-3 border-b py-2 text-[12px] last:border-0"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span style={{ color: 'var(--text-tertiary)' }}>{row.label}</span>
              <span className="flex min-w-0 items-center truncate" style={{ color: 'var(--text-primary)' }}>
                {row.value}
              </span>
            </div>
          ))}
        </div>

        <button type="button" className="btn-primary h-11 w-full text-[13px]" onClick={() => navigate('/me')}>
          {t('返回我的')}
        </button>
      </div>
    );
  };

  const renderStepBody = () => {
    if (loading) {
      return (
        <div className="space-y-3">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-2/3" />
        </div>
      );
    }
    switch (step) {
      case 'country':
        return renderCountry();
      case 'personal':
        return renderPersonal();
      case 'employment':
        return renderEmployment();
      case 'suitability':
        return renderSuitability();
      case 'knowledge':
        return renderKnowledge();
      case 'identity':
        return renderIdentity();
      case 'address':
        return renderAddress();
      case 'done':
        return renderDone();
      default:
        return null;
    }
  };

  const stepTitles: Record<AccountOpenStep, { title: string; subtitle?: string }> = {
    country: { title: t('国家信息'), subtitle: t('在您开通账户前，请先填写当前国家信息') },
    personal: { title: t('个人信息'), subtitle: t('请填写您的个人身份信息，需与证件保持一致') },
    employment: { title: t('就业信息'), subtitle: t('请填写您的就业状况、行业与交易来源') },
    suitability: { title: t('适用性评估'), subtitle: t('请完成开户目的与资产信息评估') },
    knowledge: {
      title: t('知识评估'),
      subtitle: t('根据监管要求，请您在开户前确认您对CFD有足够的了解，您需要答对以下问题'),
    },
    identity: { title: t('身份验证'), subtitle: t('请上传您的身份证件照片，我们将用于实名认证') },
    address: { title: t('地址验证'), subtitle: t('请填写您的居住地址并上传地址证明') },
    done: { title: t('开户完成'), subtitle: t('您的开户资料已提交') },
  };

  const canSkip =
    step === 'identity'
      ? !identityReadOnly && !identityRejected
      : step === 'address'
        ? !addressReadOnly && !addressRejected
        : false;

  const nextLabel =
    step === 'identity' && identityRejected
      ? t('重新提交')
      : step === 'address'
        ? addressRejected
          ? t('重新提交')
          : t('提交')
        : t('下一步');

  return (
    <div className="mx-auto w-full max-w-[980px] space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {t('开户')}
          </h1>
          <p className="mt-1 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            {t('完成开户资料填写与验证，即可开始交易')}
          </p>
        </div>
        <button type="button" className="btn-ghost flex h-9 items-center gap-1.5 px-3 text-[12px]" onClick={() => navigate('/me')}>
          <ArrowLeft size={14} />
          {t('返回我的')}
        </button>
      </div>

      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between text-[12px]">
          <span style={{ color: 'var(--text-secondary)' }}>
            {step === 'done' ? t('已完成') : `${t('第')} ${ACCOUNT_OPEN_STEPS.indexOf(step) + 1} / ${ACCOUNT_OPEN_STEPS.length} ${t('步')}`}
          </span>
          <span className="tabular" style={{ color: 'var(--text-tertiary)' }}>
            {progress}%
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--bg-panel-2)' }}>
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{ width: `${progress}%`, backgroundImage: 'linear-gradient(90deg, var(--brand-from), var(--brand-to))' }}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {ACCOUNT_OPEN_STEPS.map((item) => {
            const active = item === step;
            const done = isStepComplete(item, data);
            const clickable = canJumpTo(item);
            return (
              <button
                key={item}
                type="button"
                disabled={!clickable}
                onClick={() => clickable && setStep(item)}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] transition disabled:cursor-default"
                style={{
                  background: active ? 'rgba(108,72,245,0.16)' : 'transparent',
                  color: active ? '#c4b5fd' : done ? 'var(--text-secondary)' : 'var(--text-tertiary)',
                }}
              >
                {done && !active ? <Check size={11} style={{ color: 'var(--up)' }} /> : null}
                {t(STEP_LABELS[item as Exclude<AccountOpenStep, 'done'>])}
              </button>
            );
          })}
        </div>
      </Card>

      {notice ? (
        <div
          className="flex items-start justify-between gap-3 rounded-xl border px-4 py-2.5 text-[12px]"
          style={{
            borderColor: notice.type === 'error' ? 'rgba(239,68,68,0.35)' : 'rgba(34,197,94,0.35)',
            background: notice.type === 'error' ? 'rgba(239,68,68,0.1)' : 'rgba(34,197,94,0.1)',
            color: notice.type === 'error' ? 'var(--down)' : 'var(--up)',
          }}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label={t('关闭')}>
            <X size={14} />
          </button>
        </div>
      ) : null}

      <Card className="p-5">
        <CardHeader
          title={stepTitles[step].title}
          subtitle={stepTitles[step].subtitle}
          action={
            step !== 'done' ? (
              <Tag tone="brand">
                {t('第')} {ACCOUNT_OPEN_STEPS.indexOf(step) + 1} / {ACCOUNT_OPEN_STEPS.length}
              </Tag>
            ) : undefined
          }
        />
        <div className="mt-5">{renderStepBody()}</div>

        {step !== 'done' ? (
          <div className="mt-6 flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between" style={{ borderColor: 'var(--border-subtle)' }}>
            <div>
              {ACCOUNT_OPEN_STEPS.indexOf(step) > 0 ? (
                <button type="button" className="btn-ghost h-10 px-4 text-[12px]" onClick={goBackStep}>
                  {t('上一步')}
                </button>
              ) : null}
            </div>
            <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
              {canSkip ? (
                <button
                  type="button"
                  className="btn-ghost h-10 px-4 text-[12px]"
                  onClick={() => void (step === 'identity' ? skipIdentity() : skipAddress())}
                >
                  {t('跳过')}
                </button>
              ) : null}
              <button
                type="button"
                className="btn-primary flex h-10 items-center justify-center gap-2 px-6 text-[12px]"
                disabled={!stepValid || saving}
                onClick={() => void goNext()}
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : null}
                {nextLabel}
              </button>
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

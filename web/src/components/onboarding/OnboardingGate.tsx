import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, ChevronDown, Globe2, Loader2, LockKeyhole, Search } from 'lucide-react';
import { apiClient, extractData, extractMessage } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { useI18n } from '../../store/language';

/**
 * 全局引导门禁：
 * 1) 未设置登录密码 → 强制补设密码；
 * 2) 未填国籍（开户国家）→ 强制选择国籍。
 * 两者完成前不渲染任何业务页面，用户无法进入其他功能。
 */

interface CountryOption {
  code: string;
  zh: string;
  en: string;
}

interface CountryConfig {
  countryCode?: string;
  countryNameZh?: string;
  countryNameEn?: string;
  supported?: number;
  requireNationalityMatch?: number;
}

// 与登录页保持同一密码规则：8~20 位，字母/数字/特殊字符至少 2 种
const PASSWORD_PATTERN =
  /^(?=.{8,20}$)(?:(?=.*[A-Za-z])(?=.*\d)|(?=.*[A-Za-z])(?=.*[^A-Za-z\d])|(?=.*\d)(?=.*[^A-Za-z\d]))\S+$/;

function flagOf(code: string): string {
  const iso = (code || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(iso)) return '🌐';
  return String.fromCodePoint(...[...iso].map((char) => 0x1f1e6 + char.charCodeAt(0) - 65));
}

function GateShell({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-8" style={{ background: 'var(--bg-base)' }}>
      <div className="w-full max-w-[420px]">
        <div className="mb-5 text-center text-[18px] font-semibold tracking-tight">JPM Trading</div>
        <div
          className="rounded-2xl border p-6"
          style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
        >
          <div className="flex items-center gap-2">
            {icon}
            <h1 className="text-[16px] font-semibold">{title}</h1>
          </div>
          <p className="mt-1 text-[11.5px] leading-5" style={{ color: 'var(--text-tertiary)' }}>
            {description}
          </p>
          <div className="mt-5">{children}</div>
        </div>
      </div>
    </div>
  );
}

function LoadingGate() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center" style={{ background: 'var(--bg-base)' }}>
      <div className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--text-tertiary)' }}>
        <Loader2 size={18} className="animate-spin" />
        {t('正在加载交易终端…')}
      </div>
    </div>
  );
}

const inputClass = 'h-10 w-full rounded-lg border bg-transparent px-3 text-[12.5px] outline-none';
const inputStyle = { borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' };
const primaryClass = 'btn-primary mt-4 flex h-10 w-full items-center justify-center text-[12.5px] disabled:opacity-60';

interface CountrySelectOption extends CountryOption {
  label: string;
}

/** 国家/地区下拉：固定面板高度、可滚动、支持搜索 */
function CountrySelect({
  value,
  options,
  placeholder,
  disabled,
  onChange,
}: {
  value: string;
  options: CountrySelectOption[];
  placeholder: string;
  disabled?: boolean;
  onChange: (code: string) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const selected = options.find((item) => item.code === value);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const keyword = query.trim().toLowerCase();
  const filtered = keyword
    ? options.filter(
        (item) =>
          item.zh.toLowerCase().includes(keyword) ||
          item.en.toLowerCase().includes(keyword) ||
          item.code.toLowerCase().includes(keyword),
      )
    : options;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setOpen((prev) => !prev);
          setQuery('');
        }}
        className={`${inputClass} flex items-center justify-between gap-2 text-start disabled:cursor-not-allowed disabled:opacity-60`}
        style={{ ...inputStyle, background: 'var(--bg-panel-2)' }}
      >
        <span
          className="truncate"
          style={{ color: selected ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          size={14}
          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--text-tertiary)' }}
        />
      </button>
      {open ? (
        <div
          className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-xl border shadow-lg"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel)' }}
        >
          <div
            className="flex items-center gap-2 border-b px-2.5 py-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Search size={13} style={{ color: 'var(--text-tertiary)' }} />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('搜索国家或地区')}
              className="w-full bg-transparent text-[12px] outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
          <div className="max-h-[220px] overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-3 text-center text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                {t('未找到匹配的国家/地区')}
              </p>
            ) : (
              filtered.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => {
                    onChange(item.code);
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-[12.5px]"
                  style={{
                    color: 'var(--text-primary)',
                    background: item.code === value ? 'var(--bg-panel-2)' : 'transparent',
                  }}
                >
                  <span className="truncate">{item.label}</span>
                  {item.code === value ? <Check size={13} style={{ color: 'var(--brand-to)' }} /> : null}
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function OnboardingGate({ children }: { children: ReactNode }) {
  const { user, refreshUser } = useAuth();
  const { t } = useI18n();

  // 登录接口的 userInfo 不含 country：country 为 undefined 时先同步一次 /user/info 再判定
  const [syncing, setSyncing] = useState(() => Boolean(user && user.country === undefined));
  const needsPassword = Boolean(user && user.requiresPasswordSetup);
  const needsCountry = Boolean(user) && !user?.country;

  useEffect(() => {
    if (!user || user.country !== undefined) return;
    let cancelled = false;
    (async () => {
      try {
        await refreshUser();
      } catch {
        // 拉取失败按国家缺失处理（fail-closed）
      } finally {
        if (!cancelled) setSyncing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, refreshUser]);

  if (!user) return <>{children}</>;
  if (syncing) return <LoadingGate />;
  if (needsPassword) {
    return (
      <GateShell
        icon={<LockKeyhole size={18} style={{ color: 'var(--brand-to)' }} />}
        title={t('完善账户信息')}
        description={t('为保障账户安全，请设置登录密码')}
      >
        <PasswordStep />
      </GateShell>
    );
  }
  if (needsCountry) {
    return (
      <GateShell
        icon={<Globe2 size={18} style={{ color: 'var(--brand-to)' }} />}
        title={t('完善国籍信息')}
        description={t('国籍信息用于匹配开户国家、币种与交易配置，完成后才能使用其他功能')}
      >
        <CountryStep />
      </GateShell>
    );
  }
  return <>{children}</>;
}

function PasswordStep() {
  const { refreshUser, updateUser } = useAuth();
  const { t } = useI18n();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!PASSWORD_PATTERN.test(password)) {
      setError(t('密码至少8位，且需包含字母、数字、特殊字符中的至少2种'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('两次输入的密码不一致'));
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.put('/user/password/setup', { password });
      // 刷新拿到 hasPassword=true 与 country，随后自动进入国籍步骤
      try {
        await refreshUser();
      } catch {
        updateUser({ hasPassword: true, requiresPasswordSetup: false });
      }
    } catch (err) {
      setError(extractMessage(err, t('密码设置失败，请稍后重试')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <input
        type="password"
        value={password}
        autoFocus
        onChange={(event) => setPassword(event.target.value)}
        placeholder={t('设置登录密码')}
        className={inputClass}
        style={inputStyle}
        autoComplete="new-password"
      />
      <input
        type="password"
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
        placeholder={t('确认密码')}
        className={inputClass}
        style={inputStyle}
        autoComplete="new-password"
      />
      {error ? (
        <p className="text-[11px]" style={{ color: 'var(--down)' }}>
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={submitting} className={primaryClass}>
        {submitting ? <Loader2 size={15} className="animate-spin" /> : t('确认并继续')}
      </button>
    </form>
  );
}

function CountryStep() {
  const { refreshUser, updateUser } = useAuth();
  const { t, language } = useI18n();
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [countryCode, setCountryCode] = useState('');
  const [nationalityCode, setNationalityCode] = useState('');
  const [requireMatch, setRequireMatch] = useState(false);
  const [acceptNotUs, setAcceptNotUs] = useState(true);
  const [acceptNotPep, setAcceptNotPep] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await apiClient.get('/api/config/countries');
        const list = extractData<CountryConfig[]>(response) ?? [];
        const options = list
          .filter((item) => item.countryCode && item.supported !== 0)
          .map((item) => {
            const code = String(item.countryCode).toUpperCase();
            return {
              code,
              zh: item.countryNameZh || item.countryNameEn || code,
              en: item.countryNameEn || item.countryNameZh || code,
            };
          });
        if (!cancelled) setCountries(options.sort((a, b) => a.zh.localeCompare(b.zh)));
      } catch (err) {
        if (!cancelled) setError(extractMessage(err, t('国家配置加载失败，请重试')));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  // 部分国家要求国籍与居住国家一致
  useEffect(() => {
    if (!countryCode) {
      setRequireMatch(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const response = await apiClient.get(`/api/config/countries/${countryCode}`);
        const detail = extractData<CountryConfig>(response);
        if (!cancelled) setRequireMatch(detail?.requireNationalityMatch === 1);
      } catch {
        // 详情不可用时不做额外限制
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [countryCode]);

  const options = useMemo(
    () =>
      countries.map((item) => ({
        ...item,
        label: `${flagOf(item.code)} ${language.startsWith('zh') ? item.zh : item.en || item.zh}`,
      })),
    [countries, language],
  );

  const chooseCountry = (code: string) => {
    setError('');
    const previous = countryCode;
    setCountryCode(code);
    // 国籍默认跟随居住国家；用户单独改过国籍时保持其选择
    if (!nationalityCode || nationalityCode === previous) setNationalityCode(code);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    const country = countries.find((item) => item.code === countryCode);
    const nationality = countries.find((item) => item.code === nationalityCode) ?? country;
    if (!country) {
      setError(t('请选择现居住国家/地区'));
      return;
    }
    if (!acceptNotUs || !acceptNotPep) return;
    if (requireMatch && nationality && nationality.code !== country.code) {
      setError(t('该国家/地区要求国籍与现居国家/地区一致，请调整国籍后继续'));
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post('/user/account-open', {
        step: 'country',
        data: {
          country: country.zh,
          nationality: (nationality ?? country).zh,
          acceptNotUs,
          acceptNotPep,
        },
      });
      try {
        await refreshUser();
      } catch {
        updateUser({ country: country.zh });
      }
    } catch (err) {
      setError(extractMessage(err, t('保存失败，请稍后重试')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
          {t('现居住国家/地区')}
        </span>
        <CountrySelect
          value={countryCode}
          options={options}
          placeholder={loading ? t('加载中…') : t('选择居住国家/地区')}
          disabled={loading}
          onChange={chooseCountry}
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
          {t('你的国籍')}
        </span>
        <CountrySelect
          value={nationalityCode}
          options={options}
          placeholder={t('选择国籍')}
          disabled={loading || !countryCode}
          onChange={setNationalityCode}
        />
      </label>

      <div className="space-y-3 rounded-xl border px-3 py-3" style={{ borderColor: 'var(--border-subtle)' }}>
        {[
          {
            checked: acceptNotUs,
            toggle: () => setAcceptNotUs((prev) => !prev),
            label: t('我不是美国公民或美国税务居民'),
            error: t('根据法规的要求，我们不能接受美国公民或者美国纳税者开户'),
          },
          {
            checked: acceptNotPep,
            toggle: () => setAcceptNotPep((prev) => !prev),
            label: t('我不是政治敏感人物'),
            error: t('根据合规要求，我们暂不支持政治敏感人物开户'),
          },
        ].map((item) => (
          <div key={item.label}>
            <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-4">
              <input
                type="checkbox"
                checked={item.checked}
                onChange={item.toggle}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--brand-to)]"
              />
              <span style={{ color: 'var(--text-secondary)' }}>{item.label}</span>
            </label>
            {!item.checked ? (
              <p className="mt-1 ps-[22px] text-[10.5px] leading-4" style={{ color: 'var(--down)' }}>
                {item.error}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      {error ? (
        <p className="text-[11px]" style={{ color: 'var(--down)' }}>
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={submitting || loading || !acceptNotUs || !acceptNotPep}
        className={primaryClass}
      >
        {submitting ? <Loader2 size={15} className="animate-spin" /> : t('确认并继续')}
      </button>
    </form>
  );
}

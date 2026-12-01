import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, Globe2, Loader2, Lock, Mail, Phone, Search, ShieldCheck, TrendingUp } from 'lucide-react';
import { apiClient, extractData, extractMessage } from '../lib/api';
import { LANGUAGES, toApiLanguage } from '../lib/languages';
import type { WebUser } from '../store/auth';
import { useAuth } from '../store/auth';
import { useI18n } from '../store/language';

type Mode = 'login' | 'register';
type Channel = 'phone' | 'email';
type RegisterStage = 'verify' | 'password';

interface DialCountry {
  iso: string;
  dial: string;
  zh: string;
  en: string;
}

/** 区号列表（与 APP 区号选择一致：国旗 + 区号 + 国家名） */
const DIAL_COUNTRIES: DialCountry[] = [
  { iso: 'VN', dial: '+84', zh: '越南', en: 'Vietnam' },
  { iso: 'TH', dial: '+66', zh: '泰国', en: 'Thailand' },
  { iso: 'ID', dial: '+62', zh: '印度尼西亚', en: 'Indonesia' },
  { iso: 'PH', dial: '+63', zh: '菲律宾', en: 'Philippines' },
  { iso: 'MY', dial: '+60', zh: '马来西亚', en: 'Malaysia' },
  { iso: 'SG', dial: '+65', zh: '新加坡', en: 'Singapore' },
  { iso: 'KH', dial: '+855', zh: '柬埔寨', en: 'Cambodia' },
  { iso: 'MM', dial: '+95', zh: '缅甸', en: 'Myanmar' },
  { iso: 'LA', dial: '+856', zh: '老挝', en: 'Laos' },
  { iso: 'IN', dial: '+91', zh: '印度', en: 'India' },
  { iso: 'PK', dial: '+92', zh: '巴基斯坦', en: 'Pakistan' },
  { iso: 'BD', dial: '+880', zh: '孟加拉国', en: 'Bangladesh' },
  { iso: 'LK', dial: '+94', zh: '斯里兰卡', en: 'Sri Lanka' },
  { iso: 'NP', dial: '+977', zh: '尼泊尔', en: 'Nepal' },
  { iso: 'CN', dial: '+86', zh: '中国大陆', en: 'China' },
  { iso: 'HK', dial: '+852', zh: '中国香港', en: 'Hong Kong' },
  { iso: 'MO', dial: '+853', zh: '中国澳门', en: 'Macao' },
  { iso: 'TW', dial: '+886', zh: '中国台湾', en: 'Taiwan' },
  { iso: 'JP', dial: '+81', zh: '日本', en: 'Japan' },
  { iso: 'KR', dial: '+82', zh: '韩国', en: 'South Korea' },
  { iso: 'MN', dial: '+976', zh: '蒙古', en: 'Mongolia' },
  { iso: 'TR', dial: '+90', zh: '土耳其', en: 'Türkiye' },
  { iso: 'AE', dial: '+971', zh: '阿联酋', en: 'United Arab Emirates' },
  { iso: 'SA', dial: '+966', zh: '沙特阿拉伯', en: 'Saudi Arabia' },
  { iso: 'US', dial: '+1', zh: '美国', en: 'United States' },
  { iso: 'CA', dial: '+1', zh: '加拿大', en: 'Canada' },
  { iso: 'MX', dial: '+52', zh: '墨西哥', en: 'Mexico' },
  { iso: 'BR', dial: '+55', zh: '巴西', en: 'Brazil' },
  { iso: 'GB', dial: '+44', zh: '英国', en: 'United Kingdom' },
  { iso: 'DE', dial: '+49', zh: '德国', en: 'Germany' },
  { iso: 'FR', dial: '+33', zh: '法国', en: 'France' },
  { iso: 'IT', dial: '+39', zh: '意大利', en: 'Italy' },
  { iso: 'ES', dial: '+34', zh: '西班牙', en: 'Spain' },
  { iso: 'NL', dial: '+31', zh: '荷兰', en: 'Netherlands' },
  { iso: 'RU', dial: '+7', zh: '俄罗斯', en: 'Russia' },
  { iso: 'NG', dial: '+234', zh: '尼日利亚', en: 'Nigeria' },
  { iso: 'ZA', dial: '+27', zh: '南非', en: 'South Africa' },
  { iso: 'EG', dial: '+20', zh: '埃及', en: 'Egypt' },
];

/** 密码规则：8~20 位，字母/数字/特殊字符至少 2 种（与 APP 端一致） */
const PASSWORD_PATTERN =
  /^(?=.{8,20}$)(?:(?=.*[A-Za-z])(?=.*\d)|(?=.*[A-Za-z])(?=.*[^A-Za-z\d])|(?=.*\d)(?=.*[^A-Za-z\d]))\S+$/;

function flagOf(iso: string): string {
  const code = iso.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((char) => 0x1f1e6 + char.charCodeAt(0) - 65));
}

/** 区号选择器：按钮展示 国旗 + 区号，下拉支持搜索 */
function DialPicker({ value, onChange }: { value: DialCountry; onChange: (next: DialCountry) => void }) {
  const { language, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return DIAL_COUNTRIES;
    return DIAL_COUNTRIES.filter(
      (item) =>
        item.zh.includes(keyword) ||
        item.en.toLowerCase().includes(keyword) ||
        item.iso.toLowerCase().includes(keyword) ||
        item.dial.includes(keyword),
    );
  }, [query]);

  const isZh = language.startsWith('zh');

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex h-11 w-[108px] items-center gap-1.5 rounded-xl border px-2.5 text-[13px] outline-none transition-colors"
        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
      >
        <span className="text-[15px] leading-none">{flagOf(value.iso)}</span>
        <span className="tabular">{value.dial}</span>
        <ChevronDown size={13} className="ms-auto" style={{ color: 'var(--text-tertiary)' }} />
      </button>

      {open ? (
        <div
          className="absolute left-0 top-[calc(100%+6px)] z-30 w-[288px] overflow-hidden rounded-xl border shadow-xl"
          style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-subtle)', boxShadow: 'var(--shadow-float)' }}
          role="listbox"
        >
          <div className="flex items-center gap-2 border-b px-3 py-2" style={{ borderColor: 'var(--border-subtle)' }}>
            <Search size={13} style={{ color: 'var(--text-tertiary)' }} />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('搜索国家或区号')}
              className="h-7 w-full bg-transparent text-[12px] outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
          <div className="max-h-[244px] overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                {t('未找到匹配的国家/地区')}
              </p>
            ) : (
              filtered.map((item) => {
                const active = item.iso === value.iso;
                return (
                  <button
                    key={item.iso}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onChange(item);
                      setOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-start text-[12.5px] transition-colors"
                    style={{
                      background: active ? 'var(--bg-hover)' : 'transparent',
                      color: 'var(--text-primary)',
                    }}
                    onMouseEnter={(event) => {
                      event.currentTarget.style.background = 'var(--bg-hover)';
                    }}
                    onMouseLeave={(event) => {
                      event.currentTarget.style.background = active ? 'var(--bg-hover)' : 'transparent';
                    }}
                  >
                    <span className="text-[15px] leading-none">{flagOf(item.iso)}</span>
                    <span className="min-w-0 flex-1 truncate">{isZh ? item.zh : item.en}</span>
                    <span className="tabular text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                      {item.dial}
                    </span>
                    {active ? <Check size={13} style={{ color: 'var(--brand-to)' }} /> : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** 登录页右上角语言切换（默认语言在 LanguageProvider 中按浏览器语言初始化） */
function LanguageSwitcher() {
  const { language, setLanguage, t } = useI18n();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const current = LANGUAGES.find((item) => item.code === language) ?? LANGUAGES[0];

  useEffect(() => {
    if (!open) return;
    const onDocClick = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <div className="absolute right-4 top-4 z-30 sm:right-6 sm:top-6" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t('切换语言')}
        className="flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[12px] transition-colors"
        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)', background: 'var(--bg-panel)' }}
      >
        <Globe2 size={14} />
        <span>{current.nativeLabel}</span>
        <ChevronDown size={12} style={{ color: 'var(--text-tertiary)' }} />
      </button>
      {open ? (
        <div
          className="absolute right-0 top-[calc(100%+6px)] z-30 max-h-[300px] w-[176px] overflow-y-auto rounded-xl border py-1"
          style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-subtle)', boxShadow: 'var(--shadow-float)' }}
        >
          {LANGUAGES.map((item) => {
            const active = item.code === language;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => {
                  setLanguage(item.code);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-start text-[12.5px] transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
              >
                <span>{item.nativeLabel}</span>
                {active ? <Check size={13} style={{ color: 'var(--brand-to)' }} /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { token, login } = useAuth();
  const { language, t } = useI18n();

  const [mode, setMode] = useState<Mode>('login');
  const [channel, setChannel] = useState<Channel>('phone');
  const [country, setCountry] = useState<DialCountry>(
    () => DIAL_COUNTRIES.find((item) => item.iso === 'CN') ?? DIAL_COUNTRIES[0],
  );
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [stage, setStage] = useState<RegisterStage>('verify');
  const [pendingAuth, setPendingAuth] = useState<{ token: string; userInfo: WebUser } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sending, setSending] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const redirectTo = (location.state as { from?: string } | null)?.from || '/';

  // 密码规则分点展示（与 APP 端设置密码页一致，实时标记是否满足）
  const passwordChecks = useMemo(
    () => [
      { label: t('密码至少8个字符'), passed: password.length >= 8 },
      { label: t('字母、数字或标点至少包含2种'), passed: PASSWORD_PATTERN.test(password) },
      { label: t('两次输入的新密码需要一致'), passed: Boolean(password) && password === confirmPassword },
    ],
    [password, confirmPassword, t],
  );

  useEffect(() => {
    // 登录分类下才自动跳转；注册流程由各步骤显式导航
    if (token && mode === 'login') navigate(redirectTo, { replace: true });
  }, [token, mode, navigate, redirectTo]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((prev) => prev - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setStage('verify');
    setPendingAuth(null);
    setPassword('');
    setConfirmPassword('');
    setCode('');
    setError('');
    setNotice('');
  };

  const switchChannel = (next: Channel) => {
    setChannel(next);
    setCode('');
    setError('');
    setNotice('');
  };

  const validateAccount = (): boolean => {
    if (channel === 'phone') {
      if (!/^\d{6,15}$/.test(phone.trim())) {
        setError(t('请输入正确的手机号'));
        return false;
      }
      return true;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t('请输入正确的邮箱地址'));
      return false;
    }
    return true;
  };

  const sendCode = async () => {
    setError('');
    setNotice('');
    if (!validateAccount()) return;
    setSending(true);
    try {
      if (channel === 'phone') {
        await apiClient.post('/auth/send-sms', {
          phone: phone.trim(),
          phoneCode: country.dial,
          scene: 'register',
        });
      } else {
        await apiClient.post('/auth/send-email', { email: email.trim(), scene: 'register' });
      }
      setNotice(t('验证码已发送，请注意查收'));
      setCountdown(60);
    } catch (err) {
      setError(extractMessage(err, t('验证码发送失败，请稍后重试')));
    } finally {
      setSending(false);
    }
  };

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!validateAccount()) return;
    if (!password) {
      setError(t('请输入登录密码'));
      return;
    }
    setSubmitting(true);
    try {
      const response =
        channel === 'phone'
          ? await apiClient.post('/auth/phone-password-login', { phone: phone.trim(), password })
          : await apiClient.post('/auth/email-password-login', { email: email.trim(), password });
      const data = extractData<{ token: string; userInfo: WebUser }>(response);
      if (!data?.token || !data?.userInfo) {
        setError(t('登录失败，请稍后重试'));
        return;
      }
      login(data.token, data.userInfo);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(extractMessage(err, t('登录失败，请检查账号信息')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!validateAccount()) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setError(t('请输入 6 位验证码'));
      return;
    }
    setSubmitting(true);
    try {
      const response =
        channel === 'phone'
          ? await apiClient.post('/auth/sms-login', {
              phone: phone.trim(),
              code: code.trim(),
              phoneCode: country.dial,
              language: toApiLanguage(language),
            })
          : await apiClient.post('/auth/email-login', {
              email: email.trim(),
              code: code.trim(),
              language: toApiLanguage(language),
            });
      const data = extractData<{ token: string; userInfo: WebUser }>(response);
      if (!data?.token || !data?.userInfo) {
        setError(t('注册失败，请稍后重试'));
        return;
      }

      // 已注册且已设置密码：验证码校验通过后直接登录
      if (!data.userInfo.requiresPasswordSetup) {
        login(data.token, data.userInfo);
        navigate(redirectTo, { replace: true });
        return;
      }

      // 新用户（或未设置密码）：进入设置密码步骤，随后完善国籍等开户资料
      setPendingAuth(data);
      setStage('password');
      setPassword('');
      setConfirmPassword('');
      setNotice('');
    } catch (err) {
      setError(extractMessage(err, t('注册失败，请检查验证码')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupPassword = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!pendingAuth) return;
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
      await apiClient.put(
        '/user/password/setup',
        { password },
        { headers: { Authorization: `Bearer ${pendingAuth.token}` } },
      );
      login(pendingAuth.token, {
        ...pendingAuth.userInfo,
        hasPassword: true,
        requiresPasswordSetup: false,
      });
      // 新用户后续：国籍、开户资料等流程复用 Web 现有开户页
      navigate('/account-open', { replace: true });
    } catch (err) {
      setError(extractMessage(err, t('密码设置失败，请稍后重试')));
    } finally {
      setSubmitting(false);
    }
  };

  const accountLabel = channel === 'phone' ? `${country.dial} ${phone}` : email;

  return (
    <div className="relative flex min-h-screen" style={{ background: 'var(--bg-base)' }}>
      <LanguageSwitcher />

      <div className="relative hidden flex-1 overflow-hidden lg:flex">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(900px 520px at 18% 12%, rgba(108,72,245,0.30), transparent 62%), radial-gradient(700px 480px at 88% 82%, rgba(139,92,246,0.18), transparent 60%)',
          }}
        />
        <div className="relative z-10 flex w-full flex-col justify-between p-12 xl:p-16">
          <div className="flex items-center gap-3">
            <img
              src="/brand-icon.png"
              alt="JPM Trading"
              className="h-10 w-10 rounded-xl object-cover"
            />
            <div>
              <p className="text-[16px] font-semibold">JPM Trading</p>
              <p className="text-[11px] tracking-[0.2em]" style={{ color: 'var(--text-tertiary)' }}>
                {t('跟上我，去投资全世界')}
              </p>
            </div>
          </div>

          <div className="max-w-[480px]">
            <h1 className="text-[40px] font-semibold leading-[1.18] tracking-tight">
              {t('专业级交易终端')}
              <br />
              {t('一个屏幕掌握全部')}
            </h1>
            <p className="mt-4 max-w-[400px] text-[14px] leading-6" style={{ color: 'var(--text-secondary)' }}>
              {t('覆盖外汇、贵金属、指数与数字资产的全球交易平台，实时行情、专业图表与极速撮合，一个账户完成从看盘决策到交易的全流程。')}
            </p>
            <div className="mt-10 flex gap-8">
              {[
                { icon: TrendingUp, label: t('实时行情'), value: '100+' },
                { icon: ShieldCheck, label: t('资金安全'), value: 'SSL' },
                { icon: ArrowRight, label: t('极速出入金'), value: '24/7' },
              ].map((item) => (
                <div key={item.label}>
                  <item.icon size={18} style={{ color: 'var(--brand-to)' }} />
                  <p className="mt-2 text-[18px] font-semibold">{item.value}</p>
                  <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                    {item.label}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
            {t('交易有风险，入市需谨慎。衍生品交易可能导致本金损失。')}
          </p>
        </div>
      </div>

      <div
        className="flex w-full items-center justify-center px-5 py-10 lg:w-[520px] lg:shrink-0 lg:border-s"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="w-full max-w-[360px]">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <img
              src="/brand-icon.png"
              alt="JPM Trading"
              className="h-10 w-10 rounded-xl object-cover"
            />
            <div>
              <p className="text-[16px] font-semibold">JPM Trading</p>
              <p className="text-[11px] tracking-[0.2em]" style={{ color: 'var(--text-tertiary)' }}>
                {t('跟上我，去投资全世界')}
              </p>
            </div>
          </div>

          {stage === 'password' ? (
            <>
              <h2 className="text-[24px] font-semibold">{t('设置登录密码')}</h2>
              <p className="mt-1.5 text-[13px]" style={{ color: 'var(--text-tertiary)' }}>
                {t('为保障账户安全，请设置登录密码')}
              </p>
              <p className="mt-3 rounded-lg px-3 py-2 text-[12px]" style={{ background: 'var(--bg-panel-2)', color: 'var(--text-secondary)' }}>
                {accountLabel}
              </p>

              <form className="mt-5 space-y-3.5" onSubmit={handleSetupPassword}>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-tertiary)' }} />
                  <input
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    type="password"
                    autoComplete="new-password"
                    placeholder={t('登录密码')}
                    className="h-11 w-full rounded-xl border bg-transparent ps-10 pe-3.5 text-[13px] outline-none transition-colors focus:border-[var(--brand-to)]"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                  />
                </div>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-tertiary)' }} />
                  <input
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    type="password"
                    autoComplete="new-password"
                    placeholder={t('确认密码')}
                    className="h-11 w-full rounded-xl border bg-transparent ps-10 pe-3.5 text-[13px] outline-none transition-colors focus:border-[var(--brand-to)]"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                  />
                </div>
                <div className="space-y-1.5 text-[11.5px] leading-5" style={{ color: 'var(--text-tertiary)' }}>
                  {passwordChecks.map((item) => (
                    <div key={item.label} className="flex items-start gap-2">
                      <span
                        className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ background: item.passed ? 'var(--brand-to)' : 'var(--border-strong)' }}
                      />
                      <span style={item.passed ? { color: 'var(--text-secondary)' } : undefined}>{item.label}</span>
                    </div>
                  ))}
                </div>

                {error ? (
                  <p className="rounded-lg px-3 py-2 text-[12px]" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--down)' }}>
                    {error}
                  </p>
                ) : null}

                <button type="submit" disabled={submitting} className="btn-primary flex h-11 w-full items-center justify-center gap-2 text-[13px]">
                  {submitting ? <Loader2 size={16} className="animate-spin" /> : null}
                  {submitting ? t('提交中…') : t('完成注册')}
                </button>
              </form>
            </>
          ) : (
            <>
              <h2 className="text-[24px] font-semibold">{mode === 'login' ? t('欢迎回来') : t('创建账户')}</h2>
              <p className="mt-1.5 text-[13px]" style={{ color: 'var(--text-tertiary)' }}>
                {mode === 'login'
                  ? t('大屏多窗口盯盘、专业图表与快捷键下单，让行情分析与交易执行一屏完成。')
                  : t('注册领500.00美元新人礼包')}
              </p>

              {/* 登录 / 注册 一级分类 */}
              <div className="mt-7 grid grid-cols-2 gap-1 rounded-xl p-1" style={{ background: 'var(--bg-panel-2)' }}>
                {(['login', 'register'] as Mode[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => switchMode(item)}
                    className="flex h-9 items-center justify-center rounded-lg text-[13px] font-semibold transition-colors"
                    style={{
                      background: mode === item ? 'var(--bg-panel)' : 'transparent',
                      color: mode === item ? 'var(--text-primary)' : 'var(--text-tertiary)',
                    }}
                  >
                    {item === 'login' ? t('登录') : t('注册')}
                  </button>
                ))}
              </div>

              {/* 手机号 / 邮箱 二级切换 */}
              <div className="mt-3 flex gap-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                {(['phone', 'email'] as Channel[]).map((item) => {
                  const active = channel === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => switchChannel(item)}
                      className="relative flex items-center gap-1.5 pb-2 text-[12.5px] font-medium transition-colors"
                      style={{ color: active ? 'var(--text-primary)' : 'var(--text-tertiary)' }}
                    >
                      {item === 'phone' ? <Phone size={13} /> : <Mail size={13} />}
                      {item === 'phone' ? t('手机号') : t('邮箱')}
                      {active ? (
                        <span
                          className="absolute inset-x-0 -bottom-px h-[2px] rounded-full"
                          style={{ background: 'var(--brand-to)' }}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <form className="mt-5 space-y-3.5" onSubmit={mode === 'login' ? handleLogin : handleRegister}>
                {channel === 'phone' ? (
                  <div className="flex gap-2">
                    <DialPicker value={country} onChange={setCountry} />
                    <input
                      value={phone}
                      onChange={(event) => setPhone(event.target.value.replace(/\D/g, '').slice(0, 15))}
                      inputMode="numeric"
                      autoComplete="tel"
                      placeholder={t('请输入手机号')}
                      className="h-11 flex-1 rounded-xl border bg-transparent px-3.5 text-[13px] outline-none transition-colors focus:border-[var(--brand-to)]"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                    />
                  </div>
                ) : (
                  <div className="relative">
                    <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-tertiary)' }} />
                    <input
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      type="email"
                      autoComplete="email"
                      placeholder={t('邮箱地址')}
                      className="h-11 w-full rounded-xl border bg-transparent ps-10 pe-3.5 text-[13px] outline-none transition-colors focus:border-[var(--brand-to)]"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                    />
                  </div>
                )}

                {mode === 'login' ? (
                  <div className="relative">
                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-tertiary)' }} />
                    <input
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      type="password"
                      autoComplete="current-password"
                      placeholder={t('登录密码')}
                      className="h-11 w-full rounded-xl border bg-transparent ps-10 pe-3.5 text-[13px] outline-none transition-colors focus:border-[var(--brand-to)]"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                    />
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      value={code}
                      onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder={t('6 位验证码')}
                      className="h-11 flex-1 rounded-xl border bg-transparent px-3.5 text-[13px] outline-none transition-colors focus:border-[var(--brand-to)]"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                    />
                    <button
                      type="button"
                      onClick={() => void sendCode()}
                      disabled={sending || countdown > 0}
                      className="btn-ghost h-11 w-[110px] text-[12px] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {sending ? t('发送中…') : countdown > 0 ? t('{n}s 后重发', { n: countdown }) : t('获取验证码')}
                    </button>
                  </div>
                )}

                {error ? (
                  <p className="rounded-lg px-3 py-2 text-[12px]" style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--down)' }}>
                    {error}
                  </p>
                ) : null}
                {notice ? (
                  <p className="rounded-lg px-3 py-2 text-[12px]" style={{ background: 'rgba(34,197,94,0.1)', color: 'var(--up)' }}>
                    {notice}
                  </p>
                ) : null}

                <button type="submit" disabled={submitting} className="btn-primary flex h-11 w-full items-center justify-center gap-2 text-[13px]">
                  {submitting ? <Loader2 size={16} className="animate-spin" /> : null}
                  {mode === 'login'
                    ? submitting
                      ? t('登录中…')
                      : t('登录')
                    : submitting
                      ? t('处理中…')
                      : t('注册并登录')}
                </button>
              </form>

              <p className="mt-6 text-center text-[11.5px] leading-5" style={{ color: 'var(--text-tertiary)' }}>
                {t('登录即表示同意')}
                <a
                  href="http://localhost:3200/zh-Hans/terms"
                  target="_blank"
                  rel="noreferrer"
                  className="underline-offset-2 transition-opacity hover:underline hover:opacity-80"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('《服务协议》')}
                </a>
                {t('与')}
                <a
                  href="http://localhost:3200/zh-Hans/privacy"
                  target="_blank"
                  rel="noreferrer"
                  className="underline-offset-2 transition-opacity hover:underline hover:opacity-80"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('《隐私政策》')}
                </a>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

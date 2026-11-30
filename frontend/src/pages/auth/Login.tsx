import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Eye, EyeOff, Globe, Mail, Search, Smartphone, X as XIcon } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiClient, extractData, extractMessage } from '../../utils/api';
import { track } from '../../utils/track';
import { isNetworkError, withRetry } from '../../utils/network';
import { prefetchMarketFirstScreen } from '../../services/warmup';
import { ensureAutoLanguage } from '../../utils/autoLanguage';
import { appLanguages, changeAppLanguage, getCurrentLanguage, normalizeArabicDigits, reconcileAccountLanguage, tx, type AppLanguage } from '../../i18n/text';
// 登录页区号：静态全量国家列表（与后台「开户国家配置」解耦——后台关闭某国开户支持不影响该国老用户登录/注册）
import { COUNTRIES, localizedCountryName, type Country } from '../account-open/countries';
import { isValidLocalPhone } from '../../utils/phoneValidation';
import { CountryFlagBadge } from '../../components/CountryFlagBadge';
import { EmailDomainField } from '../../components/EmailDomainField';
import { AwardMarquee } from '../account-open/AwardBanner';
// 三方登录品牌 logo（内联 SVG，颜色随官方品牌）
function XLogo() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" /></svg>;
}
function GoogleLogo() {
  return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.52 12.273c0-.851-.076-1.67-.218-2.455H12v4.642h6.458a5.52 5.52 0 0 1-2.394 3.622v3.011h3.878c2.269-2.089 3.578-5.166 3.578-8.82Z" /><path fill="#34A853" d="M12 24c3.24 0 5.956-1.075 7.942-2.907l-3.878-3.011c-1.075.72-2.45 1.145-4.064 1.145-3.125 0-5.771-2.111-6.715-4.948H1.276v3.11A11.995 11.995 0 0 0 12 24Z" /><path fill="#FBBC05" d="M5.285 14.28A7.213 7.213 0 0 1 4.909 12c0-.79.136-1.56.376-2.28V6.611H1.276A11.995 11.995 0 0 0 0 12c0 1.936.464 3.769 1.276 5.389l4.009-3.11Z" /><path fill="#EA4335" d="M12 4.773c1.762 0 3.344.606 4.587 1.794l3.442-3.442C17.951 1.19 15.235 0 12 0 7.31 0 3.258 2.69 1.276 6.611l4.009 3.11C6.229 6.883 8.875 4.772 12 4.772Z" /></svg>;
}
function FacebookLogo() {
  return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="#1877F2" d="M24 12.073C24 5.404 18.627 0 12 0S0 5.404 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047v-2.66c0-3.025 1.792-4.697 4.533-4.697 1.313 0 2.686.236 2.686.236v2.971H15.83c-1.491 0-1.956.931-1.956 1.886v2.264h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073Z" /></svg>;
}

/** 设备ID：本地持久化 UUID，用于安全页登录日志关联设备（同设备多次登录保持一致） */
const getDeviceId = (): string => {
  try {
    const KEY = "jp_device_id";
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto?.randomUUID?.() ?? `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(KEY, id);
    }
    return id.slice(0, 120);
  } catch {
    return "unknown";
  }
};
type LoginStep = 'phone' | 'password' | 'sms' | 'email' | 'emailCode' | 'emailPassword';
/** OAuth 后端地址：Google/Facebook 授权需整页跳转到后端路由（回调再重定向回前端承接页） */
const BACKEND_ORIGIN = import.meta.env.VITE_API_URL || 'http://localhost:3000';
interface CheckPhoneLoginMethodResult {
  phone: string;
  userExists: boolean;
  hasPassword: boolean;
  loginMethod: 'password' | 'sms';
}
interface CheckEmailLoginMethodResult {
  email: string;
  userExists: boolean;
  hasPassword: boolean;
  loginMethod: 'password' | 'sms';
}
/** 手机号格式按所选区号对应国家/地区规则校验（工具内含通用兜底） */
function maskPhone(phone: string) {
  if (phone.length !== 11) {
    return phone;
  }
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

/** 账户禁用原因标识 → 中文规范文案（作为 i18n key，经 tx() 按用户语言翻译；未命中回退服务端中文文案） */
const DISABLE_REASON_KEY_TEXT: Record<string, string> = {
  abnormal_trading: '异常交易行为',
  money_laundering_risk: '洗钱风险',
  multi_account_fraud: '多账户作弊',
  kyc_refusal: '拒绝配合身份验证',
  account_theft_risk: '账户被盗风险',
  bonus_abuse: '赠金滥用/恶意套利',
  terms_violation: '违反平台规则',
  complaint_freeze: '客诉调查冻结',
  other: '其他',
};

/** 登录报错文案：禁用账户优先按服务端 reasonKey 多语言翻译，未命中回退服务端 reason/通用文案 */
function loginErrorText(data: any, fallback: string): string {
  const reasonKey = data?.reasonKey;
  if (reasonKey && DISABLE_REASON_KEY_TEXT[reasonKey]) {
    return tx('账号已被禁用，原因：{{reason}}', { reason: tx(DISABLE_REASON_KEY_TEXT[reasonKey]) });
  }
  return extractMessage(data, fallback);
}
function ScreenShell({
  title,
  subtitle,
  onBack,
  topExtra,
  topRight,
  children,
  footer
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  topExtra?: React.ReactNode;
  topRight?: React.ReactNode;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return <div className="min-h-screen bg-[#09090b] text-white">
      <div className="relative mx-auto min-h-screen w-full max-w-md overflow-hidden bg-[#09090b] px-5 pb-32 pt-6">
        <div className="pointer-events-none absolute start-1/2 top-0 h-56 w-56 -translate-x-1/2 rtl:translate-x-1/2 rounded-full bg-[#6c48f5]/18 blur-[90px]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-white/[0.02] to-transparent" />
        <div className="relative mt-1 flex items-center justify-between">
          <button type="button" onClick={onBack} className="flex h-10 w-10 items-center justify-center rounded-full text-white/80 transition hover:bg-white/[0.06]">
            <ArrowLeft className="rtl:rotate-180 h-5 w-5"  />
          </button>
          {topRight}
        </div>

        {topExtra && <div className="relative mt-5">{topExtra}</div>}

        <div className="relative mt-8">
          <h1 className="text-[28px] font-semibold leading-[1.2] tracking-[-0.03em] text-white">
            {title}
          </h1>
          {subtitle && <p className="mt-4 text-[14px] leading-6 text-white/55">{subtitle}</p>}
        </div>

        <div className="relative mt-10">{children}</div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[#09090b] via-[#09090b] to-transparent">
        <div className="mx-auto w-full max-w-md px-5 pb-6 pt-4">{footer}</div>
      </div>
    </div>;
}
export function Login() {
  const navigate = useNavigate();
  const {
    login,
    user
  } = useAuth();
  const hiddenCodeInputRef = useRef<HTMLInputElement | null>(null);
  const [step, setStep] = useState<LoginStep>('phone');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [emailCountdown, setEmailCountdown] = useState(0);
  const [sendingEmailCode, setSendingEmailCode] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  /** 登录页手机号区号：静态全量国家列表，默认越南（产品主市场），IP 定位自动匹配覆盖 */
  const [selectedCountry, setSelectedCountry] = useState<Country>(
    () => COUNTRIES.find(item => item.code === 'VN') ?? COUNTRIES[0],
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  /** 区号选择搜索词：按国家名称（中/越/英）或区号过滤 */
  const [countrySearch, setCountrySearch] = useState('');
  /** 多语言切换：顶部右侧入口 + 底部弹层；currentLang 变化触发整页按新语言重渲染 */
  const [langSheetOpen, setLangSheetOpen] = useState(false);
  const [currentLang, setCurrentLang] = useState<AppLanguage>(getCurrentLanguage());
  useEffect(() => {
    // 直接落到登录页（未经过 splash 自动检测）时补一次按 IP 自动选语言
    void ensureAutoLanguage();
  }, []);
  useEffect(() => {
    const hasSeenSplash = localStorage.getItem('hasSeenSplash');
    if (!hasSeenSplash) {
      navigate('/splash', {
        replace: true
      });
    }
  }, [navigate]);
  useEffect(() => {
    let cancelled = false;
    // IP 定位自动匹配默认区号：后端按请求公网 IP 解析国家，命中静态国家列表则覆盖默认值
    // （静态列表不依赖后台开户配置，开户被关闭的国家仍可匹配用于登录）
    (async () => {
      try {
        const response = await apiClient.get('/api/config/countries/detect');
        const detected = extractData<{ countryCode: string | null; dialCode: string | null }>(response);
        const matched = detected?.countryCode
          ? COUNTRIES.find(item => item.code === detected.countryCode)
          : null;
        if (!cancelled && matched) {
          setSelectedCountry(matched);
        }
      } catch {
        // IP 定位失败（后端不可用/内网 IP）：保留默认区号
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (user) {
      navigate('/', {
        replace: true
      });
    }
  }, [navigate, user]);
  // login_page_view：登录页曝光（转化漏斗第一级）
  useEffect(() => {
    track('login_page_view', { entry: 'direct' });
  }, []);
  useEffect(() => {
    if (countdown <= 0) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setCountdown(value => value - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);
  useEffect(() => {
    if (emailCountdown <= 0) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setEmailCountdown(value => value - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [emailCountdown]);
  const isPhoneValid = useMemo(
    () => isValidLocalPhone(selectedCountry.code, phone),
    [phone, selectedCountry],
  );
  /** 区号选择过滤列表：本地化国家名（当前语言）+ 中/越/英静态名 + 区号匹配 */
  const filteredCountries = useMemo(() => {
    const kw = countrySearch.trim().toLowerCase();
    if (!kw) return COUNTRIES;
    const dialKw = kw.replace(/^\+/, '');
    return COUNTRIES.filter(item =>
      localizedCountryName(item, currentLang).toLowerCase().includes(kw)
      || item.zh.toLowerCase().includes(kw)
      || item.vi.toLowerCase().includes(kw)
      || item.en.toLowerCase().includes(kw)
      || item.dial.replace('+', '').includes(dialKw),
    );
  }, [countrySearch, currentLang]);
  const isEmailValid = useMemo(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()), [email]);
  const maskedPhone = useMemo(() => maskPhone(phone), [phone]);
  /** 登录成功后统一处理：账号语言与本地语言一致化（用户手动选择优先，详见 reconcileAccountLanguage），再按需进入设密码页 */
  const completeLogin = (loginData: { token: string; userInfo: Parameters<typeof login>[1] & { language?: string } }) => {
    login(loginData.token, loginData.userInfo);
    // P1 登录 → 行情页预取：token 已同步写入，预取行情首屏数据与页面 chunk（失败静默）
    prefetchMarketFirstScreen();
    if (loginData.userInfo?.language) {
      void reconcileAccountLanguage(loginData.userInfo.language);
    }
    navigate(loginData.userInfo?.requiresPasswordSetup ? '/setup-password' : '/', {
      replace: true,
    });
  };
  const goToStep = (nextStep: LoginStep) => {
    setError('');
    setStep(nextStep);
    if (nextStep !== 'password' && nextStep !== 'emailPassword') {
      setPassword('');
      setShowPassword(false);
    }
    if (nextStep !== 'sms') {
      setCode('');
      setCountdown(0);
    }
  };
  const sendSmsCode = async () => {
    if (!isPhoneValid) {
      setError(tx("请输入正确的手机号"));
      return false;
    }
    if (countdown > 0) {
      return true;
    }
    try {
      setSendingCode(true);
      setError('');
      const response = await withRetry(() => apiClient.post('/auth/send-sms', {
        phone,
        // 显式携带所选国际区号：后端按区号精确校验，本地号不含区号无法前缀推断
        phoneCode: selectedCountry.dial
      }));
      // verify_code_send：验证码发送结果（通道质量监控）
      track('verify_code_send', { method: 'sms', success: true, error_type: '' });
      const smsData = extractData<{
        code?: string | number;
      }>(response);
      if (import.meta.env.DEV && smsData?.code) {
        console.log(tx("验证码:"), smsData.code);
        alert(tx('验证码开发提示', { code: smsData.code }));
      }
      setCountdown(58);
      return true;
    } catch (err: any) {
      track('verify_code_send', { method: 'sms', success: false, error_type: String(err?.response?.status ?? 'network') });
      setError(extractMessage(err.response?.data, tx("发送验证码失败")));
      return false;
    } finally {
      setSendingCode(false);
    }
  };
  // 输入手机号时清除上一次的错误提示，避免误导
  const handlePhoneChange = (value: string) => {
    // 阿拉伯-印度数字（٠-٩）先归一化为 Western digits，再过滤非数字
    setPhone(normalizeArabicDigits(value).replace(/\D/g, '').slice(0, 15));
    if (error) {
      setError('');
    }
  };
  const handlePhoneContinue = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!isPhoneValid) {
      setError(tx("请输入正确的手机号"));
      return;
    }
    try {
      setSubmitting(true);
      const response = await withRetry(() => apiClient.post('/auth/check-phone-login-method', {
        phone
      }));
      const result = extractData<CheckPhoneLoginMethodResult>(response);
      if (!result) {
        setError(tx("登录方式识别失败，请稍后重试"));
        return;
      }
      if (result.loginMethod === 'password') {
        goToStep('password');
        return;
      }
      const sent = await sendSmsCode();
      if (sent) {
        setStep('sms');
        setError('');
        window.setTimeout(() => hiddenCodeInputRef.current?.focus(), 0);
      }
    } catch (err: any) {
      // 网络层失败（请求超时/断网/代理中断）拿不到服务端错误体，提示网络问题
      // 而非笼统的「识别失败」；判定逻辑统一走 utils/network.isNetworkError
      if (isNetworkError(err)) {
        console.error('[login] 识别登录方式请求失败(网络):', err);
        setError(tx("网络异常，请检查网络后重试"));
        return;
      }
      console.error('[login] 识别登录方式请求失败:', err);
      setError(extractMessage(err.response?.data, tx("登录方式识别失败")));
    } finally {
      setSubmitting(false);
    }
  };
  const handlePasswordLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!password.trim()) {
      setError(tx("请输入登录密码"));
      return;
    }
    try {
      setSubmitting(true);
      const response = await withRetry(() => apiClient.post('/auth/phone-password-login', {
        phone,
        password,
        deviceId: getDeviceId(),
      }));
      const loginData = extractData(response);
      if (loginData?.token && loginData?.userInfo) {
        completeLogin(loginData);
        return;
      }
      setError(tx("登录失败，请重试"));
    } catch (err: any) {
      // 网络层失败（超时/断网）展示网络问题提示，避免把 axios 原文（timeout of 10000ms exceeded）透给用户
      if (isNetworkError(err)) {
        console.error('[login] 密码登录请求失败(网络):', err);
        setError(tx("网络异常，请检查网络后重试"));
        return;
      }
      // 禁用账户优先按服务端 reasonKey 多语言展示禁用原因
      setError(loginErrorText(err.response?.data, err.message || tx("登录失败")));
    } finally {
      setSubmitting(false);
    }
  };
  const handleSmsLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!code || code.length !== 6) {
      setError(tx("请输入6位验证码"));
      return;
    }
    try {
      setSubmitting(true);
      // 注册渠道 phone；language 随注册上报（仅首次注册写入账号）
      const response = await withRetry(() => apiClient.post('/auth/sms-login', {
        phone,
        code,
        // 注册门禁：手机号所属国家校验按登录页所选区号精确匹配
        phoneCode: selectedCountry.dial,
        language: getCurrentLanguage(),
        deviceId: getDeviceId(),
      }));
      const loginData = extractData(response);
      if (loginData?.token && loginData?.userInfo) {
        completeLogin(loginData);
        return;
      }
      setError(tx("登录失败，请重试"));
    } catch (err: any) {
      // 网络层失败（超时/断网）展示网络问题提示，避免把 axios 原文透给用户
      if (isNetworkError(err)) {
        console.error('[login] 短信登录请求失败(网络):', err);
        setError(tx("网络异常，请检查网络后重试"));
        return;
      }
      // 禁用账户优先按服务端 reasonKey 多语言展示禁用原因
      setError(loginErrorText(err.response?.data, err.message || tx("登录失败")));
    } finally {
      setSubmitting(false);
    }
  };
  /** 发送邮箱验证码（/auth/send-email） */
  const sendEmailCode = async () => {
    if (!isEmailValid) {
      setError(tx("请输入正确的邮箱地址"));
      return false;
    }
    if (emailCountdown > 0) {
      return true;
    }
    try {
      setSendingEmailCode(true);
      setError('');
      const response = await withRetry(() => apiClient.post('/auth/send-email', {
        email: email.trim()
      }));
      // verify_code_send：验证码发送结果（通道质量监控）
      track('verify_code_send', { method: 'email', success: true, error_type: '' });
      const emailData = extractData<{
        code?: string | number;
      }>(response);
      if (import.meta.env.DEV && emailData?.code) {
        console.log(tx("验证码:"), emailData.code);
        alert(tx('验证码开发提示', { code: emailData.code }));
      }
      setEmailCountdown(58);
      return true;
    } catch (err: any) {
      track('verify_code_send', { method: 'email', success: false, error_type: String(err?.response?.status ?? 'network') });
      setError(extractMessage(err.response?.data, tx("发送验证码失败")));
      return false;
    } finally {
      setSendingEmailCode(false);
    }
  };
  const handleEmailContinue = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!isEmailValid) {
      setError(tx("请输入正确的邮箱地址"));
      return;
    }
    try {
      setSubmitting(true);
      const response = await withRetry(() => apiClient.post('/auth/check-email-login-method', {
        email: email.trim(),
      }));
      const result = extractData<CheckEmailLoginMethodResult>(response);
      if (!result) {
        setError(tx("登录方式识别失败，请稍后重试"));
        return;
      }
      // 已设置密码：走密码登录；未注册/未设密码：走验证码登录
      if (result.loginMethod === 'password') {
        goToStep('emailPassword');
        return;
      }
      const sent = await sendEmailCode();
      if (sent) {
        setStep('emailCode');
        setError('');
      }
    } catch (err: any) {
      if (isNetworkError(err)) {
        console.error('[login] 识别邮箱登录方式请求失败(网络):', err);
        setError(tx("网络异常，请检查网络后重试"));
        return;
      }
      console.error('[login] 识别邮箱登录方式请求失败:', err);
      setError(extractMessage(err.response?.data, tx("登录方式识别失败")));
    } finally {
      setSubmitting(false);
    }
  };
  const handleEmailPasswordLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!password.trim()) {
      setError(tx("请输入登录密码"));
      return;
    }
    try {
      setSubmitting(true);
      const response = await withRetry(() => apiClient.post('/auth/email-password-login', {
        email: email.trim(),
        password,
        deviceId: getDeviceId(),
      }));
      const loginData = extractData(response);
      if (loginData?.token && loginData?.userInfo) {
        completeLogin(loginData);
        return;
      }
      setError(tx("登录失败，请重试"));
    } catch (err: any) {
      if (isNetworkError(err)) {
        console.error('[login] 邮箱密码登录请求失败(网络):', err);
        setError(tx("网络异常，请检查网络后重试"));
        return;
      }
      setError(loginErrorText(err.response?.data, err.message || tx("登录失败")));
    } finally {
      setSubmitting(false);
    }
  };
  const handleEmailLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (!emailCode || emailCode.length !== 6) {
      setError(tx("请输入6位验证码"));
      return;
    }
    try {
      setSubmitting(true);
      // 注册渠道 email；language 随注册上报（仅首次注册写入账号）
      const response = await withRetry(() => apiClient.post('/auth/email-login', {
        email: email.trim(),
        code: emailCode,
        language: getCurrentLanguage(),
        deviceId: getDeviceId(),
      }));
      const loginData = extractData(response);
      if (loginData?.token && loginData?.userInfo) {
        completeLogin(loginData);
        return;
      }
      setError(tx("登录失败，请重试"));
    } catch (err: any) {
      // 网络层失败（超时/断网）展示网络问题提示，避免把 axios 原文透给用户
      if (isNetworkError(err)) {
        console.error('[login] 邮箱登录请求失败(网络):', err);
        setError(tx("网络异常，请检查网络后重试"));
        return;
      }
      // 禁用账户优先按服务端 reasonKey 多语言展示禁用原因
      setError(loginErrorText(err.response?.data, err.message || tx("登录失败")));
    } finally {
      setSubmitting(false);
    }
  };
  /** Google/Facebook OAuth：整页跳转后端授权路由，回调携带 token 回前端承接页 */
  const handleOAuth = (provider: 'google' | 'facebook') => {
    window.location.href = `${BACKEND_ORIGIN}/auth/${provider}`;
  };
  const handleBack = () => {
    if (step === 'phone') {
      navigate('/splash');
      return;
    }
    if (step === 'email') {
      goToStep('phone');
      return;
    }
    if (step === 'emailCode') {
      goToStep('email');
      return;
    }
    if (step === 'emailPassword') {
      goToStep('email');
      return;
    }
    goToStep('phone');
  };
  const handleUseSmsInstead = async () => {
    const sent = await sendSmsCode();
    if (sent) {
      setStep('sms');
      setError('');
      window.setTimeout(() => hiddenCodeInputRef.current?.focus(), 0);
    }
  };
  const handleUseEmailCodeInstead = async () => {
    const sent = await sendEmailCode();
    if (sent) {
      setStep('emailCode');
      setError('');
    }
  };
  const handleCodeChange = (value: string) => {
    setCode(normalizeArabicDigits(value).replace(/\D/g, '').slice(0, 6));
  };
  const primaryText = step === 'phone' ? submitting ? tx("识别中...") : tx("继续") : submitting ? tx("登录中...") : tx("继续");
  if (step === 'phone') {
    return <>
      <ScreenShell title={tx("一键注册登录")} subtitle={tx("注册领 500.00 美元新人礼包")} onBack={handleBack} topExtra={<AwardMarquee />} topRight={<button type="button" onClick={() => setLangSheetOpen(true)} className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#1e1e28] px-3 py-2 text-[13px] font-medium text-white shadow-[0_4px_10px_rgba(108,72,245,0.08)] transition active:scale-95">
            <Globe className="h-4 w-4" />
            {appLanguages.find(l => l.code === currentLang)?.nativeName ?? tx("切换语言")}
          </button>} footer={<button type="submit" form="phone-login-form" disabled={submitting} className="h-14 w-full rounded-[16px] bg-[linear-gradient(135deg,#6c48f5_0%,#8b5cf6_100%)] text-[18px] font-semibold text-white shadow-[0_14px_30px_rgba(108,72,245,0.36)] transition disabled:bg-none disabled:bg-[#26262d] disabled:shadow-none disabled:text-white/30">
            {primaryText}
          </button>}>
        <form id="phone-login-form" onSubmit={handlePhoneContinue}>
          <div className="flex items-center gap-8 text-[15px] font-medium text-white">
            <div className="flex items-center gap-2">
              <Smartphone className="h-5 w-5" />{tx("手机号")}</div>
            <button type="button" onClick={() => { track('login_method_selected', { method: 'email' }); goToStep('email'); }} className="flex items-center gap-2 text-white/55 transition active:text-white">
              <Mail className="h-5 w-5" />{tx("邮箱")}</button>
          </div>

          <div className="mt-6 rounded-[20px] border border-white/5 bg-[#14141c] px-3 py-3 shadow-[0_12px_24px_rgba(0,0,0,0.2)]">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setPickerOpen(true)} className="flex shrink-0 items-center gap-2 rounded-full bg-[#1e1e28] px-2.5 py-1.5 text-[14px] font-medium text-white shadow-[0_4px_10px_rgba(108,72,245,0.08)] transition active:scale-95">
                <CountryFlagBadge countryCode={selectedCountry.code} />
                {selectedCountry.dial}
              </button>
              <input type="tel" dir="ltr" inputMode="numeric" autoComplete="tel" value={phone} onChange={event => handlePhoneChange(event.target.value)} placeholder={tx("请输入手机号")} className="min-w-0 flex-1 bg-transparent text-[17px] font-medium text-white outline-none placeholder:text-white/25" maxLength={15} />
            </div>
          </div>

          {error && <div className="mt-4 rounded-[14px] border border-[#7f1d1d]/60 bg-[#2a1115] px-4 py-3 text-sm text-[#fca5a5]">
              {error}
            </div>}

          <div className="mt-44">
            <div className="flex items-center gap-4 text-[14px] text-white/35">
              <div className="h-px flex-1 bg-white/8" />
              <span>{tx("其他方式")}</span>
              <div className="h-px flex-1 bg-white/8" />
            </div>

            {/* 三方登录：X（暂未开放）/Google/Facebook 走后端 OAuth，按钮使用官方品牌 logo */}
            <div className="mt-8 flex items-center justify-center gap-7">
              <button
                key="x"
                type="button"
                disabled
                className="flex h-14 w-14 items-center justify-center rounded-full border border-white/8 bg-[#14141c] text-white/25 shadow-[0_8px_18px_rgba(0,0,0,0.18)]"
              >
                <XLogo />
              </button>
              <button
                key="google"
                type="button"
                onClick={() => handleOAuth('google')}
                className="flex h-14 w-14 items-center justify-center rounded-full border border-white/8 bg-[#14141c] shadow-[0_8px_18px_rgba(0,0,0,0.18)] transition active:scale-95 active:bg-[#181822]"
              >
                <GoogleLogo />
              </button>
              <button
                key="facebook"
                type="button"
                onClick={() => handleOAuth('facebook')}
                className="flex h-14 w-14 items-center justify-center rounded-full border border-white/8 bg-[#14141c] shadow-[0_8px_18px_rgba(0,0,0,0.18)] transition active:scale-95 active:bg-[#181822]"
              >
                <FacebookLogo />
              </button>
            </div>
          </div>
        </form>
      </ScreenShell>
      {/* 多语言切换底部弹层：默认按 IP 所在国家自动匹配，支持用户手动切换（切换后不再被自动覆盖） */}
      {langSheetOpen && <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={() => setLangSheetOpen(false)}>
          <div className="w-full max-w-md rounded-t-[20px] bg-[#14141c] p-5 pb-9 shadow-[0_-10px_40px_rgba(0,0,0,0.5)]" onClick={event => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-white">{tx("切换语言")}</h3>
              <button type="button" onClick={() => setLangSheetOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-full text-white/50 transition hover:bg-white/5">
                <XIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[60vh] space-y-2 overflow-y-auto">
              {appLanguages.map(lang => {
              const active = currentLang === lang.code;
              return <button key={lang.code} type="button" onClick={async () => {
                setLangSheetOpen(false);
                if (active) return;
                await changeAppLanguage(lang.code);
                setCurrentLang(lang.code);
              }} className={`flex w-full items-center justify-between rounded-[16px] border px-4 py-3.5 text-start text-[15px] transition active:bg-[#181822] ${active ? 'border-[#6c48f5]/50 bg-[#6c48f5]/12 text-white' : 'border-white/5 bg-[#181822] text-white/85'}`}>
                  <span>{lang.nativeName}</span>
                  {active && <Check className="h-4 w-4 shrink-0 text-[#a58dff]" />}
                </button>;
            })}
            </div>
          </div>
        </div>}
      {/* 区号选择抽屉：静态全量国家列表（与后台开户国家配置解耦，关闭开户不影响老用户登录），支持按名称/区号搜索 */}
      {pickerOpen && <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/60" onClick={() => setPickerOpen(false)}>
          <div className="w-full max-w-md rounded-t-[20px] bg-[#14141c] p-5 pb-8 shadow-[0_-10px_40px_rgba(0,0,0,0.5)]" onClick={event => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-white">{tx("选择国家/地区")}</h3>
              <button type="button" onClick={() => setPickerOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-full text-white/50 transition hover:bg-white/5">
                <XIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
              <input type="text" dir="auto" value={countrySearch} onChange={event => setCountrySearch(event.target.value)} placeholder={tx("搜索国家/地区")} className="w-full rounded-[14px] border border-white/5 bg-[#1e1e28] py-2.5 pl-10 pr-3 text-[14px] font-medium text-white outline-none placeholder:text-white/30" />
            </div>
            <div className="max-h-[50vh] overflow-y-auto">
              {filteredCountries.length === 0 ? (
                <div className="py-10 text-center text-[14px] text-white/45">{tx("未找到匹配的国家/地区")}</div>
              ) : filteredCountries.map(item => <button key={item.code} type="button" onClick={() => {
              setSelectedCountry(item);
              setCountrySearch('');
              setPickerOpen(false);
            }} className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-[15px] transition ${item.code === selectedCountry.code ? 'bg-[#2a263c] text-white' : 'text-white/70 hover:bg-white/5'}`}>
                  <span>{localizedCountryName(item, currentLang)}</span>
                  <span className="font-mono text-white/50">{item.dial}</span>
                </button>)}
            </div>
          </div>
        </div>}
    </>;
  }
  if (step === 'email') {
    return <ScreenShell title={tx("邮箱注册登录")} onBack={handleBack} footer={<button type="submit" form="email-login-form" disabled={!isEmailValid || sendingEmailCode || submitting} className="h-14 w-full rounded-[16px] bg-[linear-gradient(135deg,#6c48f5_0%,#8b5cf6_100%)] text-[18px] font-semibold text-white shadow-[0_14px_30px_rgba(108,72,245,0.36)] transition disabled:bg-none disabled:bg-[#26262d] disabled:shadow-none disabled:text-white/30">
            {submitting ? tx("识别中...") : sendingEmailCode ? tx("发送中...") : tx("继续")}
          </button>}>
        <form id="email-login-form" onSubmit={handleEmailContinue}>
          {/* 邮箱域名联想：输入名称后浮层展示主流邮箱后缀候选，点击直接补全完整地址 */}
          <div className="mt-5">
            <EmailDomainField
              value={email}
              onChange={value => setEmail(value.trim())}
              onDomainSelect={domain => track('email_domain_selected', { domain })}
              placeholder={tx("请输入邮箱地址")}
              maxLength={100}
              autoComplete="email"
              containerClassName="rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-4 shadow-[0_12px_24px_rgba(0,0,0,0.2)]"
              inputClassName="w-full bg-transparent text-[17px] font-medium text-white outline-none placeholder:text-white/25"
            />
          </div>

          {error && <div className="mt-4 rounded-[14px] border border-[#7f1d1d]/60 bg-[#2a1115] px-4 py-3 text-sm text-[#fca5a5]">
              {error}
            </div>}
        </form>
      </ScreenShell>;
  }
  if (step === 'emailCode') {
    return <ScreenShell title={tx("请输入验证码")} subtitle={tx('验证码邮件已经发送到 {{email}}', { email: email || tx("您的邮箱") })} onBack={handleBack} footer={<button type="submit" form="email-code-form" disabled={emailCode.length !== 6 || submitting} className="h-14 w-full rounded-[16px] bg-[linear-gradient(135deg,#6c48f5_0%,#8b5cf6_100%)] text-[18px] font-semibold text-white shadow-[0_14px_30px_rgba(108,72,245,0.36)] transition disabled:bg-none disabled:bg-[#26262d] disabled:shadow-none disabled:text-white/30">
            {primaryText}
          </button>}>
        <form id="email-code-form" onSubmit={handleEmailLogin}>
          <div className="mt-5 rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-4 shadow-[0_12px_24px_rgba(0,0,0,0.2)]">
            <input type="text" dir="ltr" inputMode="numeric" autoComplete="one-time-code" value={emailCode} onChange={event => setEmailCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder={tx("请输入6位验证码")} className="w-full bg-transparent text-[17px] font-medium tracking-[0.3em] text-white outline-none placeholder:tracking-normal placeholder:text-white/25" maxLength={6} />
          </div>

          <div className="mt-6 flex items-center gap-2 text-[15px]">
            <span className="text-white/50">{tx("没有收到？")}</span>
            <button type="button" onClick={sendEmailCode} disabled={sendingEmailCode || emailCountdown > 0} className="font-semibold text-[#a58dff] disabled:text-white/25">
              {sendingEmailCode ? tx("发送中...") : emailCountdown > 0 ? tx('重新发送倒计时', { seconds: emailCountdown }) : tx("重新发送")}
            </button>
          </div>

          {error && <div className="mt-4 rounded-[14px] border border-[#7f1d1d]/60 bg-[#2a1115] px-4 py-3 text-sm text-[#fca5a5]">
              {error}
            </div>}
        </form>
      </ScreenShell>;
  }
  if (step === 'sms') {
    return <ScreenShell title={tx("请输入验证码")} subtitle={tx('验证码短信已经发送到 {{phone}}', { phone: maskedPhone || tx("您的手机号") })} onBack={handleBack} footer={<button type="submit" form="sms-login-form" disabled={code.length !== 6 || submitting} className="h-14 w-full rounded-[16px] bg-[linear-gradient(135deg,#6c48f5_0%,#8b5cf6_100%)] text-[18px] font-semibold text-white shadow-[0_14px_30px_rgba(108,72,245,0.36)] transition disabled:bg-none disabled:bg-[#26262d] disabled:shadow-none disabled:text-white/30">
            {primaryText}
          </button>}>
        <form id="sms-login-form" onSubmit={handleSmsLogin}>
          <div onClick={() => hiddenCodeInputRef.current?.focus()} className="relative mt-2 cursor-text">
            <input ref={hiddenCodeInputRef} type="text" dir="ltr" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={event => handleCodeChange(event.target.value)} className="absolute inset-0 opacity-0" maxLength={6} />
            <div className="flex items-center justify-between gap-3">
              {Array.from({
              length: 6
            }).map((_, index) => {
              const char = code[index] ?? '';
              const isActive = index === code.length && code.length < 6;
              return <div key={index} className="flex w-9 flex-col items-center gap-2">
                    <span className={`min-h-10 text-[30px] font-medium leading-10 ${char ? 'text-white' : isActive ? 'text-[#a58dff]' : 'text-transparent'}`}>
                      {char || '|'}
                    </span>
                    <span className={`h-[2px] w-full rounded-full ${char || isActive ? 'bg-[#6c48f5]' : 'bg-white/14'}`} />
                  </div>;
            })}
            </div>
          </div>

          <div className="mt-8 flex items-center gap-2 text-[15px]">
            <span className="text-white/50">{tx("没有收到？")}</span>
            <button type="button" onClick={sendSmsCode} disabled={sendingCode || countdown > 0} className="font-semibold text-[#a58dff] disabled:text-white/25">
              {sendingCode ? tx("发送中...") : countdown > 0 ? tx('重新发送倒计时', { seconds: countdown }) : tx("重新发送")}
            </button>
          </div>

          {error && <div className="mt-4 rounded-[14px] border border-[#7f1d1d]/60 bg-[#2a1115] px-4 py-3 text-sm text-[#fca5a5]">
              {error}
            </div>}
        </form>
      </ScreenShell>;
  }
  if (step === 'emailPassword') {
    return <ScreenShell title={tx("输入您的登录密码")} subtitle={email} onBack={handleBack} footer={<button type="submit" form="email-password-login-form" disabled={!password.trim() || submitting} className="h-14 w-full rounded-[16px] bg-[linear-gradient(135deg,#6c48f5_0%,#8b5cf6_100%)] text-[18px] font-semibold text-white shadow-[0_14px_30px_rgba(108,72,245,0.36)] transition disabled:bg-none disabled:bg-[#26262d] disabled:shadow-none disabled:text-white/30">
          {primaryText}
        </button>}>
      <form id="email-password-login-form" onSubmit={handleEmailPasswordLogin}>
        <div className="mt-5 rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-4 shadow-[0_12px_24px_rgba(0,0,0,0.2)]">
          <div className="relative">
            <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} placeholder={tx("请输入登录密码")} className="w-full bg-transparent pe-10 text-[17px] font-medium text-white outline-none placeholder:text-white/25" />
            <button type="button" onClick={() => setShowPassword(value => !value)} className="absolute end-0 top-1/2 -translate-y-1/2 text-[#a58dff]">
              {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>
        </div>

        <button type="button" onClick={handleUseEmailCodeInstead} disabled={sendingEmailCode} className="mt-5 inline-flex items-center justify-center rounded-full border border-[#2a263c] bg-[#161420] px-4 py-2.5 text-[14px] font-medium text-[#b9a8ff] shadow-[0_8px_20px_rgba(0,0,0,0.18)] transition hover:border-[#3a3556] hover:bg-[#1b1828] hover:text-white disabled:cursor-not-allowed disabled:border-white/6 disabled:bg-white/[0.03] disabled:text-white/25">
          {sendingEmailCode ? tx("验证码发送中...") : tx("去验证码登录")}
        </button>

        {error && <div className="mt-4 rounded-[14px] border border-[#7f1d1d]/60 bg-[#2a1115] px-4 py-3 text-sm text-[#fca5a5]">
            {error}
          </div>}
      </form>
    </ScreenShell>;
  }
  return <ScreenShell title={tx("输入您的登录密码")} onBack={handleBack} footer={<button type="submit" form="password-login-form" disabled={!password.trim() || submitting} className="h-14 w-full rounded-[16px] bg-[linear-gradient(135deg,#6c48f5_0%,#8b5cf6_100%)] text-[18px] font-semibold text-white shadow-[0_14px_30px_rgba(108,72,245,0.36)] transition disabled:bg-none disabled:bg-[#26262d] disabled:shadow-none disabled:text-white/30">
          {primaryText}
        </button>}>
      <form id="password-login-form" onSubmit={handlePasswordLogin}>
        <div className="mt-5 rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-4 shadow-[0_12px_24px_rgba(0,0,0,0.2)]">
          <div className="relative">
            <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} placeholder={tx("请输入登录密码")} className="w-full bg-transparent pe-10 text-[17px] font-medium text-white outline-none placeholder:text-white/25" />
            <button type="button" onClick={() => setShowPassword(value => !value)} className="absolute end-0 top-1/2 -translate-y-1/2 text-[#a58dff]">
              {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>
        </div>

        <button type="button" onClick={handleUseSmsInstead} disabled={sendingCode} className="mt-5 inline-flex items-center justify-center rounded-full border border-[#2a263c] bg-[#161420] px-4 py-2.5 text-[14px] font-medium text-[#b9a8ff] shadow-[0_8px_20px_rgba(0,0,0,0.18)] transition hover:border-[#3a3556] hover:bg-[#1b1828] hover:text-white disabled:cursor-not-allowed disabled:border-white/6 disabled:bg-white/[0.03] disabled:text-white/25">
          {sendingCode ? tx("验证码发送中...") : tx("去验证码登录")}
        </button>

        {error && <div className="mt-4 rounded-[14px] border border-[#7f1d1d]/60 bg-[#2a1115] px-4 py-3 text-sm text-[#fca5a5]">
            {error}
          </div>}
      </form>
    </ScreenShell>;
}

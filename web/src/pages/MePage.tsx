import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { BadgeCheck, CreditCard, Pencil, Plus, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { Card, CardHeader, EmptyState, Skeleton, Tag } from '../components/ui/Card';
import { resolveAvatarUrl, apiClient, extractData, extractMessage } from '../lib/api';
import { maskPhone } from '../lib/format';
import { findLanguage } from '../lib/languages';
import { useAuth } from '../store/auth';
import { useI18n } from '../store/language';
import { isChinese } from '../i18n';
import type { BankCard } from '../lib/types';

interface AccountOpenRecord {
  country?: string | null;
  fullName?: string | null;
  employmentStatus?: string | null;
  investAnswers?: Record<string, string> | null;
  knowledgeAnswers?: Record<string, string> | null;
  identitySkipped?: number;
  addressSkipped?: number;
  kycStatus?: number;
  addressStatus?: number;
  submitted?: number;
  kycRemark?: string | null;
}

const FIELD_STYLE = {
  borderColor: 'var(--border-subtle)',
  background: 'var(--bg-panel-2)',
  color: 'var(--text-primary)',
};

/** 读取图片并压缩为头像 dataURL（与 APP 一致：本地压缩，不单独上传） */
function readAvatar(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('decode failed'));
      image.onload = () => {
        const size = 320;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        const min = Math.min(image.width, image.height);
        ctx.drawImage(image, (image.width - min) / 2, (image.height - min) / 2, min, min, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function luhnCheck(value: string) {
  let sum = 0;
  let double = false;
  for (let i = value.length - 1; i >= 0; i -= 1) {
    let digit = Number(value[i]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

function isExpiryValid(value: string) {
  const digits = value.replace(/\D/g, '');
  if (digits.length !== 4) return false;
  const month = Number(digits.slice(0, 2));
  const year = 2000 + Number(digits.slice(2));
  if (month < 1 || month > 12) return false;
  return new Date(year, month, 1) > new Date();
}

function formatExpiryInput(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function InfoRow({ label, value, action }: { label: string; value: string; action?: ReactNode }) {
  return (
    <div
      className="flex items-center justify-between gap-3 border-b py-2.5 text-[12px] last:border-0"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      <span style={{ color: 'var(--text-tertiary)' }}>{label}</span>
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate" style={{ color: 'var(--text-primary)' }}>
          {value}
        </span>
        {action}
      </span>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0, 0, 0, 0.45)' }}
      onClick={onClose}
      role="presentation"
    >
      <div
        className="card max-h-[88vh] w-full max-w-[440px] overflow-y-auto p-5"
        style={{ background: 'var(--bg-panel)' }}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[15px] font-semibold">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[18px] leading-none"
            style={{ color: 'var(--text-tertiary)', background: 'var(--bg-panel-2)' }}
            aria-label="close"
          >
            ×
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
        {label}
      </span>
      <div className="mt-1.5">{children}</div>
      {hint ? (
        <span className="mt-1 block text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
          {hint}
        </span>
      ) : null}
    </label>
  );
}

export default function MePage() {
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();
  const { t, language } = useI18n();
  const [cards, setCards] = useState<BankCard[]>([]);
  const [accountOpen, setAccountOpen] = useState<AccountOpenRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ text: string; tone: 'up' | 'down' } | null>(null);
  const avatarSrc = useMemo(() => resolveAvatarUrl(user?.avatar), [user?.avatar]);
  const [avatarFailed, setAvatarFailed] = useState(false);

  // 个人资料编辑
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileAvatar, setProfileAvatar] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // 账户安全
  type SecurityModal = 'password' | 'phone' | 'email';
  const [securityModal, setSecurityModal] = useState<SecurityModal | null>(null);
  const [securityError, setSecurityError] = useState('');
  const [securitySaving, setSecuritySaving] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [phoneStep, setPhoneStep] = useState<1 | 2>(1);
  const [currentCode, setCurrentCode] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPhoneCode, setNewPhoneCode] = useState('');
  const [emailStep, setEmailStep] = useState<1 | 2>(1);
  const [newEmail, setNewEmail] = useState('');
  const [newEmailCode, setNewEmailCode] = useState('');
  const [currentCountdown, setCurrentCountdown] = useState(0);
  const [targetCountdown, setTargetCountdown] = useState(0);

  // 银行卡
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [cardName, setCardName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardError, setCardError] = useState('');
  const [cardSaving, setCardSaving] = useState(false);
  const [deletingCard, setDeletingCard] = useState<BankCard | null>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarSrc]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (currentCountdown <= 0) return;
    const timer = window.setTimeout(() => setCurrentCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [currentCountdown]);

  useEffect(() => {
    if (targetCountdown <= 0) return;
    const timer = window.setTimeout(() => setTargetCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [targetCountdown]);

  const loadBankCards = async () => {
    const response = await apiClient.get('/bank-card/list');
    const list = extractData<BankCard[]>(response);
    setCards(Array.isArray(list) ? list : []);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [cardRes, openRes] = await Promise.allSettled([
        apiClient.get('/bank-card/list'),
        apiClient.get('/user/account-open'),
      ]);
      if (cancelled) return;
      if (cardRes.status === 'fulfilled') {
        const list = extractData<BankCard[]>(cardRes.value);
        setCards(Array.isArray(list) ? list : []);
      }
      if (openRes.status === 'fulfilled') {
        setAccountOpen(extractData<AccountOpenRecord>(openRes.value));
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const displayName = user?.nickname || maskPhone(user?.phone) || user?.email || t('交易者');
  const accountStatus = [
    { key: 'password' as const, label: t('登录密码'), ok: Boolean(user?.hasPassword), text: user?.hasPassword ? t('已设置') : t('未设置') },
    { key: 'phone' as const, label: t('手机绑定'), ok: Boolean(user?.phone), text: user?.phone ? maskPhone(user.phone) : t('未绑定') },
    { key: 'email' as const, label: t('邮箱绑定'), ok: Boolean(user?.email), text: user?.email || t('未绑定') },
  ];
  const verifiedCount = accountStatus.filter((item) => item.ok).length;
  const languageOption = findLanguage(language);

  const openStatus = useMemo(() => {
    const record = accountOpen;
    if (!record) return { label: t('未开户'), tone: 'warn' as const };
    if (record.kycStatus === 1) return { label: t('已开通'), tone: 'up' as const };
    if (record.kycStatus === 2) return { label: t('审核未通过'), tone: 'down' as const };
    if (record.submitted === 1) return { label: t('审核中'), tone: 'warn' as const };
    return { label: t('资料待完善'), tone: 'warn' as const };
  }, [accountOpen, t]);

  const openSteps = useMemo(() => {
    const record = accountOpen;
    return [
      { label: t('国家信息'), done: Boolean(record?.country) },
      { label: t('个人信息'), done: Boolean(record?.fullName) },
      { label: t('就业信息'), done: Boolean(record?.employmentStatus) },
      { label: t('适用性评估'), done: Boolean(record?.investAnswers) },
      { label: t('知识评估'), done: Boolean(record?.knowledgeAnswers) },
      { label: t('身份验证'), done: Boolean(record?.identitySkipped) || record?.kycStatus === 1 },
      { label: t('地址验证'), done: Boolean(record?.addressSkipped) || record?.addressStatus === 1 },
      { label: t('提交审核'), done: record?.submitted === 1 },
    ];
  }, [accountOpen, t]);

  const openDone = openSteps.filter((item) => item.done).length;
  const openPercent = Math.round((openDone / openSteps.length) * 100);
  const openCta =
    openStatus.label === t('已开通')
      ? t('查看开户资料')
      : openStatus.label === t('审核中')
        ? t('查看审核进度')
        : openDone > 0
          ? t('继续开户')
          : t('去开户');

  const resetSecurityState = () => {
    setSecurityError('');
    setSecuritySaving(false);
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPhoneStep(1);
    setCurrentCode('');
    setNewPhone('');
    setNewPhoneCode('');
    setEmailStep(1);
    setNewEmail('');
    setNewEmailCode('');
    setCurrentCountdown(0);
    setTargetCountdown(0);
  };

  const openSecurity = (type: SecurityModal) => {
    resetSecurityState();
    setSecurityModal(type);
  };

  const closeSecurity = () => {
    setSecurityModal(null);
    resetSecurityState();
  };

  const sendCode = async (target: 'current' | 'new') => {
    setSecurityError('');
    try {
      if (securityModal === 'phone') {
        if (target === 'current') {
          if (user?.phone) await apiClient.post('/auth/send-sms', { phone: user.phone, scene: 'bindPhone' });
          else if (user?.email) await apiClient.post('/auth/send-email', { email: user.email, scene: 'bindEmail' });
          setCurrentCountdown(60);
        } else {
          if (!/^\d{6,15}$/.test(newPhone.trim())) {
            setSecurityError(t('请输入有效的新手机号'));
            return;
          }
          await apiClient.post('/auth/send-sms', { phone: newPhone.trim(), scene: 'bindPhone' });
          setTargetCountdown(60);
        }
      } else if (securityModal === 'email') {
        if (target === 'current') {
          if (user?.email) await apiClient.post('/auth/send-email', { email: user.email, scene: 'bindEmail' });
          else if (user?.phone) await apiClient.post('/auth/send-sms', { phone: user.phone, scene: 'bindPhone' });
          setCurrentCountdown(60);
        } else {
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
            setSecurityError(t('请输入有效的新邮箱'));
            return;
          }
          await apiClient.post('/auth/send-email', { email: newEmail.trim(), scene: 'bindEmail' });
          setTargetCountdown(60);
        }
      }
    } catch (error) {
      setSecurityError(extractMessage((error as { response?: { data?: unknown } }).response?.data, t('验证码发送失败')));
    }
  };

  const verifyCurrent = async () => {
    if (!currentCode.trim()) {
      setSecurityError(t('请输入验证码'));
      return;
    }
    setSecuritySaving(true);
    setSecurityError('');
    try {
      const payload = user?.phone && securityModal === 'phone'
        ? { currentPhoneCode: currentCode.trim() }
        : user?.email && securityModal === 'email'
          ? { currentEmailCode: currentCode.trim() }
          : user?.phone
            ? { currentPhoneCode: currentCode.trim() }
            : { currentEmailCode: currentCode.trim() };
      await apiClient.post(securityModal === 'phone' ? '/user/phone/verify-current' : '/user/email/verify-current', payload);
      if (securityModal === 'phone') setPhoneStep(2);
      else setEmailStep(2);
    } catch (error) {
      setSecurityError(extractMessage((error as { response?: { data?: unknown } }).response?.data, t('验证码校验失败')));
    } finally {
      setSecuritySaving(false);
    }
  };

  const submitPassword = async () => {
    if (!oldPassword) {
      setSecurityError(t('请输入当前密码'));
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 20) {
      setSecurityError(t('密码长度需为 8-20 个字符'));
      return;
    }
    const hasLetter = /[A-Za-z]/.test(newPassword);
    const hasNumber = /\d/.test(newPassword);
    const hasSymbol = /[^A-Za-z\d]/.test(newPassword);
    if (Number(hasLetter) + Number(hasNumber) + Number(hasSymbol) < 2) {
      setSecurityError(t('密码需包含字母、数字或标点中的至少两种'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setSecurityError(t('两次输入的密码不一致'));
      return;
    }
    if (newPassword === oldPassword) {
      setSecurityError(t('新密码不能与当前密码相同'));
      return;
    }
    setSecuritySaving(true);
    setSecurityError('');
    try {
      await apiClient.put('/user/password/change', { currentPassword: oldPassword, newPassword });
      closeSecurity();
      setToast({ text: t('密码修改成功'), tone: 'up' });
    } catch (error) {
      setSecurityError(extractMessage((error as { response?: { data?: unknown } }).response?.data, t('密码修改失败')));
    } finally {
      setSecuritySaving(false);
    }
  };

  const submitPhoneBind = async () => {
    if (!/^\d{6,15}$/.test(newPhone.trim())) {
      setSecurityError(t('请输入有效的新手机号'));
      return;
    }
    if (!newPhoneCode.trim()) {
      setSecurityError(t('请输入新手机验证码'));
      return;
    }
    setSecuritySaving(true);
    setSecurityError('');
    try {
      await apiClient.post('/user/phone/bind', {
        currentPhoneCode: user?.phone ? currentCode.trim() : undefined,
        currentEmailCode: user?.phone ? undefined : currentCode.trim(),
        newPhone: newPhone.trim(),
        newPhoneCode: newPhoneCode.trim(),
      });
      await refreshUser();
      closeSecurity();
      setToast({ text: t('手机号绑定成功'), tone: 'up' });
    } catch (error) {
      setSecurityError(extractMessage((error as { response?: { data?: unknown } }).response?.data, t('手机号绑定失败')));
    } finally {
      setSecuritySaving(false);
    }
  };

  const submitEmailBind = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
      setSecurityError(t('请输入有效的新邮箱'));
      return;
    }
    if (!newEmailCode.trim()) {
      setSecurityError(t('请输入新邮箱验证码'));
      return;
    }
    setSecuritySaving(true);
    setSecurityError('');
    try {
      await apiClient.post('/user/email/bind', {
        currentEmailCode: user?.email ? currentCode.trim() : undefined,
        currentPhoneCode: user?.email ? undefined : currentCode.trim(),
        newEmail: newEmail.trim(),
        newEmailCode: newEmailCode.trim(),
      });
      await refreshUser();
      closeSecurity();
      setToast({ text: t('邮箱绑定成功'), tone: 'up' });
    } catch (error) {
      setSecurityError(extractMessage((error as { response?: { data?: unknown } }).response?.data, t('邮箱绑定失败')));
    } finally {
      setSecuritySaving(false);
    }
  };

  const openProfileEditor = () => {
    setProfileName(user?.nickname || '');
    setProfileAvatar(null);
    setProfileOpen(true);
  };

  const handleAvatarPick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setToast({ text: t('请选择图片文件'), tone: 'down' });
      return;
    }
    try {
      const dataUrl = await readAvatar(file);
      setProfileAvatar(dataUrl);
    } catch {
      setToast({ text: t('头像读取失败'), tone: 'down' });
    }
  };

  const saveProfile = async () => {
    if (!profileName.trim()) {
      setToast({ text: t('请输入昵称'), tone: 'down' });
      return;
    }
    try {
      await apiClient.put('/user/info', {
        nickname: profileName.trim(),
        ...(profileAvatar ? { avatar: profileAvatar } : {}),
      });
      await refreshUser();
      setProfileOpen(false);
      setToast({ text: t('个人资料已更新'), tone: 'up' });
    } catch (error) {
      setToast({
        text: extractMessage((error as { response?: { data?: unknown } }).response?.data, t('保存失败，请重试')),
        tone: 'down',
      });
    }
  };

  const openCardEditor = () => {
    setCardName('');
    setCardNumber('');
    setCardExpiry('');
    setCardCvv('');
    setCardError('');
    setCardModalOpen(true);
  };

  const saveCard = async () => {
    setCardError('');
    if (!cardName.trim()) {
      setCardError(t('请输入持卡人姓名'));
      return;
    }
    if (!isExpiryValid(cardExpiry)) {
      setCardError(cardExpiry.replace(/\D/g, '').length !== 4 ? t('请输入有效期') : t('卡片已过期，请检查有效期'));
      return;
    }
    const digits = cardNumber.replace(/\D/g, '');
    if (digits.length !== 16) {
      setCardError(t('请输入 16 位卡号'));
      return;
    }
    if (!digits.startsWith('4') || !luhnCheck(digits)) {
      setCardError(t('仅支持 Visa 信用卡，请检查卡号'));
      return;
    }
    if (cardCvv.length !== 3) {
      setCardError(t('请输入 CVV'));
      return;
    }
    setCardSaving(true);
    try {
      await apiClient.post('/bank-card', {
        bankName: 'Visa 信用卡',
        accountName: cardName.trim(),
        accountNumber: digits,
        expiry: cardExpiry,
      });
      await loadBankCards();
      setCardModalOpen(false);
      setToast({ text: t('银行卡已添加'), tone: 'up' });
    } catch (error) {
      setCardError(extractMessage((error as { response?: { data?: unknown } }).response?.data, t('操作失败，请重试')));
    } finally {
      setCardSaving(false);
    }
  };

  const deleteCard = async () => {
    if (!deletingCard) return;
    try {
      await apiClient.delete(`/bank-card/${deletingCard.id}`);
      setDeletingCard(null);
      await loadBankCards();
      setToast({ text: t('银行卡已删除'), tone: 'up' });
    } catch (error) {
      setToast({
        text: extractMessage((error as { response?: { data?: unknown } }).response?.data, t('删除失败，请重试')),
        tone: 'down',
      });
    }
  };

  const smallActionClass = 'btn-ghost inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap px-2.5 text-[11px]';

  return (
    <div className="mx-auto w-full max-w-[1560px] space-y-4">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">{t('我的')}</h1>
        <p className="mt-1 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
          {t('账户资料、安全状态与银行卡集中管理')}
        </p>
      </div>

      {toast ? (
        <div
          className="rounded-xl px-4 py-2.5 text-[12px]"
          style={{
            background: toast.tone === 'up' ? 'rgba(34, 197, 94, 0.12)' : 'rgba(239, 68, 68, 0.12)',
            color: toast.tone === 'up' ? 'var(--up)' : 'var(--down)',
          }}
        >
          {toast.text}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* 开户 */}
        <div className="xl:col-span-4">
          <Card className="flex h-full flex-col p-5">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <BadgeCheck size={16} style={{ color: 'var(--brand-to)' }} />
                  {t('开户')}
                </span>
              }
              action={<Tag tone={openStatus.tone}>{openStatus.label}</Tag>}
            />
            {loading ? (
              <Skeleton className="mt-4 h-28 w-full" />
            ) : (
              <>
                <div className="mt-4">
                  <div className="flex items-center justify-between text-[11px]">
                    <span style={{ color: 'var(--text-tertiary)' }}>{t('开户进度')}</span>
                    <span className="tabular" style={{ color: 'var(--text-secondary)' }}>
                      {openDone}/{openSteps.length}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--bg-panel-2)' }}>
                    <div
                      className="h-full rounded-full transition-[width] duration-500"
                      style={{
                        width: `${openPercent}%`,
                        background: 'linear-gradient(90deg, var(--brand-from), var(--brand-to))',
                      }}
                    />
                  </div>
                </div>
                <div className="mt-2 flex-1">
                  {openSteps.slice(0, 7).map((step) => (
                    <div
                      key={step.label}
                      className="flex items-center justify-between border-b py-1.5 text-[11.5px] last:border-0"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <span style={{ color: 'var(--text-secondary)' }}>{step.label}</span>
                      <span style={{ color: step.done ? 'var(--up)' : 'var(--text-tertiary)' }}>
                        {step.done ? t('已完成') : t('待完成')}
                      </span>
                    </div>
                  ))}
                  {accountOpen?.kycStatus === 2 && accountOpen.kycRemark ? (
                    <p className="mt-2 text-[10.5px] leading-4" style={{ color: 'var(--down)' }}>
                      {t('驳回原因')}：{accountOpen.kycRemark}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="btn-primary mt-3 h-9 w-full text-[12.5px]"
                  onClick={() => navigate('/account-open')}
                >
                  {openCta}
                </button>
              </>
            )}
          </Card>
        </div>

        {/* 个人资料 */}
        <div className="xl:col-span-4">
          <Card className="flex h-full flex-col p-5">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <UserRound size={16} style={{ color: 'var(--brand-to)' }} />
                  {t('个人资料')}
                </span>
              }
              action={
                <button type="button" className={smallActionClass} onClick={openProfileEditor}>
                  <Pencil size={12} />
                  {t('编辑')}
                </button>
              }
            />
            <div className="mt-4 flex items-center gap-3">
              {avatarSrc && !avatarFailed ? (
                <img
                  src={avatarSrc}
                  alt={displayName}
                  className="h-14 w-14 shrink-0 rounded-2xl object-cover"
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <span
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-[18px] font-semibold text-white"
                  style={{ backgroundImage: 'linear-gradient(135deg, var(--brand-from), var(--brand-to))' }}
                >
                  {displayName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold">{displayName}</p>
                <p className="mt-1 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  UID {user?.id ?? '--'}
                </p>
              </div>
            </div>
            <div className="mt-3">
              <InfoRow label={t('手机号')} value={user?.phone ? maskPhone(user.phone) : t('未绑定')} />
              <InfoRow label={t('邮箱')} value={user?.email || t('未绑定')} />
              <InfoRow label={t('国家 / 地区')} value={user?.country || '--'} />
              <InfoRow label={t('使用语言')} value={isChinese(language) ? languageOption.label : languageOption.nativeLabel} />
            </div>
          </Card>
        </div>

        {/* 账户安全 */}
        <div className="xl:col-span-4">
          <Card className="flex h-full flex-col p-5">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <ShieldCheck size={16} style={{ color: 'var(--brand-to)' }} />
                  {t('账户安全')}
                </span>
              }
              subtitle={t('{done}/{total} 项已完善', { done: verifiedCount, total: accountStatus.length })}
            />
            <div className="mt-3">
              {accountStatus.map((item) => (
                <InfoRow
                  key={item.key}
                  label={item.label}
                  value={item.text}
                  action={
                    <button type="button" className={smallActionClass} onClick={() => openSecurity(item.key)}>
                      {item.ok ? t('修改') : t('绑定')}
                    </button>
                  }
                />
              ))}
            </div>
            <p className="mt-auto pt-3 text-[10.5px] leading-4" style={{ color: 'var(--text-tertiary)' }}>
              {t('请勿向任何人透露验证码与登录密码，平台不会以任何理由索取。')}
            </p>
          </Card>
        </div>
      </div>

      {/* 我的银行卡 */}
      <Card className="flex flex-col p-5">
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <CreditCard size={16} style={{ color: 'var(--brand-to)' }} />
              {t('我的银行卡')}
            </span>
          }
          subtitle={t('仅展示脱敏卡号，用于入金与出金')}
          action={
            <button
              type="button"
              className="btn-ghost inline-flex h-8 items-center gap-1.5 whitespace-nowrap px-3 text-[11.5px]"
              onClick={() => openCardEditor()}
            >
              <Plus size={13} />
              {t('添加银行卡')}
            </button>
          }
        />
        <div className="mt-3">
          {loading ? (
            <Skeleton className="h-16 w-full" />
          ) : cards.length === 0 ? (
            <EmptyState title={t('暂无已绑定银行卡')} hint={t('绑定后可在出入金时直接选择')} />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {cards.map((card) => (
                <div
                  key={card.id}
                  className="rounded-xl border p-3.5"
                  style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-medium">{card.bankName}</span>
                    <Tag tone={card.status === 1 ? 'up' : 'warn'}>{card.status === 1 ? t('正常') : t('已停用')}</Tag>
                  </div>
                  <p className="tabular mt-2 text-[14px] tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                    {card.accountNumber}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                      {card.accountName} · {card.expiry || '--'}
                    </p>
                    <span className="flex shrink-0 items-center gap-1">
                      <button type="button" className={smallActionClass} onClick={() => setDeletingCard(card)}>
                        <Trash2 size={11} />
                        {t('删除')}
                      </button>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* 个人资料编辑 */}
      {profileOpen ? (
        <Modal title={t('编辑个人资料')} onClose={() => setProfileOpen(false)}>
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              {profileAvatar || (avatarSrc && !avatarFailed) ? (
                <img
                  src={profileAvatar ?? avatarSrc ?? ''}
                  alt="avatar"
                  className="h-16 w-16 rounded-2xl object-cover"
                />
              ) : (
                <span
                  className="flex h-16 w-16 items-center justify-center rounded-2xl text-[20px] font-semibold text-white"
                  style={{ backgroundImage: 'linear-gradient(135deg, var(--brand-from), var(--brand-to))' }}
                >
                  {displayName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div>
                <button type="button" className="btn-ghost h-8 px-3 text-[11.5px]" onClick={() => avatarInputRef.current?.click()}>
                  {t('更换头像')}
                </button>
                <p className="mt-1 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                  {t('支持 JPG / PNG，建议正方形图片')}
                </p>
                <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarPick} />
              </div>
            </div>
            <Field label={t('昵称')}>
              <input
                value={profileName}
                onChange={(event) => setProfileName(event.target.value)}
                maxLength={30}
                className="h-9 w-full rounded-lg border px-3 text-[12.5px] outline-none"
                style={FIELD_STYLE}
                placeholder={t('请输入昵称')}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost h-9 px-4 text-[12.5px]" onClick={() => setProfileOpen(false)}>
                {t('取消')}
              </button>
              <button type="button" className="btn-primary h-9 px-4 text-[12.5px]" onClick={() => void saveProfile()}>
                {t('保存')}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* 修改密码 */}
      {securityModal === 'password' ? (
        <Modal title={t('修改登录密码')} onClose={closeSecurity}>
          <div className="space-y-3">
            <Field label={t('当前密码')}>
              <input
                type="password"
                value={oldPassword}
                onChange={(event) => setOldPassword(event.target.value)}
                className="h-9 w-full rounded-lg border px-3 text-[12.5px] outline-none"
                style={FIELD_STYLE}
                placeholder={t('请输入当前密码')}
              />
            </Field>
            <Field label={t('新密码')} hint={t('8-20 个字符，需包含字母、数字或标点中的至少两种')}>
              <input
                type="password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                className="h-9 w-full rounded-lg border px-3 text-[12.5px] outline-none"
                style={FIELD_STYLE}
                placeholder={t('请输入新密码')}
              />
            </Field>
            <Field label={t('确认新密码')}>
              <input
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="h-9 w-full rounded-lg border px-3 text-[12.5px] outline-none"
                style={FIELD_STYLE}
                placeholder={t('请再次输入新密码')}
              />
            </Field>
            {securityError ? <p className="text-[11px] leading-4" style={{ color: 'var(--down)' }}>{securityError}</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost h-9 px-4 text-[12.5px]" onClick={closeSecurity}>
                {t('取消')}
              </button>
              <button
                type="button"
                className="btn-primary h-9 px-4 text-[12.5px]"
                disabled={securitySaving}
                onClick={() => void submitPassword()}
              >
                {t('确认修改')}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* 手机绑定 / 换绑 */}
      {securityModal === 'phone' ? (
        <Modal title={user?.phone ? t('更换手机号') : t('绑定手机号')} onClose={closeSecurity}>
          <div className="space-y-3">
            {phoneStep === 1 ? (
              <>
                <p className="text-[11.5px] leading-5" style={{ color: 'var(--text-secondary)' }}>
                  {user?.phone ? t('更换前需要先验证当前绑定手机号。') : t('绑定手机号前需要先验证当前已绑定邮箱。')}
                </p>
                <Field label={t('当前验证码')}>
                  <div className="flex gap-2">
                    <input
                      value={currentCode}
                      onChange={(event) => setCurrentCode(event.target.value)}
                      className="h-9 min-w-0 flex-1 rounded-lg border px-3 text-[12.5px] outline-none"
                      style={FIELD_STYLE}
                      placeholder={t('请输入验证码')}
                    />
                    <button
                      type="button"
                      className="btn-ghost h-9 shrink-0 px-3 text-[11.5px]"
                      disabled={currentCountdown > 0}
                      onClick={() => void sendCode('current')}
                    >
                      {currentCountdown > 0 ? `${currentCountdown}s` : t('发送验证码')}
                    </button>
                  </div>
                </Field>
                {securityError ? <p className="text-[11px] leading-4" style={{ color: 'var(--down)' }}>{securityError}</p> : null}
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn-ghost h-9 px-4 text-[12.5px]" onClick={closeSecurity}>
                    {t('取消')}
                  </button>
                  <button
                    type="button"
                    className="btn-primary h-9 px-4 text-[12.5px]"
                    disabled={securitySaving}
                    onClick={() => void verifyCurrent()}
                  >
                    {t('下一步')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <Field label={t('新手机号')}>
                  <input
                    value={newPhone}
                    onChange={(event) => setNewPhone(event.target.value.replace(/\D/g, '').slice(0, 15))}
                    className="h-9 w-full rounded-lg border px-3 text-[12.5px] outline-none"
                    style={FIELD_STYLE}
                    placeholder={t('请输入新手机号')}
                  />
                </Field>
                <Field label={t('新手机验证码')}>
                  <div className="flex gap-2">
                    <input
                      value={newPhoneCode}
                      onChange={(event) => setNewPhoneCode(event.target.value)}
                      className="h-9 min-w-0 flex-1 rounded-lg border px-3 text-[12.5px] outline-none"
                      style={FIELD_STYLE}
                      placeholder={t('请输入验证码')}
                    />
                    <button
                      type="button"
                      className="btn-ghost h-9 shrink-0 px-3 text-[11.5px]"
                      disabled={targetCountdown > 0}
                      onClick={() => void sendCode('new')}
                    >
                      {targetCountdown > 0 ? `${targetCountdown}s` : t('发送验证码')}
                    </button>
                  </div>
                </Field>
                {securityError ? <p className="text-[11px] leading-4" style={{ color: 'var(--down)' }}>{securityError}</p> : null}
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn-ghost h-9 px-4 text-[12.5px]" onClick={() => setPhoneStep(1)}>
                    {t('上一步')}
                  </button>
                  <button
                    type="button"
                    className="btn-primary h-9 px-4 text-[12.5px]"
                    disabled={securitySaving}
                    onClick={() => void submitPhoneBind()}
                  >
                    {t('确认绑定')}
                  </button>
                </div>
              </>
            )}
          </div>
        </Modal>
      ) : null}

      {/* 邮箱绑定 / 换绑 */}
      {securityModal === 'email' ? (
        <Modal title={user?.email ? t('更换邮箱') : t('绑定邮箱')} onClose={closeSecurity}>
          <div className="space-y-3">
            {emailStep === 1 ? (
              <>
                <p className="text-[11.5px] leading-5" style={{ color: 'var(--text-secondary)' }}>
                  {user?.email ? t('更换前需要先验证当前绑定邮箱。') : t('绑定邮箱前需要先验证当前已绑定手机号。')}
                </p>
                <Field label={t('当前验证码')}>
                  <div className="flex gap-2">
                    <input
                      value={currentCode}
                      onChange={(event) => setCurrentCode(event.target.value)}
                      className="h-9 min-w-0 flex-1 rounded-lg border px-3 text-[12.5px] outline-none"
                      style={FIELD_STYLE}
                      placeholder={t('请输入验证码')}
                    />
                    <button
                      type="button"
                      className="btn-ghost h-9 shrink-0 px-3 text-[11.5px]"
                      disabled={currentCountdown > 0}
                      onClick={() => void sendCode('current')}
                    >
                      {currentCountdown > 0 ? `${currentCountdown}s` : t('发送验证码')}
                    </button>
                  </div>
                </Field>
                {securityError ? <p className="text-[11px] leading-4" style={{ color: 'var(--down)' }}>{securityError}</p> : null}
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn-ghost h-9 px-4 text-[12.5px]" onClick={closeSecurity}>
                    {t('取消')}
                  </button>
                  <button
                    type="button"
                    className="btn-primary h-9 px-4 text-[12.5px]"
                    disabled={securitySaving}
                    onClick={() => void verifyCurrent()}
                  >
                    {t('下一步')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <Field label={t('新邮箱')}>
                  <input
                    value={newEmail}
                    onChange={(event) => setNewEmail(event.target.value.trim())}
                    className="h-9 w-full rounded-lg border px-3 text-[12.5px] outline-none"
                    style={FIELD_STYLE}
                    placeholder={t('请输入新邮箱')}
                  />
                </Field>
                <Field label={t('新邮箱验证码')}>
                  <div className="flex gap-2">
                    <input
                      value={newEmailCode}
                      onChange={(event) => setNewEmailCode(event.target.value)}
                      className="h-9 min-w-0 flex-1 rounded-lg border px-3 text-[12.5px] outline-none"
                      style={FIELD_STYLE}
                      placeholder={t('请输入验证码')}
                    />
                    <button
                      type="button"
                      className="btn-ghost h-9 shrink-0 px-3 text-[11.5px]"
                      disabled={targetCountdown > 0}
                      onClick={() => void sendCode('new')}
                    >
                      {targetCountdown > 0 ? `${targetCountdown}s` : t('发送验证码')}
                    </button>
                  </div>
                </Field>
                {securityError ? <p className="text-[11px] leading-4" style={{ color: 'var(--down)' }}>{securityError}</p> : null}
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn-ghost h-9 px-4 text-[12.5px]" onClick={() => setEmailStep(1)}>
                    {t('上一步')}
                  </button>
                  <button
                    type="button"
                    className="btn-primary h-9 px-4 text-[12.5px]"
                    disabled={securitySaving}
                    onClick={() => void submitEmailBind()}
                  >
                    {t('确认绑定')}
                  </button>
                </div>
              </>
            )}
          </div>
        </Modal>
      ) : null}

      {/* 添加银行卡 */}
      {cardModalOpen ? (
        <Modal title={t('添加银行卡')} onClose={() => setCardModalOpen(false)}>
          <div className="space-y-3">
            <Field label={t('卡号')} hint={t('仅支持 Visa 信用卡')}>
              <input
                value={cardNumber}
                onChange={(event) => setCardNumber(event.target.value.replace(/\D/g, '').slice(0, 16))}
                inputMode="numeric"
                className="tabular h-9 w-full rounded-lg border px-3 text-[12.5px] outline-none"
                style={FIELD_STYLE}
                placeholder="0000 0000 0000 0000"
              />
            </Field>
            <Field label={t('持卡人姓名')}>
              <input
                value={cardName}
                onChange={(event) => setCardName(event.target.value)}
                maxLength={50}
                className="h-9 w-full rounded-lg border px-3 text-[12.5px] outline-none"
                style={FIELD_STYLE}
                placeholder={t('请输入与卡面一致的姓名')}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('有效期')}>
                <input
                  value={cardExpiry}
                  onChange={(event) => setCardExpiry(formatExpiryInput(event.target.value))}
                  inputMode="numeric"
                  className="tabular h-9 w-full rounded-lg border px-3 text-[12.5px] outline-none"
                  style={FIELD_STYLE}
                  placeholder="MM/YY"
                />
              </Field>
              <Field label="CVV">
                <input
                  type="password"
                  value={cardCvv}
                  onChange={(event) => setCardCvv(event.target.value.replace(/\D/g, '').slice(0, 3))}
                  inputMode="numeric"
                  className="tabular h-9 w-full rounded-lg border px-3 text-[12.5px] outline-none"
                  style={FIELD_STYLE}
                  placeholder="***"
                />
              </Field>
            </div>
            {cardError ? <p className="text-[11px] leading-4" style={{ color: 'var(--down)' }}>{cardError}</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost h-9 px-4 text-[12.5px]" onClick={() => setCardModalOpen(false)}>
                {t('取消')}
              </button>
              <button
                type="button"
                className="btn-primary h-9 px-4 text-[12.5px]"
                disabled={cardSaving}
                onClick={() => void saveCard()}
              >
                {t('确认添加')}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* 删除银行卡确认 */}
      {deletingCard ? (
        <Modal title={t('删除银行卡')} onClose={() => setDeletingCard(null)}>
          <p className="text-[12px] leading-5" style={{ color: 'var(--text-secondary)' }}>
            {t('确认删除尾号 {tail} 的银行卡？删除后如需使用请重新绑定。', {
              tail: deletingCard.accountNumber.slice(-4),
            })}
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn-ghost h-9 px-4 text-[12.5px]" onClick={() => setDeletingCard(null)}>
              {t('取消')}
            </button>
            <button type="button" className="btn-primary h-9 px-4 text-[12.5px]" onClick={() => void deleteCard()}>
              {t('确认删除')}
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

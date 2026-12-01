import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BanknoteArrowDown, BanknoteArrowUp, ChartNoAxesColumnDecreasing, ChartNoAxesColumnIncreasing, ArrowLeft, Mail, MessagesSquare, Pencil, RefreshCw, ShieldOff, ShieldCheck, UserPen } from 'lucide-react';
import {
  Button,
  ConfirmDialog,
  Modal,
  StatusBadge,
  StatCard,
  fieldClass,
  textareaClass,
} from '../components/AdminUI';
import { Toast } from '../components/Toast';
import { apiClient, extractData, extractMessage } from '../utils/api';
import { ProfileTab } from './user-management/ProfileTab';
import { BankTab } from './user-management/BankTab';
import { AssetTab } from './user-management/AssetTab';
import { FundFlowTab } from './user-management/FundFlowTab';
import { BonusTab } from './user-management/BonusTab';
import { OrdersTab } from './user-management/OrdersTab';
import { InviteTab } from './user-management/InviteTab';
import { SecurityTab } from './user-management/SecurityTab';
import { AuditTab } from './user-management/AuditTab';
import { JUMP_PAGE_OPTIONS, WEB_JUMP_PAGE_OPTIONS } from './NotificationPush';
import {
  formatLocalApprox,
  formatUsdPrimary,
  kycStatusMeta,
  maskPhone,
  remarkOf,
  registerChannelText,
  securityOf,
  type MockAccount,
  type MockUser,
} from '../mock/userManagement';

type TabKey = 'profile' | 'bank' | 'asset' | 'flows' | 'bonus' | 'orders' | 'invites' | 'security' | 'audit';

/** 禁用原因预设选项（真实业务场景）：value 为 reasonKey 落库（APP 登录报错按用户语言翻译），label 为中文文案 */
const DISABLE_REASON_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'abnormal_trading', label: '异常交易行为' },
  { value: 'money_laundering_risk', label: '洗钱风险' },
  { value: 'multi_account_fraud', label: '多账户作弊' },
  { value: 'kyc_refusal', label: '拒绝配合身份验证' },
  { value: 'account_theft_risk', label: '账户被盗风险' },
  { value: 'bonus_abuse', label: '赠金滥用/恶意套利' },
  { value: 'terms_violation', label: '违反平台规则' },
  { value: 'complaint_freeze', label: '客诉调查冻结' },
  { value: 'other', label: '其他' },
];

/** 「禁止出入金」原因预设选项（真实业务场景）：value 为 reasonKey 落库（APP 入金报错按用户语言翻译） */
const DEPOSIT_BAN_REASON_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'payment_fraud_risk', label: '支付欺诈风险（盗刷卡/伪冒交易）' },
  { value: 'third_party_payment', label: '非本人/第三方代付' },
  { value: 'chargeback_risk', label: '拒付/盗刷风险' },
  { value: 'abnormal_deposit', label: '异常入金行为（拆分入金/快进快出）' },
  { value: 'money_laundering_risk', label: '洗钱风险' },
  { value: 'kyc_refusal', label: '拒绝配合身份验证' },
  { value: 'sanctions_compliance', label: '制裁与合规审查' },
  { value: 'other', label: '其他' },
];

/** 「禁止交易」原因预设选项（真实业务场景，仅限定真实账户）：value 为 reasonKey 落库（APP 下单报错按用户语言翻译） */
const TRADE_BAN_REASON_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'abnormal_trading', label: '异常交易行为' },
  { value: 'market_abuse', label: '市场滥用行为' },
  { value: 'hedging_arbitrage', label: '对冲套利' },
  { value: 'multi_account_fraud', label: '多账户作弊' },
  { value: 'compliance_investigation', label: '合规调查中' },
  { value: 'account_theft_risk', label: '账户被盗风险' },
  { value: 'terms_violation', label: '违反平台规则' },
  { value: 'other', label: '其他' },
];

/** 账户限制弹窗（禁止出入金/禁止交易共用）：参考「禁用账号」弹窗，原因必选（reasonKey 落库供 APP 报错按用户语言翻译） */
function BanDialog({
  title,
  description,
  options,
  reasonKey,
  note,
  error,
  onReasonChange,
  onNoteChange,
  onCancel,
  onConfirm,
}: {
  title: string;
  description: string;
  options: Array<{ value: string; label: string }>;
  reasonKey: string;
  note: string;
  error: string;
  onReasonChange: (value: string) => void;
  onNoteChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      title={title}
      message={
        <div className="space-y-2">
          <p>{description}</p>
          <div>
            <label className="mb-1 block text-xs text-slate-500">限制原因（必选，写入操作日志，用户端报错按其语言展示）</label>
            <select
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              value={reasonKey}
              onChange={(event) => onReasonChange(event.target.value)}
            >
              <option value="">请选择限制原因</option>
              {options.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">补充说明（选填，与所选原因一并写入操作日志）</label>
            <textarea
              className={`${textareaClass} w-full`}
              rows={2}
              value={note}
              onChange={(event) => onNoteChange(event.target.value)}
              placeholder="补充说明（选填），例如涉及订单号 / 风控工单号"
            />
          </div>
          {error && <p className="text-xs text-rose-600">{error}</p>}
        </div>
      }
      danger
      confirmText="确认限制"
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

const tabs: Array<{ key: TabKey; label: string }> = [
  { key: 'asset', label: '资产详情' },
  { key: 'flows', label: '资金历史' },
  { key: 'bonus', label: '赠金明细' },
  { key: 'orders', label: '交易订单' },
  { key: 'invites', label: '邀请好友' },
  { key: 'security', label: '安全与登录' },
  { key: 'audit', label: '操作日志' },
  { key: 'bank', label: '出入金银行信息' },
  { key: 'profile', label: '开户信息管理' },
];

export function UserDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [user, setUser] = useState<MockUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('asset');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
  const [disableOpen, setDisableOpen] = useState(false);
  const [disableReasonKey, setDisableReasonKey] = useState('');
  const [disableNote, setDisableNote] = useState('');
  const [disableError, setDisableError] = useState('');
  // 账户限制弹窗（高危操作，变更落操作日志）：禁止出入金 / 禁止交易
  const [depositBanOpen, setDepositBanOpen] = useState(false);
  const [depositBanReasonKey, setDepositBanReasonKey] = useState('');
  const [depositBanNote, setDepositBanNote] = useState('');
  const [depositBanError, setDepositBanError] = useState('');
  const [tradeBanOpen, setTradeBanOpen] = useState(false);
  const [tradeBanReasonKey, setTradeBanReasonKey] = useState('');
  const [tradeBanNote, setTradeBanNote] = useState('');
  const [tradeBanError, setTradeBanError] = useState('');
  // 站内信发送弹窗
  const [mailOpen, setMailOpen] = useState(false);
  const [mailTitle, setMailTitle] = useState('');
  const [mailContent, setMailContent] = useState('');
  const [mailJumpPage, setMailJumpPage] = useState('home');
  const [mailJumpPageWeb, setMailJumpPageWeb] = useState('');
  const [mailCode, setMailCode] = useState('');
  const [mailSending, setMailSending] = useState(false);
  const [mailError, setMailError] = useState('');
  // 运营备注编辑弹窗
  const [remarkOpen, setRemarkOpen] = useState(false);
  const [remarkTagsInput, setRemarkTagsInput] = useState('');
  const [remarkNoteInput, setRemarkNoteInput] = useState('');
  const [remarkVersion, setRemarkVersion] = useState(0);
  // 资料编辑弹窗（昵称/头像；PUT /admin/users/:id/profile，APP 端 /user/info 同源生效）
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileNickname, setProfileNickname] = useState('');
  const [profileAvatar, setProfileAvatar] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');

  useEffect(() => {
    void fetchUser();
    // 实时跟随结算：订单结算调整资产/订单后 8s 内自动同步（页面隐藏时暂停）
    const timer = window.setInterval(() => {
      if (!document.hidden) void fetchUser(true);
    }, 8000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const fetchUser = async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      // 目标接口：GET /admin/users/:id
      const response = await apiClient.get(`/admin/users/${id}`);
      const detail = extractData<MockUser>(response);
      if (detail && detail.id) {
        setUser(detail);
      } else {
        // 接口可用但用户不存在：展示空态，绝不回退静态演示数据（避免误展示他人资产）
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleStatusToggle = async () => {
    if (!user) return;
    // 禁用原因必选（预设下拉，reasonKey 落库供 APP 登录报错多语言展示），补充说明选填
    if (user.status === 1 && !disableReasonKey) {
      setDisableError('请选择禁用原因');
      return;
    }
    // 落库：POST /admin/users/:id/status { status, reason, reasonKey }（后端同步生效，JWT 拦截禁用用户）
    const next = user.status === 1 ? 0 : 1;
    const reasonText = DISABLE_REASON_OPTIONS.find((item) => item.value === disableReasonKey)?.label ?? '';
    const reason = [reasonText, disableNote.trim()].filter(Boolean).join('：');
    try {
      const response = await apiClient.post(`/admin/users/${user.id}/status`, {
        status: next,
        reason: next === 0 ? reason : undefined,
        reasonKey: next === 0 ? disableReasonKey : undefined,
      });
      if (extractData<{ status: number }>(response)?.status !== next) {
        setToast({ message: '状态更新失败，请重试', type: 'error' });
        return;
      }
      // 操作日志由服务端落库（user_operation_logs），操作日志 Tab 直接查询真实记录
      setUser({ ...user, status: next });
      setDisableOpen(false);
      setDisableReasonKey('');
      setDisableNote('');
      setDisableError('');
      setToast({
        message: next === 1 ? '账号已启用' : '账号已禁用，用户端已即时生效',
        type: 'success',
      });
    } catch (error) {
      setToast({ message: extractMessage(error), type: 'error' });
    }
  };

  /** 账户限制通用提交（kind = deposit | trade）：开启需弹窗选原因，解除直接执行；均落操作日志（服务端） */
  const handleBanToggle = async (kind: 'deposit' | 'trade', enabled: boolean) => {
    if (!user) return;
    const reasonKey = kind === 'deposit' ? depositBanReasonKey : tradeBanReasonKey;
    const note = kind === 'deposit' ? depositBanNote : tradeBanNote;
    const setError = kind === 'deposit' ? setDepositBanError : setTradeBanError;
    if (enabled && !reasonKey) {
      setError('请选择限制原因');
      return;
    }
    // 原因文案 = 中文预设 label + 补充说明（reasonKey 落库供 APP 报错按用户语言翻译）
    const options = kind === 'deposit' ? DEPOSIT_BAN_REASON_OPTIONS : TRADE_BAN_REASON_OPTIONS;
    const reasonText = options.find((item) => item.value === reasonKey)?.label ?? '';
    const reason = [reasonText, note.trim()].filter(Boolean).join('：');
    try {
      // 落库：POST /admin/users/:id/deposit-ban | /trade-ban { enabled, reason, reasonKey }
      const response = await apiClient.post(`/admin/users/${user.id}/${kind}-ban`, {
        enabled,
        reason: enabled ? reason : undefined,
        reasonKey: enabled ? reasonKey : undefined,
      });
      const data = extractData<{ [key: string]: number }>(response);
      const statusField = kind === 'deposit' ? 'depositBanStatus' : 'tradeBanStatus';
      if (!data || data[statusField] !== (enabled ? 1 : 0)) {
        setToast({ message: '操作失败，请重试', type: 'error' });
        return;
      }
      setUser({
        ...user,
        ...(kind === 'deposit'
          ? { depositBanStatus: data.depositBanStatus, depositBanReasonKey: null, depositBanReason: null }
          : { tradeBanStatus: data.tradeBanStatus, tradeBanReasonKey: null, tradeBanReason: null }),
      } as MockUser);
      if (kind === 'deposit') {
        setDepositBanOpen(false);
        setDepositBanReasonKey('');
        setDepositBanNote('');
        setDepositBanError('');
      } else {
        setTradeBanOpen(false);
        setTradeBanReasonKey('');
        setTradeBanNote('');
        setTradeBanError('');
      }
      setToast({ message: enabled ? '限制已生效，用户端即时拦截' : '限制已解除', type: 'success' });
      await fetchUser(true);
    } catch (error) {
      setToast({ message: extractMessage(error), type: 'error' });
    }
  };

  const handleAccountsChange = (real: MockAccount) => {
    if (!user) return;
    setUser({ ...user, realAccount: real });
  };

  const openProfileEdit = () => {
    if (!user) return;
    setProfileNickname(user.nickname ?? '');
    setProfileAvatar(user.avatar ?? null);
    setProfileError('');
    setProfileOpen(true);
  };

  const handleProfileAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProfileError('请选择图片文件');
      return;
    }
    if (file.size > 512 * 1024) {
      setProfileError('图片请压缩至 512KB 以内后再上传');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setProfileAvatar(typeof reader.result === 'string' ? reader.result : null);
      setProfileError('');
    };
    reader.onerror = () => setProfileError('图片读取失败，请重试');
    reader.readAsDataURL(file);
  };

  const handleProfileSave = async () => {
    if (!user) return;
    if (!profileNickname.trim()) {
      setProfileError('昵称不能为空');
      return;
    }
    setProfileSaving(true);
    try {
      // 目标接口：PUT /admin/users/:id/profile（后台修改后 APP 端同步生效，变更落操作日志）
      await apiClient.put(`/admin/users/${user.id}/profile`, {
        nickname: profileNickname.trim(),
        avatar: profileAvatar ?? '',
      });
      setProfileOpen(false);
      await fetchUser(true);
      setToast({ message: '资料已更新，APP 端同步生效', type: 'success' });
    } catch (error) {
      setProfileError(extractMessage(error) || '保存失败，请重试');
    } finally {
      setProfileSaving(false);
    }
  };

  const openMail = () => {
    setMailTitle('');
    setMailContent('');
    setMailJumpPage('home');
    setMailCode('');
    setMailError('');
    setMailOpen(true);
  };

  const handleSendMail = async () => {
    if (!user) return;
    if (!mailTitle.trim() || !mailContent.trim()) {
      setMailError('标题与内容均必填');
      return;
    }
    // 跳转交易下单页必须配置定位品种
    if ((mailJumpPage === 'trade' || mailJumpPageWeb === '/trade') && !/^[A-Z0-9]{2,20}$/.test(mailCode.trim())) {
      setMailError('跳转品种代码须为 2~20 位字母/数字（如 BTC、ETH）');
      return;
    }
    // 真实落库：POST /admin/notifications/users/:id/messages（push_records + user_messages，APP 消息中心必达）
    setMailSending(true);
    try {
      await apiClient.post(`/admin/notifications/users/${user.id}/messages`, {
        title: mailTitle.trim(),
        content: mailContent.trim(),
        jumpPage: mailJumpPage,
        jumpPageWeb: mailJumpPageWeb,
        jumpParams:
          mailJumpPage === 'trade' || mailJumpPageWeb === '/trade' ? { code: mailCode.trim() } : undefined,
      });
      setMailOpen(false);
      setToast({ message: `站内信已发送至 ${user.nickname}（UID ${user.id}），APP 消息中心可查看`, type: 'success' });
    } catch (error) {
      setMailError(extractMessage(error) || '发送失败，请重试');
    } finally {
      setMailSending(false);
    }
  };

  const openRemarkEdit = () => {
    const remark = user ? remarkOf(user) : null;
    setRemarkTagsInput(remark?.tags.join('，') ?? '');
    setRemarkNoteInput(remark?.note ?? '');
    setRemarkOpen(true);
  };

  const handleSaveRemark = async () => {
    if (!user) return;
    const tags = remarkTagsInput
      .split(/[，,]/)
      .map((tag) => tag.trim())
      .filter(Boolean);
    if (!tags.length && !remarkNoteInput.trim()) {
      setToast({ message: '标签与备注至少填写一项', type: 'warning' });
      return;
    }
    // 落库：PUT /admin/users/:id/remark { tags, note }（变更同步落操作日志）
    try {
      await apiClient.put(`/admin/users/${user.id}/remark`, {
        tags,
        note: remarkNoteInput.trim(),
      });
      setRemarkOpen(false);
      setRemarkVersion((version) => version + 1);
      await fetchUser(true);
      setToast({ message: '运营备注已更新', type: 'success' });
    } catch (error) {
      setToast({ message: extractMessage(error, '保存失败，请稍后重试'), type: 'error' });
    }
  };

  if (loading) {
    return <div className="py-20 text-center text-sm text-slate-500">加载中...</div>;
  }

  if (!user) {
    return (
      <div className="space-y-4">
        <p className="py-10 text-center text-sm text-slate-500">用户不存在或已被删除</p>
        <div className="flex justify-center">
          <Button onClick={() => navigate('/users')}>返回用户列表</Button>
        </div>
      </div>
    );
  }

  const kyc = kycStatusMeta[user.kycStatus];
  const realNet = Number(user.realAccount.balance) + Number(user.realAccount.bonusUnlocked);
  // 可用余额 = 真实余额 + 已激活赠金 − 正在交易中的订单冻结资金（真实冻结 + 赠金冻结）
  const availableBalance =
    Number(user.realAccount.balance) -
    Number(user.realAccount.frozenBalance) +
    Number(user.realAccount.bonusUnlocked) -
    Number(user.realAccount.bonusFrozen);
  const nationality = user.profile.nationality;
  const security = securityOf(user);
  const remark = remarkOf(user);

  /** 资产卡片：USD 主展示 + 用户地区本币换算参考行（平台账户统一 USD 单币种记账）；info 为字段口径说明 */
  const AssetStat = ({ label, usd, tone, info }: { label: string; usd: number; tone: 'green' | 'cyan' | 'violet' | 'slate' | 'blue'; info?: string }) => (
    <StatCard
      label={label}
      info={info}
      value={
        <div>
          <div className="text-lg font-semibold">{formatUsdPrimary(usd)}</div>
          <div className="text-xs font-normal text-slate-500">{formatLocalApprox(usd, nationality) ?? '—'}</div>
        </div>
      }
      tone={tone}
    />
  );

  return (
    <div className="space-y-4">
      {/* 顶部：两行结构（身份信息 / 操作分组），避免徽章与按钮混排杂乱 */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex items-center gap-3">
            <Link
              to="/users"
              className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 transition hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              返回列表
            </Link>
            {/* 用户当前头像（APP 端可自行上传，后台同源核对） */}
            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100">
              {user.avatar ? (
                <img src={user.avatar} alt="avatar" className="h-full w-full object-cover" />
              ) : (
                <span className="text-base font-semibold text-slate-500">{(user.nickname || `U${user.id}`).slice(0, 1).toUpperCase()}</span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-semibold text-slate-950">{user.nickname}</h1>
                <StatusBadge tone="slate">UID {user.id}</StatusBadge>
                {/* 账户状态与限制徽章：状态 → 限制（红）相邻展示，一眼识别风险 */}
                <StatusBadge tone={user.status === 1 ? 'green' : 'red'}>
                  {user.status === 1 ? '正常' : '禁用'}
                </StatusBadge>
                {(user.depositBanStatus ?? 0) === 1 && <StatusBadge tone="red">禁止出入金</StatusBadge>}
                {(user.tradeBanStatus ?? 0) === 1 && <StatusBadge tone="red">禁止交易</StatusBadge>}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <StatusBadge tone={kyc.tone}>实名{kyc.text}</StatusBadge>
                <StatusBadge tone="violet">{registerChannelText[user.registerChannel]}</StatusBadge>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* 常规操作 */}
            <Button variant="primary" onClick={() => navigate(`/service-chat?userId=${user.id}`)}>
              <MessagesSquare className="h-4 w-4" />
              联系客户
            </Button>
            <Button onClick={openProfileEdit}>
              <UserPen className="h-4 w-4" />
              编辑资料
            </Button>
            <Button onClick={openMail}>
              <Mail className="h-4 w-4" />
              发送站内信
            </Button>
            <Button onClick={() => void fetchUser()}>
              <RefreshCw className="h-4 w-4" />
              刷新
            </Button>
            {/* 分组分隔：左侧常规操作 / 右侧高危操作 */}
            <div className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />
            {user.status === 1 ? (
              <Button variant="danger" onClick={() => setDisableOpen(true)}>
                <ShieldOff className="h-4 w-4" />
                禁用账号
              </Button>
            ) : (
              <Button variant="success" onClick={handleStatusToggle}>
                <ShieldCheck className="h-4 w-4" />
                启用账号
              </Button>
            )}
            {/* 账户限制（高危操作）：禁止出入金（入金接口拦截）/ 禁止交易（仅真实账户下单拦截），均支持开启与解除 */}
            {(user.depositBanStatus ?? 0) === 0 ? (
              <Button variant="danger" onClick={() => setDepositBanOpen(true)}>
                <BanknoteArrowDown className="h-4 w-4" />
                禁止出入金
              </Button>
            ) : (
              <Button variant="success" onClick={() => void handleBanToggle('deposit', false)}>
                <BanknoteArrowUp className="h-4 w-4" />
                解除出入金限制
              </Button>
            )}
            {(user.tradeBanStatus ?? 0) === 0 ? (
              <Button variant="danger" onClick={() => setTradeBanOpen(true)}>
                <ChartNoAxesColumnDecreasing className="h-4 w-4" />
                禁止交易
              </Button>
            ) : (
              <Button variant="success" onClick={() => void handleBanToggle('trade', false)}>
                <ChartNoAxesColumnIncreasing className="h-4 w-4" />
                解除交易限制
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-4 xl:grid-cols-9">
        <StatCard
          label="注册账号"
          info="用户注册时绑定的手机号/邮箱（脱敏展示）及登录密码设置状态。注销申请中的账号会额外展示「注销申请中」标记。"
          value={
            <div className="space-y-1 text-sm font-semibold">
              <div className="space-y-0.5">
                {user.phone && user.phone !== '-' ? <div>{maskPhone(user.phone)}</div> : null}
                {user.email ? <div className="text-xs font-normal text-slate-600">{user.email}</div> : null}
                {(!user.phone || user.phone === '-') && !user.email && (
                  <div className="text-xs font-normal text-slate-400">未绑定</div>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                <StatusBadge tone={(user.hasPassword ?? true) ? 'green' : 'slate'}>
                  登录密码{(user.hasPassword ?? true) ? '已设置' : '未设置'}
                </StatusBadge>
                {security.deletionStatus === 'pending' && <StatusBadge tone="yellow">注销申请中</StatusBadge>}
              </div>
            </div>
          }
          tone="blue"
        />
        <AssetStat label="净值" usd={realNet} tone="green" info="真实账户总权益 = 真实余额 + 已解锁赠金。含正在交易中订单占用的冻结资金，是用户在该平台的总资产口径。" />
        {/* 今日真实账户盈亏：按用户所选国家时区的交易日统计已平仓真实订单盈亏（后端下发） */}
        <AssetStat label="今日真实账户盈亏" usd={Number(user.todayRealPnl ?? 0)} tone="cyan" info="今日已平仓的真实账户订单盈亏合计（不含模拟账户），按用户所选国家时区计算交易日，由后端实时统计。" />
        <AssetStat label="可用余额" usd={availableBalance} tone="cyan" info="当前可自由支配的资金 = 真实余额 + 已解锁赠金 − 交易中订单冻结资金（真实冻结 + 赠金冻结）。可用于出金申请与新建订单。" />
        <AssetStat
          label="可取金额"
          usd={Math.max(0, Number(user.realAccount.balance) - Number(user.realAccount.frozenBalance))}
          tone="cyan"
          info="满足出金条件的资金 = 真实余额 − 冻结资金（不含赠金，赠金不可出金）。与用户列表「可取金额」列同口径，同时作为赠金解锁的抵押基数（可取金额 × 4 = 赠金解锁上限）。"
        />
        <AssetStat label="累计出金" usd={user.realAccount.totalWithdrawal} tone="cyan" info="该用户历史上所有出金成功到账的金额合计（仅统计审核通过并打款成功的订单，不含处理中/失败订单）。" />
        <AssetStat label="累计入金" usd={user.realAccount.totalDeposit} tone="violet" info="该用户历史上所有入金成功的金额合计（仅统计审核通过到账的入金，不含处理中/失败记录）。" />
        <AssetStat label="已解锁赠金" usd={user.realAccount.bonusUnlocked} tone="violet" info="已完成活动条件（如流水要求）并解锁到账的赠金。已解锁赠金可参与交易，其盈亏计入真实账户，但出金前需满足对应活动的流水要求。" />
        <AssetStat label="模拟账户余额" usd={user.demoAccount.balance} tone="slate" info="模拟账户资金余额，仅用于练习交易，与真实资金完全隔离，不可出金、不可与真实账户互转。" />
      </div>

      <div className="rounded-md border border-slate-200 bg-white px-4 py-3" key={remarkVersion}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-slate-950">运营备注</span>
            {remark.tags.map((tag) => (
              <StatusBadge key={tag} tone="violet">{tag}</StatusBadge>
            ))}
            {!remark.tags.length && <span className="text-xs text-slate-400">暂无标签</span>}
          </div>
          <Button className="h-8 shrink-0 px-2 text-xs" onClick={openRemarkEdit}>
            <Pencil className="h-3.5 w-3.5" />
            编辑
          </Button>
        </div>
        {remark.note && <p className="mt-1.5 text-sm text-slate-600">{remark.note}</p>}
        {remark.updateTime && <p className="mt-1 text-xs text-slate-400">更新时间：{remark.updateTime}</p>}
      </div>

      <div className="rounded-md border border-slate-200 bg-white">
        <div className="flex flex-wrap gap-1 border-b border-slate-200 px-3 pt-2">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`rounded-t-md border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                activeTab === tab.key
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="p-4">
          {activeTab === 'profile' && (
            <ProfileTab
              user={user}
              onReviewed={() => void fetchUser()}
              onToast={(message, type) => setToast({ message, type: type ?? 'success' })}
            />
          )}
          {activeTab === 'bank' && <BankTab user={user} />}
          {activeTab === 'asset' && (
            <AssetTab user={user} onAccountsChange={handleAccountsChange} onToast={(message, type) => setToast({ message, type: type ?? 'success' })} />
          )}
          {activeTab === 'flows' && <FundFlowTab user={user} />}
          {activeTab === 'bonus' && <BonusTab user={user} />}
          {activeTab === 'orders' && <OrdersTab user={user} />}
          {activeTab === 'invites' && <InviteTab user={user} />}
          {activeTab === 'security' && <SecurityTab user={user} onToast={(message, type) => setToast({ message, type: type ?? 'success' })} />}
          {activeTab === 'audit' && <AuditTab user={user} />}
        </div>
      </div>

      {disableOpen && (
        <ConfirmDialog
          title="禁用账号"
          message={
          <div className="space-y-2">
            <p>
              确认禁用用户 <span className="font-medium text-slate-950">{user.nickname}</span>（UID {user.id}）？
              禁用后用户将无法登录与交易。
            </p>
            <div>
              <label className="mb-1 block text-xs text-slate-500">禁用原因（必选，写入操作日志，用户端登录报错按其语言展示）</label>
              <select
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                value={disableReasonKey}
                onChange={(event) => setDisableReasonKey(event.target.value)}
              >
                <option value="">请选择禁用原因</option>
                {DISABLE_REASON_OPTIONS.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">补充说明（选填，与所选原因一并写入操作日志）</label>
              <textarea
                className={`${textareaClass} w-full`}
                rows={2}
                value={disableNote}
                onChange={(event) => setDisableNote(event.target.value)}
                placeholder="补充说明（选填），例如涉及订单号 / 风控工单号"
              />
            </div>
            {disableError && <p className="text-xs text-rose-600">{disableError}</p>}
          </div>
        }
        danger
        confirmText="确认禁用"
        onCancel={() => {
          setDisableOpen(false);
          setDisableError('');
        }}
        onConfirm={handleStatusToggle}
        />
      )}

      {depositBanOpen && (
        <BanDialog
          title="禁止出入金"
          description={`确认禁止用户 ${user.nickname}（UID ${user.id}）出入金？生效后用户在 APP 提交入金将被拦截并按其语言提示原因（高危操作，写入操作日志）。`}
          options={DEPOSIT_BAN_REASON_OPTIONS}
          reasonKey={depositBanReasonKey}
          note={depositBanNote}
          error={depositBanError}
          onReasonChange={setDepositBanReasonKey}
          onNoteChange={setDepositBanNote}
          onCancel={() => {
            setDepositBanOpen(false);
            setDepositBanError('');
          }}
          onConfirm={() => void handleBanToggle('deposit', true)}
        />
      )}

      {tradeBanOpen && (
        <BanDialog
          title="禁止交易"
          description={`确认禁止用户 ${user.nickname}（UID ${user.id}）交易？仅限定真实账户（模拟账户不受影响），生效后用户在 APP 真实账户下单将被拦截并按其语言提示原因（高危操作，写入操作日志）。`}
          options={TRADE_BAN_REASON_OPTIONS}
          reasonKey={tradeBanReasonKey}
          note={tradeBanNote}
          error={tradeBanError}
          onReasonChange={setTradeBanReasonKey}
          onNoteChange={setTradeBanNote}
          onCancel={() => {
            setTradeBanOpen(false);
            setTradeBanError('');
          }}
          onConfirm={() => void handleBanToggle('trade', true)}
        />
      )}

      {mailOpen && (
        <Modal
          title={`发送站内信 · ${user.nickname}（UID ${user.id}）`}
          onClose={() => setMailOpen(false)}
          widthClass="max-w-md"
          footer={
            <>
              <Button onClick={() => setMailOpen(false)}>取消</Button>
              <Button variant="primary" disabled={mailSending} onClick={() => void handleSendMail()}>
                {mailSending ? '发送中...' : '发送'}
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <div>
              <label className="mb-1 block text-xs text-slate-500">标题（必填）</label>
              <input
                className={`${fieldClass} w-full`}
                value={mailTitle}
                onChange={(event) => setMailTitle(event.target.value)}
                placeholder="例如：关于您出金申请的补充说明"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">内容（必填）</label>
              <textarea
                className={`${textareaClass} w-full`}
                rows={5}
                value={mailContent}
                onChange={(event) => setMailContent(event.target.value)}
                placeholder="站内信正文，用户将在 APP 消息中心收到"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">跳转页面（APP）</label>
              <select
                className={`${fieldClass} w-full min-w-0`}
                value={mailJumpPage}
                onChange={(event) => setMailJumpPage(event.target.value)}
              >
                {JUMP_PAGE_OPTIONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.value} — {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">跳转页面（Web）</label>
              <select
                className={`${fieldClass} w-full min-w-0`}
                value={mailJumpPageWeb}
                onChange={(event) => setMailJumpPageWeb(event.target.value)}
              >
                {WEB_JUMP_PAGE_OPTIONS.map((item) => (
                  <option key={item.value || 'auto'} value={item.value}>
                    {item.value ? `${item.value} — ${item.label}` : item.label}
                  </option>
                ))}
              </select>
            </div>
            {(mailJumpPage === 'trade' || mailJumpPageWeb === '/trade') && (
              <div>
                <label className="mb-1 block text-xs text-slate-500">
                  跳转品种代码（必填，用户点击消息直达该品种下单页）
                </label>
                <input
                  className={`${fieldClass} w-full font-mono uppercase`}
                  value={mailCode}
                  onChange={(event) => setMailCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="例如：BTC、ETH"
                  maxLength={20}
                />
              </div>
            )}
            {mailError && <p className="text-xs text-rose-600">{mailError}</p>}
            <p className="text-xs text-slate-400">发送后用户将在 APP 消息中心立即收到（站内信必达）</p>
          </div>
        </Modal>
      )}

      {remarkOpen && (
        <Modal
          title={`编辑运营备注 · UID ${user.id}`}
          onClose={() => setRemarkOpen(false)}
          widthClass="max-w-md"
          footer={
            <>
              <Button onClick={() => setRemarkOpen(false)}>取消</Button>
              <Button variant="primary" onClick={handleSaveRemark}>保存</Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <div>
              <label className="mb-1 block text-xs text-slate-500">标签（用逗号分隔，可为空）</label>
              <input
                className={`${fieldClass} w-full`}
                value={remarkTagsInput}
                onChange={(event) => setRemarkTagsInput(event.target.value)}
                placeholder="例如：大客户，高频交易"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">备注（可为空）</label>
              <textarea
                className={`${textareaClass} w-full`}
                rows={4}
                value={remarkNoteInput}
                onChange={(event) => setRemarkNoteInput(event.target.value)}
                placeholder="内部可见，不出现在 APP 端"
              />
            </div>
          </div>
        </Modal>
      )}

      {profileOpen && (
        <Modal
          title={`编辑用户资料 · ${user.nickname}（UID ${user.id}）`}
          onClose={() => setProfileOpen(false)}
          widthClass="max-w-md"
          footer={
            <>
              <Button onClick={() => setProfileOpen(false)}>取消</Button>
              <Button variant="primary" disabled={profileSaving} onClick={() => void handleProfileSave()}>
                {profileSaving ? '保存中...' : '保存'}
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-slate-600">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100">
                {profileAvatar ? (
                  <img src={profileAvatar} alt="avatar preview" className="h-full w-full object-cover" />
                ) : (
                  <span className="text-base font-semibold text-slate-500">{(profileNickname || `U${user.id}`).slice(0, 1).toUpperCase()}</span>
                )}
              </div>
              <div>
                <label className="inline-flex h-8 cursor-pointer items-center rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-700 transition hover:bg-slate-50">
                  上传新头像
                  <input type="file" accept="image/*" className="hidden" onChange={handleProfileAvatarChange} />
                </label>
                <p className="mt-1 text-xs text-slate-400">支持 JPG/PNG，512KB 以内；清空头像可置为默认</p>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">昵称（APP 端同步展示）</label>
              <input
                className={`${fieldClass} w-full`}
                value={profileNickname}
                onChange={(event) => setProfileNickname(event.target.value)}
                placeholder="请输入昵称"
              />
            </div>
            {profileError && <p className="text-xs text-rose-600">{profileError}</p>}
            <p className="text-xs text-slate-400">保存后 APP 端个人信息页同步生效，变更将写入操作日志。</p>
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

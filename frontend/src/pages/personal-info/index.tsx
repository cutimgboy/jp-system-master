import { useEffect, useState } from 'react';
import { devWarnOnce } from '../../utils/devLog';
import { ChevronLeft, ChevronRight, Check, Copy, Edit2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { apiClient, extractData } from '../../utils/api';
import { Toast } from '../../components/Toast';
import { getLocale, tx } from "../../i18n/text";
import { compressImageFile } from '../../utils/image';
import { fetchCountryConfigs, countryNameFor, FALLBACK_COUNTRY_CONFIG, type CountryConfig } from '../../services/countryConfig';
import {
  accountOpenStepPath,
  fetchAccountOpen,
  resolveFirstIncompleteStep,
  type AccountOpenRecord,
} from '../account-open/service';
interface UserInfo {
  id: number;
  phone: string | null;
  email: string | null;
  nickname: string | null;
  avatar: string | null;
  status: number;
  createTime?: string | null;
  // 开户资料派生字段（与后台用户详情-开户信息管理同源）
  country?: string | null;
  kycStatus?: number;
  kycRemark?: string | null;
  addressStatus?: number;
  addressRemark?: string | null;
  baseCurrency?: string | null;
}
export function PersonalInfo() {
  const navigate = useNavigate();
  // 保存资料后同步刷新全局登录态用户（AuthContext）：社区排名栏等消费 user.avatar 的页面立即与已上传头像一致
  const { refreshUser } = useAuth();
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'warning';
  } | null>(null);
  const [editForm, setEditForm] = useState({
    nickname: '',
    avatar: ''
  });
  // 国家配置列表：用于把开户资料里的国家代码翻译成展示名（未命中时仅展示代码）
  const [countryConfigs, setCountryConfigs] = useState<CountryConfig[]>([]);
  // 开户记录：认证入口跳转需按开户流程顺序推算第一个未完成节点
  const [openRecord, setOpenRecord] = useState<AccountOpenRecord | null>(null);
  useEffect(() => {
    void fetchCountryConfigs().then(list => setCountryConfigs(Array.isArray(list) ? list : []));
    void fetchAccountOpen().then(record => {
      if (record) setOpenRecord(record);
    });
  }, []);
  useEffect(() => {
    const fetchUserInfo = async () => {
      try {
        const response = await apiClient.get('/user/info');
        const userData = extractData<UserInfo>(response);
        if (userData) {
          setUserInfo(userData);
          setEditForm({
            nickname: userData.nickname || '',
            avatar: userData.avatar || ''
          });
        }
      } catch (error) {
        devWarnOnce(tx("获取用户信息失败:"), error);
      }
    };
    void fetchUserInfo();
  }, []);
  const handleCancel = () => {
    setIsEditing(false);
    setEditForm({
      nickname: userInfo?.nickname || '',
      avatar: userInfo?.avatar || ''
    });
  };
  const handleSave = async () => {
    setLoading(true);
    try {
      const response = await apiClient.put('/user/info', editForm);
      const userData = extractData<UserInfo>(response);
      if (userData) {
        setUserInfo(userData);
        setIsEditing(false);
        // 全局用户态同步：昵称/头像变更后立刻刷新 AuthContext 与 localStorage 缓存
        void refreshUser().catch(() => {});
        setToast({
          message: tx("保存成功"),
          type: 'success'
        });
      } else {
        setToast({
          message: tx("保存失败"),
          type: 'error'
        });
      }
    } catch (error) {
      devWarnOnce(tx("更新用户信息失败:"), error);
      setToast({
        message: tx("保存失败，请重试"),
        type: 'error'
      });
    } finally {
      setLoading(false);
    }
  };
  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const avatar = await compressImageFile(file, {
        maxDimension: 512,
        quality: 0.8
      });
      setEditForm(prev => ({
        ...prev,
        avatar
      }));
    } catch (error) {
      setToast({
        message: tx("头像读取失败，请重新上传"),
        type: 'error'
      });
    } finally {
      event.target.value = '';
    }
  };
  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setToast({
        message: tx("复制成功"),
        type: 'success'
      });
    } catch (error) {
      setToast({
        message: tx("复制失败"),
        type: 'error'
      });
    }
  };
  const maskEmail = (email?: string | null) => {
    if (!email) return tx("未绑定");
    const [name, domain] = email.split('@');
    if (!domain) return email;
    return `${name.slice(0, 2)}***@${domain}`;
  };
  const formatDate = (value?: string | null) => {
    if (!value) return '-';
    return new Date(value).toLocaleString(getLocale(), {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
  };
  const avatarText = (userInfo?.nickname || userInfo?.phone || 'U').slice(0, 1).toUpperCase();
  // 国家/地区：开户资料居住国家（可能存代码或中文名，与 resolveActiveCountry 匹配口径一致），
  // 经国家配置按当前语言本地化（zh 显示中文名、其他语言显示英文名）；未登录/未开户回退越南演示值
  const countryDisplay = (() => {
    const raw = String(userInfo?.country || '').trim();
    if (!raw) return `${countryNameFor(FALLBACK_COUNTRY_CONFIG, getLocale())} (VN)`;
    const upper = raw.toUpperCase();
    const matched = countryConfigs.find(item =>
      item.countryCode === upper
      || item.countryNameZh === raw
      || item.countryNameEn.toLowerCase() === raw.toLowerCase());
    return matched
      ? `${countryNameFor(matched, getLocale())} (${matched.countryCode})`
      : raw;
  })();
  // 基础货币：国家配置的默认展示币种（后端 baseCurrency 下发），回退 USD
  const baseCurrencyDisplay = userInfo?.baseCurrency || 'USD';
  // 身份认证状态：-1/未提交=未认证，0=审核中，1=已认证，2=已拒绝；未登录（游客）回退已认证演示值
  const kycStatus = userInfo?.kycStatus;
  const kycMeta = userInfo && (kycStatus === undefined || kycStatus === null || kycStatus === -1)
    ? { label: tx("未认证"), badge: 'border-white/15 bg-white/5 text-[#8a8a93]' }
    : userInfo && kycStatus === 0
      ? { label: tx("审核中"), badge: 'border-[#f59e0b]/20 bg-[#f59e0b]/10 text-[#f59e0b]' }
      : userInfo && kycStatus === 2
        ? { label: tx("已拒绝"), badge: 'border-[#ef4444]/20 bg-[#ef4444]/10 text-[#ef4444]' }
        : { label: tx("已认证"), badge: 'border-[#10b981]/20 bg-[#10b981]/10 text-[#10b981]' };
  // 地址认证状态：与身份认证同一套状态机（user_account_open.addressStatus）
  const addressStatus = userInfo?.addressStatus;
  const addressMeta = userInfo && (addressStatus === undefined || addressStatus === null || addressStatus === -1)
    ? { label: tx("未认证"), badge: 'border-white/15 bg-white/5 text-[#8a8a93]' }
    : userInfo && addressStatus === 0
      ? { label: tx("审核中"), badge: 'border-[#f59e0b]/20 bg-[#f59e0b]/10 text-[#f59e0b]' }
      : userInfo && addressStatus === 2
        ? { label: tx("已拒绝"), badge: 'border-[#ef4444]/20 bg-[#ef4444]/10 text-[#ef4444]' }
        : { label: tx("已认证"), badge: 'border-[#10b981]/20 bg-[#10b981]/10 text-[#10b981]' };
  // 认证入口跳转：未认证/已拒绝 → 进入开户流程补办，但开户流程有顺序，
  // 若身份/地址认证之前的节点未完成，先跳到第一个未完成节点（开户记录拉取失败时回退流程入口）
  const kycPending = Boolean(userInfo) && (kycStatus === -1 || kycStatus === 2);
  const addressPending = Boolean(userInfo) && (addressStatus === -1 || addressStatus === 2);
  const accountOpenTargetPath = () => {
    if (openRecord) {
      // 与「我的」页口径一致：跳过/审核中/已拒绝都不视为完成。
      // 缺省参数下 submitted=true 会直接返回 done，导致身份认证被拒的用户点进去落到开通成功页
      return accountOpenStepPath(resolveFirstIncompleteStep(openRecord, { skipCountsAsDone: false, pendingCountsAsDone: false }));
    }
    return '/account-open';
  };
  const verifyEntryCls = 'flex items-center gap-2 text-end transition-colors hover:text-white';
  return <div className="min-h-screen bg-[#09090b] text-white">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={() => navigate(-1)} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium">{tx("个人信息")}</h1>
        {isEditing ? <button onClick={handleCancel} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10">
            <X size={20} />
          </button> : <button onClick={() => setIsEditing(true)} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10">
            <Edit2 size={18} />
          </button>}
      </div>

      <div className="px-5 pb-28 pt-4">
        <div className="mb-4 rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-2 shadow-sm">
          <InfoRow label={tx("头像")} noBorder={false}>
            <label className={`flex items-center gap-3 ${isEditing ? 'cursor-pointer' : ''}`}>
              {isEditing ? <input type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} /> : null}
              <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-gradient-to-br from-[#6c48f5]/40 to-[#14141c]">
                {(isEditing ? editForm.avatar : userInfo?.avatar) ? <img src={(isEditing ? editForm.avatar : userInfo?.avatar) || ''} alt="avatar" className="h-full w-full object-cover" /> : <span className="text-[18px] font-bold">{avatarText}</span>}
              </div>
              {isEditing ? <ChevronRight size={16} className="rtl:rotate-180 text-[#8a8a93]"  /> : null}
            </label>
          </InfoRow>

          <InfoRow label="UID">
            <div className="flex items-center gap-2">
              <span className="text-[14px] text-[#8a8a93]">{userInfo?.id || '-'}</span>
              {userInfo?.id ? <button onClick={() => handleCopy(String(userInfo.id))} className="rounded-md p-1 transition-colors hover:bg-white/10">
                  <Copy size={14} className="text-[#8a8a93]" />
                </button> : null}
            </div>
          </InfoRow>

          <InfoRow label={tx("昵称")}>
            {isEditing ? <input value={editForm.nickname} onChange={event => setEditForm(prev => ({
            ...prev,
            nickname: event.target.value
          }))} placeholder={tx("请输入昵称")} className="w-[180px] rounded-[12px] border border-white/10 bg-[#09090b] px-3 py-2 text-end text-[14px] text-white outline-none focus:border-[#6c48f5]/50" /> : <span className="text-[14px] text-[#8a8a93]">{userInfo?.nickname || tx("未设置")}</span>}
          </InfoRow>

          <InfoRow label={tx("国家/地区")}>
            <span className="text-[14px] text-[#8a8a93]">{countryDisplay}</span>
          </InfoRow>

          <InfoRow label={tx("基础货币")} noBorder>
            <span className="text-[14px] text-[#8a8a93]">{baseCurrencyDisplay}</span>
          </InfoRow>
        </div>

        <div className="mb-4 rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-2 shadow-sm">
          <InfoRow label={tx("身份认证")}>
            <button
              type="button"
              onClick={kycPending ? () => navigate(accountOpenTargetPath()) : undefined}
              className={verifyEntryCls}
            >
              <span className={`rounded-full border px-2 py-0.5 text-[13px] ${kycMeta.badge}`}>{kycMeta.label}</span>
              {kycPending ? <ChevronRight className="rtl:rotate-180" size={16}  /> : null}
            </button>
          </InfoRow>
          {userInfo?.kycStatus === 2 && userInfo?.kycRemark ? <div className="-mx-4 px-4 pb-3 text-end text-[12px] text-[#ef4444]">
              {tx("拒绝原因")}：{tx(userInfo.kycRemark)}
            </div> : null}
          <InfoRow label={tx("地址认证")}>
            <button
              type="button"
              onClick={addressPending ? () => navigate(accountOpenTargetPath()) : undefined}
              className={verifyEntryCls}
            >
              <span className={`rounded-full border px-2 py-0.5 text-[13px] ${addressMeta.badge}`}>{addressMeta.label}</span>
              {addressPending ? <ChevronRight className="rtl:rotate-180" size={16}  /> : null}
            </button>
          </InfoRow>
          {userInfo?.addressStatus === 2 && userInfo?.addressRemark ? <div className="-mx-4 px-4 pb-3 text-end text-[12px] text-[#ef4444]">
              {tx("拒绝原因")}：{tx(userInfo.addressRemark)}
            </div> : null}
          <InfoRow label={tx("手机绑定")}>
            <button type="button" onClick={() => navigate('/bind-phone')} className="flex items-center gap-2 text-end text-[14px] text-[#8a8a93] transition-colors hover:text-white">
              <span>{userInfo?.phone || tx("未绑定")}</span>
              <ChevronRight className="rtl:rotate-180" size={16}  />
            </button>
          </InfoRow>
          <InfoRow label={tx("邮箱绑定")} noBorder>
            <button type="button" onClick={() => navigate('/bind-email')} className="flex items-center gap-2 text-end text-[14px] text-[#8a8a93] transition-colors hover:text-white">
              <span>{maskEmail(userInfo?.email)}</span>
              <ChevronRight className="rtl:rotate-180" size={16}  />
            </button>
          </InfoRow>
        </div>

        <div className="rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-2 shadow-sm">
          <InfoRow label={tx("注册时间")} noBorder>
            <span className="text-[14px] text-[#8a8a93]">{formatDate(userInfo?.createTime)}</span>
          </InfoRow>
        </div>
      </div>

      {isEditing && <div className="fixed bottom-0 start-0 end-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/95 to-transparent p-5 pt-10">
          <button onClick={handleSave} disabled={loading} className="flex h-[52px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#6c48f5] text-[16px] font-medium text-white shadow-[0_4px_16px_rgba(108,72,245,0.3)] transition-colors hover:bg-[#5a3bd9] disabled:opacity-50">
            <Check size={20} />
            {loading ? tx("保存中...") : tx("保存修改")}
          </button>
        </div>}
    </div>;
}
function InfoRow({
  label,
  children,
  noBorder = false
}: {
  label: string;
  children: React.ReactNode;
  noBorder?: boolean;
}) {
  return <div className={`-mx-4 flex items-center justify-between px-4 py-4 ${noBorder ? '' : 'border-b border-white/5'}`}>
      <span className="text-[15px] font-medium text-white/90">{label}</span>
      {children}
    </div>;
}

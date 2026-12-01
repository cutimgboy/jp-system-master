import { useEffect, useState } from 'react';
import { devWarnOnce } from '../../utils/devLog';
import { Bell, CheckCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { apiClient, extractData } from '../../utils/api';
import { tx, getCurrentLanguage } from "../../i18n/text";

interface Message {
  id: number;
  title: string;
  content: string;
  jumpPage: string;
  jumpParams: Record<string, unknown> | null;
  type: 'success' | 'warning' | 'info' | 'celebration';
  isRead: number;
  createTime: string;
}

/** 后端 jumpPage → APP 路由映射（与 backend notification-templates 保持一致） */
function jumpRouteOf(message: Message): string | null {
  const params = message.jumpParams ?? {};
  const query = Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
    .join('&');
  const withQuery = (path: string) => (query ? `${path}?${query}` : path);
  switch (message.jumpPage) {
    case 'home':
      return '/';
    case 'newbie':
      return '/newbie-tasks';
    case 'challenge':
      return '/challenge';
    case 'profile/security':
      return '/change-password';
    case 'assets':
      return '/fund-records';
    case 'deposit':
      return '/deposit';
    case 'withdraw':
      return '/withdraw';
    case 'orders':
      return '/positions';
    case 'order': {
      // 条件单撤单/过期/触发失败：直达对应订单详情（后端 jumpParams 携带 orderId）
      const orderId = Number(params.orderId);
      return Number.isFinite(orderId) && orderId > 0 ? `/positions/order/${orderId}` : '/positions';
    }
    case 'invite':
      return '/invite';
    case 'rebate':
      return '/invite';
    case 'checkin':
      return '/checkin';
    case 'kyc': {
      // KYC/认证类通知直接进入开户流程对应认证重提页：
      // 地址认证被拒的推送带 step=address（后端 jumpParams），默认进身份认证
      const step = params.step === 'address' ? 'address' : 'identity';
      return `/account-open?step=${step}`;
    }
    case 'trade': {
      // 后台配置的定位参数是 code（品种代码），交易页读取的是 stock 参数，此处做映射
      const converted = Object.entries(params).map(([key, value]) => [key === 'code' ? 'stock' : key, value]);
      const tradeQuery = converted.map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`).join('&');
      return tradeQuery ? `/trading?${tradeQuery}` : '/trading';
    }
    case 'market':
      return withQuery('/market');
    default:
      return null;
  }
}

const formatTime = (value: string | null | undefined) => {
  if (!value) return '';
  return value.replace('T', ' ').slice(0, 16);
};

export function MessageCenter() {
  const navigate = useNavigate();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    void fetchMessages();
  }, []);
  const fetchMessages = async () => {
    try {
      setLoading(true);
      // 按用户当前语言拉取：后端按多语言快照选取对应语言，缺失语言英文兜底
      const response = await apiClient.get(`/api/user/messages?lang=${encodeURIComponent(getCurrentLanguage())}`);
      const data = extractData<{ items: Message[]; unreadCount: number }>(response);
      setMessages(Array.isArray(data?.items) ? data.items : []);
      // 广播红点同步（HeaderActions 监听）
      window.dispatchEvent(new Event('app:messages-updated'));
    } catch (error) {
      devWarnOnce(tx("获取消息失败:"), error);
      setMessages([]);
    } finally {
      setLoading(false);
    }
  };
  const unreadCount = messages.filter((message) => !message.isRead).length;

  const markRead = async (id: number) => {
    setMessages((prev) => prev.map((message) => (message.id === id ? { ...message, isRead: 1 } : message)));
    try {
      await apiClient.post('/api/user/messages/read', { ids: [id] });
      window.dispatchEvent(new Event('app:messages-updated'));
    } catch (error) {
      devWarnOnce(tx("标记已读失败:"), error);
    }
  };

  const markAllRead = async () => {
    setMessages((prev) => prev.map((message) => ({ ...message, isRead: 1 })));
    try {
      await apiClient.post('/api/user/messages/read', { all: true });
      window.dispatchEvent(new Event('app:messages-updated'));
    } catch (error) {
      devWarnOnce(tx("标记已读失败:"), error);
    }
  };

  const handleOpen = (message: Message) => {
    void markRead(message.id);
    const route = jumpRouteOf(message);
    if (route) {
      navigate(route);
      return;
    }
    // 无跳转映射时停留在消息中心
  };

  return <div className="min-h-screen bg-[#09090b] text-white">
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={() => navigate(-1)} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium">{tx("消息中心")}</h1>
        {unreadCount > 0 ? (
          <button
            onClick={() => void markAllRead()}
            title={tx("全部已读")}
            aria-label={tx("全部已读")}
            className="flex h-10 w-10 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10"
          >
            <CheckCheck size={22} />
          </button>
        ) : <div className="w-10" />}
      </div>

      <div className="px-5 pb-10 pt-6">
        {loading ? <div className="rounded-[20px] border border-white/10 bg-[#14141c] py-12 text-center text-[#8a8a93]">{tx("加载中...")}</div> : messages.length === 0 ? <div className="flex flex-col items-center justify-center rounded-[20px] border border-dashed border-white/10 bg-[#14141c] px-6 py-14 text-center">
            <Bell size={44} className="mb-4 text-white/20" />
            <p className="text-[15px] font-medium text-white">{tx("暂无消息")}</p>
          </div> : <div className="space-y-4">
            {messages.map((message, index) => {
          const route = jumpRouteOf(message);
          return <motion.div key={message.id} initial={{
            opacity: 0,
            y: 12
          }} animate={{
            opacity: 1,
            y: 0
          }} transition={{
            duration: 0.28,
            delay: Math.min(index * 0.03, 0.18)
          }} onClick={() => handleOpen(message)} className={`relative cursor-pointer overflow-hidden rounded-[16px] border bg-[#14141c]/90 p-5 shadow-sm transition-colors hover:bg-[#14141c] ${message.isRead ? 'border-white/5' : 'border-white/10'}`}>
                  <div className="relative z-10">
                    <div className="flex items-start gap-2">
                      <h3 className="text-[16px] font-semibold leading-snug text-white">{message.title}</h3>
                      {!message.isRead && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#f43f5e]" />}
                    </div>

                    <p className="mt-2 text-[14px] leading-6 text-white/72">{message.content}</p>

                    <div className="mt-4 flex items-center justify-between gap-3">
                      {message.createTime && <p className="shrink-0 text-[11px] text-white/35">{formatTime(message.createTime)}</p>}
                      {route && <div className="group flex h-8 shrink-0 items-center gap-1 rounded-full bg-[#6c48f5]/15 px-3.5 transition-colors hover:bg-[#6c48f5]/25 active:scale-95">
                        <span className="text-[12px] font-semibold text-[#a58dff]">{tx("查看详情")}</span>
                        <ChevronRight size={14} className="rtl:rotate-180 shrink-0 text-[#a58dff] transition-transform duration-200 group-hover:translate-x-0.5" />
                      </div>}
                    </div>
                  </div>
                </motion.div>;
        })}
          </div>}
      </div>
    </div>;
}

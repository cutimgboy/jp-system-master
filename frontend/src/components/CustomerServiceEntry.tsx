import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Headset } from 'lucide-react';
import { tx } from '../i18n/text';
import { fetchServiceUnread } from '../services/customerService';

/**
 * 专属客服入口按钮（带未读红点）：
 * 用于「我的」页顶部（搜索左侧）与存入资金/提取资金/意见反馈页顶部右侧。
 * 未读数 5s 轮询；聊天页拉取消息后广播 app:service-chat-updated 即时清零。
 */
export function CustomerServiceEntry({ className = '' }: { className?: string }) {
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const count = await fetchServiceUnread();
      if (!cancelled) setUnread(count);
    };
    void load();
    const timer = setInterval(load, 5000);
    const onChatRead = () => void load();
    window.addEventListener('app:service-chat-updated', onChatRead);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener('app:service-chat-updated', onChatRead);
    };
  }, []);

  return (
    <button
      onClick={() => navigate('/customer-service')}
      aria-label={tx('VIP专属客服')}
      className={`relative w-[38px] h-[38px] rounded-[16px] bg-[#1a1a24] border border-white/10 flex items-center justify-center hover:bg-[#2a2a36] transition-colors shrink-0 cursor-pointer ${className}`}
    >
      <Headset size={18} className="text-white" strokeWidth={1.75} />
      {unread > 0 && <span className="absolute top-1 end-1.5 w-[7px] h-[7px] rounded-full bg-[#ef4444] border border-[#0a0a0c]" />}
    </button>
  );
}

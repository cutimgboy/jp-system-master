import { useState } from 'react';
import { Search, Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { MarketSearch } from '../pages/market/MarketSearch';
import { CustomerServiceEntry } from './CustomerServiceEntry';
import { useUnreadMessages } from '../hooks/useUnreadMessages';

/**
 * 页面顶部右侧操作区：搜索 + 消息中心入口（市场页、我的页共用）
 * showServiceEntry：搜索左侧展示专属客服入口（我的页使用）
 */
export function HeaderActions({ showServiceEntry = false }: { showServiceEntry?: boolean }) {
  const navigate = useNavigate();
  const [showSearch, setShowSearch] = useState(false);
  // 消息红点：共享单例 hook（模块级缓存 + 请求去重，见 useUnreadMessages）
  const hasMessages = useUnreadMessages();

  return (
    <>
      <div className="flex items-center gap-2">
        {showServiceEntry && <CustomerServiceEntry />}
        <button
          onClick={() => setShowSearch(true)}
          className="w-[38px] h-[38px] rounded-[16px] bg-[#1a1a24] border border-white/10 flex items-center justify-center hover:bg-[#2a2a36] transition-colors shrink-0"
        >
          <Search size={18} className="text-white" strokeWidth={1.75} />
        </button>
        <button
          onClick={() => navigate('/message-center')}
          className="relative w-[38px] h-[38px] rounded-[16px] bg-[#1a1a24] border border-white/10 flex items-center justify-center hover:bg-[#2a2a36] transition-colors shrink-0"
        >
          <Mail size={18} className="text-white" strokeWidth={1.75} />
          {hasMessages && <span className="absolute top-1 end-1.5 w-[7px] h-[7px] rounded-full bg-[#ef4444] border border-[#0a0a0c]"></span>}
        </button>
      </div>

      {/* 搜索浮层 */}
      <MarketSearch open={showSearch} onClose={() => setShowSearch(false)} />
    </>
  );
}

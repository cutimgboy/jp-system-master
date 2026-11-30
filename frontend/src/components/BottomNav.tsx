import { useNavigate, useLocation } from 'react-router-dom';
import { ChartPie, Trophy, Smile, type LucideIcon } from 'lucide-react';
import { motion } from 'framer-motion';
import { useState, useEffect, type ReactNode } from 'react';
import { tx } from '../i18n/text';
import apiClient, { extractData } from '../utils/api';

// 导航图标渲染器：透传线宽，便于按 tab 定制图标形态
type NavIconRenderer = (props: { isActive: boolean; strokeWidth: number }) => ReactNode;

const lucideIcon = (Icon: LucideIcon): NavIconRenderer =>
  ({ strokeWidth }) => <Icon size={18} strokeWidth={strokeWidth} />;

// 市场 tab：热力图色块造型（描边风格，颜色跟随选中态白色/未选中灰色）
const MarketHeatmapIcon: NavIconRenderer = ({ strokeWidth }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2" />
    <rect x="13" y="3.5" width="7.5" height="7.5" rx="2" />
    <rect x="3.5" y="13" width="7.5" height="7.5" rx="2" />
    <rect x="13" y="13" width="7.5" height="7.5" rx="2" />
  </svg>
);

// 交易 tab：上/下双向箭头
const TradeArrowsIcon: NavIconRenderer = ({ strokeWidth }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 20V4" />
    <path d="m3 8 4-4 4 4" />
    <path d="M17 4v16" />
    <path d="m21 16-4 4-4-4" />
  </svg>
);

export function BottomNav() {
  const navigate = useNavigate();
  const location = useLocation();
  // 持仓 tab 红点：demo/real 任一账户存在交易中（未平仓）订单时显示；页面路由切换时实时刷新
  const [hasOpenOrders, setHasOpenOrders] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const countOpenOrders = async (accountType: 'demo' | 'real'): Promise<number> => {
      try {
        const response = await apiClient.get('/trade/orders/open', { params: { accountType } });
        const data = extractData<unknown[]>(response);
        return Array.isArray(data) ? data.length : 0;
      } catch {
        return 0;
      }
    };
    Promise.all([countOpenOrders('demo'), countOpenOrders('real')]).then(([demoCount, realCount]) => {
      if (!cancelled) setHasOpenOrders(demoCount + realCount > 0);
    });
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  const navItems: Array<{ path: string; label: string; render: NavIconRenderer; activeColor?: string }> = [
    { path: '/market', label: tx('市场'), render: MarketHeatmapIcon },
    { path: '/trading', label: tx('交易'), render: TradeArrowsIcon },
    { path: '/community', label: tx('排行'), render: lucideIcon(Trophy) },
    // 持仓：饼图图标，有交易中订单时右上角红点
    { path: '/positions', label: tx('持仓'), render: lucideIcon(ChartPie) },
    // 我的：微笑笑脸头像
    { path: '/profile', label: tx('我的'), render: lucideIcon(Smile) },
  ];

  return (
    <div className="fixed bottom-0 start-0 end-0 z-50 px-6 pb-4 pt-4 bg-gradient-to-t from-[#09090b] via-[rgba(9,9,11,0.9)] to-transparent">
      <div className="bg-[#18181b]/80 h-[81.5px] rounded-[30px] w-full flex items-center justify-between px-4 backdrop-blur-xl border border-white/5">
        {navItems.map((item) => {
          const isActive = location.pathname === item.path;
          return (
            <div
              key={item.path}
              onClick={() => navigate(item.path)}
              className="relative flex flex-col items-center justify-center w-[60px] h-full cursor-pointer group"
            >
              <motion.div
                initial={false}
                animate={{
                  y: isActive ? -10 : 0,
                  scale: isActive ? 1.1 : 1,
                  color: isActive ? (item.activeColor ?? '#fff') : '#8a8a93',
                }}
                transition={{
                  type: "spring",
                  stiffness: 400,
                  damping: 20
                }}
                className="relative z-10 flex items-center justify-center h-[34px] w-[34px] rounded-[12px]"
              >
                {isActive && (
                  <motion.div
                    layoutId="active-bg-rect"
                    className="absolute inset-0 bg-[#6c48f5] rounded-[12px] shadow-[0px_2px_8px_rgba(108,72,245,0.4)]"
                    transition={{ type: "spring", stiffness: 400, damping: 25 }}
                  />
                )}
                <motion.div
                  initial={false}
                  animate={{
                    scale: isActive ? [1, 0.8, 1.1, 1] : 1
                  }}
                  transition={{
                    duration: 0.4,
                    times: [0, 0.3, 0.7, 1]
                  }}
                  className="relative z-10"
                >
                  {item.render({ isActive, strokeWidth: isActive ? 2 : 1.75 })}
                </motion.div>
                {item.path === '/positions' && hasOpenOrders && (
                  <span className="absolute end-0 top-0 z-20 block h-2 w-2 rounded-full bg-[#ef4444] ring-2 ring-[#18181b]" />
                )}
              </motion.div>

              <motion.span
                initial={false}
                animate={{
                  opacity: isActive ? 1 : 0,
                  y: isActive ? 0 : 5,
                  scale: isActive ? 1 : 0.9
                }}
                transition={{
                  type: "spring",
                  stiffness: 300,
                  damping: 20
                }}
                className="absolute bottom-4 text-[11px] font-medium text-white whitespace-nowrap max-w-[88px] overflow-hidden text-ellipsis"
              >
                {item.label}
              </motion.span>

              {!isActive && (
                <span className="absolute bottom-4 text-[10px] text-[#8a8a93] group-hover:text-white/70 transition-colors duration-200 max-w-[88px] overflow-hidden text-ellipsis whitespace-nowrap">
                  {item.label}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

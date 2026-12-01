import { Clock, ArrowRight, History, ChevronDown, ChevronRight, CheckCircle2, Info, X, RefreshCw } from 'lucide-react';
import { devWarnOnce } from '../../utils/devLog';
import { BottomNav } from '../../components/BottomNav';
import { Toast } from '../../components/Toast';
import { ProductLogo } from '../../components/ProductLogo';
import { Confetti } from '../../components/Confetti';
import { GoldenRays } from '../../components/ClaimRewardModal';
import { AccountSwitchSheet } from '../../components/AccountSwitchSheet';
import { useState, useEffect, useRef, type ReactNode, type UIEvent } from 'react';
import { fetchDepositFeed, type DepositFeedItem } from '../../services/depositFeed';
import { fetchAndApplyExchangeRates } from '../../services/exchangeRates';
import { fetchCountryConfigs, resolveActiveCountryMatched, subscribeCountryConfigsUpdated } from '../../services/countryConfig';
import { fetchAssetDetail } from '../../services/assetDetail';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAccount } from '../../contexts/AccountContext';
import { useTradeColors } from '../../contexts/TradeColorContext';
import apiClient, { extractData, extractMessage, isSuccessResponse } from '../../utils/api';
import { motion, AnimatePresence } from 'framer-motion';
import { tx, getLocale } from "../../i18n/text";
import { getFallbackProductInfo, getLocalizedProductName } from '../trading/productInfo';
import { CURRENCIES, currencyNameFor, currencySecondaryNameFor, getCurrentDisplayCurrency, setDisplayCurrency, applyCountryCurrencyConfig, getSelectableCurrencies, type CurrencyOption } from '../../utils/currencies';
import { CurrencyAmount as CardCurrencyAmount } from '../../components/CurrencyAmount';
import { useAuth } from '../../contexts/AuthContext';
import { getNewbieTaskRuntime } from '../../mock/newbieTaskData';
import { readApiCache, writeApiCache } from '../../hooks/useApiQuery';
interface Position {
  id: number;
  stockCode: string;
  stockName: string;
  tradeType: 'bull' | 'bear';
  investmentAmount: number;
  openPrice: number;
  openTime: string;
  expectedCloseTime: string;
  profitRate: number;
  status: string;
  /** 订单类型：限价/定时触发的持仓用于在列表展示来源标签 */
  orderType?: 'market' | 'limit' | 'time';
}
interface HistoryRecord {
  id: number;
  stockCode: string;
  stockName: string;
  tradeType: 'bull' | 'bear';
  investmentAmount: number;
  openPrice: number;
  closePrice: number;
  profitLoss: number;
  result: 'win' | 'loss' | 'draw';
  /** 订单状态：closed=已结算，cancelled=已取消 */
  status?: string;
  /** 结算赔率（%），来自后台交易配置，随订单下发 */
  profitRate?: number;
  openTime?: string;
  closeTime: string;
  /** 订单类型：限价/定时触发来源 */
  orderType?: 'market' | 'limit' | 'time';
}
/** 待触发条件单（GET /trade/conditional-orders，限价/定时） */
interface PendingConditionalOrder {
  id: number;
  stockCode: string;
  stockName?: string | null;
  tradeType: 'bull' | 'bear';
  orderType: 'limit' | 'time';
  investmentAmount: number;
  triggerPrice?: number | null;
  triggerTime?: string | null;
  createdAt?: string | null;
}
interface BalanceSummary {  balance: number;
  frozenBalance: number;
  availableBalance: number;
  totalProfit: number;
  totalLoss: number;
  netProfit: number;
  bonusAmount?: number;
}
interface DashboardSummary {
  stats: {
    totalOrders: number;
    openOrders: number;
    closedOrders: number;
    winOrders: number;
    lossOrders: number;
    winRate: number;
    totalProfit: number;
    totalLoss: number;
    netProfit: number;
    todayProfitLoss: number;
  };
  /** 今日盈亏（真实/模拟账户）：后端按用户国家时区交易日统计的已平仓订单盈亏，与后台用户详情页同口径 */
  todayPnl?: {
    real: number;
    demo: number;
  };
  balances: {
    current: BalanceSummary;
    demo: BalanceSummary;
    real: BalanceSummary;
  };
  reward: {
    rewardAmount: number;
    isActive: number;
  };
  openOrders: Position[];
  historyOrders: HistoryRecord[];
  /** 已结算订单总数（分页总数，historyOrders 仅返回第一页） */
  historyTotal?: number;
  /** 当前账户待触发条件单数量（限价/定时），用于「交易中」Tab 角标 */
  conditionalCount?: number;
  serverTime: string;
}

type PositionTab = 'all' | 'today' | 'trading' | 'profit' | 'loss';
type OrderListItem = (Position & {
  type: 'trading';
}) | (HistoryRecord & {
  type: 'history';
});

const positionTabs: Array<{ key: PositionTab; labelKey: string }> = [
  { key: 'all', labelKey: '全部' },
  { key: 'today', labelKey: '今日' },
  { key: 'trading', labelKey: '交易中' },
  { key: 'profit', labelKey: '盈利' },
  { key: 'loss', labelKey: '亏损' },
];

// 订单列表分页大小：首屏仅渲染 50 条，更多数据按页加载，避免订单过多时列表渲染/加载过慢
const ORDER_PAGE_SIZE = 50;

// 已结算订单按结算/开仓时间倒序（分页合并去重时保持与后端 createdAt DESC 一致的展示顺序）
const byHistoryTimeDesc = (a: HistoryRecord, b: HistoryRecord) => {
  const ta = new Date(a.closeTime || a.openTime || 0).getTime() || 0;
  const tb = new Date(b.closeTime || b.openTime || 0).getTime() || 0;
  return tb - ta;
};

// 合并已结算订单：按 id 去重，优先保留后台最新返回的第一页数据；
// 已通过「加载更多」拉取了后续页时（serverPages > 1），保留旧数据避免轮询刷新把列表截断回第一页
const mergeHistoryOrders = (incoming: HistoryRecord[] | undefined, prev: HistoryRecord[], serverPages: number) => {
  const list = Array.isArray(incoming) ? incoming : [];
  if (serverPages <= 1) return list;
  const map = new Map<number, HistoryRecord>();
  for (const item of [...list, ...prev]) map.set(item.id, item);
  return [...map.values()].sort(byHistoryTimeDesc);
};

// USD 金额格式化（千分位）
const formatUsdAmount = (amount: number, decimals = 0) => {
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
};

// 按当前币种换算并格式化金额（内部金额均为 USD 基准）
const formatCurrencyAmount = (usdAmount: number, currency: CurrencyOption, decimals?: number) => {
  const d = decimals ?? currency.decimals;
  return formatUsdAmount(usdAmount * currency.rate, d);
};

const zeroBalance: BalanceSummary = {
  balance: 0,
  frozenBalance: 0,
  availableBalance: 0,
  totalProfit: 0,
  totalLoss: 0,
  netProfit: 0,
  bonusAmount: 0
};

// 轮播金额币种（与后台「用户入金数据配置」的可配币种一致，文案如 $5,000.00 USD / ₫120,000,000.00 VND）
const FEED_CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  VND: '₫',
  THB: '฿',
  IDR: 'Rp',
  PHP: '₱',
  INR: '₹'
};

// 近期入金轮播数据：来自后台前端数据配置-用户入金数据配置（接口不可用时使用服务内置兜底数据）

// 用户头像渐变色（与入金轮播数据一一对应，随轮播同步替换）
const AVATAR_GRADIENTS = [
  'from-[#6c48f5] to-[#8c6bff]',
  'from-[#f59e0b] to-[#fbbf24]',
  'from-[#10b981] to-[#34d399]',
  'from-[#3b82f6] to-[#60a5fa]',
  'from-[#ec4899] to-[#f472b6]',
  'from-[#f97316] to-[#fb923c]',
  'from-[#14b8a6] to-[#2dd4bf]',
  'from-[#8b5cf6] to-[#a78bfa]'
];

// 底部弹窗壳组件（从底部滑入，点击遮罩关闭）
function BottomSheet({ open, onClose, title, children }: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  // 使用 Portal 挂载到 body：脱离父级层叠上下文（资产卡片 z-20），
  // 避免被 z-50 的底部导航遮挡
  return createPortal(<AnimatePresence>
      {open && <motion.div className="fixed inset-0 z-[60]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
        <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'tween', duration: 0.28, ease: 'easeOut' }} className="absolute bottom-0 start-0 end-0 bg-[#14141c] rounded-t-[24px] border-t border-white/10 pb-8 shadow-[0_-10px_40px_rgba(0,0,0,0.6)]">
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
            <div className="text-[16px] font-bold text-white">{title}</div>
            <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center hover:bg-white/10 transition-colors cursor-pointer">
              <X size={16} className="text-[#8a8a93]" />
            </button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto px-5">{children}</div>
        </motion.div>
      </motion.div>}
    </AnimatePresence>, document.body);
}

/** 入金播报时间本地化：服务端配置的是中文相对时间（如「3分钟前」「刚刚」），
 *  按当前界面语言用 Intl.RelativeTimeFormat 输出，其它格式（如 HH:mm）原样展示 */
function formatFeedTime(raw: string) {
  const text = String(raw || '').trim();
  const locale = getLocale();
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (text === '刚刚') {
    return formatter.format(0, 'second');
  }
  const matched = /^(\d+)\s*(秒|分钟|小时|天)前$/.exec(text);
  if (!matched) {
    return text;
  }
  const amount = Number(matched[1]);
  const unit = matched[2] === '秒' ? 'second' : matched[2] === '分钟' ? 'minute' : matched[2] === '小时' ? 'hour' : 'day';
  return formatter.format(-amount, unit);
}

// 近期入金轮播条：定时切换，新条目滑入、旧条目渐隐；点击跳转入金页
function DepositTicker() {
  const navigate = useNavigate();
  // 播报仅来自服务端配置：接口失败/未配置时停止滚动并显示「—」占位，绝不本地伪造播报
  const [feed, setFeed] = useState<DepositFeedItem[]>([]);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      fetchDepositFeed().then(list => {
        if (!cancelled) {
          setFeed(list);
        }
      });
    };
    load();
    // 保持轮询恢复：接口失败时显示占位符，配置恢复后自动滚动
    const pollTimer = setInterval(load, 15000);
    return () => {
      cancelled = true;
      clearInterval(pollTimer);
    };
  }, []);
  useEffect(() => {
    if (feed.length === 0) {
      return;
    }
    const timer = setInterval(() => setIndex(prev => (prev + 1) % feed.length), 3500);
    return () => clearInterval(timer);
  }, [feed.length]);
  const item = feed.length > 0 ? feed[Math.min(index, feed.length - 1)] : null;
  if (!item) {
    // 空态占位：显示「—」，不滚动、不跳转伪造内容
    return <div className="mt-5 flex items-center gap-2.5 bg-[#1a1a24] border border-white/5 rounded-full px-3 py-2 overflow-hidden">
      <div className="w-7 h-7 rounded-full bg-white/5 flex items-center justify-center shrink-0 text-[11px] font-bold text-[#8a8a93]">
        ·
      </div>
      <div className="min-w-0 truncate text-[12px] text-[#8a8a93]">—</div>
    </div>;
  }
  return <div className="mt-5 flex items-center gap-2.5 bg-[#1a1a24] border border-white/5 hover:border-white/10 transition-colors rounded-full px-3 py-2 overflow-hidden cursor-pointer" onClick={() => navigate('/deposit')}>
      <div className={`w-7 h-7 rounded-full bg-gradient-to-b ${AVATAR_GRADIENTS[index % AVATAR_GRADIENTS.length]} flex items-center justify-center shrink-0 text-[11px] font-bold text-white`}>
        {item.maskedName.charAt(0)}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={index} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35 }} className="min-w-0 truncate text-[12px] text-[#8a8a93]">
          <span className="text-white/70 font-medium me-1">{formatFeedTime(item.time)}</span>
          {item.maskedName}{tx("已入金")} <span className="text-white font-bold">{FEED_CURRENCY_SYMBOLS[item.currency] ?? '$'}{formatUsdAmount(item.amount, 2)} {item.currency}</span>
          ，{tx("已解锁")} <span className="text-[#f59e0b] font-bold">{FEED_CURRENCY_SYMBOLS[item.currency] ?? '$'}{formatUsdAmount(item.rewardAmount, 2)} {item.currency}</span>{tx("奖励")}
        </motion.div>
      </AnimatePresence>
    </div>;
}

export default function PositionsPage() {
  const navigate = useNavigate();
  const {
    accountType,
    setAccountType
  } = useAccount();
  // 当前登录用户：用于匹配开户国家配置（币种/小数位按用户国籍下发）
  const { user } = useAuth();
  const {
    getProfitTone,
    getTradeTone,
    getToneTextClass
  } = useTradeColors();
  const [activeTab, setActiveTab] = useState<PositionTab>('all');
  const [positions, setPositions] = useState<Position[]>([]);
  // 待触发条件单：独立接口拉取（dashboard.openOrders 只含已开仓订单）
  const [pendingOrders, setPendingOrders] = useState<PendingConditionalOrder[]>([]);
  const [cancellingConditionalId, setCancellingConditionalId] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  // 待触发条件单数量（dashboard 下发）：用于「交易中」Tab 角标
  const [conditionalCount, setConditionalCount] = useState(0);
  const [historyRecords, setHistoryRecords] = useState<HistoryRecord[]>([]);
  // 订单分页：当前可见条数 / 已结算订单总数（后台下发）/ 加载更多请求中
  const [visibleOrderCount, setVisibleOrderCount] = useState(ORDER_PAGE_SIZE);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  // 已从服务端拉取的历史订单页数（dashboard 首屏即第一页）
  const serverPagesLoadedRef = useRef(1);
  const [loading, setLoading] = useState(true);
  const [todayProfitLoss, setTodayProfitLoss] = useState(0);
  // 今日盈亏（真实/模拟账户）：读取后台下发的值（按用户国家时区交易日统计），与后台用户详情页一致
  const [todayPnlByType, setTodayPnlByType] = useState<{ real: number; demo: number }>({ real: 0, demo: 0 });
  const [todayTradeCount, setTodayTradeCount] = useState(0);
  const [todayWinRate, setTodayWinRate] = useState(0);
  const [availableBalance, setAvailableBalance] = useState(0);
  const [demoBalance, setDemoBalance] = useState(0);
  const [realBalance, setRealBalance] = useState(0);
  // 卡片视图余额（含赠金奖励字段），支持模拟/真实卡片切换
  const [balancesByType, setBalancesByType] = useState<{ demo: BalanceSummary; real: BalanceSummary }>({
    demo: zeroBalance,
    real: zeroBalance
  });
  // 资产卡片当前视图：默认跟随实际账户类型
  const [cardView, setCardView] = useState<'demo' | 'real'>(accountType);
  const [rewardAmount, setRewardAmount] = useState(0);
  const [rewardActive, setRewardActive] = useState(0);
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'warning';
  } | null>(null);
  const [claiming, setClaiming] = useState(false);
  // 模拟资金重置弹窗（仅模拟账户可用余额 < 500 USD 时展示入口）
  const [showDemoResetModal, setShowDemoResetModal] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
  // 结算超时卡片的手动刷新中状态
  const [manualRefreshing, setManualRefreshing] = useState(false);
  // 底部弹窗状态：币种选择 / 账户切换
  const [sheet, setSheet] = useState<'none' | 'currency' | 'account' | 'info-available' | 'info-withdrawable'>('none');
  // 展示币种（持久化，资产卡片所有金额按固定汇率换算）
  const [currencyCode, setCurrencyCode] = useState(() => getCurrentDisplayCurrency().code);
  // 汇率接口不可用时禁用币种切换并回退 USD 展示
  const [ratesReady, setRatesReady] = useState(true);
  // 启动时并行拉取后台汇率与开户国家配置：币种列表按国家约束 + 后台汇率重建；失败各自兜底
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchAndApplyExchangeRates(),
      fetchCountryConfigs()
    ]).then(([ratesOk, configs]) => {
      if (cancelled) return;
      // 先应用汇率重建币种列表，再叠加国家币种约束（默认币种小数位覆盖落在最终列表上）
      // 白名单只对真实匹配的国家生效：未开户/配置缺失时不套用越南兜底白名单
      const { config, matched } = resolveActiveCountryMatched(configs, user?.country);
      if (matched) applyCountryCurrencyConfig(config);
      setRatesReady(ratesOk);
      setCurrencyCode(getCurrentDisplayCurrency().code);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.country]);
  // SWR 回填：国家配置在缓存期内被后台更新时（如新增币种白名单），静默重应用约束，
  // 无需等 24h TTL 或重新进入页面；user.country 走 ref 避免闭包过期
  const userCountryRef = useRef(user?.country);
  userCountryRef.current = user?.country;
  useEffect(() => subscribeCountryConfigsUpdated(configs => {
    const { config, matched } = resolveActiveCountryMatched(configs, userCountryRef.current);
    if (matched) applyCountryCurrencyConfig(config);
    setCurrencyCode(getCurrentDisplayCurrency().code);
  }), []);
  const currentCurrency = CURRENCIES.find(item => item.code === currencyCode) || CURRENCIES[0];
  const selectCurrency = (code: string) => {
    setCurrencyCode(code);
    setDisplayCurrency(code);
    setSheet('none');
  };
  const isToday = (dateString?: string, referenceDate = new Date()) => {
    if (!dateString) return false;
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return false;
    return date.getFullYear() === referenceDate.getFullYear() && date.getMonth() === referenceDate.getMonth() && date.getDate() === referenceDate.getDate();
  };
  const isTodayOrder = (order: OrderListItem, referenceDate = new Date()) => {
    if (order.type === 'trading') {
      return isToday(order.openTime, referenceDate);
    }
    return isToday(order.closeTime, referenceDate) || isToday(order.openTime, referenceDate);
  };
  const getTodayStats = (dashboardData: DashboardSummary) => {
    const serverDate = dashboardData.serverTime ? new Date(dashboardData.serverTime) : new Date();
    const openOrders = Array.isArray(dashboardData.openOrders) ? dashboardData.openOrders : [];
    const historyOrders = Array.isArray(dashboardData.historyOrders) ? dashboardData.historyOrders : [];
    const todayOpenOrders = openOrders.filter(order => isToday(order.openTime, serverDate));
    const todayHistoryOrders = historyOrders.filter(order => isToday(order.closeTime, serverDate) || isToday(order.openTime, serverDate));
    const todayClosedOrders = todayHistoryOrders.filter(order => order.result === 'win' || order.result === 'loss' || order.result === 'draw');
    const todayWins = todayClosedOrders.filter(order => order.result === 'win' || Number(order.profitLoss) > 0).length;
    const todayTradeCount = todayOpenOrders.length + todayHistoryOrders.length;
    const todayWinRate = todayClosedOrders.length > 0 ? todayWins / todayClosedOrders.length * 100 : 0;
    return {
      todayTradeCount,
      todayWinRate
    };
  };
  const applyDashboardData = (dashboardData: DashboardSummary) => {
    const todayStats = getTodayStats(dashboardData);
    setPositions(Array.isArray(dashboardData.openOrders) ? dashboardData.openOrders : []);
    // 已结算订单：与已加载的分页数据合并去重，避免 8s 轮询把「加载更多」拉到的数据截断回第一页
    setHistoryRecords(prev => mergeHistoryOrders(dashboardData.historyOrders, prev, serverPagesLoadedRef.current));
    setHistoryTotal(Number(dashboardData.historyTotal || 0));
    setConditionalCount(Number(dashboardData.conditionalCount || 0));
    setTodayProfitLoss(Number(dashboardData.stats?.todayProfitLoss || 0));
    setTodayPnlByType({
      real: Number(dashboardData.todayPnl?.real || 0),
      demo: Number(dashboardData.todayPnl?.demo || 0),
    });
    setTodayTradeCount(todayStats.todayTradeCount);
    setTodayWinRate(todayStats.todayWinRate);
    setAvailableBalance(Number(dashboardData.balances?.current?.availableBalance || 0));
    setDemoBalance(Number(dashboardData.balances?.demo?.availableBalance || 0));
    setRealBalance(Number(dashboardData.balances?.real?.availableBalance || 0));
    setBalancesByType({
      demo: {
        ...(dashboardData.balances?.demo || zeroBalance),
        balance: Number(dashboardData.balances?.demo?.balance || 0),
        availableBalance: Number(dashboardData.balances?.demo?.availableBalance || 0),
        netProfit: Number(dashboardData.balances?.demo?.netProfit || 0),
        bonusAmount: Number(dashboardData.balances?.demo?.bonusAmount || 0)
      },
      real: {
        ...(dashboardData.balances?.real || zeroBalance),
        balance: Number(dashboardData.balances?.real?.balance || 0),
        availableBalance: Number(dashboardData.balances?.real?.availableBalance || 0),
        netProfit: Number(dashboardData.balances?.real?.netProfit || 0),
        bonusAmount: Number(dashboardData.balances?.real?.bonusAmount || 0)
      }
    });
    setRewardAmount(Number(dashboardData.reward?.rewardAmount || 0));
    setRewardActive(Number(dashboardData.reward?.isActive || 0));
  };
  const fetchDashboard = async (showLoading = true) => {
    // dashboard 缓存（stale-while-revalidate）：key 带账户类型与用户 id，避免模拟/真实账户或换号后数据串味
    const dashboardCacheKey = `positions:dashboard:${accountType}:${user?.id ?? ''}`;
    try {
      if (showLoading) {
        // 命中缓存：先渲染上次数据（不显示「加载中」），后台继续请求刷新
        const cachedDashboard = readApiCache<DashboardSummary>(dashboardCacheKey);
        if (cachedDashboard) {
          applyDashboardData(cachedDashboard);
          setLoading(false);
        } else {
          setLoading(true);
        }
      }
      // 持仓摘要与资产详情相互独立：并行请求，都完成后才结束 loading（资产详情失败内部返回 null，不影响主流程）
      const [response, assetDetail] = await Promise.all([
        apiClient.get('/trade/dashboard', {
          params: {
            accountType
          }
        }),
        fetchAssetDetail(accountType),
      ]);
      const dashboardData = extractData(response) as DashboardSummary | null;
      if (!dashboardData) {
        setPositions([]);
        setHistoryRecords([]);
        serverPagesLoadedRef.current = 1;
        return;
      }
      writeApiCache(dashboardCacheKey, dashboardData);
      applyDashboardData(dashboardData);
      // 资产详情数据叠加：来自后台用户详情-资产详情字段，填充卡片现有展示字段；不可用时沿用持仓摘要
      if (assetDetail) {
        setBalancesByType(prev => ({
          ...prev,
          [accountType]: {
            ...prev[accountType],
            balance: assetDetail.balance,
            frozenBalance: assetDetail.frozenBalance,
            availableBalance: assetDetail.availableBalance,
            netProfit: assetDetail.totalProfitLoss,
            bonusAmount: assetDetail.unlockedBonus
          }
        }));
        setAvailableBalance(assetDetail.availableBalance);
      }
    } catch (error) {
      devWarnOnce(tx("获取持仓摘要失败:"), error);
      // 刷新失败：有缓存时保留上次数据继续展示（等价 useApiQuery 语义），无缓存时清空等待轮询恢复
      const cachedDashboard = readApiCache<DashboardSummary>(dashboardCacheKey);
      if (cachedDashboard) {
        applyDashboardData(cachedDashboard);
      } else {
        setPositions([]);
        setHistoryRecords([]);
      }
      serverPagesLoadedRef.current = 1;
      // 仅首次加载失败时提示，定时/被动刷新静默
      if (showLoading) {
        setToast({
          message: tx("获取订单数据失败，请稍后重试"),
          type: 'error'
        });
      }
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  };
  const handleClaimReward = async () => {
    if (claiming) return;
    setClaiming(true);
    try {
      const response = await apiClient.post('/reward/claim', {
        accountType
      });
      if (isSuccessResponse(response)) {
        setToast({
          message: tx("领取成功！奖励已发放到您的账户"),
          type: 'success'
        });
        setTimeout(() => {
          void fetchDashboard(false);
        }, 3500);
      } else {
        setToast({
          message: extractMessage(response, tx("领取失败")),
          type: 'error'
        });
      }
    } catch (error: any) {
      devWarnOnce(tx("领取奖励失败:"), error);
      const errorMsg = extractMessage(error.response?.data, tx("领取失败，请稍后重试"));
      setToast({
        message: errorMsg,
        type: 'error'
      });
    } finally {
      setClaiming(false);
    }
  };
  // 模拟资金重置：调用后端将 demo 可用余额补充至 50,000 USD，成功后静默刷新资产卡
  const handleDemoReset = async () => {
    if (resettingDemo) return;
    setResettingDemo(true);
    try {
      const response = await apiClient.post('/account/demo-reset');
      if (isSuccessResponse(response)) {
        setShowDemoResetModal(false);
        setToast({
          message: tx("重置成功，模拟资金已恢复至 $50,000"),
          type: 'success'
        });
        void fetchDashboard(false);
      } else {
        setToast({
          message: extractMessage(response, tx("重置失败，请稍后重试")),
          type: 'error'
        });
      }
    } catch (error: any) {
      devWarnOnce(tx("重置模拟资金失败:"), error);
      const errorMsg = extractMessage(error.response?.data, tx("重置失败，请稍后重试"));
      setToast({
        message: errorMsg,
        type: 'error'
      });
    } finally {
      setResettingDemo(false);
    }
  };
  useEffect(() => {
    // 切换账户：重置分页状态（旧账户的订单/分页进度不保留），再重新拉取
    setHistoryRecords([]);
    setVisibleOrderCount(ORDER_PAGE_SIZE);
    setHistoryTotal(0);
    setLoadingMore(false);
    serverPagesLoadedRef.current = 1;
    void fetchDashboard();
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void fetchDashboard(false);
      }
    }, 8000);
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        void fetchDashboard(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [accountType]);

  // 实时行情（服务端真实报价）：与持仓轮询同节奏刷新；接口失败时清空报价，
  // 持仓浮盈显示「--」等待恢复，绝不使用本地模拟现价
  const [liveQuotePrices, setLiveQuotePrices] = useState<Record<string, number>>({});
  useEffect(() => {
    let cancelled = false;
    const loadQuotes = async () => {
      try {
        const response = await apiClient.get('/api/products/quotes');
        const quotes = extractData(response) || [];
        if (cancelled) {
          return;
        }
        if (!Array.isArray(quotes)) {
          setLiveQuotePrices({});
          return;
        }
        const priceByCode: Record<string, number> = {};
        quotes.forEach((quote: any) => {
          const price = Number(quote?.price);
          if (quote?.code && Number.isFinite(price) && price > 0) {
            priceByCode[quote.code] = price;
          }
        });
        setLiveQuotePrices(priceByCode);
      } catch (error) {
        devWarnOnce(tx("获取行情报价失败:"), error);
        if (!cancelled) {
          setLiveQuotePrices({});
        }
      }
    };
    void loadQuotes();
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void loadQuotes();
      }
    }, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  // 切换实际账户类型时，卡片视图跟随
  useEffect(() => {
    setCardView(accountType);
  }, [accountType]);

  /** 拉取待触发条件单（限价/定时）：独立于 dashboard，避免影响已开仓列表口径 */
  const loadConditionalOrders = async () => {
    try {
      const response = await apiClient.get('/trade/conditional-orders', {
        params: { accountType }
      });
      const data = extractData<PendingConditionalOrder[]>(response);
      setPendingOrders(Array.isArray(data) ? data : []);
    } catch {
      // 条件单接口不可用不影响已开仓/历史订单展示
      setPendingOrders([]);
    }
  };
  useEffect(() => {
    void loadConditionalOrders();
    // 条件单可能被服务端触发/过期，定时刷新保证待触发区与真实状态一致
    const timer = window.setInterval(() => {
      void loadConditionalOrders();
    }, 15000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountType]);
  // 定时委托的距触发倒计时每秒刷新（仅存在定时待触发时启用）
  useEffect(() => {
    if (!pendingOrders.some(order => order.orderType === 'time')) return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [pendingOrders]);
  /** 撤销待触发条件单：成功后移除卡片并提示（冻结资金由服务端解冻） */
  const handleCancelConditional = async (orderId: number) => {
    if (cancellingConditionalId != null) return;
    setCancellingConditionalId(orderId);
    try {
      await apiClient.post(`/trade/order/${orderId}/cancel`);
      setPendingOrders(prev => prev.filter(order => order.id !== orderId));
      setToast({
        message: tx("条件单已撤销"),
        type: 'success'
      });
    } catch {
      setToast({
        message: tx("撤销失败，请稍后重试"),
        type: 'error'
      });
    } finally {
      setCancellingConditionalId(null);
    }
  };

  // 「加载更多」：优先放大可见条数；本地数据不够且服务端还有更多时，按页拉取（每页 50 条）
  const loadMoreOrders = async () => {
    if (loadingMore) return;
    const nextVisible = visibleOrderCount + ORDER_PAGE_SIZE;
    if (historyRecords.length < nextVisible && historyRecords.length < historyTotal) {
      setLoadingMore(true);
      try {
        const nextPage = Math.floor(historyRecords.length / ORDER_PAGE_SIZE) + 1;
        const response = await apiClient.get('/trade/orders/page', {
          params: {
            page: nextPage,
            limit: ORDER_PAGE_SIZE,
            accountType
          }
        });
        const payload = extractData(response) as {
          items?: HistoryRecord[];
          total?: number;
        } | null;
        if (payload) {
          if (Number.isFinite(Number(payload.total))) {
            setHistoryTotal(Number(payload.total));
          }
          // 分页接口未带状态过滤：仅保留已结束订单，避免待触发/持仓中订单混入历史列表造成重复
          const items = (Array.isArray(payload.items) ? payload.items : []).filter(
            item => item.status !== 'trigger_pending' && item.status !== 'open'
          );
          if (items.length > 0) {
            serverPagesLoadedRef.current = Math.max(serverPagesLoadedRef.current, nextPage);
            setHistoryRecords(prev => {
              const map = new Map<number, HistoryRecord>();
              for (const item of [...prev, ...items]) map.set(item.id, item);
              return [...map.values()].sort(byHistoryTimeDesc);
            });
          }
        }
      } catch (error) {
        devWarnOnce(tx("加载更多订单失败:"), error);
        setToast({
          message: tx("加载更多失败，请稍后重试"),
          type: 'error'
        });
      } finally {
        setLoadingMore(false);
      }
    }
    setVisibleOrderCount(nextVisible);
  };

  // 计算剩余时间
  const calculateCountdown = (expectedCloseTime: string) => {
    const now = new Date().getTime();
    const closeTime = new Date(expectedCloseTime).getTime();
    const diff = Math.max(0, closeTime - now);
    const minutes = Math.floor(diff / 60000);
    const seconds = Math.floor(diff % 60000 / 1000);
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  };

  // 实时更新倒计时
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setTick(prev => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // 合并所有订单
  const allOrders = [...positions.map(p => ({
    ...p,
    type: 'trading' as const
  })), ...historyRecords.map(h => ({
    ...h,
    type: 'history' as const
  }))];
  const isDrawOrder = (order: HistoryRecord) => {
    const openPrice = Number(order.openPrice);
    const closePrice = Number(order.closePrice);
    return Number.isFinite(openPrice) && Number.isFinite(closePrice) && openPrice === closePrice;
  };
  // 已取消订单不计入盈亏 tab
  const isCancelledOrder = (order: HistoryRecord) => order.status === 'cancelled';
  // 已结算订单结果：优先用后台下发的 result/status 字段，缺失时按盈亏推导（与订单管理页口径一致）
  const resolveHistoryResult = (order: HistoryRecord): 'win' | 'loss' | 'draw' | 'cancelled' => {
    if (isCancelledOrder(order)) return 'cancelled';
    if (order.result === 'win' || order.result === 'loss' || order.result === 'draw') return order.result;
    return Number(order.profitLoss) > 0 ? 'win' : Number(order.profitLoss) < 0 ? 'loss' : 'draw';
  };
  // 订单金额/盈亏展示：后端一律 USD 记账原值，按 USD × 展示币种汇率换算（与持仓页资产卡同口径）
  const formatUsdBasedAmount = (usdAmount: number) =>
    `${formatCurrencyAmount(usdAmount, currentCurrency)} ${currentCurrency.code}`;
  // 盈亏金额按后台结算规则复核：win=+本金×赔率%、loss=-本金、draw=0（以 result 为准）
  const getHistoryPnlText = (order: HistoryRecord) => {
    const result = resolveHistoryResult(order);
    if (result === 'draw') return formatUsdBasedAmount(0);
    if (result === 'cancelled') return '--';
    const investment = Number(order.investmentAmount || 0);
    if (result === 'win') {
      const rate = Number(order.profitRate ?? 92);
      return `+${formatUsdBasedAmount(investment * rate / 100)}`;
    }
    return formatUsdBasedAmount(-investment);
  };

  // 待触发区：仅在「全部 / 交易中」Tab 展示（待触发属于进行中的委托）
  const showPendingSection = pendingOrders.length > 0 && (activeTab === 'all' || activeTab === 'trading');
  const pad2 = (value: number) => String(value).padStart(2, '0');
  /** 待触发目标：限价=≥/≤ 触发价；定时=MM-DD HH:mm（本地时区，不展示年份） */
  const formatPendingTarget = (order: PendingConditionalOrder) => {
    if (order.orderType === 'limit') {
      return `${order.tradeType === 'bull' ? '≥' : '≤'} ${Number(order.triggerPrice ?? 0).toFixed(2)}`;
    }
    const date = order.triggerTime ? new Date(order.triggerTime) : null;
    if (!date || Number.isNaN(date.getTime())) return '--';
    return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  };
  /** 距触发：定时=时:分倒计时；限价=距离触发价的比例（有实时价时） */
  const formatPendingDistance = (order: PendingConditionalOrder) => {
    if (order.orderType === 'time') {
      const target = order.triggerTime ? new Date(order.triggerTime).getTime() : NaN;
      if (!Number.isFinite(target)) return '--:--';
      const diff = Math.max(0, target - nowTick);
      return `${pad2(Math.floor(diff / 3600000))}:${pad2(Math.floor(diff % 3600000 / 60000))}`;
    }
    const price = Number(order.triggerPrice ?? 0);
    const current = Number(liveQuotePrices[order.stockCode] ?? 0);
    if (!(price > 0) || !(current > 0)) return '--';
    return `${(Math.abs(price - current) / current * 100).toFixed(2)}%`;
  };

  // 过滤订单
  const filteredOrders = allOrders.filter(order => {
    if (activeTab === 'all') return true;
    if (activeTab === 'trading') return order.type === 'trading';
    if (activeTab === 'profit') return order.type === 'history' && resolveHistoryResult(order as HistoryRecord) === 'win';
    if (activeTab === 'loss') return order.type === 'history' && resolveHistoryResult(order as HistoryRecord) === 'loss';
    if (activeTab === 'today') return isTodayOrder(order);
    return true;
  });
  // 分页渲染：当前 tab 下仅展示前 visibleOrderCount 条，避免订单过多时一次性渲染卡顿
  const visibleOrders = filteredOrders.slice(0, visibleOrderCount);
  const hasMoreVisible = visibleOrderCount < filteredOrders.length;
  const hasMoreServer = historyRecords.length < historyTotal;
  // 滚动吸顶：资产卡片快滚出屏幕时，顶部固定账户栏（样式同市场页顶部）；
  // 筛选标签滚动到吸顶栏下方时同样固定
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const assetCardRef = useRef<HTMLDivElement>(null);
  const filterTabsRef = useRef<HTMLDivElement>(null);
  const stickyBarRef = useRef<HTMLDivElement>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [showStickyTabs, setShowStickyTabs] = useState(false);
  const handleContentScroll = (e: UIEvent<HTMLDivElement>) => {
    const container = e.currentTarget;
    const cardHeight = assetCardRef.current?.offsetHeight ?? 240;
    setShowStickyBar(container.scrollTop > cardHeight - 56);
    if (filterTabsRef.current) {
      const containerTop = container.getBoundingClientRect().top;
      const tabsTop = filterTabsRef.current.getBoundingClientRect().top - containerTop;
      const barHeight = stickyBarRef.current?.offsetHeight ?? 80;
      setShowStickyTabs(tabsTop <= barHeight);
    }
  };

  // 资产卡片视图余额：后端一律 USD 单币种记账，资产卡组件（CurrencyAmount）契约为 USD 基准 ×rate，
  // 后端值直接作为 USD 基准使用，净值/可取余额等派生展示值随之统一口径
  const rawViewBalance = balancesByType[cardView];
  const viewBalance: BalanceSummary = rawViewBalance;
  // 浮动盈亏：仅用服务端真实报价计算。任一持仓缺少有效现价时不计算净值浮盈部分，
  // 净值显示「--」等待行情恢复，绝不使用本地模拟现价估算
  const floatingPnlReady = positions.every(p => Number.isFinite(liveQuotePrices[p.stockCode]));
  const floatingPnl = floatingPnlReady ? positions.reduce((sum, p) => {
    const price = liveQuotePrices[p.stockCode];
    if (!p.openPrice || price === p.openPrice) return sum;
    const move = (price - p.openPrice) / p.openPrice * (p.tradeType === 'bull' ? 1 : -1);
    const progress = Math.min(1, Math.abs(move) / 0.0025);
    return sum + (move > 0 ? 1 : -1) * p.investmentAmount * (move > 0 ? 0.92 : 1) * progress;
  }, 0) : 0;
  // 已激活赠金：账户未入金时赠金处于待激活状态，不计入净值
  const activeBonus = viewBalance.balance > 0 ? (viewBalance.bonusAmount || 0) : 0;
  // 净值 = 真实余额 + 已激活赠金 + 持仓浮动盈亏（后端金额与订单本金均为 USD，直接相加）
  const realEquity = viewBalance.balance + activeBonus + floatingPnl;
  // 可取余额 = 累计入金 - 累计出金 + 已平仓净盈亏（即真实余额，扣除被持仓冻结的部分）
  const realWithdrawable = viewBalance.balance - Math.min(viewBalance.frozenBalance || 0, viewBalance.balance);
  // 新手启航计划奖励全部领完（无剩余可领）时，隐藏「获取赠金」跳转入口
  const [newbieRewardRemaining] = useState(() => getNewbieTaskRuntime().remainingReward);
  return <div className="relative flex h-screen min-h-screen flex-col overflow-hidden bg-[#09090b]">
      <style>{`
        .hide-scroll::-webkit-scrollbar { display: none; }
      `}</style>

      {/* 滚动吸顶账户栏：样式与市场页顶部一致；标签滚到此处时固定在下方 */}
      <AnimatePresence>
        {showStickyBar && <motion.div key="sticky-bar" ref={stickyBarRef} initial={{ y: '-100%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '-100%', opacity: 0 }} transition={{ duration: 0.25 }} className="absolute top-0 start-0 end-0 z-40 bg-[#0a0a0c]/95 backdrop-blur-xl border-b border-white/5 px-6 pt-5 pb-4 flex flex-col">
            <div className="flex items-center gap-3">
              <div className="w-[42px] h-[42px] rounded-full border border-white/20 flex items-center justify-center bg-transparent shrink-0 cursor-pointer" onClick={() => setSheet('account')}>
                <span className="text-white text-[14px] font-medium">{cardView === 'demo' ? tx("模拟") : tx("真实")}</span>
              </div>
              <div className={`flex flex-col justify-center gap-0.5 cursor-pointer ${ratesReady ? '' : 'opacity-60'}`} onClick={() => ratesReady && setSheet('currency')}>
                <div className="flex items-center gap-1.5">
                  <span className="text-[#8a8a93] text-[12px] font-medium tracking-wide">{tx("可用余额")}·{currentCurrency.code}</span>
                  <ChevronDown size={14} className="text-[#8a8a93]" />
                </div>
                <CardCurrencyAmount amount={viewBalance.balance} currency={currentCurrency} className="text-white text-[18px] font-bold leading-none font-mono tracking-tight" />
              </div>
            </div>
            {showStickyTabs && <div className="-mx-6 -mb-4 mt-3 px-6 py-2.5 border-t border-white/5">
                <div className="hide-scroll flex gap-2.5 overflow-x-auto">
                  {positionTabs.map(tab => <button key={tab.key} onClick={() => setActiveTab(tab.key)} className={`px-4 py-1.5 rounded-[20px] text-[13px] whitespace-nowrap transition-all duration-300 font-medium shrink-0 ${activeTab === tab.key ? 'bg-[#6c48f5] text-white shadow-[0_4px_10px_rgba(108,72,245,0.3)]' : 'bg-[#1a1a24] text-[#8a8a93] hover:text-white hover:bg-[#2a2a36]'}`}>
                      {tx(tab.labelKey)}
                      {tab.key === 'trading' && conditionalCount > 0 && <span className="ms-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#f59e0b] px-1 text-[10px] font-bold leading-none text-[#14141c]">{conditionalCount}</span>}
                    </button>)}
                </div>
              </div>}
          </motion.div>}
      </AnimatePresence>

      {/* 滚动容器：资产卡片 + 筛选标签 + 订单列表整体滚动 */}
      <div ref={scrollContainerRef} onScroll={handleContentScroll} className="hide-scroll flex-1 overflow-y-auto" style={{
      scrollbarWidth: 'none',
      msOverflowStyle: 'none'
    }}>
      {/* Top Account Module */}
      <div ref={assetCardRef} className="relative z-20 rounded-b-[32px] border-b border-white/5 bg-[#14141c] p-5 pt-6 shadow-[0_10px_30px_rgba(0,0,0,0.5)] overflow-hidden">
          {/* DEMO 水印（仅模拟账户卡片显示，衬于内容底层，不阻挡交互） */}
          {cardView === 'demo' && <div aria-hidden className="pointer-events-none select-none absolute end-0 top-1/2 -translate-y-1/2 w-[86px] h-[250px] flex items-center justify-center overflow-hidden">
              <span className="text-[72px] font-black tracking-[0.08em] leading-none text-white/[0.045] -rotate-90 whitespace-nowrap">DEMO</span>
            </div>}
          <div className="flex justify-between items-center mb-6">
            <div className="flex items-center gap-2">
              {/* 账户类型标签：点击弹出账户切换底部弹窗 */}
              <div className="bg-[#2a2a36] text-white text-[12px] px-2 py-0.5 rounded font-medium cursor-pointer hover:bg-[#3a3a46] transition-colors" onClick={() => setSheet('account')}>
                {cardView === 'demo' ? tx("模拟") : tx("真实")}
              </div>
              {/* 展示币种：点击弹出币种选择底部弹窗（汇率接口不可用时禁用并保持 USD） */}
              <div className={`text-[#8a8a93] text-[14px] flex items-center gap-1 font-medium cursor-pointer hover:text-white transition-colors ${ratesReady ? '' : 'opacity-60'}`} onClick={() => ratesReady && setSheet('currency')}>
                {tx(cardView === 'demo' ? "可用余额" : "净值")}·{currentCurrency.code}
                <ChevronDown size={16} className="transition-transform duration-300" />
              </div>
            </div>
            {cardView === 'demo' ? <button onClick={() => setAccountType('real')} className="border border-white/20 hover:border-white/40 transition-colors text-white text-[13px] px-4 py-1.5 rounded-full font-medium">{tx("切换真实账户")}</button> : <button onClick={() => navigate('/deposit')} className="bg-[#6c48f5] hover:bg-[#5a3bd9] transition-colors text-white text-[13px] px-4 py-1.5 rounded-full font-medium shadow-[0_4px_12px_rgba(108,72,245,0.3)]">{tx("存款交易")}</button>}
          </div>

          {/* 账户切换底部弹窗（共享组件，后端余额即 USD 基准直接传入，金额按当前展示币种换算） */}
          <AccountSwitchSheet open={sheet === 'account'} onClose={() => setSheet('none')} demoBalance={balancesByType.demo.availableBalance} realBalance={balancesByType.real.availableBalance} formatAmount={n => `${currentCurrency.symbol}${formatCurrencyAmount(n, currentCurrency)}`} />

          {/* 可用余额介绍底部弹窗 */}
          <BottomSheet open={sheet === 'info-available'} onClose={() => setSheet('none')} title={tx("关于可用余额")}>
            <div className="flex flex-col">
              <p className="text-[13px] leading-[1.9] text-[#a0a0ab]">{tx("这是您当前可以用来下新订单的钱。")}</p>
              <p className="my-3 text-[13px] leading-[1.8] font-bold text-[#f59e0b]">
                {tx("可用余额 = 真实余额 + 已激活赠金 – 正在交易中的订单冻结资金。")}
              </p>
              <div className="text-[13px] font-bold text-white mb-2">{tx("【特别提醒】")}</div>
              <div className="flex flex-col gap-2">
                <div className="flex gap-1.5 text-[13px] leading-[1.8] text-[#a0a0ab]">
                  <span className="text-[#4d9bff] font-bold shrink-0">1.</span>
                  <span>{tx("在二元期权中，下单即锁定本金。如果您下了一笔单，这笔本金会暂时从“可用余额”中扣除，等订单到期结算后，会重新计算并返还。")}</span>
                </div>
                <div className="flex gap-1.5 text-[13px] leading-[1.8] text-[#a0a0ab]">
                  <span className="text-[#4d9bff] font-bold shrink-0">2.</span>
                  <span>{tx("如果可用余额为 0，您将无法建立新的仓位。请等待当前订单结算，或追加真实入金。")}</span>
                </div>
              </div>
              <button onClick={() => setSheet('none')} className="mt-6 w-full bg-[#2a2a36] hover:bg-[#3a3a46] active:scale-[0.98] transition-all text-white text-[15px] font-medium py-3.5 rounded-full cursor-pointer">
                {tx("知道了")}
              </button>
            </div>
          </BottomSheet>

          {/* 可取余额介绍底部弹窗 */}
          <BottomSheet open={sheet === 'info-withdrawable'} onClose={() => setSheet('none')} title={tx("关于可取金额")}>
            <div className="flex flex-col">
              <p className="text-[13px] leading-[1.9] text-[#a0a0ab]">{tx("这是您账户里真正属于您的钱，可随时申请提现。")}</p>
              <p className="my-3 text-[13px] leading-[1.8] font-bold text-[#f59e0b]">
                {tx("可取金额 = 您的历史累计入金 – 累计出金 + 已平仓订单的净利润。")}
              </p>
              <div className="text-[13px] font-bold text-white mb-2">{tx("【特别提醒】")}</div>
              <div className="flex flex-col gap-2">
                <div className="flex gap-1.5 text-[13px] leading-[1.8] text-[#a0a0ab]">
                  <span className="text-[#4d9bff] font-bold shrink-0">1.</span>
                  <span>{tx("正在交易中的订单不包含在内。")}</span>
                </div>
                <div className="flex gap-1.5 text-[13px] leading-[1.8] text-[#a0a0ab]">
                  <span className="text-[#4d9bff] font-bold shrink-0">2.</span>
                  <span>{tx("平台赠送的“赠金”属于交易信用额度，不可直接提现，因此不计入可取金额。")}</span>
                </div>
                <div className="flex gap-1.5 text-[13px] leading-[1.8] text-[#a0a0ab]">
                  <span className="text-[#4d9bff] font-bold shrink-0">3.</span>
                  <span>{tx("出金预警：如果您申请提取这笔钱，可能会触发系统重新计算，导致您未使用的赠金被部分冻结，请合理规划。")}</span>
                </div>
              </div>
              <button onClick={() => setSheet('none')} className="mt-6 w-full bg-[#2a2a36] hover:bg-[#3a3a46] active:scale-[0.98] transition-all text-white text-[15px] font-medium py-3.5 rounded-full cursor-pointer">
                {tx("知道了")}
              </button>
            </div>
          </BottomSheet>

          {/* 币种选择底部弹窗 */}
          <BottomSheet open={sheet === 'currency'} onClose={() => setSheet('none')} title={tx("选择展示币种")}>
            <p className="mb-3 text-[12px] leading-relaxed text-[#8a8a93]">{tx("账户以 USD 结算，金额按当前汇率换算为所选币种展示")}</p>
            <div className="flex flex-col gap-1.5">
              {getSelectableCurrencies().map(currency => {
                const isSelected = currency.code === currentCurrency.code;
                return <button key={currency.code} onClick={() => selectCurrency(currency.code)} className={`flex items-center gap-3 p-3 rounded-2xl cursor-pointer transition-colors text-start ${isSelected ? 'bg-[#6c48f5]/10 border border-[#6c48f5]/40' : 'bg-[#1a1a24] border border-white/5 hover:border-white/15'}`}>
                    {/* 币种徽标 */}
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-[14px] font-bold font-mono ${isSelected ? 'bg-[#6c48f5] text-white' : 'bg-[#2a2a36] text-white/80'}`}>
                      {currency.symbol}
                    </div>
                    {/* 名称信息 */}
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-medium text-white truncate">{currencyNameFor(currency)}</div>
                      <div className="text-[11px] text-[#8a8a93] truncate">{currencySecondaryNameFor(currency)} · {currency.code}</div>
                    </div>
                    {/* 汇率标签 + 选中态 */}
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="bg-white/5 rounded-full px-2.5 py-1 text-[11px] font-mono text-[#8a8a93] whitespace-nowrap">
                        1 USD ≈ {formatUsdAmount(currency.rate, currency.rate < 10 ? 2 : 0)}
                      </div>
                      {isSelected && <CheckCircle2 size={18} className="text-[#6c48f5]" />}
                    </div>
                  </button>;
              })}
            </div>
          </BottomSheet>

          <div className="flex items-baseline gap-3 mb-6">
            {/* 固定间距：两个数值相邻排列（gap-3），缩写切换时仅数值宽度变化、间距不变 */}
            {/* 净值：行情不可用导致浮盈无法计算时显示「--」，资产以服务端为准 */}
            {cardView === 'real' && positions.length > 0 && !floatingPnlReady ? <span className="text-[30px] font-bold font-mono tracking-tight leading-none text-[#8a8a93]">--</span> : <CardCurrencyAmount amount={cardView === 'real' ? realEquity : viewBalance.balance} currency={currentCurrency} autoCompact className="text-[30px] font-bold font-mono tracking-tight leading-none text-white min-w-0" />}
            {/* 今日盈亏：读取后台下发的今日真实/模拟账户盈亏（按用户国家时区交易日统计，与后台用户详情页同口径） */}
            {/* 今日盈亏为 0 时不涨不跌，显示中性白色；非零才按系统涨跌色 */}
            {(() => {
              const todayPnl = cardView === 'demo' ? todayPnlByType.demo : todayPnlByType.real;
              return <div className={`text-[15px] font-bold font-mono shrink-0 whitespace-nowrap flex items-center ${todayPnl === 0 ? 'text-white' : getToneTextClass(getProfitTone(todayPnl))}`}>
                <span className="shrink-0">{todayPnl >= 0 ? '+' : '-'}</span>
                <CardCurrencyAmount amount={Math.abs(todayPnl)} currency={currentCurrency} autoCompact />
              </div>;
            })()}
          </div>

          {/* 冻结金额：持仓 + 待触发委托占用的资金，撤单/结算后自动回落 */}
          {(viewBalance.frozenBalance || 0) > 0 && <div className="-mt-3 mb-5 flex items-center gap-1.5 text-[12px] text-[#8a8a93]">
              <span>{tx("冻结")}</span>
              <span className="font-mono font-bold text-white/80">{formatUsdBasedAmount(viewBalance.frozenBalance)}</span>
            </div>}

          <div className="grid grid-cols-[1fr_1.35fr] gap-y-5">
            {cardView === 'demo' ? <>
              <div>
                <div className="text-[#8a8a93] text-[12px] mb-1.5 font-medium">{tx("今日交易胜率")}</div>
                <div className="text-white text-[16px] font-bold font-mono">{todayWinRate.toFixed(0)}%</div>
              </div>
              <div>
                <div className="text-[#8a8a93] text-[12px] mb-1.5 font-medium">{tx("今日交易笔数")}</div>
                <div className="text-white text-[16px] font-bold font-mono">
                  {todayTradeCount}
                  <span className="text-[12px] font-sans font-normal ms-0.5">{tx("笔", { count: todayTradeCount })}</span>
                </div>
              </div>
            </> : <>
              <div className="min-w-0">
                <div className="text-[#8a8a93] text-[12px] mb-1.5 font-medium flex items-center gap-1 cursor-pointer hover:text-white/80 transition-colors" onClick={() => setSheet('info-available')}>
                  {tx("可用余额")}
                  <Info size={12} className="opacity-60" />
                </div>
                <CardCurrencyAmount amount={viewBalance.availableBalance} currency={currentCurrency} autoCompact className="text-white text-[16px] font-bold font-mono" />
              </div>
              <div>
                <div className="text-[#8a8a93] text-[12px] mb-1.5 font-medium">{tx("今日交易胜率/笔数")}</div>
                <div className="text-white text-[16px] font-bold font-mono">
                  {todayWinRate.toFixed(0)}%
                  <span className="ms-1.5">
                    {todayTradeCount}
                    <span className="text-[12px] font-sans font-normal ms-0.5">{tx("笔", { count: todayTradeCount })}</span>
                  </span>
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[#8a8a93] text-[12px] mb-1.5 font-medium flex items-center gap-1 cursor-pointer hover:text-white/80 transition-colors" onClick={() => setSheet('info-withdrawable')}>
                  {tx("可取余额")}
                  <Info size={12} className="opacity-60" />
                </div>
                <CardCurrencyAmount amount={realWithdrawable} currency={currentCurrency} autoCompact className="text-white text-[16px] font-bold font-mono" />
              </div>
              <div className="min-w-0">
                {/* 点击字段名 / info / 数值 → 增金奖励说明页 */}
                <div onClick={() => navigate('/bonus-rules')} className="text-[#8a8a93] text-[12px] mb-1.5 font-medium flex items-center gap-1 cursor-pointer hover:text-white/80 transition-colors">
                  {tx("已解锁赠金")}
                  <Info size={12} className="opacity-60" />
                </div>
                <div onClick={() => navigate('/bonus-rules')} className="flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-w-0">
                  <CardCurrencyAmount amount={activeBonus} currency={currentCurrency} autoCompact className="text-white text-[16px] font-bold font-mono" />
                  {newbieRewardRemaining > 0 && <button onClick={(e) => { e.stopPropagation(); navigate('/newbie-tasks'); }} className="flex items-center gap-0.5 shrink-0 text-[11px] font-medium text-[#4d9bff] underline decoration-[#4d9bff]/50 underline-offset-2 hover:text-[#6baaff] hover:decoration-[#6baaff]/60 active:scale-95 transition-all cursor-pointer">
                    {tx("获取赠金")}
                    <ChevronRight size={11} className="rtl:rotate-180 mt-px"  />
                  </button>}
                </div>
              </div>
            </>}
          </div>

          {/* 模拟资金重置入口：可用余额不足时展示（仅模拟账户），独立胶囊按钮不挤占统计数值 */}
          {cardView === 'demo' && viewBalance.availableBalance < 500 && <button onClick={() => setShowDemoResetModal(true)} className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-[14px] border border-white/5 bg-white/[0.04] py-2.5 text-[12px] font-medium text-[#a58dff] transition-all hover:bg-white/[0.08] hover:text-white active:scale-[0.98] cursor-pointer">
              <RefreshCw size={13} />
              {tx("模拟资金不足？一键重置")}
            </button>}

          {cardView === 'demo' && <DepositTicker />}
        </div>

      {/* Filter Tabs */}
      <div ref={filterTabsRef} className="bg-[#09090b] px-6 pb-2 pt-4">
        <div className="hide-scroll flex gap-2.5 overflow-x-auto">
          {positionTabs.map(tab => <button key={tab.key} onClick={() => setActiveTab(tab.key)} className={`px-4 py-1.5 rounded-[20px] text-[13px] whitespace-nowrap transition-all duration-300 font-medium shrink-0 ${activeTab === tab.key ? 'bg-[#6c48f5] text-white shadow-[0_4px_10px_rgba(108,72,245,0.3)]' : 'bg-[#1a1a24] text-[#8a8a93] hover:text-white hover:bg-[#2a2a36]'}`}>
              {tx(tab.labelKey)}
              {tab.key === 'trading' && conditionalCount > 0 && <span className="ms-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#f59e0b] px-1 text-[10px] font-bold leading-none text-[#14141c]">{conditionalCount}</span>}
            </button>)}
        </div>
      </div>

      {/* Orders List */}
      <div className="flex flex-col gap-3 px-6 py-2 pb-[132px]">
          {/* 待触发委托（限价/定时）：卡片样式与已开仓订单一致，支持直接撤单 */}
          {showPendingSection && <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-[13px] font-medium text-[#8a8a93]">{tx("待触发委托")}</span>
                <span className="font-mono text-[12px] text-[#8a8a93]">{pendingOrders.length}</span>
              </div>
              {pendingOrders.map(order => {
              const tradeTone = getTradeTone(order.tradeType);
              const isLimit = order.orderType === 'limit';
              return <div key={order.id} onClick={() => navigate(`/positions/order/${order.id}`)} className="bg-[#14141c] rounded-[20px] p-4 flex flex-col gap-3 border-[0.5px] border-white/5 shadow-sm hover:border-white/10 transition-colors cursor-pointer">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-[28px] h-[28px] rounded-full flex items-center justify-center shrink-0 shadow-[0_4px_8px_rgba(0,0,0,0.2)] overflow-hidden bg-white">
                          <ProductLogo code={order.stockCode} letterClassName="text-[11px]" />
                        </div>
                        <span className="text-[15px] font-semibold text-white/90 tracking-tight truncate">
                          {getLocalizedProductName(getFallbackProductInfo(order.stockCode), order.stockCode)}
                        </span>
                      </div>
                      <span className="shrink-0 rounded-full bg-[#f59e0b]/15 px-2 py-0.5 text-[11px] font-bold text-[#f59e0b]">{tx("待触发")}</span>
                    </div>
                    <div className="flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] text-[#8a8a93]">{isLimit ? tx("触发价") : tx("触发时刻")}</div>
                        <div className="mt-0.5 font-mono text-[16px] font-bold text-white truncate">{formatPendingTarget(order)}</div>
                      </div>
                      <div className="shrink-0 text-end">
                        <div className="text-[11px] text-[#8a8a93]">{isLimit ? tx("距触发价") : tx("距触发")}</div>
                        <div className={`mt-0.5 font-mono text-[13px] font-bold ${tradeTone === 'red' ? 'text-[#ef4444]' : 'text-[#10b981]'}`}>{formatPendingDistance(order)}</div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-white/5 pt-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`text-[11px] px-2 py-0.5 rounded-[6px] font-bold tracking-wider whitespace-nowrap shrink-0 ${tradeTone === 'red' ? 'bg-[#ef4444]/15 text-[#ef4444] border border-[#ef4444]/20' : 'bg-[#10b981]/15 text-[#10b981] border border-[#10b981]/20'}`}>
                          {order.tradeType === 'bull' ? tx("看涨") : tx("看跌")}
                        </span>
                        <span className="text-[11px] text-[#8a8a93]">{isLimit ? tx("限价单") : tx("定时单")}</span>
                        <span className="text-white/90 font-mono text-[13px] font-medium truncate">{formatUsdBasedAmount(order.investmentAmount)}</span>
                      </div>
                      <button
                        type="button"
                        disabled={cancellingConditionalId === order.id}
                        onClick={event => {
                          event.stopPropagation();
                          void handleCancelConditional(order.id);
                        }}
                        className="shrink-0 h-[30px] rounded-[10px] border border-[#ef4444]/60 px-3 text-[12px] font-bold text-[#ef4444] transition-transform active:scale-95 disabled:opacity-60"
                      >
                        {cancellingConditionalId === order.id ? tx("加载中...") : tx("撤单")}
                      </button>
                    </div>
                  </div>;
            })}
            </div>}

          <AnimatePresence mode="popLayout">
            {loading ? <div className="text-center py-12 text-[#8a8a93]">{tx("加载中...")}</div> : filteredOrders.length === 0 ? <div className="py-20 flex flex-col items-center justify-center text-[#8a8a93]">
                <History size={48} strokeWidth={1} className="mb-4 opacity-20" />
                <p className="text-[14px]">{tx("暂无相关订单记录")}</p>
              </div> : visibleOrders.map(order => {
          const isTrading = order.type === 'trading';
          const position = isTrading ? order as Position : null;
          const history = !isTrading ? order as HistoryRecord : null;
          const tradeTone = getTradeTone(order.tradeType);
          return <motion.div key={order.id} layout initial={{
            opacity: 0,
            y: 20
          }} animate={{
            opacity: 1,
            y: 0
          }} exit={{
            opacity: 0,
            scale: 0.95
          }} transition={{
            duration: 0.2
          }} className="bg-[#14141c] rounded-[20px] p-4 flex flex-col gap-4 border-[0.5px] border-white/5 shadow-sm hover:border-white/10 transition-colors cursor-pointer" onClick={() => isTrading ? navigate(`/trading?stock=${order.stockCode}&orderId=${order.id}`) : navigate(`/positions/order/${order.id}`)}>
                    <div className="flex justify-between items-center">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="w-[28px] h-[28px] rounded-full flex items-center justify-center shrink-0 shadow-[0_4px_8px_rgba(0,0,0,0.2)] overflow-hidden bg-white">
                          <ProductLogo code={order.stockCode} letterClassName="text-[11px]" />
                        </div>
                        <span className="truncate text-[15px] font-semibold text-white/90 tracking-tight">
                            {getLocalizedProductName(getFallbackProductInfo(order.stockCode), order.stockCode)}
                        </span>
                        {/* 方向标签放在品种名称后，右侧留给盈亏/倒计时 */}
                        <span className={`text-[11px] px-2 py-0.5 rounded-[6px] font-bold tracking-wider whitespace-nowrap shrink-0 ${tradeTone === 'red' ? 'bg-[#ef4444]/15 text-[#ef4444] border border-[#ef4444]/20' : 'bg-[#10b981]/15 text-[#10b981] border border-[#10b981]/20'}`}>
                          {order.tradeType === 'bull' ? tx("看涨") : tx("看跌")}
                        </span>
                      </div>

                      {/* Right side status/PNL */}
                      {isTrading && position ? (() => {
                        // 倒计时归零但后端定时结算未完成时，显示结算中过渡态；超过 10 秒提示稍候
                        const remainingMs = new Date(position.expectedCloseTime).getTime() - Date.now();
                        if (remainingMs <= 0) {
                          const isLongWait = remainingMs <= -10000;
                          return <div className={`flex items-center gap-1.5 text-[#f59e0b] font-mono ${isLongWait ? 'text-[12px]' : 'text-[14px]'} font-bold`}>
                            <Clock size={14} className="animate-pulse" />{' '}
                            {isLongWait ? tx("结算处理中，请稍候") : tx("结算中...")}
                            {isLongWait && (
                              <button type="button" aria-label={tx("刷新")} className="inline-flex items-center justify-center p-0.5 text-[#f59e0b] opacity-80 hover:opacity-100" onClick={e => {
                                e.stopPropagation();
                                if (manualRefreshing) return;
                                setManualRefreshing(true);
                                void fetchDashboard(false).finally(() => setManualRefreshing(false));
                              }}>
                                <RefreshCw size={14} className={manualRefreshing ? 'animate-spin' : ''} />
                              </button>
                            )}
                          </div>;
                        }
                        return <div className="flex items-center gap-1.5 text-[#f59e0b] font-mono text-[15px] font-bold">
                          <Clock size={14} className="animate-pulse" />{' '}
                          {calculateCountdown(position.expectedCloseTime)}
                        </div>;
                      })() : history ? (() => {
                        // 已结算订单：结果标签 + 按后台结算规则复核后的盈亏金额
                        const result = resolveHistoryResult(history);
                        const pnlText = getHistoryPnlText(history);
                        // 盈亏颜色跟随系统涨跌色设置（draw 中性）
                        const colorClass = result === 'win' ? getToneTextClass(getProfitTone(1)) : result === 'loss' ? getToneTextClass(getProfitTone(-1)) : 'text-white/60';
                        return <div className={`font-mono text-[16px] font-bold ${colorClass}`}>{pnlText}</div>;
                      })() : null}
                    </div>

                    <div className="flex justify-between items-end mt-1">
                      <div className="text-[#8a8a93] text-[13px] font-mono flex items-center">
                        @{isTrading ? Number(position?.openPrice || 0).toFixed(2) : Number(history?.openPrice || 0).toFixed(2)}
                        <ArrowRight size={14} className="rtl:rotate-180 mx-2 text-white/20"  />
                        <span className={isTrading ? 'text-white/20' : 'text-white/70'}>
                          {isTrading ? '—' : Number(history?.closePrice || 0).toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-white/90 font-mono text-[14px] font-medium">
                          {formatUsdBasedAmount(order.investmentAmount)}
                        </span>
                        {/* 订单类型标签：市价 / 限价 / 时间（条件单来源用琥珀色强调） */}
                        <span className={`text-[11px] px-2 py-0.5 rounded-[6px] font-bold tracking-wider whitespace-nowrap shrink-0 border ${order.orderType === 'limit' || order.orderType === 'time' ? 'bg-[#f59e0b]/15 text-[#f59e0b] border-[#f59e0b]/20' : 'bg-white/[0.06] text-white/60 border-white/10'}`}>
                          {order.orderType === 'limit' ? tx("限价") : order.orderType === 'time' ? tx("时间") : tx("市价")}
                        </span>
                      </div>
                    </div>
                  </motion.div>;
        })}
          </AnimatePresence>

          {/* 分页加载：还有未展示的订单或服务端还有更多页时显示「加载更多」 */}
          {!loading && filteredOrders.length > 0 && (hasMoreVisible || hasMoreServer) && <button
            onClick={() => void loadMoreOrders()}
            disabled={loadingMore}
            className="mt-1 mx-auto flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#1a1a24] border border-white/5 text-[13px] font-medium text-[#8a8a93] hover:text-white hover:border-white/15 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed">
            {loadingMore && <RefreshCw size={13} className="animate-spin" />}
            {loadingMore ? tx("加载中...") : tx("加载更多订单")}
          </button>}
      </div>
      </div>

      <BottomNav />

      {/* 模拟资金重置弹窗：样式复用「恭喜获得 $50,000 模拟交易资金」金币堆弹窗（金币插画 + 白色窗口 + 庆祝撒花） */}
      <AnimatePresence>
        {showDemoResetModal && <motion.div initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} exit={{
        opacity: 0
      }} className="fixed inset-0 z-[70] flex items-center justify-center">
            <div className="absolute inset-0 bg-black/70" onClick={() => !resettingDemo && setShowDemoResetModal(false)} />
            <Confetti variant="win" loop />
            <motion.div initial={{
          scale: 0.85,
          y: 24,
          opacity: 0
        }} animate={{
          scale: 1,
          y: 0,
          opacity: 1
        }} exit={{
          scale: 0.92,
          y: 12,
          opacity: 0
        }} transition={{
          type: 'spring',
          stiffness: 380,
          damping: 28
        }} className="relative w-[280px]">
              {/* 顶部金币堆插画（金色放射光效，底部紧贴窗口上边缘） */}
              <div className="relative z-10 flex justify-center pointer-events-none">
                <div className="relative">
                  <img src="/images/reward-coins.png" alt="" className="w-full" draggable={false} />
                  <GoldenRays />
                </div>
              </div>
              {/* 白色窗口（顶部小圆角贴合图片，底部保持大圆角） */}
              <div className="relative bg-white rounded-t-[10px] rounded-b-[24px] pt-5 pb-5 px-5 shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
                <p className="text-center text-[17px] font-bold text-[#1c1c1e]">{tx("重置模拟资金")}</p>
                {/* 恢复金额胶囊：与领取奖励弹窗同款 */}
                <div className="mt-4 h-[52px] rounded-full bg-[#e9f8ef] flex items-center justify-center gap-2.5">
                  <img src="/images/reward-cash-bundle.png" alt="" className="w-[34px]" draggable={false} />
                  <span className="text-[22px] font-bold text-[#1c1c1e] font-mono leading-none">50,000.00</span>
                  <span className="text-[13px] font-semibold text-[#8a9a90]">USD</span>
                </div>
                <p className="mt-3 text-center text-[13px] leading-relaxed text-[#8a8a93]">{tx("您当前可用余额不足，重置模拟资金，可继续体验模拟交易。")}</p>
                <button onClick={handleDemoReset} disabled={resettingDemo} className="mt-5 w-full h-11 rounded-full bg-[#12b76a] hover:bg-[#0ea35d] active:scale-[0.98] transition-all text-white text-[15px] font-bold cursor-pointer shadow-[0_6px_16px_rgba(18,183,106,0.35)] disabled:opacity-60 disabled:cursor-not-allowed">{resettingDemo ? tx("处理中...") : tx("重置资金")}</button>
              </div>
            </motion.div>
          </motion.div>}
      </AnimatePresence>

      {/* Toast Notification */}
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>;
}

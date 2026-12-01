import { useRef, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { devWarnOnce } from '../../utils/devLog';
import { track } from '../../utils/track';
import { NavigationHeader } from './components/NavigationHeader';
import type { Product } from './components/NavigationHeader';
import { TradingChart, type TradingQuoteSummary, type ChartViewMode } from './components/TradingChart';
import { TradingControls, type OrderType, type PendingConditionalOrder } from './components/TradingControls';
import { MarketOverview } from './components/MarketOverview';
import { CoinIntroduction } from './components/CoinIntroduction';
import { TradingHours } from './components/TradingHours';
import { TimeSelector } from './components/TimeSelector';
import { TriggerTimeSelector } from './components/TriggerTimeSelector';
import { AlertDialog } from '../../components/AlertDialog';
import { ShareSheet } from '../../components/ShareSheet';
import { ProductLogo } from '../../components/ProductLogo';
import { GoldenRays } from '../../components/ClaimRewardModal';
import { apiClient, extractData } from '../../utils/api';
import { banReasonFallback, banReasonText } from '../../utils/accountRestrictions';
import { formatCurrencyFull } from '../../utils/currencyDisplay';
import { useAccount } from '../../contexts/AccountContext';
import { AnimatePresence, motion } from 'framer-motion';
import { tx } from "../../i18n/text";
import { getFallbackProductInfo, getLocalizedProductName } from './productInfo';
import { formatPrice } from '../../mock/marketData';
import { Confetti } from '../../components/Confetti';
import { getCurrentDisplayCurrency, DISPLAY_CURRENCY_CHANGE_EVENT, accountToDisplayAmount, displayToUsdAmount } from '../../utils/currencies';
import { fetchTradingConfig, fetchHolidays, isWithinTradingHours, isSymbolOnHoliday, resolveDefaultInvestment, resolvePayoutRate, type TradingConfig, type Holiday } from '../../services/tradingConfig';
import { subscribeBalances, refreshBalances, type BalanceSnapshot } from '../../services/balanceService';
import { MinAmountSheet } from './components/MinAmountSheet';
import { LAST_TRADING_STOCK_KEY } from './index';
const TRADE_GUIDE_COMPLETED_KEY = 'tradeGuideCompleted';
type ActiveTradeStatus = 'bull' | 'bear';
type TradeStatus = 'idle' | ActiveTradeStatus | 'completed';
type CompletedTradeSnapshot = {
  orderId?: number;
  profitLoss: number;
  tradeType: ActiveTradeStatus | null;
  investmentAmount: string;
  entryPrice?: number;
  entryTime?: number;
  entryPointSequence?: number;
};
const hasTriggeredTradeGuide = () => {
  try {
    return localStorage.getItem(TRADE_GUIDE_COMPLETED_KEY) === 'true';
  } catch {
    return false;
  }
};
const markTradeGuideTriggered = () => {
  try {
    localStorage.setItem(TRADE_GUIDE_COMPLETED_KEY, 'true');
  } catch {
    // Storage can be unavailable in restricted browser contexts.
  }
};
/** 定时单默认触发时刻：当前时间 + N 分钟（本地时区，datetime-local 格式） */
const defaultTriggerAt = (minutes = 5): string => {
  const target = new Date(Date.now() + minutes * 60000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
};
interface TradingDetailProps {
  onBack: () => void;
  initialStock?: string;
  initialOrderId?: string | null;
  accountType?: 'demo' | 'real';
}
export function TradingDetail({
  onBack,
  initialStock = 'AAPL.US',
  initialOrderId = null,
  accountType: _accountType = 'demo' // 保留参数但不使用
}: TradingDetailProps) {
  const {
    accountId,
    accountType,
    demoAccountId
  } = useAccount(); // 从 context 获取 accountId
  const navigate = useNavigate();
  const [showTimeSelector, setShowTimeSelector] = useState(false);
  const [showTriggerTimeSelector, setShowTriggerTimeSelector] = useState(false);
  // 引导赠金弹窗：走完交易引导（下单成功弹窗关闭）或欢迎弹窗点击「暂时跳过」后展示
  const [showGuideBonusModal, setShowGuideBonusModal] = useState(false);
  const [selectedTime, setSelectedTime] = useState('00:30');
  const [tempSelectedTime, setTempSelectedTime] = useState('00:30');
  // 订单类型：默认市价（保持组件紧凑），切换到限价/定时才补充对应输入
  const [orderType, setOrderType] = useState<OrderType>('market');
  const [triggerPrice, setTriggerPrice] = useState('');
  const [triggerAt, setTriggerAt] = useState('');
  // 当前品种的待触发条件单（服务端限制同一品种仅一笔）
  const [pendingOrders, setPendingOrders] = useState<PendingConditionalOrder[]>([]);
  // 后端/订单金额一律 USD 记账，投资输入框为展示币种（持仓页所选币种）口径：换算为输入字符串
  const usdToDisplayInput = (usd: number) => String(Math.max(0, accountToDisplayAmount(usd)));
  // 用户是否手动改过投资金额：未改过时默认金额跟随后台配置/币种切换刷新
  const investmentTouchedRef = useRef(false);
  const [investmentAmount, setInvestmentAmount] = useState(() => {
    const currency = getCurrentDisplayCurrency();
    return String(resolveDefaultInvestment(undefined, currency.code, currency.rate));
  });
  const [tradeStatus, setTradeStatus] = useState<TradeStatus>('idle');
  const [countdown, setCountdown] = useState(0);
  const [selectedStock, setSelectedStock] = useState(() =>
    // 交易引导固定使用 BTC（7*24 交易）：周末/休市时段股票等品种无法下单，会导致引导流程走不完
    !initialOrderId && !hasTriggeredTradeGuide() ? 'BTC' : initialStock
  );
  const [balance, setBalance] = useState(0);
  const [balanceLoading, setBalanceLoading] = useState(true);
  // 展示币种切换时：重算依赖换算的展示值，并把投资输入按新旧币种汇率换算（输入为展示币种口径）
  const [, setDisplayCurrencyTick] = useState(0);
  const displayCurrencyRef = useRef(getCurrentDisplayCurrency());
  useEffect(() => {
    const syncCurrency = () => {
      const previous = displayCurrencyRef.current;
      const next = getCurrentDisplayCurrency();
      displayCurrencyRef.current = next;
      setInvestmentAmount(value => {
        if (previous.code === next.code) return value;
        // 未手动改过金额：直接取新币种的后台默认金额（与配置联动）
        if (!investmentTouchedRef.current) {
          return String(resolveDefaultInvestment(tradingConfigRef.current, next.code, next.rate));
        }
        // 手动改过：按新旧币种汇率换算已输入金额
        const amount = parseInt(value || '0');
        if (!Number.isFinite(amount) || amount <= 0) return value;
        return String(Math.max(1, Math.round(amount / previous.rate * next.rate)));
      });
      setDisplayCurrencyTick(t => t + 1);
    };
    window.addEventListener(DISPLAY_CURRENCY_CHANGE_EVENT, syncCurrency);
    return () => window.removeEventListener(DISPLAY_CURRENCY_CHANGE_EVENT, syncCurrency);
  }, []);
  // 本单下单时用户输入的展示币种金额：服务端结算数据只有 USD 金额，
  // 回显输入框时优先用它，避免 USD(2位小数) ×汇率 往返换算产生偏差（如 100,000 → 100,018）
  const lastEnteredDisplayAmountRef = useRef(0);
  const [currentOrderId, setCurrentOrderId] = useState<number | null>(null);
  const [actualProfitLoss, setActualProfitLoss] = useState(0);
  const [isSettling, setIsSettling] = useState(false);
  const [completedTradeType, setCompletedTradeType] = useState<'bull' | 'bear' | null>(null);
  const [completedResultByStock, setCompletedResultByStock] = useState<Record<string, CompletedTradeSnapshot>>({});
  const [alertDialog, setAlertDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    /** 自定义操作按钮文案与回调（如余额不足弹窗的「去入金」） */
    actionText?: string;
    onAction?: () => void;
  }>({
    isOpen: false,
    title: '',
    message: ''
  });
  // 关闭弹窗并跳转存入资金页（余额不足时引导用户充值）
  const goDeposit = () => {
    setAlertDialog(prev => ({
      ...prev,
      isOpen: false
    }));
    navigate('/deposit');
  };
  // 撒花庆祝：开仓成功（open）/ 结算盈利（win）；key 变化用于重复触发
  const [confettiState, setConfettiState] = useState<{ variant: 'open' | 'win'; key: number } | null>(null);
  const triggerConfetti = (variant: 'open' | 'win') => {
    setConfettiState({
      variant,
      key: Date.now()
    });
  };
  const [entryPrice, setEntryPrice] = useState<number | undefined>(undefined);
  const [entryTime, setEntryTime] = useState<number | undefined>(undefined);
  const [entryPointSequence, setEntryPointSequence] = useState<number | undefined>(undefined);
  const [targetTime, setTargetTime] = useState<number | null>(null); // 目标时间（秒）
  const [latestPrice, setLatestPrice] = useState<number>(0); // 最新价格
  const [latestTime, setLatestTime] = useState<number>(0); // 最新时间
  const [latestPointSequence, setLatestPointSequence] = useState<number | undefined>(undefined);
  const latestPointRef = useRef<{
    price: number;
    time: number;
    sequence?: number;
  } | null>(null);
  const [guideStep, setGuideStep] = useState(() => {
    if (initialOrderId || hasTriggeredTradeGuide()) {
      return -1;
    }
    return 0;
  });
  // 引导流程是否进行中（ref 版本）：余额拉取与下单均强制走模拟账户，避免真实账户余额不足打断引导
  const guideActiveRef = useRef(guideStep >= 0);
  const closeTriggeredRef = useRef(false);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [activeOrderByStock, setActiveOrderByStock] = useState<Record<string, any>>({});
  // ref 镜像：结算兜底逻辑在定时器闭包中读取最新进行中订单与当前品种，避免闭包过期
  const activeOrderByStockRef = useRef<Record<string, any>>({});
  activeOrderByStockRef.current = activeOrderByStock;
  const selectedStockRef = useRef(selectedStock);
  selectedStockRef.current = selectedStock;
  const [quoteSummary, setQuoteSummary] = useState<TradingQuoteSummary | null>(null);
  // 图表时间维度（实时|近1周|近1月|近3月|近1年）与图表类型：本地持久化，实时视图不支持蜡烛图
  const [chartViewMode, setChartViewMode] = useState<ChartViewMode>(() => {
    try {
      const saved = localStorage.getItem('chartViewMode');
      return saved === 'w' || saved === 'm' || saved === '3m' || saved === 'y' ? saved : 'rt';
    } catch {
      return 'rt';
    }
  });
  const [chartChartType, setChartChartType] = useState<'candle' | 'area' | 'line'>(() => {
    try {
      const saved = localStorage.getItem('chartChartType');
      return saved === 'candle' || saved === 'area' || saved === 'line' ? saved : 'area';
    } catch {
      return 'area';
    }
  });
  const chartViewModeRef = useRef(chartViewMode);
  chartViewModeRef.current = chartViewMode;
  const chartTypeRef = useRef(chartChartType);
  chartTypeRef.current = chartChartType;
  useEffect(() => {
    try {
      localStorage.setItem('chartViewMode', chartViewMode);
      localStorage.setItem('chartChartType', chartChartType);
    } catch {
      // Storage 不可用时忽略
    }
  }, [chartViewMode, chartChartType]);
  // 切换品种时图表时间维度恢复默认实时：历史窗口（近1周/月/3月/年）不跨品种保留，
  // 新品种必须从实时视图起步（秒级跳动/下单联动均依赖实时 Tick）。比较值幂等，StrictMode 重放安全
  const lastStockForViewRef = useRef(selectedStock);
  useEffect(() => {
    if (lastStockForViewRef.current === selectedStock) return;
    lastStockForViewRef.current = selectedStock;
    if (chartViewModeRef.current !== 'rt') {
      setChartViewMode('rt');
    }
  }, [selectedStock]);
  // 交易组件联动（核心业务）：下单成功强制切回实时 Tab；蜡烛图自动降级面积图，
  // 确保倒计时秒级跳动时图表依赖最新 Tick 顺滑实时绘制
  const syncChartForActiveTrade = () => {
    if (chartViewModeRef.current !== 'rt') {
      setChartViewMode('rt');
    }
    if (chartTypeRef.current === 'candle') {
      setChartChartType('area');
    }
  };
  // 行情可用性：图表快照/SSE 流不可用期间禁用下单（如实提示，不用假行情下单）
  const [quoteAvailable, setQuoteAvailable] = useState(false);
  // 品种交易配置：来自后台行情管理模块（接口不可用时不回退写死赔率，禁用下单并提示）
  const [tradingConfig, setTradingConfig] = useState<TradingConfig | null>(null);
  // 交易配置加载失败标记：展示「交易配置加载失败」提示
  const [tradingConfigFailed, setTradingConfigFailed] = useState(false);
  // 结算待确认：close 接口多次重试仍失败时，不本地伪造盈亏/加余额，标记待确认并保持轮询，资产以服务端为准
  const [settlementPending, setSettlementPending] = useState(false);
  const settlementPendingRef = useRef(false);
  // 交易日历（节假日）+ 交易时段实时状态（声明见下方对应 effect）
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [tradingOpenLive, setTradingOpenLive] = useState<boolean | null>(null);
  const [showStickyQuote, setShowStickyQuote] = useState(false);
  // 品种行情分享（方案 v2.0 场景 1）：统一分享窗口
  const [showShare, setShowShare] = useState(false);
  // 分享卡 ③ 行情详情区附图：当日近 30 分钟价格序列（打开分享窗口时按需拉取，失败不阻塞分享）
  const [shareSparkline, setShareSparkline] = useState<number[]>([]);
  const loadShareSparkline = async () => {
    setShareSparkline([]);
    try {
      const response = await apiClient.get(`/api/quote/kline/${selectedStock}`, {
        params: { interval: '1m', limit: 30 }
      });
      const payload = extractData<{ data?: Array<{ price?: number; close?: number }> } | Array<{ price?: number; close?: number }>>(response);
      const rows = Array.isArray(payload) ? payload : payload?.data || [];
      const closes = rows.map(row => Number((row as { price?: number; close?: number }).price ?? (row as { close?: number }).close)).filter(Number.isFinite);
      if (closes.length >= 2) {
        setShareSparkline(closes.slice(-30));
      }
    } catch {
      /* 走势图为可选装饰：接口失败保持空序列，分享卡不渲染附图 */
    }
  };
  const selectedProduct = products.find(product => product.code === selectedStock);
  const selectedFallbackProduct = getFallbackProductInfo(selectedStock);
  const selectedName = getLocalizedProductName(selectedProduct || selectedFallbackProduct, selectedStock);
  const selectedCompletedResult = completedResultByStock[selectedStock];
  const activeTradeType = tradeStatus === 'bull' || tradeStatus === 'bear'
    ? tradeStatus
    : tradeStatus === 'completed' && selectedCompletedResult
      ? completedTradeType
      : null;
  const selectedProfitLoss = selectedCompletedResult?.profitLoss ?? actualProfitLoss;
  const showCompletedProfit = tradeStatus === 'completed' && !!selectedCompletedResult && !isSettling;
  const displayQuote = quoteSummary || {
    price: selectedProduct?.price || latestPrice || 0,
    change: selectedProduct?.change || 0,
    changePercent: selectedProduct?.changePercent || 0,
    isUpTrend: (selectedProduct?.change || 0) >= 0,
    time: latestTime || 0
  };
  // 赔率来自后台交易配置，按当前下单金额（USD 等值）匹配赔率分档；接口不可用时回退 92
  const profitRate = resolvePayoutRate(tradingConfig, parseInt(investmentAmount || '0') / getCurrentDisplayCurrency().rate);
  // 交易闸门：品种下架/暂停交易/休市（节假日或非交易时段）时禁止下单
  // tradingOpenLive 为本地每秒实时重算结果（未出首帧时回退接口快照值），跨过开/收市边界立即生效
  const effectiveTradingOpen = tradingOpenLive ?? tradingConfig?.tradingOpen ?? false;
  const selectedOnHoliday = isSymbolOnHoliday(holidays, selectedStock);
  const tradingClosed = !!tradingConfig && (!tradingConfig.enabled || !effectiveTradingOpen);
  const tradingClosedMessage = !tradingConfig
    ? ''
    : !tradingConfig.enabled
      ? tx("该品种已暂停交易，请稍后再试")
      : selectedOnHoliday
        ? tx("今日为节假日休市，暂停交易")
        : tradingConfig.closeReason === 'delisted'
          ? tx("该品种已下架，暂停交易")
          : tx("当前非交易时段，请在开市后进行交易");
  // 结算闭包内读取最新交易配置
  const tradingConfigRef = useRef<TradingConfig | null>(null);
  tradingConfigRef.current = tradingConfig;

  // 条件单基础值：触发价精度沿用品种小数位，限价默认跟随当前价
  const priceDecimals = Number(tradingConfig?.decimals ?? 2);
  const currentQuotePrice = latestPrice || selectedProduct?.price || 0;
  const loadPendingOrders = async () => {
    try {
      const response = await apiClient.get('/trade/conditional-orders', {
        params: { accountType, stockCode: selectedStock }
      });
      const data = extractData<PendingConditionalOrder[]>(response);
      setPendingOrders(Array.isArray(data) ? data : []);
    } catch {
      // 条件单列表不可用不阻塞市价交易
      setPendingOrders([]);
    }
  };
  useEffect(() => {
    void loadPendingOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountType, selectedStock]);
  // 待触发单轮询：存在委托时每 10s 刷新列表（触发/过期后自动从待触发卡与 K 线标记中移除）
  useEffect(() => {
    if (pendingOrders.length === 0) return;
    const timer = window.setInterval(() => {
      void loadPendingOrders();
    }, 10000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingOrders.length, accountType, selectedStock]);
  // 切换品种：条件单输入与类型复位为市价，避免把上一个品种的触发条件带过来
  useEffect(() => {
    setOrderType('market');
    setTriggerPrice('');
    setTriggerAt('');
  }, [selectedStock]);

  // 当 initialStock 真正变化时才同步 selectedStock。
  // 注意不能用「首次跳过」ref 标记：StrictMode 下 effect 会重放，标记被消费后重放仍会执行，
  // 把引导会话初始的 BTC 覆盖回 initialStock。这里比较值本身，幂等且重放安全。
  const lastInitialStockRef = useRef(initialStock);
  useEffect(() => {
    if (lastInitialStockRef.current === initialStock) return;
    lastInitialStockRef.current = initialStock;
    setSelectedStock(initialStock);
  }, [initialStock]);

  // 记住当前停留的品种：再次进入交易页时默认回到该品种（含引导会话的 BTC、左右滑动/顶栏切换）
  useEffect(() => {
    if (selectedStock) {
      localStorage.setItem(LAST_TRADING_STOCK_KEY, selectedStock);
    }
  }, [selectedStock]);

  // 拉取品种交易配置（后台行情管理下发；接口不可用时不回退写死赔率，禁用下单并提示）
  useEffect(() => {
    let cancelled = false;
    setTradingConfig(null);
    setTradingConfigFailed(false);
    fetchTradingConfig(selectedStock).then(config => {
      if (!cancelled) {
        setTradingConfig(config);
        setTradingConfigFailed(config === null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedStock]);

  // 交易日历（节假日）：配合交易时段做本地实时判断
  useEffect(() => {
    let cancelled = false;
    void fetchHolidays().then(list => {
      if (!cancelled) {
        setHolidays(list);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 交易时段实时状态：每秒按本地时间重算（上下架 + 交易时段 + 节假日），
  // 仅在开/收市状态翻转时更新（避免每秒无谓重渲染），保证停留在交易页跨过
  // 开/收市边界时立即切换展示；翻转后回拉一次服务端配置刷新 closeReason 等权威数据。
  // 切换其他导航页再回来时组件重挂载，同样按当前时刻重新评估展示。
  const tradingOpenLiveRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (!tradingConfig) return;
    const evaluate = () => {
      const open = tradingConfig.enabled
        && isWithinTradingHours(tradingConfig.tradingHours)
        && !isSymbolOnHoliday(holidays, selectedStock);
      if (tradingOpenLiveRef.current !== open) {
        tradingOpenLiveRef.current = open;
        setTradingOpenLive(open);
        // 状态翻转后回拉服务端配置（刷新 closeReason/赔率等），接口不可用时保持本地重算结果
        void fetchTradingConfig(selectedStock).then(config => setTradingConfig(config));
      }
    };
    evaluate();
    const timer = window.setInterval(evaluate, 1000);
    return () => window.clearInterval(timer);
  }, [tradingConfig, holidays, selectedStock]);

  // 品种交易配置就绪后：未手动改过金额且处于空闲态时，输入框取该品种配置的默认投资金额
  //（币种键缺失/接口未返回时回落前端内置默认表，并夹到 minAmount/maxAmount 区间）
  useEffect(() => {
    if (investmentTouchedRef.current || tradeStatus !== 'idle') return;
    const currency = getCurrentDisplayCurrency();
    setInvestmentAmount(String(resolveDefaultInvestment(tradingConfig, currency.code, currency.rate)));
  }, [tradingConfig, tradeStatus]);

  // 当有 initialOrderId 时，加载订单详情并恢复交易状态
  useEffect(() => {
    if (initialOrderId) {
      loadOrderAndRestoreState(parseInt(initialOrderId));
    }
  }, [initialOrderId]);
  const resetTradeState = () => {
    setTradeStatus('idle');
    setCountdown(0);
    setCurrentOrderId(null);
    setActualProfitLoss(0);
    closeTriggeredRef.current = false;
    setIsSettling(false);
    setSettlementPending(false);
    settlementPendingRef.current = false;
    setCompletedTradeType(null);
    setEntryPrice(undefined);
    setEntryTime(undefined);
    setEntryPointSequence(undefined);
    setTargetTime(null);
  };
  const applyCompletedOrderState = (snapshot: CompletedTradeSnapshot) => {
    setTradeStatus('completed');
    setCountdown(0);
    setCurrentOrderId(null);
    setActualProfitLoss(snapshot.profitLoss);
    closeTriggeredRef.current = false;
    setIsSettling(false);
    setCompletedTradeType(snapshot.tradeType);
    setInvestmentAmount(snapshot.investmentAmount);
    // 防御性转换：快照 entryPrice/entryTime 可能来自服务端 decimal 列（字符串），
    // 未转 number 会让 KLineChart 的 getEntryAnchorKey 因 typeof !== 'number' 判空、开仓标识不绘制
    setEntryPrice(snapshot.entryPrice != null ? Number(snapshot.entryPrice) : undefined);
    setEntryTime(snapshot.entryTime != null ? Number(snapshot.entryTime) : undefined);
    setEntryPointSequence(typeof snapshot.entryPointSequence === 'number' ? snapshot.entryPointSequence : undefined);
    setTargetTime(null);
  };
  const applyOpenOrderState = (orderData: any) => {
    setGuideStep(-1);
    setCurrentOrderId(orderData.id);
    setTradeStatus(orderData.tradeType);
    // 后端订单金额一律 USD 记账：回填展示币种输入框
    // 服务端恢复的订单没有用户原始输入，清空 ref，让快照回退到 USD 换算口径
    lastEnteredDisplayAmountRef.current = orderData.enteredAmount != null ? Number(orderData.enteredAmount) : 0;
    // 优先回填用户下单时输入的展示币种金额（enteredAmount），
    // 避免 USD 两位小数取整后再 ×汇率 的往返换算把 100,000 变成 100,018 之类偏差
    setInvestmentAmount(orderData.enteredAmount != null
      ? String(orderData.enteredAmount)
      : usdToDisplayInput(Number(orderData.investmentAmount) || 0));
    setCompletedResultByStock(prev => {
      // 恢复开仓态时清除该品种的旧结算结果；无旧结果时必须返回原引用，
      // 否则每次都新建对象会让下方依赖 completedResultByStock 的恢复 effect 无限重跑（高频重渲染）
      if (!(orderData.stockCode in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[orderData.stockCode];
      return next;
    });
    // 后端 decimal 列（openPrice）经 mysql2 返回字符串、bigint 列（entryChartTime）返回数字：
    // 必须统一转 number，否则 KLineChart 的 getEntryAnchorKey 因 typeof !== 'number' 判空，
    // 切页/刷新恢复后开仓标识无法绘制（这才是开仓标识消失的根因）
    const restoredEntryPrice = orderData.entryChartPrice ?? orderData.openPrice;
    setEntryPrice(restoredEntryPrice != null ? Number(restoredEntryPrice) : undefined);
    const restoredEntryTime = orderData.entryChartTime ?? new Date(orderData.openTime).getTime() / 1000;
    setEntryTime(restoredEntryTime != null ? Number(restoredEntryTime) : undefined);
    setEntryPointSequence(typeof orderData.entryChartSequence === 'number' ? orderData.entryChartSequence : undefined);
    const expectedCloseTime = new Date(orderData.expectedCloseTime).getTime() / 1000;
    setTargetTime(expectedCloseTime);
    const now = Date.now() / 1000;
    const remaining = Math.max(0, Math.ceil(expectedCloseTime - now));
    setCountdown(remaining);
    const durationSeconds = orderData.durationSeconds;
    const minutes = Math.floor(durationSeconds / 60);
    const seconds = durationSeconds % 60;
    setSelectedTime(`${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`);
  };

  // 当进入交易页时，按品种缓存进行中的订单
  useEffect(() => {
    let cancelled = false;
    const checkAndRestoreActiveOrder = async (attempt = 0) => {
      // 如果已经有 initialOrderId，说明是从持仓页点击进来的，不需要再检查
      if (initialOrderId) return;

      // 如果没有 accountId，等待账户加载
      if (!accountId) return;
      try {
        // 获取当前账户类型的进行中订单
        const response = await apiClient.get('/trade/orders/open', {
          params: {
            accountType
          }
        });
        const openOrders = extractData(response) || [];
        if (cancelled) return;

        // 按品种缓存进行中的订单
        if (openOrders && openOrders.length > 0) {
          const orderMap = openOrders.reduce((map: Record<string, any>, order: any) => {
            map[order.stockCode] = order;
            return map;
          }, {});
          setActiveOrderByStock(orderMap);
          const stockCode = selectedStockRef.current;
          if (orderMap[stockCode]) {
            applyOpenOrderState(orderMap[stockCode]);
          } else {
            void restoreRecentSettledFor(stockCode);
          }
        } else {
          void restoreRecentSettledFor(selectedStockRef.current);
        }
      } catch (error) {
        devWarnOnce(tx("检查进行中订单失败:"), error);
        // 后端偶发慢查询/超时：重试一次；仍失败保持 idle，不阻塞页面使用
        if (!cancelled && attempt < 1) {
          window.setTimeout(() => {
            if (!cancelled) void checkAndRestoreActiveOrder(attempt + 1);
          }, 1500);
        }
      }
    };
    checkAndRestoreActiveOrder();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, accountType, initialOrderId]);
  useEffect(() => {
    if (initialOrderId) {
      return;
    }
    // 引导「下单成功」弹窗展示期间（guideStep === 4）不允许订单恢复逻辑把它重置为 -1：
    // 下单后 activeOrderByStock 变化会触发本 effect，否则弹窗一闪而过，引导流程走不完
    if (guideStep === 4) {
      return;
    }
    const activeOrder = activeOrderByStock[selectedStock];
    const completedResult = completedResultByStock[selectedStock];
    if (activeOrder) {
      applyOpenOrderState(activeOrder);
    } else if (completedResult) {
      applyCompletedOrderState(completedResult);
    } else if (tradeStatus !== 'idle') {
      resetTradeState();
    } else {
      // 空闲且无本地结果：以服务端为准检查该品种是否 60s 内刚结算（离开页面期间完成结算），恢复结果展示
      void restoreRecentSettledFor(selectedStock);
    }
  }, [selectedStock, activeOrderByStock, completedResultByStock, initialOrderId, tradeStatus, guideStep]);
  useEffect(() => {
    latestPointRef.current = null;
    setLatestPrice(0);
    setLatestTime(0);
    setLatestPointSequence(undefined);
    setQuoteSummary(null);
  }, [selectedStock]);
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) {
      return;
    }
    const handleScroll = () => {
      setShowStickyQuote(container.scrollTop > 105);
    };
    handleScroll();
    container.addEventListener('scroll', handleScroll, {
      passive: true
    });
    return () => container.removeEventListener('scroll', handleScroll);
  }, []);
  useEffect(() => {
    const handleStartGuide = () => {
      if (tradeStatus === 'idle' && !hasTriggeredTradeGuide()) {
        setGuideStep(0);
      }
    };
    window.addEventListener('start-trade-guide', handleStartGuide);
    return () => window.removeEventListener('start-trade-guide', handleStartGuide);
  }, [tradeStatus]);
  useEffect(() => {
    if (guideStep === 0) {
      markTradeGuideTriggered();
    }
  }, [guideStep]);

  // 加载订单详情并恢复交易状态
  const loadOrderAndRestoreState = async (orderId: number) => {
    const requestedEntryPoint = latestPointRef.current
      ? { ...latestPointRef.current }
      : latestPrice && latestTime
        ? {
          price: latestPrice,
          time: latestTime,
          sequence: latestPointSequence
        }
        : null;
    try {
      const response = await apiClient.get(`/trade/order/${orderId}`);
      const orderData = extractData(response);

      // 检查订单是否还在进行中
      if (orderData.status === 'open') {
        setSelectedStock(orderData.stockCode);
        setActiveOrderByStock(prev => ({
          ...prev,
          [orderData.stockCode]: orderData
        }));
        applyOpenOrderState(orderData);
      } else if (orderData.status === 'closed') {
        // 从持仓页进入但订单已结算（离开期间由服务端完成）：以服务端为准恢复结果展示与「重新交易」按钮
        setSelectedStock(orderData.stockCode);
        applySettledOrder(orderData, { refreshBalance: false });
      }
    } catch (error) {
      devWarnOnce(tx("加载订单详情失败:"), error);
    }
  };
  // 到期时长选项来自后台交易配置（秒），接口不可用时使用默认档位；
  // 单位文案按语言本地化（秒/分钟等，key 见 resources/*/common.json）
  const formatExpiryOption = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return {
      value: `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`,
      label: seconds < 60
        ? tx('{{seconds}}秒', { seconds })
        : rest === 0
          ? tx('{{minutes}}分钟({{seconds}}秒)', { minutes, seconds })
          : tx('{{minutes}}分钟{{seconds}}秒', { minutes, seconds })
    };
  };
  const expiryDurations = tradingConfig?.expiryOptions?.length ? tradingConfig.expiryOptions : [15, 30, 60, 180, 300];
  const timeOptions = expiryDurations.map(formatExpiryOption);

  // 用户手动确认过到期时长后，不再被后台配置自动覆盖
  const userPickedTimeRef = useRef(false);

  // 到期时长跟随后台配置：默认时长未应用或当前选择不在配置范围内时，回退到后台默认时长（或第一档）。
  // 注意不能只在「当前选择不在配置范围内」时才回退：初始硬编码 30s 通常也在配置档位里，
  // 会导致后台配置的 defaultDuration（如 60s）永远不生效
  useEffect(() => {
    if (tradeStatus !== 'idle') {
      return;
    }
    if (userPickedTimeRef.current) {
      return;
    }
    const defaultDuration = tradingConfig?.defaultDuration;
    // 无后台默认时长配置时保持初始 30s
    if (!defaultDuration) {
      return;
    }
    const fallbackSeconds = expiryDurations.includes(defaultDuration) ? defaultDuration : expiryDurations[0];
    const currentSeconds = parseInt(selectedTime.split(':')[0]) * 60 + parseInt(selectedTime.split(':')[1]);
    if (currentSeconds === fallbackSeconds) {
      return;
    }
    const value = formatExpiryOption(fallbackSeconds).value;
    setSelectedTime(value);
    setTempSelectedTime(value);
  }, [tradingConfig]);

  // 获取账户余额（P0-4）：与 AccountHeader 共用 balanceService 单例轮询（demo+real 各 1 次/5s），
  // 引导流程强制使用模拟账户余额（真实账户余额不足会弹"去入金"，导致引导走不完）
  useEffect(() => {
    const apply = (s: BalanceSnapshot) => {
      const type: 'demo' | 'real' = guideActiveRef.current ? 'demo' : accountType;
      const data = s[type];
      // 下单校验与展示口径 = 可用余额（真实余额 + 已激活赠金 − 交易中冻结资金），与后台公式一致
      setBalance(data?.availableBalance ?? data?.balance ?? 0);
      setBalanceLoading(false);
    };
    // 订阅即回调当前快照；账户类型切换时重建订阅闭包，改读新账户的余额
    return subscribeBalances(apply);
  }, [accountType]);

  // 引导激活状态同步到 ref（apply 闭包读取 ref，避免读到过期状态）；引导结束时刷新一次真实账户余额
  useEffect(() => {
    const active = guideStep >= 0;
    if (guideActiveRef.current !== active) {
      guideActiveRef.current = active;
      if (!active) void refreshBalances();
    }
  }, [guideStep]);
  const handleConfirmTime = () => {
    userPickedTimeRef.current = true;
    setSelectedTime(tempSelectedTime);
    setShowTimeSelector(false);
    if (guideStep === 1) {
      setGuideStep(2);
    }
  };
  // 最低起投金额提示（底部弹出面板）：最低 1 USD，按当前展示币种换算
  const [minAmountSheet, setMinAmountSheet] = useState<{ open: boolean; message: string }>({
    open: false,
    message: ''
  });
  // 余额（记账币种 VND）按当前展示币种换算格式化（切换币种后弹窗文案实时跟随）
  const formatBalanceForDisplay = (value: number) =>
    formatCurrencyFull(accountToDisplayAmount(value), getCurrentDisplayCurrency());
  // 金额校验：最低起投/单笔上限/风控限额均来自后台品种交易配置（USD），按展示币种换算；
  // 提示文案统一带出后台配置的限额数值（USD + 展示币种换算值），与最低起投提示同格式
  const validateTradeAmount = (amount: number) => {
    const currency = getCurrentDisplayCurrency();
    const rateText = currency.rate >= 100
      ? currency.rate.toLocaleString('en-US', { maximumFractionDigits: 0 })
      : currency.rate.toLocaleString('en-US', { maximumFractionDigits: 4 });
    const minUsd = tradingConfig?.minAmount ?? 1;
    const minInCurrency = Math.ceil(minUsd * currency.rate);
    if (amount < minInCurrency) {
      const message = currency.code === 'USD'
        ? tx("根据监管合规要求，单笔交易最低起投金额为1USD，请调整金额后重新下单。")
        : tx("根据监管合规要求，单笔交易最低起投金额为1USD={rate} {code}，请调整金额后重新下单。")
            .replace('{rate}', rateText)
            .replace('{code}', currency.code);
      setMinAmountSheet({ open: true, message });
      return false;
    }
    const maxInCurrency = tradingConfig?.maxAmount ? Math.floor(tradingConfig.maxAmount * currency.rate) : 0;
    if (maxInCurrency > 0 && amount > maxInCurrency) {
      const maxUsdText = Number(tradingConfig?.maxAmount).toLocaleString('en-US');
      const message = currency.code === 'USD'
        ? tx("根据平台规则，单笔交易最大投资金额为{max}USD，请调整金额后重新下单。").replace('{max}', maxUsdText)
        : tx("根据平台规则，单笔交易最大投资金额为{max}USD={amount} {code}，请调整金额后重新下单。")
            .replace('{max}', maxUsdText)
            .replace('{amount}', maxInCurrency.toLocaleString('en-US'))
            .replace('{code}', currency.code);
      setMinAmountSheet({ open: true, message });
      return false;
    }
    const riskInCurrency = tradingConfig?.riskLimit ? Math.floor(tradingConfig.riskLimit * currency.rate) : 0;
    if (riskInCurrency > 0 && amount > riskInCurrency) {
      const limitUsdText = Number(tradingConfig?.riskLimit).toLocaleString('en-US');
      const message = currency.code === 'USD'
        ? tx("根据平台风控要求，单笔交易最大交易金额为{limit}USD，请调整金额后重新下单。").replace('{limit}', limitUsdText)
        : tx("根据平台风控要求，单笔交易最大交易金额为{limit}USD={amount} {code}，请调整金额后重新下单。")
            .replace('{limit}', limitUsdText)
            .replace('{amount}', riskInCurrency.toLocaleString('en-US'))
            .replace('{code}', currency.code);
      setMinAmountSheet({ open: true, message });
      return false;
    }
    return true;
  };
  // 下单失败统一提示：金额限额类错误（后端按品种交易配置校验）走底部弹出面板，
  // 与前端校验保持同一交互窗口，避免旧「创建订单失败」弹窗重复弹出
  const showOrderError = (error: any) => {
    // 账户限制拦截（禁止交易，仅真实账户）：弹窗说明原因（reasonKey 按用户语言翻译，未命中回退后台落库说明）
    const data = error?.response?.data ?? {};
    if (data.errorCode === 'TRADE_BANNED' || data.reasonKey) {
      const reason = banReasonText(data.reasonKey) || banReasonFallback(data.reason);
      setAlertDialog({
        isOpen: true,
        title: tx("暂时无法交易"),
        message: reason
          ? tx('您的账户已被限制交易，原因：{{reason}}', { reason })
          : tx('您的账户已被限制交易，暂时无法下单，如有疑问请联系在线客服。')
      });
      return;
    }
    // 归一化后端报错信息：数组消息取首条拼接；类校验器/参数白名单等内部错误（如
    // "property xxx should not exist"）属于技术性信息，不应直接透出给用户，统一转友好提示
    const rawMessage = error?.response?.data?.message;
    let msg = Array.isArray(rawMessage)
      ? rawMessage.filter((item: unknown) => typeof item === 'string').join('；')
      : typeof rawMessage === 'string'
        ? rawMessage
        : '';
    if (msg.includes('最低起投金额') || msg.includes('最大投资金额') || msg.includes('风控限额')) {
      setMinAmountSheet({ open: true, message: msg });
      return;
    }
    if (msg.includes('should not exist') || /^property\s/i.test(msg)) {
      msg = '';
    }
    setAlertDialog({
      isOpen: true,
      title: tx("创建订单失败"),
      message: msg || tx("创建订单失败，请稍后重试")
    });
  };
  /** 切换订单类型：首次进入限价/定时时补齐默认值，避免空输入 */
  const handleOrderTypeChange = (type: OrderType) => {
    setOrderType(type);
    if (type === 'limit' && !triggerPrice.trim() && currentQuotePrice > 0) {
      setTriggerPrice(currentQuotePrice.toFixed(priceDecimals));
    }
    if (type === 'time' && !triggerAt) {
      setTriggerAt(defaultTriggerAt(5));
    }
  };
  /**
   * 条件单本地校验与提交参数（口径与 web 端 OrderPanel 一致）：
   * 限价需方向正确且偏离 ≤20%；定时需晚于当前时间且不超过 24 小时、按分钟整分触发。
   */
  const resolveConditionalPayload = (direction: 'bull' | 'bear'):
    | { error: string }
    | { payload: Record<string, unknown> } => {
    if (orderType === 'market') return { payload: {} };
    if (orderType === 'limit') {
      const price = Number(triggerPrice);
      if (!triggerPrice.trim() || !Number.isFinite(price) || price <= 0) {
        return { error: tx("请输入触发价") };
      }
      if (currentQuotePrice > 0) {
        if (Math.abs(price - currentQuotePrice) / currentQuotePrice > 0.2) {
          return { error: tx("触发价偏离当前价过大") };
        }
        if (direction === 'bull' && price < currentQuotePrice) {
          return { error: tx("看涨触发价不能低于当前价") };
        }
        if (direction === 'bear' && price > currentQuotePrice) {
          return { error: tx("看跌触发价不能高于当前价") };
        }
      }
      return { payload: { orderType: 'limit', triggerPrice: price } };
    }
    const rawTs = Date.parse(triggerAt);
    const minuteTs = Math.floor(rawTs / 60000) * 60000;
    if (!Number.isFinite(rawTs) || minuteTs <= Date.now()) {
      return { error: tx("触发时间需晚于当前时间") };
    }
    if (minuteTs > Date.now() + 24 * 3600 * 1000) {
      return { error: tx("触发时间不能超过当前时间24小时") };
    }
    return { payload: { orderType: 'time', triggerTime: new Date(minuteTs).toISOString() } };
  };
  /** 撤销待触发条件单：成功后刷新列表与余额（解冻资金） */
  const handleCancelConditional = async (orderId: number) => {
    try {
      await apiClient.post(`/trade/order/${orderId}/cancel`);
      setAlertDialog({
        isOpen: true,
        title: tx("提示"),
        message: tx("条件单已撤销")
      });
      void loadPendingOrders();
      void refreshBalances();
    } catch {
      setAlertDialog({
        isOpen: true,
        title: tx("提示"),
        message: tx("撤销失败，请稍后重试")
      });
    }
  };
  const handleBullTrade = async () => {
    const conditional = resolveConditionalPayload('bull');
    if ('error' in conditional) {
      setAlertDialog({ isOpen: true, title: tx("提示"), message: conditional.error });
      return;
    }
    if (tradingClosed) {
      setAlertDialog({
        isOpen: true,
        title: tx("暂时无法交易"),
        message: tradingClosedMessage || tx("休市中")
      });
      return;
    }
    // 行情不可用 / 交易配置缺失：阻止下单（无有效行情/赔率时绝不假数据下单）
    if (!quoteAvailable) {
      setAlertDialog({
        isOpen: true,
        title: tx("暂时无法交易"),
        message: tx("行情暂不可用，请稍后重试")
      });
      return;
    }
    if (!tradingConfig) {
      setAlertDialog({
        isOpen: true,
        title: tx("暂时无法交易"),
        message: tx("交易配置加载失败，请稍后重试")
      });
      return;
    }
    const seconds = parseInt(selectedTime.split(':')[0]) * 60 + parseInt(selectedTime.split(':')[1]);
    const amount = parseInt(investmentAmount);
    if (isNaN(amount) || amount <= 0) {
      setAlertDialog({
        isOpen: true,
        title: tx("提示"),
        message: tx("请输入有效的投资金额")
      });
      return;
    }
    if (!validateTradeAmount(amount)) {
      return;
    }
    if (balanceLoading) {
      setAlertDialog({
        isOpen: true,
        title: tx("提示"),
        message: tx("正在加载账户信息，请稍候")
      });
      return;
    }
    if (!accountId) {
      setAlertDialog({
        isOpen: true,
        title: tx("提示"),
        message: tx("账户信息加载中，请稍候")
      });
      return;
    }
    if (balance <= 0) {
      setAlertDialog({
        isOpen: true,
        title: tx("余额不足"),
        message: tx("账户余额不足，请先充值"),
        actionText: tx("去入金"),
        onAction: goDeposit
      });
      return;
    }
    // 余额判断与下单金额统一为 USD 记账口径：输入金额为展示币种，需先换算再比较
    const amountUsd = displayToUsdAmount(amount);
    if (amountUsd > balance) {
      setAlertDialog({
        isOpen: true,
        title: tx("余额不足"),
        message: tx('账户可用余额不足，当前可用余额：{{balance}}', { balance: formatBalanceForDisplay(balance) }),
        actionText: tx("去入金"),
        onAction: goDeposit
      });
      return;
    }

    // 检查是否已有进行中的交易
    if (tradeStatus !== 'idle') {
      setAlertDialog({
        isOpen: true,
        title: tx("提示"),
        message: tx("您已有进行中的交易，请等待当前交易完成")
      });
      return;
    }
    const requestedEntryPoint = latestPointRef.current
      ? { ...latestPointRef.current }
      : latestPrice && latestTime
        ? {
          price: latestPrice,
          time: latestTime,
          sequence: latestPointSequence
        }
        : null;
    try {
      // 已用当前金额下单：视为手动确认，之后默认金额不再自动覆盖输入框
      investmentTouchedRef.current = true;
      lastEnteredDisplayAmountRef.current = amount;
      const response = await apiClient.post('/trade/order', {
        stockCode: selectedStock,
        stockName: selectedName,
        tradeType: 'bull',
        investmentAmount: amountUsd,
        durationSeconds: seconds,
        // 条件单由服务端在触发瞬间写入 K 线时间锚点，市价单沿用客户端下单时的点
        entryChartTime: orderType === 'market' ? requestedEntryPoint?.time : undefined,
        ...conditional.payload,
        // 下单端口标记：后台订单列表按「交易平台」区分 APP 端 / Web 端
        platform: 'app',
        accountId: guideActiveRef.current && demoAccountId ? demoAccountId : accountId // 引导流程强制使用模拟账户，避免真实账户余额不足打断引导
      });
      const orderData = extractData(response);
      // 条件单不立即开仓：提示已创建并刷新待触发列表，不进入倒计时/持仓态
      if (orderType !== 'market') {
        setAlertDialog({
          isOpen: true,
          title: tx("提示"),
          message: orderType === 'limit'
            ? tx("限价单已创建，价格达到触发价后自动开仓")
            : tx("时间单已创建，到达触发时刻后自动开仓")
        });
        void refreshBalances();
        void loadPendingOrders();
        return;
      }
      syncChartForActiveTrade();
      const entryPoint = requestedEntryPoint;
      const nextOrder = {
        ...orderData,
        stockCode: selectedStock,
        stockName: selectedName,
        tradeType: 'bull',
        // 记录用户下单时输入的展示币种金额，结算/回显时直接复用，避免 USD 换算往返取整偏差
        enteredAmount: amount,
        entryChartPrice: entryPoint?.price,
        entryChartTime: entryPoint?.time,
        entryChartSequence: entryPoint?.sequence
      };
      setCurrentOrderId(orderData.id);
      setActiveOrderByStock(prev => ({
        ...prev,
        [selectedStock]: nextOrder
      }));
      closeTriggeredRef.current = false;
      setIsSettling(false);
      setCompletedTradeType(null);
      setCountdown(seconds);
      setTradeStatus('bull');
      // 保存买入价和买入时间 - 使用K线图的最新价格和时间
      setEntryPrice(entryPoint?.price || latestPrice || orderData.openPrice);
      setEntryTime(entryPoint?.time || latestTime || Date.now() / 1000);
      setEntryPointSequence(entryPoint?.sequence ?? latestPointSequence);
      // 设置目标时间
      setTargetTime(new Date(orderData.expectedCloseTime).getTime() / 1000);
      if (guideStep === 3) {
        setGuideStep(4);
      }
      triggerConfetti('open');
      // trade_submitted：下单成功（核心行为事件，双账户通用）
      track('trade_submitted', {
        symbol: selectedStock,
        direction: 'bull',
        amount: amountUsd,
        duration: seconds,
        account_type: guideActiveRef.current ? 'demo' : accountType,
      });
      void refreshBalances(); // 刷新余额
    } catch (error: any) {
      devWarnOnce(tx("创建订单失败:"), error);
      showOrderError(error);
    }
  };
  const handleBearTrade = async () => {
    const conditional = resolveConditionalPayload('bear');
    if ('error' in conditional) {
      setAlertDialog({ isOpen: true, title: tx("提示"), message: conditional.error });
      return;
    }
    if (tradingClosed) {
      setAlertDialog({
        isOpen: true,
        title: tx("暂时无法交易"),
        message: tradingClosedMessage || tx("休市中")
      });
      return;
    }
    // 行情不可用 / 交易配置缺失：阻止下单（无有效行情/赔率时绝不假数据下单）
    if (!quoteAvailable) {
      setAlertDialog({
        isOpen: true,
        title: tx("暂时无法交易"),
        message: tx("行情暂不可用，请稍后重试")
      });
      return;
    }
    if (!tradingConfig) {
      setAlertDialog({
        isOpen: true,
        title: tx("暂时无法交易"),
        message: tx("交易配置加载失败，请稍后重试")
      });
      return;
    }
    const seconds = parseInt(selectedTime.split(':')[0]) * 60 + parseInt(selectedTime.split(':')[1]);
    const amount = parseInt(investmentAmount);
    if (isNaN(amount) || amount <= 0) {
      setAlertDialog({
        isOpen: true,
        title: tx("提示"),
        message: tx("请输入有效的投资金额")
      });
      return;
    }
    if (!validateTradeAmount(amount)) {
      return;
    }
    if (balanceLoading) {
      setAlertDialog({
        isOpen: true,
        title: tx("提示"),
        message: tx("正在加载账户信息，请稍候")
      });
      return;
    }
    if (!accountId) {
      setAlertDialog({
        isOpen: true,
        title: tx("提示"),
        message: tx("账户信息加载中，请稍候")
      });
      return;
    }
    if (balance <= 0) {
      setAlertDialog({
        isOpen: true,
        title: tx("余额不足"),
        message: tx("账户余额不足，请先充值"),
        actionText: tx("去入金"),
        onAction: goDeposit
      });
      return;
    }
    // 余额判断与下单金额统一为 USD 记账口径：输入金额为展示币种，需先换算再比较
    const amountUsd = displayToUsdAmount(amount);
    if (amountUsd > balance) {
      setAlertDialog({
        isOpen: true,
        title: tx("余额不足"),
        message: tx('账户可用余额不足，当前可用余额：{{balance}}', { balance: formatBalanceForDisplay(balance) }),
        actionText: tx("去入金"),
        onAction: goDeposit
      });
      return;
    }

    // 检查是否已有进行中的交易
    if (tradeStatus !== 'idle') {
      setAlertDialog({
        isOpen: true,
        title: tx("提示"),
        message: tx("您已有进行中的交易，请等待当前交易完成")
      });
      return;
    }
    const requestedEntryPoint = latestPointRef.current
      ? { ...latestPointRef.current }
      : latestPrice && latestTime
        ? {
          price: latestPrice,
          time: latestTime,
          sequence: latestPointSequence
        }
        : null;
    try {
      // 已用当前金额下单：视为手动确认，之后默认金额不再自动覆盖输入框
      investmentTouchedRef.current = true;
      lastEnteredDisplayAmountRef.current = amount;
      const response = await apiClient.post('/trade/order', {
        stockCode: selectedStock,
        stockName: selectedName,
        tradeType: 'bear',
        investmentAmount: amountUsd,
        durationSeconds: seconds,
        // 条件单由服务端在触发瞬间写入 K 线时间锚点，市价单沿用客户端下单时的点
        entryChartTime: orderType === 'market' ? requestedEntryPoint?.time : undefined,
        ...conditional.payload,
        // 下单端口标记：后台订单列表按「交易平台」区分 APP 端 / Web 端
        platform: 'app',
        accountId: guideActiveRef.current && demoAccountId ? demoAccountId : accountId // 引导流程强制使用模拟账户，避免真实账户余额不足打断引导
      });
      const orderData = extractData(response);
      // 条件单不立即开仓：提示已创建并刷新待触发列表，不进入倒计时/持仓态
      if (orderType !== 'market') {
        setAlertDialog({
          isOpen: true,
          title: tx("提示"),
          message: orderType === 'limit'
            ? tx("限价单已创建，价格达到触发价后自动开仓")
            : tx("时间单已创建，到达触发时刻后自动开仓")
        });
        void refreshBalances();
        void loadPendingOrders();
        return;
      }
      syncChartForActiveTrade();
      const entryPoint = requestedEntryPoint;
      const nextOrder = {
        ...orderData,
        stockCode: selectedStock,
        stockName: selectedName,
        tradeType: 'bear',
        // 记录用户下单时输入的展示币种金额，结算/回显时直接复用，避免 USD 换算往返取整偏差
        enteredAmount: amount,
        entryChartPrice: entryPoint?.price,
        entryChartTime: entryPoint?.time,
        entryChartSequence: entryPoint?.sequence
      };
      setCurrentOrderId(orderData.id);
      setActiveOrderByStock(prev => ({
        ...prev,
        [selectedStock]: nextOrder
      }));
      closeTriggeredRef.current = false;
      setIsSettling(false);
      setCompletedTradeType(null);
      setCountdown(seconds);
      setTradeStatus('bear');
      // 保存买入价和买入时间 - 使用K线图的最新价格和时间
      setEntryPrice(entryPoint?.price || latestPrice || orderData.openPrice);
      setEntryTime(entryPoint?.time || latestTime || Date.now() / 1000);
      setEntryPointSequence(entryPoint?.sequence ?? latestPointSequence);
      // 设置目标时间
      setTargetTime(new Date(orderData.expectedCloseTime).getTime() / 1000);
      if (guideStep === 3) {
        setGuideStep(4);
      }
      triggerConfetti('open');
      // trade_submitted：下单成功（核心行为事件，双账户通用）
      track('trade_submitted', {
        symbol: selectedStock,
        direction: 'bear',
        amount: amountUsd,
        duration: seconds,
        account_type: guideActiveRef.current ? 'demo' : accountType,
      });
      void refreshBalances(); // 刷新余额
    } catch (error: any) {
      devWarnOnce(tx("创建订单失败:"), error);
      showOrderError(error);
    }
  };
  const handleResetTrade = () => {
    // 停止盈利撒花的持续展示，恢复待交易状态
    setConfettiState(null);
    // 结算结果确认持久化：把该品种最近结算单标记为「已确认」，刷新/切页后不再回显旧的「重新交易」态。
    // 失败时重试一次并提示；本地状态照常复位（用户可立即重新下单），不依赖确认结果阻塞交互。
    const completedOrderId = completedResultByStock[selectedStock]?.orderId;
    if (completedOrderId != null) {
      const acknowledge = (retry: boolean) => {
        apiClient.post(`/trade/order/${completedOrderId}/acknowledge`).catch(error => {
          if (retry) {
            window.setTimeout(() => acknowledge(false), 800);
          } else {
            devWarnOnce(tx("确认结算结果失败:"), error);
          }
        });
      };
      acknowledge(true);
    }
    resetTradeState();
    setActiveOrderByStock(prev => {
      const next = {
        ...prev
      };
      delete next[selectedStock];
      return next;
    });
    setCompletedResultByStock(prev => {
      const next = { ...prev };
      delete next[selectedStock];
      return next;
    });
    // 用户已确认「重新交易」：60s 内不再对该品种触发最近结算结果恢复，
    // 否则空闲兜底会立刻把刚结算的旧单弹回结果态，导致无法重新下单
    settledRestoreCheckedRef.current[selectedStock] = Date.now();
    void refreshBalances(); // 刷新余额
  };
  const applySettledOrder = (orderData: any, options: {
    refreshBalance?: boolean;
  } = {}) => {
    const profitLoss = Number(orderData?.profitLoss ?? 0);
    const settledStock = orderData?.stockCode || selectedStock;
    const settledTradeType = orderData?.tradeType || (tradeStatus === 'bull' || tradeStatus === 'bear' ? tradeStatus : null);
    let completedSnapshot: CompletedTradeSnapshot;
    setCompletedResultByStock(prev => {
      const existing = prev[settledStock];
      completedSnapshot = {
        orderId: orderData?.id != null ? Number(orderData.id) : existing?.orderId,
        profitLoss,
        tradeType: settledTradeType,
        // 快照 investmentAmount 供输入框回填（展示币种口径）：
        // 优先用本单下单时记录的用户输入金额，避免 USD 换算往返取整偏差；
        // 无记录时才按服务端 USD 金额换算回填
        investmentAmount: orderData?.enteredAmount != null ? String(orderData.enteredAmount)
          : lastEnteredDisplayAmountRef.current > 0 ? String(lastEnteredDisplayAmountRef.current)
          : orderData?.investmentAmount != null ? usdToDisplayInput(Number(orderData.investmentAmount))
          : String(existing?.investmentAmount ?? investmentAmount),
        // 服务端订单实体字段为 openPrice/openTime（无 entryPrice/entryTime），恢复结算单时同样可用于 K 线标注。
        // 关键：decimal 列（openPrice）经 mysql2 返回字符串，必须转 number，否则 K 线开仓标识因
        // typeof !== 'number' 判空而无法绘制；entryTime 优先用持久化的开仓点 K 线时间（entryChartTime），
        // 与行情快照桶时间精确对齐（openTime 存在 ±1~2s 偏差）。
        entryPrice: orderData?.entryPrice != null ? Number(orderData.entryPrice)
          : orderData?.openPrice != null ? Number(orderData.openPrice)
          : existing?.entryPrice ?? entryPrice,
        entryTime: orderData?.entryChartTime != null ? Number(orderData.entryChartTime)
          : orderData?.entryTime != null ? Number(orderData.entryTime)
          : orderData?.openTime ? new Date(orderData.openTime).getTime() / 1000
          : existing?.entryTime ?? entryTime,
        entryPointSequence: orderData?.entryPointSequence ?? existing?.entryPointSequence ?? entryPointSequence
      };
      return {
        ...prev,
        [settledStock]: completedSnapshot
      };
    });
    if (settledStock === selectedStock) {
      setActualProfitLoss(profitLoss);
      setCompletedTradeType(settledTradeType);
      setTradeStatus('completed');
      // 结算完成：清空倒计时与活跃订单标记，边缘闪烁提醒立即停止
      setCurrentOrderId(null);
      setTargetTime(null);
      setCountdown(0);
      // 盈利结算触发撒花庆祝
      if (profitLoss > 0) {
        triggerConfetti('win');
      }
    }
    setIsSettling(false);
    setActiveOrderByStock(prev => {
      const next = {
        ...prev
      };
      delete next[settledStock];
      return next;
    });
    if (options.refreshBalance !== false) {
      void refreshBalances();
    }
  };
  // 最近已结算订单恢复（以服务端为准）：回页/切品种时，若该品种最近刚结算
  //（离开页面期间由后端调度器完成结算），恢复盈亏结果展示与「重新交易」按钮。
  // 窗口对齐图表实时视图的 1s 快照回看范围（300 条 ≈ 5 分钟）：超过该范围开仓点已不在
  // 快照内，即使恢复结果态也无法画出开仓标识；60s 订单结算后用户稍晚切回（如 2~3 分钟）
  // 仍应能看到开仓标识，故不能只用 60s。带防重记录（品种 → 上次查询时刻），避免 effect 重跑时反复请求。
  const SETTLED_RESTORE_WINDOW_MS = 5 * 60 * 1000;
  const settledRestoreCheckedRef = useRef<Record<string, number>>({});
  const restoreRecentSettledFor = async (stockCode: string) => {
    if (!stockCode) return;
    const now = Date.now();
    const lastChecked = settledRestoreCheckedRef.current[stockCode];
    if (lastChecked && now - lastChecked < 60_000) return;
    settledRestoreCheckedRef.current[stockCode] = now;
    try {
      const response = await apiClient.get('/trade/orders', {
        params: { status: 'closed', limit: 10, accountType }
      });
      const closedOrders = extractData(response) || [];
      const recent = (Array.isArray(closedOrders) ? closedOrders : []).find(order =>
        order?.stockCode === stockCode
        && order?.closeTime
        && now - new Date(order.closeTime).getTime() < SETTLED_RESTORE_WINDOW_MS
        && !order?.resultAcknowledgedAt); // 已确认（点击过「重新交易」）的结算单不再回显，避免刷新后回滚为旧结果态
      if (recent) {
        applySettledOrder(recent, { refreshBalance: false });
      }
    } catch (error) {
      devWarnOnce(tx("查询最近结算订单失败:"), error);
    }
  };
  // 结算：以服务端结果为准。close 接口重试期间持续轮询；多次重试仍失败时，
  // 绝不本地伪造盈亏或加余额，改为标记「结算确认中」并保持低速轮询直至服务端确认。
  const settleOrder = async (orderId: number, attempt = 0) => {
    try {
      const response = await apiClient.post(`/trade/order/${orderId}/close`);
      const orderData = extractData(response);
      settlementPendingRef.current = false;
      setSettlementPending(false);
      applySettledOrder(orderData);
    } catch (error: any) {
      devWarnOnce(tx("订单结算失败:"), error.response?.data || error);
      try {
        const detailResponse = await apiClient.get(`/trade/order/${orderId}`);
        const orderData = extractData(detailResponse);
        if (orderData?.status === 'closed') {
          settlementPendingRef.current = false;
          setSettlementPending(false);
          applySettledOrder(orderData);
          return;
        }
      } catch (detailError) {
        devWarnOnce(tx("获取结算订单详情失败:"), detailError);
      }
      if (attempt < 8) {
        window.setTimeout(() => settleOrder(orderId, attempt + 1), attempt < 2 ? 600 : 1000);
        return;
      }
      // 结算确认中：持仓标记待确认，提示稍后在持仓记录查看；继续低速轮询，资产以服务端为准
      if (!settlementPendingRef.current) {
        settlementPendingRef.current = true;
        setSettlementPending(true);
        setAlertDialog({
          isOpen: true,
          title: tx("结算确认中"),
          message: tx("结算确认中，请稍后在持仓记录查看结果")
        });
      }
      window.setTimeout(() => settleOrder(orderId, attempt + 1), 5000);
    }
  };

  // Countdown effect - 使用实时计算而不是递减
  useEffect(() => {
    if (targetTime && (tradeStatus === 'bull' || tradeStatus === 'bear')) {
      const timer = setInterval(() => {
        const now = Date.now() / 1000;
        const remaining = Math.max(0, Math.ceil(targetTime - now));
        setCountdown(remaining);
        if (remaining <= 0 && !closeTriggeredRef.current) {
          closeTriggeredRef.current = true;
          // 兜底：currentOrderId 意外为空时（如恢复竞态）从进行中订单缓存取，仍取不到则复位为可下单状态，
          // 任何分支下都不允许永久停留在「倒计时 0S」的无结果中间态
          const fallbackOrder = activeOrderByStockRef.current[selectedStockRef.current];
          const orderId = currentOrderId ?? fallbackOrder?.id;
          if (orderId) {
            setIsSettling(true);
            window.setTimeout(() => settleOrder(orderId), 600);
          } else {
            resetTradeState();
          }
        }
      }, 250); // 降低刷新频率，减少交易页整体重渲染压力

      return () => clearInterval(timer);
    }
  }, [targetTime, tradeStatus, currentOrderId]);

  // 计算预期收益（USD 记账基准：输入金额为展示币种，先换算为 USD 再乘赔率；赔率按下单金额 USD 匹配后台分档）
  const expectedProfit = displayToUsdAmount(parseFloat(investmentAmount || '0')) * profitRate / 100;
  // 根据交易状态决定显示的收益：未交易/进行中显示预估收益（投资金额 × 赔率），已结算显示实际盈亏
  const displayProfit = tradeStatus === 'completed' ? selectedProfitLoss : expectedProfit;
  const changeSign = displayQuote.change >= 0 ? '+' : '';
  const switchStockByOffset = (offset: number) => {
    if (products.length === 0) {
      return;
    }
    const currentIndex = products.findIndex(product => product.code === selectedStock);
    if (currentIndex < 0) {
      return;
    }
    const nextIndex = currentIndex + offset;
    if (nextIndex >= 0 && nextIndex < products.length) {
      setSelectedStock(products[nextIndex].code);
    }
  };
  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    touchStartX.current = event.touches[0].clientX;
    touchStartY.current = event.touches[0].clientY;
  };
  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null || touchStartY.current === null) {
      return;
    }
    const dx = touchStartX.current - event.changedTouches[0].clientX;
    const dy = touchStartY.current - event.changedTouches[0].clientY;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      switchStockByOffset(dx > 0 ? 1 : -1);
    }
    touchStartX.current = null;
    touchStartY.current = null;
  };
  return <div ref={scrollContainerRef} onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} className="h-screen overflow-y-auto bg-[#09090b] pb-[280px]">
      <div className={`fixed start-0 end-0 top-0 z-30 border-b border-white/5 bg-[#09090b]/94 px-4 py-3 backdrop-blur-xl transition-all duration-200 ${showStickyQuote ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 pointer-events-none'}`}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="h-7 w-7 shrink-0 overflow-hidden rounded-full bg-white/5">
              {/* 品种 Logo：读取后台配置的品种 Logo，未配置显示首字母（静态 /logo 资源已下线） */}
              <ProductLogo code={selectedStock} name={selectedName} />
            </div>
            <div className="min-w-0 truncate text-[15px] font-bold text-white">{selectedName}</div>
          </div>
          <div className="grid shrink-0 grid-cols-3 gap-3 text-end font-mono">
            {quoteAvailable ? <div className="text-[15px] font-bold text-white">{formatPrice(displayQuote.price)}</div>
              : <div className="text-[15px] font-bold text-[#8a8a93]">--</div>}
            {quoteAvailable ? <div className={`text-[13px] font-bold ${displayQuote.isUpTrend ? 'text-[#ef4444]' : 'text-[#10b981]'}`}>{changeSign}{formatPrice(displayQuote.change)}</div>
              : <div className="text-[13px] font-bold text-[#8a8a93]">--</div>}
            {quoteAvailable ? <div className={`text-[13px] font-bold ${displayQuote.isUpTrend ? 'text-[#ef4444]' : 'text-[#10b981]'}`}>{changeSign}{displayQuote.changePercent.toFixed(2)}%</div>
              : <div className="text-[13px] font-bold text-[#8a8a93]">--</div>}
          </div>
        </div>
      </div>

      <NavigationHeader selectedStock={selectedStock} onStockChange={setSelectedStock} onProductsChange={setProducts} />

      {/* 休市/暂停交易提示：来自后台行情管理配置 */}
      {tradingClosed && <div className="mx-4 mt-2 flex items-center gap-2 rounded-[12px] border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[13px] text-amber-400">
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
        <span>{tradingClosedMessage || tx("休市中")}</span>
      </div>}

      {/* 交易配置加载失败：不使用写死赔率，提示并禁用下单 */}
      {tradingConfigFailed && <div className="mx-4 mt-2 flex items-center gap-2 rounded-[12px] border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[13px] text-amber-400">
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
        <span>{tx("交易配置加载失败，暂无法交易")}</span>
      </div>}

      {/* 结算确认中：持仓标记待确认，资产以服务端为准，轮询恢复后自动消除 */}
      {settlementPending && <div className="mx-4 mt-2 flex items-center gap-2 rounded-[12px] border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[13px] text-amber-400">
        <svg className="h-4 w-4 shrink-0 animate-pulse" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
        <span>{tx("结算确认中，请稍后在持仓记录查看结果")}</span>
      </div>}

      <TradingChart countdown={countdown} stockCode={selectedStock} productName={selectedName} onShare={() => {
        setShowShare(true);
        void loadShareSparkline();
      }} entryPrice={entryPrice} entryTime={entryTime} entryPointSequence={entryPointSequence} tradeType={activeTradeType} paused={tradingClosed} viewMode={chartViewMode} chartType={chartChartType} onViewModeChange={setChartViewMode} onChartTypeChange={setChartChartType} onQuoteAvailableChange={setQuoteAvailable} onPriceUpdate={(price, time, sequence) => {
      latestPointRef.current = {
        price,
        time,
        sequence
      };
      setLatestPrice(price);
      setLatestTime(time);
      setLatestPointSequence(sequence);
    }} onQuoteUpdate={setQuoteSummary} conditionalOrders={pendingOrders} profitLoss={accountToDisplayAmount(selectedProfitLoss)} showProfit={showCompletedProfit} />

      {/* TradingControls 的 balance/expectedProfit 契约为 USD 基准（内部 ×rate 换算展示币种），后端余额/收益即 USD 直接传入 */}
      <TradingControls selectedTime={selectedTime} investmentAmount={investmentAmount} tradeStatus={tradeStatus} countdown={countdown} balance={balance} expectedProfit={displayProfit} expectedProfitText={!tradingConfig && tradeStatus === 'idle' ? '--' : undefined} tradeDisabled={!quoteAvailable || !tradingConfig} settlementPending={settlementPending && (tradeStatus === 'bull' || tradeStatus === 'bear')} profitRate={profitRate} actualProfitLoss={actualProfitLoss} onTimeClick={() => {
      if (tradeStatus === 'idle') {
        setTempSelectedTime(selectedTime);
        setShowTimeSelector(true);
      }
    }} onInvestmentChange={value => {
      // 用户手动改过金额：默认金额不再自动覆盖
      investmentTouchedRef.current = true;
      setInvestmentAmount(value);
    }} onBullTrade={handleBullTrade} onBearTrade={handleBearTrade} onResetTrade={handleResetTrade} orderType={orderType} onOrderTypeChange={handleOrderTypeChange} orderTypeDisabled={guideStep >= 0} triggerPrice={triggerPrice} onTriggerPriceChange={setTriggerPrice} triggerAt={triggerAt} onOpenTriggerTimePicker={() => setShowTriggerTimeSelector(true)} currentPrice={currentQuotePrice} priceDecimals={priceDecimals} pendingOrders={pendingOrders} onCancelConditional={handleCancelConditional} guideStep={guideStep} onGuideStepChange={setGuideStep} />

      <MarketOverview stockCode={selectedStock} price={latestPrice || selectedProduct?.price || 0} />
      <CoinIntroduction stockCode={selectedStock} />
      <TradingHours stockCode={selectedStock} sessionGroups={tradingConfig?.tradingHours} />

      <TimeSelector isOpen={showTimeSelector} selectedTime={selectedTime} tempSelectedTime={tempSelectedTime} timeOptions={timeOptions} onClose={() => setShowTimeSelector(false)} onSelectTime={setTempSelectedTime} onConfirm={handleConfirmTime} />

      <TriggerTimeSelector isOpen={showTriggerTimeSelector} value={triggerAt} onClose={() => setShowTriggerTimeSelector(false)} onConfirm={setTriggerAt} />

      <AlertDialog isOpen={alertDialog.isOpen} title={alertDialog.title} message={alertDialog.message} actionText={alertDialog.actionText} onAction={alertDialog.onAction} onClose={() => setAlertDialog({
      isOpen: false,
      title: '',
      message: ''
    })} />

      {/* 统一分享窗口（场景：品种行情） */}
      <ShareSheet
        open={showShare}
        onClose={() => setShowShare(false)}
        scene="market"
        headerText={tx("邀你一起交易赚钱")}
        title={tx("方向对了，收益说话")}
        subtitle={tx("实时行情 · 看涨看跌随你押，节奏拉满。")}
        market={{
          name: selectedName,
          code: selectedStock,
          price: quoteAvailable ? formatPrice(displayQuote.price) : '--',
          changeText: quoteAvailable ? `${displayQuote.changePercent >= 0 ? '+' : ''}${displayQuote.changePercent.toFixed(2)}%` : '--',
          up: displayQuote.isUpTrend,
          logoCode: selectedStock,
          sparkline: shareSparkline,
        }}
        hookText={tx("扫码邀请你一起看行情")}
        footnote={tx("15s 起投 · 看涨/看跌 实时出入金")}
        shareText={(code, link) => `${selectedName} ${tx("实时")} ${quoteAvailable ? formatPrice(displayQuote.price) : '--'}，24h ${displayQuote.changePercent >= 0 ? '+' : ''}${displayQuote.changePercent.toFixed(2)}%。${tx("我看涨，你呢？15 秒起投，下载 JPMTrading 一起跟单 → ")}${link}${tx("（邀请码：")}${code}${tx("）")}`}
        fileName={`${tx('JPMTrading-行情分享')}-${selectedStock.replace(/[^a-z0-9-]/gi, '')}`}
      />

      {/* 最低起投金额提示：底部弹出面板 */}
      <MinAmountSheet open={minAmountSheet.open} message={minAmountSheet.message} onClose={() => setMinAmountSheet(s => ({ ...s, open: false }))} />

      {/* 撒花庆祝层：开仓成功（单次）/ 结算盈利（持续循环展示，点击"重新交易"后停止） */}
      {confettiState && <Confetti key={confettiState.key} variant={confettiState.variant} loop={confettiState.variant === 'win'} onComplete={() => setConfettiState(null)} />}

      {/* 倒计时最后 5 秒：屏幕四周明显闪烁，提醒交易即将结束；倒计时结束/进入结算后立即消失 */}
      <AnimatePresence>
        {countdown > 0 && countdown <= 5 && !!currentOrderId && !isSettling && (tradeStatus === 'bull' || tradeStatus === 'bear') && <motion.div
        initial={{
          opacity: 0
        }} animate={{
          opacity: [0.4, 1, 0.4]
        }} exit={{
          opacity: 0,
          transition: {
            duration: 0
          }
        }} transition={{
          duration: 0.9,
          repeat: Infinity,
          ease: 'easeInOut'
        }} className="pointer-events-none fixed inset-0 z-[55]" style={{
          boxShadow: 'inset 0 0 0 2px rgba(245, 158, 11, 0.6), inset 0 0 100px rgba(245, 158, 11, 0.9), inset 0 0 30px rgba(245, 158, 11, 0.6)'
        }} />}
      </AnimatePresence>

      <AnimatePresence>
        {[1, 2, 3].includes(guideStep) && <motion.div initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} exit={{
        opacity: 0
      }} className="fixed inset-0 z-[35] bg-black/60 backdrop-blur-sm" />}
      </AnimatePresence>

      <AnimatePresence>
        {guideStep === 0 && <motion.div initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} exit={{
        opacity: 0
      }} className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-8 backdrop-blur-sm">
            <motion.div initial={{
          opacity: 0,
          scale: 0.95,
          y: 12
        }} animate={{
          opacity: 1,
          scale: 1,
          y: 0
        }} exit={{
          opacity: 0,
          scale: 0.95,
          y: 12
        }} className="flex w-full max-w-[320px] flex-col items-center rounded-[24px] bg-white p-6 text-center shadow-2xl">
              <div className="relative mb-6 flex h-[88px] w-[88px] items-center justify-center">
                <div className="absolute inset-0 rounded-[24px] bg-gradient-to-br from-[#10b981] to-[#6c48f5] opacity-25 blur-xl" />
                <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[24px] border border-[#10b981]/30 bg-[#1c1c24] shadow-[inset_0_1px_1px_rgba(255,255,255,0.2),0_10px_30px_rgba(0,0,0,0.3)]">
                  <svg width="42" height="42" viewBox="0 0 24 24" fill="none" className="drop-shadow-[0_0_12px_rgba(16,185,129,0.8)]">
                    <path d="M3 17L9 11L13 15L21 7" stroke="url(#guideTrendGrad)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M15 7H21V13" stroke="url(#guideTrendGrad)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                    <defs>
                      <linearGradient id="guideTrendGrad" x1="3" y1="17" x2="21" y2="7" gradientUnits="userSpaceOnUse">
                        <stop stopColor="#6c48f5" />
                        <stop offset="1" stopColor="#10b981" />
                      </linearGradient>
                    </defs>
                  </svg>
                </div>
              </div>
              <h3 className="mb-2 text-[18px] font-bold text-black">{tx("欢迎来到金融交易世界")}</h3>
              <p className="mb-6 text-center text-[16px] font-bold leading-relaxed text-black/80">{tx("15秒带你体验一笔交易")}<br />{tx("准备好了么？")}</p>
              <button onClick={() => {
            markTradeGuideTriggered();
            setGuideStep(1);
          }} className="h-[48px] w-full rounded-[12px] bg-[#10b981] text-[16px] font-bold text-white shadow-[0_4px_12px_rgba(16,185,129,0.3)] transition-colors hover:bg-[#059669]">{tx("开始引导")}</button>
              <button onClick={() => {
            markTradeGuideTriggered();
            setGuideStep(-1);
            setShowGuideBonusModal(true);
          }} style={{
            color: '#000000',
            opacity: 1
          }} className="mt-3 text-[13px] font-medium !text-black">{tx("暂时跳过")}</button>
            </motion.div>
          </motion.div>}
      </AnimatePresence>

      <AnimatePresence>
        {guideStep === 4 && <motion.div initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} exit={{
        opacity: 0
      }} className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-6 backdrop-blur-md">
            <motion.div initial={{
          scale: 0.9,
          opacity: 0,
          y: 20
        }} animate={{
          scale: 1,
          opacity: 1,
          y: 0
        }} exit={{
          scale: 0.9,
          opacity: 0,
          y: 20
        }} className="flex w-full max-w-[320px] flex-col items-center rounded-[24px] border border-white/10 bg-[#1c1c24] p-6 text-center shadow-[0_20px_60px_rgba(0,0,0,0.8)]">
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-[#10b981]/20">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#10b981] shadow-[0_0_20px_rgba(16,185,129,0.5)]">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <path d="M20 6L9 17L4 12" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              </div>
              <h3 className="mb-3 text-[20px] font-bold text-white">{tx("下单成功")}</h3>
              <p className="mb-8 text-[15px] leading-relaxed text-white/70">{tx("恭喜你，完成了第一笔交易。")}<br />{tx("现在只需等待到期结算，中途涨跌不用管。")}</p>
              <button onClick={() => {
            markTradeGuideTriggered();
            setGuideStep(-1);
            setShowGuideBonusModal(true);
          }} className="h-[52px] w-full rounded-full bg-[#10b981] text-[16px] font-bold text-white shadow-[0_4px_15px_rgba(16,185,129,0.35)] transition-colors hover:bg-[#059669]">{tx("知道了")}</button>
            </motion.div>
          </motion.div>}
      </AnimatePresence>

      {/* 引导赠金弹窗：走完引导或跳过引导后，告知平台赠送 50000 美元模拟交易资金。
          样式复用新手启航计划「领取奖励」弹窗（金币堆插画 + 白色窗口），弹窗期间持续庆祝撒花 */}
      <AnimatePresence>
        {showGuideBonusModal && <motion.div initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} exit={{
        opacity: 0
      }} className="fixed inset-0 z-[70] flex items-center justify-center">
            <div className="absolute inset-0 bg-black/70" />
            {/* 庆祝撒花：与交易盈利庆祝同款特效，弹窗展示期间循环播放，关闭即卸载 */}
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
                <p className="text-center text-[17px] font-bold text-[#1c1c1e]">{tx("恭喜获得 $50,000 模拟交易资金")}</p>
                <p className="mt-3 text-center text-[13px] leading-relaxed text-[#8a8a93]">{tx("可交易所有产品，零成本熟悉交易流程")}</p>
                <button onClick={() => {
            setShowGuideBonusModal(false);
            navigate('/trading?stock=BTC');
          }} className="mt-5 w-full h-11 rounded-full bg-[#12b76a] hover:bg-[#0ea35d] active:scale-[0.98] transition-all text-white text-[15px] font-bold cursor-pointer shadow-[0_6px_16px_rgba(18,183,106,0.35)]">{tx("开始模拟交易")}</button>
              </div>
            </motion.div>
          </motion.div>}
      </AnimatePresence>
    </div>;
}

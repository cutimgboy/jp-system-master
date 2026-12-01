import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Clock,
  Loader2,
  Minus,
  Plus,
  ShieldAlert,
  X,
} from 'lucide-react';
import { productDisplayName } from '../../i18n/localize';
import {
  formatDuration,
  availableDurations,
  resolveDefaultInvestment,
  resolvePayoutRate,
  type TradingConfig,
} from '../../lib/trade';
import type { AccountType, AccountRecord, ClosedOrder, ConditionalOrder, OpenOrder, Quote } from '../../lib/types';
import {
  isOrderConfirmEnabled,
  setOrderConfirmEnabled,
  subscribeOrderConfirm,
} from '../../lib/trade-prefs';
import { useI18n } from '../../store/language';

interface OrderPanelProps {
  quote: Quote | null;
  config: TradingConfig | null;
  gate: { open: boolean; message: string };
  accounts: AccountRecord[];
  accountType: AccountType;
  onAccountTypeChange: (type: AccountType) => void;
  duration: number;
  onDurationChange: (seconds: number) => void;
  currencyCode: string;
  ratePerUsd: number;
  /** 投资金额 +/- 步长（当前展示币种单位；0/缺省 = 按默认投资额自动推导） */
  amountStep?: number;
  displayDecimals: number;
  format: (usd: number) => string;
  submitting: boolean;
  resetToken: number;
  /** 当前品种持仓：与图表联动，持仓期间锁定下单并展示倒计时 */
  activeOrder: OpenOrder | null;
  /** 当前持仓剩余秒数 */
  countdown: number;
  /** 近期结算结果：展示盈亏并允许重新交易 */
  completedOrder: ClosedOrder | null;
  /** 当前品种的待触发条件单：在下单面板展示状态并支持撤单 */
  pendingOrders?: ConditionalOrder[];
  onCancelConditional?: (id: number) => void;
  onResetTrade: () => void;
  onSubmit: (
    direction: 'bull' | 'bear',
    amountUsd: number,
    durationSeconds: number,
    conditional?: ConditionalOrderInput,
  ) => Promise<boolean>;
}

/** 条件单下单参数（市价单不传） */
export interface ConditionalOrderInput {
  orderType: 'limit' | 'time';
  /** 限价单触发价 */
  triggerPrice?: number;
  /** 时间单触发时刻（毫秒，按分钟整分） */
  triggerTimeMs?: number;
}

type OrderKind = 'market' | 'limit' | 'time';

const ORDER_KINDS: Array<{ key: OrderKind; label: string }> = [
  { key: 'market', label: '市价' },
  { key: 'limit', label: '限价' },
  { key: 'time', label: '时间' },
];

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 默认触发时间：当前时间 + 5 分钟（分钟级） */
function defaultTriggerParts(offsetMinutes: number): { date: string; clock: string } {
  const target = new Date(Date.now() + offsetMinutes * 60 * 1000);
  return {
    date: `${target.getFullYear()}-${pad2(target.getMonth() + 1)}-${pad2(target.getDate())}`,
    clock: `${pad2(target.getHours())}:${pad2(target.getMinutes())}`,
  };
}

/** 日期 → 本地 YYYY-MM-DD */
function toDateValue(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** 本地日期 + 时分 → 毫秒时间戳（秒位固定 00） */
function parseLocalTrigger(date: string, clock: string): number {
  if (!date || !clock) return NaN;
  return new Date(`${date}T${clock}:00`).getTime();
}

/** 距触发时长：时:分；不足 1 分钟展示到秒（如 00:00:03），避免最后一分钟看不出变化 */
function formatTriggerDistance(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, targetMs - nowMs);
  const totalSeconds = Math.floor(diff / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (diff < 60_000) {
    const seconds = totalSeconds % 60;
    return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
  }
  return `${pad2(hours)}:${pad2(minutes)}`;
}

/** 快捷金额：按可用余额比例填充（100% 即全部可用余额） */
const QUICK_RATIOS: Array<{ ratio: number; label: string }> = [
  { ratio: 0.25, label: '25%' },
  { ratio: 0.5, label: '50%' },
  { ratio: 0.75, label: '75%' },
  { ratio: 1, label: '全部' },
];

/** 数值小数位（用于价格步长精度，如 0.001 → 3） */
function decimalPlacesOf(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const text = String(value);
  const dot = text.indexOf('.');
  return dot >= 0 ? Math.min(8, text.length - dot - 1) : 0;
}

/** 滚轮选择器单项高度 */
const WHEEL_ITEM_H = 32;
/** 滚轮选择器可视高度：3 行（内嵌在下单面板内，避免遮挡行情） */
const WHEEL_HEIGHT = WHEEL_ITEM_H * 3;
/** 滚轮选择器上下留白：让首末项也能滚动到中间选中带 */
const WHEEL_PADDING = (WHEEL_HEIGHT - WHEEL_ITEM_H) / 2;

/** 滚轮列：上下滚动选择，中间高亮带表示当前值 */
function WheelColumn({
  items,
  value,
  onChange,
  ariaLabel,
}: {
  items: Array<{ value: number; label: string }>;
  value: number;
  onChange: (value: number) => void;
  ariaLabel: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  // 程序化滚动期间忽略 scroll 事件，避免与用户滚动互相触发
  const programmaticRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);
  const index = Math.max(0, items.findIndex((item) => item.value === value));

  // 打开时定位到当前选中项
  useEffect(() => {
    const element = listRef.current;
    if (!element) return;
    programmaticRef.current = true;
    element.scrollTop = index * WHEEL_ITEM_H;
    const timer = window.setTimeout(() => {
      programmaticRef.current = false;
    }, 120);
    return () => window.clearTimeout(timer);
    // 仅首次挂载定位，后续由用户滚动驱动
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const settle = () => {
    const element = listRef.current;
    if (!element || programmaticRef.current) return;
    const next = Math.min(items.length - 1, Math.max(0, Math.round(element.scrollTop / WHEEL_ITEM_H)));
    const target = items[next];
    if (target && target.value !== value) onChange(target.value);
  };

  const scrollToValue = (nextValue: number) => {
    const element = listRef.current;
    const nextIndex = items.findIndex((item) => item.value === nextValue);
    if (!element || nextIndex < 0) return;
    programmaticRef.current = true;
    element.scrollTo({ top: nextIndex * WHEEL_ITEM_H, behavior: 'smooth' });
    window.setTimeout(() => {
      programmaticRef.current = false;
    }, 220);
  };

  return (
    <div className="relative min-w-0 flex-1" style={{ height: WHEEL_HEIGHT }} aria-label={ariaLabel} role="listbox">
      {/* 中间选中带 */}
      <div
        className="pointer-events-none absolute inset-x-1 top-1/2 -translate-y-1/2 rounded-lg border"
        style={{ height: WHEEL_ITEM_H, borderColor: 'rgba(139,92,246,0.5)', background: 'rgba(139,92,246,0.10)' }}
      />
      <div
        ref={listRef}
        onScroll={() => {
          if (timerRef.current) window.clearTimeout(timerRef.current);
          timerRef.current = window.setTimeout(settle, 90);
        }}
        className="h-full overflow-y-auto [&::-webkit-scrollbar]:hidden"
        style={{
          scrollbarWidth: 'none',
          scrollSnapType: 'y mandatory',
          paddingTop: WHEEL_PADDING,
          paddingBottom: WHEEL_PADDING,
        }}
      >
        {items.map((item) => {
          const active = item.value === value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => {
                onChange(item.value);
                scrollToValue(item.value);
              }}
              className="tabular flex w-full items-center justify-center text-[12px] transition-colors"
              style={{
                height: WHEEL_ITEM_H,
                scrollSnapAlign: 'center',
                color: active ? 'var(--text-primary)' : 'var(--text-tertiary)',
                fontWeight: active ? 600 : 400,
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 输入框内的步进按钮（金额 / 触发价共用） */
function StepButton({
  sign,
  onClick,
  disabled,
  ariaLabel,
}: {
  sign: 'minus' | 'plus';
  onClick: () => void;
  disabled?: boolean;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:cursor-not-allowed disabled:opacity-40"
      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)', background: 'var(--bg-panel)' }}
    >
      {sign === 'minus' ? <Minus size={13} /> : <Plus size={13} />}
    </button>
  );
}

export function OrderPanel({
  quote,
  config,
  gate,
  accounts,
  accountType,
  onAccountTypeChange,
  duration,
  onDurationChange,
  currencyCode,
  ratePerUsd,
  amountStep,
  displayDecimals,
  format,
  submitting,
  resetToken,
  activeOrder,
  countdown,
  completedOrder,
  pendingOrders = [],
  onCancelConditional,
  onResetTrade,
  onSubmit,
}: OrderPanelProps) {
  const [amount, setAmount] = useState('');
  const [confirming, setConfirming] = useState<'bull' | 'bear' | null>(null);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  // 订单类型：市价 / 限价 / 时间（默认市价，旧行为不变）
  const [orderKind, setOrderKind] = useState<OrderKind>('market');
  const [triggerPriceInput, setTriggerPriceInput] = useState('');
  const initialTrigger = defaultTriggerParts(5);
  const [triggerDate, setTriggerDate] = useState(initialTrigger.date);
  const [triggerClock, setTriggerClock] = useState(initialTrigger.clock);
  // 触发日期/时刻滚轮弹层（自定义，替代浏览器原生日期时间控件，统一设计系统）
  const [triggerDateOpen, setTriggerDateOpen] = useState(false);
  const [triggerClockOpen, setTriggerClockOpen] = useState(false);
  // 展开时把滚轮面板滚入可视区，避免被下单卡内部滚动区裁切
  const datePanelRef = useRef<HTMLDivElement>(null);
  const clockPanelRef = useRef<HTMLDivElement>(null);
  // 距触发倒计时每分钟刷新
  const [nowMs, setNowMs] = useState(() => Date.now());
  // 条件单方向校验错误（看涨触发价低于现价等）
  const [conditionalError, setConditionalError] = useState('');
  // 下单确认偏好：关闭后点击看涨/看跌直接下单（一键开仓）
  const [confirmEnabled, setConfirmEnabled] = useState(isOrderConfirmEnabled);
  // 确认弹窗内的「一键开仓」勾选：本次确认后不再弹窗
  const [skipConfirmNext, setSkipConfirmNext] = useState(false);
  const { t, language } = useI18n();
  // 用户手动改过金额后，不再被默认金额覆盖
  const investmentTouchedRef = useRef(false);

  const account = accounts.find((item) => item.accountType === accountType) ?? null;
  // 可用口径与后端一致：真实余额 + 已解锁赠金 − 交易中冻结（真实资金 + 赠金）
  const availableUsd =
    Number(account?.balance ?? 0) -
    Number(account?.frozenBalance ?? 0) +
    Number(account?.bonusUnlocked ?? 0) -
    Number(account?.bonusFrozen ?? 0);
  const frozenUsd = Number(account?.frozenBalance ?? 0) + Number(account?.bonusFrozen ?? 0);
  const durations = availableDurations(config);
  const defaultAmount = resolveDefaultInvestment(config, currencyCode, ratePerUsd);
  const usdAmount = Number(amount) / (ratePerUsd || 1);
  // 预览口径：未输入时按默认投资额对应分档赔率预先展示赔率与收益
  const previewUsd =
    amount.trim() && Number.isFinite(usdAmount) && usdAmount > 0 ? usdAmount : defaultAmount / (ratePerUsd || 1);
  const payoutRate = resolvePayoutRate(config, previewUsd);
  const profit = Number.isFinite(previewUsd) ? (previewUsd * payoutRate) / 100 : 0;
  const isDemo = accountType !== 'real';

  // 下单页与图表联动状态：持仓中锁定输入并展示倒计时，结算后展示盈亏并可重新交易
  const isTrading = Boolean(activeOrder);
  const isCompleted = !isTrading && Boolean(completedOrder);
  const locked = isTrading || isCompleted;
  const activeUsd = Number(activeOrder?.investmentAmount ?? 0);
  const activeRate = Number(activeOrder?.profitRate ?? resolvePayoutRate(config, activeUsd));
  const activeProfit = (activeUsd * activeRate) / 100;
  const completedProfitLoss = Number(completedOrder?.profitLoss ?? 0);
  const completedWin = completedProfitLoss >= 0;
  const completedLabel = `${completedWin ? '+' : '-'}${format(Math.abs(completedProfitLoss))}`;
  const activeBull = activeOrder?.tradeType === 'bull';

  // 设置页切换确认偏好后，下单面板即时同步
  useEffect(() => subscribeOrderConfirm(setConfirmEnabled), []);

  // 距触发/距过期倒计时：按秒刷新，保证跨分钟时展示不失真
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const lastResetRef = useRef(resetToken);
  // 品种或订单类型切换标记：切换后投资金额恢复为后台配置的默认值
  const lastAmountScopeRef = useRef(`${quote?.code ?? ''}|${orderKind}`);
  useEffect(() => {
    const reset = lastResetRef.current !== resetToken;
    lastResetRef.current = resetToken;
    const scope = `${quote?.code ?? ''}|${orderKind}`;
    const switched = lastAmountScopeRef.current !== scope;
    lastAmountScopeRef.current = scope;
    if (reset || switched) {
      investmentTouchedRef.current = false;
    }
    if (reset) {
      // 下单成功后重置触发价编辑标记，下次进入限价时重新跟随最新价
      triggerTouchedRef.current = false;
      setConfirming(null);
      setTimePickerOpen(false);
      setConditionalError('');
      setTriggerDateOpen(false);
      setTriggerClockOpen(false);
    }
    if (!investmentTouchedRef.current) {
      setAmount(defaultAmount > 0 ? String(defaultAmount) : '');
    }
  }, [resetToken, defaultAmount, quote?.code, orderKind]);

  // 比例快捷填充：填充基数 = min(可用余额, 单笔上限)，再按比例换算为展示币种金额
  const ratioBaseUsd = (() => {
    const maxUsd = Number(config?.maxAmount) > 0 ? Number(config?.maxAmount) : Number.POSITIVE_INFINITY;
    return Math.min(Math.max(0, availableUsd), maxUsd);
  })();
  const applyRatio = (ratio: number) => {
    const value = ratioBaseUsd * ratio * (ratePerUsd || 1);
    investmentTouchedRef.current = true;
    setAmount(displayDecimals === 0 ? String(Math.round(value)) : value.toFixed(2));
  };

  // 投资金额步长：优先后台「开户国家配置-本币投资金额步长」，未配置时按默认投资额 10% 自动推导
  const resolvedAmountStep = (() => {
    const configured = Number(amountStep);
    if (configured > 0) return configured;
    const base = defaultAmount > 0 ? defaultAmount : 1;
    const unit = displayDecimals === 0 ? 1 : 10 ** -displayDecimals;
    return Math.max(unit, Number((base / 10).toFixed(displayDecimals)));
  })();
  /** 投资金额 +/−：不低于 0，且不超过 min(可用余额, 单笔上限) */
  const stepAmount = (direction: 1 | -1) => {
    const parsed = Number(amount);
    const current = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    let next = current + direction * resolvedAmountStep;
    const maxUsd = Number(config?.maxAmount) > 0 ? Number(config?.maxAmount) : Number.POSITIVE_INFINITY;
    const capUsd = availableUsd > 0 ? Math.min(availableUsd, maxUsd) : maxUsd;
    const cap = capUsd * (ratePerUsd || 1);
    if (Number.isFinite(cap) && cap > 0) next = Math.min(next, cap);
    next = Math.max(0, next);
    investmentTouchedRef.current = true;
    setAmount(displayDecimals === 0 ? String(Math.round(next)) : next.toFixed(displayDecimals));
  };

  const currentPrice = Number(quote?.price ?? 0);
  // 切换品种或切到限价时，触发价默认填充当前最新价；
  // 未被用户手动编辑前持续跟随最新价，编辑后不再覆盖
  const priceRef = useRef(currentPrice);
  priceRef.current = currentPrice;
  const triggerTouchedRef = useRef(false);
  const lastQuoteCodeRef = useRef(quote?.code ?? '');
  const lastOrderKindRef = useRef(orderKind);
  useEffect(() => {
    const quoteCode = quote?.code ?? '';
    if (lastQuoteCodeRef.current !== quoteCode) {
      lastQuoteCodeRef.current = quoteCode;
      triggerTouchedRef.current = false;
    }
    if (lastOrderKindRef.current !== orderKind) {
      lastOrderKindRef.current = orderKind;
      triggerTouchedRef.current = false;
    }
    if (orderKind !== 'limit' || triggerTouchedRef.current) return;
    const price = priceRef.current;
    if (!(price > 0)) return;
    setTriggerPriceInput(price.toFixed(displayDecimals));
  }, [orderKind, quote?.code, currentPrice, displayDecimals]);
  const triggerPrice = Number(triggerPriceInput);
  const triggerMs = parseLocalTrigger(triggerDate, triggerClock);
  const triggerDistance = orderKind === 'time' ? formatTriggerDistance(triggerMs, nowMs) : '--:--';

  // 触发价步长：优先后台「品种交易管理-品种行情价格步长」，未配置时按行情小数位自动（2 位 = 0.01）
  const priceDecimals = Number(config?.decimals ?? 2);
  const resolvedPriceStep = (() => {
    const configured = Number(config?.priceStep);
    if (configured > 0) return configured;
    return priceDecimals > 0 ? 10 ** -priceDecimals : 1;
  })();
  const triggerPrecision = Math.min(8, Math.max(priceDecimals, decimalPlacesOf(resolvedPriceStep)));
  /** 触发价 +/−：最低保留一个步长（> 0），不覆盖用户已输入的价格方向 */
  const stepTriggerPrice = (direction: 1 | -1) => {
    const parsed = Number(triggerPriceInput);
    const base = Number.isFinite(parsed) && parsed > 0 ? parsed : currentPrice;
    let next = (Number.isFinite(base) ? base : 0) + direction * resolvedPriceStep;
    next = Math.max(resolvedPriceStep, next);
    triggerTouchedRef.current = true;
    setTriggerPriceInput(next.toFixed(triggerPrecision));
    setConditionalError('');
  };
  /** 限价方向校验：看涨不得低于现价、看跌不得高于现价（避免创建即触发） */
  const directionErrorOf = (direction: 'bull' | 'bear'): string => {
    if (orderKind !== 'limit' || !currentPrice) return '';
    if (!Number.isFinite(triggerPrice) || triggerPrice <= 0) return '';
    if (direction === 'bull' && triggerPrice < currentPrice) return t('看涨触发价不能低于当前价');
    if (direction === 'bear' && triggerPrice > currentPrice) return t('看跌触发价不能高于当前价');
    return '';
  };

  const validation = (() => {
    if (!gate.open) return t(gate.message);
    if (!config) return t('交易配置加载中…');
    if (!account) return t('当前账户未开通，请先开户');
    if (!amount.trim()) return t('请输入交易金额');
    if (!Number.isFinite(usdAmount) || usdAmount <= 0) return t('请输入有效的交易金额');
    if (usdAmount < Number(config.minAmount)) return t('单笔最低 {amount}', { amount: format(config.minAmount) });
    if (usdAmount > Number(config.maxAmount)) return t('单笔最高 {amount}', { amount: format(config.maxAmount) });
    if (usdAmount > availableUsd + 1e-6) return t('可用余额不足，请调整金额');
    if (orderKind === 'limit') {
      if (!triggerPriceInput.trim() || !Number.isFinite(triggerPrice) || triggerPrice <= 0) return t('请输入触发价');
      if (currentPrice > 0 && Math.abs(triggerPrice - currentPrice) / currentPrice > 0.2) return t('触发价偏离当前价过大');
    }
    if (orderKind === 'time') {
      if (!Number.isFinite(triggerMs) || triggerMs <= nowMs) return t('触发时间需晚于当前时间');
      if (triggerMs > nowMs + 24 * 60 * 60 * 1000) return t('触发时间不能超过当前时间 24 小时');
    }
    return '';
  })();

  const canSubmit = !validation && !submitting && !locked;

  const placeOrder = async (direction: 'bull' | 'bear') => {
    if (validation) return;
    const dirError = directionErrorOf(direction);
    if (dirError) {
      setConditionalError(dirError);
      return;
    }
    setConditionalError('');
    const conditional: ConditionalOrderInput | undefined =
      orderKind === 'market'
        ? undefined
        : orderKind === 'limit'
          ? { orderType: 'limit', triggerPrice }
          : { orderType: 'time', triggerTimeMs: triggerMs };
    const success = await onSubmit(
      direction,
      Math.round(usdAmount * 100) / 100,
      duration,
      conditional,
    );
    if (success) {
      setConfirming(null);
      setAmount('');
    }
  };

  const handleConfirm = async () => {
    if (!confirming || validation) return;
    // 勾选一键开仓后，后续下单不再弹确认窗口（可在设置 - 交易设置重新开启）
    if (skipConfirmNext) {
      setOrderConfirmEnabled(false);
      setConfirmEnabled(false);
    }
    await placeOrder(confirming);
  };

  /** 点击看涨/看跌：开启确认时弹窗，关闭时直接下单 */
  const openOrder = (direction: 'bull' | 'bear') => {
    if (!confirmEnabled) {
      void placeOrder(direction);
      return;
    }
    setSkipConfirmNext(false);
    setConfirming(direction);
  };

  const directionLabel = confirming === 'bull' ? t('看涨') : t('看跌');
  const bullLabel = orderKind === 'limit' ? t('限价看涨') : orderKind === 'time' ? t('定时看涨') : t('看涨');
  const bearLabel = orderKind === 'limit' ? t('限价看跌') : orderKind === 'time' ? t('定时看跌') : t('看跌');

  // 触发日期/时刻滚轮选择器的数据
  const today = new Date();
  const currentMonthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const triggerDateObj = triggerDate ? new Date(`${triggerDate}T00:00:00`) : today;
  const selectedMonthKey = new Date(
    triggerDateObj.getFullYear(),
    triggerDateObj.getMonth(),
    1,
  ).getTime();
  /** 可选窗口与后端一致：当前时刻起 24 小时内 */
  const maxTriggerDate = new Date(today.getTime() + 24 * 3600 * 1000);
  const isSameMonth = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
  /** 月份列：只列有效窗口覆盖到的月份（最多 2 项），标签带年份避免跨年歧义 */
  const monthCount =
    (maxTriggerDate.getFullYear() - currentMonthStart.getFullYear()) * 12 +
    (maxTriggerDate.getMonth() - currentMonthStart.getMonth()) +
    1;
  const monthOptions = Array.from({ length: Math.max(1, monthCount) }, (_, index) => {
    const date = new Date(currentMonthStart.getFullYear(), currentMonthStart.getMonth() + index, 1);
    return {
      value: date.getTime(),
      label: `${date.getFullYear()}/${pad2(date.getMonth() + 1)}`,
    };
  });
  /** 某个月的可选日期区间：本月从今天起，且不超过 24 小时窗口末日 */
  const dayRangeOf = (monthKey: number) => {
    const base = new Date(monthKey);
    const monthMax = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    const upper = isSameMonth(base, maxTriggerDate) ? Math.min(monthMax, maxTriggerDate.getDate()) : monthMax;
    const lower = monthKey === currentMonthStart.getTime() ? today.getDate() : 1;
    return { lower, upper: Math.max(lower, upper) };
  };
  const selectedDayRange = dayRangeOf(selectedMonthKey);
  const dayOptions = Array.from(
    { length: selectedDayRange.upper - selectedDayRange.lower + 1 },
    (_, index) => {
      const day = selectedDayRange.lower + index;
      return { value: day, label: String(day) };
    },
  );
  const triggerHour = Number(triggerClock.slice(0, 2)) || 0;
  const triggerMinute = Number(triggerClock.slice(3, 5)) || 0;
  // 时刻列同样受 24 小时窗口约束：当天不早于当前时刻，窗口末日不晚于窗口时刻
  const todayValue = toDateValue(today);
  const maxDayValue = toDateValue(maxTriggerDate);
  const clockBoundsOfHour = (hour: number) => {
    const min = triggerDate === todayValue && hour === today.getHours() ? today.getMinutes() : 0;
    const max =
      triggerDate === maxDayValue && hour === maxTriggerDate.getHours() ? maxTriggerDate.getMinutes() : 59;
    return { min: Math.min(min, 59), max: Math.max(Math.min(max, 59), min) };
  };
  const hourRange = (() => {
    const min = triggerDate === todayValue ? today.getHours() : 0;
    const max = triggerDate === maxDayValue ? maxTriggerDate.getHours() : 23;
    return { min, max: Math.max(min, max) };
  })();
  const hourOptions = Array.from({ length: hourRange.max - hourRange.min + 1 }, (_, index) => {
    const hour = hourRange.min + index;
    return { value: hour, label: pad2(hour) };
  });
  const minuteBounds = clockBoundsOfHour(triggerHour);
  const minuteOptions = Array.from(
    { length: minuteBounds.max - minuteBounds.min + 1 },
    (_, index) => {
      const minute = minuteBounds.min + index;
      return { value: minute, label: pad2(minute) };
    },
  );
  const selectHour = (hour: number) => {
    const bounds = clockBoundsOfHour(hour);
    const minute = Math.min(Math.max(triggerMinute, bounds.min), bounds.max);
    setTriggerClock(`${pad2(hour)}:${pad2(minute)}`);
  };
  const selectMinute = (minute: number) => setTriggerClock(`${pad2(triggerHour)}:${pad2(minute)}`);
  /** 换日期后把时刻收敛到新的合法区间 */
  const clampClock = (dateValue: string, clock: string) => {
    const hour = Math.min(Math.max(Number(clock.slice(0, 2)) || 0, hourRange.min), hourRange.max);
    const base = dateValue === todayValue && hour === today.getHours() ? today.getMinutes() : 0;
    const cap =
      dateValue === maxDayValue && hour === maxTriggerDate.getHours() ? maxTriggerDate.getMinutes() : 59;
    const minute = Math.min(Math.max(Number(clock.slice(3, 5)) || 0, base), Math.max(cap, base));
    return `${pad2(hour)}:${pad2(minute)}`;
  };
  /** 换月：日期自动收敛到该月合法区间 */
  const selectMonth = (monthKey: number) => {
    const target = new Date(monthKey);
    const { lower, upper } = dayRangeOf(monthKey);
    const day = Math.min(Math.max(triggerDateObj.getDate(), lower), upper);
    const nextDate = toDateValue(new Date(target.getFullYear(), target.getMonth(), day));
    setTriggerDate(nextDate);
    setTriggerClock((clock) => clampClock(nextDate, clock));
    setConditionalError('');
  };
  const selectDay = (day: number) => {
    const nextDate = toDateValue(new Date(triggerDateObj.getFullYear(), triggerDateObj.getMonth(), day));
    setTriggerDate(nextDate);
    setTriggerClock((clock) => clampClock(nextDate, clock));
    setConditionalError('');
  };

  return (
    <div className="card flex h-full min-h-0 flex-col p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold">{t('下单')}</h2>
        <div className="flex rounded-lg p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
          {(['real', 'demo'] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => onAccountTypeChange(type)}
              disabled={locked}
              className="rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                background: accountType === type ? 'var(--bg-panel)' : 'transparent',
                color: accountType === type ? 'var(--text-primary)' : 'var(--text-tertiary)',
              }}
            >
              {type === 'real' ? t('真实') : t('模拟')}
            </button>
          ))}
        </div>
      </div>

      {/* 订单类型：市价 / 限价 / 时间（条件单） */}
      <div className="mt-2 flex rounded-lg p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
        {ORDER_KINDS.map((kind) => (
          <button
            key={kind.key}
            type="button"
            onClick={() => {
              setOrderKind(kind.key);
              setConditionalError('');
              // 切换订单类型时收起已展开的滚轮，避免残留弹层
              setTriggerDateOpen(false);
              setTriggerClockOpen(false);
            }}
            disabled={locked}
            className="flex-1 rounded-md py-0.5 text-[10.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              background: orderKind === kind.key ? 'var(--bg-panel)' : 'transparent',
              color: orderKind === kind.key ? 'var(--text-primary)' : 'var(--text-tertiary)',
            }}
          >
            {t(kind.label)}
          </button>
        ))}
      </div>

      <div className="mt-2.5 min-h-0 flex-1 overflow-y-auto pe-0.5">
        {/* 时间 + 投资：上下排版，输入区域更宽松 */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => !locked && setTimePickerOpen(true)}
            disabled={locked}
            className="flex h-12 w-full items-center justify-between gap-1.5 rounded-xl border px-3 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
            aria-label={t('设置持仓时间')}
          >
            <span className="whitespace-nowrap text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              {t('时间')}
            </span>
            <span className="tabular whitespace-nowrap text-[14px] font-bold" style={{ color: 'var(--text-primary)' }}>
              {formatDuration(duration, language)}
            </span>
          </button>
          <label
            className={`flex h-12 w-full min-w-0 items-center justify-between gap-1.5 rounded-xl border px-3 ${locked ? 'opacity-50' : ''}`}
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
          >
            <span className="shrink-0 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              {t('投资')}
            </span>
            <StepButton
              sign="minus"
              onClick={() => stepAmount(-1)}
              disabled={locked || submitting}
              ariaLabel={`${t('投资')} -`}
            />
            <span className="flex min-w-0 flex-1 items-baseline justify-end gap-1">
              <input
                value={amount}
                disabled={locked}
                onChange={(event) => {
                  // 只保留数字与一个小数点，最多两位小数（对齐文档金额规范）
                  let next = event.target.value.replace(/[^\d.]/g, '');
                  const dot = next.indexOf('.');
                  if (dot >= 0) {
                    next = `${next.slice(0, dot + 1)}${next.slice(dot + 1).replace(/\./g, '').slice(0, 2)}`;
                  }
                  investmentTouchedRef.current = true;
                  setAmount(next);
                }}
                onBlur={() => {
                  if (amount && Number.isFinite(Number(amount))) setAmount(Number(amount).toFixed(2));
                }}
                inputMode="decimal"
                placeholder="0.00"
                className="tabular w-full min-w-0 bg-transparent text-end text-[14px] font-bold outline-none placeholder:text-[var(--text-tertiary)]"
                style={{ color: 'var(--text-primary)' }}
                aria-label={t('交易金额')}
              />
              <span className="shrink-0 text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                {currencyCode}
              </span>
            </span>
            <StepButton
              sign="plus"
              onClick={() => stepAmount(1)}
              disabled={locked || submitting}
              ariaLabel={`${t('投资')} +`}
            />
          </label>
        </div>

        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {QUICK_RATIOS.map(({ ratio, label }) => {
            const usd = ratioBaseUsd * ratio;
            const disabled = !account || ratioBaseUsd <= 0 || submitting || locked;
            return (
              <button
                key={label}
                type="button"
                onClick={() => applyRatio(ratio)}
                disabled={disabled}
                title={account ? t('按可用余额 {ratio} 填充 ≈ {amount}', { ratio: label, amount: format(usd) }) : t('可用余额不足')}
                className="btn-ghost h-6 whitespace-nowrap px-0 text-[10px] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {label === '全部' ? t('全部') : label}
              </button>
            );
          })}
        </div>

        {/* 限价单：触发价 + 当前价/偏离提示 */}
        {!locked && orderKind === 'limit' ? (
          <div className="mt-2">
            <label
              className="flex h-12 w-full min-w-0 items-center justify-between gap-1.5 rounded-xl border px-3"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
            >
              <span className="shrink-0 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                {t('触发价')}
              </span>
              <StepButton
                sign="minus"
                onClick={() => stepTriggerPrice(-1)}
                disabled={submitting}
                ariaLabel={`${t('触发价')} -`}
              />
              <input
                value={triggerPriceInput}
                onChange={(event) => {
                  triggerTouchedRef.current = true;
                  let next = event.target.value.replace(/[^\d.]/g, '');
                  const dot = next.indexOf('.');
                  if (dot >= 0) {
                    next = `${next.slice(0, dot + 1)}${next.slice(dot + 1).replace(/\./g, '').slice(0, 6)}`;
                  }
                  setTriggerPriceInput(next);
                  setConditionalError('');
                }}
                inputMode="decimal"
                placeholder={currentPrice > 0 ? currentPrice.toFixed(Number(config?.decimals ?? 2)) : '0.00'}
                className="tabular w-full min-w-0 bg-transparent text-end text-[14px] font-bold outline-none placeholder:text-[var(--text-tertiary)]"
                style={{ color: 'var(--text-primary)' }}
                aria-label={t('触发价')}
              />
              <StepButton
                sign="plus"
                onClick={() => stepTriggerPrice(1)}
                disabled={submitting}
                ariaLabel={`${t('触发价')} +`}
              />
            </label>
            {currentPrice > 0 ? (
              <p className="mt-1 flex items-center justify-between text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                <span className="tabular">
                  {t('当前价')} {currentPrice.toFixed(Number(config?.decimals ?? 2))}
                </span>
                {Number.isFinite(triggerPrice) && triggerPrice > 0 ? (
                  <span
                    className="tabular"
                    style={{ color: Math.abs(triggerPrice - currentPrice) / currentPrice > 0.2 ? 'var(--down)' : 'var(--text-tertiary)' }}
                  >
                    {t('偏离')} {((Math.abs(triggerPrice - currentPrice) / currentPrice) * 100).toFixed(2)}%
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
        ) : null}

        {/* 时间单：精确到分的触发日期 + 时刻，展示距触发时:分 */}
        {!locked && orderKind === 'time' ? (
          <div className="mt-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !triggerDateOpen;
                  setTriggerDateOpen(next);
                  setTriggerClockOpen(false);
                  if (next) {
                    window.setTimeout(() => datePanelRef.current?.scrollIntoView({ block: 'nearest' }), 60);
                  }
                }}
                disabled={submitting}
                className="flex h-11 min-w-0 items-center justify-between gap-1.5 rounded-xl border px-3 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
                aria-label={t('日期')}
              >
                <span className="flex min-w-0 items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
                  <Calendar size={13} className="shrink-0" />
                  <span className="truncate text-[10.5px]">{t('日期')}</span>
                </span>
                <span className="tabular shrink-0 text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {triggerDate.slice(5).replace('-', '/')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !triggerClockOpen;
                  setTriggerClockOpen(next);
                  setTriggerDateOpen(false);
                  if (next) {
                    window.setTimeout(() => clockPanelRef.current?.scrollIntoView({ block: 'nearest' }), 60);
                  }
                }}
                disabled={submitting}
                className="flex h-11 min-w-0 items-center justify-between gap-1.5 rounded-xl border px-3 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
                aria-label={t('时刻')}
              >
                <span className="flex min-w-0 items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
                  <Clock size={13} className="shrink-0" />
                  <span className="truncate text-[10.5px]">{t('时刻')}</span>
                </span>
                <span className="tabular shrink-0 text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {triggerClock}
                </span>
              </button>
            </div>
            <p className="mt-1 flex text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
              <span className="tabular font-medium" style={{ color: 'var(--brand-to)' }}>
                {t('距触发')} {triggerDistance}
              </span>
            </p>

            {/* 日期滚轮：内嵌在输入区下方，不遮挡行情 */}
            {triggerDateOpen ? (
              <div
                ref={datePanelRef}
                className="mt-2 rounded-xl border p-2.5"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--bg-panel)',
                  boxShadow: 'var(--shadow-float)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {t('日期')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTriggerDateOpen(false)}
                    className="btn-ghost flex h-6 w-6 items-center justify-center"
                    aria-label={t('关闭')}
                  >
                    <X size={12} />
                  </button>
                </div>
                <div className="mt-1 flex items-stretch gap-2">
                  <WheelColumn
                    items={monthOptions}
                    value={selectedMonthKey}
                    onChange={selectMonth}
                    ariaLabel={t('月份')}
                  />
                  <WheelColumn
                    items={dayOptions}
                    value={triggerDateObj.getDate()}
                    onChange={selectDay}
                    ariaLabel={t('日期')}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="tabular text-[11px] font-semibold" style={{ color: 'var(--brand-to)' }}>
                    {triggerDate.slice(5).replace('-', '/')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTriggerDateOpen(false)}
                    className="btn-primary h-7 rounded-lg px-2.5 text-[11px] font-medium"
                  >
                    {t('完成')}
                  </button>
                </div>
              </div>
            ) : null}

            {/* 时刻滚轮：同样内嵌展示 */}
            {triggerClockOpen ? (
              <div
                ref={clockPanelRef}
                className="mt-2 rounded-xl border p-2.5"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--bg-panel)',
                  boxShadow: 'var(--shadow-float)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {t('时刻')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTriggerClockOpen(false)}
                    className="btn-ghost flex h-6 w-6 items-center justify-center"
                    aria-label={t('关闭')}
                  >
                    <X size={12} />
                  </button>
                </div>
                <div className="mt-1 flex items-stretch gap-2">
                  <WheelColumn
                    items={hourOptions}
                    value={triggerHour}
                    onChange={selectHour}
                    ariaLabel={t('时间')}
                  />
                  <WheelColumn
                    items={minuteOptions}
                    value={triggerMinute}
                    onChange={selectMinute}
                    ariaLabel={t('分钟')}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="tabular text-[11px] font-semibold" style={{ color: 'var(--brand-to)' }}>
                    {triggerClock}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setConditionalError('');
                      setTriggerClockOpen(false);
                    }}
                    className="btn-primary h-7 rounded-lg px-2.5 text-[11px] font-medium"
                  >
                    {t('完成')}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {conditionalError ? (
          <p className="mt-2 flex items-start gap-1 text-[10.5px]" style={{ color: 'var(--down)' }}>
            <ShieldAlert size={12} className="mt-0.5 shrink-0" />
            {conditionalError}
          </p>
        ) : null}

        {isTrading && activeOrder ? (
          <div
            className="mt-3 rounded-xl border px-3 py-2.5"
            style={{
              borderColor: activeBull
                ? 'color-mix(in srgb, var(--up) 40%, transparent)'
                : 'color-mix(in srgb, var(--down) 40%, transparent)',
              background: activeBull
                ? 'color-mix(in srgb, var(--up) 12%, transparent)'
                : 'color-mix(in srgb, var(--down) 12%, transparent)',
            }}
          >
            <div className="flex items-center justify-between">
              <span
                className="flex items-center gap-1.5 text-[13px] font-semibold"
                style={{ color: activeBull ? 'var(--up)' : 'var(--down)' }}
              >
                {activeBull ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
                {activeBull ? t('看涨') : t('看跌')} {t('持仓中')}
              </span>
              <span className="tabular text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
                {countdown > 0 ? t('倒计时 {n}s', { n: countdown }) : t('结算中…')}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
              <span className="tabular">{t('开仓价 {price}', { price: Number(activeOrder.openPrice).toFixed(Number(config?.decimals ?? 2)) })}</span>
              <span className="tabular">{t('投资 {amount}', { amount: format(activeUsd) })}</span>
            </div>
          </div>
        ) : isCompleted && completedOrder ? (
          <div
            className="mt-3 rounded-xl border px-3 py-2.5"
            style={{
              borderColor: completedWin
                ? 'color-mix(in srgb, var(--up) 40%, transparent)'
                : 'color-mix(in srgb, var(--down) 40%, transparent)',
              background: 'var(--bg-panel-2)',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                {completedWin ? t('本次交易盈利') : t('本次交易亏损')}
              </span>
              <span
                className="tabular text-[15px] font-bold"
                style={{ color: completedWin ? 'var(--up)' : 'var(--down)' }}
              >
                {completedLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={onResetTrade}
              className="btn-primary mt-2.5 flex h-9 w-full items-center justify-center text-[12px]"
            >
              {t('重新交易')}
            </button>
          </div>
        ) : pendingOrders.length > 0 ? (
          // 该品种已有待触发条件单：未触发前不能再下单，用待触发卡片替换看涨/看跌按钮
          <div className="mt-3 flex flex-col gap-2">
            {pendingOrders.map((order) => {
              const bull = order.tradeType === 'bull';
              const isTime = order.orderType === 'time';
              const triggerMs = order.triggerTime ? new Date(order.triggerTime).getTime() : NaN;
              const expireMs = order.expireAt ? new Date(order.expireAt).getTime() : NaN;
              // 时间单倒计时到触发时刻；限价单倒计时到有效期截止
              const countdownTarget = isTime && Number.isFinite(triggerMs) ? triggerMs : expireMs;
              const countdownText = Number.isFinite(countdownTarget)
                ? formatTriggerDistance(countdownTarget, nowMs)
                : '--:--';
              const triggerText = isTime
                ? Number.isFinite(triggerMs)
                  ? `${pad2(new Date(triggerMs).getHours())}:${pad2(new Date(triggerMs).getMinutes())}`
                  : '--'
                : `${bull ? '≥' : '≤'} ${Number(order.triggerPrice ?? 0).toFixed(displayDecimals)}`;
              return (
                <div
                  key={order.id}
                  className="rounded-xl border px-3 py-2.5"
                  style={{
                    borderColor: bull
                      ? 'color-mix(in srgb, var(--up) 40%, transparent)'
                      : 'color-mix(in srgb, var(--down) 40%, transparent)',
                    background: bull
                      ? 'color-mix(in srgb, var(--up) 12%, transparent)'
                      : 'color-mix(in srgb, var(--down) 12%, transparent)',
                  }}
                >
                  {/* 层级：方向/状态 → 触发条件（主信息）→ 投资金额 + 撤单；有效期统一在持仓列表展示 */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span
                        className="flex items-center gap-1.5 text-[12px] font-semibold"
                        style={{ color: bull ? 'var(--up)' : 'var(--down)' }}
                      >
                        {bull ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
                        {bull ? t('看涨') : t('看跌')}
                        <span
                          className="rounded px-1 py-0.5 text-[9px] font-medium leading-none"
                          style={{
                            background: 'color-mix(in srgb, currentColor 12%, transparent)',
                            color: bull ? 'var(--up)' : 'var(--down)',
                          }}
                        >
                          {t('待触发')}
                        </span>
                      </span>
                      <div className="mt-2 flex items-baseline gap-1.5">
                        <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                          {t('触发条件')}
                        </span>
                        <span
                          className="tabular text-[15px] font-bold leading-none"
                          style={{ color: bull ? 'var(--up)' : 'var(--down)' }}
                        >
                          {triggerText}
                        </span>
                        <span className="text-[9px]" style={{ color: 'var(--text-tertiary)' }}>
                          · {isTime ? t('时间') : t('限价')}
                        </span>
                      </div>
                    </div>
                    <div className="shrink-0 text-end">
                      <div className="text-[9.5px]" style={{ color: 'var(--text-tertiary)' }}>
                        {isTime ? t('距触发') : t('距过期')}
                      </div>
                      <div className="tabular mt-0.5 text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
                        {countdownText}
                      </div>
                    </div>
                  </div>
                  <div
                    className="mt-2 flex items-center gap-2 border-t pt-2 text-[10.5px]"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-tertiary)' }}
                  >
                    <span className="tabular font-medium" style={{ color: 'var(--text-secondary)' }}>
                      {t('投资 {amount}', { amount: format(order.investmentAmount) })}
                    </span>
                    {onCancelConditional ? (
                      <button
                        type="button"
                        onClick={() => onCancelConditional(order.id)}
                        className="ms-auto rounded-md border px-2 py-0.5 text-[10px] font-medium"
                        style={{ borderColor: 'var(--down)', color: 'var(--down)' }}
                      >
                        {t('撤单')}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => openOrder('bull')}
              disabled={!canSubmit}
              className="relative flex h-12 items-center justify-center gap-1.5 overflow-hidden rounded-xl text-[14px] font-bold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-45"
              style={{
                background: 'linear-gradient(135deg, color-mix(in srgb, var(--up) 78%, #000), var(--up))',
              }}
            >
              {isDemo ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 flex select-none items-center justify-center overflow-hidden"
                >
                  <span className="rotate-[-12deg] text-[24px] font-black tracking-[0.2em] text-white/20">DEMO</span>
                </span>
              ) : null}
              <ArrowUp size={15} className="relative shrink-0" />
              <span className="relative tracking-wider">{bullLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => openOrder('bear')}
              disabled={!canSubmit}
              className="relative flex h-12 items-center justify-center gap-1.5 overflow-hidden rounded-xl text-[14px] font-bold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-45"
              style={{
                background: 'linear-gradient(135deg, color-mix(in srgb, var(--down) 78%, #000), var(--down))',
              }}
            >
              {isDemo ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 flex select-none items-center justify-center overflow-hidden"
                >
                  <span className="rotate-[-12deg] text-[24px] font-black tracking-[0.2em] text-white/20">DEMO</span>
                </span>
              ) : null}
              <ArrowDown size={15} className="relative shrink-0" />
              <span className="relative tracking-wider">{bearLabel}</span>
            </button>
          </div>
        )}

        {!locked && validation && validation !== t('请输入交易金额') ? (
          <p className="mt-2 flex items-start gap-1 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
            <ShieldAlert size={12} className="mt-0.5 shrink-0" />
            {validation}
          </p>
        ) : null}
      </div>

      {/* 底部信息：投资收益 + 资金（上下排列） */}
      <div
        className="mt-3 flex items-start justify-between gap-3 border-t pt-2.5 text-[11px]"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex min-w-0 flex-col items-start gap-0.5">
          <span className="shrink-0" style={{ color: 'var(--text-tertiary)' }}>
            {isCompleted ? t('交易盈亏:') : t('投资收益:')}
          </span>
          {isTrading ? (
            <span className="tabular truncate font-semibold" style={{ color: 'var(--up)' }}>
              +{activeRate}% +{format(activeProfit)}
            </span>
          ) : isCompleted ? (
            <span
              className="tabular truncate font-semibold"
              style={{ color: completedWin ? 'var(--up)' : 'var(--down)' }}
            >
              {completedLabel}
            </span>
          ) : (
            <span className="tabular truncate font-semibold" style={{ color: 'var(--up)' }}>
              +{payoutRate}% +{format(profit)}
            </span>
          )}
        </div>
        <div
          className="flex min-w-0 shrink-0 flex-col items-end gap-0.5"
          title={t('可用 {available} · 冻结 {frozen}', { available: format(Math.max(0, availableUsd)), frozen: format(Math.max(0, frozenUsd)) })}
        >
          <span className="flex items-center gap-1.5">
            <span
              className="flex h-[13px] w-[13px] shrink-0 items-center justify-center rounded-full border"
              style={{ borderColor: 'var(--up)' }}
            >
              <span className="h-1 w-1 rounded-full" style={{ background: 'var(--up)' }} />
            </span>
            <span className="shrink-0" style={{ color: 'var(--text-tertiary)' }}>
              {accountType === 'real' ? t('账户资金') : t('模拟资金')}:
            </span>
          </span>
          <span className="tabular truncate font-semibold" style={{ color: '#f7931a' }}>
            {format(Math.max(0, availableUsd))}
          </span>
        </div>
      </div>

      {timePickerOpen ? (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 p-4"
          onMouseDown={() => setTimePickerOpen(false)}
        >
          <div
            className="animate-fade-in w-full max-w-[300px] rounded-2xl border p-4"
            style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold">{t('选择到期时间')}</h3>
              <button
                type="button"
                onClick={() => setTimePickerOpen(false)}
                className="btn-ghost flex h-7 w-7 items-center justify-center"
                aria-label={t('关闭')}
              >
                <X size={14} />
              </button>
            </div>
            <p className="mt-1 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
              {t('到期后按开仓价与结算价判定输赢')}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {durations.map((seconds) => {
                const active = duration === seconds;
                return (
                  <button
                    key={seconds}
                    type="button"
                    onClick={() => {
                      onDurationChange(seconds);
                      setTimePickerOpen(false);
                    }}
                    className="h-10 rounded-xl border text-[12px] font-medium transition-colors"
                    style={{
                      borderColor: active ? 'rgba(139,92,246,0.5)' : 'var(--border-subtle)',
                      background: active ? 'rgba(139,92,246,0.16)' : 'var(--bg-panel-2)',
                      color: active ? 'var(--brand-to)' : 'var(--text-secondary)',
                    }}
                  >
                    {formatDuration(seconds, language)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {confirming ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onMouseDown={() => !submitting && setConfirming(null)}>
          <div
            className="animate-fade-in w-full max-w-[360px] rounded-2xl border p-5"
            style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-float)' }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h3 className="text-[15px] font-semibold">
              {t('确认{dir}订单', { dir: confirming === 'bull' ? t('看涨') : t('看跌') })}
            </h3>
            <p className="mt-1 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              {quote ? productDisplayName(quote, language) : ''} · {accountType === 'real' ? t('真实账户') : t('模拟账户')}
            </p>
            <div className="mt-3 space-y-2 text-[12px]">
              {[
                [t('交易品种'), quote?.code ?? '--'],
                [t('交易方向'), directionLabel],
                [t('订单类型'), t(ORDER_KINDS.find((kind) => kind.key === orderKind)?.label ?? '市价')],
                ...(orderKind === 'limit'
                  ? [[t('触发条件'), `${confirming === 'bull' ? '≥' : '≤'} ${triggerPrice.toFixed(Number(config?.decimals ?? 2))}`]]
                  : []),
                ...(orderKind === 'time' ? [[t('触发条件'), `${triggerDate} ${triggerClock}`]] : []),
                [t('交易金额'), format(usdAmount)],
                [t('持仓周期'), formatDuration(duration, language)],
                [t('预计赔率'), `${payoutRate}%`],
                [t('预计收益'), `+${format(profit)}`],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-tertiary)' }}>{label}</span>
                  <span className="tabular font-medium">{value}</span>
                </div>
              ))}
            </div>
            <label
              className="mt-3 flex cursor-pointer items-start gap-2 rounded-xl px-2.5 py-2"
              style={{ background: 'var(--bg-panel-2)' }}
            >
              <input
                type="checkbox"
                checked={skipConfirmNext}
                onChange={(event) => setSkipConfirmNext(event.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--brand-to)]"
              />
              <span className="min-w-0">
                <span className="block text-[11px] font-medium">{t('一键开仓')}</span>
                <span className="mt-0.5 block text-[10px] leading-4" style={{ color: 'var(--text-tertiary)' }}>
                  {t('勾选后本次起不再弹出确认窗口，可在设置 - 交易设置中重新开启')}
                </span>
              </span>
            </label>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" className="btn-ghost h-9 text-[12px]" disabled={submitting} onClick={() => setConfirming(null)}>
                {t('取消')}
              </button>
              <button
                type="button"
                className="btn-primary flex h-9 items-center justify-center text-[12px]"
                disabled={submitting}
                onClick={() => void handleConfirm()}
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : t('确认下单')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

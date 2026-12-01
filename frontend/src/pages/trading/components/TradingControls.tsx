import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useTradeColors } from '../../../contexts/TradeColorContext';
import { useAccount } from '../../../contexts/AccountContext';
import { useTranslation } from 'react-i18next';
import { tx } from "../../../i18n/text";
import { getCurrentDisplayCurrency, DISPLAY_CURRENCY_CHANGE_EVENT } from '../../../utils/currencies';
import { formatCurrencyFull, formatCurrencyCompact } from '../../../utils/currencyDisplay';
/** 订单类型：市价 / 限价 / 定时（与后台 order_type 枚举一致） */
export type OrderType = 'market' | 'limit' | 'time';

/** 待触发条件单（/trade/conditional-orders 返回的精简结构） */
export interface PendingConditionalOrder {
  id: number;
  tradeType: 'bull' | 'bear';
  orderType: 'limit' | 'time';
  investmentAmount: number;
  triggerPrice: number | null;
  triggerTime: string | null;
  expireAt: string | null;
}

interface TradingControlsProps {
  selectedTime: string;
  investmentAmount: string;
  tradeStatus: 'idle' | 'bull' | 'bear' | 'completed';
  countdown: number;
  balance: number;
  expectedProfit: number;
  /** 预期收益展示文案：交易配置缺失等无法给出可信赔率时传 '--'，不显示写死赔率计算值 */
  expectedProfitText?: string;
  /** 行情/交易配置不可用时禁用看涨看跌下单按钮 */
  tradeDisabled?: boolean;
  /** 结算确认中：close 接口多次重试仍失败，展示「结算处理中」占位按钮而不是卡在倒计时 0S */
  settlementPending?: boolean;
  profitRate: number;
  actualProfitLoss: number;
  onTimeClick: () => void;
  onInvestmentChange: (value: string) => void;
  onBullTrade: () => void;
  onBearTrade: () => void;
  onResetTrade: () => void;
  orderType: OrderType;
  onOrderTypeChange: (type: OrderType) => void;
  /** 新手引导期间锁定为市价，避免条件单打断引导流程 */
  orderTypeDisabled?: boolean;
  triggerPrice: string;
  onTriggerPriceChange: (value: string) => void;
  triggerAt: string;
  /** 打开移动端触发时刻选择器（只展示 月-日 时:分） */
  onOpenTriggerTimePicker: () => void;
  currentPrice: number;
  priceDecimals: number;
  pendingOrders?: PendingConditionalOrder[];
  onCancelConditional?: (id: number) => void;
  guideStep?: number;
  onGuideStepChange?: (step: number) => void;
}
export function TradingControls({
  selectedTime,
  investmentAmount,
  tradeStatus,
  countdown,
  balance,
  expectedProfit,
  expectedProfitText,
  tradeDisabled,
  profitRate,
  actualProfitLoss,
  onTimeClick,
  onInvestmentChange,
  onBullTrade,
  onBearTrade,
  onResetTrade,
  orderType,
  onOrderTypeChange,
  orderTypeDisabled = false,
  triggerPrice,
  onTriggerPriceChange,
  triggerAt,
  onOpenTriggerTimePicker,
  currentPrice,
  priceDecimals,
  pendingOrders = [],
  onCancelConditional,
  settlementPending = false,
  guideStep = -1,
  onGuideStepChange
}: TradingControlsProps) {
  // 时间/投资标签自适应单行：长语言标签（如 Investment）在输入框内剩余空间有限，超宽时逐步缩小字号
  const timeLabelRef = useRef<HTMLSpanElement>(null);
  const investLabelRef = useRef<HTMLSpanElement>(null);
  const { i18n } = useTranslation();
  useEffect(() => {
    const fit = (el: HTMLSpanElement | null) => {
      if (!el) return;
      el.style.fontSize = '13px';
      let size = 13;
      while (size > 9 && el.scrollWidth > el.clientWidth) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
    };
    const fitAll = () => {
      fit(timeLabelRef.current);
      fit(investLabelRef.current);
    };
    fitAll();
    // 字体异步加载完成后重新校准：避免 fallback 字体测量偏宽导致短标签被误缩
    document.fonts?.ready.then(fitAll).catch(() => {});
    window.addEventListener('resize', fitAll);
    return () => window.removeEventListener('resize', fitAll);
  }, [i18n.language]);
  const { accountType } = useAccount();
  const {
    getProfitTone,
    getTradeTone,
    getToneBgClass,
    getToneTextClass
  } = useTradeColors();
  // 底部信息栏溢出检测：优先单行同一高度展示（数值放不下时先缩写），
  // 缩写后仍放不下才切换为上下排序展示。
  // 隐藏测量节点始终按单行摆放的所需宽度判断，堆叠前后测量值不变，避免状态来回跳变
  const footerRef = useRef<HTMLDivElement>(null);
  const footerMeasureFullRef = useRef<HTMLSpanElement>(null);
  const footerMeasureCompactRef = useRef<HTMLSpanElement>(null);
  const [footerStacked, setFooterStacked] = useState(false);
  const [footerCompact, setFooterCompact] = useState(false);
  const bullTone = getTradeTone('bull');
  const bearTone = getTradeTone('bear');
  const expectedProfitTone = getProfitTone(expectedProfit);
  const activeTradeTone = tradeStatus === 'bull' || tradeStatus === 'bear' ? getTradeTone(tradeStatus) : 'red';
  // 展示币种：与持仓页共享同一配置，切换后实时同步
  const [currency, setCurrency] = useState(getCurrentDisplayCurrency);
  useEffect(() => {
    const syncCurrency = () => setCurrency(getCurrentDisplayCurrency());
    window.addEventListener(DISPLAY_CURRENCY_CHANGE_EVENT, syncCurrency);
    return () => window.removeEventListener(DISPLAY_CURRENCY_CHANGE_EVENT, syncCurrency);
  }, []);
  useLayoutEffect(() => {
    const check = () => {
      const el = footerRef.current;
      const mFull = footerMeasureFullRef.current;
      const mCompact = footerMeasureCompactRef.current;
      if (!el || !mFull || !mCompact) return;
      // 可用宽度需扣除容器左右内边距
      const cs = getComputedStyle(el);
      const avail = el.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0') + 1;
      // 缩写版能放下 → 单行（完整版放不下时数值用缩写）；缩写版也放不下 → 上下排序
      const compactFits = mCompact.scrollWidth <= avail;
      setFooterStacked(!compactFits);
      setFooterCompact(compactFits && mFull.scrollWidth > avail);
    };
    check();
    const ro = new ResizeObserver(check);
    if (footerRef.current) ro.observe(footerRef.current);
    window.addEventListener('resize', check);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', check);
    };
  }, [balance, expectedProfit, tradeStatus, profitRate, currency.code]);

  // 底部信息栏文案（真实展示与隐藏测量节点共用同一格式）
  // balance / expectedProfit 契约为 USD 基准数值（父组件已从记账币种换算），此处 ×rate 换算为展示币种
  const profitPrefix = tradeStatus === 'idle' || tradeStatus === 'completed' ? '' : `+${profitRate}% +`;
  const profitFull = formatCurrencyFull(expectedProfit * currency.rate, currency);
  const profitCompact = formatCurrencyCompact(expectedProfit * currency.rate, currency);
  const balanceFull = formatCurrencyFull(balance * currency.rate, currency);
  const balanceCompact = formatCurrencyCompact(balance * currency.rate, currency);
  // 资金标签：模拟账户显示「模拟资金」，真实账户显示「账户资金」
  const fundsLabel = accountType === 'real' ? tx("账户资金:") : tx("模拟资金:");
  const isDemo = accountType !== 'real';

  // 格式化时间显示为秒数
  const formatTimeDisplay = (time: string) => {
    const [minutes, seconds] = time.split(':').map(Number);
    const totalSeconds = minutes * 60 + seconds;
    return `${totalSeconds}s`;
  };
  // 条件单展示值：限价偏离、距触发时长（分钟级）
  const parsedTrigger = Number(triggerPrice);
  const triggerDeviation =
    currentPrice > 0 && Number.isFinite(parsedTrigger) && parsedTrigger > 0
      ? Math.abs(parsedTrigger - currentPrice) / currentPrice
      : null;
  const triggerAtMs = triggerAt ? new Date(triggerAt).getTime() : NaN;
  const triggerDistance = (() => {
    if (!Number.isFinite(triggerAtMs)) return '--:--';
    const diff = Math.max(0, triggerAtMs - Date.now());
    const hours = Math.floor(diff / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  })();
  const orderTypeOptions: Array<{ key: OrderType; label: string }> = [
    { key: 'market', label: tx("市价") },
    { key: 'limit', label: tx("限价") },
    { key: 'time', label: tx("定时") },
  ];
  // 待触发条件单：存在时用委托卡片替换整个下单区（时间/投资/方向按钮），避免两套操作同时出现
  const hasPending = tradeStatus === 'idle' && pendingOrders.length > 0;
  // 定时委托的距触发倒计时每秒刷新（仅存在定时待触发时启用，避免无意义重渲染）
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (!pendingOrders.some(order => order.orderType === 'time')) return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [pendingOrders]);
  /** 待触发卡展示值：定时=距触发的时:分，限价=距离触发价的比例 */
  const pendingDistance = (order: PendingConditionalOrder) => {
    if (order.orderType === 'time') {
      const target = order.triggerTime ? new Date(order.triggerTime).getTime() : NaN;
      if (!Number.isFinite(target)) return '--:--';
      const diff = Math.max(0, target - nowTick);
      const hours = Math.floor(diff / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);
      return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    }
    const price = Number(order.triggerPrice ?? 0);
    if (!(price > 0) || currentPrice <= 0) return '--';
    return `${((Math.abs(price - currentPrice) / currentPrice) * 100).toFixed(2)}%`;
  };
  // 触发时刻展示：只展示 月-日 时:分（不展示年份）
  const triggerAtDate = Number.isFinite(triggerAtMs) ? new Date(triggerAtMs) : null;
  const triggerAtLabel = triggerAtDate
    ? `${String(triggerAtDate.getMonth() + 1).padStart(2, '0')}-${String(triggerAtDate.getDate()).padStart(2, '0')} ${String(triggerAtDate.getHours()).padStart(2, '0')}:${String(triggerAtDate.getMinutes()).padStart(2, '0')}`
    : '--:--';
  const showOrderTypeSwitch = tradeStatus === 'idle' && !hasPending && guideStep < 0;
  return <div className={`fixed bottom-[92px] w-full px-4 ${[1, 2, 3].includes(guideStep) ? 'z-[60]' : 'z-40'}`}>
      <div className="bg-[#14141c]/95 backdrop-blur-xl rounded-[24px] p-4 border border-white/10 shadow-[0_-10px_40px_rgba(0,0,0,0.5)]">
        {hasPending ? <div className="space-y-2">
            {pendingOrders.map(order => {
              const bull = order.tradeType === 'bull';
              const tone = bull ? bullTone : bearTone;
              const isLimit = order.orderType === 'limit';
              const target = order.triggerTime ? new Date(order.triggerTime) : null;
              const targetLabel = isLimit
                ? `${bull ? '≥' : '≤'} ${Number(order.triggerPrice ?? 0).toFixed(priceDecimals)}`
                : target && !Number.isNaN(target.getTime())
                  ? `${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')} ${String(target.getHours()).padStart(2, '0')}:${String(target.getMinutes()).padStart(2, '0')}`
                  : '--';
              return <div key={order.id} className="rounded-[18px] border border-white/10 bg-[#1a1a24] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${getToneBgClass(tone)}`}>
                        <svg className="h-4 w-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          {bull ? <>
                            <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline>
                            <polyline points="17 6 23 6 23 12"></polyline>
                          </> : <>
                            <polyline points="23 18 13.5 8.5 8.5 13.5 1 6"></polyline>
                            <polyline points="17 18 23 18 23 12"></polyline>
                          </>}
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[15px] font-bold text-white">
                          {bull ? tx("看涨") : tx("看跌")} · {isLimit ? tx("限价单") : tx("定时单")}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#8a8a93]">{tx("触发条件")}</div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#f59e0b]/15 px-2 py-0.5 text-[11px] text-[#f59e0b]">{tx("待触发")}</span>
                  </div>
                  <div className="mt-3 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#8a8a93]">{isLimit ? tx("触发价") : tx("触发时刻")}</div>
                      <div className="mt-0.5 truncate font-mono text-[18px] font-bold text-white">{targetLabel}</div>
                    </div>
                    <div className="shrink-0 text-end">
                      <div className="text-[11px] text-[#8a8a93]">{isLimit ? tx("距触发价") : tx("距触发")}</div>
                      <div className={`mt-0.5 font-mono text-[13px] font-bold ${getToneTextClass(tone)}`}>{pendingDistance(order)}</div>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-3">
                    <span className="text-[11px] text-[#8a8a93]">
                      {tx("委托金额")}
                      <span className="ms-1 font-mono text-[12px] font-bold text-white">{formatCurrencyFull(order.investmentAmount * currency.rate, currency)}</span>
                    </span>
                    <button type="button" onClick={() => onCancelConditional?.(order.id)} className="h-[32px] rounded-[10px] border border-[#ef4444]/60 px-3 text-[12px] font-bold text-[#ef4444] transition-transform active:scale-95">
                      {tx("撤单")}
                    </button>
                  </div>
                </div>;
            })}
          </div> : <>
        {/* 订单类型切换：默认市价，保持组件紧凑；切到限价/定时才补充对应输入 */}
        {showOrderTypeSwitch && <div className="flex gap-1 mb-2.5 rounded-[10px] bg-[#1a1a24] p-[3px] border border-white/5">
            {orderTypeOptions.map(option => {
            const active = orderType === option.key;
            return <button key={option.key} type="button" disabled={orderTypeDisabled} onClick={() => onOrderTypeChange(option.key)} className={`flex-1 h-[28px] rounded-[8px] text-[12px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${active ? 'bg-[#6c48f5] text-white' : 'text-[#8a8a93]'}`}>
                  <span className="text-[12px] leading-none">{option.label}</span>
                </button>;
          })}
          </div>}
        {/* Inputs */}
        <div className="flex gap-3 mb-3 relative">
          {guideStep === 1 && <GuideBubble className="start-0 w-[52%]" onClick={() => onGuideStepChange?.(1)}>{tx("点击可设置到期时间")}<span className="block text-[12px] font-normal text-white/60">{tx("到期时间决定：多久之后来判断输赢")}</span>
            </GuideBubble>}
          {guideStep === 2 && <GuideBubble className="end-0 w-[55%]" onClick={() => onGuideStepChange?.(3)}>{tx("点击可设置投资金额")}<span className="block text-[12px] font-normal text-white/60">{tx("投资金额决定：这一单你可以盈利多少")}</span>
            </GuideBubble>}
          <div onClick={() => {
          if (guideStep === 1) {
            onTimeClick();
            return;
          }
          if (guideStep < 0) {
            onTimeClick();
          }
        }} className={`flex-1 bg-[#1a1a24] rounded-[16px] h-[48px] flex items-center justify-between px-4 border border-white/5 transition-colors ${tradeStatus !== 'idle' ? 'opacity-50 cursor-not-allowed' : guideStep === 1 ? 'relative z-[65] cursor-pointer border-white bg-white text-black shadow-[0_0_24px_rgba(255,255,255,0.55),0_0_0_2px_white]' : guideStep > 0 ? 'opacity-40 pointer-events-none' : 'cursor-pointer focus-within:border-[#6c48f5]/50'}`}>
            <span ref={timeLabelRef} className={`text-[13px] min-w-0 whitespace-nowrap overflow-hidden ${guideStep === 1 ? 'text-black/60' : 'text-[#8a8a93]'}`}>{tx("时间")}</span>
            <span className={`font-bold text-[16px] shrink-0 ${guideStep === 1 ? 'text-black' : 'text-white'}`}>{formatTimeDisplay(selectedTime)}</span>
          </div>
          <div className={`flex-[1.2] bg-[#1a1a24] rounded-[16px] h-[48px] flex items-center justify-between px-4 border border-white/5 transition-colors ${tradeStatus !== 'idle' ? 'opacity-50 cursor-not-allowed' : guideStep === 2 ? 'relative z-[65] border-white bg-white text-black shadow-[0_0_24px_rgba(255,255,255,0.55),0_0_0_2px_white]' : guideStep > 0 ? 'opacity-40 pointer-events-none' : 'focus-within:border-[#6c48f5]/50'}`}>
            <span ref={investLabelRef} className={`text-[13px] min-w-0 whitespace-nowrap overflow-hidden ${guideStep === 2 ? 'text-black/60' : 'text-[#8a8a93]'}`}>{tx("投资")}</span>
            {/* dir=ltr 固定「数值+货币」视觉顺序与时间「15s」一致：RTL 语言（ar/ur）下 flex 翻转会显示成 USD 5；items-baseline 数值与货币底/基线对齐 */}
            <div dir="ltr" className="flex items-baseline shrink-0">
              <input type="text" dir="ltr" inputMode="numeric" pattern="[0-9]*" value={investmentAmount ? parseInt(investmentAmount).toLocaleString('en-US') : ''} onChange={e => {
            if (tradeStatus === 'idle') {
              const value = e.target.value.replace(/[^0-9]/g, '');
              onInvestmentChange(value);
            }
          }} onFocus={() => {
            if (guideStep === 2) {
              onGuideStepChange?.(2);
            }
          }} onBlur={() => {
            if (guideStep === 2 && investmentAmount) {
              onGuideStepChange?.(3);
            }
          }} disabled={tradeStatus !== 'idle'} className={`bg-transparent text-end font-bold text-[16px] w-[80px] outline-none font-mono disabled:cursor-not-allowed ${guideStep === 2 ? 'text-black' : 'text-white'}`} placeholder="100000" />
              <span className={`ms-1 text-[12px] font-bold ${guideStep === 2 ? 'text-black/60' : 'text-[#8a8a93]'}`}>{currency.code}</span>
            </div>
          </div>
        </div>

        {/* 限价：触发价 + 当前价/偏离；仅在切换为限价时占用空间 */}
        {tradeStatus === 'idle' && orderType === 'limit' && <div className="mb-3">
            <div className="flex items-center justify-between bg-[#1a1a24] rounded-[16px] h-[48px] px-4 border border-white/5">
              <span className="text-[13px] whitespace-nowrap text-[#8a8a93]">{tx("触发价")}</span>
              <input type="text" dir="ltr" inputMode="decimal" value={triggerPrice} onChange={e => {
              const next = e.target.value.replace(/[^0-9.]/g, '');
              const dot = next.indexOf('.');
              onTriggerPriceChange(dot >= 0 ? `${next.slice(0, dot + 1)}${next.slice(dot + 1).replace(/\./g, '').slice(0, 6)}` : next);
            }} className="bg-transparent text-end font-bold text-[16px] w-[140px] outline-none font-mono text-white" placeholder={currentPrice > 0 ? currentPrice.toFixed(priceDecimals) : '0.00'} />
            </div>
            <div className="mt-1.5 flex items-center px-1 text-[11px] text-[#8a8a93]">
              {triggerDeviation != null && <span className={`font-mono ${triggerDeviation > 0.2 ? 'text-[#ef4444]' : ''}`}>{tx("偏离")} {(triggerDeviation * 100).toFixed(2)}%</span>}
            </div>
          </div>}

        {/* 定时：触发时刻（移动端弹层选择，只展示 月-日 时:分，不展示年份） */}
        {tradeStatus === 'idle' && orderType === 'time' && <div className="mb-3">
            <button type="button" onClick={onOpenTriggerTimePicker} className="flex w-full h-[48px] items-center justify-between rounded-[16px] bg-[#1a1a24] px-4 border border-white/5 transition-colors active:border-[#6c48f5]/50">
              <span className="text-[13px] whitespace-nowrap text-[#8a8a93]">{tx("触发时间")}</span>
              <span className="flex items-center gap-1.5 shrink-0">
                <span className="font-mono text-[15px] font-bold text-white">{triggerAtLabel}</span>
                <svg className="h-4 w-4 text-[#8a8a93] rtl:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="9 18 15 12 9 6"></polyline>
                </svg>
              </span>
            </button>
            <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-[#8a8a93]">
              <span className="font-mono">{tx("距触发")} {triggerDistance}</span>
            </div>
          </div>}

        {tradeStatus === 'idle' ?
      // Buy/Sell Buttons - Default State
      <div className={`flex gap-3 mb-3 relative ${guideStep === 3 ? 'z-[65]' : guideStep > 0 ? 'opacity-40 pointer-events-none' : tradeDisabled ? 'opacity-40 pointer-events-none' : ''}`}>
            {guideStep === 3 && <GuideBubble className="start-1/2 w-[80%] -translate-x-1/2 rtl:translate-x-1/2" onClick={() => undefined}>{tx("选择看涨看跌方向")}<span className="block text-[12px] font-normal text-white/60">{tx("方向决定：到期时价格往哪边算你赢")}</span>
              </GuideBubble>}
            <button className={`relative flex-1 ${getToneBgClass(bullTone)} transition-colors rounded-[16px] h-[52px] flex items-center justify-center gap-2 shadow-[0_4px_12px_rgba(0,0,0,0.18)] ${guideStep === 3 ? 'z-[66] shadow-[0_0_24px_rgba(239,68,68,0.72),0_0_0_2px_white]' : ''}`} onClick={onBullTrade}>
              {isDemo && <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden rounded-[16px]">
                <span className="text-white/20 font-black text-[30px] tracking-[0.25em] -rotate-12 select-none">DEMO</span>
              </span>}
              <svg className="relative w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline>
                <polyline points="17 6 23 6 23 12"></polyline>
              </svg>
              <span className="relative text-white font-bold text-[16px] tracking-widest">{tx("看涨")}</span>
            </button>
            <button className={`relative flex-1 ${getToneBgClass(bearTone)} transition-colors rounded-[16px] h-[52px] flex items-center justify-center gap-2 shadow-[0_4px_12px_rgba(0,0,0,0.18)] ${guideStep === 3 ? 'z-[66] shadow-[0_0_24px_rgba(16,185,129,0.72),0_0_0_2px_white]' : ''}`} onClick={onBearTrade}>
              {isDemo && <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden rounded-[16px]">
                <span className="text-white/20 font-black text-[30px] tracking-[0.25em] -rotate-12 select-none">DEMO</span>
              </span>}
              <span className="relative text-white font-bold text-[16px] tracking-widest">{tx("看跌")}</span>
              <svg className="relative w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="23 18 13.5 8.5 8.5 13.5 1 6"></polyline>
                <polyline points="17 18 23 18 23 12"></polyline>
              </svg>
            </button>
          </div> : tradeStatus === 'completed' ?
      // Completed State - Reset Trade Button
      <button className="w-full bg-[#6c48f5] text-white py-3.5 rounded-[16px] transition-colors flex items-center justify-center gap-2 shadow-[0_4px_12px_rgba(108,72,245,0.26)] mb-3" onClick={onResetTrade}>
            <span className="font-medium">{tx("重新交易")}</span>
          </button> :
      settlementPending ?
      // 结算确认中：close 接口重试耗尽后的兜底占位，后台持续轮询直至服务端确认，绝不卡在倒计时 0S
      <button type="button" disabled className="w-full bg-[#b45309] text-white py-3.5 rounded-[16px] flex items-center justify-center gap-2 opacity-90 mb-3 cursor-not-allowed">
            <svg className="w-5 h-5 animate-pulse" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            <span className="font-medium">{tx("结算处理中，请稍后查看持仓")}</span>
          </button> :
      // Active Trade Status Bar - Countdown in progress
      <div className={`rounded-[16px] mb-3 shadow-[0_4px_12px_rgba(0,0,0,0.2)] ${getToneBgClass(activeTradeTone)}`}>
            <div className="px-4 py-3.5 flex items-center justify-between">
              {/* Left side - Trade type with icon */}
              <div className="flex items-center gap-2">
                <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  {tradeStatus === 'bull' ? <>
                      <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline>
                      <polyline points="17 6 23 6 23 12"></polyline>
                    </> : <>
                      <polyline points="23 18 13.5 8.5 8.5 13.5 1 6"></polyline>
                      <polyline points="17 18 23 18 23 12"></polyline>
                    </>}
                </svg>
                <span className="text-white font-medium">
                  {tradeStatus === 'bull' ? tx("看涨") : tx("看跌")}
                </span>
              </div>

              {/* Right side - Countdown；到 0 后进入结算等待，显示「结算中」而不是卡在 0S */}
              <div className="text-white font-medium">{countdown > 0 ? <>{tx("倒计时")}<bdi>{countdown}S</bdi></> : tx("结算中…")}
              </div>
            </div>
          </div>}
        </>}

        {/* Footer Info：优先单行同一高度展示（数值放不下先缩写），缩写后仍放不下才上下排序；投资收益靠左、账户资金靠右 */}
        <div ref={footerRef} className={`relative flex items-start px-1 overflow-hidden whitespace-nowrap justify-between ${guideStep > 0 ? 'opacity-40 pointer-events-none' : ''}`}>
          {/* 隐藏测量节点：完整版 / 缩写版的单行所需宽度
              （ms-[26px] = 绿点指示灯 14 + 间距 6 + 标签与数值间距 6） */}
          <span ref={footerMeasureFullRef} aria-hidden className="invisible absolute start-0 top-0 text-[12px] pointer-events-none whitespace-nowrap">
            {tx("投资收益：")}<span className="font-bold font-mono">{profitPrefix}{profitFull}</span><span className="ms-[26px]">{fundsLabel}<span className="font-bold font-mono">{balanceFull}</span></span>
          </span>
          <span ref={footerMeasureCompactRef} aria-hidden className="invisible absolute start-0 top-0 text-[12px] pointer-events-none whitespace-nowrap">
            {tx("投资收益：")}<span className="font-bold font-mono">{profitPrefix}{profitCompact}</span><span className="ms-[26px]">{fundsLabel}<span className="font-bold font-mono">{balanceCompact}</span></span>
          </span>
          <div className={`text-[12px] leading-[16px] ${footerStacked ? 'flex flex-col items-start gap-0.5' : 'flex shrink-0 items-baseline'}`}>
            <span className="text-[#8a8a93]">{tx("投资收益：")}</span>
            <span className={`font-bold font-mono ${expectedProfitText ? 'text-[#8a8a93]' : getToneTextClass(expectedProfitTone)}`}>{expectedProfitText ?? `${profitPrefix}${footerCompact ? profitCompact : profitFull}`}</span>
          </div>
          <div className={`text-[12px] leading-[16px] ${footerStacked ? 'flex flex-col items-end gap-0.5 text-end' : 'flex shrink-0 items-center gap-1.5'}`}>
            {footerStacked ? null : <div className="w-[14px] h-[14px] rounded-full border border-[#10b981] flex items-center justify-center">
              <div className="w-1.5 h-1.5 rounded-full bg-[#10b981]"></div>
            </div>}
            <span className="text-[#8a8a93]">{fundsLabel}</span>
            <span className="text-[#f7931a] font-bold font-mono">{footerCompact ? balanceCompact : balanceFull}</span>
          </div>
        </div>
      </div>
    </div>;
}
function GuideBubble({
  children,
  className,
  onClick
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return <button type="button" onClick={onClick} className={`absolute bottom-[calc(100%+16px)] z-[80] rounded-2xl border border-white/15 bg-[#24242e]/98 px-4 py-3 text-start text-[14px] font-bold leading-relaxed text-white shadow-[0_14px_36px_rgba(0,0,0,0.62)] backdrop-blur-md ${className || ''}`}>
      <div className="flex items-center gap-3">
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center">
          <span className="absolute h-full w-full animate-ping rounded-full bg-[#10b981]/30" />
          <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-white text-black">⌁</span>
        </span>
        <span>{children}</span>
      </div>
    </button>;
}

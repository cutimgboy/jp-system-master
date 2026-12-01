import { ChevronLeft, Share, ShieldCheck } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { useState, useEffect, useMemo } from 'react';
import { useAccount } from '../../contexts/AccountContext';
import { useTradeColors } from '../../contexts/TradeColorContext';
import apiClient, { extractData } from '../../utils/api';
import { getCurrentDisplayCurrency, DISPLAY_CURRENCY_CHANGE_EVENT, type CurrencyOption } from '../../utils/currencies';
import { fetchAndApplyExchangeRates } from '../../services/exchangeRates';
import { ProductLogo } from '../../components/ProductLogo';
import { motion } from 'framer-motion';
import { Toast } from '../../components/Toast';
import { ShareSheet } from '../../components/ShareSheet';
import { getFallbackProductInfo, getLocalizedProductName } from '../trading/productInfo';
import { reportInteraction } from '../../mock/newbieTaskData';
import { tx } from "../../i18n/text";
interface OrderDetail {
  id: number;
  /** 后台真实订单号（trade_orders.order_no），详情接口随订单实体下发 */
  orderNo?: string | null;
  stockCode: string;
  stockName: string;
  tradeType: 'bull' | 'bear';
  investmentAmount: number;
  openPrice: number;
  closePrice: number;
  profitLoss: number;
  result: 'win' | 'loss' | 'draw' | 'pending';
  openTime: string;
  closeTime: string;
  expectedCloseTime: string;
  accountType: 'demo' | 'real';
  durationSeconds?: number;
  status?: string;
  /** 结算赔率（%），来自后台交易配置，随订单下发 */
  profitRate?: number;
  /** 订单类型：市价 / 限价 / 定时（后台 order_type） */
  orderType?: 'market' | 'limit' | 'time';
  /** 限价单触发价 */
  triggerPrice?: number | null;
  /** 定时单触发时刻 */
  triggerTime?: string | null;
  /** 条件单实际触发时间 */
  triggeredAt?: string | null;
  expireAt?: string | null;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  failReason?: string | null;
  createdAt?: string | null;
}
const ORDER_PREFIX = 'TRD';
const ORDER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
function formatDateTime(dateString?: string) {
  if (!dateString) return '--';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '--';
  const pad = (value: number) => String(value).padStart(2, '0');
  // 按用户设备本地时区展示（原实现写死 UTC+8，海外用户看到的时间与本地不一致）；
  // getTimezoneOffset 随日期变化，可正确处理夏令时，半小时时区输出 UTC+5:30
  const offsetMinutes = -date.getTimezoneOffset();
  const offsetSign = offsetMinutes >= 0 ? '+' : '-';
  const offsetAbs = Math.abs(offsetMinutes);
  const timezone = `UTC${offsetSign}${Math.floor(offsetAbs / 60)}${offsetAbs % 60 ? `:${pad(offsetAbs % 60)}` : ''}`;
  return [pad(date.getDate()), pad(date.getMonth() + 1), date.getFullYear()].join('/')
    + ` ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${timezone}`;
}
function formatNumber(value: number, options?: Intl.NumberFormatOptions) {
  return Number(value || 0).toLocaleString('en-US', options);
}
function formatPrice(value: number) {
  return formatNumber(Number(value || 0), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}
function getOrderDisplayNo(order: OrderDetail) {
  const letters = (order.stockCode || 'TRD').replace(/[^a-z]/gi, '').toUpperCase().padEnd(3, 'X').slice(0, 3);
  const openedAt = new Date(order.openTime || order.createdAt || '').getTime();
  const timeSeed = Number.isFinite(openedAt) ? Math.floor(openedAt / 1000) : 0;
  const stockSeed = letters.split('').reduce((sum, char, index) => sum + char.charCodeAt(0) * (index + 17), 0);
  let mixed = (Number(order.id || 0) * 2654435761 ^ timeSeed ^ stockSeed) >>> 0;
  const suffix = Array.from({
    length: 8
  }, (_, index) => {
    mixed = (mixed ^ mixed << 13) >>> 0;
    mixed = (mixed ^ mixed >>> 17) >>> 0;
    mixed = (mixed ^ mixed << 5 ^ index * 1013904223) >>> 0;
    return ORDER_ALPHABET[mixed % ORDER_ALPHABET.length];
  }).join('');
  return `${ORDER_PREFIX}-${letters}-${suffix}`;
}
function isDrawOrder(order: OrderDetail) {
  const openPrice = Number(order.openPrice);
  const closePrice = Number(order.closePrice);
  return Number.isFinite(openPrice) && Number.isFinite(closePrice) && openPrice === closePrice;
}
function getDisplayProfitLoss(order: OrderDetail) {
  return isDrawOrder(order) ? 0 : Number(order.profitLoss || 0);
}
function getProfitRate(order: OrderDetail) {
  const investment = Number(order.investmentAmount || 0);
  if (!investment || isDrawOrder(order)) return 0;
  // 后台已结算订单：优先用订单自带的赔率字段（来自交易配置的赔率分档）
  if (order.result === 'win' && Number(order.profitRate) > 0) return Number(order.profitRate);
  return getDisplayProfitLoss(order) / investment * 100;
}
// 后端订单金额一律 USD 记账：直接按 USD 展示，不再做展示币种换算
function formatUsd(usdAmount: number) {
  return `$${formatNumber(usdAmount, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function formatSignedNumber(usdAmount: number) {
  if (usdAmount > 0) return `+${formatUsd(usdAmount)}`;
  if (usdAmount < 0) return `-${formatUsd(Math.abs(usdAmount))}`;
  return formatUsd(0);
}
// 本币参考行：按当前展示币种（用户国家默认币种）换算，仅作展示参考，USD 时由调用方跳过
function formatLocalAmount(usdAmount: number, currency: CurrencyOption) {
  return formatNumber(usdAmount * currency.rate, {
    minimumFractionDigits: currency.decimals,
    maximumFractionDigits: currency.decimals,
  });
}
function formatSignedLocal(usdAmount: number, currency: CurrencyOption) {
  if (usdAmount > 0) return `+${formatLocalAmount(usdAmount, currency)}`;
  if (usdAmount < 0) return `-${formatLocalAmount(Math.abs(usdAmount), currency)}`;
  return formatLocalAmount(0, currency);
}
function formatSignedRate(value: number) {
  const formatted = Math.abs(value).toFixed(2);
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `-${formatted}`;
  return '0.00';
}
function formatShareMoney(usdAmount: number) {
  return formatSignedNumber(usdAmount);
}
function formatShareAmount(usdAmount: number) {
  return formatUsd(Math.abs(usdAmount || 0));
}
function formatShareRate(value: number) {
  const absoluteRate = Math.abs(value);
  const formatted = Number.isInteger(absoluteRate) ? absoluteRate.toFixed(0) : absoluteRate.toFixed(2);
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `-${formatted}`;
  return formatted;
}
function getDurationLabel(order: OrderDetail) {
  const duration = Number(order.durationSeconds || 0);
  const fallbackSeconds = Math.max(0, Math.round((new Date(order.expectedCloseTime || order.closeTime).getTime() - new Date(order.openTime).getTime()) / 1000));
  const seconds = duration || fallbackSeconds || 30;
  if (seconds < 60) return `${seconds}s`;
  if (seconds % 60 === 0) return `${seconds / 60}min`;
  return `${seconds}s`;
}
export default function OrderDetail() {
  const navigate = useNavigate();
  const {
    orderId
  } = useParams();
  const {
    accountType
  } = useAccount();
  // 系统涨跌色：结果/盈亏/方向颜色跟随设置（红涨绿跌 / 绿涨红跌）
  const {
    getProfitTone,
    getTradeTone,
    getToneTextClass
  } = useTradeColors();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [showShare, setShowShare] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'warning';
  } | null>(null);
  // 展示币种版本号：切换币种 / 汇率刷新后触发重渲染以更新本币换算行
  const [currencyVersion, setCurrencyVersion] = useState(0);
  useEffect(() => {
    void fetchAndApplyExchangeRates().then((applied) => {
      if (applied) setCurrencyVersion((v) => v + 1);
    });
    const handleCurrencyChange = () => setCurrencyVersion((v) => v + 1);
    window.addEventListener(DISPLAY_CURRENCY_CHANGE_EVENT, handleCurrencyChange);
    return () => window.removeEventListener(DISPLAY_CURRENCY_CHANGE_EVENT, handleCurrencyChange);
  }, []);
  const displayCurrency = useMemo(() => {
    void currencyVersion;
    return getCurrentDisplayCurrency();
  }, [currencyVersion]);
  useEffect(() => {
    void fetchOrderDetail();
  }, [orderId, accountType]);
  const fetchOrderDetail = async () => {
    try {
      setLoading(true);
      const response = await apiClient.get(`/trade/order/${orderId}`, {
        params: {
          accountType
        }
      });
      const orderData = extractData<OrderDetail>(response);
      setOrder(orderData);
    } catch (error) {
      console.error(tx("获取订单详情失败:"), error);
      setToast({
        message: tx("获取订单详情失败，请稍后重试"),
        type: 'error'
      });
    } finally {
      setLoading(false);
    }
  };
  /** 撤销待触发条件单：成功后重新拉取详情（状态变为已取消，冻结资金由服务端解冻） */
  const handleCancelConditional = async () => {
    if (cancelling) return;
    setCancelling(true);
    try {
      await apiClient.post(`/trade/order/${orderId}/cancel`);
      setToast({
        message: tx("条件单已撤销"),
        type: 'success'
      });
      await fetchOrderDetail();
    } catch {
      setToast({
        message: tx("撤销失败，请稍后重试"),
        type: 'error'
      });
    } finally {
      setCancelling(false);
    }
  };
  const handleTradeAgain = () => {
    if (order) {
      navigate(`/trading?stock=${order.stockCode}`);
    }
  };
  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-[#09090b]">
        <div className="text-[#8a8a93]">{tx("加载中...")}</div>
      </div>;
  }
  if (!order) {
    return <div className="flex min-h-screen items-center justify-center bg-[#09090b]">
        {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
        <div className="text-[#8a8a93]">{tx("订单不存在")}</div>
      </div>;
  }
  // 已取消订单：不计盈亏，展示「已取消」
  const isCancelledOrder = order.status === 'cancelled';
  const displayProfitLoss = isCancelledOrder ? 0 : getDisplayProfitLoss(order);
  const profitRate = isCancelledOrder ? 0 : getProfitRate(order);
  const isProfit = displayProfitLoss > 0;
  const isLoss = displayProfitLoss < 0;
  // 品种名称按语言本地化（产品库含中/越/英名），无产品信息时回退后台名称/代码
  const assetName = getLocalizedProductName(getFallbackProductInfo(order.stockCode), order.stockName || order.stockCode);
  // 订单号与后台保持一致：优先用后端真实 order_no，历史数据缺失时回退本地展示号
  const orderNo = order.orderNo || getOrderDisplayNo(order);
  const isOpenOrder = order.status === 'open';
  // 待触发条件单：资金已冻结但未开仓，不能展示结算/盈亏口径
  const isPendingOrder = order.status === 'trigger_pending';
  // 非「交易中/待触发」的订单沿用原有结算区展示（含已取消/已过期/触发失败）
  const isClosedOrder = !isPendingOrder && !isOpenOrder;
  const isConditionalOrder = order.orderType === 'limit' || order.orderType === 'time';
  // 订单类型与触发条件：与后台 order_type / trigger_price / trigger_time 对齐
  const orderTypeText = order.orderType === 'limit' ? tx("限价单") : order.orderType === 'time' ? tx("定时单") : tx("市价单");
  const triggerConditionText = order.orderType === 'limit'
    ? `${order.tradeType === 'bull' ? '≥' : '≤'} ${formatPrice(Number(order.triggerPrice ?? 0))}`
    : order.orderType === 'time' && order.triggerTime
      ? formatDateTime(order.triggerTime)
      : '--';
  // 顶部状态：待触发 / 交易中 / 已结算 / 已取消 / 已过期 / 触发失败
  const statusPillText = isPendingOrder
    ? tx("待触发")
    : isCancelledOrder
      ? tx("已取消")
      : order.status === 'expired'
        ? tx("已过期")
        : order.status === 'failed'
          ? tx("触发失败")
          : isOpenOrder
            ? tx("交易中")
            : tx("已结算");
  // 已结算订单的结果：已取消优先；优先用服务端 result 字段，缺失时按盈亏推导
  const resolvedResult: 'cancelled' | 'win' | 'loss' | 'draw' = isCancelledOrder
    ? 'cancelled'
    : order.result && order.result !== 'pending'
      ? order.result
      : displayProfitLoss > 0 ? 'win' : displayProfitLoss < 0 ? 'loss' : 'draw';
  const resultText = resolvedResult === 'cancelled' ? tx("已取消") : resolvedResult === 'win' ? tx("盈利") : resolvedResult === 'loss' ? tx("亏损") : tx("平局");
  const resultTextClass = resolvedResult === 'win' ? getToneTextClass(getProfitTone(1)) : resolvedResult === 'loss' ? getToneTextClass(getProfitTone(-1)) : 'text-white/70';
  const accountTypeText = (order.accountType || accountType) === 'real' ? tx("真实账户") : tx("模拟账户");
  const pnlTextClass = isCancelledOrder ? 'text-white/70' : isProfit ? getToneTextClass(getProfitTone(1)) : isLoss ? getToneTextClass(getProfitTone(-1)) : 'text-white';
  // 盈亏光晕：按涨跌 tone 取对应 rgba（Tailwind 任意值类需完整字面量）
  const toneGlowClass: Record<'red' | 'green', string> = {
    red: 'drop-shadow-[0_0_15px_rgba(239,68,68,0.25)]',
    green: 'drop-shadow-[0_0_15px_rgba(16,185,129,0.25)]',
  };
  const pnlGlowClass = isCancelledOrder ? '' : isProfit ? toneGlowClass[getProfitTone(1)] : isLoss ? toneGlowClass[getProfitTone(-1)] : '';
  const directionText = order.tradeType === 'bull' ? tx("买涨") : tx("买跌");
  const directionTone = getTradeTone(order.tradeType);
  const directionClass = getToneTextClass(directionTone);
  // 本币换算参考行（USD 展示时不重复输出同口径行）
  const isUsdDisplay = displayCurrency.code === 'USD';
  const localInvestmentText = isUsdDisplay ? null : `≈ ${formatLocalAmount(order.investmentAmount, displayCurrency)} ${displayCurrency.code}`;
  const localPnlText = isUsdDisplay ? null : `≈ ${formatSignedLocal(displayProfitLoss, displayCurrency)} ${displayCurrency.code}`;
  // 晒单展示范围（方案 v2.1）：待触发委托与已取消订单不开放分享
  const canShareOrder = !isCancelledOrder && !isPendingOrder;
  // 分享图文件名：卡片主题 + 订单号（后台真实单号优先）
  const shareFileName = `${tx('JPMTrading-晒单分享')}-${orderNo.replace(/[^a-z0-9-]/gi, '')}`;
  // 分享卡核心视觉区随盈亏场景自适应：盈利高光 / 亏损坦然 / 平局退本 / 交易中预告
  const shareCopy = isOpenOrder ? {
    title: tx("这一单正在结算"),
    subtitle: tx("15-300 秒结算，结果马上揭晓"),
    share: (code: string, link: string) => `${tx("我在 JPMTrading 的新一单刚押出来，看涨看跌两秒下单，结算见分晓。新人有代金券，先领券再跟我一起押方向 → ")}${link}${tx("（邀请码：")}${code}${tx("）")}`,
  } : resolvedResult === 'win' ? {
    title: tx("方向对了，收益说话"),
    subtitle: `${getDurationLabel(order)} ${tx("交易收益")}`,
    share: (code: string, link: string) => `${tx("刚在 JPMTrading 拿下")} ${formatShareRate(profitRate)}%${tx("！方向对了就是快。新人有代金券，先用平台的券开一单试试 → ")}${link}${tx("（邀请码：")}${code}${tx("）")}`,
  } : resolvedResult === 'loss' ? {
    title: tx("方向没对，经验到手"),
    subtitle: tx("盈亏都是交易的一部分"),
    share: (code: string, link: string) => `${tx("刚在 JPMTrading 输了一单也学了一招，晒的是真实交易。新人有代金券，先领券练手再上场 → ")}${link}${tx("（邀请码：")}${code}${tx("）")}`,
  } : {
    title: tx("平局结算，本金退回"),
    subtitle: tx("开平价结算，本金原路退回"),
    share: (code: string, link: string) => `${tx("刚在 JPMTrading 遇到平局，本金原路退回，心态稳稳的。新人有代金券，先领券再开一单 → ")}${link}${tx("（邀请码：")}${code}${tx("）")}`,
  };
  return <div className="absolute inset-0 z-50 flex flex-col overflow-hidden bg-[#09090b] text-white">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Header */}
      <div className="relative z-10 flex h-[60px] shrink-0 items-center justify-between border-b border-white/5 bg-[#09090b]/80 px-4 backdrop-blur-md">
        <button onClick={() => navigate(-1)} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium text-white">{tx("订单详情")}</h1>
        <div className="w-10" />
      </div>

      <div className="flex-1 overflow-y-auto pb-[100px]">
        {/* Top PnL Area：待触发委托展示委托金额与待触发状态，不展示结算盈亏 */}
        <div className="flex flex-col items-center border-b border-white/5 bg-gradient-to-b from-[#14141c] to-transparent px-6 pb-6 pt-8">
          {isPendingOrder ? <>
            <div className="mb-2 text-[13px] text-[#8a8a93]">{tx("委托金额")} (USD)</div>
            <div className="mb-2 font-mono text-[40px] font-bold tracking-tight text-white">
              {formatUsd(order.investmentAmount)}
            </div>
          </> : <>
            <div className="mb-2 text-[13px] text-[#8a8a93]">{tx("盈亏结算 (USD)")}</div>
            <div className={`mb-2 font-mono text-[40px] font-bold tracking-tight ${pnlTextClass} ${pnlGlowClass}`}>
              {formatSignedNumber(displayProfitLoss)}
            </div>
            {!isUsdDisplay && <div className="mb-2 font-mono text-[14px] text-[#8a8a93]">≈ {formatSignedLocal(displayProfitLoss, displayCurrency)} {displayCurrency.code}</div>}
          </>}
          <div className="flex items-center gap-2 rounded-full border border-white/5 bg-[#1a1a24] px-3 py-1">
            <span className={`h-2 w-2 rounded-full ${isOpenOrder || isPendingOrder ? 'bg-[#f59e0b] animate-pulse' : 'bg-[#8a8a93]'}`} />
            <span className="text-[12px] text-[#8a8a93]">{statusPillText}</span>
          </div>
        </div>

        {/* Details Card */}
        <div className="space-y-4 px-4 py-6">
          <motion.div initial={{
          opacity: 0,
          y: 10
        }} animate={{
          opacity: 1,
          y: 0
        }} className="space-y-5 rounded-[20px] border border-white/5 bg-[#14141c] p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-white/5 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-[12px] bg-white">
                  {/* 品种 Logo：读取后台配置的品种 Logo，未配置显示首字母（静态 /logo 资源已下线） */}
                  {order?.stockCode && <ProductLogo code={order.stockCode} letterClassName="text-[12px]" />}
                </div>
                <div>
                  <div className="text-[16px] font-bold">{assetName}</div>
                  <div className={`mt-0.5 text-[12px] font-medium ${directionClass}`}>
                    {directionText}
                  </div>
                </div>
              </div>
              <div className="text-end">
                <div className="mb-0.5 text-[12px] text-[#8a8a93]">{tx("订单号")}</div>
                <div className="font-mono text-[13px]">{orderNo}</div>
              </div>
            </div>

            <div className="space-y-4">
              <DetailRow label={tx("投资金额")} value={`${formatUsd(order.investmentAmount)} USD`} />
              {localInvestmentText && <DetailRow label={`${tx("投资金额")}（${displayCurrency.code}）`} value={localInvestmentText} />}
              {isConditionalOrder && <DetailRow label={tx("订单类型")} value={orderTypeText} />}
              {isConditionalOrder && <DetailRow label={tx("触发条件")} value={triggerConditionText} valueClassName="font-mono text-white" />}
              {isPendingOrder && order.orderType === 'time' && <DetailRow label={tx("触发时刻")} value={formatDateTime(order.triggerTime || undefined)} valueClassName="font-mono text-white/90" />}
              {order.triggeredAt && <DetailRow label={tx("触发时间")} value={formatDateTime(order.triggeredAt)} valueClassName="font-mono text-white/90" />}
              {!isPendingOrder && <>
                <DetailRow label={tx("开仓价格")} value={formatPrice(order.openPrice)} />
                <DetailRow label={tx("结算价格")} value={formatPrice(order.closePrice)} />
                <DetailRow label={tx("收益率")} value={`${formatSignedRate(profitRate)}%`} valueClassName={`font-mono ${pnlTextClass}`} />
                {/* 交易中订单：按后台结算规则展示预期收益（本金 × 订单赔率%） */}
                {isOpenOrder && !isCancelledOrder && <DetailRow label={tx("预期收益")} value={`+${formatUsd(Number(order.investmentAmount || 0) * profitRate / 100)}`} valueClassName="font-mono text-[#10b981]" />}
              </>}
              {/* 待触发委托：展示触发后的持仓时长（资金已冻结，触发即开仓） */}
              {isPendingOrder && <DetailRow label={tx("持仓时长")} value={getDurationLabel(order)} />}
            </div>

            {/* 已结算订单补充数据：结果 / 盈亏 / 持仓时长 */}
            {isClosedOrder && <div className="space-y-4 border-t border-white/5 pt-4">
              <DetailRow label={tx("订单结果")} value={resultText} valueClassName={`font-mono font-bold ${resultTextClass}`} />
              <DetailRow label={tx("盈亏金额")} value={`${formatSignedNumber(displayProfitLoss)} USD`} valueClassName={`font-mono font-bold ${pnlTextClass}`} />
              {localPnlText && <DetailRow label={`${tx("盈亏金额")}（${displayCurrency.code}）`} value={localPnlText} valueClassName={`font-mono ${pnlTextClass}`} />}
              <DetailRow label={tx("持仓时长")} value={getDurationLabel(order)} />
            </div>}

            <div className="space-y-4 border-t border-white/5 pt-4">
              {!isPendingOrder && <DetailRow label={tx("开仓时间")} value={formatDateTime(order.openTime)} valueClassName="font-mono text-white/90" />}
              {!isPendingOrder && <DetailRow label={tx("到期时间")} value={formatDateTime(order.expectedCloseTime || order.closeTime)} valueClassName="font-mono text-white/90" />}
              {isClosedOrder && <DetailRow label={tx("结算时间")} value={formatDateTime(order.closeTime)} valueClassName="font-mono text-white/90" />}
              <DetailRow label={tx("账户类型")} value={accountTypeText} />
            </div>
          </motion.div>

          <div className="mb-4 flex items-start gap-2 rounded-[16px] border border-[#6c48f5]/10 bg-[#6c48f5]/5 p-4">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-[#6c48f5]" />
            <p className="text-[12px] leading-relaxed text-[#8a8a93]">{tx("所有交易数据均实时同步至链上/结算中心，保证公开透明。系统采用银行级加密，保障您的资金安全。")}</p>
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="absolute bottom-0 start-0 end-0 z-20 border-t border-white/5 bg-gradient-to-t from-[#09090b] via-[#09090b]/95 to-transparent p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3">
          {isPendingOrder ? <>
            <button
              type="button"
              disabled={cancelling}
              onClick={() => {
                void handleCancelConditional();
              }}
              className="flex h-[52px] flex-1 items-center justify-center rounded-full border border-[#ef4444]/60 bg-[#ef4444]/10 font-medium text-[#ef4444] transition-all active:scale-95 disabled:opacity-60"
            >
              {cancelling ? tx("加载中...") : tx("撤销委托")}
            </button>
            <button onClick={handleTradeAgain} className="flex h-[52px] flex-1 items-center justify-center rounded-full bg-[#6c48f5] font-medium text-white shadow-[0_4px_16px_rgba(108,72,245,0.4)] transition-all active:scale-95">{tx("再来一笔")}</button>
          </> : <>
            <button onClick={handleTradeAgain} className="flex h-[52px] flex-1 items-center justify-center rounded-full border border-white/5 bg-[#1a1a24] font-medium text-white transition-all active:scale-95">{tx("再来一笔")}</button>
            {/* 晒单除已取消订单外均开放，卡片随盈亏结果自适应（方案 v2.1 场景 2） */}
            {canShareOrder && <button onClick={() => { setShowShare(true); reportInteraction('profit_order_share', orderNo); }} className="flex h-[52px] flex-1 items-center justify-center rounded-full bg-[#6c48f5] font-medium text-white shadow-[0_4px_16px_rgba(108,72,245,0.4)] transition-all active:scale-95">
              <Share size={18} className="me-2" />{tx("分享交易")}</button>}
          </>}
        </div>
      </div>

      {/* 统一分享窗口（场景：订单晒单，核心视觉区随盈亏结果自适应） */}
      <ShareSheet
        open={showShare}
        onClose={() => setShowShare(false)}
        scene="order"
        headerText={tx("邀你一起交易赚钱")}
        title={shareCopy.title}
        subtitle={shareCopy.subtitle}
        order={{
          assetName,
          assetCode: order.stockCode,
          directionText,
          directionUp: order.tradeType === 'bull',
          investment: formatShareAmount(order.investmentAmount),
          profitText: formatShareMoney(displayProfitLoss),
          rateText: `${formatShareRate(profitRate)}%`,
          durationText: getDurationLabel(order),
          win: isProfit,
        }}
        hookText={tx("新人用代金券开首单，零成本练手")}
        footnote={tx("收益实时结算 · 实时出入金")}
        shareText={shareCopy.share}
        fileName={shareFileName}
        orderRef={orderNo}
      />
    </div>;
}
interface DetailRowProps {
  label: string;
  value: string;
  valueClassName?: string;
}
function DetailRow({
  label,
  value,
  valueClassName = 'font-mono text-white'
}: DetailRowProps) {
  return <div className="flex items-center justify-between gap-4">
      <span className="text-[14px] text-[#8a8a93]">{label}</span>
      <span className={`text-end text-[14px] font-medium ${valueClassName}`}>{value}</span>
    </div>;
}

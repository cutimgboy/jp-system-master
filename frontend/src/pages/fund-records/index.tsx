import { useEffect, useState } from 'react';
import { devWarnOnce } from '../../utils/devLog';
import { ArrowLeftRight, CheckCircle2, ChevronLeft, ChevronRight, Clock, Download, Gift, History, TrendingDown, TrendingUp, Upload, XCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { apiClient, extractData } from '../../utils/api';
import { getLocale, tx } from "../../i18n/text";
import { formatAccountAmount } from '../../utils/currency';
import { getFallbackProductInfo, getLocalizedProductName } from '../trading/productInfo';
interface FundRecord {
  id: number;
  type: 'deposit' | 'deposit_makeup' | 'adjust' | 'withdraw' | 'profit' | 'loss' | 'activity' | 'conditional';
  amount: number;
  status: number;
  time: string;
  description: string;
  /** 次要说明行（人工调账/入金补录的操作原因译文，替代银行卡尾号行展示） */
  subDescription?: string;
  tradeType?: 'bull' | 'bear';
  profitLoss?: number;
  cardTail?: string;
  targetPath?: string;
  targetState?: Record<string, unknown>;
  /** 活动类流水扩展：流水号 / 变动后余额 / 奖励说明（详情页展示） */
  flowNo?: string;
  balanceAfter?: number;
  remark?: string;
  /** 活动流水原始类型：invite_reward=邀请奖励，rebate=交易返佣 */
  activityKind?: 'invite_reward' | 'rebate';
}
type TabKey = 'all' | 'deposit' | 'withdraw' | 'trade' | 'activity';
const tabs: Array<{
  key: TabKey;
  labelKey: string;
}> = [{
  key: 'all',
  labelKey: "全部"
}, {
  key: 'deposit',
  labelKey: "入金"
}, {
  key: 'withdraw',
  labelKey: "提现"
}, {
  key: 'trade',
  labelKey: "交易"
}, {
  key: 'activity',
  labelKey: "活动"
}];

// 后台人工操作原因标识 → 中文规范文案（作为 i18n key，经 tx() 按语言翻译，未配置回退中文）
const FUND_REASON_KEY_TEXT: Record<string, string> = {
  // 人工调账
  complaint_cash_compensation: '客诉现金补偿',
  trade_settlement_correction: '交易结算冲正',
  withdrawal_failure_refund: '出金失败退回',
  system_correction: '系统故障冲正',
  activity_cash_reward: '活动现金奖励',
  // 入金补录
  payment_callback_missed: '支付回调丢失补录',
  channel_reconciliation: '渠道对账补录',
  bank_transfer_confirmation: '银行转账人工确认',
  deposit_amount_correction: '入金金额差额补正',
  complaint_verified_reissue: '客诉核实补录',
  other: '其他',
};

// 后台人工操作 remark 中的固定短语 → 中文规范文案（作为 i18n key，经 tx() 按语言翻译；
// 未收录的自由备注原样展示，不做臆测翻译）
const FUND_REMARK_KEY_TEXT: Record<string, string> = {
  人工补充: '人工补充',
};

// remark 按语言本地化：命中固定短语走 tx() 翻译，否则原样返回
const localizeFundRemark = (remark?: string | null) => {
  const text = String(remark || '').trim();
  if (!text) return '';
  return FUND_REMARK_KEY_TEXT[text] ? tx(FUND_REMARK_KEY_TEXT[text]) : text;
};

/**
 * 活动流水的展示说明：邀请奖励统一简化为「邀请好友奖励LV{档位}」
 * （档位从流水备注中提取，兼容历史备注格式），其余类型原样展示备注。
 */
export const activityRemarkText = (flow: Pick<AdminFundFlow, 'flowType' | 'remark'>): string | undefined => {
  if (flow.flowType === 'invite_reward') {
    const level = String(flow.remark || '').match(/L\s*(\d+)/i)?.[1];
    return level ? `${tx("邀请好友奖励")}LV${level}` : tx("邀请好友奖励");
  }
  return localizeFundRemark(flow.remark) || undefined;
};

// 资金流水接口记录（GET /account/fund-flows，人工调账/入金补录/活动奖励）
export interface AdminFundFlow {
  id: number;
  flowType: 'adjust' | 'deposit_makeup' | 'invite_reward' | 'rebate' | 'conditional_freeze';
  direction: 'in' | 'out';
  amount: number;
  flowNo?: string;
  balanceAfter?: number;
  /** 流水状态：frozen=冻结中（条件单占用未释放），unfrozen=已解冻，success=已完成 */
  status?: string;
  reasonKey?: string | null;
  remark?: string | null;
  createTime: string;
}

// 拉取后台产生的资金流水：默认人工操作（调账/入金补录），可传入其它类型组合（如活动奖励）
async function fetchAdminFundFlows(types: string = 'adjust,deposit_makeup'): Promise<AdminFundFlow[]> {
  const response = await apiClient.get('/account/fund-flows', {
    params: { accountType: 'real', types, limit: 50 }
  });
  const data = extractData<AdminFundFlow[]>(response);
  if (!Array.isArray(data)) {
    throw new Error('fund-flows 返回结构不符合约定');
  }
  return data;
}
export function FundRecords() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TabKey>('all');
  const [records, setRecords] = useState<FundRecord[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const fetchRecords = async () => {
      setLoading(true);
      try {
        const allRecords: FundRecord[] = [];
        // 入金记录：接口失败不回退本地演示记录，保持空态
        let depositList: any[] = [];
        try {
          const depositResponse = await apiClient.get('/deposit/list');
          const deposits = extractData<any[]>(depositResponse);
          if (Array.isArray(deposits)) depositList = deposits;
        } catch (error) {
          devWarnOnce(tx("获取入金记录失败:"), error);
        }
        allRecords.push(...depositList.map(deposit => ({
          id: deposit.id,
          type: 'deposit' as const,
          amount: Number(deposit.amount || 0),
          status: Number(deposit.status ?? 0),
          time: deposit.createTime || deposit.createdAt,
          description: tx("Visa 信用卡入金"),
          cardTail: deposit.userAccountNumber ? String(deposit.userAccountNumber).replace(/\D/g, '').slice(-4) : undefined,
          targetPath: '/deposit/detail',
          targetState: {
            depositId: deposit.id
          }
        })));
        // 出金记录：接口失败/无数据时保持空态，不回退本地演示记录
        let withdrawList: any[] = [];
        try {
          const withdrawResponse = await apiClient.get('/withdraw/list');
          const withdraws = extractData<any[]>(withdrawResponse);
          if (Array.isArray(withdraws)) withdrawList = withdraws;
        } catch (error) {
          devWarnOnce(tx("获取出金记录失败:"), error);
        }
        allRecords.push(...withdrawList.map(item => ({
          id: item.id,
          type: 'withdraw' as const,
          amount: Math.abs(Number(item.amount || 0)),
          status: Number(item.status ?? 0),
          time: item.createTime || item.createdAt || '',
          description: tx("Visa 信用卡出金"),
          cardTail: item.userAccountNumber ? String(item.userAccountNumber).replace(/\D/g, '').slice(-4) : undefined,
          targetPath: '/withdraw/detail',
          targetState: {
            withdrawId: item.id
          }
        })));
        // 人工调账/入金补录：来自后台人工操作的资金流水（adjust/deposit_makeup），说明行展示操作原因译文
        try {
          const adminFlows = await fetchAdminFundFlows();
          allRecords.push(...adminFlows.map(flow => {
            // 原因规范短语 → tx() 按语言翻译（未配置回退中文）
            const reasonText = (flow.reasonKey && FUND_REASON_KEY_TEXT[flow.reasonKey]) ? tx(FUND_REASON_KEY_TEXT[flow.reasonKey]) : '';
            const signedAmount = flow.direction === 'in' ? Number(flow.amount || 0) : -Math.abs(Number(flow.amount || 0));
            if (flow.flowType === 'adjust') {
              return {
                id: flow.id,
                type: 'adjust' as const,
                amount: signedAmount,
                status: 1,
                time: flow.createTime,
                description: tx("人工调账"),
                subDescription: reasonText || localizeFundRemark(flow.remark) || undefined
              };
            }
            return {
              id: flow.id,
              type: 'deposit_makeup' as const,
              amount: signedAmount,
              status: 1,
              time: flow.createTime,
              description: reasonText || tx("人工入金补录"),
              subDescription: reasonText ? tx("人工入金补录") : undefined
            };
          }));
        } catch (error) {
          devWarnOnce(tx("获取资金记录失败:"), error);
        }
        // 活动类资金流水：邀请奖励（档位奖励现金入账）/ 交易返佣（后续开放），
        // 现金直发账户余额，展示为「活动」分类，点击进入活动资金详情页
        try {
          const activityFlows = await fetchAdminFundFlows('invite_reward,rebate');
          allRecords.push(...activityFlows.map(flow => {
            const isInvite = flow.flowType === 'invite_reward';
            const signedAmount = flow.direction === 'in' ? Number(flow.amount || 0) : -Math.abs(Number(flow.amount || 0));
            return {
              id: flow.id,
              type: 'activity' as const,
              amount: signedAmount,
              status: 1,
              time: flow.createTime,
              description: isInvite ? tx("邀请奖励") : tx("交易返佣"),
              subDescription: activityRemarkText(flow),
              flowNo: flow.flowNo,
              balanceAfter: flow.balanceAfter,
              remark: flow.remark || undefined,
              // 该次请求仅拉取 invite_reward/rebate 两类，收窄流水类型
              activityKind: (flow.flowType === 'rebate' ? 'rebate' : 'invite_reward') as 'rebate' | 'invite_reward',
              targetPath: '/fund-records/activity/detail',
              targetState: {
                activityFlowId: flow.id
              }
            };
          }));
        } catch (error) {
          devWarnOnce(tx("获取资金记录失败:"), error);
        }
        // 条件单冻结/解冻：限价/定时单创建即占用可用余额（未形成持仓），撤单/过期/失败后解冻；
        // 后端单条流水口径（status 由 frozen 迁移为 unfrozen），归入「交易」分类展示
        try {
          const conditionalFlows = await fetchAdminFundFlows('conditional_freeze');
          allRecords.push(...conditionalFlows.map(flow => {
            const isFrozen = (flow.status || 'frozen') === 'frozen';
            const amount = Math.abs(Number(flow.amount || 0));
            return {
              id: flow.id,
              type: 'conditional' as const,
              amount: isFrozen ? -amount : amount,
              status: isFrozen ? 0 : 1,
              time: flow.createTime,
              description: isFrozen ? tx("条件单冻结") : tx("条件单解冻")
            };
          }));
        } catch (error) {
          devWarnOnce(tx("获取资金记录失败:"), error);
        }
        try {
          // 交易资金记录仅展示真实账户订单：/trade/orders 默认返回模拟账户，须显式指定 accountType=real
          const tradeResponse = await apiClient.get('/trade/orders', {
            params: {
              status: 'closed',
              limit: 100,
              accountType: 'real',
            }
          });
          const trades = extractData<any[]>(tradeResponse);
          if (Array.isArray(trades)) {
            allRecords.push(...trades.filter(trade => trade.status === 'closed').map(trade => {
              // 品种名按当前语言展示：后台 stockName 为中文，优先用品种信息的本地化名称
              const productInfo = getFallbackProductInfo(String(trade.stockCode || ''));
              const localizedName = productInfo ? getLocalizedProductName(productInfo, String(trade.stockCode || '')) : '';
              return {
              id: trade.id,
              type: Number(trade.profitLoss || 0) >= 0 ? 'profit' as const : 'loss' as const,
              amount: Math.abs(Number(trade.investmentAmount || trade.amount || 0)),
              profitLoss: Number(trade.profitLoss || 0),
              status: 1,
              time: trade.closeTime || trade.updatedAt || trade.createdAt,
              description: localizedName || trade.stockName || trade.stockCode,
              tradeType: trade.tradeType,
              targetPath: `/positions/order/${trade.id}`
              };
            }));
          }
        } catch (error) {
          devWarnOnce(tx("获取交易记录失败:"), error);
        }
        allRecords.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
        setRecords(allRecords);
      } catch (error) {
        devWarnOnce(tx("获取资金记录失败:"), error);
        setRecords([]);
      } finally {
        setLoading(false);
      }
    };
    void fetchRecords();
  }, []);
  const filteredRecords = records.filter(record => {
    if (activeTab === 'all') return true;
    // 入金分类：用户自主入金 + 后台人工入金补录
    if (activeTab === 'deposit') return record.type === 'deposit' || record.type === 'deposit_makeup';
    if (activeTab === 'withdraw') return record.type === 'withdraw';
    // 活动分类：邀请奖励 / 交易返佣等活动所得资金
    if (activeTab === 'activity') return record.type === 'activity';
    // 交易分类：已结算盈亏 + 条件单冻结/解冻
    return record.type === 'profit' || record.type === 'loss' || record.type === 'conditional';
  });
  const getStatusDisplay = (record: FundRecord) => {
    // 条件单冻结占用中 / 已解冻（撤单、过期、触发失败后自动退回可用余额）
    if (record.type === 'conditional') {
      return record.status === 0
        ? <span className="flex items-center gap-1 text-[#f59e0b]"><Clock size={12} />{tx("冻结中")}</span>
        : <span className="flex items-center gap-1 text-[#10b981]"><CheckCircle2 size={12} />{tx("已解冻")}</span>;
    }
    if (record.type === 'profit' || record.type === 'loss') {
      return <span className="flex items-center gap-1 text-[#8a8a93]"><CheckCircle2 size={12} />{tx("已结算")}</span>;
    }
    // 人工调账/入金补录/活动奖励由后台直接落账，均为已到账状态
    if (record.type === 'adjust' || record.type === 'deposit_makeup' || record.type === 'activity') {
      return <span className="flex items-center gap-1 text-[#10b981]"><CheckCircle2 size={12} />{tx("已到账")}</span>;
    }
    // 状态与后台审核口径对齐：入金 0=待审核 1=已到账 2=已驳回；出金 0=审核中 1=已打款 2=已驳回
    if (record.type === 'deposit') {
      if (record.status === 1) {
        return <span className="flex items-center gap-1 text-[#10b981]"><CheckCircle2 size={12} />{tx("已到账")}</span>;
      }
      if (record.status === 0) {
        return <span className="flex items-center gap-1 text-[#f59e0b]"><Clock size={12} />{tx("待审核")}</span>;
      }
      if (record.status === 2) {
        return <span className="flex items-center gap-1 text-[#ef4444]"><XCircle size={12} />{tx("已驳回")}</span>;
      }
    }
    if (record.type === 'withdraw') {
      if (record.status === 1) {
        return <span className="flex items-center gap-1 text-[#10b981]"><CheckCircle2 size={12} />{tx("已打款")}</span>;
      }
      if (record.status === 0) {
        return <span className="flex items-center gap-1 text-[#f59e0b]"><Clock size={12} />{tx("审核中")}</span>;
      }
      if (record.status === 2) {
        return <span className="flex items-center gap-1 text-[#ef4444]"><XCircle size={12} />{tx("已驳回")}</span>;
      }
    }
    return <span className="flex items-center gap-1 text-[#8a8a93]"><Clock size={12} />{tx("未知")}</span>;
  };
  const formatDate = (dateString: string) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleString(getLocale(), {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).replace(/\//g, '-');
  };
  const handleRecordClick = (record: FundRecord) => {
    if (record.targetPath) {
      navigate(record.targetPath, {
        state: record.targetState
      });
    }
  };
  return <div className="min-h-screen bg-[#09090b] text-white">
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={() => navigate(-1)} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium">{tx("资金记录")}</h1>
        <div className="w-10" />
      </div>

      <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-white/5 px-4 py-3">
          {tabs.map(tab => <button key={tab.key} onClick={() => setActiveTab(tab.key)} className={`h-[32px] shrink-0 rounded-full px-4 text-[13px] font-medium transition-all ${activeTab === tab.key ? 'bg-[#6c48f5] text-white shadow-[0_2px_8px_rgba(108,72,245,0.3)]' : 'border border-white/5 bg-[#14141c] text-[#8a8a93] hover:bg-white/5 hover:text-white'}`}>
              {tx(tab.labelKey)}
            </button>)}
      </div>

      <div className="space-y-3 px-4 py-4">
        <AnimatePresence mode="popLayout">
          {loading ? <div className="py-16 text-center text-[#8a8a93]">{tx("加载中...")}</div> : filteredRecords.length === 0 ? <div className="flex flex-col items-center justify-center py-20 text-[#8a8a93]">
              <History size={48} className="mb-4 opacity-20" />
              <p className="text-[14px]">{tx("暂无相关记录")}</p>
            </div> : filteredRecords.map(record => {
          const isTrade = record.type === 'profit' || record.type === 'loss';
          // 人工调账金额带方向（正入负出）；入金补录/活动奖励恒为入账
          const isPositive = record.type === 'deposit' || record.type === 'deposit_makeup' || record.type === 'profit' || record.type === 'activity'
            || (record.type === 'adjust' ? record.amount >= 0 : false);
          const Icon = record.type === 'adjust' ? ArrowLeftRight
            : record.type === 'activity' ? Gift
            : record.type === 'conditional' ? Clock
            : record.type === 'deposit' || record.type === 'deposit_makeup' ? Download
            : record.type === 'withdraw' ? Upload : isPositive ? TrendingUp : TrendingDown;
          const iconClass = record.type === 'adjust'
            ? 'bg-[#6c48f5]/10 text-[#6c48f5]'
            : record.type === 'activity'
              ? 'bg-[#f59e0b]/10 text-[#f59e0b]'
              : record.type === 'conditional' ? 'bg-[#f59e0b]/10 text-[#f59e0b]'
              : record.type === 'deposit' || record.type === 'deposit_makeup' ? 'bg-[#10b981]/10 text-[#10b981]' : record.type === 'withdraw' ? 'bg-[#ef4444]/10 text-[#ef4444]' : isPositive ? 'bg-[#10b981]/10 text-[#10b981]' : 'bg-[#ef4444]/10 text-[#ef4444]';
          const amountText = isTrade
            ? formatAccountAmount(record.profitLoss || 0, { signed: true })
            : record.type === 'adjust' || record.type === 'activity' || record.type === 'conditional'
              ? formatAccountAmount(record.amount, { signed: true })
              : formatAccountAmount(isPositive ? record.amount : -record.amount, { signed: true });
          const amountClass = isTrade ? Number(record.profitLoss || 0) >= 0 ? 'text-[#10b981]' : 'text-[#ef4444]' : record.type === 'adjust' || record.type === 'activity' || record.type === 'conditional' ? record.amount >= 0 ? 'text-[#10b981]' : 'text-[#ef4444]' : isPositive ? 'text-[#10b981]' : 'text-white';
          return <motion.button key={`${record.type}-${record.id}`} type="button" layout initial={{
            opacity: 0,
            y: 10
          }} animate={{
            opacity: 1,
            y: 0
          }} exit={{
            opacity: 0,
            scale: 0.95
          }} transition={{
            duration: 0.2
          }} onClick={() => handleRecordClick(record)} className="group flex w-full items-center gap-3 overflow-hidden rounded-[16px] border border-white/5 bg-[#14141c] p-4 text-start transition-colors hover:bg-[#1a1a24]">
                  <div className={`flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full ${iconClass}`}>
                    <Icon size={20} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-1.5 truncate text-[15px] font-medium text-white/90">
                        <span className="truncate">{record.description}</span>
                        {isTrade && <span className={`shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10px] font-medium ${record.tradeType === 'bull' ? 'bg-[#10b981]/20 text-[#10b981]' : 'bg-[#ef4444]/20 text-[#ef4444]'}`}>{tx("买")}{record.tradeType === 'bull' ? tx("涨") : tx("跌")}
                          </span>}
                      </span>
                      <span className={`shrink-0 font-mono text-[15px] font-bold ${amountClass}`}>
                        {amountText}
                      </span>
                    </div>
                    {record.cardTail && <div className="mb-1 font-mono text-[12px] text-[#8a8a93]">Visa •••• {record.cardTail}</div>}
                    {!record.cardTail && record.subDescription && <div className="mb-1 truncate text-[12px] text-[#8a8a93]">{record.subDescription}</div>}
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-[12px] text-[#8a8a93]">{formatDate(record.time)}</span>
                      <div className="flex items-center gap-2 text-[12px]">
                        {getStatusDisplay(record)}
                        <ChevronRight size={14} className="rtl:rotate-180 text-[#8a8a93] opacity-50 transition-opacity group-hover:opacity-100"  />
                      </div>
                    </div>
                  </div>
                </motion.button>;
        })}
        </AnimatePresence>
      </div>
    </div>;
}

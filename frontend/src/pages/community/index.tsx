import { useState, useEffect, useRef } from 'react';
import { devWarnOnce } from '../../utils/devLog';
import { Crown, Users, Coins, ChevronDown, ChevronUp, Share2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { BottomNav } from '../../components/BottomNav';
import { PageHeader } from '../../components/PageHeader';
import { ShareSheet } from '../../components/ShareSheet';
import { useAuth } from '../../contexts/AuthContext';
import apiClient, { extractData } from '../../utils/api';
import { tx, getCurrentLanguage } from "../../i18n/text";
import { type WeeklyBoardType, type WeeklyBoardItem, type WeeklyStats, type MyWeeklyRanking } from '../../mock/communityData';
import { fetchWeeklyBoards, type WeeklyBoardData } from '../../services/community';

// 人数/奖金统计的未知占位：接口失败时不使用本地演示数据，显示 --
const UNKNOWN_PARTICIPANTS = -1;
const formatParticipants = (num: number) => (num < 0 ? '--' : formatUsd(num));

// 榜单类型：胜率 / 盈利 / 交易金额
const boardTabs: Array<{ key: WeeklyBoardType; labelKey: string }> = [
  { key: 'winRate', labelKey: '交易胜率榜' },
  { key: 'profit', labelKey: '交易盈利榜' },
  { key: 'amount', labelKey: '交易金额榜' },
];

// 免责与合规声明条款
const disclaimerKeys = [
  '数据说明：本榜单所有交易数据均基于平台系统记录，仅用于展示用户的交易活跃度与阶段性成果，绝不构成任何形式的投资建议或收益承诺。',
  '风险提示：二元期权交易包含极高风险，可能导致您迅速损失全部投资本金。历史交易业绩及胜率数据不代表未来收益预期，请在充分了解相关风险并评估自身财务状况后谨慎参与。',
  '反作弊条款：平台严厉禁止任何形式的刷单行为。包括但不限于：利用极低仓位高频刷单、多账户内部对冲、利用赠金恶意套利、使用自动化脚本/EA等。一经发现，平台有权立即取消该账户的上榜资格及奖励发放，并保留冻结账户及追回历史违规所得的权利。',
  '最终解释权：如遇不可抗力或系统异常，本平台对榜单规则及奖励发放保留最终解释权。',
];

// USD 金额格式化（千分位）
const formatUsd = (num: number) => (Number.isFinite(num) ? num : 0).toLocaleString('en-US', { maximumFractionDigits: 0 });

// ISO 3166-1 alpha-2 国家代码 → emoji 国旗（国旗图片加载失败时的兜底展示）
const flagEmoji = (code: string) => {
  const c = code.toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? String.fromCodePoint(...[...c].map(ch => 127397 + ch.charCodeAt(0))) : '';
};

// 统一尺寸的国旗图片（18x18 满幅 object-cover；加载失败时退回 emoji 国旗）
function FlagImage({ src, alt, fallbackEmoji }: { src: string; alt: string; fallbackEmoji?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return fallbackEmoji
      ? <span className="w-[18px] h-[18px] flex items-center justify-center text-[13px] leading-none shrink-0">{fallbackEmoji}</span>
      : null;
  }
  return <img src={src} alt={alt} className="w-[18px] h-[18px] rounded-[4px] object-cover shrink-0" draggable={false} onError={() => setFailed(true)} />;
}

// 国家配置条目（用于国旗映射： nationality(中文国名)/国家代码 → 国旗 logo）
interface CountryFlagInfo {
  countryCode: string;
  countryNameZh: string;
  flagLogo: string | null;
}

// 榜单指标展示文案（盈利带 + 号，胜率带 %，交易金额为美元）
const metricText = (boardType: WeeklyBoardType, item: { winRate: number; profit: number; amount: number }) => {
  if (boardType === 'profit') return `+ $${formatUsd(item.profit)}`;
  if (boardType === 'winRate') return `${item.winRate.toFixed(1)}%`;
  return `$${formatUsd(item.amount)}`;
};

// 榜单分享：他人昵称脱敏（保留前 3 位，如 Anh***），不暴露完整昵称
const maskBoardName = (name: string) => (name.length > 3 ? `${name.slice(0, 3)}***` : name);

// 前三甲领奖台位次（2-1-3）
function PodiumSlot({ item, place, boardType, flag }: {
  item?: WeeklyBoardItem;
  place: 1 | 2 | 3;
  boardType: WeeklyBoardType;
  flag?: React.ReactNode;
}) {
  if (!item) return <div className="flex-1" />;
  const first = place === 1;
  return <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: first ? 0 : 0.1 }} className={`flex flex-col items-center flex-1 ${first ? '' : 'pb-3'}`}>
      <Crown size={first ? 32 : 24} className={`${first ? 'text-[#f59e0b] drop-shadow-[0_0_12px_rgba(245,158,11,0.6)]' : 'text-[#8a8a93] drop-shadow-[0_0_8px_rgba(138,138,147,0.4)]'} relative z-10 -mb-2.5`} fill="currentColor" />
      <div className={`${first ? 'w-[60px] h-[60px] border-2 border-[#f59e0b]/60 bg-[#f59e0b]/10 text-[24px] text-[#f59e0b] shadow-[0_0_20px_rgba(245,158,11,0.2)]' : 'w-[48px] h-[48px] border border-[#8a8a93]/40 bg-[#8a8a93]/10 text-[18px] text-[#8a8a93]'} rounded-full flex items-center justify-center font-bold`}>
        {place}
      </div>
      <span className={`inline-flex items-center gap-1.5 font-semibold mb-1 mt-2 text-white ${first ? 'text-[15px]' : 'text-[13px]'}`}>{flag}{item.username}</span>
      <span className="text-[#10b981] font-bold text-[13px]">{metricText(boardType, item)}</span>
    </motion.div>;
}

export default function CommunityPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [boardType, setBoardType] = useState<WeeklyBoardType>('profit');
  const [rulesOpen, setRulesOpen] = useState(false);
  // 真实账户可用余额（null = 加载中）
  const [realBalance, setRealBalance] = useState<number | null>(null);
  // 我的本周真实账户交易指标（真实账户已平仓订单统计，用于"我的排名"）
  const [myMetrics, setMyMetrics] = useState<MyWeeklyRanking | null>(null);
  // 本周交易榜数据：仅来自后台前端数据配置（接口不可用时显示「暂无榜单数据」空态，不用本地演示榜）
  const [boardData, setBoardData] = useState<WeeklyBoardData | null>(null);
  const [stats, setStats] = useState<WeeklyStats>({ participants: UNKNOWN_PARTICIPANTS, prizePool: 0 });
  // 本周交易榜分享（方案 v2.0 场景 3）：统一分享窗口
  const [showShare, setShowShare] = useState(false);
  // 国旗映射：国家配置的 中文名/国家代码 → 国旗 logo（排行榜用户国籍标识）
  const [countryFlagMap, setCountryFlagMap] = useState<Record<string, CountryFlagInfo>>({});
  // 标题自适应单行：多语言标题长度差异大（如西语/菲律宾语），超宽时逐步缩小字号
  const titleBoxRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const currentLanguage = getCurrentLanguage();
  useEffect(() => {
    const fit = () => {
      const box = titleBoxRef.current;
      const el = titleRef.current;
      if (!box || !el) return;
      el.style.fontSize = '30px';
      let size = 30;
      while (size > 10 && el.scrollWidth > box.clientWidth) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    // 字体异步加载完成后重新校准：避免 fallback 字体测量偏宽导致短标题被误缩
    document.fonts?.ready.then(fit).catch(() => {});
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [currentLanguage]);

  // 拉取国家配置（公开接口，含 flagLogo）：建立 中文名称 与 国家代码 双键映射
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await apiClient.get('/api/config/countries');
        const list: CountryFlagInfo[] = extractData(res) ?? [];
        if (cancelled || !Array.isArray(list)) return;
        const map: Record<string, CountryFlagInfo> = {};
        for (const c of list) {
          if (!c) continue;
          if (c.countryNameZh) map[c.countryNameZh] = c;
          if (c.countryCode) map[c.countryCode.toUpperCase()] = c;
        }
        if (!cancelled) setCountryFlagMap(map);
      } catch (error) {
        devWarnOnce('[community] 获取国家配置失败，国旗回退 emoji:', error);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // 国籍（中文国名或 ISO 代码）→ 国旗节点：优先后台配置的国旗 logo；
  // 未配置时按国家代码直接使用 flagcdn 图片（与配置图片同为 18x18 满幅，视觉尺寸一致），
  // emoji 国旗仅在图片加载失败/无国家代码时兜底
  const flagFor = (nationality?: string | null): React.ReactNode => {
    if (!nationality) return null;
    const conf = countryFlagMap[nationality] ?? countryFlagMap[nationality.toUpperCase()];
    const code = conf?.countryCode ?? (/[a-zA-Z]{2}/.test(nationality) && !/[\u4e00-\u9fa5]/.test(nationality) ? nationality : '');
    const emoji = code ? flagEmoji(code) : '';
    if (conf?.flagLogo) {
      return <FlagImage src={conf.flagLogo} alt={nationality} fallbackEmoji={emoji} />;
    }
    if (/^[A-Za-z]{2}$/.test(code)) {
      return <FlagImage src={`https://flagcdn.com/w40/${code.toLowerCase()}.png`} alt={nationality} fallbackEmoji={emoji} />;
    }
    return emoji ? <span className="w-[18px] h-[18px] flex items-center justify-center text-[13px] leading-none shrink-0">{emoji}</span> : null;
  };

  // 拉取后台榜单配置：按当前日期定位所在周，取「≤ 今天的最新一份日终快照」；
  // 接口失败/无数据时保持空态（「暂无榜单数据」），保持轮询恢复
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      fetchWeeklyBoards().then(data => {
        if (cancelled) return;
        if (!data) return;
        setBoardData(data);
        setStats({ participants: data.participants, prizePool: 0 });
      });
    };
    load();
    const retryTimer = window.setInterval(load, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(retryTimer);
    };
  }, []);

  const items = boardData?.[boardType] ?? [];
  const top1 = items[0];
  const top2 = items[1];
  const top3 = items[2];
  const rest = items.slice(3);

  // 榜单指标取值（盈利 / 胜率 / 交易金额）
  const metricValue = (type: WeeklyBoardType, m: { winRate: number; profit: number; amount: number }) =>
    type === 'profit' ? Number(m.profit) : type === 'winRate' ? Number(m.winRate) : Number(m.amount);

  // 我的本周排名：基于真实账户本周已平仓订单的盈亏/胜率/交易金额，
  // 在当前榜单（后台配置快照）中的位次；榜单未加载或无真实交易数据时不显示排名（未上榜）
  const computeMyRank = (): MyWeeklyRanking => {
    if (!boardData || !myMetrics) {
      return { rank: 999, trades: 0, winRate: 0, profit: 0, amount: 0 };
    }
    const myVal = metricValue(boardType, myMetrics);
    const ahead = items.filter(it => metricValue(boardType, it) > myVal).length;
    return { ...myMetrics, rank: ahead + 1 };
  };
  const myRanking = computeMyRank();

  // 获取真实账户可用余额，用于"我的排名"栏判断是否展示"去入金"
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await apiClient.get('/account/balance', { params: { accountType: 'real' } });
        const d = extractData(res) || {};
        if (!cancelled) setRealBalance(Number(d.availableBalance ?? d.balance ?? 0));
      } catch (error) {
        devWarnOnce(tx("获取账户余额失败:"), error);
        if (!cancelled) setRealBalance(0);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const metricHeader = boardType === 'profit' ? tx("盈利金额") : boardType === 'winRate' ? tx("胜率") : tx("交易金额");

  // 我的排名数据源：真实账户本周已平仓订单统计（仅真实账户，模拟账户不计入）
  // 交易笔数 / 胜率 / 盈利（盈亏合计）/ 交易金额（投资额合计）
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await apiClient.get('/trade/orders', {
          params: { status: 'closed', limit: 100, accountType: 'real' }
        });
        // /trade/orders 响应结构：{ data: Order[] }，data 即订单数组
        const orders: Array<Record<string, unknown>> = extractData<any>(res) ?? [];
        // 本周起始（周一 00:00 本地时区）
        const weekStart = new Date();
        weekStart.setHours(0, 0, 0, 0);
        weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
        const weekOrders = orders.filter(o => {
          const t = o.closeTime ? new Date(String(o.closeTime)).getTime() : 0;
          return t >= weekStart.getTime();
        });
        const trades = weekOrders.length;
        const profit = weekOrders.reduce((s, o) => s + Number(o.profitLoss || 0), 0);
        const amount = weekOrders.reduce((s, o) => s + Number(o.investmentAmount || o.amount || 0), 0);
        const wins = weekOrders.filter(o => Number(o.profitLoss || 0) > 0).length;
        const winRate = trades > 0 ? Number(((wins / trades) * 100).toFixed(1)) : 0;
        if (!cancelled) setMyMetrics({ rank: 0, trades, winRate, profit, amount });
      } catch (error) {
        // 拉取失败：保持 null → "我的排名"显示「本周未上榜」，不使用本地演示排名
        devWarnOnce('获取真实账户交易订单失败:', error);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // 点击"我的排名"栏：未完成开户→开户流程当前节点（草稿自动恢复步骤）
  const handleRankBarClick = () => {
    if (!user?.country) {
      navigate('/account-open');
    }
  };

  // "我的排名"栏右侧内容：未入金或余额为0→去入金；有钱→展示排名
  const myRankRight = () => {
    if (realBalance === null) return null;
    if (realBalance <= 0) return <button onClick={() => navigate('/deposit')} className="bg-[#6c48f5] hover:bg-[#5a3bd9] active:scale-95 transition-all text-white text-[12px] font-medium px-3.5 py-1.5 rounded-full shrink-0">
        {tx("去入金")}
      </button>;
    if (myRanking.rank > 50) return <span className="text-[#8a8a93] text-[13px] shrink-0">{tx("本周未上榜")}</span>;
    return <div className="flex items-center gap-2 shrink-0">
        <span className="text-[13px] text-white">
          {tx("第")}<span className="text-[#f59e0b] font-bold font-mono mx-0.5">{myRanking.rank}</span>{tx("名")}
        </span>
        <span className="text-[13px] font-bold text-[#10b981]">{metricText(boardType, myRanking)}</span>
      </div>;
  };

  return <div className="min-h-screen bg-[#09090b] pb-28">
      {/* Header - Fixed */}
      <PageHeader className="pt-6 pb-4" />

      {/* Content with top padding to account for fixed header */}
      <div className="pt-[92px]">
        {/* 顶部文案与参与情况。结构：标题行独立全宽（插画不再挤压标题空间，超长翻译自动缩字号保持一行）；
            插画与「文案+参与情况」同行右对齐，纵向不侵入标题带，避免长标题尾部被插画遮挡 */}
        <div className="px-6 pt-2 pb-5">
          <div className="flex items-center gap-2 min-w-0">
            {/* 标题盒按内容自适应宽度（不用 flex-1 固定占位）：分享按钮紧跟标题尾部；
                超长语言标题时 flex 压缩标题盒（min-w-0），配合下方 fit() 逐步缩小字号保持单行 */}
            <div ref={titleBoxRef} className="min-w-0 overflow-hidden">
              <h1 ref={titleRef} className="whitespace-nowrap text-[30px] font-bold tracking-tight leading-tight text-white">{tx("本周交易榜")}</h1>
            </div>
            {/* 标题右侧分享入口（方案 v2.0 场景 3） */}
            <button onClick={() => setShowShare(true)} aria-label={tx("分享")} className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/5 text-[#8a8a93] transition-colors hover:bg-white/10 hover:text-white active:scale-95">
              <Share2 size={15} />
            </button>
          </div>
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[14px] text-[#8a8a93] mt-1.5">
                {tx("瓜分")}
                <span className="text-[#f59e0b] font-bold mx-1">3000 USD</span>
                {tx("现金奖池")}
              </p>
              <div className="flex flex-col items-start gap-1.5 mt-3 text-[#8a8a93] text-[13px]">
                <div className="flex items-center gap-1.5">
                  <Users size={14} />
                  <span>{tx("人数")}</span>
                  <span className="text-white font-medium">{formatParticipants(stats.participants)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Coins size={14} />
                  <span>{tx("奖金")}</span>
                  <span className="text-[#f59e0b] font-medium">3000 USD</span>
                </div>
              </div>
            </div>
            <img src="/images/community-hero.webp" alt="" className="w-[142px] h-[122px] object-contain shrink-0 self-end -mb-2 me-2 drop-shadow-[0_8px_20px_rgba(245,158,11,0.25)]" draggable={false} />
          </div>
        </div>

        {/* 榜单类型切换 */}
        <div className="px-4 flex gap-2.5 mb-6">
          {boardTabs.map(tab => <button key={tab.key} onClick={() => setBoardType(tab.key)} className={`flex-1 py-2.5 rounded-[16px] text-[13px] font-medium transition-all duration-300 ${boardType === tab.key ? 'bg-[#6c48f5] text-white shadow-[0_4px_10px_rgba(108,72,245,0.3)]' : 'bg-[#1a1a24] text-[#8a8a93] hover:text-white'}`}>
              {tx(tab.labelKey)}
            </button>)}
        </div>

        {/* 前三甲（2-1-3） */}
        <div className="flex items-end justify-center gap-3 mb-6 px-4">
          <PodiumSlot item={top2} place={2} boardType={boardType} flag={flagFor(top2?.nationality)} />
          <PodiumSlot item={top1} place={1} boardType={boardType} flag={flagFor(top1?.nationality)} />
          <PodiumSlot item={top3} place={3} boardType={boardType} flag={flagFor(top3?.nationality)} />
        </div>

        {/* 榜单列表（第 4-50 名） */}
        <div className="px-4">
          {/* 表头 */}
          <div className="flex items-center bg-[#1a1a24] rounded-[14px] px-4 py-2.5 text-[12px] text-[#8a8a93] font-medium mb-2">
            <div className="w-8 shrink-0">#</div>
            <div className="min-w-0 flex-1">{tx("用户")}</div>
            <div className="w-12 shrink-0 text-center">{tx("笔数")}</div>
            <div className="w-[88px] shrink-0 text-end">{metricHeader}</div>
          </div>
          {/* 数据行：接口失败/无数据时显示空态，不回退本地演示榜单 */}
          <div className="flex flex-col gap-2">
            {rest.map((item, idx) => <motion.div key={item.rank} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(0.15 + idx * 0.02, 0.6) }} className="flex items-center bg-[#14141c] border border-white/5 rounded-[14px] px-4 py-3.5 hover:border-white/15 transition-colors">
                <div className="w-8 shrink-0 text-[14px] font-bold text-white/80">{item.rank}</div>
                <div className="min-w-0 flex-1 truncate text-[14px] font-medium text-white flex items-center gap-1.5">{flagFor(item.nationality)}<span className="truncate">{item.username}</span></div>
                <div className="w-12 shrink-0 text-center text-[13px] text-[#8a8a93]">{item.trades}</div>
                <div className="w-[88px] shrink-0 text-end text-[13px] font-bold text-[#10b981] truncate">{metricText(boardType, item)}</div>
              </motion.div>)}
            {items.length === 0 && <div className="py-10 text-center text-[#8a8a93] text-[13px]">{tx("暂无榜单数据")}</div>}
          </div>
        </div>

        {/* 免责与合规声明（默认收起） */}
        <div className="px-4 mt-6">
          <div className="bg-[#14141c] border border-white/5 rounded-[16px] overflow-hidden">
            <button onClick={() => setRulesOpen(!rulesOpen)} className="w-full flex items-center justify-between px-4 py-3.5 cursor-pointer">
              <span className="text-[13px] font-medium text-[#8a8a93]">{tx("免责与合规声明")}</span>
              {rulesOpen ? <ChevronUp size={14} className="text-[#8a8a93]" /> : <ChevronDown size={14} className="text-[#8a8a93]" />}
            </button>
            {rulesOpen && <div className="px-4 pb-4 flex flex-col gap-2.5">
                {disclaimerKeys.map((key, idx) => <p key={idx} className="text-[11px] leading-[1.8] text-[#8a8a93]/85">
                    <span className="text-white/60 me-1">{idx + 1}.</span>
                    {tx(key)}
                  </p>)}
              </div>}
          </div>
        </div>

        {/* 底部留白：避免被"我的排名"栏与底部导航遮挡 */}
        <div className="h-24" />
      </div>

      {/* 我的排名栏（固定在底部导航上方）：整栏可点击，按用户状态跳转注册/开户流程 */}
      <div className="fixed start-4 end-4 bottom-[124px] z-40">
        <div onClick={handleRankBarClick} className="bg-[#14141c]/95 backdrop-blur-xl border border-white/10 rounded-full ps-2.5 pe-3 py-2 flex items-center justify-between gap-3 shadow-[0_8px_24px_rgba(0,0,0,0.5)] cursor-pointer">
          <div className="flex items-center gap-2.5 min-w-0">
            {user?.avatar ? <img src={user.avatar} alt="" className="w-9 h-9 rounded-full object-cover shrink-0" /> : <div className="w-9 h-9 rounded-full bg-gradient-to-b from-[#6c48f5] to-[#8c6bff] flex items-center justify-center shrink-0 text-[13px] font-bold text-white">
                {(user?.nickname || tx("我")).charAt(0)}
              </div>}
            <span className="text-[14px] font-medium text-white truncate flex items-center gap-1.5">{flagFor(user?.country)}<span className="truncate">{user?.nickname || '***'}</span></span>
          </div>
          {myRankRight()}
        </div>
      </div>

      <BottomNav />

      {/* 统一分享窗口（场景：本周交易榜） */}
      <ShareSheet
        open={showShare}
        onClose={() => setShowShare(false)}
        scene="rank"
        headerText={tx("邀你一起交易赚钱")}
        title={tx("本周真实交易榜")}
        subtitle={tx("邀请你一起 瓜分3000美元现金奖励")}
        footnote={tx("榜单每周一刷新，数据真实可查")}
        hookText={tx("本周榜单虚位以待，来和我同台比拼")}
        shareText={(code, link) => `${tx("JPMTrading 本周交易榜出炉，榜首")}${top1 ? ` ${metricText(boardType, top1)}` : ''}${tx("！我本周排名第")}${myRanking.rank > 50 ? tx("未上榜") : myRanking.rank}${tx("。每周一开新榜，来和我同台 → ")}${link}${tx("（邀请码：")}${code}${tx("）")}`}
        fileName={tx('JPMTrading-本周交易榜')}
      >
        {/* 核心视觉区：社区榜插画（居中展示） */}
        <div className="mt-3 flex justify-center">
          <img src="/images/community-hero.webp" alt="" crossOrigin="anonymous" className="h-[130px] w-auto object-contain" draggable={false} />
        </div>
      </ShareSheet>
    </div>;
}

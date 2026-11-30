import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { devWarnOnce } from '../../utils/devLog';
import { fetchChallengeRuntime } from '../../mock/challengeData';
import { MarketItem } from './MarketItem';
import { BottomNav } from '../../components/BottomNav';
import { PageHeader } from '../../components/PageHeader';
import { ProductLogo } from '../../components/ProductLogo';
import { HeaderActions } from '../../components/HeaderActions';
import { useNavigate } from 'react-router-dom';
import { useAccount } from '../../contexts/AccountContext';
import apiClient, { extractData } from '../../utils/api';
import { tx } from "../../i18n/text";
import { getLocalizedProductName, type ProductInfo } from '../trading/productInfo';
import { fetchHolidays, isSymbolOnHoliday, type Holiday } from '../../services/tradingConfig';
import { readApiCache, writeApiCache } from '../../hooks/useApiQuery';

// Banner 主标题：单行不换行（whitespace-nowrap），文案过长（多语言长度差异大，如越南语
// 「Chương trình cho người mới」）时自动缩小字号适配可用宽度，最低 14px 保底可读。
function AutoFitHeading({ text, maxFontSize = 28, minFontSize = 14 }: { text: string; maxFontSize?: number; minFontSize?: number }) {
  const ref = useRef<HTMLHeadingElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // 可用宽度 = Banner 右边界 - 标题左边界 - 右侧堆叠币种插画区（约 150px 可见区）
    const fit = () => {
      const banner = el.closest('button');
      if (!banner) return;
      const bannerRect = banner.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const available = Math.max(bannerRect.width - (elRect.left - bannerRect.left) - 150, 120);
      let size = maxFontSize;
      el.style.fontSize = `${size}px`;
      while (size > minFontSize && el.scrollWidth > available) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    // 字体异步加载完成后文本宽度可能变化，重新适配一次
    document.fonts?.ready.then(fit).catch(() => {});
  }, [text, maxFontSize, minFontSize]);
  return (
    <h2
      ref={ref}
      className="w-fit whitespace-nowrap text-white font-bold tracking-[-0.39px] text-start"
      style={{ fontSize: maxFontSize, lineHeight: 1.5 }}
    >
      {text}
    </h2>
  );
}
interface Market {
  code: string;
  symbol: string;
  name: string;
  nameCn: string;
  nameVn?: string;
  price: string;
  change: number;
  changePercent: string;
  buy_price?: number;
  sale_price?: number;
  priceNum: number;
  changeValue: number;
  series?: number[];
  decimals?: number;
}

type CategoryKey = 'index' | 'stock' | 'commodity' | 'crypto' | 'forex';

const categoryOptions: Array<{ key: CategoryKey; labelKey: string; apiType: string }> = [
  { key: 'index', labelKey: '指数', apiType: '指数' },
  { key: 'stock', labelKey: '股票', apiType: '股票' },
  { key: 'commodity', labelKey: '商品', apiType: '商品' },
  { key: 'crypto', labelKey: '数字货币', apiType: 'Crypto' },
  { key: 'forex', labelKey: '外汇', apiType: '外汇' },
];

function formatChangePercent(value: number) {
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

// 模块级导出：登录成功后的行情首屏预取（services/warmup）复用同一映射写入缓存，
// 保证预取数据与页面自取数据的缓存契约一致（P1-2）
export function mapQuoteToMarket(quote: any): Market {
  return {
    code: quote.code,
    symbol: quote.code,
    name: getLocalizedProductName(quote as ProductInfo, quote.code),
    nameCn: quote.nameCn,
    nameVn: quote.nameVn,
    price: Number(quote.price).toFixed(quote.decimals ?? 2),
    priceNum: Number(quote.price),
    change: quote.change,
    changeValue: Number(quote.change),
    changePercent: formatChangePercent(Number(quote.changePercent)),
    buy_price: quote.bidPrice,
    sale_price: quote.askPrice,
    series: quote.series,
    decimals: quote.decimals
  };
}

export default function MarketPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<CategoryKey>('crypto');
  const {
    accountType
  } = useAccount();
  const [markets, setMarkets] = useState<Market[]>(() => readApiCache<Market[]>(`market:quotes:${activeTab}`) ?? []);
  const [loading, setLoading] = useState(() => !readApiCache<Market[]>(`market:quotes:${activeTab}`));
  // 交易日历（节假日）：来自后台行情管理模块，接口不可用时空列表
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  // 交易进阶挑战入口：新手任务完成后 Banner 替换为挑战入口（接口不可用时不替换）
  const [challengeUnlocked, setChallengeUnlocked] = useState(false);
  const [challengePool, setChallengePool] = useState(600);
  useEffect(() => {
    let cancelled = false;
    void fetchChallengeRuntime().then(data => {
      if (data && !cancelled && data.enabled && data.unlocked) {
        setChallengeUnlocked(true);
        setChallengePool(data.rewardPool);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const activeCategory = categoryOptions.find(category => category.key === activeTab) ?? categoryOptions[0];

  // 品种是否处于不可交易状态：节假日休市（列表只展示服务端在售品种）
  const isMarketClosed = (code: string) => {
    return isSymbolOnHoliday(holidays, code);
  };

  // 获取产品列表（页面加载或切换分类时全量获取；5s 轮询为静默刷新，不置 loading、失败保留现有数据，避免列表周期性闪烁）
  useEffect(() => {
    let cancelled = false;
    const fetchMarkets = async (silent: boolean) => {
      const quotesCacheKey = `market:quotes:${activeCategory.key}`;
      if (!silent) {
        // 命中缓存：先渲染上次数据（不显示「加载中」），仍继续发请求后台刷新
        const cachedMarkets = readApiCache<Market[]>(quotesCacheKey);
        if (cachedMarkets) {
          setMarkets(cachedMarkets);
          setLoading(false);
        } else {
          setLoading(true);
        }
      }
      try {
        // 使用新的产品行情 API，按类型筛选
        const response = await apiClient.get('/api/products/quotes', {
          params: {
            type: activeCategory.apiType
          }
        });
        let quotesData = extractData(response) || [];

        // 确保是数组
        if (!Array.isArray(quotesData)) {
          devWarnOnce(tx("行情数据不是数组:"), quotesData);
          quotesData = [];
        }
        if (!cancelled) {
          const mappedMarkets = quotesData.map(mapQuoteToMarket);
          setMarkets(mappedMarkets);
          writeApiCache(quotesCacheKey, mappedMarkets);
        }
      } catch (error) {
        devWarnOnce(tx("获取市场数据失败:"), error);
        // 首次加载失败：如实显示「暂无报价」占位并保持轮询恢复；静默轮询失败时保留现有数据，避免闪烁；
        // 非静默但有缓存时同样保留缓存数据，避免清空后白屏
        if (!cancelled && !silent) {
          setMarkets(readApiCache<Market[]>(quotesCacheKey) ?? []);
        }
      } finally {
        if (!cancelled && !silent) {
          setLoading(false);
        }
      }
    };
    fetchMarkets(false);
    // 保持轮询恢复：接口失败时占位，恢复后自动更新
    const retryTimer = setInterval(() => {
      fetchMarkets(true);
    }, 5000);
    return () => {
      cancelled = true;
      clearInterval(retryTimer);
    };
  }, [activeCategory.apiType]);

  // 加载交易日历（节假日）
  useEffect(() => {
    fetchHolidays().then(setHolidays);
  }, []);

  const promoCoins = [{
    name: 'Chainlink',
    symbol: 'LINK',
    className: 'start-[31px] top-0 bg-[rgba(45,49,86,0.4)]'
  }, {
    name: 'Bitcoin',
    symbol: 'BTC',
    className: 'start-[11px] top-[34px] bg-[rgba(45,49,86,0.6)]'
  }, {
    name: 'Ethereum',
    symbol: 'ETH',
    className: 'start-[-8px] top-[67px] bg-gradient-to-r from-[rgba(108,72,245,0.86)] to-[rgba(67,38,184,0.86)] shadow-[0px_8px_32px_0px_rgba(108,72,245,0.3)]'
  }];
  return <div className="min-h-screen bg-[#0a0a0c] pb-28 relative">
      {/* Header - Fixed */}
      <PageHeader accountType={accountType} className="pt-6 pb-4" rightSlot={<HeaderActions />} />

      {/* Content with top padding to account for fixed header */}
      <div className="pt-[92px]">
        {/* Title */}
        <div className="px-6 pb-4">
          <h1 className="text-white text-[30px] font-semibold leading-[36px] tracking-[0.4px]">{tx("你好 交易者~")}</h1>
        </div>

        {/* Banner */}
        <div className="px-6 pb-6">
        <button onClick={() => navigate(challengeUnlocked ? '/challenge' : '/newbie-tasks')} className="relative overflow-hidden h-[156px] w-full rounded-[32px] border border-white/5 shadow-[0px_25px_50px_-12px_rgba(0,0,0,0.25)] transition-transform duration-200 hover:scale-[1.02]">
          {/* Background with gradient */}
          <div className="absolute inset-0 bg-[#0f0f1a]">
            <img src="/market-promo-bg.webp" alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
            {/* Decorative blur */}
            <div className="absolute start-[120px] top-[2px] w-[256px] h-[152px] bg-[#6c48f5] opacity-40 rounded-full blur-[100px]" />
          </div>

          {/* Content */}
          <div className="absolute start-[14px] top-6 bottom-6 flex flex-col justify-between z-10">
            <div className="flex flex-col gap-1">
          <p className="text-[#99a1af] text-[12px] leading-[16px] text-start">{challengeUnlocked ? tx("完成周/月挑战，每月最高可得{{amount}}USD赠金", { amount: challengePool }) : tx("完成以下新手任务，解锁 500 USD 现金")}</p>
         <AutoFitHeading text={challengeUnlocked ? tx("交易进阶挑战") : tx("新手启航计划")} />
            </div>
            <div className="bg-white rounded-[20px] px-6 py-2 shadow-[0px_0px_20px_0px_rgba(255,255,255,0.3)] inline-flex self-start">
              <span className="text-black text-[12px] font-semibold leading-[16px]">{tx("立即参与")}</span>
            </div>
          </div>

          <div className="absolute end-[-35px] top-8 h-[137px] w-[180px] sm:end-[-18px]">
            {promoCoins.map(coin => <div key={coin.symbol} className={`absolute flex h-[46px] w-[180px] items-center gap-2 rounded-[16px] border border-white/10 px-3 py-1 shadow-[0px_10px_15px_0px_rgba(0,0,0,0.12)] ${coin.className}`}>
                <span className="h-6 w-6 shrink-0 overflow-hidden rounded-full bg-white/10">
                  {/* 品种 Logo：读取后台配置的品种 Logo，未配置显示首字母（静态 /logo 资源已下线） */}
                  <ProductLogo code={coin.symbol} name={coin.name} />
                </span>
                <span className="text-[12px] font-semibold leading-4 text-white">
                  {coin.name}
                </span>
              </div>)}
          </div>
        </button>
      </div>

        {/* Categories */}
        <div className="px-6 pb-4">
        <div className="flex gap-1 overflow-x-auto scrollbar-hide pb-1">
          {categoryOptions.map(category => <button key={category.key} onClick={() => setActiveTab(category.key)} className={`flex shrink-0 items-center justify-center rounded-[20px] px-2.5 py-2 transition-all duration-200 ${activeTab === category.key ? 'bg-[#1a1a24] text-white border border-white/10 shadow-[0px_4px_10px_0px_rgba(0,0,0,0.2)]' : 'bg-transparent text-[#6a7282] border border-transparent hover:text-white'}`}>
              <span className="text-[13px] font-medium whitespace-nowrap">
                {tx(category.labelKey)}
              </span>
            </button>)}
        </div>
      </div>

        {/* Market List */}
        <div className="px-6 pt-2 pb-4 space-y-3">
        {loading ? <div className="text-center py-12 text-[#8a8a93]">{tx("加载中...")}</div> : markets.length === 0 ? <div className="text-center py-12 text-[#8a8a93]">{tx("行情暂不可用，请稍后重试")}</div> : markets.map((market, index) => <MarketItem key={market.code} {...market} sparkline={market.series} closed={isMarketClosed(market.code)} onClick={() => navigate(`/trading?stock=${market.code}`)} />)}
        </div>
      </div>

      <BottomNav />
    </div>;
}

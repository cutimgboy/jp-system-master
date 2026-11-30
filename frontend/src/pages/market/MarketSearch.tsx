import { useEffect, useMemo, useState } from 'react';
import { devWarnOnce } from '../../utils/devLog';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiClient, extractData } from '../../utils/api';
import { tx } from '../../i18n/text';
import { formatPrice } from '../../mock/marketData';
import { getLocalizedProductName, type ProductInfo } from '../trading/productInfo';
import { ProductLogo } from '../../components/ProductLogo';

interface SearchProduct {
  code: string;
  name: string;
  nameCn: string;
  nameEn: string;
  priceNum: number;
  changePercent: number;
}

const HISTORY_KEY = 'marketSearchHistory';
const HISTORY_LIMIT = 8;

const formatChangePercent = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;

const toSearchProduct = (quote: any): SearchProduct => ({
  code: quote.code,
  name: getLocalizedProductName(quote as ProductInfo, quote.code),
  nameCn: quote.nameCn || '',
  nameEn: quote.nameEn || '',
  priceNum: Number(quote.price),
  changePercent: Number(quote.changePercent)
});

function ProductRow({ product, onSelect }: {
  product: SearchProduct;
  onSelect: (code: string) => void;
}) {
  const isUp = product.changePercent >= 0;
  return (
    <button
      onClick={() => onSelect(product.code)}
      className="w-full flex items-center py-3 text-start border-b border-white/5 last:border-none hover:bg-white/[0.02] transition-colors"
    >
      <div className="flex-1 flex items-center gap-2.5 min-w-0">
        <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 bg-white/5 flex items-center justify-center">
          <ProductLogo code={product.code} name={product.name} />
        </div>
        <div className="min-w-0">
          <p className="text-white text-[14px] font-medium leading-[18px] truncate">{product.name}</p>
          <p className="text-[#6a7282] text-[11px] leading-[15px] truncate">{product.code}</p>
        </div>
      </div>
      <span className="w-[76px] text-end shrink-0 text-white text-[14px] font-semibold whitespace-nowrap">
        {formatPrice(product.priceNum)}
      </span>
      <span className={`w-[76px] text-end shrink-0 text-[13px] font-medium whitespace-nowrap ${isUp ? 'text-[#ef4444]' : 'text-[#10b981]'}`}>
        {formatChangePercent(product.changePercent)}
      </span>
    </button>
  );
}

interface MarketSearchProps {
  open: boolean;
  onClose: () => void;
}

export function MarketSearch({ open, onClose }: MarketSearchProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<SearchProduct[]>([]);
  // 后台配置的热门品种代码（按展示顺序）；null 表示未配置，回退默认榜单
  const [hotCodes, setHotCodes] = useState<string[] | null>(null);
  const [history, setHistory] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, HISTORY_LIMIT) : [];
    } catch {
      return [];
    }
  });

  // 打开时加载产品数据并重置搜索词
  useEffect(() => {
    if (!open) {
      return;
    }
    setQuery('');
    let cancelled = false;
    const load = async () => {
      let list: SearchProduct[] = [];
      let hotCodes: string[] | null = null;
      try {
        const [quotesResponse, hotResponse] = await Promise.all([
          apiClient.get('/api/products/quotes'),
          // 后台「热门交易配置」的品种与排序（无配置/失败时回退按涨跌幅排序）
          apiClient.get('/api/products/hot-trades').catch(() => null),
        ]);
        const quotes = extractData(quotesResponse) || [];
        if (Array.isArray(quotes) && quotes.length > 0) {
          list = quotes.map(toSearchProduct);
        }
        if (hotResponse) {
          const hot = extractData<Array<{ code: string }>>(hotResponse);
          if (Array.isArray(hot) && hot.length > 0) {
            hotCodes = hot.map(item => item.code);
          }
        }
      } catch (error) {
        devWarnOnce(tx("获取市场数据失败:"), error);
      }
      // 行情不可用：列表为空并显示「暂无报价」占位，不回退本地模拟行情
      if (!cancelled) {
        setProducts(list);
        setHotCodes(hotCodes);
      }
    };
    load();
    // 保持轮询恢复：搜索面板打开期间每 5 秒重试一次，行情恢复后自动更新
    const retryTimer = window.setInterval(() => {
      load();
    }, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(retryTimer);
    };
  }, [open]);

  const persistHistory = (next: string[]) => {
    setHistory(next);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Storage can be unavailable in restricted browser contexts.
    }
  };

  const handleSelect = (code: string) => {
    persistHistory([code, ...history.filter(item => item !== code)].slice(0, HISTORY_LIMIT));
    onClose();
    navigate(`/trading?stock=${code}`);
  };

  const clearHistory = () => persistHistory([]);

  const keyword = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (!keyword) {
      return [];
    }
    return products.filter(product =>
      product.code.toLowerCase().includes(keyword)
      || product.name.toLowerCase().includes(keyword)
      || product.nameCn.toLowerCase().includes(keyword)
      || product.nameEn.toLowerCase().includes(keyword)
    );
  }, [keyword, products]);

  // 热门交易榜：优先使用后台「热门交易配置」的品种与顺序；未配置时按涨跌幅绝对值排序取前 8
  const hotProducts = useMemo(() => {
    if (hotCodes && hotCodes.length > 0) {
      const byCode = new Map(products.map(product => [product.code, product]));
      const matched = hotCodes
        .map(code => byCode.get(code))
        .filter((product): product is SearchProduct => Boolean(product));
      if (matched.length > 0) {
        return matched.slice(0, 8);
      }
    }
    return [...products].sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent)).slice(0, 8);
  }, [products, hotCodes]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[70] bg-[#0a0a0c] flex flex-col"
        >
          {/* 顶部搜索栏 */}
          <div className="px-6 pt-6 pb-4 flex items-center gap-3 shrink-0">
            <div className="flex-1 flex items-center gap-2 h-[42px] rounded-[14px] bg-[#14141c] border border-white/5 px-3.5 focus-within:border-[#6c48f5]/50 transition-colors">
              <Search size={16} className="text-[#6a7282] shrink-0" />
              <input
                autoFocus
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder={tx("请输入代码或名称")}
                className="flex-1 min-w-0 bg-transparent outline-none border-none text-white text-[14px] placeholder:text-[#6a7282]"
              />
            </div>
            <button
              onClick={onClose}
              className="shrink-0 text-white text-[15px] font-medium hover:text-white/80 transition-colors"
            >
              {tx("取消")}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 pb-10">
            {/* 搜索历史 */}
            {!keyword && history.length > 0 && (
              <div className="mb-6">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-white text-[15px] font-semibold">{tx("搜索历史")}</h3>
                  <button
                    onClick={clearHistory}
                    className="p-1 -m-1 text-[#6a7282] hover:text-white transition-colors"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {history.map(code => (
                    <button
                      key={code}
                      onClick={() => handleSelect(code)}
                      className="h-[34px] px-4 rounded-[10px] bg-[#14141c] border border-white/5 text-[13px] text-white/90 hover:bg-[#1a1a24] transition-colors"
                    >
                      {code}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {keyword ? (
              /* 搜索结果 */
              <div className="bg-[#14141c] rounded-[20px] border border-white/5 px-4 py-1">
                {results.map(product => <ProductRow key={product.code} product={product} onSelect={handleSelect} />)}
                {results.length === 0 && (
                  <div className="py-10 text-center text-[#8a8a93] text-[13px]">{tx("暂无搜索结果")}</div>
                )}
              </div>
            ) : (
              /* 热门交易榜 */
              <div>
                <h3 className="text-white text-[15px] font-semibold mb-3">{tx("热门交易榜")}</h3>
                <div className="bg-[#14141c] rounded-[20px] border border-white/5 px-4 py-1">
                  <div className="flex items-center py-2.5 text-[11px] text-[#6a7282] border-b border-white/5">
                    <span className="flex-1 min-w-0">{tx("名称/代码")}</span>
                    <span className="w-[76px] text-end shrink-0">{tx("最新价")}</span>
                    <span className="w-[76px] text-end shrink-0">{tx("今日涨幅")}</span>
                  </div>
                  {hotProducts.map(product => <ProductRow key={product.code} product={product} onSelect={handleSelect} />)}
                  {hotProducts.length === 0 && (
                    <div className="py-10 text-center text-[#8a8a93] text-[13px]">{tx("暂无报价")}</div>
                  )}
                </div>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

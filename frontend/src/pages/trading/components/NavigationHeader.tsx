import { useState, useEffect, useRef } from 'react';
import { devWarnOnce } from '../../../utils/devLog';
import api, { extractData } from '../../../utils/api';
import { ProductLogo } from '../../../components/ProductLogo';
import { tx } from "../../../i18n/text";
interface NavigationHeaderProps {
  selectedStock: string;
  onStockChange: (stockCode: string) => void;
  onProductsChange?: (products: Product[]) => void;
}
export interface Product {
  code: string;
  tradeCode: string;
  nameCn: string;
  name?: string;
  nameEn?: string;
  type: string;
  descriptionCn?: string;
  descriptionVn?: string;
  price?: number;
  change?: number;
  changePercent?: number;
}
export function NavigationHeader({
  selectedStock,
  onStockChange,
  onProductsChange
}: NavigationHeaderProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const selectedButtonRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  // 检查滚动位置，更新左右箭头状态
  const checkScrollPosition = () => {
    if (scrollContainerRef.current) {
      const {
        scrollLeft,
        scrollWidth,
        clientWidth
      } = scrollContainerRef.current;
      setCanScrollLeft(scrollLeft > 0);
      setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 1);
    }
  };

  // 获取所有产品列表
  useEffect(() => {
    const applyProducts = (productList: Product[]) => {
      setProducts(productList);
      onProductsChange?.(productList);

      // 如果当前选中的股票是默认值且产品列表不为空，自动选择第一个产品
      if (productList.length > 0 && (selectedStock === 'AAPL.US' || !productList.find((p: Product) => p.code === selectedStock))) {
        onStockChange(productList[0].code);
      }
    };
    // 拉取产品行情列表：首次加载失败或为空时显示「暂无报价」占位并保持轮询直至恢复；
    // 5s 轮询为静默刷新（不置 loading、失败/为空保留现有列表），避免品种条周期性被替换成占位文案
    const fetchProducts = async (silent = false) => {
      try {
        if (!silent) setLoading(true);
        const response = await api.get('/api/products/quotes');
        let quotesData = extractData(response) || [];

        // 确保是数组
        if (!Array.isArray(quotesData)) {
          devWarnOnce(tx("产品列表不是数组:"), quotesData);
          quotesData = [];
        }
        if (quotesData.length === 0) {
          if (!silent) {
            setProducts([]);
            onProductsChange?.([]);
          }
          return;
        }
        applyProducts(quotesData);
      } catch (error) {
        devWarnOnce(tx("获取产品列表失败:"), error);
        if (!silent) {
          setProducts([]);
          onProductsChange?.([]);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    };
    fetchProducts();
    // 保持轮询恢复：接口失败/为空时显示占位，恢复后自动更新
    const retryTimer = window.setInterval(() => {
      fetchProducts(true);
    }, 5000);
    return () => window.clearInterval(retryTimer);
  }, []);

  // 监听产品列表变化，初始化滚动状态
  useEffect(() => {
    if (products.length > 0) {
      // 延迟检查，确保DOM已渲染
      setTimeout(checkScrollPosition, 100);
    }
  }, [products]);

  // 当选中的股票或品种代码序列变化时，自动滚动到可见范围；
  // 纯价格刷新（轮询产生新数组但代码序列不变）不触发滚动，避免品种条每 5s 被平滑拉回选中位置
  const prevCodesRef = useRef('');
  const prevSelectedRef = useRef('');
  useEffect(() => {
    const codes = products.map(product => product.code).join(',');
    const codesChanged = codes !== prevCodesRef.current;
    const selectedChanged = selectedStock !== prevSelectedRef.current;
    prevCodesRef.current = codes;
    prevSelectedRef.current = selectedStock;
    if (!codesChanged && !selectedChanged) return;
    const timer = setTimeout(() => {
      if (selectedButtonRef.current && scrollContainerRef.current && products.length > 0) {
        const button = selectedButtonRef.current;
        const container = scrollContainerRef.current;
        const buttonLeft = button.offsetLeft;
        const buttonWidth = button.offsetWidth;
        const containerWidth = container.offsetWidth;
        const targetScrollLeft = buttonLeft - containerWidth / 2 + buttonWidth / 2;
        container.scrollTo({
          left: targetScrollLeft,
          behavior: 'smooth'
        });
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [selectedStock, products]);

  // 向左滚动
  const scrollLeft = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({
        left: -200,
        behavior: 'smooth'
      });
      // 滚动后检查位置
      setTimeout(checkScrollPosition, 300);
    }
  };

  // 向右滚动
  const scrollRight = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({
        left: 200,
        behavior: 'smooth'
      });
      // 滚动后检查位置
      setTimeout(checkScrollPosition, 300);
    }
  };
  return <div className="bg-[#09090b] pt-6 px-4">
      {/* 产品列表 */}
      <div className="flex items-center justify-between gap-4">
        <button onClick={scrollLeft} className={`w-8 h-8 rounded-full bg-[#1a1a24] flex items-center justify-center shrink-0 transition-colors shadow-sm ${canScrollLeft && !loading ? 'text-[#8a8a93] hover:bg-[#2a2a36] cursor-pointer' : 'text-[#4a4a53] cursor-not-allowed opacity-50'}`} disabled={loading || !canScrollLeft}>
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        <div ref={scrollContainerRef} className="flex-1 overflow-x-auto scrollbar-hide py-2" onScroll={checkScrollPosition}>
          <div className="flex justify-start gap-4">
            {loading ? <div className="text-[#8a8a93] text-sm">{tx("加载中...")}</div> : products.length === 0 ? <div className="text-[#8a8a93] text-sm">{tx("暂无报价")}</div> : products.map(product => {
            const isActive = selectedStock === product.code;
            return <div key={product.code} ref={selectedStock === product.code ? selectedButtonRef : null} onClick={() => onStockChange(product.code)} className="relative flex items-center justify-center cursor-pointer transition-all duration-300 shrink-0">
                    {isActive && <div className="absolute inset-0 bg-white/20 blur-[10px] rounded-full" />}
                    <div className={`w-[36px] h-[36px] rounded-full flex items-center justify-center shrink-0 shadow-[0px_4px_10px_rgba(0,0,0,0.2)] border-2 transition-all duration-300 bg-gradient-to-br from-[#6c48f5] to-[#8c6bff] overflow-hidden ${isActive ? 'border-white scale-110' : 'border-transparent opacity-60 hover:opacity-100 hover:scale-105'}`}>
                      {/* 品种 Logo：读取后台配置的品种 Logo，未配置显示首字母（静态 /logo 资源已下线） */}
                      <ProductLogo code={product.code} name={product.code} />
                    </div>
                  </div>;
          })}
          </div>
        </div>

        <button onClick={scrollRight} className={`w-8 h-8 rounded-full bg-[#1a1a24] flex items-center justify-center shrink-0 transition-colors shadow-sm ${canScrollRight && !loading ? 'text-[#8a8a93] hover:bg-[#2a2a36] cursor-pointer' : 'text-[#4a4a53] cursor-not-allowed opacity-50'}`} disabled={loading || !canScrollRight}>
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>
    </div>;
}

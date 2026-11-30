'use client';

import { basePath } from '@/lib/base-path';
import { useEffect, useMemo, useState } from 'react';
import {
  MARKET_CATEGORIES,
  getCategory,
  spark,
  type MarketCategory,
  type MarketInstrument,
} from '@/data/markets';
// 类型与纯函数（多语言选取/字段合并）抽到服务端可引用的共享模块，此处 re-export 保持原引用路径可用
import { keepExtras, type BackendProduct, type BackendQuote } from '@/lib/instrument';

export type { BackendProduct, BackendQuote } from '@/lib/instrument';
export {
  localizedDescription,
  localizedInstrumentName,
  localizedFaqList,
  localizedTdk,
  backendLangKey,
} from '@/lib/instrument';

// 后台品种接口（经 next.config.ts rewrites 同源代理到 JP-system 后台）：
// - GET /backend/products        品种目录：code / logo / 名称 / 类型 / 启停
// - GET /backend/products/quotes 实时行情：买卖价、涨跌、高低开收、成交量
// 后台不可用或接口失败时，静默回退到本地 mock（@/data/markets）。
const PRODUCTS_API = `${basePath}/backend/products`;
const QUOTES_API = `${basePath}/backend/products/quotes`;
/** 行情轮询间隔（毫秒） */
const QUOTE_POLL_INTERVAL = 10_000;

// —— 模块级共享缓存：同一页面的多个消费组件（统计条/网格/行情表）共用一次网络请求 ——

let productsPromise: Promise<BackendProduct[] | null> | null = null;
function fetchProducts(): Promise<BackendProduct[] | null> {
  if (!productsPromise) {
    productsPromise = fetch(PRODUCTS_API)
      .then((res) => res.json())
      .then((json) => (json?.data ?? []) as BackendProduct[])
      .catch(() => null);
  }
  return productsPromise;
}

let quotesCache: { data: BackendQuote[]; at: number } | null = null;
function fetchQuotes(): Promise<BackendQuote[] | null> {
  const cached = quotesCache;
  // TTL 略小于轮询间隔，多个组件同轮触发时只发一次请求
  if (cached && Date.now() - cached.at < QUOTE_POLL_INTERVAL - 1000) {
    return Promise.resolve(cached.data);
  }
  return fetch(QUOTES_API)
    .then((res) => res.json())
    .then((json) => {
      const data = (json?.data ?? []) as BackendQuote[];
      quotesCache = { data, at: Date.now() };
      return data;
    })
    .catch(() => cached?.data ?? null);
}

/** 官网分类 slug → 后台行情管理的品种类型值（products.type） */
const CATEGORY_TYPE: Record<MarketCategory, string> = {
  forex: '外汇',
  indices: '指数',
  commodities: '商品',
  crypto: 'Crypto',
  stocks: '股票',
};


/** 按官网 locale 从后台多语言名称字段取品种展示名 */
function localizedName(
  item: { name?: string; nameCn?: string | null; nameVn?: string | null },
  locale: string,
): string {
  if (locale.startsWith('zh')) return item.nameCn || item.name || '';
  if (locale.startsWith('vi')) return item.nameVn || item.name || '';
  return item.name || '';
}

/** 后台 logo 相对路径（/uploads/...）→ 同源代理地址；未配置返回空串走首字母兜底 */
function backendLogoPath(logo?: string | null): string {
  return logo ? `${basePath}/backend${logo}` : '';
}

/** 本地 mock 中按 code 查 logo，用于后台未配置 logo 的品种 */
function localLogoPath(code: string): string {
  for (const cat of MARKET_CATEGORIES) {
    const inst = cat.instruments.find((i) => i.code === code);
    if (inst) return inst.logo;
  }
  return '';
}

/**
 * 从 open/high/low/price 合成 24h 走势迷你图：
 * 以品种 code 为种子的确定性随机游走（SSR/客户端一致），方向跟随涨跌幅。
 */
function synthSparkline(code: string, changePercent: number): number[] {
  const seed = [...code].reduce((acc, ch) => acc + ch.charCodeAt(0) * 31, 0);
  const trend = changePercent > 0.01 ? 1 : changePercent < -0.01 ? -1 : 0;
  return spark(seed, trend);
}

/**
 * 合并后台品种目录 + 实时行情为官网卡片数据。
 * quotes 未加载完成时返回 null（保持当前数据不动）。
 */
function buildInstruments(
  slug: MarketCategory,
  locale: string,
  products: BackendProduct[] | null,
  quotes: BackendQuote[] | null,
): MarketInstrument[] | null {
  if (!quotes) return null;
  const type = CATEGORY_TYPE[slug];
  if (!type) return null;

  const logoByCode = new Map<string, string>();
  for (const p of products ?? []) {
    if (p?.type === type && p.code && p.isActive !== false) {
      logoByCode.set(p.code, backendLogoPath(p.logo));
    }
  }

  const instruments: MarketInstrument[] = [];
  for (const q of quotes) {
    if (q?.type !== type || !q.code) continue;
    const price = q.price ?? 0;
    const changeAmount = q.change ?? 0;
    const changePercent = q.changePercent ?? 0;
    instruments.push({
      name: localizedName(q, locale),
      code: q.code,
      logo: logoByCode.get(q.code) ?? localLogoPath(q.code),
      price,
      changeAmount,
      changePercent,
      category: slug,
      sparkline: synthSparkline(q.code, changePercent),
    });
  }
  return instruments;
}

/**
 * 分类页品种数据 hook：初始为本地 mock（SSR 可见），
 * 后台数据到达后切换为后台品种 + 实时行情，行情定时轮询。
 */
export function useMarketInstruments(
  slug: MarketCategory,
  locale: string,
): MarketInstrument[] {
  const fallback = useMemo(() => getCategory(slug)?.instruments ?? [], [slug]);
  const [instruments, setInstruments] = useState<MarketInstrument[]>(fallback);

  useEffect(() => {
    let cancelled = false;
    let products: BackendProduct[] | null = null;
    let quotes: BackendQuote[] | null = null;

    const rebuild = () => {
      if (cancelled) return;
      const next = buildInstruments(slug, locale, products, quotes);
      if (next && next.length > 0) setInstruments(next);
    };

    const loadProducts = () =>
      fetchProducts().then((data) => {
        products = data;
        rebuild();
      });

    const loadQuotes = () =>
      fetchQuotes().then((data) => {
        quotes = data;
        rebuild();
      });

    loadProducts();
    loadQuotes();
    const timer = setInterval(loadQuotes, QUOTE_POLL_INTERVAL);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [slug, locale]);

  return instruments;
}

/** 合并后台全部五个分类的品种 + 实时行情（每条带 category，用于详情页链接） */
function buildAllInstruments(
  locale: string,
  products: BackendProduct[] | null,
  quotes: BackendQuote[] | null,
): MarketInstrument[] | null {
  if (!quotes) return null;
  const slugs = Object.keys(CATEGORY_TYPE) as MarketCategory[];
  return slugs.flatMap((slug) => buildInstruments(slug, locale, products, quotes) ?? []);
}

/**
 * 首页"我们的市场"等全分类聚合 hook：初始为本地 mock（SSR 可见），
 * 后台数据到达后切换为后台全品种 + 实时行情，行情定时轮询。
 */
export function useAllMarketInstruments(locale: string): MarketInstrument[] {
  const fallback = useMemo(
    () =>
      (Object.keys(CATEGORY_TYPE) as MarketCategory[]).flatMap((slug) =>
        (getCategory(slug)?.instruments ?? []).map((inst) => ({ ...inst, category: slug })),
      ),
    [],
  );
  const [instruments, setInstruments] = useState<MarketInstrument[]>(fallback);

  useEffect(() => {
    let cancelled = false;
    let products: BackendProduct[] | null = null;
    let quotes: BackendQuote[] | null = null;

    const rebuild = () => {
      if (cancelled) return;
      const next = buildAllInstruments(locale, products, quotes);
      if (next && next.length > 0) setInstruments(next);
    };

    const loadProducts = () =>
      fetchProducts().then((data) => {
        products = data;
        rebuild();
      });

    const loadQuotes = () =>
      fetchQuotes().then((data) => {
        quotes = data;
        rebuild();
      });

    loadProducts();
    loadQuotes();
    const timer = setInterval(loadQuotes, QUOTE_POLL_INTERVAL);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [locale]);

  return instruments;
}

export interface MarketTableRow {
  name: string;
  sell: number;
  buy: number;
  /** 格式化后的涨跌幅，如 "+0.53%" */
  change: string;
  positive: boolean;
}

/** 后台全品种行情 → 行情表行数据（Sell=bid，Buy=ask） */
function buildTableRows(
  locale: string,
  quotes: BackendQuote[] | null,
): MarketTableRow[] | null {
  if (!quotes) return null;
  const rows: MarketTableRow[] = [];
  for (const q of quotes) {
    if (!q?.code) continue;
    const changePercent = q.changePercent ?? 0;
    rows.push({
      name: localizedName(q, locale),
      sell: q.bidPrice ?? 0,
      buy: q.askPrice ?? 0,
      change: `${changePercent >= 0 ? '+' : ''}${changePercent.toFixed(2)}%`,
      positive: changePercent >= 0,
    });
  }
  return rows;
}

/**
 * 行情表数据 hook：初始为传入的本地兜底数据，
 * 后台行情到达后替换为全品种实时行情，定时轮询。
 */
export function useMarketTableRows(
  locale: string,
  fallback: MarketTableRow[],
): MarketTableRow[] {
  const [rows, setRows] = useState<MarketTableRow[]>(fallback);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetchQuotes().then((data) => {
        if (cancelled) return;
        const next = buildTableRows(locale, data);
        if (next && next.length > 0) setRows(next);
      });

    load();
    const timer = setInterval(load, QUOTE_POLL_INTERVAL);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [locale]);

  return rows;
}

// ———————————————————— 品种详情页 ————————————————————

export type InstrumentDetail = {
  product: BackendProduct;
  quote: BackendQuote | null;
  /** 是否在后台与本地数据中都找不到该品种 */
  notFound: boolean;
};

/**
 * 品种详情 hook：品种信息来自后台"行情管理-品种信息管理"。
 * 基础信息取品种列表（logo/名称/交易条件），公司信息（股票类）与币种信息（Crypto 类）
 * 取详情接口 GET /backend/products/:code（后台合并 stockInfo/cryptoInfo 后返回）。
 * 行情来自实时行情接口（10 秒轮询）。品种不存在时 notFound=true；后台不可用时返回 null 兜底。
 *
 * @param initialProduct 服务端 SSR 已拉取的品种数据（详情页 page.tsx 传入）。
 *                       提供时跳过品种/详情接口请求、以它为初始渲染数据（SEO 正文在初始 HTML 中可见），
 *                       仅保留实时行情轮询；不提供时行为与原来一致（纯客户端取数）。
 */
export function useInstrumentDetail(
  code: string,
  initialProduct?: BackendProduct | null,
): InstrumentDetail | null {
  const [detail, setDetail] = useState<InstrumentDetail | null>(() =>
    initialProduct ? { product: initialProduct, quote: null, notFound: false } : null,
  );

  useEffect(() => {
    if (initialProduct) {
      // SSR 已提供品种信息：仅轮询实时行情，补充价格/涨跌与高低开收统计
      let cancelled = false;
      const loadQuotes = () =>
        fetchQuotes().then((data) => {
          if (cancelled) return;
          const quote =
            (data ?? []).find((q) => q.code?.toUpperCase() === code.toUpperCase()) ?? null;
          setDetail((prev) => (prev ? { ...prev, quote } : prev));
        });
      loadQuotes();
      const timer = setInterval(loadQuotes, QUOTE_POLL_INTERVAL);
      return () => {
        cancelled = true;
        clearInterval(timer);
      };
    }

    let cancelled = false;
    let product: BackendProduct | undefined;
    let detailData: Partial<BackendProduct> | null = null; // 详情接口返回（含公司/币种信息）
    let quote: BackendQuote | null = null;
    let productsLoaded = false;

    const rebuild = () => {
      if (cancelled || !productsLoaded) return;
      if (product) {
        // 详情接口仅补充列表中没有的扩展字段（公司信息/币种信息等），列表字段优先
        const merged = detailData
          ? ({ ...product, ...keepExtras(product, detailData) } as BackendProduct)
          : product;
        setDetail({ product: merged, quote, notFound: false });
      } else {
        setDetail({ product: {} as BackendProduct, quote: null, notFound: true });
      }
    };

    const loadProducts = () =>
      fetchProducts().then((data) => {
        product = (data ?? []).find((p) => p.code?.toUpperCase() === code.toUpperCase());
        productsLoaded = true;
        rebuild();
      });

    const loadQuotes = () =>
      fetchQuotes().then((data) => {
        quote =
          (data ?? []).find((q) => q.code?.toUpperCase() === code.toUpperCase()) ?? null;
        rebuild();
      });

    // 详情接口：合并后台"公司信息"（股票类）/“币种信息”（Crypto 类）扩展字段。
    // 与品种列表接口并行请求，先到者暂存，由 rebuild 在两者就绪后统一合并。
    const loadDetail = () =>
      fetch(`${PRODUCTS_API}/${code}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((res) => {
          if (cancelled) return;
          detailData = (res?.data as Partial<BackendProduct> | undefined) ?? null;
          rebuild();
        })
        .catch(() => undefined);

    loadProducts();
    loadQuotes();
    loadDetail();
    const timer = setInterval(loadQuotes, QUOTE_POLL_INTERVAL);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [code, initialProduct]);

  return detail;
}

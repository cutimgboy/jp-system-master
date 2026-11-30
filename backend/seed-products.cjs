/**
 * 一次性播种脚本：与前端 APP（frontend/src/pages/trading/productFallback.ts）一致的 100 个品种
 * 写入 products（品种信息+交易配置）、trading_settings（赔率/限额等），
 * 并在 hot_trade_configs 为空时播种 10 个热门标的。
 * 幂等：可重复执行（products/trading_settings 按 code upsert，热门榜仅在空表时播种）。
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

// ---------- 基准价（与前端 mock/marketData.ts 一致；其余为贴近市场的估值） ----------
const BASE_PRICES = {
  // 指数
  US500: 6820.54, NAS100: 25210.42, US30: 47250.63, GER30: 24080.25, UK100: 9560.31,
  HK50: 26120.54, NI225: 50120.83, AUS200: 8890.24, FRA40: 8210.62, VIX: 15.82,
  CHA50: 13850.4, TWRIC: 58500.2, SG20: 4250.6, KOSPI: 3980.5,
  // 商品
  XAUUSD: 4108.52, XAGUSD: 52.352, UKOUSD: 63.42, USOUSD: 59.86, XNGUSD: 3.524, XCUUSD: 4.632, XALUSD: 2612.5,
  // Crypto
  BTC: 96500, ETH: 3350, SOL: 195.4, BNB: 705.2, XRP: 2.352, ADA: 0.912, DOGE: 0.3215,
  AVAX: 35.86, LINK: 22.45, DOT: 6.852, LTC: 108.65, BCH: 455.3, TON: 5.284,
  SHIB: 0.00002215, PEPE: 0.00001152,
  TRX: 0.295, XLM: 0.385, SUI: 3.65, HBAR: 0.245, TRUMP: 11.2,
  // 外汇
  USDJPY: 153.423, GBPUSD: 1.34252, AUDUSD: 0.66214, USDCAD: 1.38425, USDCHF: 0.80124,
  USDCNH: 7.10423, USDHKD: 7.78214, USDKRW: 1402.54, USDSGD: 1.29243, USDTHB: 32.154, USDVND: 26412.5,
  // 股票
  AAPL: 255.68, TSLA: 421.85, NVDA: 182.46, MSFT: 502.34, GOOG: 251.72, AMZN: 231.54,
  META: 721.43, NFLX: 1204.62, AMD: 231.28, AVGO: 352.81, BABA: 121.34, PDD: 132.61,
  UBER: 92.43, PLTR: 182.95, JPM: 302.54, KO: 71.28,
  BRK: 512.4, WMT: 108.6, LLY: 968.5, ORCL: 246.8, V: 352.6, MA: 578.9, XOM: 118.4,
  COST: 921.7, JNJ: 186.5, HD: 392.3, PG: 158.2, BAC: 52.4, ABBV: 216.8, CVX: 165.3,
  GE: 302.1, WFC: 86.5, CSCO: 68.9, CRM: 338.2, IBM: 295.4, MS: 148.6, GS: 728.5,
  DIS: 118.7, AXP: 335.2, BX: 158.4, MCD: 315.6, MRK: 98.4, RTX: 172.3, PEP: 152.8,
  C: 92.6, BA: 228.5, QCOM: 172.4, BLK: 1085.6, TXN: 208.3,
};

// ---------- 图标（emoji）：特例优先，其余按类型兜底 ----------
const ICONS = {
  BTC: '🟠', ETH: '🔷', XRP: '💧', SOL: '🌞', BNB: '🟡', DOGE: '🐕', SHIB: '🐕', PEPE: '🐸', TRUMP: '🗽',
  XAUUSD: '🥇', XAGUSD: '🥈', UKOUSD: '🛢️', USOUSD: '🛢️', XNGUSD: '🔥', XCUUSD: '🟠', XALUSD: '⚙️',
  AAPL: '🍎', TSLA: '🚗', NVDA: '🎮', MSFT: '🪟', GOOG: '🔍', AMZN: '📦', META: '👥', NFLX: '🎬',
  KO: '🥤', PEP: '🥤', MCD: '🍟', BA: '✈️', UBER: '🚕', DIS: '🏰', JPM: '🏦', GS: '🏦',
};
const TYPE_ICON = { 指数: '📊', 股票: '🏢', 商品: '🏭', Crypto: '🪙', 外汇: '💱' };

// 最小变动价位（0.01/0.001/0.1…）→ 小数位数
function tickToDecimals(tick) {
  const v = Number(tick);
  if (!Number.isFinite(v) || v <= 0) return 2;
  return Math.max(0, Math.round(-Math.log10(v)));
}

// ---------- 解析前端 productFallback.ts ----------
const fbPath = path.join(__dirname, '../frontend/src/pages/trading/productFallback.ts');
const src = fs.readFileSync(fbPath, 'utf8');
const startMarker = 'export const productFallbackMap = ';
const endMarker = '} as const satisfies';
const startIdx = src.indexOf(startMarker);
const endIdx = src.indexOf(endMarker);
if (startIdx < 0 || endIdx < 0) throw new Error('未找到 productFallbackMap 定义');
const objStart = src.indexOf('{', startIdx);
const objSrc = src.slice(objStart, endIdx + 1);
const fallbackMap = new Function(`return (${objSrc});`)();
const entries = Object.entries(fallbackMap);
console.log(`[seed-products] 解析到 ${entries.length} 个品种`);

(async () => {
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    port: 3306,
    user: 'jp_user',
    password: '',
    database: 'jp_system',
    multipleStatements: false,
  });

  // 类型出现顺序作为大类排序基准
  const typeOrder = ['指数', '商品', 'Crypto', '外汇', '股票'];
  const sorted = entries.sort((a, b) => {
    const ta = typeOrder.indexOf(a[1].type);
    const tb = typeOrder.indexOf(b[1].type);
    if (ta !== tb) return ta - tb;
    return a[0].localeCompare(b[0]);
  });

  let orderNum = 0;
  const typeSeq = {};
  for (const [key, p] of sorted) {
    orderNum += 1;
    typeSeq[p.type] = (typeSeq[p.type] || 0) + 1;
    const code = p.code || key;
    const basePrice = BASE_PRICES[code];
    if (!basePrice) throw new Error(`缺少基准价：${code}`);

    const decimals = tickToDecimals(p.decimalPlaces);
    const icon = ICONS[code] || TYPE_ICON[p.type] || '📈';

    await conn.execute(
      `INSERT INTO products
        (order_num, type, code, trade_code, name_cn, name_en, name_vn, currency_type, margin_currency,
         decimal_places, bid_spread, ask_spread, spread, contract_size, min_price_change, fixed_leverage,
         liquidation_range, forced_liquidation_ratio, trading_hours, is_active, sort_order,
         description_cn, description_vn, company_name, market, website, market_cap_rank, base_price, icon)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
         is_active=1, order_num=VALUES(order_num), type=VALUES(type), trade_code=VALUES(trade_code),
         name_cn=VALUES(name_cn), name_en=VALUES(name_en), name_vn=VALUES(name_vn),
         currency_type=VALUES(currency_type), margin_currency=VALUES(margin_currency),
         decimal_places=VALUES(decimal_places), bid_spread=VALUES(bid_spread), ask_spread=VALUES(ask_spread),
         spread=VALUES(spread), contract_size=VALUES(contract_size), min_price_change=VALUES(min_price_change),
         fixed_leverage=VALUES(fixed_leverage), liquidation_range=VALUES(liquidation_range),
         forced_liquidation_ratio=VALUES(forced_liquidation_ratio), trading_hours=VALUES(trading_hours),
         sort_order=VALUES(sort_order), description_cn=VALUES(description_cn), description_vn=VALUES(description_vn),
         company_name=VALUES(company_name), market=VALUES(market), website=VALUES(website),
         market_cap_rank=VALUES(market_cap_rank), base_price=VALUES(base_price), icon=VALUES(icon)`,
      [
        orderNum, p.type, code, p.tradeCode || code, p.nameCn || code, p.nameEn || code, p.nameVn || null,
        p.currencyType || 'USD', p.marginCurrency || 'USD',
        decimals, p.bidSpread ?? 0, p.askSpread ?? 0, p.spread ?? 0, p.contractSize ?? 1,
        p.minPriceChange ?? 0.01, p.fixedLeverage ?? 200, p.liquidationRange ?? 0.0025,
        p.forcedLiquidationRatio ?? 0.5, p.tradingHours || null, typeSeq[p.type] - 1,
        p.descriptionCn || null, p.descriptionVn || null, p.companyName || null,
        p.marketCn || p.market || null, p.website || null, p.marketCapRank ?? null,
        basePrice, icon,
      ],
    );

    // trading_settings：赔率/限额/时长（与 admin 交易配置页字段对应）
    await conn.execute(
      `INSERT INTO trading_settings
        (orderNum, type, code, nameCn, nameEn, nameVn, currencyType, marginCurrency,
         decimalPlaces, bidSpread, askSpread, spread, contractSize, minPriceChange, fixedLeverage,
         liquidationRange, forcedLiquidationRatio, tradingHours,
         payout_rate, min_investment, max_investment, duration_options, default_duration,
         quote_source, risk_limit, extra_config)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
         orderNum=VALUES(orderNum), type=VALUES(type), nameCn=VALUES(nameCn), nameEn=VALUES(nameEn),
         nameVn=VALUES(nameVn), currencyType=VALUES(currencyType), marginCurrency=VALUES(marginCurrency),
         decimalPlaces=VALUES(decimalPlaces), bidSpread=VALUES(bidSpread), askSpread=VALUES(askSpread),
         spread=VALUES(spread), contractSize=VALUES(contractSize), minPriceChange=VALUES(minPriceChange),
         fixedLeverage=VALUES(fixedLeverage), liquidationRange=VALUES(liquidationRange),
         forcedLiquidationRatio=VALUES(forcedLiquidationRatio), tradingHours=VALUES(tradingHours)`,
      [
        orderNum, p.type, code, p.nameCn || code, p.nameEn || code, p.nameVn || null,
        p.currencyType || 'USD', p.marginCurrency || 'USD',
        decimals, p.bidSpread ?? 0, p.askSpread ?? 0, p.spread ?? 0, p.contractSize ?? 1,
        p.minPriceChange ?? 0.01, p.fixedLeverage ?? 200, p.liquidationRange ?? 0.0025,
        p.forcedLiquidationRatio ?? 0.5, p.tradingHours || null,
        92, 1, 5000, JSON.stringify([15, 30, 60, 180, 300, 600, 900, 1800]), 30,
        '模拟行情源', 3000,
        JSON.stringify({
          defaultInvestment: { USD: 5, VND: 100000, IDR: 90000, THB: 150, PHP: 300, INR: 450 },
        }),
      ],
    );
  }
  console.log(`[seed-products] products / trading_settings 已写入 ${sorted.length} 个品种`);

  // ---------- 热门交易榜：仅空表时播种 10 个 ----------
  const [[{ cnt }]] = await conn.query('SELECT COUNT(*) AS cnt FROM hot_trade_configs');
  if (cnt > 0) {
    console.log('[seed-products] hot_trade_configs 已有配置，跳过');
  } else {
    const hot = ['BTC', 'ETH', 'XAUUSD', 'XAGUSD', 'US500', 'NAS100', 'TSLA', 'NVDA', 'AAPL', 'USDJPY'];
    const codes = new Set(sorted.map(([, p]) => p.code || p.code));
    for (let i = 0; i < hot.length; i += 1) {
      if (!codes.has(hot[i])) throw new Error(`热门标的不存在于品种表：${hot[i]}`);
      await conn.execute('INSERT INTO hot_trade_configs (code, sortOrder, isEnabled) VALUES (?,?,1)', [hot[i], i + 1]);
    }
    console.log(`[seed-products] hot_trade_configs 已播种 ${hot.length} 个热门标的`);
  }

  const [[pc], [tc], [hc]] = await Promise.all([
    conn.query('SELECT COUNT(*) AS c FROM products'),
    conn.query('SELECT COUNT(*) AS c FROM trading_settings'),
    conn.query('SELECT COUNT(*) AS c FROM hot_trade_configs'),
  ]);
  console.log(`[seed-products] 完成：products=${pc[0].c} trading_settings=${tc[0].c} hot_trade_configs=${hc[0].c}`);
  await conn.end();
})().catch((err) => {
  console.error('[seed-products] FAILED:', err.message);
  process.exit(1);
});

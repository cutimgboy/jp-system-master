/* eslint-disable */
// 品种种子数据：写入 products + trading_settings（幂等：先清空后全量插入）
// 用法：node scripts/seed-products.js
const mysql = require('mysql2/promise');

// ---------- 品种清单（与前端 APP mock 对齐 + 扩充至 100 个） ----------
// 字段: [code, nameCn, nameEn, nameVn?, basePrice, decimals, icon, market?, company?]
const CRYPTO = [
  ['BTC', '比特币', 'Bitcoin', 'Bitcoin', 96500, 2, '₿', 'Crypto', 'Bitcoin'],
  ['ETH', '以太坊', 'Ethereum', 'Ethereum', 3350, 2, 'Ξ', 'Crypto', 'Ethereum Foundation'],
  ['SOL', 'Solana', 'Solana', 'Solana', 195.4, 2, '◎', 'Crypto', 'Solana Labs'],
  ['BNB', '币安币', 'BNB', 'BNB', 705.2, 2, 'Ⓑ', 'Crypto', 'Binance'],
  ['XRP', '瑞波币', 'XRP', 'XRP', 2.352, 4, '✕', 'Crypto', 'Ripple Labs'],
  ['ADA', '艾达币', 'Cardano', 'Cardano', 0.912, 4, '₳', 'Crypto', 'Cardano Foundation'],
  ['DOGE', '狗狗币', 'Dogecoin', 'Dogecoin', 0.3215, 5, 'Ð', 'Crypto', 'Dogecoin Foundation'],
  ['AVAX', '雪崩协议', 'Avalanche', 'Avalanche', 35.86, 2, '🔺', 'Crypto', 'Ava Labs'],
  ['LINK', 'Chainlink', 'Chainlink', 'Chainlink', 22.45, 3, '🔗', 'Crypto', 'Chainlink Labs'],
  ['DOT', '波卡', 'Polkadot', 'Polkadot', 6.852, 3, '●', 'Crypto', 'Web3 Foundation'],
  ['LTC', '莱特币', 'Litecoin', 'Litecoin', 108.65, 2, 'Ł', 'Crypto', 'Litecoin Foundation'],
  ['BCH', '比特币现金', 'Bitcoin Cash', 'Bitcoin Cash', 455.3, 2, '🅑', 'Crypto', 'Bitcoin Cash'],
  ['TON', 'Toncoin', 'Toncoin', 'Toncoin', 5.284, 3, '💎', 'Crypto', 'TON Foundation'],
  ['SHIB', '柴犬币', 'Shiba Inu', 'Shiba Inu', 0.00002215, 8, '🐕', 'Crypto', 'Shiba Inu'],
  ['PEPE', 'Pepe', 'Pepe', 'Pepe', 0.00001152, 8, '🐸', 'Crypto', 'Pepe'],
  ['ATOM', '阿童木', 'Cosmos', 'Cosmos', 6.52, 3, '⚛', 'Crypto', 'Interchain Foundation'],
  ['XLM', '恒星币', 'Stellar', 'Stellar', 0.4125, 4, '✷', 'Crypto', 'Stellar Development Foundation'],
  ['ETC', '以太经典', 'Ethereum Classic', 'Ethereum Classic', 27.85, 2, '⵺', 'Crypto', 'Ethereum Classic'],
  ['UNI', 'Uniswap', 'Uniswap', 'Uniswap', 13.25, 2, '🦄', 'Crypto', 'Uniswap Labs'],
  ['APT', 'Aptos', 'Aptos', 'Aptos', 9.12, 2, '🅰', 'Crypto', 'Aptos Labs'],
  ['NEAR', 'NEAR协议', 'NEAR Protocol', 'NEAR Protocol', 5.35, 2, 'Ⓝ', 'Crypto', 'NEAR Foundation'],
  ['SUI', 'Sui', 'Sui', 'Sui', 4.285, 3, '💧', 'Crypto', 'Mysten Labs'],
];

const STOCKS = [
  ['AAPL', '苹果', 'Apple', 'Apple', 255.68, 'NASDAQ', 'Apple Inc.'],
  ['TSLA', '特斯拉', 'Tesla', 'Tesla', 421.85, 'NASDAQ', 'Tesla, Inc.'],
  ['NVDA', '英伟达', 'NVIDIA', 'NVIDIA', 182.46, 'NASDAQ', 'NVIDIA Corporation'],
  ['MSFT', '微软', 'Microsoft', 'Microsoft', 502.34, 'NASDAQ', 'Microsoft Corporation'],
  ['GOOG', '谷歌', 'Google', 'Google', 251.72, 'NASDAQ', 'Alphabet Inc.'],
  ['AMZN', '亚马逊', 'Amazon', 'Amazon', 231.54, 'NASDAQ', 'Amazon.com, Inc.'],
  ['META', 'Meta平台', 'Meta Platforms', 'Meta Platforms', 721.43, 'NASDAQ', 'Meta Platforms, Inc.'],
  ['NFLX', '奈飞', 'Netflix', 'Netflix', 1204.62, 'NASDAQ', 'Netflix, Inc.'],
  ['AMD', '超威半导体', 'AMD', 'AMD', 231.28, 'NASDAQ', 'Advanced Micro Devices'],
  ['AVGO', '博通', 'Broadcom', 'Broadcom', 352.81, 'NASDAQ', 'Broadcom Inc.'],
  ['BABA', '阿里巴巴', 'Alibaba', 'Alibaba', 121.34, 'NYSE', 'Alibaba Group'],
  ['PDD', '拼多多', 'PDD Holdings', 'PDD Holdings', 132.61, 'NASDAQ', 'PDD Holdings Inc.'],
  ['UBER', '优步', 'Uber', 'Uber', 92.43, 'NYSE', 'Uber Technologies'],
  ['PLTR', 'Palantir', 'Palantir', 'Palantir', 182.95, 'NASDAQ', 'Palantir Technologies'],
  ['JPM', '摩根大通', 'JPMorgan Chase', 'JPMorgan Chase', 302.54, 'NYSE', 'JPMorgan Chase & Co.'],
  ['KO', '可口可乐', 'Coca-Cola', 'Coca-Cola', 71.28, 'NYSE', 'The Coca-Cola Company'],
  ['V', 'Visa', 'Visa', 'Visa', 312.45, 'NYSE', 'Visa Inc.'],
  ['MA', '万事达', 'Mastercard', 'Mastercard', 528.62, 'NYSE', 'Mastercard Incorporated'],
  ['JNJ', '强生', 'Johnson & Johnson', 'Johnson & Johnson', 152.34, 'NYSE', 'Johnson & Johnson'],
  ['WMT', '沃尔玛', 'Walmart', 'Walmart', 95.28, 'NYSE', 'Walmart Inc.'],
  ['XOM', '埃克森美孚', 'Exxon Mobil', 'Exxon Mobil', 118.72, 'NYSE', 'Exxon Mobil Corporation'],
  ['PG', '宝洁', 'Procter & Gamble', 'Procter & Gamble', 168.45, 'NYSE', 'Procter & Gamble Co.'],
  ['DIS', '迪士尼', 'Disney', 'Disney', 112.36, 'NYSE', 'The Walt Disney Company'],
  ['NKE', '耐克', 'Nike', 'Nike', 76.54, 'NYSE', 'NIKE, Inc.'],
  ['INTC', '英特尔', 'Intel', 'Intel', 38.92, 'NASDAQ', 'Intel Corporation'],
  ['BA', '波音', 'Boeing', 'Boeing', 178.45, 'NYSE', 'The Boeing Company'],
  ['ORCL', '甲骨文', 'Oracle', 'Oracle', 178.62, 'NYSE', 'Oracle Corporation'],
  ['CRM', '赛富时', 'Salesforce', 'Salesforce', 342.18, 'NYSE', 'Salesforce, Inc.'],
  ['SBUX', '星巴克', 'Starbucks', 'Starbucks', 98.45, 'NASDAQ', 'Starbucks Corporation'],
  ['MCD', '麦当劳', "McDonald's", "McDonald's", 295.63, 'NYSE', "McDonald's Corporation"],
];

const INDICES = [
  ['US500', '标普500', 'S&P 500', 'S&P 500', 6820.54, '美国', 'S&P Dow Jones Indices'],
  ['NAS100', '纳斯达克100', 'Nasdaq 100', 'Nasdaq 100', 25210.42, '美国', 'Nasdaq, Inc.'],
  ['US30', '道琼斯30', 'Dow Jones 30', 'Dow Jones 30', 47250.63, '美国', 'S&P Dow Jones Indices'],
  ['GER30', '德国DAX30', 'DAX 30', 'DAX 30', 24080.25, '德国', 'Deutsche Börse'],
  ['UK100', '英国富时100', 'FTSE 100', 'FTSE 100', 9560.31, '英国', 'London Stock Exchange'],
  ['HK50', '香港恒生50', 'Hang Seng 50', 'Hang Seng 50', 26120.54, '香港', 'HSI'],
  ['NI225', '日经225', 'Nikkei 225', 'Nikkei 225', 50120.83, '日本', 'Nikkei Inc.'],
  ['AUS200', '澳洲200', 'ASX 200', 'ASX 200', 8890.24, '澳大利亚', 'ASX'],
  ['FRA40', '法国CAC40', 'CAC 40', 'CAC 40', 8210.62, '法国', 'Euronext'],
  ['VIX', '恐慌指数', 'VIX', 'VIX', 15.82, '美国', 'CBOE'],
  ['EUSTX50', '欧洲斯托克50', 'Euro Stoxx 50', 'Euro Stoxx 50', 5385.42, '欧洲', 'Eurex'],
  ['HSI', '恒生指数', 'Hang Seng Index', 'Hang Seng Index', 19850.35, '香港', 'HSI'],
  ['ES35', '西班牙IBEX35', 'IBEX 35', 'IBEX 35', 11520.6, '西班牙', 'BME'],
  ['SWI20', '瑞士SMI20', 'SMI 20', 'SMI 20', 11890.25, '瑞士', 'SIX'],
];

const COMMODITIES = [
  ['XAUUSD', '黄金', 'Gold', 'Vàng', 4108.52, 2, '🥇', '国际现货', 'London Bullion Market'],
  ['XAGUSD', '白银', 'Silver', 'Bạc', 52.352, 3, '🥈', '国际现货', 'London Bullion Market'],
  ['UKOUSD', '布伦特原油', 'Brent Crude', 'Dầu Brent', 63.42, 2, '🛢', '国际期货', 'ICE'],
  ['USOUSD', 'WTI原油', 'WTI Crude', 'Dầu WTI', 59.86, 2, '⛽', '国际期货', 'NYMEX'],
  ['XNGUSD', '天然气', 'Natural Gas', 'Khí tự nhiên', 3.524, 3, '🔥', '国际期货', 'NYMEX'],
  ['XCUUSD', '铜', 'Copper', 'Đồng', 4.632, 3, '🔶', '国际期货', 'COMEX'],
  ['XALUSD', '铝', 'Aluminium', 'Nhôm', 2612.5, 1, '⬜', '国际期货', 'LME'],
  ['XPTUSD', '铂金', 'Platinum', 'Bạch kim', 985.42, 2, '⚪', '国际现货', 'London Platinum Market'],
  ['XPDUSD', '钯金', 'Palladium', 'Palladi', 1025.6, 2, '🔘', '国际现货', 'London Platinum Market'],
  ['USCOFF', '咖啡', 'Coffee', 'Cà phê', 385.25, 2, '☕', '国际期货', 'ICE'],
  ['USSUGAR', '原糖', 'Sugar', 'Đường', 21.35, 2, '🍬', '国际期货', 'ICE'],
];

const FOREX = [
  ['USDJPY', '美元/日元', 'USD/JPY', 153.423, 3],
  ['GBPUSD', '英镑/美元', 'GBP/USD', 1.34252, 5],
  ['AUDUSD', '澳元/美元', 'AUD/USD', 0.66214, 5],
  ['USDCAD', '美元/加元', 'USD/CAD', 1.38425, 5],
  ['USDCHF', '美元/瑞郎', 'USD/CHF', 0.80124, 5],
  ['USDCNH', '美元/离岸人民币', 'USD/CNH', 7.10423, 4],
  ['USDHKD', '美元/港元', 'USD/HKD', 7.78214, 4],
  ['USDKRW', '美元/韩元', 'USD/KRW', 1402.54, 1],
  ['USDSGD', '美元/新加坡元', 'USD/SGD', 1.29243, 4],
  ['USDTHB', '美元/泰铢', 'USD/THB', 32.154, 3],
  ['USDVND', '美元/越南盾', 'USD/VND', 26412.5, 0],
  ['EURUSD', '欧元/美元', 'EUR/USD', 1.08352, 5],
  ['NZDUSD', '纽元/美元', 'NZD/USD', 0.59485, 5],
  ['GBPJPY', '英镑/日元', 'GBP/JPY', 205.845, 3],
  ['EURJPY', '欧元/日元', 'EUR/JPY', 166.425, 3],
  ['EURGBP', '欧元/英镑', 'EUR/GBP', 0.84523, 5],
  ['AUDJPY', '澳元/日元', 'AUD/JPY', 101.625, 3],
  ['CHFJPY', '瑞郎/日元', 'CHF/JPY', 180.125, 3],
  ['CADJPY', '加元/日元', 'CAD/JPY', 110.825, 3],
  ['EURAUD', '欧元/澳元', 'EUR/AUD', 1.63542, 5],
  ['USDTRY', '美元/土耳其里拉', 'USD/TRY', 34.582, 3],
  ['USDMXN', '美元/墨西哥比索', 'USD/MXN', 17.852, 4],
  ['USDBRL', '美元/巴西雷亚尔', 'USD/BRL', 5.452, 3],
];

const TYPE_LABEL = {
  CRYPTO: 'Crypto',
  STOCK: '股票',
  INDEX: '指数',
  COMMODITY: '商品',
  FOREX: '外汇',
};

const LEVERAGE = { Crypto: 10, 股票: 20, 指数: 100, 商品: 100, 外汇: 100 };
const TRADING_HOURS = {
  Crypto: '7×24小时全天候交易',
  股票: '工作日 21:30-次日04:00（美股时段，GMT+7，冬令时顺延1小时）',
  指数: '跟随所属市场交易时段（GMT+7）',
  商品: '工作日 06:00-次日05:00（GMT+7），每日05:00-06:00结算暂停',
  外汇: '工作日 06:00-次日05:00（GMT+7），周末休市',
};

function calcSpread(type, price, decimals) {
  // 点差按价格比例（万分之二），小数位不足时按最小可表示值
  const raw = price * 0.0002;
  if (type === '外汇') return Math.max(raw, decimals >= 5 ? 0.00001 : 0.001);
  if (raw < 0.01) return 0;
  return Number(raw.toFixed(2));
}

function buildRows() {
  const products = [];
  const settings = [];
  let order = 0;

  const push = (typeKey, row) => {
    order += 1;
    const typeLabel = TYPE_LABEL[typeKey];
    const [code, nameCn, nameEn, nameVnOrMarket, priceOrDecimals, ...rest] = row;
    const leverage = LEVERAGE[typeLabel];
    const hours = TRADING_HOURS[typeLabel];

    if (typeKey === 'FOREX') {
      // FOREX 行: [code, nameCn, nameEn, price, decimals]
      const price = priceOrDecimals;
      const decimals = rest[0];
      const spread = calcSpread(typeLabel, price, decimals);
      products.push({
        order_num: order, type: typeLabel, code, trade_code: code,
        name_cn: nameCn, name_en: nameEn, name_vn: nameVnOrMarket,
        currency_type: 'USD', margin_currency: 'USD',
        decimal_places: decimals, bid_spread: spread, ask_spread: spread, spread,
        contract_size: 100000, min_price_change: 0.01, fixed_leverage: leverage,
        trading_hours: hours, is_active: 1, sort_order: order,
        base_price: price, icon: '💱', market: '国际外汇市场',
        company_name: `${nameEn} 交叉汇率`,
      });
      settings.push({ code, type: typeLabel, nameCn, nameEn, nameVn: nameVnOrMarket, decimalPlaces: decimals, bidSpread: spread, askSpread: spread, spread, contractSize: 100000, fixedLeverage: leverage, tradingHours: hours });
      return;
    }

    if (typeKey === 'CRYPTO' || typeKey === 'COMMODITY') {
      // 行: [code, nameCn, nameEn, nameVn, price, decimals, icon, market, company]
      const price = priceOrDecimals;
      const [decimals, icon, market, company] = rest;
      const spread = calcSpread(typeLabel, price, decimals);
      products.push({
        order_num: order, type: typeLabel, code, trade_code: code,
        name_cn: nameCn, name_en: nameEn, name_vn: nameVnOrMarket,
        currency_type: 'USD', margin_currency: 'USD',
        decimal_places: decimals, bid_spread: spread, ask_spread: spread, spread,
        contract_size: 1, min_price_change: 0.01, fixed_leverage: leverage,
        trading_hours: hours, is_active: 1, sort_order: order,
        base_price: price, icon, market, company_name: company,
      });
      settings.push({ code, type: typeLabel, nameCn, nameEn, nameVn: nameVnOrMarket, decimalPlaces: decimals, bidSpread: spread, askSpread: spread, spread, contractSize: 1, fixedLeverage: leverage, tradingHours: hours });
      return;
    }

    // STOCK / INDEX 行: [code, nameCn, nameEn, nameVn(冗余), price, market, company]
    const price = priceOrDecimals;
    const [market, company] = rest;
    const decimals = 2;
    const icon = typeKey === 'STOCK' ? '📊' : '📈';
    const spread = calcSpread(typeLabel, price, decimals);
    products.push({
      order_num: order, type: typeLabel, code, trade_code: code,
      name_cn: nameCn, name_en: nameEn, name_vn: nameEn,
      currency_type: 'USD', margin_currency: 'USD',
      decimal_places: decimals, bid_spread: spread, ask_spread: spread, spread,
      contract_size: 1, min_price_change: 0.01, fixed_leverage: leverage,
      trading_hours: hours, is_active: 1, sort_order: order,
      base_price: price, icon, market, company_name: company,
    });
    settings.push({ code, type: typeLabel, nameCn, nameEn, nameVn: nameEn, decimalPlaces: decimals, bidSpread: spread, askSpread: spread, spread, contractSize: 1, fixedLeverage: leverage, tradingHours: hours });
  };

  CRYPTO.forEach((r) => push('CRYPTO', r));
  STOCKS.forEach((r) => push('STOCK', r));
  INDICES.forEach((r) => push('INDEX', r));
  COMMODITIES.forEach((r) => push('COMMODITY', r));
  FOREX.forEach((r) => push('FOREX', r));
  return { products, settings };
}

const DURATION_OPTIONS = JSON.stringify([15, 30, 60, 180, 300, 600, 900, 1800]);

(async () => {
  const conn = await mysql.createConnection({
    host: '127.0.0.1', port: 3306, user: 'jp_user', database: 'jp_system',
    multipleStatements: false,
  });

  const { products, settings } = buildRows();
  console.log(`品种总数: ${products.length}`);
  const byType = products.reduce((m, p) => { m[p.type] = (m[p.type] || 0) + 1; return m; }, {});
  console.log('分类统计:', JSON.stringify(byType));

  await conn.beginTransaction();
  try {
    // 清理旧数据与测试残留（当前均为空/测试数据，无未平仓订单引用）
    await conn.query('DELETE FROM products');
    await conn.query('DELETE FROM trading_settings');

    const pSql = `INSERT INTO products
      (order_num, type, code, trade_code, name_cn, name_en, name_vn, currency_type, margin_currency,
       decimal_places, bid_spread, ask_spread, spread, contract_size, min_price_change, fixed_leverage,
       trading_hours, is_active, sort_order, base_price, icon, market, company_name)
      VALUES ?`;
    const pValues = products.map((p) => [
      p.order_num, p.type, p.code, p.trade_code, p.name_cn, p.name_en, p.name_vn,
      p.currency_type, p.margin_currency, p.decimal_places, p.bid_spread, p.ask_spread, p.spread,
      p.contract_size, p.min_price_change, p.fixed_leverage, p.trading_hours, p.is_active,
      p.sort_order, p.base_price, p.icon, p.market, p.company_name,
    ]);
    await conn.query(pSql, [pValues]);

    const sSql = `INSERT INTO trading_settings
      (orderNum, type, code, nameCn, nameEn, nameVn, currencyType, marginCurrency, decimalPlaces,
       bidSpread, askSpread, spread, contractSize, minPriceChange, fixedLeverage, tradingHours,
       payout_rate, min_investment, max_investment, duration_options, default_duration, quote_source, risk_limit)
      VALUES ?`;
    const sValues = settings.map((s, i) => [
      i + 1, s.type, s.code, s.nameCn, s.nameEn, s.nameVn, 'USD', 'USD', s.decimalPlaces,
      s.bidSpread, s.askSpread, s.spread, s.contractSize, 0.01, s.fixedLeverage, s.tradingHours,
      92, 1, 5000, DURATION_OPTIONS, 30, '模拟行情源', 3000,
    ]);
    await conn.query(sSql, [sValues]);

    await conn.commit();
    console.log(`✅ 已写入 ${products.length} 个品种 + ${settings.length} 条交易配置`);
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    await conn.end();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });

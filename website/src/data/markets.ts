import { basePath } from '@/lib/base-path';
// Tradable instruments per market category.
// Prices/changes are static sample values — enough to render the cards
// realistically without a live data feed.

export type MarketCategory = 'forex' | 'indices' | 'commodities' | 'crypto' | 'stocks';

export interface MarketInstrument {
  /** Display name (English baseline; localized names handled in UI if needed). */
  name: string;
  /** Trading symbol / ticker code. */
  code: string;
  /** Path to the logo asset under /public/logos. */
  logo: string;
  /** Latest price. */
  price: number;
  /** Absolute change for today (price - previous close). */
  changeAmount: number;
  /** Percentage change for today, e.g. 0.53 means +0.53%. */
  changePercent: number;
  /** 所属分类 slug（后台数据聚合展示时标记，详情页链接需要） */
  category?: MarketCategory;
  /** 24h sparkline series — normalized 0..1 values for drawing the trend. */
  sparkline: number[];
}

export interface CategoryMeta {
  slug: MarketCategory;
  /** English label used as a fallback / for routing. */
  label: string;
  /** Tailwind gradient classes used for the hero & accent. */
  gradient: string;
  instruments: MarketInstrument[];
}

// Helper: build a smooth pseudo-random sparkline in 0..1 range.
// Exported: also used to synthesize sparklines from backend quotes.
export const spark = (seed: number, trend: number): number[] => {
  const points: number[] = [];
  let v = 0.5;
  for (let i = 0; i < 24; i++) {
    // Deterministic pseudo-random walk so SSR & client match.
    const r = Math.sin(seed * 999 + i * 37) * 0.5;
    v += r * 0.08 + trend * 0.012;
    v = Math.max(0.05, Math.min(0.95, v));
    points.push(Number(v.toFixed(3)));
  }
  return points;
};

export const MARKET_CATEGORIES: CategoryMeta[] = [
  {
    slug: 'forex',
    label: 'Forex',
    gradient: 'from-blue-500 to-cyan-400',
    instruments: [
      { name: 'EUR/USD', code: 'EURUSD', logo: `${basePath}/logos/EUR.svg`, price: 1.0876, changeAmount: 0.0012, changePercent: 0.11, sparkline: spark(1, 1) },
      { name: 'GBP/USD', code: 'GBPUSD', logo: `${basePath}/logos/GBP.svg`, price: 1.2654, changeAmount: 0.0023, changePercent: 0.18, sparkline: spark(2, 1) },
      { name: 'USD/JPY', code: 'USDJPY', logo: `${basePath}/logos/JPY.svg`, price: 154.67, changeAmount: -0.19, changePercent: -0.12, sparkline: spark(3, -1) },
      { name: 'AUD/USD', code: 'AUDUSD', logo: `${basePath}/logos/AUD.svg`, price: 0.6589, changeAmount: 0.0034, changePercent: 0.52, sparkline: spark(4, 1) },
      { name: 'USD/CAD', code: 'USDCAD', logo: `${basePath}/logos/CAD.svg`, price: 1.3712, changeAmount: -0.0045, changePercent: -0.33, sparkline: spark(5, -1) },
      { name: 'USD/CHF', code: 'USDCHF', logo: `${basePath}/logos/CHF.svg`, price: 0.9023, changeAmount: 0.0011, changePercent: 0.12, sparkline: spark(6, 1) },
      { name: 'NZD/USD', code: 'NZDUSD', logo: `${basePath}/logos/NZD.svg`, price: 0.6012, changeAmount: 0.0021, changePercent: 0.35, sparkline: spark(7, 1) },
      { name: 'EUR/GBP', code: 'EURGBP', logo: `${basePath}/logos/EUR.svg`, price: 0.8591, changeAmount: -0.0008, changePercent: -0.09, sparkline: spark(8, -1) },
      { name: 'EUR/JPY', code: 'EURJPY', logo: `${basePath}/logos/EUR.svg`, price: 168.12, changeAmount: 0.34, changePercent: 0.20, sparkline: spark(9, 1) },
      { name: 'GBP/JPY', code: 'GBPJPY', logo: `${basePath}/logos/GBP.svg`, price: 195.78, changeAmount: -0.42, changePercent: -0.21, sparkline: spark(10, -1) },
      { name: 'AUD/JPY', code: 'AUDJPY', logo: `${basePath}/logos/AUD.svg`, price: 101.89, changeAmount: 0.56, changePercent: 0.55, sparkline: spark(11, 1) },
      { name: 'USD/CNY', code: 'USDCNY', logo: `${basePath}/logos/CNY.svg`, price: 7.2456, changeAmount: -0.0032, changePercent: -0.04, sparkline: spark(12, -1) },
      { name: 'USD/HKD', code: 'USDHKD', logo: `${basePath}/logos/HKD.svg`, price: 7.8234, changeAmount: 0.0008, changePercent: 0.01, sparkline: spark(13, 1) },
      { name: 'USD/SGD', code: 'USDSGD', logo: `${basePath}/logos/SGD.svg`, price: 1.3456, changeAmount: -0.0021, changePercent: -0.16, sparkline: spark(14, -1) },
      { name: 'USD/MXN', code: 'USDMXN', logo: `${basePath}/logos/MXN.svg`, price: 16.789, changeAmount: 0.034, changePercent: 0.20, sparkline: spark(15, 1) },
      { name: 'USD/ZAR', code: 'USDZAR', logo: `${basePath}/logos/ZAR.svg`, price: 18.456, changeAmount: -0.078, changePercent: -0.42, sparkline: spark(16, -1) },
      { name: 'USD/TRY', code: 'USDTRY', logo: `${basePath}/logos/TRY.svg`, price: 32.456, changeAmount: 0.123, changePercent: 0.38, sparkline: spark(17, 1) },
      { name: 'USD/INR', code: 'USDINR', logo: `${basePath}/logos/INR.svg`, price: 83.45, changeAmount: -0.06, changePercent: -0.07, sparkline: spark(18, -1) },
      { name: 'USD/KRW', code: 'USDKRW', logo: `${basePath}/logos/KRW.svg`, price: 1345.67, changeAmount: 2.34, changePercent: 0.17, sparkline: spark(19, 1) },
      { name: 'USD/BRL', code: 'USDBRL', logo: `${basePath}/logos/BRL.svg`, price: 5.123, changeAmount: -0.012, changePercent: -0.23, sparkline: spark(20, -1) },
      { name: 'USD/RUB', code: 'USDRUB', logo: `${basePath}/logos/RUB.svg`, price: 92.34, changeAmount: 0.45, changePercent: 0.49, sparkline: spark(21, 1) },
      { name: 'EUR/CHF', code: 'EURCHF', logo: `${basePath}/logos/EUR.svg`, price: 0.9812, changeAmount: 0.0009, changePercent: 0.09, sparkline: spark(22, 1) },
      { name: 'EUR/CAD', code: 'EURCAD', logo: `${basePath}/logos/EUR.svg`, price: 1.489, changeAmount: -0.0034, changePercent: -0.23, sparkline: spark(23, -1) },
      { name: 'EUR/AUD', code: 'EURAUD', logo: `${basePath}/logos/EUR.svg`, price: 1.651, changeAmount: 0.0045, changePercent: 0.27, sparkline: spark(24, 1) },
      { name: 'GBP/AUD', code: 'GBPAUD', logo: `${basePath}/logos/GBP.svg`, price: 1.921, changeAmount: -0.008, changePercent: -0.41, sparkline: spark(25, -1) },
      { name: 'USD/SEK', code: 'USDSEK', logo: `${basePath}/logos/SEK.svg`, price: 10.567, changeAmount: 0.023, changePercent: 0.22, sparkline: spark(26, 1) },
      { name: 'USD/NOK', code: 'USDNOK', logo: `${basePath}/logos/NOK.svg`, price: 10.789, changeAmount: -0.034, changePercent: -0.31, sparkline: spark(27, -1) },
      { name: 'USD/DKK', code: 'USDDKK', logo: `${basePath}/logos/DKK.svg`, price: 6.876, changeAmount: 0.008, changePercent: 0.12, sparkline: spark(28, 1) },
      { name: 'USD/PLN', code: 'USDPLN', logo: `${basePath}/logos/PLN.svg`, price: 4.012, changeAmount: -0.012, changePercent: -0.30, sparkline: spark(29, -1) },
      { name: 'EUR/SEK', code: 'EURSEK', logo: `${basePath}/logos/EUR.svg`, price: 11.502, changeAmount: 0.045, changePercent: 0.39, sparkline: spark(30, 1) },
    ],
  },
  {
    slug: 'indices',
    label: 'Indices',
    gradient: 'from-indigo-500 to-purple-500',
    instruments: [
      { name: 'S&P 500', code: 'SPX', logo: `${basePath}/logos/SPX.svg`, price: 5234.56, changeAmount: 23.45, changePercent: 0.45, sparkline: spark(31, 1) },
      { name: 'US Tech 100', code: 'NDX', logo: `${basePath}/logos/NDX.svg`, price: 18456.7, changeAmount: -88.32, changePercent: -0.48, sparkline: spark(32, -1) },
      { name: 'Dow Jones', code: 'DJI', logo: `${basePath}/logos/DJI.svg`, price: 39102.34, changeAmount: 156.78, changePercent: 0.40, sparkline: spark(33, 1) },
      { name: 'NASDAQ Composite', code: 'IXIC', logo: `${basePath}/logos/IXIC.svg`, price: 16234.89, changeAmount: 72.34, changePercent: 0.45, sparkline: spark(34, 1) },
      { name: 'DAX 40', code: 'DAX', logo: `${basePath}/logos/DAX.svg`, price: 18456.12, changeAmount: -89.45, changePercent: -0.48, sparkline: spark(35, -1) },
      { name: 'FTSE 100', code: 'FTSE', logo: `${basePath}/logos/FTSE.svg`, price: 8234.56, changeAmount: 12.34, changePercent: 0.15, sparkline: spark(36, 1) },
      { name: 'Nikkei 225', code: 'N225', logo: `${basePath}/logos/N225.svg`, price: 38956.78, changeAmount: 234.56, changePercent: 0.61, sparkline: spark(37, 1) },
      { name: 'Hang Seng', code: 'HSI', logo: `${basePath}/logos/HSI.svg`, price: 17654.32, changeAmount: -123.45, changePercent: -0.69, sparkline: spark(38, -1) },
      { name: 'CAC 40', code: 'CAC', logo: `${basePath}/logos/CAC.svg`, price: 8123.45, changeAmount: 45.67, changePercent: 0.57, sparkline: spark(39, 1) },
      { name: 'ASX 200', code: 'ASX', logo: `${basePath}/logos/ASX.svg`, price: 7789.12, changeAmount: -23.45, changePercent: -0.30, sparkline: spark(40, -1) },
      { name: 'Euro Stoxx 50', code: 'SX5E', logo: `${basePath}/logos/SX5E.svg`, price: 4987.65, changeAmount: 18.34, changePercent: 0.37, sparkline: spark(41, 1) },
      { name: 'Shanghai Composite', code: 'SSEC', logo: `${basePath}/logos/SSEC.svg`, price: 3145.67, changeAmount: -8.92, changePercent: -0.28, sparkline: spark(42, -1) },
      { name: 'VIX', code: 'VIX', logo: `${basePath}/logos/VIX.svg`, price: 14.23, changeAmount: -0.34, changePercent: -2.33, sparkline: spark(43, -1) },
      { name: 'Russell 2000', code: 'RUT', logo: `${basePath}/logos/RUT.svg`, price: 2045.67, changeAmount: 12.45, changePercent: 0.61, sparkline: spark(44, 1) },
      { name: 'AEX', code: 'AEX', logo: `${basePath}/logos/AEX.svg`, price: 878.34, changeAmount: 4.56, changePercent: 0.52, sparkline: spark(45, 1) },
      { name: 'IBEX 35', code: 'IBEX', logo: `${basePath}/logos/IBEX.svg`, price: 11234.56, changeAmount: -56.78, changePercent: -0.50, sparkline: spark(46, -1) },
      { name: 'SMI', code: 'SMI', logo: `${basePath}/logos/SMI.svg`, price: 11890.34, changeAmount: 34.56, changePercent: 0.29, sparkline: spark(47, 1) },
      { name: 'TSMC Index', code: 'TSMC', logo: `${basePath}/logos/TSMC.svg`, price: 156.78, changeAmount: 2.34, changePercent: 1.52, sparkline: spark(48, 1) },
      { name: 'KOSPI', code: 'KS11', logo: `${basePath}/logos/KS11.svg`, price: 2567.89, changeAmount: -12.34, changePercent: -0.48, sparkline: spark(49, -1) },
      { name: 'NIFTY 50', code: 'NIFTY', logo: `${basePath}/logos/NIFTY.svg`, price: 22345.67, changeAmount: 89.12, changePercent: 0.40, sparkline: spark(50, 1) },
      { name: 'IBOVESPA', code: 'IBOV', logo: `${basePath}/logos/IBOV.svg`, price: 12890.45, changeAmount: -67.89, changePercent: -0.52, sparkline: spark(51, -1) },
      { name: 'TAIEX', code: 'TAIX', logo: `${basePath}/logos/TAIX.svg`, price: 20456.78, changeAmount: 123.45, changePercent: 0.61, sparkline: spark(52, 1) },
      { name: 'Jakarta Composite', code: 'JKSE', logo: `${basePath}/logos/JKSE.svg`, price: 7345.12, changeAmount: 23.45, changePercent: 0.32, sparkline: spark(53, 1) },
      { name: 'XTX Indices', code: 'XTR', logo: `${basePath}/logos/XTR.svg`, price: 567.89, changeAmount: -2.34, changePercent: -0.41, sparkline: spark(54, -1) },
      { name: 'CSI 300', code: 'CSI300', logo: `${basePath}/logos/CSI300.svg`, price: 3678.9, changeAmount: 12.34, changePercent: 0.34, sparkline: spark(55, 1) },
      { name: 'KOSDAQ', code: 'KOSP', logo: `${basePath}/logos/KOSP.svg`, price: 856.78, changeAmount: -4.56, changePercent: -0.53, sparkline: spark(56, -1) },
      { name: 'SET Index', code: 'SET', logo: `${basePath}/logos/SET.svg`, price: 1389.45, changeAmount: 6.78, changePercent: 0.49, sparkline: spark(57, 1) },
      { name: 'IPC Mexico', code: 'IPC', logo: `${basePath}/logos/IPC.svg`, price: 52345.67, changeAmount: 234.56, changePercent: 0.45, sparkline: spark(58, 1) },
      { name: 'BSE Sensex', code: 'BSE', logo: `${basePath}/logos/BSE.svg`, price: 73456.89, changeAmount: -234.56, changePercent: -0.32, sparkline: spark(59, -1) },
      { name: 'EGX 30', code: 'EGX30', logo: `${basePath}/logos/EGX30.svg`, price: 27890.45, changeAmount: 156.78, changePercent: 0.56, sparkline: spark(60, 1) },
    ],
  },
  {
    slug: 'commodities',
    label: 'Commodities',
    gradient: 'from-amber-500 to-orange-500',
    instruments: [
      { name: 'Gold', code: 'XAU', logo: `${basePath}/logos/Gold.svg`, price: 2345.67, changeAmount: 12.45, changePercent: 0.53, sparkline: spark(61, 1) },
      { name: 'Silver', code: 'XAG', logo: `${basePath}/logos/Silver.svg`, price: 28.9, changeAmount: -0.10, changePercent: -0.34, sparkline: spark(62, -1) },
      { name: 'Crude Oil WTI', code: 'WTI', logo: `${basePath}/logos/Oil.svg`, price: 78.45, changeAmount: 1.23, changePercent: 1.59, sparkline: spark(63, 1) },
      { name: 'Brent Oil', code: 'BRENT', logo: `${basePath}/logos/Brent.svg`, price: 82.34, changeAmount: 0.89, changePercent: 1.09, sparkline: spark(64, 1) },
      { name: 'Natural Gas', code: 'NGAS', logo: `${basePath}/logos/Gas.svg`, price: 2.34, changeAmount: -0.04, changePercent: -1.68, sparkline: spark(65, -1) },
      { name: 'Copper', code: 'XCU', logo: `${basePath}/logos/Copper.svg`, price: 4.56, changeAmount: 0.03, changePercent: 0.66, sparkline: spark(66, 1) },
      { name: 'Platinum', code: 'XPT', logo: `${basePath}/logos/Platinum.svg`, price: 1023.45, changeAmount: 8.67, changePercent: 0.85, sparkline: spark(67, 1) },
      { name: 'Palladium', code: 'XPD', logo: `${basePath}/logos/Palladium.svg`, price: 987.65, changeAmount: -12.34, changePercent: -1.23, sparkline: spark(68, -1) },
      { name: 'Wheat', code: 'WHEAT', logo: `${basePath}/logos/Wheat.svg`, price: 567.89, changeAmount: -3.45, changePercent: -0.60, sparkline: spark(69, -1) },
      { name: 'Corn', code: 'CORN', logo: `${basePath}/logos/Corn.svg`, price: 445.67, changeAmount: 2.34, changePercent: 0.53, sparkline: spark(70, 1) },
      { name: 'Coffee', code: 'KC', logo: `${basePath}/logos/Coffee.svg`, price: 234.56, changeAmount: 4.56, changePercent: 1.98, sparkline: spark(71, 1) },
      { name: 'Sugar', code: 'SUGAR', logo: `${basePath}/logos/Sugar.svg`, price: 21.34, changeAmount: -0.12, changePercent: -0.56, sparkline: spark(72, -1) },
      { name: 'Cotton', code: 'CTN', logo: `${basePath}/logos/Cotton.svg`, price: 78.9, changeAmount: 0.34, changePercent: 0.43, sparkline: spark(73, 1) },
      { name: 'Cocoa', code: 'CCA', logo: `${basePath}/logos/Cocoa.svg`, price: 4567.89, changeAmount: 23.45, changePercent: 0.51, sparkline: spark(74, 1) },
      { name: 'Orange Juice', code: 'OJ', logo: `${basePath}/logos/Orange.svg`, price: 345.67, changeAmount: -5.67, changePercent: -1.61, sparkline: spark(75, -1) },
      { name: 'Soybean', code: 'SYB', logo: `${basePath}/logos/Soybean.svg`, price: 1234.56, changeAmount: 12.34, changePercent: 1.01, sparkline: spark(76, 1) },
      { name: 'Gasoline', code: 'GSL', logo: `${basePath}/logos/Gasoline.svg`, price: 2.56, changeAmount: 0.04, changePercent: 1.59, sparkline: spark(77, 1) },
      { name: 'Heating Oil', code: 'HO', logo: `${basePath}/logos/HeatingOil.svg`, price: 2.67, changeAmount: -0.03, changePercent: -1.11, sparkline: spark(78, -1) },
      { name: 'Lead', code: 'PB', logo: `${basePath}/logos/Lead.svg`, price: 2123.45, changeAmount: 8.9, changePercent: 0.42, sparkline: spark(79, 1) },
      { name: 'Aluminum', code: 'AL', logo: `${basePath}/logos/Aluminum.svg`, price: 2345.67, changeAmount: -12.34, changePercent: -0.52, sparkline: spark(80, -1) },
      { name: 'Nickel', code: 'NI', logo: `${basePath}/logos/Nickel.svg`, price: 17890.45, changeAmount: 234.56, changePercent: 1.33, sparkline: spark(81, 1) },
      { name: 'Zinc', code: 'ZN', logo: `${basePath}/logos/Zinc.svg`, price: 2890.12, changeAmount: -23.45, changePercent: -0.80, sparkline: spark(82, -1) },
      { name: 'Uranium', code: 'UR', logo: `${basePath}/logos/Uranium.svg`, price: 78.9, changeAmount: 1.23, changePercent: 1.59, sparkline: spark(83, 1) },
      { name: 'Coal', code: 'CL', logo: `${basePath}/logos/Coal.svg`, price: 134.56, changeAmount: -1.34, changePercent: -0.99, sparkline: spark(84, -1) },
      { name: 'Lithium', code: 'LI', logo: `${basePath}/logos/Lithium.svg`, price: 89.34, changeAmount: 2.34, changePercent: 2.69, sparkline: spark(85, 1) },
      { name: 'Cobalt', code: 'CO', logo: `${basePath}/logos/Cobalt.svg`, price: 27890.45, changeAmount: -156.78, changePercent: -0.56, sparkline: spark(86, -1) },
      { name: 'Tin', code: 'SN', logo: `${basePath}/logos/Tin.svg`, price: 31456.78, changeAmount: 234.56, changePercent: 0.75, sparkline: spark(87, 1) },
      { name: 'Rubber', code: 'RBR', logo: `${basePath}/logos/Rubber.svg`, price: 178.9, changeAmount: -1.23, changePercent: -0.68, sparkline: spark(88, -1) },
      { name: 'Pulp', code: 'PLP', logo: `${basePath}/logos/Pulp.svg`, price: 567.89, changeAmount: 4.56, changePercent: 0.81, sparkline: spark(89, 1) },
      { name: 'Lumber', code: 'LMB', logo: `${basePath}/logos/Lumber.svg`, price: 456.78, changeAmount: -8.9, changePercent: -1.91, sparkline: spark(90, -1) },
    ],
  },
  {
    slug: 'crypto',
    label: 'Crypto',
    gradient: 'from-orange-500 to-yellow-400',
    instruments: [
      { name: 'Bitcoin', code: 'BTC', logo: `${basePath}/logos/BTC.svg`, price: 67234.5, changeAmount: -451.23, changePercent: -0.67, sparkline: spark(91, -1) },
      { name: 'Ethereum', code: 'ETH', logo: `${basePath}/logos/ETH.svg`, price: 3456.78, changeAmount: -34.45, changePercent: -0.99, sparkline: spark(92, -1) },
      { name: 'BNB', code: 'BNB', logo: `${basePath}/logos/BNB.svg`, price: 612.34, changeAmount: 8.45, changePercent: 1.40, sparkline: spark(93, 1) },
      { name: 'Solana', code: 'SOL', logo: `${basePath}/logos/SOL.svg`, price: 178.45, changeAmount: 4.56, changePercent: 2.62, sparkline: spark(94, 1) },
      { name: 'Tether', code: 'USDT', logo: `${basePath}/logos/USDT.svg`, price: 1.0002, changeAmount: 0.0001, changePercent: 0.01, sparkline: spark(95, 0) },
      { name: 'Ripple', code: 'XRP', logo: `${basePath}/logos/XRP.svg`, price: 0.5234, changeAmount: -0.008, changePercent: -1.50, sparkline: spark(96, -1) },
      { name: 'Cardano', code: 'ADA', logo: `${basePath}/logos/ADA.svg`, price: 0.4567, changeAmount: 0.012, changePercent: 2.70, sparkline: spark(97, 1) },
      { name: 'Dogecoin', code: 'DOGE', logo: `${basePath}/logos/DOGE.svg`, price: 0.1234, changeAmount: -0.003, changePercent: -2.37, sparkline: spark(98, -1) },
      { name: 'Polkadot', code: 'DOT', logo: `${basePath}/logos/DOT.svg`, price: 6.78, changeAmount: 0.12, changePercent: 1.80, sparkline: spark(99, 1) },
      { name: 'Avalanche', code: 'AVAX', logo: `${basePath}/logos/AVAX.svg`, price: 34.56, changeAmount: -0.78, changePercent: -2.21, sparkline: spark(100, -1) },
      { name: 'Chainlink', code: 'LINK', logo: `${basePath}/logos/LINK.svg`, price: 14.23, changeAmount: 0.45, changePercent: 3.27, sparkline: spark(101, 1) },
      { name: 'Polygon', code: 'MATIC', logo: `${basePath}/logos/MATIC.svg`, price: 0.789, changeAmount: -0.012, changePercent: -1.50, sparkline: spark(102, -1) },
      { name: 'Litecoin', code: 'LTC', logo: `${basePath}/logos/LTC.svg`, price: 84.56, changeAmount: 1.23, changePercent: 1.48, sparkline: spark(103, 1) },
      { name: 'Bitcoin Cash', code: 'BCH', logo: `${basePath}/logos/BCH.svg`, price: 456.78, changeAmount: -8.9, changePercent: -1.91, sparkline: spark(104, -1) },
      { name: 'Uniswap', code: 'UNI', logo: `${basePath}/logos/UNI.svg`, price: 9.87, changeAmount: 0.34, changePercent: 3.57, sparkline: spark(105, 1) },
      { name: 'Cosmos', code: 'ATOM', logo: `${basePath}/logos/ATOM.svg`, price: 8.9, changeAmount: -0.12, changePercent: -1.33, sparkline: spark(106, -1) },
      { name: 'Stellar', code: 'XLM', logo: `${basePath}/logos/XLM.svg`, price: 0.1123, changeAmount: 0.002, changePercent: 1.81, sparkline: spark(107, 1) },
      { name: 'NEAR Protocol', code: 'NEAR', logo: `${basePath}/logos/NEAR.svg`, price: 5.67, changeAmount: 0.23, changePercent: 4.23, sparkline: spark(108, 1) },
      { name: 'Aptos', code: 'APT', logo: `${basePath}/logos/APT.svg`, price: 9.78, changeAmount: -0.34, changePercent: -3.36, sparkline: spark(109, -1) },
      { name: 'Filecoin', code: 'FIL', logo: `${basePath}/logos/FIL.svg`, price: 5.34, changeAmount: 0.12, changePercent: 2.30, sparkline: spark(110, 1) },
      { name: 'Arbitrum', code: 'ARB', logo: `${basePath}/logos/ARB.svg`, price: 0.876, changeAmount: -0.023, changePercent: -2.56, sparkline: spark(111, -1) },
      { name: 'Optimism', code: 'OP', logo: `${basePath}/logos/OP.svg`, price: 1.78, changeAmount: 0.08, changePercent: 4.70, sparkline: spark(112, 1) },
      { name: 'Injective', code: 'INJ', logo: `${basePath}/logos/INJ.svg`, price: 23.45, changeAmount: 0.89, changePercent: 3.95, sparkline: spark(113, 1) },
      { name: 'Celestia', code: 'TIA', logo: `${basePath}/logos/TIA.svg`, price: 7.89, changeAmount: -0.34, changePercent: -4.13, sparkline: spark(114, -1) },
      { name: 'Sui', code: 'SUI', logo: `${basePath}/logos/SUI.svg`, price: 1.23, changeAmount: 0.05, changePercent: 4.24, sparkline: spark(115, 1) },
      { name: 'Sei', code: 'SEI', logo: `${basePath}/logos/SEI.svg`, price: 0.456, changeAmount: -0.012, changePercent: -2.56, sparkline: spark(116, -1) },
      { name: 'THORChain', code: 'RUNE', logo: `${basePath}/logos/RUNE.svg`, price: 4.56, changeAmount: 0.12, changePercent: 2.70, sparkline: spark(117, 1) },
      { name: 'Aave', code: 'AAVE', logo: `${basePath}/logos/AAVE.svg`, price: 89.34, changeAmount: -1.23, changePercent: -1.36, sparkline: spark(118, -1) },
      { name: 'Maker', code: 'MKR', logo: `${basePath}/logos/MKR.svg`, price: 2345.67, changeAmount: 34.56, changePercent: 1.49, sparkline: spark(119, 1) },
      { name: 'Pepe', code: 'PEPE', logo: `${basePath}/logos/PEPE.svg`, price: 0.0000089, changeAmount: -0.0000003, changePercent: -3.26, sparkline: spark(120, -1) },
    ],
  },
  {
    slug: 'stocks',
    label: 'Stocks',
    gradient: 'from-emerald-500 to-teal-500',
    instruments: [
      { name: 'Apple', code: 'AAPL', logo: `${basePath}/logos/AAPL.svg`, price: 189.45, changeAmount: 1.67, changePercent: 0.89, sparkline: spark(121, 1) },
      { name: 'Microsoft', code: 'MSFT', logo: `${basePath}/logos/MSFT.svg`, price: 412.34, changeAmount: 3.45, changePercent: 0.84, sparkline: spark(122, 1) },
      { name: 'Alphabet', code: 'GOOGL', logo: `${basePath}/logos/GOOGL.svg`, price: 178.23, changeAmount: -1.23, changePercent: -0.69, sparkline: spark(123, -1) },
      { name: 'Amazon', code: 'AMZN', logo: `${basePath}/logos/AMZN.svg`, price: 189.67, changeAmount: 2.34, changePercent: 1.25, sparkline: spark(124, 1) },
      { name: 'Meta', code: 'META', logo: `${basePath}/logos/META.svg`, price: 512.45, changeAmount: 8.67, changePercent: 1.72, sparkline: spark(125, 1) },
      { name: 'Tesla', code: 'TSLA', logo: `${basePath}/logos/TSLA.svg`, price: 234.56, changeAmount: -5.67, changePercent: -2.36, sparkline: spark(126, -1) },
      { name: 'NVIDIA', code: 'NVDA', logo: `${basePath}/logos/NVDA.svg`, price: 1234.78, changeAmount: 23.45, changePercent: 1.94, sparkline: spark(127, 1) },
      { name: 'Netflix', code: 'NFLX', logo: `${basePath}/logos/NFLX.svg`, price: 612.34, changeAmount: -4.56, changePercent: -0.74, sparkline: spark(128, -1) },
      { name: 'JPMorgan', code: 'JPM', logo: `${basePath}/logos/JPM.svg`, price: 198.76, changeAmount: 1.34, changePercent: 0.68, sparkline: spark(129, 1) },
      { name: 'Alibaba', code: 'BABA', logo: `${basePath}/logos/BABA.svg`, price: 78.45, changeAmount: 1.23, changePercent: 1.59, sparkline: spark(130, 1) },
      { name: 'Visa', code: 'V', logo: `${basePath}/logos/V.svg`, price: 278.34, changeAmount: -0.89, changePercent: -0.32, sparkline: spark(131, -1) },
      { name: 'Johnson & Johnson', code: 'JNJ', logo: `${basePath}/logos/JNJ.svg`, price: 156.78, changeAmount: 0.45, changePercent: 0.29, sparkline: spark(132, 1) },
      { name: 'Walmart', code: 'WMT', logo: `${basePath}/logos/WMT.svg`, price: 612.34, changeAmount: 4.56, changePercent: 0.75, sparkline: spark(133, 1) },
      { name: 'Disney', code: 'DIS', logo: `${basePath}/logos/DIS.svg`, price: 102.45, changeAmount: -1.23, changePercent: -1.19, sparkline: spark(134, -1) },
      { name: 'PayPal', code: 'PYPL', logo: `${basePath}/logos/PYPL.svg`, price: 62.34, changeAmount: 0.78, changePercent: 1.27, sparkline: spark(135, 1) },
      { name: 'Berkshire Hathaway', code: 'BRK', logo: `${basePath}/logos/BRK.svg`, price: 412.34, changeAmount: 2.34, changePercent: 0.57, sparkline: spark(136, 1) },
      { name: 'Mastercard', code: 'MA', logo: `${basePath}/logos/MA.svg`, price: 456.78, changeAmount: -2.34, changePercent: -0.51, sparkline: spark(137, -1) },
      { name: 'Procter & Gamble', code: 'PG', logo: `${basePath}/logos/PG.svg`, price: 167.89, changeAmount: 1.12, changePercent: 0.67, sparkline: spark(138, 1) },
      { name: 'Home Depot', code: 'HD', logo: `${basePath}/logos/HD.svg`, price: 345.67, changeAmount: 3.45, changePercent: 1.01, sparkline: spark(139, 1) },
      { name: 'Coca-Cola', code: 'KO', logo: `${basePath}/logos/KO.svg`, price: 62.34, changeAmount: -0.34, changePercent: -0.54, sparkline: spark(140, -1) },
      { name: 'PepsiCo', code: 'PEP', logo: `${basePath}/logos/PEP.svg`, price: 178.9, changeAmount: 0.89, changePercent: 0.50, sparkline: spark(141, 1) },
      { name: 'Salesforce', code: 'CRM', logo: `${basePath}/logos/CRM.svg`, price: 267.89, changeAmount: -3.45, changePercent: -1.27, sparkline: spark(142, -1) },
      { name: 'Adobe', code: 'ADBE', logo: `${basePath}/logos/ADBE.svg`, price: 534.56, changeAmount: 8.9, changePercent: 1.69, sparkline: spark(143, 1) },
      { name: 'Pfizer', code: 'PFE', logo: `${basePath}/logos/PFE.svg`, price: 27.89, changeAmount: -0.12, changePercent: -0.43, sparkline: spark(144, -1) },
      { name: 'Merck', code: 'MRK', logo: `${basePath}/logos/MRK.svg`, price: 123.45, changeAmount: 1.23, changePercent: 1.01, sparkline: spark(145, 1) },
      { name: 'AT&T', code: 'T', logo: `${basePath}/logos/T.svg`, price: 22.34, changeAmount: -0.08, changePercent: -0.36, sparkline: spark(146, -1) },
      { name: 'Verizon', code: 'VZ', logo: `${basePath}/logos/VZ.svg`, price: 41.23, changeAmount: 0.23, changePercent: 0.56, sparkline: spark(147, 1) },
      { name: 'ExxonMobil', code: 'XOM', logo: `${basePath}/logos/XOM.svg`, price: 112.34, changeAmount: -1.45, changePercent: -1.28, sparkline: spark(148, -1) },
      { name: 'Chevron', code: 'CVX', logo: `${basePath}/logos/CVX.svg`, price: 156.78, changeAmount: 1.67, changePercent: 1.08, sparkline: spark(149, 1) },
      { name: 'Boeing', code: 'BA', logo: `${basePath}/logos/BA.svg`, price: 178.9, changeAmount: -2.34, changePercent: -1.29, sparkline: spark(150, -1) },
    ],
  },
];

export const getCategory = (slug: string): CategoryMeta | undefined =>
  MARKET_CATEGORIES.find((c) => c.slug === slug);

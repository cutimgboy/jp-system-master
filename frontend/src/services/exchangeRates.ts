import apiClient, { extractData } from '../utils/api';
import { applyExchangeRates, restoreBaseCurrencies, type AdminExchangeRate } from '../utils/currencies';
import { devWarnOnce } from '../utils/devLog';

// 汇率数据：来自管理后台-资产管理-汇率管理页（1 USD 兑换该币种金额）。
// 后端接口尚未就绪时按约定结构对接、失败恢复兜底：币种切换禁用并回退 USD 展示。

export interface ExchangeRateRecord extends AdminExchangeRate {
  status?: 'active' | 'fallback';
  updatedTime?: string;
}

// 启动去重（P0）：App 启动 + 持仓页 + 订单详情页都会调用本方法，
// 用模块级 in-flight promise 合并并发请求；成功后 60s 内直接复用结果，避免短时间重复拉取
const REFRESH_TTL_MS = 60_000;
let inFlight: Promise<boolean> | null = null;
let lastAppliedAt = 0;

// 拉取并应用后台汇率：成功返回 true（币种列表已按后台配置重建）；
// 失败返回 false（已恢复兜底列表并回退 USD，币种切换入口应禁用）
export async function fetchAndApplyExchangeRates(): Promise<boolean> {
  if (inFlight) return inFlight;
  if (Date.now() - lastAppliedAt < REFRESH_TTL_MS) return true;
  inFlight = (async () => {
    try {
      const response = await apiClient.get('/api/exchange-rates');
      const data = extractData<ExchangeRateRecord[]>(response);
      if (!Array.isArray(data) || data.length === 0) {
        throw new Error('exchange-rates 返回结构不符合约定');
      }
      applyExchangeRates(data);
      lastAppliedAt = Date.now();
      return true;
    } catch (error) {
      devWarnOnce('[exchangeRates] 汇率接口不可用，恢复兜底汇率并回退 USD:', error);
      restoreBaseCurrencies();
      return false;
    }
  })();
  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}

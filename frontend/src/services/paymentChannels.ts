import apiClient, { extractData } from '../utils/api';
import { devWarnOnce } from '../utils/devLog';
import { fetchCountryConfigs, resolveActiveCountryMatched } from './countryConfig';

// 出入金渠道：来自管理后台-资产管理-出入金渠道配置页（用户侧查询接口，后端待补齐）。
// 前端用渠道的限额/费率/启用状态做提交校验与手续费展示；
// 接口不可用（游客/离线/后端未上线）时返回 null，调用方回退现有默认逻辑。

export interface PaymentChannel {
  id: number;
  /** 渠道类型：deposit=入金渠道，withdraw=出金渠道 */
  type: 'deposit' | 'withdraw';
  /** 渠道名称 */
  name: string;
  /** 收单机构 */
  provider?: string;
  /** 手续费率（%，按交易金额） */
  feeRate: number;
  /** 固定手续费（USD/笔，出金 OCT 用） */
  feeFixedUsd?: number | null;
  /** 单笔限额（USD） */
  perTxLimit: number;
  /** 日累计限额（USD） */
  dailyLimit: number;
  /** 3DS 验证（入金） */
  threeDs?: boolean;
  /** 原卡退回校验（出金，强制开启） */
  originalCardOnly?: boolean;
  /** 是否启用 */
  enabled: boolean;
  /** 收款账户信息（入金渠道下发，后台渠道配置补充字段） */
  systemBankName?: string;
  systemAccountName?: string;
  systemAccountNumber?: string;
}

function isValidChannel(data: any): data is PaymentChannel {
  return !!data && typeof data === 'object' && typeof data.perTxLimit === 'number';
}

// 后端布尔字段以 0/1 下发，统一归一化为 boolean；数值字段统一转 number
function normalizeChannel(raw: any): PaymentChannel {
  return {
    ...raw,
    enabled: raw.enabled === true || raw.enabled === 1,
    threeDs: raw.threeDs === true || raw.threeDs === 1,
    originalCardOnly: raw.originalCardOnly === true || raw.originalCardOnly === 1,
    feeRate: Number(raw.feeRate) || 0,
    feeFixedUsd: raw.feeFixedUsd == null ? null : Number(raw.feeFixedUsd),
    perTxLimit: Number(raw.perTxLimit) || 0,
    dailyLimit: Number(raw.dailyLimit) || 0
  };
}

// 入参国家兼容国家名与 ISO 码：用户资料存的是国家名（如「中国台湾」），
// 服务端渠道地区按 ISO 码（TW/VN...）匹配，先经开户国家配置解析成 countryCode 再请求。
// 此前直接传国家名 → regionCovers 永远匹配失败 → fail-closed 返回空 →
// 前端渲染写死兜底收款账户，后台调整收款方信息不生效。
// 未命中开户国家配置时返回 undefined：兜底国家（越南）的渠道地区与用户实际国家不符，
// 拿它的渠道配置展示/校验会导致地区和收款账户串号。
async function resolveCountryCode(country: string | null | undefined): Promise<string | undefined> {
  if (!country) return undefined;
  const configs = await fetchCountryConfigs();
  const { config, matched } = resolveActiveCountryMatched(configs, country);
  return matched ? config.countryCode : undefined;
}

// 获取指定类型的首个启用渠道；接口不可用、结构不符或无启用渠道时返回 null
export async function fetchPaymentChannel(type: 'deposit' | 'withdraw', country?: string | null): Promise<PaymentChannel | null> {
  try {
    const countryCode = await resolveCountryCode(country);
    // 国家码不可靠时不请求：服务端在缺少 country 时会下发所有地区的启用渠道，
    // 排序后的首个渠道可能属于其它国家（曾导致沙特用户看到中国渠道的收款账户「Stripe / 测试」）。
    if (!countryCode) {
      return null;
    }
    // 携带开户国家码：服务端按渠道地区（region）过滤，国家无匹配渠道时返回空（fail-closed）
    const response = await apiClient.get('/payment-channels', {
      params: { type, country: countryCode }
    });
    const data = extractData<PaymentChannel[]>(response);
    if (!Array.isArray(data)) {
      throw new Error('payment-channels 返回结构不符合约定');
    }
    const enabled = data.filter(isValidChannel).map(normalizeChannel).filter(item => item.enabled);
    return enabled.length > 0 ? enabled[0] : null;
  } catch (error) {
    devWarnOnce(`[paymentChannels] ${type} 渠道接口不可用，沿用默认逻辑:`, error);
    return null;
  }
}

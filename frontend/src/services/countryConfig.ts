import apiClient, { extractData } from '../utils/api';
import { foldCaseForCompare } from '../i18n/text';

// 开户国家配置：来自管理后台-前端数据配置-开户国家配置（APP 公开接口，游客态同样可拉取）。
// 驱动持仓页可切换币种/默认展示币种、出入金最低额度（USD 计价）；
// 接口不可用（后端未上线/离线）时回退越南 VN 兜底配置。

export interface CountryConfig {
  id: number;
  countryCode: string;
  dialCode: string;
  countryNameZh: string;
  countryNameEn: string;
  currencyCode: string;
  supported: boolean;
  defaultDisplayCurrency: string;
  switchableCurrencies: string[];
  displayDecimals: number;
  minDepositUsd: number;
  minWithdrawUsd: number;
  requireNationalityMatch: boolean;
  displayOrder: number;
  remark?: string | null;
}

// 兜底默认配置：与 admin 端 mock 的越南 VN 示例值保持同构
export const FALLBACK_COUNTRY_CONFIG: CountryConfig = {
  id: 1,
  countryCode: 'VN',
  dialCode: '+84',
  countryNameZh: '越南',
  countryNameEn: 'Vietnam',
  currencyCode: 'VND',
  supported: true,
  defaultDisplayCurrency: 'USD',
  switchableCurrencies: ['USD', 'USDT', 'VND'],
  displayDecimals: 0,
  minDepositUsd: 10,
  minWithdrawUsd: 50,
  requireNationalityMatch: false,
  displayOrder: 1,
  remark: null
};

// 后端布尔字段以 0/1 下发，统一归一化为 boolean；数值字段统一转 number（参照 paymentChannels.normalizeChannel）
function normalizeConfig(raw: any): CountryConfig {
  return {
    id: Number(raw?.id) || 0,
    countryCode: String(raw?.countryCode || '').trim().toUpperCase(),
    dialCode: String(raw?.dialCode || '').trim(),
    countryNameZh: String(raw?.countryNameZh || ''),
    countryNameEn: String(raw?.countryNameEn || ''),
    currencyCode: String(raw?.currencyCode || '').trim().toUpperCase(),
    supported: raw?.supported === true || Number(raw?.supported) === 1,
    defaultDisplayCurrency: String(raw?.defaultDisplayCurrency || 'USD').trim().toUpperCase(),
    switchableCurrencies: Array.isArray(raw?.switchableCurrencies)
      ? raw.switchableCurrencies.map((item: any) => String(item).trim().toUpperCase()).filter(Boolean)
      : [],
    displayDecimals: Number(raw?.displayDecimals) || 0,
    minDepositUsd: Number(raw?.minDepositUsd) || 0,
    minWithdrawUsd: Number(raw?.minWithdrawUsd) || 0,
    requireNationalityMatch: raw?.requireNationalityMatch === true || Number(raw?.requireNationalityMatch) === 1,
    displayOrder: Number(raw?.displayOrder) || 0,
    remark: raw?.remark ?? null
  };
}

// 按当前语言取国家名称：中文（简/繁）用后台配置的中文名，其他语言用英文名（后台仅维护中英两个名称）
export function countryNameFor(config: CountryConfig, language?: string | null): string {
  const lang = (language || '').trim().toLowerCase();
  if (lang.startsWith('zh')) {
    return config.countryNameZh || config.countryNameEn;
  }
  return config.countryNameEn || config.countryNameZh;
}

// 国家/地区区号列表变更频率极低：本地缓存 24h，避免每次进登录页都请求后台。
// 缓存策略 v2：key 带版本号（升级即废弃旧坏缓存）+ 条数下限校验（少于下限视为截断/写坏，不使用不落盘）。
// 历史问题：v1 校验只查 length===0，接口返回被截断的单条列表（只剩越南 +84）曾被写入缓存并直接使用。
const COUNTRY_CONFIG_CACHE_KEY = 'jp_country_configs_cache_v2';
const COUNTRY_CONFIG_CACHE_TTL = 24 * 60 * 60 * 1000;
// 完整开户国家列表远多于此值；少于该值的缓存/响应一律视为损坏数据
const COUNTRY_CONFIG_MIN_COUNT = 10;

// 单条记录结构校验：缺 countryCode/dialCode 的记录无法用于区号选择，整份视为无效
function isValidCountryConfigItem(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const record = item as Partial<CountryConfig>;
  return typeof record.countryCode === 'string' && record.countryCode.length > 0
    && typeof record.dialCode === 'string' && record.dialCode.length > 0;
}

function readCountryConfigCache(): CountryConfig[] | null {
  try {
    const raw = localStorage.getItem(COUNTRY_CONFIG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { cachedAt?: number; list?: CountryConfig[] };
    if (!Array.isArray(parsed?.list)) return null;
    // 条数下限校验：坏缓存（截断/只剩兜底单条）直接判无效，宁可重新拉接口也不展示残缺列表
    if (parsed.list.length < COUNTRY_CONFIG_MIN_COUNT) return null;
    if (parsed.list.some(item => !isValidCountryConfigItem(item))) return null;
    if (typeof parsed.cachedAt !== 'number' || Date.now() - parsed.cachedAt > COUNTRY_CONFIG_CACHE_TTL) return null;
    return parsed.list;
  } catch {
    return null;
  }
}

function writeCountryConfigCache(list: CountryConfig[]) {
  // 源头防住：仅当列表条数达标且每条字段有效才落盘；响应解析异常/截断的数据绝不写入缓存
  if (!Array.isArray(list) || list.length < COUNTRY_CONFIG_MIN_COUNT) return;
  if (list.some(item => !isValidCountryConfigItem(item))) return;
  try {
    localStorage.setItem(COUNTRY_CONFIG_CACHE_KEY, JSON.stringify({ cachedAt: Date.now(), list }));
  } catch {
    /* 存储不可用时静默忽略，下次仍走接口 */
  }
}

// 本地缓存即时读取：命中返回完整缓存列表，未命中/过期/损坏返回空数组（由调用方决定兜底）
export function getCachedCountryConfigs(): CountryConfig[] {
  return readCountryConfigCache() ?? [];
}

export interface CountryConfigsFetchResult {
  list: CountryConfig[];
  /** 接口是否成功；false 表示回退到了缓存或兜底配置，调用方据此展示加载失败/重试态 */
  ok: boolean;
}

// ===== stale-while-revalidate：缓存期内后台配置被修改时，静默刷新并通知订阅方重新应用 =====
// 背景：此前 24h 缓存期内后台更新配置（如给马来西亚加 MYR），客户端一直读旧缓存，
// 用户国家匹配失败回退越南白名单（USD/USDT/VND），新币种最长 24h 不生效。

// 后台静默刷新去重（多页面同时触发时只发一次请求）
let backgroundRefreshPromise: Promise<CountryConfigsFetchResult | null> | null = null;
// 上次通知的列表快照：刷新结果与上次相同时不通知，避免订阅方无谓重渲染
let lastNotifiedSnapshot = '';
type CountryConfigsListener = (list: CountryConfig[]) => void;
const countryConfigListeners = new Set<CountryConfigsListener>();

// 订阅后台配置更新（SWR 刷新且列表有变化时触发）；返回取消订阅函数
export function subscribeCountryConfigsUpdated(listener: CountryConfigsListener): () => void {
  countryConfigListeners.add(listener);
  return () => {
    countryConfigListeners.delete(listener);
  };
}

function notifyCountryConfigsUpdated(list: CountryConfig[]) {
  countryConfigListeners.forEach(listener => {
    try {
      listener(list);
    } catch (error) {
      console.warn('[countryConfig] 配置更新回调异常:', error);
    }
  });
}

// 缓存命中时的后台静默刷新：成功且列表有变化时写缓存（fetch 内部已写）并通知订阅方；
// 失败保持静默（缓存仍有效，不打扰用户）
function revalidateCountryConfigsInBackground() {
  if (backgroundRefreshPromise) return;
  backgroundRefreshPromise = fetchCountryConfigsWithStatus({ refresh: true })
    .then(result => {
      if (!result.ok) return result;
      const snapshot = JSON.stringify(result.list);
      if (snapshot !== lastNotifiedSnapshot) {
        lastNotifiedSnapshot = snapshot;
        notifyCountryConfigsUpdated(result.list);
      }
      return result;
    })
    .catch((): CountryConfigsFetchResult | null => null)
    .finally(() => {
      backgroundRefreshPromise = null;
    });
}

// 拉取支持开户的国家配置列表（带成功标记）。
// 接口不可用或结构不符时：优先回退有效本地缓存（避免把已展示的完整列表覆盖成单条兜底），
// 无缓存才回退兜底列表（VN），并始终 console 记录（含生产环境），便于排查兜底生效原因。
// refresh=true 跳过本地缓存直接走接口（用于后台静默刷新，保证列表始终最新最全）
export async function fetchCountryConfigsWithStatus(options?: { refresh?: boolean }): Promise<CountryConfigsFetchResult> {
  if (!options?.refresh) {
    const cached = readCountryConfigCache();
    if (cached) {
      // stale-while-revalidate：先用缓存即时返回，同时后台静默刷新，
      // 管理后台在缓存期内修改的配置（币种白名单/额度等）无需等 24h TTL 即可生效
      revalidateCountryConfigsInBackground();
      return { list: cached, ok: true };
    }
  }
  try {
    const response = await apiClient.get('/api/config/countries');
    const data = extractData<CountryConfig[]>(response);
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error('country-config 返回结构不符合约定');
    }
    // 剔除单条无效记录（如后台漏配 dialCode 的国家），避免一条脏数据拖垮整份列表：
    // 此前整份拒绝会让 writeCountryConfigCache 永远拒写 → 24h 缓存永久失效 → SWR 无法回写
    const sanitized = data.map(normalizeConfig).filter(isValidCountryConfigItem).filter(item => item.countryCode);
    if (data.length !== sanitized.length) {
      console.warn(`[countryConfig] 丢弃 ${data.length - sanitized.length} 条无效国家配置（缺 countryCode/dialCode）`);
    }
    if (sanitized.length < COUNTRY_CONFIG_MIN_COUNT) {
      throw new Error(`country-config 有效记录不足（${sanitized.length}）`);
    }
    writeCountryConfigCache(sanitized);
    return { list: sanitized, ok: true };
  } catch (error) {
    console.warn('[countryConfig] 开户国家配置接口不可用:', error);
    const cached = readCountryConfigCache();
    if (cached) {
      return { list: cached, ok: false };
    }
    return { list: [FALLBACK_COUNTRY_CONFIG], ok: false };
  }
}

// 拉取支持开户的国家配置列表：仅返回列表（兼容既有调用方），失败时回退缓存或兜底配置
export async function fetchCountryConfigs(options?: { refresh?: boolean }): Promise<CountryConfig[]> {
  const { list } = await fetchCountryConfigsWithStatus(options);
  return list;
}

// 历史数据国家名别名（与 account-open/service.ts COUNTRY_NAME_ALIASES 同源的双向等价组）：
// 用户资料存量可能存「中国」（开户前端列表名），后台配置行名为「中国大陆」；
// 不做别名等价会匹配失败 → 回退 displayOrder 最小的国家（越南），导致最低入金/币种白名单套错国家
const COUNTRY_NAME_ALIAS_GROUPS: string[][] = [
  ['中国', '中国大陆'],
  ['阿联酋', '阿拉伯联合酋长国'],
];

// 待匹配名的候选集：原名 + 别名组展开（用于双向等价匹配）
function countryNameCandidates(wanted: string): string[] {
  const candidates = [wanted];
  for (const group of COUNTRY_NAME_ALIAS_GROUPS) {
    if (group.includes(wanted)) candidates.push(...group);
  }
  return candidates;
}

// 单条配置与候选名的匹配（代码/中文名/英文名，与后端 buildUserInfo 匹配口径一致）
function matchesCountry(item: CountryConfig, candidates: string[]): boolean {
  return candidates.some(candidate =>
    candidate.toUpperCase() === item.countryCode
    || candidate === item.countryNameZh
    || foldCaseForCompare(candidate) === foldCaseForCompare(item.countryNameEn));
}

// 解析活跃国家配置：登录用户 country 匹配（兼容代码 TH / 中文名 泰国 / 英文名 Thailand，
// 开户资料存量数据可能存名称而非代码，与后端 buildUserInfo 的匹配口径一致）
// → supported 中 displayOrder 最小 → 兜底 VN
export function resolveActiveCountry(configs: CountryConfig[], userCountry?: string | null): CountryConfig {
  const supported = configs.filter(item => item.supported);
  const wanted = String(userCountry || '').trim();
  if (wanted) {
    const matched = supported.find(item => matchesCountry(item, countryNameCandidates(wanted)));
    if (matched) return matched;
  }
  if (supported.length > 0) {
    return supported.reduce((min, item) => (item.displayOrder < min.displayOrder ? item : min), supported[0]);
  }
  return FALLBACK_COUNTRY_CONFIG;
}

/**
 * 解析用户国家并标记是否真实匹配到后台配置。
 * 展示币种白名单只应作用于「明确匹配」的国家：国家为空（未开户）或配置缺失时，
 * 若套用兜底国家（越南 displayOrder=1）的白名单 [USD,USDT,VND]，会把跨账号继承的
 * VND 脏数据合法化（白名单包含 VND，保护性改写不触发），导致新用户默认币种错误——
 * 调用方在 matched=false 时应解除白名单约束，回到全量币种 + 默认 USD。
 */
export function resolveActiveCountryMatched(
  configs: CountryConfig[],
  userCountry?: string | null,
): { config: CountryConfig; matched: boolean } {
  const supported = configs.filter(item => item.supported);
  const wanted = String(userCountry || '').trim();
  if (wanted) {
    const matched = supported.find(item => matchesCountry(item, countryNameCandidates(wanted)));
    if (matched) return { config: matched, matched: true };
  }
  const fallback = supported.length > 0
    ? supported.reduce((min, item) => (item.displayOrder < min.displayOrder ? item : min), supported[0])
    : FALLBACK_COUNTRY_CONFIG;
  return { config: fallback, matched: false };
}

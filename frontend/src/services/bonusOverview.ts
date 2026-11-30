import apiClient, { extractData } from '../utils/api';
import { fetchAssetDetail } from './assetDetail';
import { devWarnOnce } from '../utils/devLog';

// 增金奖励说明页数据：来自管理后台-用户管理-用户详情页-资产详情 + 赠金明细（真实账户口径）。
// 资金情况 ← GET /account/asset-detail（含赠金字段）；
// 增金明细 ← GET /account/bonus-records（与管理后台 admin/users/:id/bonus-records 同结构，接口后端待补齐）。
// 任一接口不可用或结构不符时返回 null，调用方回退本地演示数据，保证页面不白屏。

export interface BonusOverviewItem {
  id: number;
  /** 正数为赠金入账，负数为赠金扣除 */
  amount: number;
  /** 来源文案（后台来源枚举的中文文案） */
  source: string;
  /** 说明（人工发放/扣减取操作原因规范文案，其余取后台备注 remark） */
  condition: string;
  /** 操作原因标识（人工发放/扣减），如 complaint_compensation；非人工操作为空 */
  reasonKey?: string;
  /** 展示时间（YYYY/M/D） */
  time: string;
  /** earn = 赠金入账；deduct = 赠金扣除 */
  type: 'earn' | 'deduct';
}

export interface BonusOverview {
  /** 已解锁赠金 */
  unlockedBonus: number;
  /** 当前总赠金（已解锁 + 冻结 + 待解锁） */
  totalBonus: number;
  /** 待解锁赠金 */
  lockedBonus: number;
  /** 累计真实入金 */
  totalDeposit: number;
  /** 可用余额（赠金解锁的抵押物：1 USD 可用余额最多抵押解锁 4 USD 赠金） */
  availableBalance: number;
  /** 解锁全部待解锁赠金，可用余额还需补充的金额（按 1:4 抵押规则推导） */
  needDeposit: number;
  /** 增金明细（仅已入账/扣除记录） */
  details: BonusOverviewItem[];
}

// 后台赠金台账来源枚举 → 前端展示文案（与管理后台-用户详情-赠金明细页一致）
const BONUS_SOURCE_KEYS: Record<string, string> = {
  activity: '活动发放',
  task: '任务奖励',
  invite: '邀请奖励',
  manual: '人工发放',
  trade_deduct: '交易扣除',
  manual_deduct: '人工扣除'
};

interface BonusRecord {
  id: number;
  accountType?: string;
  entryType: 'grant' | 'deduct';
  source: string;
  amount: number;
  balanceAfter?: number;
  /** 仅新增记录：已入账/待领取/已失效（未入账不计赠金余额） */
  claimState?: 'credited' | 'claimable' | 'expired';
  remark?: string;
  /** 操作原因标识（人工发放/扣减），APP 按语言翻译展示 */
  reasonKey?: string;
  createTime: string;
}

// 后台人工发放/扣减操作原因标识 → 中文规范文案（作为 i18n key，经 tx() 按语言翻译，未配置回退中文）
const BONUS_REASON_KEY_TEXT: Record<string, string> = {
  complaint_compensation: '客诉补偿',
  disconnection_compensation: '断联补偿',
  incident_compensation: '事故补偿',
  activity_reissue: '活动补发',
  retention_care: '留存挽留',
  vip_care: '会员关怀',
  festival_benefit: '节日福利',
  risk_recovery: '风控追回',
  mistaken_grant_revocation: '误发回收',
  activity_reward_withdrawal: '活动奖励撤回',
  violation_confiscation: '违规处罚没收',
  system_correction: '系统故障冲正',
  other: '其他',
};

// 台账时间 → 展示 "2026/10/13"（明细列表只展示日期；兼容 "YYYY-MM-DD HH:mm:ss" 与 ISO UTC 串，按本地时区展示）
const formatRecordTime = (createTime: string) => {
  const raw = String(createTime || '');
  const dateOnly = raw.split(' ')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
    return dateOnly.split('-').join('/');
  }
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}/${parsed.getMonth() + 1}/${parsed.getDate()}`;
  }
  return raw;
};

// 获取赠金台账；接口不可用或结构不符时抛错
async function fetchBonusRecords(accountType: 'demo' | 'real'): Promise<BonusRecord[]> {
  const response = await apiClient.get('/account/bonus-records', {
    params: { accountType }
  });
  const data = extractData<BonusRecord[]>(response);
  if (!Array.isArray(data)) {
    throw new Error('bonus-records 返回结构不符合约定');
  }
  return data;
}

// 组装增金奖励说明页数据；资产详情或台账任一不可用时返回 null（整页回退演示数据）
export async function fetchBonusOverview(accountType: 'demo' | 'real'): Promise<BonusOverview | null> {
  try {
    const assetDetail = await fetchAssetDetail(accountType);
    if (!assetDetail) {
      return null;
    }
    const records = await fetchBonusRecords(accountType);

    // 展示防御：历史脏数据可能把赠金字段写成负数（重复结算已修复），负值按 0 展示
    const clampNonNeg = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0);
    const unlockedBonus = clampNonNeg(Number(assetDetail.unlockedBonus || 0));
    const frozenBonus = clampNonNeg(Number(assetDetail.frozenBonus || 0));
    // 待解锁赠金：后台按赠金上限规则（可用余额×4 抵押）推导下发；字段未补齐时按 0 处理
    const pendingBonus = clampNonNeg(Number(assetDetail.pendingBonus || 0));
    const totalDeposit = clampNonNeg(Number(assetDetail.totalDeposit || 0));
    // 可用余额（展示口径）= 真实余额 + 已激活赠金 − 正在交易中的订单冻结资金（后台 getAvailableBalance 新公式）
    const availableBalance = clampNonNeg(Number(assetDetail.availableBalance || 0));
    // 赠金 1:4 抵押的抵押物是真实资金（可取金额 = balance − frozenBalance，不含赠金），
    // 解锁全部待解锁赠金需可取金额 ≥ (已解锁+冻结+待解锁) ÷ 4，needDeposit = 缺口上取整
    const withdrawableBalance = clampNonNeg(
      Number(assetDetail.balance || 0) - clampNonNeg(Number(assetDetail.frozenBalance || 0)),
    );
    const needDeposit = Math.max(
      0,
      Math.ceil((unlockedBonus + frozenBonus + pendingBonus) / 4 - withdrawableBalance),
    );

    // 明细仅展示已入账的新增记录与扣除记录；待领取/已失效未入账，不计入赠金。
    // 活动类直发（新手/挑战/打卡/邀请）claimState 为 null，但资金已入账（待解锁口径），需一并展示。
    const details: BonusOverviewItem[] = records
      .filter(record => record.entryType === 'deduct' || record.claimState !== 'claimable' && record.claimState !== 'expired')
      .map(record => ({
        id: record.id,
        amount: record.entryType === 'deduct'
          ? -Math.abs(Number(record.amount || 0))
          : Math.abs(Number(record.amount || 0)),
        source: BONUS_SOURCE_KEYS[record.source] || record.source,
        // 说明文案：人工发放/扣减优先取操作原因规范文案（reasonKey → 中文短语 → tx() 多语言）；
        // 其余取后台备注 remark，并去除尾部的（…）括号说明（如「进入待解锁，可取金额达标后自动解锁」），
        // 主文案经 tx() 按语言翻译（i18n 配置了对应 key 时生效，未配置回退中文）
        condition:
          (record.reasonKey && BONUS_REASON_KEY_TEXT[record.reasonKey]) ||
          String(record.remark || '').replace(/\s*[（(][^）)]*[）)]$/, '').trim() ||
          '',
        reasonKey: record.reasonKey || undefined,
        time: formatRecordTime(record.createTime),
        type: (record.entryType === 'deduct' ? 'deduct' : 'earn') as 'earn' | 'deduct'
      }))
      .sort((a, b) => b.id - a.id);

    return {
      unlockedBonus,
      totalBonus: unlockedBonus + frozenBonus + pendingBonus,
      lockedBonus: pendingBonus,
      totalDeposit,
      availableBalance,
      needDeposit,
      details
    };
  } catch (error) {
    devWarnOnce('[bonusOverview] 增金数据接口不可用，沿用本地演示数据:', error);
    return null;
  }
}

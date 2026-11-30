import apiClient, { extractData } from '../utils/api';
import { devWarnOnce } from '../utils/devLog';

// 用户资产详情：来自管理后台-用户管理-用户详情页-资产详情分类（USD 基准）。
// 仅用于填充持仓页资产卡片现有展示字段；接口不可用时回退既有 /trade/dashboard 数据流。

export interface AssetDetail {
  /** 余额 */
  balance: number;
  /** 冻结中 */
  frozenBalance: number;
  /** 可用余额 */
  availableBalance: number;
  /** 累计盈亏（净资产口径） */
  totalProfitLoss: number;
  /** 已解锁赠金 */
  unlockedBonus: number;
  /** 冻结赠金 */
  frozenBonus: number;
  /** 累计已扣赠金 */
  deductedBonus: number;
  /** 待解锁赠金（后台按「可用余额×4 = 赠金上限」抵押规则推导，字段后台待补齐时按 0 处理） */
  pendingBonus?: number;
  /** 累计入金 */
  totalDeposit: number;
  /** 累计出金 */
  totalWithdrawal: number;
  /** 累计盈利 */
  totalProfit: number;
  /** 累计亏损 */
  totalLoss: number;
}

function isValidAssetDetail(data: any): data is AssetDetail {
  return !!data && typeof data === 'object' && typeof data.balance === 'number';
}

// 获取指定账户类型的资产详情；接口不可用或结构不符时返回 null
export async function fetchAssetDetail(accountType: 'demo' | 'real'): Promise<AssetDetail | null> {
  try {
    const response = await apiClient.get('/account/asset-detail', {
      params: { accountType }
    });
    const data = extractData<AssetDetail>(response);
    if (!isValidAssetDetail(data)) {
      throw new Error('asset-detail 返回结构不符合约定');
    }
    return data;
  } catch (error) {
    devWarnOnce('[assetDetail] 资产详情接口不可用，沿用持仓摘要数据:', error);
    return null;
  }
}

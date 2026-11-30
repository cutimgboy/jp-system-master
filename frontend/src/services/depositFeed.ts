import apiClient, { extractData } from '../utils/api';
import { devWarnOnce } from '../utils/devLog';

// 用户入金数据（轮播播报）：与后台管理系统-前端数据配置-用户入金数据配置页约定的对接结构。
// 接口不可用时返回空数组（展示端停止滚动并显示占位符），绝不本地伪造播报数据。

export interface DepositFeedItem {
  id: number;
  /** 展示时间（HH:mm，轮播文案开头的时间） */
  time: string;
  /** 匿名展示名，如 138****22、L*** */
  maskedName: string;
  /** 国籍（ISO 3166-1 alpha-2 代码，如 VN/TH/CN；语言中立，APP 按代码映射国旗，不作为文本展示） */
  nationality: string;
  /** 金额币种代码（USD/VND/THB/IDR/PHP/INR） */
  currency: string;
  /** 入金金额（按配置币种计价） */
  amount: number;
  /** 已解锁奖励金额（同币种） */
  rewardAmount: number;
  /** 展示顺序（前端按此顺序循环轮播） */
  displayOrder?: number;
  enabled?: boolean;
  createdTime?: string;
}

// 币种代码 → 展示符号（与后台 depositFeedCurrencyOptions 一致）
export const depositFeedCurrencySymbols: Record<string, string> = {
  USD: '$',
  VND: '₫',
  THB: '฿',
  IDR: 'Rp',
  PHP: '₱',
  INR: '₹',
};

function isValidFeed(list: any): list is DepositFeedItem[] {
  return Array.isArray(list) && list.every(item =>
    item && typeof item === 'object' &&
    typeof item.maskedName === 'string' &&
    typeof item.amount === 'number'
  );
}

// 获取入金动态：接口不可用或结构不符时返回空数组（前端停止滚动、显示占位符，等待轮询恢复）
// 仅下发 enabled !== false 的条目，并按 displayOrder 升序排列
export async function fetchDepositFeed(): Promise<DepositFeedItem[]> {
  try {
    const response = await apiClient.get('/api/frontend-config/deposit-feed');
    const data = extractData<DepositFeedItem[]>(response);
    if (!isValidFeed(data)) {
      throw new Error('deposit-feed 返回结构不符合约定');
    }
    return data
      .filter(item => item.enabled !== false)
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  } catch (error) {
    devWarnOnce('[depositFeed] 入金动态接口不可用，停止滚动展示:', error);
    return [];
  }
}

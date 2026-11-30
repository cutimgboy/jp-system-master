import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { devWarnOnce } from '../utils/devLog';
import { apiClient, extractData } from '../utils/api';
import { track } from '../utils/track';
import { useAuth } from './AuthContext';
import { tx } from "../i18n/text";
type AccountType = 'demo' | 'real';
interface Account {
  id: number;
  accountType: AccountType;
  balance: number;
  frozenBalance: number;
}
interface AccountContextType {
  accountType: AccountType;
  accountId: number | null;
  /** 模拟账户 id：交易引导等场景强制使用模拟账户下单 */
  demoAccountId: number | null;
  currentAccount: Account | null;
  setAccountType: (type: AccountType) => void;
  refreshAccount: () => Promise<void>;
}
const AccountContext = createContext<AccountContextType | undefined>(undefined);
export function AccountProvider({
  children
}: {
  children: ReactNode;
}) {
  const {
    token
  } = useAuth();
  const [accountType, setAccountTypeState] = useState<AccountType>(() => {
    // 从 localStorage 读取保存的账户类型
    const saved = localStorage.getItem('accountType');
    return saved === 'demo' || saved === 'real' ? saved : 'demo';
  });
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [currentAccount, setCurrentAccount] = useState<Account | null>(null);

  // 获取用户的所有账户
  const fetchAccounts = async () => {
    try {
      const response = await apiClient.get('/account/list');

      // 使用 extractData 自动处理数据格式
      let accountList = extractData(response) || [];

      // 确保 accountList 是数组
      if (!Array.isArray(accountList)) {
        devWarnOnce(tx("账户列表不是数组,使用空数组"));
        accountList = [];
      }
      setAccounts(accountList);

      // 根据当前选择的账户类型，设置当前账户
      if (accountList.length > 0) {
        const account = accountList.find((acc: Account) => acc.accountType === accountType);
        setCurrentAccount(account || null);
      } else {
        setCurrentAccount(null);
      }
    } catch (error) {
      devWarnOnce(tx("获取账户列表失败:"), error);
      setAccounts([]);
      setCurrentAccount(null);
    }
  };

  // 刷新当前账户信息
  const refreshAccount = async () => {
    await fetchAccounts();
  };

  // 初始化时获取账户列表（仅在已登录时）
  useEffect(() => {
    if (token) {
      fetchAccounts();
    }
  }, [token]);

  // 当账户类型改变时，更新当前账户
  useEffect(() => {
    const account = accounts.find(acc => acc.accountType === accountType);
    setCurrentAccount(account || null);
  }, [accountType, accounts]);

  // 当账户类型改变时，保存到 localStorage
  const setAccountType = (type: AccountType) => {
    // account_type_switch：模拟/真实账户切换（账户迁移路径：manual 触发）
    const previous = accountType;
    setAccountTypeState(type);
    localStorage.setItem('accountType', type);
    if (previous && previous !== type) {
      track('account_type_switch', { from: previous, to: type, trigger: 'manual' });
    }
  };
  return <AccountContext.Provider value={{
    accountType,
    accountId: currentAccount?.id || null,
    demoAccountId: accounts.find(acc => acc.accountType === 'demo')?.id || null,
    currentAccount,
    setAccountType,
    refreshAccount
  }}>
      {children}
    </AccountContext.Provider>;
}
export function useAccount() {
  const context = useContext(AccountContext);
  if (context === undefined) {
    throw new Error('useAccount must be used within an AccountProvider');
  }
  return context;
}

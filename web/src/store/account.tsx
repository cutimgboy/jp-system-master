import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiClient, extractData } from '../lib/api';
import type { AccountRecord, AccountType } from '../lib/types';
import { useAuth } from './auth';

const ACCOUNT_TYPE_KEY = 'jpm_web_account_type';

interface AccountContextValue {
  accountType: AccountType;
  setAccountType: (type: AccountType) => void;
  accounts: AccountRecord[];
  currentAccount: AccountRecord | null;
  refresh: () => Promise<void>;
}

const AccountContext = createContext<AccountContextValue | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const [accountType, setAccountTypeState] = useState<AccountType>(() => {
    const saved = localStorage.getItem(ACCOUNT_TYPE_KEY);
    return saved === 'demo' || saved === 'real' ? saved : 'real';
  });
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);

  const fetchAccounts = useCallback(async () => {
    if (!token) return;
    try {
      const response = await apiClient.get('/account/list');
      const list = extractData<AccountRecord[]>(response);
      setAccounts(Array.isArray(list) ? list : []);
    } catch {
      setAccounts([]);
    }
  }, [token]);

  useEffect(() => {
    void fetchAccounts();
  }, [fetchAccounts]);

  // 真实账户不存在时回退模拟账户，避免顶部资产卡空白
  useEffect(() => {
    if (accounts.length === 0) return;
    if (!accounts.some((account) => account.accountType === accountType)) {
      setAccountTypeState(accounts[0].accountType);
    }
  }, [accounts, accountType]);

  const setAccountType = useCallback((type: AccountType) => {
    setAccountTypeState(type);
    localStorage.setItem(ACCOUNT_TYPE_KEY, type);
  }, []);

  const currentAccount = useMemo(
    () => accounts.find((account) => account.accountType === accountType) ?? null,
    [accounts, accountType],
  );

  const value = useMemo<AccountContextValue>(
    () => ({ accountType, setAccountType, accounts, currentAccount, refresh: fetchAccounts }),
    [accountType, setAccountType, accounts, currentAccount, fetchAccounts],
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountContextValue {
  const context = useContext(AccountContext);
  if (!context) throw new Error('useAccount must be used within AccountProvider');
  return context;
}

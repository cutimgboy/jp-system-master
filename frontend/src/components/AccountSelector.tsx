import { useState, useEffect, useRef } from 'react';
import { devWarnOnce } from '../utils/devLog';
import { ChevronDown } from 'lucide-react';
import apiClient, { extractData } from '../utils/api';
import { tx } from '../i18n/text';
import { getCurrentDisplayCurrency, DISPLAY_CURRENCY_CHANGE_EVENT } from '../utils/currencies';
import { CurrencyAmount } from './CurrencyAmount';
import { AccountSwitchSheet } from './AccountSwitchSheet';
interface AccountSelectorProps {
  accountType: 'demo' | 'real';
}
export function AccountSelector({
  accountType
}: AccountSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [demoBalance, setDemoBalance] = useState(0);
  const [realBalance, setRealBalance] = useState(0);
  // 展示币种：与持仓页币种选择共享同一配置，切换后实时同步
  const [currency, setCurrency] = useState(getCurrentDisplayCurrency);
  useEffect(() => {
    const syncCurrency = () => setCurrency(getCurrentDisplayCurrency());
    window.addEventListener(DISPLAY_CURRENCY_CHANGE_EVENT, syncCurrency);
    return () => window.removeEventListener(DISPLAY_CURRENCY_CHANGE_EVENT, syncCurrency);
  }, []);

  // 获取可用余额（与持仓页资产卡同源：/trade/dashboard 的 balances.*.availableBalance）
  // 失败冷却退避：服务端不可用时暂停 5 秒轮询 60 秒，避免请求风暴；恢复后自动续拉
  const balanceCooldownRef = useRef(0);
  const fetchBalances = async () => {
    if (Date.now() < balanceCooldownRef.current) return;
    try {
      const response = await apiClient.get('/trade/dashboard');
      const data = extractData<{
        balances?: {
          demo?: { availableBalance?: number };
          real?: { availableBalance?: number };
        };
      }>(response);
      setDemoBalance(Number(data?.balances?.demo?.availableBalance || 0));
      setRealBalance(Number(data?.balances?.real?.availableBalance || 0));
      balanceCooldownRef.current = 0;
    } catch (error) {
      balanceCooldownRef.current = Date.now() + 60_000;
      devWarnOnce(tx("获取账户余额失败:"), error);
    }
  };
  useEffect(() => {
    fetchBalances();
    // 每5秒刷新一次余额
    const interval = setInterval(fetchBalances, 5000);
    return () => clearInterval(interval);
  }, []);
  const current = accountType === 'demo' ? {
    label: tx('模拟'),
    balance: demoBalance
  } : {
    label: tx('真实'),
    balance: realBalance
  };
  // 点击触发器：打开与持仓页一致的账户切换底部弹窗（弹窗内部走全局账户状态）
  return <div className="flex-1">
      {/* Header trigger */}
      <div className="flex items-center gap-3 cursor-pointer" onClick={() => setIsOpen(true)}>
        {/* Circle Avatar */}
        <div className="w-[42px] h-[42px] rounded-full border border-white/20 flex items-center justify-center bg-transparent shrink-0">
          <span className="text-white text-[14px] font-medium">{current.label}</span>
        </div>

        {/* Text details */}
        <div className="flex flex-col justify-center gap-0.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[#8a8a93] text-[12px] font-medium tracking-wide">{tx('可用余额')}</span>
            <ChevronDown size={14} className={`text-[#8a8a93] transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
          </div>
          {/* 后端余额一律 USD 记账，直接作为 USD 基准，CurrencyAmount 内部 ×rate 换算展示币种 */}
          <CurrencyAmount amount={current.balance} currency={currency} className="text-white text-[18px] font-bold leading-none font-mono tracking-tight" />
        </div>
      </div>

      {/* 账户切换底部弹窗（与持仓页统一） */}
      <AccountSwitchSheet open={isOpen} onClose={() => setIsOpen(false)} />
    </div>;
}

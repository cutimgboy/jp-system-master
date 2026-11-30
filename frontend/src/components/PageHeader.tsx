import { useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAccount } from '../contexts/AccountContext';
import { AccountSelector } from './AccountSelector';
import { DepositButton } from './DepositButton';

interface PageHeaderProps {
  accountType?: 'demo' | 'real';
  className?: string;
  /** 自定义右侧操作区，默认展示“存款交易”按钮 */
  rightSlot?: ReactNode;
}

export function PageHeader({
  accountType: accountTypeProp,
  className = 'pt-6 pb-4',
  rightSlot,
}: PageHeaderProps = {}) {
  const navigate = useNavigate();
  const { accountType } = useAccount();
  const resolvedAccountType = accountTypeProp ?? accountType;

  return (
    <div className={`fixed top-0 start-0 end-0 z-50 bg-[#0a0a0c] flex items-center justify-between px-6 ${className}`}>
      <AccountSelector
        accountType={resolvedAccountType}
      />
      {rightSlot ?? <DepositButton onClick={() => navigate('/deposit')} />}
    </div>
  );
}

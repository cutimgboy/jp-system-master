import { useState } from 'react';
import { TradingDetail } from './TradingDetail';
import { BottomNav } from '../../components/BottomNav';
import { useSearchParams } from 'react-router-dom';
import { useAccount } from '../../contexts/AccountContext';

// 上一次停留的交易品种：再次进入交易页时默认回到该品种（显式带 ?stock= 时以 URL 为准）
export const LAST_TRADING_STOCK_KEY = 'lastTradingStock';

export default function TradingPage() {
  const [showDetail] = useState(true);
  const [searchParams] = useSearchParams();
  const stockCode = searchParams.get('stock')
    || localStorage.getItem(LAST_TRADING_STOCK_KEY)
    || 'AAPL.US';
  const orderId = searchParams.get('orderId');
  const { accountType } = useAccount();

  return (
    <div className="min-h-screen bg-[#09090b]">
      {showDetail && <TradingDetail onBack={() => window.history.back()} initialStock={stockCode} initialOrderId={orderId} accountType={accountType} />}
      <BottomNav />
    </div>
  );
}

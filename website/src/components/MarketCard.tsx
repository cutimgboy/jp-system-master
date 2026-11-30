import MiniChart from './MiniChart';

interface MarketCardProps {
  name: string;
  sellPrice: string;
  buyPrice: string;
  change: string;
  changePercent: string;
  isPositive: boolean;
}

export default function MarketCard({
  name,
  sellPrice,
  buyPrice,
  change,
  changePercent,
  isPositive,
}: MarketCardProps) {
  return (
    <div className="bg-white rounded-card shadow-card p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="font-semibold text-primary-dark">{name}</span>
        <MiniChart isPositive={isPositive} />
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm mb-2">
        <div>
          <span className="text-text-secondary">Sell</span>
          <p className="font-medium text-primary-dark">{sellPrice}</p>
        </div>
        <div>
          <span className="text-text-secondary">Buy</span>
          <p className="font-medium text-primary-dark">{buyPrice}</p>
        </div>
      </div>
      <div
        className={`text-sm font-medium ${isPositive ? 'text-green' : 'text-red'}`}
      >
        {change} ({changePercent})
      </div>
    </div>
  );
}

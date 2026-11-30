import { Coins, LineChart, ShieldCheck, ArrowLeftRight, LucideIcon } from 'lucide-react';
import Button from '@/components/Button';

interface DemoFeature {
  title: string;
  desc: string;
}

interface DemoTradingSectionProps {
  badge: string;
  title: string;
  subtitle: string;
  features: DemoFeature[];
  balanceLabel: string;
  pnlLabel: string;
  cta: string;
}

const ICONS: LucideIcon[] = [Coins, LineChart, ShieldCheck, ArrowLeftRight];

/**
 * 交易页"模拟交易"模块：包装 APP 端免费提供 50,000 USD 模拟资金的卖点。
 * 左侧卖点列表 + CTA，右侧深色渐变模拟账户卡片（与站点 hero 深色风格一致）。
 */
export default function DemoTradingSection({
  badge,
  title,
  subtitle,
  features,
  balanceLabel,
  pnlLabel,
  cta,
}: DemoTradingSectionProps) {
  return (
    <section className="bg-white py-16 px-4">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        {/* 左侧：卖点文案 */}
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-blue/10 px-3 py-1 text-xs font-semibold text-blue-800">
            {badge}
          </span>
          <h2 className="text-3xl font-bold text-primary-dark mt-4 leading-snug">{title}</h2>
          <p className="text-text-secondary text-sm md:text-base mt-3 leading-relaxed">{subtitle}</p>

          <ul className="mt-8 space-y-5">
            {features.map((feature, index) => {
              const Icon = ICONS[index % ICONS.length];
              return (
                <li key={index} className="flex gap-4">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary-blue/15 to-primary-blue/5 flex items-center justify-center flex-shrink-0">
                    <Icon className="w-5 h-5 text-primary-blue" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-primary-dark">{feature.title}</h3>
                    <p className="text-sm text-text-secondary mt-0.5 leading-relaxed">{feature.desc}</p>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-8">
            <Button variant="primary" size="lg" authAction>
              {cta}
            </Button>
          </div>
        </div>

        {/* 右侧：模拟账户卡片（金额为固定卖点数值） */}
        <div className="relative">
          <div className="absolute -top-8 -right-8 w-48 h-48 bg-primary-blue/10 rounded-full blur-3xl" />
          <div className="absolute -bottom-10 -left-6 w-40 h-40 bg-purple-400/10 rounded-full blur-3xl" />
          <div
            className="relative rounded-3xl p-8 shadow-hover overflow-hidden"
            style={{
              background:
                'radial-gradient(ellipse 70% 55% at 85% 10%, rgba(45, 127, 249, 0.25), transparent 60%),' +
                'linear-gradient(135deg, #0A1A35 0%, #0D1B2A 55%, #050B18 100%)',
            }}
          >
            {/* 卡片头 */}
            <div className="flex items-center justify-between">
              <p className="text-sm text-white/60">{balanceLabel}</p>
              <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-green/15 text-green">
                0 Risk
              </span>
            </div>

            {/* 余额 */}
            <p className="text-4xl md:text-5xl font-bold text-white tabular-nums mt-4">
              $50,000.00
            </p>

            {/* 本周盈亏 */}
            <div className="flex items-center gap-2 mt-3">
              <span className="text-sm font-semibold text-green tabular-nums">+$1,286.50</span>
              <span className="text-xs text-white/50">{pnlLabel}</span>
            </div>

            {/* 迷你走势装饰 */}
            <svg viewBox="0 0 320 80" className="w-full h-20 mt-6 overflow-visible" aria-hidden="true">
              <defs>
                <linearGradient id="demoSparkFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(45,127,249,0.25)" />
                  <stop offset="100%" stopColor="transparent" />
                </linearGradient>
              </defs>
              <path
                d="M0,62 L26,55 L53,58 L80,44 L106,36 L133,40 L160,28 L186,32 L213,20 L240,26 L266,14 L293,18 L320,8 L320,80 L0,80 Z"
                fill="url(#demoSparkFill)"
              />
              <path
                d="M0,62 L26,55 L53,58 L80,44 L106,36 L133,40 L160,28 L186,32 L213,20 L240,26 L266,14 L293,18 L320,8"
                fill="none"
                stroke="#2D7FF9"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
}

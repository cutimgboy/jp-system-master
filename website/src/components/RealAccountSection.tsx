import { Gift, ListChecks, Trophy, Headphones, LucideIcon } from 'lucide-react';
import Button from '@/components/Button';
import SectionHeader from '@/components/SectionHeader';

interface RealAccountItem {
  title: string;
  desc: string;
}

interface RealAccountSectionProps {
  title: string;
  subtitle: string;
  items: RealAccountItem[];
  cta: string;
}

const ICONS: LucideIcon[] = [Gift, ListChecks, Trophy, Headphones];

/**
 * 交易页"真实账户交易"模块：包装 APP 端真实账户的专属活动与陪伴任务
 * （新人入金活动、新手陪伴任务、周榜交易挑战、专属陪伴服务）的价值点。
 * 卡片样式与"为什么选择"模块保持一致（rounded-2xl + shadow-card + 悬停上浮）。
 */
export default function RealAccountSection({
  title,
  subtitle,
  items,
  cta,
}: RealAccountSectionProps) {
  return (
    <section className="bg-gray-50 py-16 px-4">
      <div className="max-w-7xl mx-auto">
        <SectionHeader title={title} subtitle={subtitle} align="center" />

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mt-10">
          {items.map((item, index) => {
            const Icon = ICONS[index % ICONS.length];
            return (
              <div
                key={index}
                className="group relative overflow-hidden bg-white rounded-2xl border border-gray-100 p-6 shadow-card hover:shadow-hover transition-all duration-300 hover:-translate-y-1 hover:border-primary-blue/20"
              >
                {/* 悬停角落光晕 */}
                <div className="absolute -top-12 -right-12 w-32 h-32 bg-primary-blue/10 rounded-full blur-3xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                <div className="relative">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary-blue/15 to-primary-blue/5 flex items-center justify-center mb-5 group-hover:scale-110 transition-transform duration-300">
                    <Icon className="w-6 h-6 text-primary-blue" />
                  </div>
                  <h3 className="text-base font-semibold text-primary-dark mb-2 leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-sm text-text-secondary leading-relaxed">{item.desc}</p>
                  {/* 悬停下划线 */}
                  <div className="mt-4 h-px bg-gradient-to-r from-transparent via-primary-blue/10 to-transparent">
                    <div className="h-full w-0 group-hover:w-full bg-gradient-to-r from-primary-blue/40 to-primary-blue transition-all duration-500" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-10 text-center">
          <Button variant="primary" size="lg" authAction>
            {cta}
          </Button>
        </div>
      </div>
    </section>
  );
}

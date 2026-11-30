import { useNavigate } from 'react-router-dom';
import { BadgeCheck, ChevronRight } from 'lucide-react';
import { NEWBIE_CATEGORIES, getNewbieTaskRuntime } from '../../mock/newbieTaskData';
import { tx } from '../../i18n/text';

const AWARDS = [
  '全球最佳差价合约经纪商',
  '全球最佳数字化客户体验经纪商奖',
  '最佳客户资金安全奖',
  '外汇客户满意度和幸福度奖',
  '亚太区最佳在线交易平台',
  '最受信赖经纪商',
];

/** 平台奖项滚动横幅（无缝循环跑马灯） */
export function AwardMarquee() {
  return (
    <div className="flex items-center gap-2 overflow-hidden rounded-[14px] bg-[#6c48f5]/12 px-3 py-2.5">
      <BadgeCheck className="h-4 w-4 shrink-0 text-[#a58dff]" />
      <div className="relative flex-1 overflow-hidden">
        <div
          className="marquee-track flex w-max items-center"
          style={{ animation: 'marquee 24s linear infinite' }}
        >
          <style>{`@keyframes marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }`}</style>
          {[0, 1].map((copy) => (
            <div key={copy} className="flex items-center" aria-hidden={copy === 1}>
              {AWARDS.map((award) => (
                <span
                  key={`${copy}-${award}`}
                  className="whitespace-nowrap px-4 text-[13px] font-medium text-[#a58dff]"
                >
                  {tx(award)}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 新手启航计划卡片（里程碑进度 + 跳转活动页）；onBeforeNavigate 返回 false 时取消跳转（如开户门禁未放行） */
export function NewbiePlanCard({ onBeforeNavigate }: { onBeforeNavigate?: () => boolean } = {}) {
  const navigate = useNavigate();
  const runtime = getNewbieTaskRuntime();
  // 当前进行中的里程碑 = 第一个未点亮节点（全部点亮则为最后一个）
  const firstInactive = runtime.activeMilestones.findIndex((active) => !active);
  const currentIndex = firstInactive === -1 ? NEWBIE_CATEGORIES.length - 1 : firstInactive;

  return (
    <button
      type="button"
      onClick={() => {
        if (!onBeforeNavigate || onBeforeNavigate()) navigate('/newbie-tasks');
      }}
      className="block w-full rounded-[20px] border border-white/5 bg-[#14141c] p-4 text-start shadow-[0_12px_24px_rgba(0,0,0,0.2)] transition active:bg-[#181822]"
    >
      <div className="flex items-center justify-between">
        <div className="text-[16px] font-semibold text-white">{tx('新手启航计划')}</div>
        <ChevronRight className="rtl:rotate-180 h-4 w-4 text-white/30"  />
      </div>
      <div className="mt-1.5 text-[13px] leading-snug text-white/55">
        {tx('完成以下新手任务，解锁')}{' '}
        <span className="font-bold text-[#34d399]">500 USD</span> {tx('增金')}
      </div>

      {/* 里程碑进度（原型：金额标注 + 金币节点，节点中心位于轨道 10%~90%） */}
      <div className="relative mt-4">
        <div className="absolute start-[10%] end-[10%] top-[38px] h-[4px] -translate-y-1/2 rounded-full bg-[#2a2a34]" />
        <div
          className="absolute start-[10%] top-[38px] h-[4px] -translate-y-1/2 rounded-full bg-[#10b981] transition-all duration-500"
          style={{ width: `${currentIndex * 20}%` }}
        />
        <div className="relative flex justify-between">
          {NEWBIE_CATEGORIES.map((category, index) => {
            const active = runtime.activeMilestones[index];
            const isCurrent = index === currentIndex;
            return (
              <div
                key={category.key}
                className="flex w-1/5 flex-col items-center gap-1.5"
                title={tx(category.nameKey)}
              >
                <span
                  className={`text-[12px] font-bold leading-none ${
                    active || isCurrent ? 'text-[#34d399]' : 'text-white/60'
                  }`}
                >
                  +{category.cumulativeReward}
                </span>
                <div
                  className={`h-8 w-8 overflow-hidden rounded-full border-2 transition-all ${
                    active || isCurrent ? 'border-[#10b981]' : 'border-[#3a3a44]'
                  }`}
                >
                  <img src="/images/account-open/coin-gold.webp" alt="" className="h-full w-full object-cover" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </button>
  );
}

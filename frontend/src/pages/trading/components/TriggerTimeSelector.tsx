import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { tx } from "../../../i18n/text";

interface TriggerTimeSelectorProps {
  isOpen: boolean;
  /** 当前触发时间（本地时区 datetime-local 值：YYYY-MM-DDTHH:mm） */
  value: string;
  onClose: () => void;
  onConfirm: (value: string) => void;
}

/** 滚轮单行高度（px） */
const ITEM_HEIGHT = 40;
/** 滚轮可视行数（奇数，保证选中项落在正中间的高亮行） */
const VISIBLE_ROWS = 5;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_ROWS;
/** 上下留白 = 半个视窗 - 半个选中行，让首尾项也能滚到中间 */
const WHEEL_PADDING = (WHEEL_HEIGHT - ITEM_HEIGHT) / 2;

const HOURS = Array.from({ length: 24 }, (_, index) => index);
/** 分钟支持 1 分钟粒度：:00 ~ :59（后端按所选分钟的整分触发） */
const MINUTES = Array.from({ length: 60 }, (_, index) => index);

const pad = (value: number) => String(value).padStart(2, '0');

/** Date → datetime-local 值（本地时区） */
function toLocalValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** datetime-local 值 → Date（无效返回 null） */
function parseLocalValue(value: string): Date | null {
  const matched = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value || '');
  if (!matched) return null;
  const date = new Date(
    Number(matched[1]),
    Number(matched[2]) - 1,
    Number(matched[3]),
    Number(matched[4]),
    Number(matched[5]),
    0,
    0,
  );
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 月-日 + 时:分（不展示年份，移动端紧凑展示） */
function formatMonthDayTime(date: Date): string {
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 打开时按当前值回填：今天/明天 + 时 + 分（分钟按 1 分钟粒度，原样回填） */
function resolveInitial(value: string) {
  const base = new Date();
  const parsed = parseLocalValue(value);
  if (!parsed) {
    const fallback = new Date(base.getTime() + 5 * 60000);
    return {
      dayOffset: 0,
      hour: fallback.getHours(),
      minute: fallback.getMinutes(),
    };
  }
  const today = new Date(base.getFullYear(), base.getMonth(), base.getDate()).getTime();
  const parsedDay = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
  return {
    dayOffset: parsedDay > today ? 1 : 0,
    hour: parsed.getHours(),
    minute: parsed.getMinutes(),
  };
}

interface WheelItem {
  key: string;
  label: string;
  /** 次要文案（如日期列的 11-30） */
  sub?: string;
}

/** 滚轮列：支持上下滑动，选中项吸附在中间高亮行；点击任意项可直接跳转 */
function WheelColumn({ items, value, onChange }: {
  items: WheelItem[];
  value: number;
  onChange: (index: number) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef(0);
  // 程序滚动（点击跳转）期间忽略 scroll 事件，避免选中态在中间项上闪动
  const programmaticRef = useRef(false);
  // 仅在挂载时定位到选中项：之后滚动由手势驱动，避免与用户滑动互相打架
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = value * ITEM_HEIGHT;
  }, []);
  const handleScroll = () => {
    if (programmaticRef.current) return;
    const el = scrollRef.current;
    if (!el) return;
    cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => {
      const next = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT)));
      if (next !== value) onChange(next);
    });
  };
  const select = (index: number) => {
    scrollRef.current?.scrollTo({ top: index * ITEM_HEIGHT, behavior: 'smooth' });
    programmaticRef.current = true;
    window.setTimeout(() => {
      programmaticRef.current = false;
    }, 320);
    onChange(index);
  };
  return <div ref={scrollRef} onScroll={handleScroll} className="relative h-full snap-y snap-mandatory overflow-y-auto overscroll-contain" style={{
    paddingTop: WHEEL_PADDING,
    paddingBottom: WHEEL_PADDING,
  }}>
      {items.map((item, index) => <button
        key={item.key}
        type="button"
        onClick={() => select(index)}
        className={`flex h-[40px] w-full snap-center items-center justify-center gap-1 whitespace-nowrap transition-colors ${index === value ? 'text-[16px] font-bold text-white' : 'text-[13px] text-white/35'}`}
      >
        <span className="truncate">{item.label}</span>
        {item.sub ? <span className={`font-mono text-[11px] ${index === value ? 'text-white/70' : 'text-white/25'}`}>{item.sub}</span> : null}
      </button>)}
    </div>;
}

export function TriggerTimeSelector({ isOpen, value, onClose, onConfirm }: TriggerTimeSelectorProps) {
  // 弹层每次打开都重新挂载：用当前值做一次初始化即可，无需额外的回填副作用
  return <AnimatePresence>
      {isOpen && <TriggerTimeSheet value={value} onClose={onClose} onConfirm={onConfirm} />}
    </AnimatePresence>;
}

/**
 * 定时单触发时间选择器：移动端底部弹层，只展示 月-日 时:分（不展示年份）。
 * 默认展示当前选择值，日期/小时/分钟三列均为可上下滑动的滚轮，不再平铺全部选项。
 */
function TriggerTimeSheet({ value, onClose, onConfirm }: {
  value: string;
  onClose: () => void;
  onConfirm: (value: string) => void;
}) {
  const initial = resolveInitial(value);
  const [dayOffset, setDayOffset] = useState(initial.dayOffset);
  const [hour, setHour] = useState(initial.hour);
  const [minute, setMinute] = useState(initial.minute);

  const now = new Date();
  const baseDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayOptions = [
    { offset: 0, date: baseDay, label: tx("今天") },
    { offset: 1, date: new Date(baseDay.getTime() + 86400000), label: tx("明天") },
  ];
  const selectedDate = new Date(
    baseDay.getFullYear(),
    baseDay.getMonth(),
    baseDay.getDate() + dayOffset,
    hour,
    minute,
    0,
    0,
  );
  const selectedValue = toLocalValue(selectedDate);
  const diffMs = selectedDate.getTime() - Date.now();
  const error = diffMs <= 0
    ? tx("触发时间需晚于当前时间")
    : diffMs > 24 * 3600 * 1000
      ? tx("触发时间不能超过当前时间24小时")
      : '';
  const distanceText = diffMs > 0
    ? `${pad(Math.floor(diffMs / 3600000))}:${pad(Math.floor((diffMs % 3600000) / 60000))}`
    : '--:--';
  const dayItems: WheelItem[] = dayOptions.map(option => ({
    key: String(option.offset),
    label: option.label,
    sub: `${pad(option.date.getMonth() + 1)}-${pad(option.date.getDate())}`,
  }));
  const hourItems: WheelItem[] = HOURS.map(item => ({ key: String(item), label: pad(item) }));
  const minuteItems: WheelItem[] = MINUTES.map(item => ({ key: String(item), label: pad(item) }));

  return <div className="fixed inset-0 z-[75] flex flex-col justify-end">
      <motion.button
        type="button"
        aria-label={tx("关闭")}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="trigger-time-title"
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', damping: 25, stiffness: 220 }}
        className="relative flex w-full flex-col rounded-t-[24px] border-t border-white/10 bg-[#1c1c24] pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-[0_-10px_40px_rgba(0,0,0,0.5)]"
      >
        <div className="mb-3 flex shrink-0 items-start justify-between gap-3 px-6">
          <h3 id="trigger-time-title" className="shrink-0 text-[18px] font-bold leading-6 text-white">{tx("请选择触发时间")}</h3>
          <div className="min-w-0 text-end text-[14px] leading-5 text-[#8a8a93]">
            <span className="font-mono text-[#6c48f5]">{formatMonthDayTime(selectedDate)}</span>
          </div>
        </div>

        <div className="px-5">
          <div className="mb-1 flex gap-2 text-center text-[12px] text-[#8a8a93]">
            <span className="flex-[1.4]">{tx("日期")}</span>
            <span className="flex-1">{tx("小时")}</span>
            <span className="flex-1">{tx("分钟")}</span>
          </div>
          <div className="relative" style={{ height: WHEEL_HEIGHT }}>
            {/* 中间选中行高亮：位于滚轮内容之下，避免遮挡选中文字 */}
            <div className="pointer-events-none absolute inset-x-0 top-1/2 z-0 h-[40px] -translate-y-1/2 rounded-[12px] border-y border-white/10 bg-white/[0.05]" />
            <div className="relative z-10 flex h-full gap-2">
              <div className="min-w-0 flex-[1.4]">
                <WheelColumn items={dayItems} value={dayOffset} onChange={setDayOffset} />
              </div>
              <div className="min-w-0 flex-1">
                <WheelColumn items={hourItems} value={HOURS.indexOf(hour)} onChange={index => setHour(HOURS[index])} />
              </div>
              <div className="min-w-0 flex-1">
                <WheelColumn items={minuteItems} value={MINUTES.indexOf(minute)} onChange={index => setMinute(MINUTES[index])} />
              </div>
            </div>
            {/* 上下渐隐遮罩：强化滚轮纵深感 */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[50px] bg-gradient-to-b from-[#1c1c24] to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[50px] bg-gradient-to-t from-[#1c1c24] to-transparent" />
          </div>
        </div>

        <div className="shrink-0 px-6 pt-3">
          <div className="mb-2 flex items-center justify-between text-[12px]">
            <span className="text-[#8a8a93]">{tx("距触发")} <span className="ms-1 font-mono font-bold text-white">{distanceText}</span></span>
            {error && <span className="text-[#ef4444]">{error}</span>}
          </div>
          <button
            type="button"
            disabled={Boolean(error)}
            onClick={() => {
              onConfirm(selectedValue);
              onClose();
            }}
            className="h-[52px] w-full rounded-[26px] bg-[#6c48f5] text-[18px] font-bold text-white shadow-[0_4px_12px_rgba(108,72,245,0.4)] transition-colors hover:bg-[#5a3cd1] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {tx("确认")}
          </button>
        </div>
      </motion.div>
    </div>;
}

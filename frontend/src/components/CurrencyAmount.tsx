import { useLayoutEffect, useRef, useState } from 'react';
import { formatCurrencyFull, formatCurrencyCompact, isCompactCandidate } from '../utils/currencyDisplay';
import type { CurrencyOption } from '../utils/currencies';

// 资产金额展示（USD 基准换算到展示币种）：
// 点击可在「完整数值 ↔ 缩写数值」之间切换。
// 容器为单行裁剪布局（nowrap + overflow-hidden），切换只改变可见文本宽度、不改变行数与高度，
// 因此不会引起资产卡片高度变化，下方交易列表不会跳动。
// autoCompact：容器宽度不足导致数值溢出时，默认展示缩写（移动端小屏）；
// 用户手动切换后以手动选择为准。
export function CurrencyAmount({
  amount,
  currency,
  className,
  autoCompact
}: {
  amount: number;
  currency: CurrencyOption;
  className?: string;
  autoCompact?: boolean;
}) {
  // null = 跟随自动溢出策略；'full' / 'compact' = 用户手动指定
  const [override, setOverride] = useState<'full' | 'compact' | null>(null);
  const [overflowed, setOverflowed] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  // 隐藏的完整文本测量节点：始终按完整文本判断溢出，
  // 避免缩写后"不再溢出→切回完整→又溢出"的状态振荡
  const measureRef = useRef<HTMLSpanElement>(null);
  const localAmount = amount * currency.rate;
  const compactable = isCompactCandidate(localAmount, currency);
  const fullText = formatCurrencyFull(localAmount, currency);
  const showFull = autoCompact ? (override ? override === 'full' : !overflowed) : true;
  const text = showFull || !compactable ? fullText : formatCurrencyCompact(localAmount, currency);
  const clickable = autoCompact && compactable;

  // 溢出检测：完整文本宽度超过容器宽度时自动转为缩写
  useLayoutEffect(() => {
    if (!autoCompact) return;
    const check = () => {
      const wrap = wrapRef.current;
      const measure = measureRef.current;
      if (!wrap || !measure) return;
      setOverflowed(measure.scrollWidth > wrap.clientWidth + 1);
    };
    check();
    const ro = new ResizeObserver(check);
    if (wrapRef.current) ro.observe(wrapRef.current);
    window.addEventListener('resize', check);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', check);
    };
  }, [autoCompact, fullText]);

  return <span
    ref={wrapRef}
    className={`${className || ''}${clickable ? ' cursor-pointer' : ''}${autoCompact ? ' relative inline-block min-w-0 max-w-full overflow-hidden whitespace-nowrap align-baseline' : ''}`}
    onClick={clickable ? (e) => {
      e.stopPropagation();
      setOverride(prev => (prev ? (prev === 'full' ? 'compact' : 'full') : (showFull ? 'compact' : 'full')));
    } : undefined}
  ><span>{text}</span>{autoCompact && <span ref={measureRef} aria-hidden className="invisible absolute start-0 top-0 whitespace-nowrap">{fullText}</span>}</span>;
}

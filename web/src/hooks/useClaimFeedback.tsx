import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useI18n } from '../store/language';

type BurstKind = 'cash' | 'bonus';
type Origin = { x: number; y: number } | null;

interface Toast {
  tone: 'up' | 'down';
  text: string;
  amount?: string;
  kind: BurstKind;
}

interface Burst {
  id: number;
  kind: BurstKind;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/** 以点击元素为起点计算金币飞入动画的起始坐标 */
export function claimOrigin(event: { currentTarget: HTMLElement }): Origin {
  const rect = event.currentTarget.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/**
 * 领取奖励的动效反馈（金币飞入 + 到账提示），与活动中心领取动效保持一致
 */
export function useClaimFeedback() {
  const { t } = useI18n();
  const [toast, setToast] = useState<Toast | null>(null);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const seq = useRef(0);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.amount ? 3400 : 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (amountText: string, kind: BurstKind, origin?: Origin, text?: string) => {
    setToast({
      tone: 'up',
      text: text ?? (kind === 'cash' ? t('现金已到账') : t('赠金已到账')),
      amount: amountText,
      kind,
    });
    const target = { x: window.innerWidth - 120, y: 68 };
    const start = origin ?? { x: window.innerWidth / 2, y: window.innerHeight * 0.58 };
    const id = ++seq.current;
    setBursts((prev) => [
      ...prev,
      { id, kind, x: start.x, y: start.y, dx: target.x - start.x, dy: target.y - start.y },
    ]);
    window.setTimeout(() => setBursts((prev) => prev.filter((item) => item.id !== id)), 1500);
  };

  const fail = (text: string) => setToast({ tone: 'down', text, kind: 'bonus' });

  const layer = (
    <>
      {toast ? (
        <div className={`claim-toast ${toast.kind === 'cash' ? 'is-cash' : ''} ${toast.tone === 'down' ? 'is-down' : ''}`}>
          <span className={`toast-icon ${toast.tone === 'down' ? 'is-down' : toast.kind === 'cash' ? 'is-cash' : 'is-bonus'}`}>
            {toast.tone === 'down' ? '!' : toast.kind === 'cash' ? '$' : '✦'}
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold">{toast.text}</p>
            {toast.amount ? (
              <p className={`mt-0.5 text-[12px] font-bold ${toast.kind === 'cash' ? 'num-cash' : 'num-bonus'}`}>
                +{toast.amount} · {toast.kind === 'cash' ? t('现金') : t('赠金')}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {bursts.map((burst) => (
        <div
          key={burst.id}
          className="coin-burst"
          style={{ left: burst.x, top: burst.y, '--dx': `${burst.dx}px`, '--dy': `${burst.dy}px` } as CSSProperties}
        >
          {Array.from({ length: 7 }, (_, index) => (
            <span
              key={index}
              className={`coin-particle ${burst.kind}`}
              style={{ '--ox': `${(index - 3) * 9}px`, animationDelay: `${index * 45}ms` } as CSSProperties}
            >
              {burst.kind === 'cash' ? '$' : '✦'}
            </span>
          ))}
        </div>
      ))}
    </>
  );

  return { notify, fail, layer };
}

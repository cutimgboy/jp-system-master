import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';

/** 涨跌配色：红涨绿跌 / 绿涨红跌（与 APP 的 tradeColorMode 一致） */
export type TradeColorMode = 'red-up-green-down' | 'red-down-green-up';

const STORAGE_KEY = 'tradeColorMode';

function readMode(): TradeColorMode {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'red-up-green-down'
      ? 'red-up-green-down'
      : 'red-down-green-up';
  } catch {
    return 'red-down-green-up';
  }
}

interface TradeColorValue {
  mode: TradeColorMode;
  /** 是否为红涨绿跌 */
  isRedUp: boolean;
  setMode: (mode: TradeColorMode) => void;
}

const TradeColorContext = createContext<TradeColorValue | null>(null);

export function TradeColorProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<TradeColorMode>(readMode);

  // 写入 html 属性，由 app.css 交换 --up / --down，全局生效
  useLayoutEffect(() => {
    document.documentElement.dataset.tradeColor = mode;
  }, [mode]);

  const setMode = useCallback((next: TradeColorMode) => {
    setModeState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage 不可用时仅当前会话生效
    }
  }, []);

  const value = useMemo<TradeColorValue>(
    () => ({ mode, isRedUp: mode === 'red-up-green-down', setMode }),
    [mode, setMode],
  );

  return <TradeColorContext.Provider value={value}>{children}</TradeColorContext.Provider>;
}

export function useTradeColor() {
  const context = useContext(TradeColorContext);
  if (!context) throw new Error('useTradeColor must be used within a TradeColorProvider');
  return context;
}

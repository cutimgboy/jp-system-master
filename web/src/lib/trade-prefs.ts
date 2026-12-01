/**
 * 下单确认偏好（Web 端本地设置）
 * true  = 每次下单弹出确认窗口（默认）
 * false = 一键开仓，点击看涨/看跌直接下单
 */
const CONFIRM_KEY = 'jpm_web_order_confirm';
const CONFIRM_EVENT = 'jpm-order-confirm-change';

export function isOrderConfirmEnabled(): boolean {
  try {
    return localStorage.getItem(CONFIRM_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setOrderConfirmEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(CONFIRM_KEY, enabled ? 'on' : 'off');
  } catch {
    // 隐私模式下写入失败时仅本次会话生效
  }
  window.dispatchEvent(new CustomEvent<boolean>(CONFIRM_EVENT, { detail: enabled }));
}

/** 订阅偏好变化（设置页切换后，下单面板即时生效） */
export function subscribeOrderConfirm(listener: (enabled: boolean) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<boolean>).detail);
  window.addEventListener(CONFIRM_EVENT, handler);
  return () => window.removeEventListener(CONFIRM_EVENT, handler);
}

/**
 * 撤单确认偏好（条件单撤单）
 * true  = 每次撤单弹出确认窗口（默认）
 * false = 一键撤单，点击即调用撤单接口
 */
const CANCEL_CONFIRM_KEY = 'jpm_web_cancel_confirm';
const CANCEL_CONFIRM_EVENT = 'jpm-cancel-confirm-change';

export function isCancelConfirmEnabled(): boolean {
  try {
    return localStorage.getItem(CANCEL_CONFIRM_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setCancelConfirmEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(CANCEL_CONFIRM_KEY, enabled ? 'on' : 'off');
  } catch {
    // 隐私模式下写入失败时仅本次会话生效
  }
  window.dispatchEvent(new CustomEvent<boolean>(CANCEL_CONFIRM_EVENT, { detail: enabled }));
}

/** 订阅撤单确认偏好变化（设置页切换后，交易页即时生效） */
export function subscribeCancelConfirm(listener: (enabled: boolean) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<boolean>).detail);
  window.addEventListener(CANCEL_CONFIRM_EVENT, handler);
  return () => window.removeEventListener(CANCEL_CONFIRM_EVENT, handler);
}

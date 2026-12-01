import { useEffect, useState } from 'react';

/** 浏览器提供的安装提示事件（仅 Chromium 支持） */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallResult = 'accepted' | 'dismissed' | 'unavailable';

let deferredPrompt: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((listener) => listener());
}

/** 是否已以独立窗口（安装态）运行 */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
}

if (typeof window !== 'undefined') {
  installed = isStandalone();
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as InstallPromptEvent;
    notifyListeners();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    notifyListeners();
  });
}

/** 触发安装；浏览器不支持或已安装时返回 unavailable */
export async function promptInstall(): Promise<InstallResult> {
  const event = deferredPrompt;
  if (!event) return 'unavailable';
  await event.prompt();
  const choice = await event.userChoice.catch(() => null);
  deferredPrompt = null;
  notifyListeners();
  return choice?.outcome ?? 'dismissed';
}

export function usePwaInstall(): { available: boolean; installed: boolean; install: () => Promise<InstallResult> } {
  const [available, setAvailable] = useState(Boolean(deferredPrompt));
  const [runningStandalone, setRunningStandalone] = useState(isStandalone());

  useEffect(() => {
    const update = () => {
      setAvailable(Boolean(deferredPrompt));
      setRunningStandalone(isStandalone() || installed);
    };
    listeners.add(update);
    update();
    return () => {
      listeners.delete(update);
    };
  }, []);

  return { available, installed: runningStandalone, install: promptInstall };
}

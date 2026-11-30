// P1 性能监控补齐：Web Vitals（FCP/LCP）与路由切换耗时采集，复用 track() 批量上报队列。
// - 设备级 20% 采样：同一设备稳定采样/不采样，避免同一用户数据忽有忽无；
// - 采集失败全部静默，不干扰业务；事件仅含耗时与页面路径，无敏感信息。
import { track } from './track';

const PERF_SAMPLE_KEY = 'track_perf_sampling';
const SAMPLE_RATE = 0.2;

function isSampled(): boolean {
  try {
    let flag = localStorage.getItem(PERF_SAMPLE_KEY);
    if (flag !== '1' && flag !== '0') {
      flag = Math.random() < SAMPLE_RATE ? '1' : '0';
      localStorage.setItem(PERF_SAMPLE_KEY, flag);
    }
    return flag === '1';
  } catch {
    return false;
  }
}

function reportSampled(event: string, props: Record<string, unknown>): void {
  if (!isSampled()) {
    return;
  }
  track(event, props);
}

/** FCP/LCP 采集（不支持 PerformanceObserver 的环境静默跳过；buffered 捕获已发生的条目） */
export function initPerfMetrics(): void {
  try {
    const reported = new Set<string>();
    const reportOnce = (metric: string, valueMs: number) => {
      if (reported.has(metric)) {
        return;
      }
      reported.add(metric);
      reportSampled('perf_web_vitals', {
        metric,
        value_ms: Math.round(valueMs),
        page: window.location.pathname,
      });
    };
    // 兜底：同步读取已存在的 paint 条目（个别环境 PerformanceObserver buffered 不生效）
    const paintEntries = performance.getEntriesByType?.('paint') ?? [];
    const fcpEntry = paintEntries.find((entry) => entry.name === 'first-contentful-paint');
    if (fcpEntry) {
      reportOnce('FCP', fcpEntry.startTime);
    }
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === 'first-contentful-paint') {
          reportOnce('FCP', entry.startTime);
        } else if (entry.entryType === 'largest-contentful-paint') {
          reportOnce('LCP', entry.startTime);
        }
      }
    });
    try {
      observer.observe({ type: 'paint', buffered: true } as PerformanceObserverInit);
    } catch {
      // 环境不支持该 entryType：跳过
    }
    try {
      observer.observe({ type: 'largest-contentful-paint', buffered: true } as PerformanceObserverInit);
    } catch {
      // 环境不支持该 entryType：跳过
    }
  } catch {
    // 采集失败静默：性能埋点不干扰业务
  }
}

// —— 路由切换耗时 ——
// 起点：路由变化（标记组件位于 Suspense 外，导航发起即记录，首次渲染不标记）；
// 终点：Suspense 内容提交（RouteTracker effect，悬挂期间 fallback 阶段组件未挂载）。
// duration 因此覆盖 lazy chunk 下载 + 首次渲染提交，真实反映 Tab 切换可交互耗时。
let routePerfStart: number | null = null;
let routePerfPage: string | null = null;

export function markRouteChangeStart(page: string): void {
  routePerfPage = page;
  routePerfStart = performance.now();
}

/** RouteTracker（Suspense 内容提交处）调用：上报一次路由就绪耗时并复位 */
export function reportRouteReady(): void {
  if (routePerfStart === null || routePerfPage === null) {
    return;
  }
  const durationMs = Math.round(performance.now() - routePerfStart);
  const page = routePerfPage;
  routePerfStart = null;
  routePerfPage = null;
  reportSampled('perf_page_transition', { page, duration_ms: durationMs });
}

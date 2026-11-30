import { useEffect, useState } from 'react';
import { Clock, Loader2 } from 'lucide-react';
import type { TradingSessionGroup } from '../../../services/tradingConfig';
import { mergeProductInfo, type ProductInfo } from '../productInfo';
import { getLocale, tx } from '../../../i18n/text';

interface TradingHoursProps {
  stockCode: string;
  /** 后台交易配置中的按星期分组交易时段（tradingConfig.tradingHours），优先于静态文案 */
  sessionGroups?: TradingSessionGroup[] | null;
}

type HoursRow = {
  day: string;
  time: string;
};

// 本地化星期名（Intl 跟随当前语言）；2024-01-01 为周一，周日取 01-07（getDay 0=周日）
function weekdayLabel(day: number): string {
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'long' }).format(new Date(2024, 0, day === 0 ? 7 : day));
}

function isClosedText(text: string) {
  return /休市|Closed|Đóng cửa|ปิดทำการ|Tutup|Sarado|Cerrado|Fechado/.test(text);
}

const ZH_WEEKDAY_INDEX: Record<string, number> = {
  周一: 1, 周二: 2, 周三: 3, 周四: 4, 周五: 5, 周六: 6, 周日: 0,
};

// 「次日（周X）」→ 本地化「次日（星期X）」
function localizeNextDayFragment(text: string): string {
  return text.replace(/次日（周[一二三四五六日]）/g, fragment => {
    const zhDay = fragment.replace('次日（', '').replace('）', '');
    return `${tx('次日')}（${weekdayLabel(ZH_WEEKDAY_INDEX[zhDay] ?? 1)}）`;
  });
}

/**
 * 静态文案解析（回退路径）：逐行匹配「周一 05:00 – 次日（周二）04:00」/「周六 全天休市」
 */
function parseTradingHours(text: string): HoursRow[] {
  const rows: HoursRow[] = [];
  for (const line of text.split('\n')) {
    const match = line.trim().match(/^(周[一二三四五六日])\s*(.+)$/);
    if (!match) continue;
    const dayIndex = ZH_WEEKDAY_INDEX[match[1]];
    let timeText = match[2].trim();
    if (/休市/.test(timeText)) {
      timeText = tx('全天休市');
    } else {
      timeText = localizeNextDayFragment(timeText);
    }
    rows.push({ day: weekdayLabel(dayIndex), time: timeText });
  }
  return rows;
}

/**
 * 后台交易时段配置解析（tradingConfig.tradingHours，主路径）：
 * 连续多日合并为「起 至 止」区间；跨日时段（结束≤开始）标注「次日」；无时段的分组显示全天休市
 */
function parseSessionGroups(groups: TradingSessionGroup[]): HoursRow[] {
  const language = getLocale();
  const daySep = language.startsWith('zh') ? '、' : ', ';
  const dayOf = (d: number) => (d === 0 ? 7 : d); // 周日排到周六之后，符合「周一…周日」阅读习惯
  return [...groups]
    .filter(group => Array.isArray(group?.days) && group.days.length > 0)
    .sort((a, b) => Math.min(...a.days.map(dayOf)) - Math.min(...b.days.map(dayOf)))
    .map(group => {
      const days = [...new Set(group.days)].sort((a, b) => dayOf(a) - dayOf(b));
      const names = days.map(d => weekdayLabel(d));
      const contiguous = days.length > 1 && days.every((d, i) => i === 0 || dayOf(d) === dayOf(days[i - 1]) + 1);
      const dayLabel = contiguous
        ? tx('{{start}}至{{end}}', { start: names[0], end: names[names.length - 1] })
        : names.join(daySep);
      const sessions = Array.isArray(group?.sessions) ? group.sessions : [];
      if (sessions.length === 0) {
        return { day: dayLabel, time: tx('全天休市') };
      }
      const timeLabel = sessions
        .filter(([s, e]) => typeof s === 'string' && typeof e === 'string')
        .map(([s, e]) => {
          const [sh, sm] = s.split(':').map(Number);
          const [eh, em] = e.split(':').map(Number);
          const overnight = Number.isFinite(sh) && Number.isFinite(eh)
            ? eh * 60 + em <= sh * 60 + sm
            : false;
          return `${s} – ${overnight ? `${tx('次日')} ` : ''}${e}`;
        })
        .join(daySep);
      return { day: dayLabel, time: timeLabel };
    })
    .filter(row => row.day && row.time);
}

export function TradingHours({ stockCode, sessionGroups }: TradingHoursProps) {
  const [loading, setLoading] = useState(true);
  const [productInfo, setProductInfo] = useState<ProductInfo | null>(null);

  useEffect(() => {
    setLoading(true);
    setProductInfo(null);
    let cancelled = false;
    fetch(`/api/products/${stockCode}`)
      .then(res => res.json())
      .then((data) => {
        if (cancelled || !data?.success || !data.data) return;
        setProductInfo(data.data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [stockCode]);

  const tradingHoursText = mergeProductInfo(stockCode, productInfo)?.tradingHours || '';
  // 优先后台交易配置的分组时段；无配置时回退静态文案，最后兜底「周一至周五」单行
  const rows = sessionGroups && sessionGroups.length > 0
    ? parseSessionGroups(sessionGroups)
    : parseTradingHours(tradingHoursText);
  const displayRows: HoursRow[] = rows.length > 0
    ? rows
    : [{ day: tx("周一至周五"), time: tx("以交易所实时开放状态为准") }];

  return (
    <div className="mt-5 px-4">
      <div className="mb-2 flex items-center gap-1.5 text-[13px] text-[#8a8a93]">
        <Clock size={13} />
        {tx("交易时间")}
        {loading && <Loader2 size={12} className="ms-0.5 animate-spin text-white/40" />}
      </div>
      <div className="flex flex-col gap-3 rounded-2xl border border-white/5 bg-[#14141c] p-4">
        {displayRows.map((row, index) => (
          <div
            key={`${row.day}-${index}`}
            className={`flex items-start justify-between gap-4 text-[13px] ${index > 0 ? 'pt-2' : ''}`}
          >
            <span className={`shrink-0 font-medium ${isClosedText(row.time) ? 'text-[#8a8a93]' : 'text-white'}`}>{row.day}</span>
            <span className={`text-end leading-relaxed font-mono ${isClosedText(row.time) ? 'text-[#8a8a93]/80' : 'text-[#8a8a93]'}`}>{row.time}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

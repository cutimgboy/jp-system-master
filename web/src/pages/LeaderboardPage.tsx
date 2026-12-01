import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Calendar, RefreshCw, Users } from 'lucide-react';
import { Card, EmptyState, Skeleton, Tag } from '../components/ui/Card';
import { apiClient, extractData, extractMessage, resolveAvatarUrl } from '../lib/api';
import { formatNumber, todayKey } from '../lib/format';
import { useAuth } from '../store/auth';
import { useAccount } from '../store/account';
import { useCurrency } from '../store/currency';
import { useI18n } from '../store/language';
import type { WeeklyBoardEntry, WeeklyBoardWeek } from '../lib/types';

type BoardKey = 'winrate' | 'profit' | 'amount';
type CommunitySettings = Record<string, unknown>;

const BOARD_TABS: Array<{ key: BoardKey; label: string; hint: string }> = [
  { key: 'winrate', label: '收益率榜', hint: '按胜率与盈亏比综合排名' },
  { key: 'profit', label: '盈利榜', hint: '按周期净盈利排名' },
  { key: 'amount', label: '交易量榜', hint: '按成交金额排名' },
];

const MEDAL_COLORS: Record<1 | 2 | 3, string> = {
  1: 'var(--lb-medal-1)',
  2: 'var(--lb-medal-2)',
  3: 'var(--lb-medal-3)',
};

const ROW_GRID = 'lg:grid-cols-[52px_minmax(140px,1fr)_88px_88px_130px_130px]';

/** 国籍（中文名或 ISO2）→ 国旗，用于榜单用户的国籍标识 */
const NATIONALITY_ISO: Record<string, string> = {
  越南: 'VN',
  泰国: 'TH',
  印度尼西亚: 'ID',
  菲律宾: 'PH',
  印度: 'IN',
  马来西亚: 'MY',
  日本: 'JP',
  土耳其: 'TR',
  巴西: 'BR',
  阿联酋: 'AE',
  中国: 'CN',
  中国大陆: 'CN',
  中国香港: 'HK',
  中国台湾: 'TW',
  韩国: 'KR',
  新加坡: 'SG',
  美国: 'US',
  英国: 'GB',
  澳大利亚: 'AU',
  加拿大: 'CA',
  德国: 'DE',
  法国: 'FR',
  俄罗斯: 'RU',
  墨西哥: 'MX',
  沙特阿拉伯: 'SA',
  柬埔寨: 'KH',
  缅甸: 'MM',
  老挝: 'LA',
  蒙古: 'MN',
  尼日利亚: 'NG',
  南非: 'ZA',
  埃及: 'EG',
  西班牙: 'ES',
  意大利: 'IT',
  荷兰: 'NL',
  巴基斯坦: 'PK',
  孟加拉国: 'BD',
  斯里兰卡: 'LK',
  尼泊尔: 'NP',
};

function flagEmoji(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return '';
  return String.fromCodePoint(...[...upper].map((char) => 0x1f1e6 + char.charCodeAt(0) - 65));
}

function countryFlag(nationality?: string): string {
  if (!nationality) return '';
  const name = nationality.trim();
  if (!name) return '';
  return flagEmoji(NATIONALITY_ISO[name] ?? name);
}


/** 起始日期顺延 n 天（YYYY-MM-DD，UTC 口径，与服务端快照日期一致） */
function addDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime())) return date;
  parsed.setUTCDate(parsed.getUTCDate() + days);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${parsed.getUTCFullYear()}-${pad(parsed.getUTCMonth() + 1)}-${pad(parsed.getUTCDate())}`;
}

function rankColor(rank: number): string {
  if (rank === 1) return MEDAL_COLORS[1];
  if (rank === 2) return MEDAL_COLORS[2];
  if (rank === 3) return MEDAL_COLORS[3];
  return 'var(--text-secondary)';
}

/** 胜率微型环形图 */
function WinRing({ rate }: { rate: number }) {
  const pct = Math.max(0, Math.min(100, Number(rate) || 0));
  const radius = 7;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg className="lb-ring" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r={radius} fill="none" stroke="var(--border-subtle)" strokeWidth="2.4" />
      <circle
        cx="10"
        cy="10"
        r={radius}
        fill="none"
        stroke="var(--up)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * circumference} ${circumference}`}
        transform="rotate(-90 10 10)"
      />
    </svg>
  );
}

/** 冠军皇冠：3D 抛光金属质感 */
function PodiumCrown() {
  return (
    <svg className="lb-crown" viewBox="0 0 68 46" aria-hidden="true">
      <defs>
        <linearGradient id="lbc-gold" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#7c4a03" />
          <stop offset="18%" stopColor="#f6c74b" />
          <stop offset="38%" stopColor="#a96a06" />
          <stop offset="52%" stopColor="#fff6cf" />
          <stop offset="70%" stopColor="#b9801a" />
          <stop offset="88%" stopColor="#f7d873" />
          <stop offset="100%" stopColor="#6b3d02" />
        </linearGradient>
        <linearGradient id="lbc-side" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe9a3" />
          <stop offset="55%" stopColor="#d79a17" />
          <stop offset="100%" stopColor="#8a5403" />
        </linearGradient>
      </defs>
      <path d="M7 35 11 12 24 24 34 5 44 24 57 12 61 35Z" fill="url(#lbc-gold)" stroke="#7c4a03" strokeWidth="0.8" strokeLinejoin="round" />
      <path d="M7 35h54l-2.5 7.5H9.5Z" fill="url(#lbc-side)" />
      <path d="M11 12 24 24" stroke="#fff8d9" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
      <path d="M44 24 57 12" stroke="#fff8d9" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
      <circle cx="11" cy="11" r="3.6" fill="#fffbe8" stroke="#b57a10" strokeWidth="0.8" />
      <circle cx="34" cy="5" r="4.2" fill="#fffbe8" stroke="#b57a10" strokeWidth="0.8" />
      <circle cx="57" cy="11" r="3.6" fill="#fffbe8" stroke="#b57a10" strokeWidth="0.8" />
      <circle cx="34" cy="34" r="2.6" fill="#8f2f12" stroke="#ffd9a0" strokeWidth="0.8" />
      <circle cx="20" cy="34" r="2.2" fill="#1e5f8a" stroke="#ffd9a0" strokeWidth="0.7" />
      <circle cx="48" cy="34" r="2.2" fill="#1e5f8a" stroke="#ffd9a0" strokeWidth="0.7" />
    </svg>
  );
}

function LeaderboardSkeleton() {
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="ms-auto h-8 w-32" />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {[0, 1, 2, 3, 4].map((key) => (
            <Skeleton key={key} className="h-7 w-14" />
          ))}
        </div>
      </Card>
      <div className="grid grid-cols-3 items-end gap-2 sm:gap-3">
        <Skeleton className="h-[150px] w-full" />
        <Skeleton className="h-[180px] w-full" />
        <Skeleton className="h-[150px] w-full" />
      </div>
      <Card className="p-5">
        <Skeleton className="h-5 w-32" />
        <div className="mt-4 space-y-2">
          {[0, 1, 2, 3, 4, 5, 6].map((key) => (
            <Skeleton key={key} className="h-10 w-full" />
          ))}
        </div>
      </Card>
    </div>
  );
}

export default function LeaderboardPage() {
  const { t } = useI18n();
  const { format } = useCurrency();
  const { user } = useAuth();
  const { accounts } = useAccount();
  const navigate = useNavigate();

  const [weeks, setWeeks] = useState<WeeklyBoardWeek[]>([]);
  const [weekIndex, setWeekIndex] = useState(0);
  const [boardType, setBoardType] = useState<BoardKey>('profit');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [settings, setSettings] = useState<CommunitySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      const [boardRes, settingsRes] = await Promise.allSettled([
        apiClient.get('/api/community/weekly-board', { params: { latest: 1 } }),
        apiClient.get('/api/community/settings'),
      ]);
      if (cancelled) return;

      if (boardRes.status === 'fulfilled') {
        const list = extractData<WeeklyBoardWeek[]>(boardRes.value);
        const parsed = Array.isArray(list)
          ? [...list]
              .filter((item): item is WeeklyBoardWeek => Boolean(item && item.startDate && item.boards))
              .sort((a, b) => a.startDate.localeCompare(b.startDate))
          : [];
        setWeeks(parsed);
        const today = todayKey();
        const activeIndex = parsed.findIndex(
          (week) => today >= week.startDate && today <= addDays(week.startDate, 6),
        );
        setWeekIndex(activeIndex >= 0 ? activeIndex : Math.max(parsed.length - 1, 0));
      } else {
        setWeeks([]);
        setWeekIndex(0);
        setError(
          extractMessage((boardRes.reason as { response?: { data?: unknown } })?.response?.data, ''),
        );
      }

      if (settingsRes.status === 'fulfilled') {
        const data = extractData<CommunitySettings>(settingsRes.value);
        setSettings(data && typeof data === 'object' ? data : null);
      } else {
        setSettings(null);
      }

      if (!cancelled) setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [reloadKey, t]);

  const selectedWeek = weeks[weekIndex] ?? null;
  const daily = selectedWeek?.boards?.[boardType]?.daily ?? [];

  // 周期 / 榜单切换后：默认选中最后一天有数据的快照
  useEffect(() => {
    const list = selectedWeek?.boards?.[boardType]?.daily ?? [];
    const lastWithData = [...list]
      .reverse()
      .find((day) => Array.isArray(day.entries) && day.entries.length > 0);
    const target = lastWithData ?? list[list.length - 1] ?? null;
    setSelectedDate(target?.date ?? null);
  }, [selectedWeek?.week, boardType, weeks]);

  const activeDay = useMemo(
    () => daily.find((day) => day.date === selectedDate) ?? null,
    [daily, selectedDate],
  );

  const entries = useMemo(
    () =>
      [...(activeDay?.entries ?? [])].sort(
        (a, b) => (Number(a.rank) || 0) - (Number(b.rank) || 0),
      ),
    [activeDay],
  );

  const topEntries = entries.slice(0, 3);
  const restEntries = entries.slice(3);
  const podiumOrder: Array<{ entry: WeeklyBoardEntry; place: 1 | 2 | 3 }> = [];
  if (topEntries[1]) podiumOrder.push({ entry: topEntries[1], place: 2 });
  if (topEntries[0]) podiumOrder.push({ entry: topEntries[0], place: 1 });
  if (topEntries[2]) podiumOrder.push({ entry: topEntries[2], place: 3 });

  const participants = Number(selectedWeek?.participants) || Number(settings?.participants) || 0;
  const settingsDate = typeof settings?.date === 'string' && settings.date ? settings.date : '';
  const statusView = selectedWeek
    ? selectedWeek.status === 'active'
      ? { label: '进行中', tone: 'up' as const }
      : selectedWeek.status === 'future'
        ? { label: '未开始', tone: 'warn' as const }
        : { label: '已结束', tone: 'default' as const }
    : null;

  const isMine = (entry: WeeklyBoardEntry) => Number(entry.userId) === Number(user?.id);

  const myAvatarSrc = useMemo(() => resolveAvatarUrl(user?.avatar), [user?.avatar]);
  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => setAvatarFailed(false), [myAvatarSrc]);

  const myEntry = useMemo(
    () => entries.find((entry) => Number(entry.userId) === Number(user?.id)) ?? null,
    [entries, user?.id],
  );

  // 与上一名的差距，用于吸底「我的排名」卡
  const myGapText = useMemo(() => {
    if (!myEntry) return t('暂未上榜');
    const rival = entries.find((entry) => Number(entry.rank) === Number(myEntry.rank) - 1) ?? null;
    if (!rival) return t('已登顶本周期榜单 · 保持胜率');
    const diff =
      boardType === 'winrate'
        ? `${formatNumber(Math.max(rival.winRate - myEntry.winRate, 0), 1)}%`
        : boardType === 'profit'
          ? format(Math.max(rival.profitUsd - myEntry.profitUsd, 0))
          : format(Math.max(rival.amountUsd - myEntry.amountUsd, 0));
    return boardType === 'winrate'
      ? t('距离上一名仅差 {gap} 收益率', { gap: diff })
      : t('距离上一名仅差 {gap}', { gap: diff });
  }, [entries, myEntry, boardType, format, t]);

  // 吸底 CTA 按真实资产状态分流：未开户 → 开户；无可用余额 → 入金；有余额 → 交易
  const mineCta = useMemo(() => {
    const realAccount = accounts.find((item) => item.accountType === 'real') ?? null;
    if (!realAccount) return { label: t('立即开户，参与榜单'), path: '/account-open' };
    // 可用口径与后端一致：真实余额 + 已解锁赠金 − 交易中冻结
    const available =
      Number(realAccount.balance ?? 0) -
      Number(realAccount.frozenBalance ?? 0) +
      Number(realAccount.bonusUnlocked ?? 0) -
      Number(realAccount.bonusFrozen ?? 0);
    if (available <= 0) return { label: t('去入金，开始交易'), path: '/funds' };
    return { label: t('去交易，提升排名'), path: '/trade' };
  }, [accounts, t]);

  const profitText = (entry: WeeklyBoardEntry) =>
    `${entry.profitUsd >= 0 ? '+' : ''}${format(entry.profitUsd)}`;

  const metricText = (entry: WeeklyBoardEntry) => {
    if (boardType === 'winrate') return `${formatNumber(entry.winRate, 1)}%`;
    if (boardType === 'profit') return profitText(entry);
    return format(entry.amountUsd);
  };

  const metricColor = (entry: WeeklyBoardEntry) =>
    boardType === 'profit'
      ? entry.profitUsd >= 0
        ? 'var(--up)'
        : 'var(--down)'
      : 'var(--text-primary)';

  const mobileSubText = (entry: WeeklyBoardEntry) =>
    boardType === 'profit' ? format(entry.amountUsd) : profitText(entry);

  return (
    <div className="lb-page mx-auto w-full max-w-[1560px] space-y-4">
      <section className="lb-hero">
        <span className="lb-hero-orb lb-hero-orb-a" aria-hidden="true" />
        <span className="lb-hero-orb lb-hero-orb-b" aria-hidden="true" />
        <div className="lb-hero-grid">
          <div className="lb-hero-copy">
            <span className="lb-hero-kicker">GLOBAL TRADING ARENA</span>
            <h1 className="lb-hero-title">
              <span aria-hidden="true">🏆</span>{' '}
              <span className="lb-hero-title-text">{t('本周全球交易竞技场')}</span>
            </h1>
            <div className="lb-prize">
              <span className="lb-prize-label">{t('本周总奖池')}</span>
              <span className="lb-prize-value tabular">{format(3000)}</span>
              <span className="lb-prize-shine" aria-hidden="true" />
            </div>
            <p className="lb-hero-sub">
              {t('每日按日终快照更新排名')}
              <span className="lb-dot" aria-hidden="true">·</span>
              {t('{n} 人参与', {
                n: participants > 0 ? formatNumber(participants, 0) : '--',
              })}
              {settingsDate ? (
                <span className="lb-hero-asof">{t('数据截至 {date}', { date: settingsDate })}</span>
              ) : null}
            </p>
            <div className="lb-hero-chips">
              {loading ? (
                <>
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-24" />
                </>
              ) : selectedWeek && statusView ? (
                <>
                  <span className={`lb-status is-${statusView.tone}`}>{t(statusView.label)}</span>
                  <span className="lb-chip">
                    <Calendar size={12} />
                    <span className="tabular">{selectedWeek.rangeText}</span>
                  </span>
                  <span className="lb-chip">
                    <Users size={12} />
                    <span className="tabular">
                      {t('{n} 人参与', {
                        n: participants > 0 ? formatNumber(participants, 0) : '--',
                      })}
                    </span>
                  </span>
                </>
              ) : null}
            </div>
          </div>
          <div className="lb-hero-art-wrap" aria-hidden="true">
            <img className="lb-art-img" src="/images/community-hero.webp" alt="" draggable={false} />
          </div>
        </div>
      </section>

      {loading ? (
        <LeaderboardSkeleton />
      ) : error !== null ? (
        <Card className="p-5">
          <EmptyState title={t('排行榜加载失败')} hint={error || t('请稍后重试')} />
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              className="btn-ghost flex h-8 items-center gap-1.5 px-3 text-[12px]"
            >
              <RefreshCw size={13} /> {t('重试')}
            </button>
          </div>
        </Card>
      ) : !selectedWeek ? (
        <Card className="p-5">
          <EmptyState title={t('暂无榜单数据')} hint={t('榜单将在每日结算后更新')} />
        </Card>
      ) : (
        <>
          <div className="lb-toolbar">
            <div className="lb-tabs" role="tablist">
              {BOARD_TABS.map((tab) => {
                const active = boardType === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setBoardType(tab.key)}
                    className={`lb-tab ${active ? 'is-active' : ''}`}
                  >
                    <span className="lb-tab-label">{t(tab.label)}</span>
                    <span className="lb-tab-hint">{t(tab.hint)}</span>
                  </button>
                );
              })}
            </div>

            <div className="lb-toolbar-right">
              {weeks.length > 1 ? (
                <label className="lb-select">
                  <Calendar size={13} style={{ color: 'var(--text-tertiary)' }} />
                  <select
                    value={weekIndex}
                    onChange={(event) => setWeekIndex(Number(event.target.value))}
                    aria-label={t('选择周期')}
                  >
                    {weeks.map((week, index) => (
                      <option key={week.week || week.startDate} value={index}>
                        {week.rangeText} · {week.startDate}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          </div>

          {entries.length === 0 ? (
            <Card className="p-5">
              <EmptyState title={t('暂无榜单数据')} hint={t('该日期暂无日终快照')} />
            </Card>
          ) : (
            <>
              <section className="lb-podium" aria-label={t('荣誉殿堂')}>
                {podiumOrder.map(({ entry, place }) => {
                  const mine = isMine(entry);
                  const flag = countryFlag(entry.nationality);
                  const name = entry.nickname || t('用户{n}', { n: entry.userId });
                  return (
                    <article
                      key={`${entry.userId}-${place}`}
                      className={`lb-plinth lb-plinth-${place} ${mine ? 'is-mine' : ''}`}
                      style={{ '--medal': MEDAL_COLORS[place] } as CSSProperties}
                    >
                      <div className="lb-plinth-card">
                        {place === 1 ? <PodiumCrown /> : null}
                        <div className="lb-medallion" aria-hidden="true">
                          <span className={`lb-medallion-face ${flag ? 'is-flag' : ''}`}>
                            {flag || name.slice(0, 1)}
                          </span>
                          <span className="lb-medallion-rank tabular">{place}</span>
                        </div>
                        <div className="lb-plinth-name">
                          {flag ? (
                            <span className="lb-plinth-flag" title={entry.nationality}>
                              {flag}
                            </span>
                          ) : null}
                          <span className="lb-plinth-name-text">{name}</span>
                          {mine ? <Tag tone="brand">{t('我')}</Tag> : null}
                        </div>
                        <span className="lb-plinth-metric tabular" style={{ color: metricColor(entry) }}>
                          {metricText(entry)}
                        </span>
                        <span className="lb-plinth-sub">
                          {boardType === 'winrate' ? (
                            <span className={entry.profitUsd >= 0 ? 'is-up' : 'is-down'}>
                              {profitText(entry)}
                            </span>
                          ) : (
                            <span>{t('胜率 {rate}%', { rate: formatNumber(entry.winRate, 1) })}</span>
                          )}
                        </span>
                        <span className="lb-plinth-trades tabular">{t('{n} 笔', { n: entry.trades })}</span>
                      </div>
                    </article>
                  );
                })}
              </section>

              {restEntries.length > 0 ? (
                <section className="lb-board">
                  <header className="lb-board-head">
                    <h2 className="lb-board-title">{t('完整榜单')}</h2>
                    <p className="lb-board-hint">
                      {t('第 4 名起 · 共 {n} 名', { n: entries.length })}
                    </p>
                  </header>

                  <div className={`lb-col-head ${ROW_GRID}`} aria-hidden="true">
                    <span>{t('排名')}</span>
                    <span>{t('用户')}</span>
                    <span className="text-end">{t('交易笔数')}</span>
                    <span className="text-end">{t('胜率')}</span>
                    <span className="text-end">{t('净盈利')}</span>
                    <span className="text-end">{t('交易量')}</span>
                  </div>

                  <div className="lb-rows">
                    {restEntries.map((entry) => {
                      const mine = isMine(entry);
                      const name = entry.nickname || t('用户{n}', { n: entry.userId });
                      const flag = countryFlag(entry.nationality);
                      return (
                        <div key={`${entry.rank}-${entry.userId}`}>
                          <div
                            className={`lb-row lb-row-desktop hidden lg:grid ${ROW_GRID} ${
                              mine ? 'is-mine' : ''
                            }`}
                          >
                            <span className="tabular font-semibold" style={{ color: rankColor(entry.rank) }}>
                              {entry.rank}
                            </span>
                            <span className="flex min-w-0 items-center gap-2">
                              {flag ? (
                                <span className="shrink-0 text-[13px] leading-none" title={entry.nationality}>
                                  {flag}
                                </span>
                              ) : (
                                <span
                                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold"
                                  style={{ background: 'var(--bg-panel-2)', color: 'var(--text-secondary)' }}
                                >
                                  {name.slice(0, 1)}
                                </span>
                              )}
                              <span className="min-w-0 truncate font-medium">{name}</span>
                              {mine ? <Tag tone="brand">{t('我')}</Tag> : null}
                            </span>
                            <span className="tabular text-end" style={{ color: 'var(--text-secondary)' }}>
                              {formatNumber(entry.trades, 0)}
                            </span>
                            <span className="lb-win tabular text-end" style={{ color: 'var(--text-secondary)' }}>
                              <WinRing rate={entry.winRate} />
                              {formatNumber(entry.winRate, 1)}%
                            </span>
                            <span
                              className={`lb-profit tabular text-end font-medium ${
                                entry.profitUsd >= 0 ? 'is-up' : 'is-down'
                              }`}
                            >
                              {profitText(entry)}
                            </span>
                            <span className="tabular text-end" style={{ color: 'var(--text-secondary)' }}>
                              {format(entry.amountUsd)}
                            </span>
                          </div>

                          <div
                            className={`lb-row lb-row-mobile flex items-center gap-3 lg:hidden ${
                              mine ? 'is-mine' : ''
                            }`}
                          >
                            <span
                              className="tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[10.5px] font-semibold"
                              style={{ background: 'var(--bg-panel-2)', color: rankColor(entry.rank) }}
                            >
                              {entry.rank}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                {flag ? (
                                  <span className="shrink-0 text-[11px] leading-none" title={entry.nationality}>
                                    {flag}
                                  </span>
                                ) : null}
                                <span className="truncate text-[12.5px] font-medium">{name}</span>
                                {mine ? <Tag tone="brand">{t('我')}</Tag> : null}
                              </span>
                              <span
                                className="mt-0.5 block text-[10.5px]"
                                style={{ color: 'var(--text-tertiary)' }}
                              >
                                {t('{n} 笔 · 胜率 {rate}%', {
                                  n: entry.trades,
                                  rate: formatNumber(entry.winRate, 1),
                                })}
                              </span>
                            </span>
                            <span className="shrink-0 text-end">
                              <span
                                className="tabular lb-mobile-main"
                                style={{ color: metricColor(entry) }}
                              >
                                {boardType === 'winrate' ? <WinRing rate={entry.winRate} /> : null}
                                {metricText(entry)}
                              </span>
                              <span
                                className={`tabular lb-mobile-sub mt-0.5 block text-[10px] ${
                                  boardType === 'profit'
                                    ? ''
                                    : entry.profitUsd >= 0
                                      ? 'is-up'
                                      : 'is-down'
                                }`}
                              >
                                {mobileSubText(entry)}
                              </span>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : null}
            </>
          )}
        </>
      )}

      {!loading && !error && selectedWeek && entries.length > 0 ? (
        <div className="lb-mine-bar">
          {myAvatarSrc && !avatarFailed ? (
            <img
              src={myAvatarSrc}
              alt={t('用户头像')}
              className="lb-mine-avatar"
              onError={() => setAvatarFailed(true)}
            />
          ) : (
            <span className="lb-mine-avatar is-fallback" aria-hidden="true">
              {(user?.nickname || '').trim().slice(0, 1).toUpperCase() || 'U'}
            </span>
          )}
          <div className="lb-mine-copy">
            <p className="lb-mine-label">
              {t('我的排名')}
              {myEntry ? ` · #${myEntry.rank}` : ''}
            </p>
            <p className="lb-mine-gap">{myGapText}</p>
          </div>
          <button type="button" className="lb-mine-cta" onClick={() => navigate(mineCta.path)}>
            <span>{mineCta.label}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}

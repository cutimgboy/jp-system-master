import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, EmptyState, Skeleton } from '../components/ui/Card';
import { apiClient, extractData, extractMessage } from '../lib/api';
import { NEWBIE_CATEGORIES, NEWBIE_TASK_META, resolveNewbieTarget } from '../lib/newbie';
import { localeOf, t as translateText } from '../i18n';
import { useCurrency } from '../store/currency';
import { useI18n } from '../store/language';
import type {
  ChallengeRuntime,
  ChallengeTask,
  InviteInfo,
  InviteRewardsRuntime,
  NewbieRuntime,
  NewbieTask,
} from '../lib/types';

type TabKey = 'newbie' | 'challenge' | 'checkin' | 'invite' | 'rebate';
type PeriodKey = 'week' | 'month';
type Tone = 'up' | 'down';
type Translate = (key: string, vars?: Record<string, string | number>) => string;
type GlyphKind = 'rocket' | 'trophy' | 'calendar' | 'gift' | 'bag';
type Origin = { x: number; y: number } | undefined;

/** 打卡运行时（后端未在 web 类型中定义，页面内局部声明） */
interface CheckinTier {
  id: string;
  name: string;
  subtitle: string;
  reward: number;
  status: 'claimed' | 'claimable' | 'todo';
  progressTarget: number;
}

interface CheckinRuntime {
  enabled: boolean;
  month: string;
  daysInMonth: number;
  today: number;
  checkedDays: number[];
  checkedCount: number;
  claimedIds: string[];
  lastMakeupDate: string;
  makeupUsedToday: boolean;
  makeupUnlocked: boolean;
  rewards: CheckinTier[];
}

interface Toast {
  text: string;
  tone: Tone;
  amount?: string;
  kind?: 'cash' | 'bonus';
}

interface Burst {
  id: number;
  kind: 'cash' | 'bonus';
  x: number;
  y: number;
  dx: number;
  dy: number;
}

function errorMessage(error: unknown, fallback: string) {
  const message = extractMessage((error as { response?: { data?: unknown } })?.response?.data, fallback);
  // 后台活动接口返回中文提示，按当前语言翻译；无对应词条时原样返回
  return translateText(message);
}

function durationText(ms: number, t: Translate) {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}${t('天')} ${hours}${t('小时')}`;
  if (hours > 0) return `${hours}${t('小时')} ${minutes}${t('分钟')}`;
  return `${minutes}${t('分钟')}`;
}

function clamp(value: number) {
  return Math.min(100, Math.max(0, value));
}

function maskNickname(nickname: string) {
  return nickname.length > 5 ? `${nickname.slice(0, 3)}***${nickname.slice(-2)}` : nickname;
}

const CATEGORY_TONES: Record<string, { color: string; bg: string }> = {
  开户: { color: '#60a5fa', bg: 'rgba(59,130,246,0.14)' },
  新手互动: { color: '#f472b6', bg: 'rgba(236,72,153,0.14)' },
  模拟交易: { color: '#34d399', bg: 'rgba(16,185,129,0.14)' },
  入金: { color: '#fbbf24', bg: 'rgba(245,158,11,0.14)' },
  真实交易: { color: '#c084fc', bg: 'rgba(168,85,247,0.14)' },
};

const CATEGORY_HINT: Record<string, string> = {
  开户: '完善账户资料，解锁完整交易权限',
  新手互动: '简单互动一步到位，快速熟悉平台',
  模拟交易: '零风险练手，积累真实盘感',
  入金: '首次入金激活专属赠金',
  真实交易: '用真实交易验证策略，赢取高额赠金',
};

const METRIC_LABEL: Record<string, string> = {
  tradeCount: '交易频次',
  deposit: '入金',
  profitCount: '盈利笔数',
  categoryVolume: '品种交易',
};

/** 3D 主题图标：火箭 / 奖杯 / 日历 / 盲盒 / 钱袋 */
function CampaignGlyph({ kind }: { kind: GlyphKind }) {
  const gid = `campaign-glyph-${kind}`;
  return (
    <svg viewBox="0 0 64 64" className="campaign-glyph-svg" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
          <stop offset="52%" stopColor="currentColor" stopOpacity="0.95" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.55" />
        </linearGradient>
      </defs>
      <g fill={`url(#${gid})`}>
        {kind === 'rocket' ? (
          <>
            <path d="M32 4c8.5 6.4 12.5 15.6 12.5 25l-5.5 8.5h-14L19.5 29C19.5 19.6 23.5 10.4 32 4Z" />
            <circle cx="32" cy="24.5" r="5.6" fill="rgba(9,9,11,0.55)" />
            <path d="M19.8 35.6 12 42.2l9.6 2.2 3.2-8.2Z" opacity="0.85" />
            <path d="M44.2 35.6 52 42.2l-9.6 2.2-3.2-8.2Z" opacity="0.85" />
            <path d="M27.4 45.6h9.2L32 59.5l-4.6-13.9Z" opacity="0.75" />
          </>
        ) : null}
        {kind === 'trophy' ? (
          <>
            <path d="M20 10h24v10.5c0 6.6-5.4 12-12 12s-12-5.4-12-12V10Z" />
            <path d="M20 14.5h-6.2c0 4.9 3.1 9 7.4 10.6M44 14.5h6.2c0 4.9-3.1 9-7.4 10.6" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" opacity="0.75" />
            <path d="M28.8 30h6.4v9h-6.4z" opacity="0.85" />
            <path d="M22 41h20l3 9H19l3-9Z" />
            <path d="M25.5 54h13v4h-13z" opacity="0.7" />
          </>
        ) : null}
        {kind === 'calendar' ? (
          <>
            <rect x="10" y="14" width="44" height="38" rx="9" />
            <rect x="16" y="23" width="32" height="22" rx="5" fill="rgba(9,9,11,0.38)" />
            <rect x="22" y="8" width="4" height="11" rx="2" />
            <rect x="38" y="8" width="4" height="11" rx="2" />
            <circle cx="23.5" cy="30" r="2.3" fill="#ffffff" opacity="0.92" />
            <circle cx="32" cy="30" r="2.3" fill="#ffffff" opacity="0.92" />
            <circle cx="40.5" cy="30" r="2.3" fill="#ffffff" opacity="0.55" />
            <circle cx="23.5" cy="38" r="2.3" fill="#ffffff" opacity="0.55" />
            <circle cx="32" cy="38" r="2.3" fill="#ffffff" opacity="0.92" />
          </>
        ) : null}
        {kind === 'gift' ? (
          <>
            <rect x="14" y="26" width="36" height="28" rx="5" />
            <rect x="10" y="17" width="44" height="10" rx="4" />
            <rect x="28.5" y="17" width="7" height="37" fill="rgba(9,9,11,0.32)" />
            <path d="M32 17c-8.5-1.2-12-4.4-12-8.2 0-3 2.8-5 5.9-4 4.3 1.4 6.1 7.1 6.1 12.2Zm0 0c8.5-1.2 12-4.4 12-8.2 0-3-2.8-5-5.9-4C33.8 6.2 32 11.9 32 17Z" fill="rgba(255,255,255,0.7)" />
          </>
        ) : null}
        {kind === 'bag' ? (
          <>
            <path d="M19 22h26l4.5 31h-35L19 22Z" />
            <path d="M24.5 23c0-6.4 3.1-11.5 7.5-11.5S39.5 16.6 39.5 23" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" opacity="0.8" />
            <text x="32" y="45" textAnchor="middle" fontSize="17" fontWeight="800" fill="rgba(9,9,11,0.5)">$</text>
          </>
        ) : null}
      </g>
    </svg>
  );
}

function CoinMark({ size = 18 }: { size?: number }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.56) } as CSSProperties;
  return (
    <span className="checkin-coin" style={style}>
      $
    </span>
  );
}

function TreasureChest({ open }: { open: boolean }) {
  return (
    <div className={`chest ${open ? 'is-open' : 'is-sealed'}`}>
      <span className="chest-glow" />
      <span className="chest-lid" />
      <span className="chest-body" />
      <span className="chest-band" />
      <span className="chest-lock">{open ? '✓' : '🔒'}</span>
    </div>
  );
}

function ProgressRail({ percent, tone = 'brand' }: { percent: number; tone?: 'brand' | 'cash' | 'bonus' }) {
  return (
    <div className="rail">
      <div className={`rail-fill ${tone === 'cash' ? 'is-cash' : tone === 'bonus' ? 'is-bonus' : ''}`} style={{ width: `${clamp(percent)}%` }} />
    </div>
  );
}

function StatTile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'cash' | 'bonus' }) {
  return (
    <div className="hero-glass">
      <p className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
        {label}
      </p>
      <p
        className={`tabular mt-1 text-[18px] font-bold leading-6 ${tone === 'cash' ? 'num-cash' : tone === 'bonus' ? 'num-bonus' : ''}`}
        style={tone ? undefined : { color: 'var(--text-primary)' }}
      >
        {value}
      </p>
      {hint ? (
        <p className="mt-0.5 text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function LoadingCard() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-[188px] w-full" />
      <div className="grid gap-3 md:grid-cols-2">
        <Skeleton className="h-[104px] w-full" />
        <Skeleton className="h-[104px] w-full" />
        <Skeleton className="h-[104px] w-full" />
        <Skeleton className="h-[104px] w-full" />
      </div>
    </div>
  );
}

function ErrorCard({ message, retryLabel, onRetry }: { message: string; retryLabel: string; onRetry: () => void }) {
  return (
    <Card className="p-5">
      <EmptyState title={message} />
      <div className="flex justify-center">
        <button type="button" className="btn-ghost px-4 py-2 text-[12px]" onClick={onRetry}>
          {retryLabel}
        </button>
      </div>
    </Card>
  );
}

function RuleList({ title, rules }: { title: string; rules: string[] }) {
  return (
    <Card className="p-5">
      <h2 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
        {title}
      </h2>
      <ul className="mt-3 space-y-2">
        {rules.map((rule) => (
          <li key={rule} className="flex gap-2 text-[11.5px] leading-5" style={{ color: 'var(--text-secondary)' }}>
            <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full" style={{ background: 'var(--brand-to)' }} />
            <span>{rule}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

interface TabCard {
  key: TabKey;
  name: string;
  benefit: string;
  note: string;
  kind: 'bonus' | 'cash';
  glyph: GlyphKind;
  accent: string;
  accent2: string;
  badge: string;
  badgeTone: 'brand' | 'gold' | 'danger';
  dot?: boolean;
}

export default function CampaignsPage() {
  const { t, language } = useI18n();
  const { format } = useCurrency();
  const navigate = useNavigate();

  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<TabKey>(() => {
    const fromUrl = searchParams.get('tab');
    return fromUrl && ['newbie', 'challenge', 'checkin', 'invite', 'rebate'].includes(fromUrl)
      ? (fromUrl as TabKey)
      : 'newbie';
  });
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodKey>('week');
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const [bursts, setBursts] = useState<Burst[]>([]);

  const burstSeq = useRef(0);
  const taskListRef = useRef<HTMLDivElement>(null);

  // 分类切换同步到 URL，便于从首页/资金页深链直达对应活动分类
  useEffect(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', tab);
        return next;
      },
      { replace: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const [newbie, setNewbie] = useState<NewbieRuntime | null>(null);
  const [newbieLoading, setNewbieLoading] = useState(true);
  const [newbieError, setNewbieError] = useState('');

  const [challenge, setChallenge] = useState<ChallengeRuntime | null>(null);
  const [challengeLoading, setChallengeLoading] = useState(true);
  const [challengeError, setChallengeError] = useState('');
  const [challengeAt, setChallengeAt] = useState(0);

  const [checkin, setCheckin] = useState<CheckinRuntime | null>(null);
  const [checkinLoading, setCheckinLoading] = useState(true);
  const [checkinError, setCheckinError] = useState('');

  const [inviteInfo, setInviteInfo] = useState<InviteInfo | null>(null);
  const [invite, setInvite] = useState<InviteRewardsRuntime | null>(null);
  const [inviteLoading, setInviteLoading] = useState(true);
  const [inviteError, setInviteError] = useState('');

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.amount ? 3400 : 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const loadNewbie = useCallback(
    async (silent = false) => {
      if (!silent) setNewbieLoading(true);
      setNewbieError('');
      try {
        const res = await apiClient.get('/user/newbie/tasks');
        setNewbie(extractData<NewbieRuntime>(res));
      } catch (error) {
        setNewbieError(errorMessage(error, t('加载失败，请稍后重试')));
      } finally {
        if (!silent) setNewbieLoading(false);
      }
    },
    [t],
  );

  const loadChallenge = useCallback(
    async (silent = false) => {
      if (!silent) setChallengeLoading(true);
      setChallengeError('');
      try {
        const res = await apiClient.get('/user/challenge/tasks');
        setChallenge(extractData<ChallengeRuntime>(res));
        setChallengeAt(Date.now());
      } catch (error) {
        setChallengeError(errorMessage(error, t('加载失败，请稍后重试')));
      } finally {
        if (!silent) setChallengeLoading(false);
      }
    },
    [t],
  );

  const loadCheckin = useCallback(
    async (silent = false) => {
      if (!silent) setCheckinLoading(true);
      setCheckinError('');
      try {
        const res = await apiClient.get('/user/checkin/runtime');
        setCheckin(extractData<CheckinRuntime>(res));
      } catch (error) {
        setCheckinError(errorMessage(error, t('加载失败，请稍后重试')));
      } finally {
        if (!silent) setCheckinLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    void loadNewbie();
    void loadChallenge();
    void loadCheckin();
  }, [loadNewbie, loadChallenge, loadCheckin]);

  const loadInvite = useCallback(
    async (silent = false) => {
      if (!silent) setInviteLoading(true);
      setInviteError('');
      try {
        const [infoRes, runtimeRes] = await Promise.all([
          apiClient.get('/user/invite/info'),
          apiClient.get('/user/invite/rewards'),
        ]);
        setInviteInfo(extractData<InviteInfo>(infoRes));
        setInvite(extractData<InviteRewardsRuntime>(runtimeRes));
      } catch (error) {
        setInviteError(errorMessage(error, t('加载失败，请稍后重试')));
      } finally {
        if (!silent) setInviteLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    void loadInvite();
  }, [loadInvite]);

  const newbieClaimed = newbie ? newbie.tasks.filter((item) => item.status === 'claimed').length : 0;
  const newbieTotal = newbie?.tasks.length ?? 0;
  const newbieClaimableTasks = useMemo(
    () => (newbie ? newbie.tasks.filter((item) => item.status === 'claimable') : []),
    [newbie],
  );
  const newbieClaimableSum = newbieClaimableTasks.reduce((sum, item) => sum + item.reward, 0);
  const newbieClaimable = newbieClaimableTasks.length;

  const currentPeriod = challenge ? (period === 'week' ? challenge.weekly : challenge.monthly) : null;
  const currentRemaining =
    currentPeriod && challengeAt > 0 ? Math.max(0, currentPeriod.countdown.totalMs - (clock - challengeAt)) : 0;
  const challengeClaimableTasks = useMemo(
    () => (currentPeriod ? currentPeriod.tasks.filter((item) => item.status === 'claimable') : []),
    [currentPeriod],
  );
  const challengeClaimableSum = challengeClaimableTasks.reduce((sum, item) => sum + item.reward, 0);
  const challengeClaimed = currentPeriod ? currentPeriod.tasks.filter((item) => item.status === 'claimed').length : 0;

  const checkinClaimableTiers = useMemo(
    () => (checkin ? checkin.rewards.filter((item) => item.status === 'claimable') : []),
    [checkin],
  );
  const checkinClaimableSum = checkinClaimableTiers.reduce((sum, item) => sum + item.reward, 0);
  const checkinClaimedReward = checkin
    ? checkin.rewards.filter((item) => item.status === 'claimed').reduce((sum, item) => sum + item.reward, 0)
    : 0;

  const inviteClaimableFriends = useMemo(
    () => (invite ? invite.friends.filter((item) => item.status === 'claimable') : []),
    [invite],
  );
  const inviteClaimableSum = inviteClaimableFriends.reduce((sum, item) => sum + (item.claimableReward ?? 0), 0);
  const inviteClaimable = inviteClaimableFriends.length;
  const inviteWeekRebate = invite ? invite.tradeFriends.reduce((sum, item) => sum + item.weekRebate, 0) : 0;
  const inviteMonthRebate = invite ? invite.tradeFriends.reduce((sum, item) => sum + item.monthRebate, 0) : 0;

  const weekdayLabels = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(localeOf(language), { weekday: 'short' });
    return Array.from({ length: 7 }, (_, index) => formatter.format(new Date(2024, 0, 1 + index)));
  }, [language]);

  const calendar = useMemo(() => {
    if (!checkin) return null;
    const [year, monthNumber] = checkin.month.split('-').map(Number);
    const offset = (new Date(year, monthNumber - 1, 1).getDay() + 6) % 7;
    const cells: Array<number | null> = [
      ...Array.from({ length: offset }, () => null),
      ...Array.from({ length: checkin.daysInMonth }, (_, index) => index + 1),
    ];
    return { year, monthNumber, cells };
  }, [checkin]);

  const dayLabel = (day: number) => {
    if (!calendar) return String(day);
    return new Intl.DateTimeFormat(localeOf(language), { month: 'short', day: 'numeric' }).format(
      new Date(calendar.year, calendar.monthNumber - 1, day),
    );
  };

  const todayChecked = checkin ? checkin.checkedDays.includes(checkin.today) : false;
  const canSelectMakeup = Boolean(checkin?.makeupUnlocked) && !checkin?.makeupUsedToday;

  const newbieCategoryStats = useMemo(() => {
    if (!newbie) return [];
    return NEWBIE_CATEGORIES.map((cat) => {
      const tasks = newbie.tasks.filter((task) => NEWBIE_TASK_META[task.id]?.category === cat.key);
      const claimed = tasks.filter((task) => task.status === 'claimed').length;
      return {
        key: cat.key,
        total: tasks.length,
        claimed,
        done: tasks.length > 0 && claimed === tasks.length,
        reward: cat.cumulativeReward,
      };
    });
  }, [newbie]);

  const treasureChests = useMemo(() => {
    const isDone = (key: string) => newbieCategoryStats.find((item) => item.key === key)?.done ?? false;
    return [
      { key: '开户', label: '开户礼包', pos: 25, reward: 8, done: isDone('开户') },
      { key: '模拟交易', label: '模拟达人', pos: 50, reward: 30, done: isDone('模拟交易') },
      { key: '入金', label: '入金先锋', pos: 75, reward: 300, done: isDone('入金') },
      { key: '真实交易', label: '交易王者', pos: 100, reward: 500, done: isDone('真实交易') },
    ];
  }, [newbieCategoryStats]);

  const levelReached = useMemo(() => {
    if (!invite) return 0;
    return invite.friends.reduce((max, friend) => {
      const reached = friend.claimedLevels.length ? Math.max(...friend.claimedLevels) : friend.displayLevel;
      return Math.max(max, reached);
    }, 0);
  }, [invite]);

  const tabCards: TabCard[] = [
    {
      key: 'newbie',
      name: t('新手启航'),
      benefit: `${t('最高')} ${format(newbie?.totalReward ?? 500, 0)}`,
      note: `${newbieTotal || 37} ${t('个任务')}`,
      kind: 'bonus',
      glyph: 'rocket',
      accent: '#6c48f5',
      accent2: '#a78bfa',
      badge: newbieClaimable > 0 ? `${t('待领')} ${format(newbieClaimableSum, 0)}` : `${t('进度')} ${newbieClaimed}/${newbieTotal}`,
      badgeTone: newbieClaimable > 0 ? 'gold' : 'brand',
      dot: newbieClaimable > 0,
    },
    {
      key: 'challenge',
      name: t('交易进阶挑战'),
      benefit: `${t('最高')} ${format(challenge?.rewardPool ?? 600, 0)}`,
      note: t('周/月双周期'),
      kind: 'bonus',
      glyph: 'trophy',
      accent: '#7c3aed',
      accent2: '#e879f9',
      badge: challengeClaimableSum > 0 ? `${t('待领')} ${format(challengeClaimableSum, 0)}` : `${t('进度')} ${challengeClaimed}/${currentPeriod?.tasks.length ?? 14}`,
      badgeTone: challengeClaimableSum > 0 ? 'gold' : 'brand',
      dot: challengeClaimableSum > 0,
    },
    {
      key: 'checkin',
      name: t('本月打卡'),
      benefit: t('打卡领赠金'),
      note: `${checkin?.checkedCount ?? 0}/${checkin?.daysInMonth ?? 30} ${t('已打卡')}`,
      kind: 'bonus',
      glyph: 'calendar',
      accent: '#0ea5e9',
      accent2: '#22d3ee',
      badge: todayChecked ? `${t('已打卡')}` : t('今日未打卡'),
      badgeTone: todayChecked ? 'brand' : 'danger',
      dot: !todayChecked,
    },
    {
      key: 'invite',
      name: t('邀请好友'),
      benefit: t('上不封顶'),
      note: `${inviteInfo?.inviteeCount ?? 0} ${t('位好友')}`,
      kind: 'cash',
      glyph: 'gift',
      accent: '#d97706',
      accent2: '#fbbf24',
      badge: inviteClaimable > 0 ? `${t('待领')} ${format(inviteClaimableSum, 0)}` : `${t('已邀')} ${inviteInfo?.inviteeCount ?? 0} ${t('人')}`,
      badgeTone: inviteClaimable > 0 ? 'gold' : 'brand',
      dot: inviteClaimable > 0,
    },
    {
      key: 'rebate',
      name: t('交易返佣'),
      benefit: `${invite?.rebateRate ?? 15}%`,
      note: t('按周结算'),
      kind: 'cash',
      glyph: 'bag',
      accent: '#047857',
      accent2: '#fbbf24',
      badge: `${t('累计')} ${format(invite?.summary.rebateTotal ?? 0, 0)}`,
      badgeTone: 'gold',
    },
  ];

  const spawnBurst = (origin: Origin, kind: 'cash' | 'bonus') => {
    const target = { x: window.innerWidth - 120, y: 68 };
    const start = origin ?? { x: window.innerWidth / 2, y: window.innerHeight * 0.58 };
    const id = ++burstSeq.current;
    setBursts((prev) => [...prev, { id, kind, x: start.x, y: start.y, dx: target.x - start.x, dy: target.y - start.y }]);
    window.setTimeout(() => setBursts((prev) => prev.filter((item) => item.id !== id)), 1500);
  };

  const notifyClaim = (amount: number, kind: 'cash' | 'bonus', origin: Origin, text?: string) => {
    setToast({
      tone: 'up',
      text: text ?? (kind === 'cash' ? t('现金已到账') : t('赠金已到账')),
      amount: format(amount),
      kind,
    });
    spawnBurst(origin, kind);
  };

  const claimNewbie = async (task: NewbieTask, origin: Origin) => {
    if (busy) return;
    setBusy(`newbie:${task.id}`);
    try {
      await apiClient.post(`/user/newbie/tasks/${task.id}/claim`);
      await loadNewbie(true);
      notifyClaim(task.reward, 'bonus', origin);
    } catch (error) {
      setToast({ text: errorMessage(error, t('领取失败，请稍后重试')), tone: 'down' });
    } finally {
      setBusy(null);
    }
  };

  const claimChallenge = async (task: ChallengeTask, origin: Origin) => {
    if (busy) return;
    setBusy(`challenge:${task.id}`);
    try {
      await apiClient.post(`/user/challenge/tasks/${period}/${task.id}/claim`);
      await loadChallenge(true);
      notifyClaim(task.reward, 'bonus', origin);
    } catch (error) {
      setToast({ text: errorMessage(error, t('领取失败，请稍后重试')), tone: 'down' });
    } finally {
      setBusy(null);
    }
  };

  const claimInvite = async (friendId: number, level: number, reward: number, origin: Origin) => {
    if (busy) return;
    setBusy(`invite:${friendId}`);
    try {
      await apiClient.post('/user/invite/claim', { friendId, level });
      await loadInvite(true);
      notifyClaim(reward, 'cash', origin);
    } catch (error) {
      setToast({ text: errorMessage(error, t('领取失败，请稍后重试')), tone: 'down' });
    } finally {
      setBusy(null);
    }
  };

  const copyInviteText = async (text: string | undefined, successText: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setToast({ text: successText, tone: 'up' });
    } catch {
      setToast({ text: t('复制失败，请手动复制'), tone: 'down' });
    }
  };

  const shareTo = (network: 'whatsapp' | 'telegram' | 'x' | 'facebook') => {
    const link = inviteInfo?.inviteLink ?? '';
    const text = `${t('加入 JPM 交易平台，使用我的邀请码')} ${inviteInfo?.inviteCode ?? ''} ${link}`;
    const url =
      network === 'whatsapp'
        ? `https://wa.me/?text=${encodeURIComponent(text)}`
        : network === 'telegram'
          ? `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`
          : network === 'x'
            ? `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`
            : `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const doCheckin = async (origin?: Origin) => {
    if (busy) return;
    setBusy('checkin');
    try {
      const res = await apiClient.post('/user/checkin/checkin');
      const data = extractData<CheckinRuntime>(res);
      if (data) setCheckin(data);
      else await loadCheckin(true);
      setToast({ text: t('打卡成功'), tone: 'up' });
      if (origin) spawnBurst(origin, 'bonus');
    } catch (error) {
      setToast({ text: errorMessage(error, t('打卡失败，请稍后重试')), tone: 'down' });
    } finally {
      setBusy(null);
    }
  };

  const doMakeup = async () => {
    if (busy || selectedDay == null) return;
    setBusy('makeup');
    try {
      const res = await apiClient.post('/user/checkin/makeup', { day: selectedDay });
      const data = extractData<CheckinRuntime>(res);
      if (data) setCheckin(data);
      else await loadCheckin(true);
      setSelectedDay(null);
      setToast({ text: t('补签成功'), tone: 'up' });
    } catch (error) {
      setToast({ text: errorMessage(error, t('补签失败，请稍后重试')), tone: 'down' });
    } finally {
      setBusy(null);
    }
  };

  const claimTier = async (tier: CheckinTier, origin: Origin) => {
    if (busy) return;
    setBusy(`tier:${tier.id}`);
    try {
      const res = await apiClient.post(`/user/checkin/rewards/${tier.id}/claim`);
      const data = extractData<{ runtime?: CheckinRuntime }>(res);
      if (data?.runtime) setCheckin(data.runtime);
      else await loadCheckin(true);
      notifyClaim(tier.reward, 'bonus', origin);
    } catch (error) {
      setToast({ text: errorMessage(error, t('领取失败，请稍后重试')), tone: 'down' });
    } finally {
      setBusy(null);
    }
  };

  const goTask = (taskId: string) => {
    navigate(resolveNewbieTarget(taskId));
  };

  const scrollToTasks = () => {
    taskListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="campaign-page mx-auto w-full max-w-[1560px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[24px] font-bold tracking-tight">{t('活动中心')}</h1>
            <span className="kind-chip bonus">{t('任务大厅')}</span>
          </div>
          <p className="mt-1 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            {t('完成任务、邀请好友与交易返佣，多重奖励等你领取')}
          </p>
        </div>
      </div>

      <div className="campaign-tabs" role="tablist">
        {tabCards.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.key)}
              className={`campaign-tab ${active ? 'is-active' : ''}`}
              style={{ '--accent': item.accent, '--accent-2': item.accent2 } as CSSProperties}
            >
              <span className="campaign-tab-inner">
                <span className={`campaign-glyph ${active ? 'is-active' : ''}`}>
                  <CampaignGlyph kind={item.glyph} />
                </span>
                <span className="campaign-head">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="campaign-name">{item.name}</span>
                    <span className={`kind-chip ${item.kind}`}>{item.kind === 'cash' ? t('现金') : t('赠金')}</span>
                  </span>
                  <span className="campaign-note">{item.note}</span>
                </span>
                <span className="campaign-benefit">{item.benefit}</span>
                <span className="mt-auto flex items-center justify-end gap-2">
                  {!active ? <span className="campaign-foot me-auto">{t('点击查看')}</span> : null}
                  <span className={`campaign-badge is-${item.badgeTone}`}>
                    {item.dot ? <span className="badge-dot" /> : null}
                    {item.badge}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {tab === 'newbie' ? (
        newbieLoading ? (
          <LoadingCard />
        ) : newbieError ? (
          <ErrorCard message={newbieError} retryLabel={t('重试')} onRetry={() => void loadNewbie()} />
        ) : newbie && !newbie.enabled ? (
          <Card className="p-10">
            <EmptyState title={t('活动暂未开放')} hint={t('活动暂未开放，敬请期待')} />
          </Card>
        ) : newbie ? (
          <div className="animate-fade-in space-y-4">
            <section className="campaign-hero">
              <span className="hero-orb hero-orb-a" />
              <span className="hero-orb hero-orb-b" />
              <div className="relative z-10 grid gap-5 lg:grid-cols-[1.15fr_1fr] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="kind-chip bonus">{t('赠金')}</span>
                    <span className="hero-kicker">{t('仅用于交易，不可提现')}</span>
                  </div>
                  <p className="mt-3 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    {t('剩余可领')}
                  </p>
                  <p className="hero-amount num-bonus">{format(newbie.remainingReward)}</p>
                  <p className="mt-1 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                    {t('完成全部 {count} 项任务，最高可得 {amount} 赠金', {
                      count: newbieTotal,
                      amount: format(newbie.totalReward),
                    })}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button type="button" className="hero-cta" onClick={scrollToTasks}>
                      {t('继续做任务')} <span aria-hidden="true">→</span>
                    </button>
                    <span className={`countdown-pill ${newbie.daysLeft <= 3 ? 'is-urgent' : ''}`}>
                      <span aria-hidden="true">⏳</span> {t('仅剩 {days} 天', { days: newbie.daysLeft })}
                    </span>
                  </div>
                </div>
                <div className="hero-side">
                  <div className="flex items-center justify-between">
                    <p className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                      {t('任务进度')}
                    </p>
                    <span className="tabular text-[12px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      {newbieClaimed}/{newbieTotal}
                    </span>
                  </div>
                  <div className="mt-2">
                    <ProgressRail percent={newbieTotal ? (newbieClaimed / newbieTotal) * 100 : 0} tone="bonus" />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <StatTile label={t('已入账赠金')} value={format(newbie.claimedTotal)} tone="bonus" />
                    <StatTile
                      label={t('可领取任务')}
                      value={`${newbieClaimable} ${t('项')}`}
                      hint={newbieClaimable > 0 ? `${format(newbieClaimableSum)} ${t('待领取')}` : t('暂无待领取')}
                    />
                  </div>
                </div>
              </div>
              <div className="relative z-10 mt-6">
                <div className="mb-1 flex items-center justify-between">
                  <p className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                    <span aria-hidden="true">🗺️</span> {t('寻宝进度')}
                  </p>
                  <p className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                    {t('点亮 4 个宝箱，解锁全部赠金')}
                  </p>
                </div>
                <div className="treasure-wrap">
                  <div className="treasure-track">
                    <div
                      className="treasure-fill"
                      style={{ width: `${newbieTotal ? (newbieClaimed / newbieTotal) * 100 : 0}%` }}
                    />
                  </div>
                  {treasureChests.map((chest) => (
                    <div
                      key={chest.key}
                      className={`treasure-node ${chest.pos === 100 ? 'is-end' : ''} ${chest.done ? 'is-done' : ''}`}
                      style={{ left: `${chest.pos}%` }}
                    >
                      <TreasureChest open={chest.done} />
                      <span className="treasure-label">{t(chest.label)}</span>
                      <span className={`treasure-reward ${chest.done ? 'num-cash' : ''}`}>+{format(chest.reward)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <div ref={taskListRef} className="flex flex-wrap items-end justify-between gap-2 pt-1">
              <div>
                <h2 className="text-[15px] font-semibold">{t('任务清单')}</h2>
                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  {t('完成越多，宝箱开启越多')}
                </p>
              </div>
              <span className="campaign-badge is-brand">
                {newbieClaimed}/{newbieTotal}
              </span>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {newbie.tasks.map((task) => {
                const meta = NEWBIE_TASK_META[task.id];
                const category = meta?.category ?? '任务';
                const tone = CATEGORY_TONES[category] ?? { color: '#a78bfa', bg: 'rgba(139,92,246,0.14)' };
                const hint = CATEGORY_HINT[category] ?? '';
                const claiming = busy === `newbie:${task.id}`;
                return (
                  <article
                    key={task.id}
                    className={`quest-card ${task.status === 'claimable' ? 'is-claimable' : ''} ${task.status === 'claimed' ? 'is-claimed' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="quest-chip" style={{ color: tone.color, background: tone.bg }}>
                          {t(category)}
                        </span>
                        <h3 className="mt-2 text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {t(meta?.name ?? task.id)}
                        </h3>
                        <p className="mt-1 text-[11px] leading-4" style={{ color: 'var(--text-tertiary)' }}>
                          {t(hint)}
                        </p>
                      </div>
                      <div className="shrink-0 text-end">
                        <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                          {t('赠金')}
                        </p>
                        <p className="quest-reward num-bonus">+{format(task.reward)}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="quest-status">
                        {task.status === 'claimed'
                          ? t('已存入赠金账户')
                          : task.status === 'claimable'
                            ? t('奖励已解锁，速领')
                            : t('完成条件后自动解锁')}
                      </span>
                      {task.status === 'claimed' ? (
                        <button type="button" className="quest-btn is-done" disabled>
                          {t('已入账')}
                        </button>
                      ) : task.status === 'claimable' ? (
                        <button
                          type="button"
                          className="quest-btn is-claim"
                          disabled={busy !== null}
                          onClick={(event) => void claimNewbie(task, { x: event.clientX, y: event.clientY })}
                        >
                          {claiming ? t('领取中…') : `${t('立即领取')} 🎁`}
                        </button>
                      ) : (
                        <button type="button" className="quest-btn is-todo" onClick={() => goTask(task.id)}>
                          {t('去完成')} <span aria-hidden="true">›</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : null
      ) : null}

      {tab === 'challenge' ? (
        challengeLoading ? (
          <LoadingCard />
        ) : challengeError ? (
          <ErrorCard message={challengeError} retryLabel={t('重试')} onRetry={() => void loadChallenge()} />
        ) : challenge && !challenge.enabled ? (
          <Card className="p-10">
            <EmptyState title={t('活动暂未开放')} hint={t('活动暂未开放，敬请期待')} />
          </Card>
        ) : challenge && !challenge.unlocked ? (
          <div className="animate-fade-in space-y-4">
            <section className="challenge-lock-banner">
              <span className="challenge-lock-icon" aria-hidden="true">
                🔒
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="challenge-lock-badge">{t('待解锁')}</span>
                  <span className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {t('完成新手启航任务后解锁')}
                  </span>
                </div>
                <p className="mt-1 text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                  {t('新手启航全部任务完成，或活动周期结束后自动解锁')}
                </p>
              </div>
              <button
                type="button"
                className="btn-primary shrink-0 px-4 py-2 text-[12px]"
                onClick={() => setTab('newbie')}
              >
                {t('前往新手任务')}
              </button>
            </section>

            {currentPeriod ? (
              <div className="challenge-preview" aria-hidden="true">
                <span className="challenge-preview-tag">{t('内容预览')}</span>
                <div className="challenge-preview-body">
                  <section className="campaign-hero">
                    <span className="hero-orb hero-orb-a" />
                    <span className="hero-orb hero-orb-b" />
                    <div className="relative z-10 grid gap-5 lg:grid-cols-[1.15fr_1fr] lg:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="kind-chip bonus">{t('赠金')}</span>
                          <span className="hero-kicker">{t('进阶交易者专属')}</span>
                        </div>
                        <p className="mt-3 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                          {t('本月奖励池')}
                        </p>
                        <p className="hero-amount num-bonus">{format(challenge.rewardPool)}</p>
                        <p className="mt-1 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                          {t('完成本周/本月挑战，用交易实力赢取更高档位')}
                        </p>
                      </div>
                      <div className="hero-side">
                        <div className="flex items-center justify-between">
                          <p className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                            {t('完成进度')}
                          </p>
                          <span className="tabular text-[12px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                            0/{currentPeriod.tasks.length}
                          </span>
                        </div>
                        <div className="mt-2">
                          <ProgressRail percent={0} tone="bonus" />
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <StatTile label={t('本期已领')} value={format(0)} tone="bonus" />
                          <StatTile label={t('可领取')} value={`0 ${t('项')}`} hint={t('暂无待领取')} />
                        </div>
                      </div>
                    </div>
                  </section>

                  <div className="mt-4 grid gap-3 xl:grid-cols-2">
                    {currentPeriod.tasks.slice(0, 4).map((task) => {
                      const isAmount = task.metric === 'deposit' || task.metric === 'categoryVolume';
                      const progressText = isAmount
                        ? `${format(task.progress, 0)}/${format(task.target, 0)}`
                        : `${Math.round(task.progress)}/${Math.round(task.target)}`;
                      const percent = task.target > 0 ? (task.progress / task.target) * 100 : 0;
                      return (
                        <article key={`preview-${task.id}`} className="quest-card">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <span className="quest-chip" style={{ color: '#c084fc', background: 'rgba(168,85,247,0.14)' }}>
                                {t(METRIC_LABEL[task.metric] ?? '挑战')}
                              </span>
                              <h3 className="mt-2 text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                                {t(task.name)}
                              </h3>
                              <p className="mt-1 text-[11px] leading-4" style={{ color: 'var(--text-tertiary)' }}>
                                {t(task.subtitle)}
                              </p>
                            </div>
                            <div className="shrink-0 text-end">
                              <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                                {t('赠金')}
                              </p>
                              <p className="quest-reward num-bonus">+{format(task.reward)}</p>
                            </div>
                          </div>
                          <div className="mt-3">
                            <div
                              className="mb-1.5 flex items-center justify-between text-[10.5px]"
                              style={{ color: 'var(--text-tertiary)' }}
                            >
                              <span>{t('完成进度')}</span>
                              <span className="tabular">{progressText}</span>
                            </div>
                            <ProgressRail percent={percent} tone="bonus" />
                          </div>
                          <div className="mt-3 flex items-center justify-between gap-2">
                            <span className="quest-status">{t('待解锁')}</span>
                            <span className="quest-btn is-todo">{t('待解锁')}</span>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
                <div className="challenge-preview-more">
                  <span aria-hidden="true">✨</span>
                  <span>{t('活动开启后展示更多奖励')}</span>
                </div>
              </div>
            ) : null}
          </div>
        ) : challenge && currentPeriod ? (
          <div className="animate-fade-in space-y-4">
            <section className="campaign-hero">
              <span className="hero-orb hero-orb-a" />
              <span className="hero-orb hero-orb-b" />
              <div className="relative z-10 grid gap-5 lg:grid-cols-[1.15fr_1fr] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="kind-chip bonus">{t('赠金')}</span>
                    <span className="hero-kicker">{t('进阶交易者专属')}</span>
                  </div>
                  <p className="mt-3 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    {t('本月奖励池')}
                  </p>
                  <p className="hero-amount num-bonus">{format(challenge.rewardPool)}</p>
                  <p className="mt-1 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                    {t('完成本周/本月挑战，用交易实力赢取更高档位')}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <div className="segment">
                      {(['week', 'month'] as PeriodKey[]).map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setPeriod(item)}
                          className={`segment-item ${period === item ? 'is-active' : ''}`}
                        >
                          {item === 'week' ? t('本周任务') : t('本月任务')}
                        </button>
                      ))}
                    </div>
                    <span className="countdown-pill">
                      <span aria-hidden="true">⏳</span> {durationText(currentRemaining, t)}
                    </span>
                  </div>
                </div>
                <div className="hero-side">
                  <div className="flex items-center justify-between">
                    <p className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                      {t('完成进度')}
                    </p>
                    <span className="tabular text-[12px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      {challengeClaimed}/{currentPeriod.tasks.length}
                    </span>
                  </div>
                  <div className="mt-2">
                    <ProgressRail
                      percent={currentPeriod.tasks.length ? (challengeClaimed / currentPeriod.tasks.length) * 100 : 0}
                      tone="bonus"
                    />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <StatTile label={t('本期已领')} value={format(currentPeriod.claimedTotal)} tone="bonus" />
                    <StatTile
                      label={t('可领取')}
                      value={`${challengeClaimableTasks.length} ${t('项')}`}
                      hint={challengeClaimableSum > 0 ? `${format(challengeClaimableSum)} ${t('待领取')}` : t('暂无待领取')}
                    />
                  </div>
                  <p className="mt-2 text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                    {t('重置时间：{time}', { time: currentPeriod.resetAt })}
                  </p>
                </div>
              </div>
            </section>

            <div className="grid gap-3 xl:grid-cols-2">
              {currentPeriod.tasks.map((task) => {
                const claiming = busy === `challenge:${task.id}`;
                const isAmount = task.metric === 'deposit' || task.metric === 'categoryVolume';
                const progressText = isAmount
                  ? `${format(task.progress, 0)}/${format(task.target, 0)}`
                  : `${Math.round(task.progress)}/${Math.round(task.target)}`;
                const percent = task.target > 0 ? (task.progress / task.target) * 100 : 0;
                return (
                  <article
                    key={task.id}
                    className={`quest-card ${task.status === 'claimable' ? 'is-claimable' : ''} ${task.status === 'claimed' ? 'is-claimed' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="quest-chip" style={{ color: '#c084fc', background: 'rgba(168,85,247,0.14)' }}>
                          {t(METRIC_LABEL[task.metric] ?? '挑战')}
                        </span>
                        <h3 className="mt-2 text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {t(task.name)}
                        </h3>
                        <p className="mt-1 text-[11px] leading-4" style={{ color: 'var(--text-tertiary)' }}>
                          {t(task.subtitle)}
                        </p>
                      </div>
                      <div className="shrink-0 text-end">
                        <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                          {t('赠金')}
                        </p>
                        <p className="quest-reward num-bonus">+{format(task.reward)}</p>
                      </div>
                    </div>
                    <div className="mt-3">
                      <div className="mb-1.5 flex items-center justify-between text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                        <span>{t('完成进度')}</span>
                        <span className="tabular" style={{ color: percent >= 100 ? 'var(--up)' : undefined }}>
                          {progressText}
                        </span>
                      </div>
                      <ProgressRail percent={percent} tone="bonus" />
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="quest-status">
                        {task.completed ? t('目标已达成') : t('还差一点，继续加油')}
                      </span>
                      {task.status === 'claimed' ? (
                        <button type="button" className="quest-btn is-done" disabled>
                          {t('已入账')}
                        </button>
                      ) : task.status === 'claimable' ? (
                        <button
                          type="button"
                          className="quest-btn is-claim"
                          disabled={busy !== null}
                          onClick={(event) => void claimChallenge(task, { x: event.clientX, y: event.clientY })}
                        >
                          {claiming ? t('领取中…') : `${t('立即领取')} 🎁`}
                        </button>
                      ) : (
                        <button type="button" className="quest-btn is-todo" onClick={() => navigate('/trade')}>
                          {t('去完成')} <span aria-hidden="true">›</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : null
      ) : null}

      {tab === 'checkin' ? (
        checkinLoading ? (
          <LoadingCard />
        ) : checkinError ? (
          <ErrorCard message={checkinError} retryLabel={t('重试')} onRetry={() => void loadCheckin()} />
        ) : checkin && !checkin.enabled ? (
          <Card className="p-10">
            <EmptyState title={t('活动暂未开放')} hint={t('活动暂未开放，敬请期待')} />
          </Card>
        ) : checkin && calendar ? (
          <div className="animate-fade-in space-y-4">
            <section className="campaign-hero hero-checkin">
              <span className="hero-orb hero-orb-a" />
              <span className="hero-orb hero-orb-b" />
              <div className="relative z-10 grid gap-5 lg:grid-cols-[1.1fr_1fr] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="kind-chip bonus">{t('赠金')}</span>
                    <span className="hero-kicker">{t('坚持打卡，把交易变成习惯')}</span>
                  </div>
                  <p className="mt-3 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    {t('本月已打卡')}
                  </p>
                  <p className="hero-amount num-bonus">
                    {checkin.checkedCount}
                    <span className="ms-2 text-[18px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      / {checkin.daysInMonth} {t('天')}
                    </span>
                  </p>
                  <p className="mt-1 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                    {t('累计打卡 7 / 14 / 25 天解锁档位赠金，全勤再拿最高奖励')}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className={todayChecked ? 'quest-btn is-done px-5 py-3 text-[13px]' : 'checkin-cta'}
                      disabled={todayChecked || busy !== null}
                      onClick={(event) => void doCheckin({ x: event.clientX, y: event.clientY })}
                    >
                      {busy === 'checkin' ? t('打卡中…') : todayChecked ? `✓ ${t('今日已打卡')}` : `${t('今日打卡')} 🪙`}
                    </button>
                  </div>
                </div>
                <div className="hero-side">
                  <div className="flex items-center justify-between">
                    <p className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                      {t('本月打卡进度')}
                    </p>
                    <span className="tabular text-[12px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      {checkin.checkedCount}/{checkin.daysInMonth}
                    </span>
                  </div>
                  <div className="mt-2">
                    <ProgressRail percent={(checkin.checkedCount / checkin.daysInMonth) * 100} tone="bonus" />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <StatTile label={t('已入账赠金')} value={format(checkinClaimedReward)} tone="bonus" />
                    <StatTile
                      label={t('可领档位')}
                      value={`${checkinClaimableTiers.length} ${t('个')}`}
                      hint={checkinClaimableSum > 0 ? `${format(checkinClaimableSum)} ${t('待领取')}` : t('暂无待领取')}
                    />
                  </div>
                </div>
              </div>
            </section>

            <div className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
              <Card className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {t('打卡日历')}
                    </h2>
                    <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                      {t('已打卡 {count} 天', { count: checkin.checkedCount })}
                    </p>
                  </div>
                  <span className="campaign-badge is-gold">{checkin.month}</span>
                </div>

                <div className="mt-4 grid grid-cols-7 gap-1.5">
                  {weekdayLabels.map((label) => (
                    <div key={label} className="pb-1 text-center text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                      {label}
                    </div>
                  ))}
                  {calendar.cells.map((day, index) => {
                    if (day == null) return <div key={`empty-${index}`} />;
                    const checked = checkin.checkedDays.includes(day);
                    const isToday = day === checkin.today;
                    const isPast = day < checkin.today;
                    const selectable = isPast && !checked && canSelectMakeup;
                    const selected = selectedDay === day;
                    return (
                      <button
                        key={day}
                        type="button"
                        disabled={!selectable}
                        onClick={() => setSelectedDay(selected ? null : day)}
                        className={`checkin-cell ${checked ? 'is-checked' : ''} ${isToday ? 'is-today' : ''} ${selectable ? 'is-selectable' : ''} ${selected ? 'is-selected' : ''}`}
                        title={checked ? t('已打卡') : isPast ? t('未打卡') : t('未到日期')}
                      >
                        <span className="tabular text-[12px] font-semibold">{day}</span>
                        {checked ? (
                          <CoinMark size={16} />
                        ) : isToday ? (
                          <span className="checkin-today-tag">{t('今日')}</span>
                        ) : selectable ? (
                          <span className="text-[8.5px]" style={{ color: 'var(--brand-to)' }}>
                            {t('可补签')}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                  <span className="inline-flex items-center gap-1.5">
                    <CoinMark size={12} /> {t('已打卡')}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: 'var(--text-tertiary)' }} /> {t('未打卡')}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: 'var(--brand-to)' }} /> {t('可补签')}
                  </span>
                </div>

                <div className="mt-4 border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
                  {!checkin.makeupUnlocked ? (
                    <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      {t('补签条件：完成 1 笔真实交易')}
                    </p>
                  ) : checkin.makeupUsedToday ? (
                    <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      {t('今日补签次数已用完，请明天再来')}
                    </p>
                  ) : selectedDay != null ? (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {t('补签 {date}', { date: dayLabel(selectedDay) })}
                      </span>
                      <button
                        type="button"
                        className="quest-btn is-todo px-3 py-1.5"
                        disabled={busy !== null}
                        onClick={() => void doMakeup()}
                      >
                        {busy === 'makeup' ? t('补签中…') : t('补签')}
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      {t('请选择要补签的日期')}
                    </p>
                  )}
                </div>
              </Card>

              <Card className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {t('档位里程碑')}
                    </h2>
                    <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                      {t('达成天数即可点亮对应档位')}
                    </p>
                  </div>
                  <span className="campaign-badge is-brand">
                    {checkin.checkedCount}/{checkin.daysInMonth}
                  </span>
                </div>

                <div className="milestone-row mt-6">
                  {checkin.rewards.map((tier) => {
                    const remainingDays = Math.max(0, tier.progressTarget - checkin.checkedCount);
                    const claiming = busy === `tier:${tier.id}`;
                    return (
                      <div
                        key={tier.id}
                        className={`milestone ${tier.status === 'claimable' ? 'is-claimable' : ''} ${tier.status === 'claimed' ? 'is-claimed' : ''}`}
                      >
                        <div className="milestone-node">
                          {tier.status === 'claimed' ? '✓' : tier.status === 'claimable' ? '🎁' : tier.progressTarget}
                        </div>
                        <p className="text-[11.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {t(tier.name)}
                        </p>
                        <p className="text-[10px] leading-4" style={{ color: 'var(--text-tertiary)' }}>
                          {t(tier.subtitle)}
                        </p>
                        <p className="num-bonus text-[14px] font-bold">+{format(tier.reward)}</p>
                        {tier.status === 'claimed' ? (
                          <button type="button" className="quest-btn is-done px-2.5 py-1 text-[10.5px]" disabled>
                            {t('已入账')}
                          </button>
                        ) : tier.status === 'claimable' ? (
                          <button
                            type="button"
                            className="quest-btn is-claim px-2.5 py-1 text-[10.5px]"
                            disabled={busy !== null}
                            onClick={(event) => void claimTier(tier, { x: event.clientX, y: event.clientY })}
                          >
                            {claiming ? t('领取中…') : t('立即领取')}
                          </button>
                        ) : (
                          <button type="button" className="quest-btn is-todo px-2.5 py-1 text-[10.5px]" disabled>
                            {t('还差 {count} 天', { count: remainingDays })}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            </div>
          </div>
        ) : null
      ) : null}

      {tab === 'invite' ? (
        inviteLoading ? (
          <LoadingCard />
        ) : inviteError ? (
          <ErrorCard message={inviteError} retryLabel={t('重试')} onRetry={() => void loadInvite()} />
        ) : invite ? (
          <div className="animate-fade-in space-y-4">
            <section className="campaign-hero hero-cash">
              <span className="hero-orb hero-orb-cash" />
              <span className="hero-orb hero-orb-a" />
              <div className="relative z-10 grid gap-5 lg:grid-cols-[1fr_1.1fr] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="kind-chip cash">{t('现金')}</span>
                    <span className="hero-kicker">{t('可直接提现')}</span>
                  </div>
                  <p className="mt-3 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    {t('累计现金收益')}
                  </p>
                  <p className="hero-amount num-cash">{format(invite.summary.grandTotal)}</p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <StatTile label={t('邀请奖励')} value={format(invite.summary.inviteTotal)} tone="cash" />
                    <StatTile label={t('返佣奖励')} value={format(invite.summary.rebateTotal)} tone="cash" />
                    <StatTile label={t('待结算')} value={format(invite.summary.pendingTotal)} />
                  </div>
                </div>
                <div className="invite-box">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                      {t('我的专属邀请')}
                    </p>
                    <span className="campaign-badge is-gold">
                      {t('已邀 {count} 人', { count: inviteInfo?.inviteeCount ?? 0 })}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="invite-code min-w-0 flex-1 truncate">{inviteInfo?.inviteCode ?? '--'}</span>
                    <button
                      type="button"
                      className="copy-cta"
                      onClick={() => void copyInviteText(inviteInfo?.inviteCode, t('邀请码已复制'))}
                    >
                      {t('一键复制邀请码')}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="invite-link"
                    onClick={() => void copyInviteText(inviteInfo?.inviteLink, t('邀请链接已复制'))}
                  >
                    <span className="truncate">{inviteInfo?.inviteLink ?? '--'}</span>
                    <span className="shrink-0">{t('复制链接')}</span>
                  </button>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="flex gap-2">
                      <button type="button" className="share-btn" aria-label="WhatsApp" onClick={() => shareTo('whatsapp')}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.8-.8L3 21l1.9-5.1A8.4 8.4 0 1 1 21 11.5Z" />
                        </svg>
                      </button>
                      <button type="button" className="share-btn" aria-label="Telegram" onClick={() => shareTo('telegram')}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="m21 3-9.5 18-2.6-6.9L2 11.5 21 3Z" />
                          <path d="M21 3 8.9 14.1" />
                        </svg>
                      </button>
                      <button type="button" className="share-btn" aria-label="X" onClick={() => shareTo('x')}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                          <path d="M4 4l16 16M20 4 4 20" />
                        </svg>
                      </button>
                      <button type="button" className="share-btn" aria-label="Facebook" onClick={() => shareTo('facebook')}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M15 3h-2.5A4.5 4.5 0 0 0 8 7.5V11H5v4h3v7h4v-7h3l1-4h-4V7.5A1.5 1.5 0 0 1 13.5 6H16V3Z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className="share-btn is-copy"
                        aria-label={t('复制')}
                        onClick={() => void copyInviteText(inviteInfo?.inviteLink, t('邀请链接已复制'))}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="9" y="9" width="12" height="12" rx="2" />
                          <path d="M5 15V5a2 2 0 0 1 2-2h10" />
                        </svg>
                      </button>
                    </div>
                    <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                      {t('一键分享到社交平台')}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <Card className="p-4">
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="trust-badge">
                  <span className="trust-icon">🛡️</span>
                  <div>
                    <p>{t('长期归因')}</p>
                    <p>{t('邀请关系 10 年有效，持续返佣')}</p>
                  </div>
                </div>
                <div className="trust-badge">
                  <span className="trust-icon">💸</span>
                  <div>
                    <p>{t('现金可提现')}</p>
                    <p>{t('奖励以现金发放至交易账户')}</p>
                  </div>
                </div>
                <div className="trust-badge">
                  <span className="trust-icon">⚡</span>
                  <div>
                    <p>{t('达标即领')}</p>
                    <p>{t('好友达标后即可领取现金')}</p>
                  </div>
                </div>
              </div>
            </Card>

            <div>
              <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold">{t('升级打怪 · 档位奖励')}</h2>
                  <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                    {t('好友入金并完成有效交易，逐级解锁现金奖励')}
                  </p>
                </div>
                <span className="campaign-badge is-gold">
                  {t('当前进度 L{level}', { level: Math.max(1, levelReached || 1) })}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {invite.levels.map((level) => {
                  const achieved = invite.friends.filter((friend) => friend.claimedLevels.includes(level.level)).length;
                  const next = levelReached < level.level;
                  return (
                    <div key={level.level} className={`ladder-card ${next ? 'is-next' : ''}`}>
                      <div className="flex items-start justify-between gap-2">
                        <span className="ladder-level">L{level.level}</span>
                        <span className="num-cash text-[20px] font-extrabold leading-6">+{format(level.reward)}</span>
                      </div>
                      <p className="mt-2 text-[11.5px] leading-5" style={{ color: 'var(--text-secondary)' }}>
                        {t('单笔入金 ≥ {amount} USD · 有效交易 ≥ {count} 笔', {
                          amount: level.deposit,
                          count: level.trades,
                        })}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                        <span>{t('{count} 位好友已达成', { count: achieved })}</span>
                        <span>{t('现金奖励')}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <Card className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {t('邀请奖励进度')}
                  </h2>
                  <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                    {t('好友完成入金与交易任务后，您可以领取对应档位现金奖励')}
                  </p>
                </div>
                <span className="campaign-badge is-gold">{t('{count} 位待领取', { count: inviteClaimable })}</span>
              </div>
              {invite.friends.length === 0 ? (
                <EmptyState title={t('暂无邀请数据')} hint={t('分享邀请链接，邀请第一位好友加入')} />
              ) : (
                <div className="mt-3 grid gap-3 xl:grid-cols-2">
                  {invite.friends.map((friend) => {
                    const claiming = busy === `invite:${friend.friendId}`;
                    const nextLevel = invite.levels.find((level) => level.level > friend.displayLevel);
                    const missingTrades = nextLevel ? Math.max(0, nextLevel.trades - friend.tradeCurrent) : 0;
                    const depositReady = nextLevel ? friend.depositCurrent >= nextLevel.deposit : true;
                    return (
                      <div
                        key={friend.id}
                        className={`quest-card ${friend.status === 'claimable' ? 'is-claimable' : ''}`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="min-w-0 truncate text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {maskNickname(friend.nickname)}
                          </span>
                          <span className="ladder-level is-small">L{friend.displayLevel}</span>
                          <span
                            className="ms-auto shrink-0 text-[11px] font-medium"
                            style={{
                              color:
                                friend.status === 'in_progress'
                                  ? 'var(--text-tertiary)'
                                  : friend.status === 'claimable'
                                    ? 'var(--cash, #f5c542)'
                                    : 'var(--up)',
                            }}
                          >
                            {friend.status === 'in_progress'
                              ? t('进行中')
                              : friend.status === 'claimable'
                                ? t('待领取')
                                : t('全部达成')}
                          </span>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-3">
                          <div>
                            <p className="flex items-center justify-between text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                              <span>{t('单笔入金')}</span>
                              <span className="tabular">{friend.depositCurrent}/{friend.depositTarget} USD</span>
                            </p>
                            <div className="mt-1.5">
                              <ProgressRail
                                percent={friend.depositTarget ? (friend.depositCurrent / friend.depositTarget) * 100 : 0}
                                tone="cash"
                              />
                            </div>
                          </div>
                          <div>
                            <p className="flex items-center justify-between text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                              <span>{t('交易进度')}</span>
                              <span className="tabular">{friend.tradeCurrent}/{friend.tradeTarget} {t('笔')}</span>
                            </p>
                            <div className="mt-1.5">
                              <ProgressRail
                                percent={friend.tradeTarget ? (friend.tradeCurrent / friend.tradeTarget) * 100 : 0}
                                tone="cash"
                              />
                            </div>
                          </div>
                        </div>
                        <p className="mt-3 text-[11px] leading-5" style={{ color: 'var(--text-secondary)' }}>
                          {friend.status === 'claimable'
                            ? t('已达成 L{level}，可领取 {amount} 现金', {
                                level: friend.claimableLevel,
                                amount: format(friend.claimableReward ?? 0),
                              })
                            : friend.status === 'completed'
                              ? t('已达成全部档位，累计获得 {amount}', { amount: format(friend.totalEarned) })
                              : nextLevel
                                ? depositReady
                                  ? t('还差 {count} 笔交易达成 L{level}，可得 {amount} 现金', {
                                      count: missingTrades,
                                      level: nextLevel.level,
                                      amount: format(nextLevel.reward),
                                    })
                                  : t('还差入金 {amount} USD 并完成 {count} 笔交易，解锁 L{level} 现金奖励', {
                                      amount: Math.max(0, nextLevel.deposit - friend.depositCurrent),
                                      count: missingTrades,
                                      level: nextLevel.level,
                                    })
                                : t('等待好友完成入金与交易任务')}
                        </p>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="quest-status">
                            {t('累计获得')} <span className="tabular" style={{ color: 'var(--cash, #f5c542)' }}>{format(friend.totalEarned)}</span>
                          </span>
                          {friend.status === 'claimable' ? (
                            <button
                              type="button"
                              className="quest-btn is-claim"
                              disabled={busy !== null}
                              onClick={(event) =>
                                void claimInvite(
                                  friend.friendId,
                                  friend.claimableLevel,
                                  friend.claimableReward ?? 0,
                                  { x: event.clientX, y: event.clientY },
                                )
                              }
                            >
                              {claiming ? t('领取中…') : `${t('领取')} ${format(friend.claimableReward ?? 0)} 💰`}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <RuleList
              title={t('活动规则')}
              rules={[
                t('好友通过您的邀请码或邀请链接注册，即绑定邀请关系'),
                t('邀请关系自绑定起 10 年内有效，好友期间的真实交易均计入您的返佣'),
                t('好友达成 L1/L2/L3 档位条件后，可领取对应现金奖励；领取更高档位后低档自动作废'),
                t('档位奖励自达成起 1 年内可领取，逾期未领自动失效'),
              ]}
            />
          </div>
        ) : null
      ) : null}

      {tab === 'rebate' ? (
        inviteLoading ? (
          <LoadingCard />
        ) : inviteError ? (
          <ErrorCard message={inviteError} retryLabel={t('重试')} onRetry={() => void loadInvite()} />
        ) : invite ? (
          <div className="animate-fade-in space-y-4">
            <section className="campaign-hero hero-cash">
              <span className="hero-orb hero-orb-cash" />
              <span className="hero-orb hero-orb-a" />
              <div className="relative z-10 grid gap-5 lg:grid-cols-[1fr_1fr] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="kind-chip cash">{t('现金')}</span>
                    <span className="hero-kicker">{t('按周自动结算，可直接提现')}</span>
                  </div>
                  <p className="mt-3 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    {t('好友交易返佣比例')}
                  </p>
                  <p className="hero-amount num-cash">{invite.rebateRate}%</p>
                  <p className="mt-1 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                    {t('好友每笔真实交易都会按比例为您产生返佣，无需额外操作')}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <StatTile label={t('累计返佣')} value={format(invite.summary.rebateTotal)} tone="cash" />
                  <StatTile label={t('待结算')} value={format(invite.summary.pendingTotal)} />
                  <StatTile label={t('本周贡献')} value={format(inviteWeekRebate)} tone="cash" />
                  <StatTile label={t('本月贡献')} value={format(inviteMonthRebate)} tone="cash" />
                </div>
              </div>
            </section>

            <div className="grid gap-4 xl:grid-cols-2">
              <Card className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {t('好友返佣明细')}
                    </h2>
                    <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
                      {t('好友产生真实交易后，返佣自动累计')}
                    </p>
                  </div>
                  <span className="campaign-badge is-gold">{t('{count} 位好友', { count: invite.tradeFriends.length })}</span>
                </div>
                {invite.tradeFriends.length === 0 ? (
                  <EmptyState title={t('暂无返佣数据')} hint={t('好友产生真实交易后即可查看')} />
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {invite.tradeFriends.map((friend) => (
                      <div key={friend.id} className="rebate-row">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {maskNickname(friend.nickname)}
                          </p>
                          <p className="mt-1 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                            {t('本周贡献')} <span className="tabular">{format(friend.weekRebate)}</span>
                            <span className="mx-1.5">·</span>
                            {t('本月贡献')} <span className="tabular">{format(friend.monthRebate)}</span>
                          </p>
                        </div>
                        <span className="num-cash shrink-0 text-[16px] font-extrabold">{format(friend.totalRebate)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-5">
                <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {t('返佣如何计算')}
                </h2>
                <ol className="mt-4 space-y-3">
                  {[
                    { title: t('分享邀请链接或邀请码'), desc: t('好友注册时填写邀请码即绑定邀请关系') },
                    { title: t('好友完成真实交易'), desc: t('好友每笔真实交易都会按比例产生返佣') },
                    { title: t('每周自动结算'), desc: t('平台按自然周汇总返佣并进入结算流程') },
                    { title: t('审核后发放到账'), desc: t('返佣审核通过后以现金发放至您的交易账户') },
                  ].map((step, index) => (
                    <li key={step.title} className="flex gap-3">
                      <span className="step-index">{index + 1}</span>
                      <div className="min-w-0">
                        <p className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
                          {step.title}
                        </p>
                        <p className="mt-0.5 text-[11px] leading-4" style={{ color: 'var(--text-tertiary)' }}>
                          {step.desc}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </Card>
            </div>

            <RuleList
              title={t('活动规则')}
              rules={[
                t('返佣基于好友真实交易产生，按自然周结算'),
                t('返佣经平台审核后发放至您的交易账户，可直接用于交易或提现'),
                t('异常交易、对冲套利等行为不计入返佣，平台保留最终解释权'),
              ]}
            />
          </div>
        ) : null
      ) : null}

      {toast ? (
        <div className={`claim-toast ${toast.kind === 'cash' ? 'is-cash' : ''} ${toast.tone === 'down' ? 'is-down' : ''}`}>
          <span className={`toast-icon ${toast.tone === 'down' ? 'is-down' : toast.kind === 'cash' ? 'is-cash' : 'is-bonus'}`}>
            {toast.tone === 'down' ? '!' : toast.kind === 'cash' ? '$' : '✦'}
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold">
              {toast.text}
            </p>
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
    </div>
  );
}






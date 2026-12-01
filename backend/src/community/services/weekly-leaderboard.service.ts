import { ConflictException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, LessThan, MoreThanOrEqual, Repository } from 'typeorm';
import { WeeklyLeaderboardSnapshotEntity, WeeklyLeaderboardEntrySnapshot } from '../entities/weekly-leaderboard-snapshot.entity';
import { ImportDailySnapshotDto, WEEKLY_BOARD_KEYS } from '../dto/weekly-leaderboard.dto';
import { RedisService } from '../../redis/redis.service';

/** 榜单聚合结果缓存（60 秒）：周榜单按日更新，短缓存足以削掉重复的全表查询 */
const LATEST_CACHE_KEY = 'community:weekly-board:latest:v1';
const FULL_CACHE_KEY = 'community:weekly-board:full:v1';
const CACHE_TTL_SECONDS = 60;

/** 榜单类型（winrate | profit | amount） */
export type WeeklyBoardKey = (typeof WEEKLY_BOARD_KEYS)[number];

/** 周状态：按当天日期与该周起止日期推算 */
export type WeekStatus = 'ended' | 'active' | 'future';

/** 日终快照响应结构（与 admin mock/leaderboards.ts 的 DailySnapshot 同构） */
export interface DailySnapshotPayload {
  /** 快照日期（YYYY-MM-DD） */
  date: string;
  /** 星期文案（周一…周日） */
  dayLabel: string;
  entries: WeeklyLeaderboardEntrySnapshot[];
  updatedAt: string;
  updater: string;
}

/** 周榜单响应结构（与 admin mock/leaderboards.ts、前端 App WeekLeaderboard 同构） */
export interface WeekLeaderboardPayload {
  /** 周标签，如 2026-W45 */
  week: string;
  /** 起止日期文案，如 11/02 - 11/08 */
  rangeText: string;
  /** 周一日期（YYYY-MM-DD），前端据此定位当前周 */
  startDate: string;
  status: WeekStatus;
  participants: number;
  boards: Record<WeeklyBoardKey, { daily: DailySnapshotPayload[] }>;
}

const p2 = (n: number) => String(n).padStart(2, '0');

const DAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** 解析 YYYY-MM-DD 为 UTC 0 点 */
function parseDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

/** 该日期所在周的周一（YYYY-MM-DD） */
function mondayOf(date: string): string {
  const d = parseDate(date);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}

/** 该日期所在周的周日（YYYY-MM-DD） */
function sundayOf(date: string): string {
  const d = parseDate(mondayOf(date));
  d.setUTCDate(d.getUTCDate() + 6);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}

/** ISO 周号（如 2026-W45）所属年的周一（YYYY-MM-DD） */
function mondayOfIsoWeek(year: number, week: number): string {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const mondayWeek1 = new Date(jan4);
  mondayWeek1.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7));
  const target = new Date(mondayWeek1);
  target.setUTCDate(mondayWeek1.getUTCDate() + (week - 1) * 7);
  return `${target.getUTCFullYear()}-${p2(target.getUTCMonth() + 1)}-${p2(target.getUTCDate())}`;
}

/**
 * 存储的周标签换算为其所在周的周一日期（YYYY-MM-DD）：
 * 快照播种以周一日期（如 2026-11-02）作为 week；运营导入可能使用 ISO 周标签（如 2026-W45）
 */
function weekToMonday(week: string): string | null {
  const trimmed = (week || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return mondayOf(trimmed);
  const iso = trimmed.match(/^(\d{4})-W(\d{1,2})$/);
  if (iso) return mondayOfIsoWeek(Number(iso[1]), Number(iso[2]));
  return null;
}

/** 起止日期文案，如 11/02 - 11/08 */
function rangeTextOf(monday: string, sunday: string): string {
  const [my, mm, md] = monday.split('-');
  const [, sm, sd] = sunday.split('-');
  return `${mm}/${md} - ${sm}/${sd}`;
}

/** 星期文案（周一…周日） */
function dayLabelOf(date: string): string {
  return DAY_LABELS[parseDate(date).getUTCDay()] ?? '';
}

/** 当天日期（YYYY-MM-DD，UTC 口径） */
function todayKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${p2(now.getUTCMonth() + 1)}-${p2(now.getUTCDate())}`;
}

/** 由当天日期与该周起止日期推算周状态：进行中 / 已结束 / 未生效 */
function statusOf(monday: string, sunday: string, today: string): WeekStatus {
  if (today < monday) return 'future';
  if (today > sunday) return 'ended';
  return 'active';
}

/** 时间格式化为 YYYY-MM-DD HH:mm:ss（+08:00 时区口径） */
function formatDateTime(date: Date): string {
  const shifted = new Date(date.getTime() + 8 * 3600 * 1000);
  return `${shifted.toISOString().slice(0, 10)} ${shifted.toISOString().slice(11, 19)}`;
}

/* ---------- 演示种子数据（贴合真实交易分布，供后台配置页与 APP 展示） ---------- */

/**
 * 榜单国家目录：覆盖亚洲 / 中东 / 欧洲 / 北美洲 / 非洲 / 南美洲，
 * 每个国家带本地常见名池，保证「昵称」与「国籍」一致（如越南 Ng***n、美国 Mi***l、肯尼亚 Br***n）。
 * weight 为客群占比权重（越南最高，其余按真实获客分布递减）。
 */
const SEED_COUNTRIES: Array<{ name: string; weight: number; names: string[] }> = [
  // ── 亚洲（主力客群）──
  { name: '越南', weight: 14, names: ['Nguyen', 'Tran', 'Le', 'Pham', 'Hoang', 'Vu', 'Dang', 'Bui', 'Do', 'Ngo', 'Duong', 'Ly'] },
  { name: '泰国', weight: 8, names: ['Somchai', 'Nattapong', 'Kanya', 'Siriporn', 'Anan', 'Pimchan', 'Chai', 'Malee'] },
  { name: '印度尼西亚', weight: 7, names: ['Budi', 'Siti', 'Agus', 'Dewi', 'Rizky', 'Putra', 'Wulan', 'Hendra'] },
  { name: '菲律宾', weight: 5, names: ['Jose', 'Maria', 'Angel', 'Mark', 'Joy', 'Carlo', 'Bea', 'Paolo'] },
  { name: '印度', weight: 6, names: ['Rahul', 'Priya', 'Amit', 'Sneha', 'Vikram', 'Anita', 'Rohit', 'Kavya'] },
  { name: '马来西亚', weight: 5, names: ['Ahmad', 'Nurul', 'Lim', 'Tan', 'Farah', 'Iskandar', 'Wei', 'Aisyah'] },
  { name: '日本', weight: 4, names: ['Haruto', 'Yuki', 'Sota', 'Aoi', 'Ren', 'Mio', 'Kaito', 'Sakura'] },
  { name: '韩国', weight: 3, names: ['Minjun', 'Seoyeon', 'Jiho', 'Hana', 'Junseo', 'Yuna'] },
  { name: '新加坡', weight: 2, names: ['Weiming', 'Jiahui', 'Ryan', 'Xinyi', 'Marcus'] },
  { name: '中国台湾', weight: 2, names: ['Chihhao', 'Yuting', 'Weichen', 'Bocheng', 'Yaling'] },
  { name: '中国香港', weight: 2, names: ['Kaming', 'Wingyan', 'Hoyin', 'Chunhin', 'Tszwa'] },
  { name: '柬埔寨', weight: 2, names: ['Sokha', 'Dara', 'Sophea', 'Vichea', 'Bopha'] },
  { name: '缅甸', weight: 2, names: ['Aung', 'Thiri', 'Zaw', 'Myat', 'Kyaw'] },
  { name: '老挝', weight: 1, names: ['Khamla', 'Noy', 'Vilay', 'Bounmy'] },
  { name: '斯里兰卡', weight: 1, names: ['Kasun', 'Nadeesha', 'Chamara', 'Dilani'] },
  { name: '孟加拉国', weight: 2, names: ['Rahim', 'Nusrat', 'Tanvir', 'Farhana', 'Rafiq'] },
  { name: '巴基斯坦', weight: 2, names: ['Bilal', 'Ayesha', 'Usman', 'Hina', 'Faisal'] },
  { name: '哈萨克斯坦', weight: 1, names: ['Aibek', 'Aigerim', 'Nurlan', 'Dana'] },
  // ── 中东 ──
  { name: '阿联酋', weight: 3, names: ['Omar', 'Fatima', 'Khalid', 'Layla', 'Saeed', 'Noor'] },
  { name: '沙特阿拉伯', weight: 2, names: ['Abdullah', 'Hessa', 'Faisal', 'Reem', 'Turki', 'Nouf'] },
  { name: '土耳其', weight: 3, names: ['Mehmet', 'Ayse', 'Emre', 'Elif', 'Burak', 'Zeynep', 'Cem'] },
  { name: '卡塔尔', weight: 1, names: ['Hamad', 'Mariam', 'Jassim', 'Alia'] },
  { name: '科威特', weight: 1, names: ['Yousef', 'Dana', 'Fahad', 'Shaikha'] },
  { name: '以色列', weight: 1, names: ['Noam', 'Tamar', 'Eitan', 'Maya'] },
  // ── 欧洲 ──
  { name: '英国', weight: 4, names: ['James', 'Oliver', 'Emily', 'Harry', 'Sophie', 'Jack', 'Amelia'] },
  { name: '德国', weight: 3, names: ['Lukas', 'Anna', 'Felix', 'Lea', 'Jonas', 'Lena'] },
  { name: '法国', weight: 3, names: ['Louis', 'Emma', 'Hugo', 'Chloe', 'Nathan', 'Manon'] },
  { name: '西班牙', weight: 3, names: ['Alejandro', 'Lucia', 'Pablo', 'Marta', 'Sergio', 'Elena'] },
  { name: '意大利', weight: 2, names: ['Marco', 'Giulia', 'Luca', 'Sofia', 'Matteo', 'Chiara'] },
  { name: '荷兰', weight: 2, names: ['Daan', 'Sanne', 'Bram', 'Fleur', 'Sem'] },
  { name: '波兰', weight: 2, names: ['Jakub', 'Zofia', 'Kacper', 'Anna', 'Michal'] },
  { name: '葡萄牙', weight: 1, names: ['Joao', 'Ines', 'Tiago', 'Beatriz'] },
  { name: '瑞士', weight: 1, names: ['Noah', 'Lara', 'Luca', 'Elena'] },
  { name: '瑞典', weight: 1, names: ['Erik', 'Elsa', 'Lars', 'Astrid'] },
  { name: '俄罗斯', weight: 2, names: ['Dmitri', 'Anastasia', 'Ivan', 'Olga', 'Sergei'] },
  { name: '乌克兰', weight: 1, names: ['Oleksandr', 'Kateryna', 'Maksym', 'Iryna'] },
  { name: '罗马尼亚', weight: 1, names: ['Andrei', 'Ioana', 'Mihai', 'Elena'] },
  { name: '希腊', weight: 1, names: ['Nikos', 'Eleni', 'Giorgos', 'Sofia'] },
  // ── 北美洲 ──
  { name: '美国', weight: 6, names: ['Michael', 'Jennifer', 'David', 'Ashley', 'Chris', 'Jessica', 'Daniel', 'Sarah'] },
  { name: '加拿大', weight: 4, names: ['Liam', 'Olivia', 'Ethan', 'Chloe', 'Noah', 'Emma'] },
  { name: '墨西哥', weight: 3, names: ['Diego', 'Valeria', 'Luis', 'Fernanda', 'Jorge', 'Camila'] },
  // ── 非洲 ──
  { name: '尼日利亚', weight: 4, names: ['Chinedu', 'Amaka', 'Emeka', 'Ngozi', 'Tunde', 'Bola'] },
  { name: '南非', weight: 3, names: ['Thabo', 'Lerato', 'Sipho', 'Naledi', 'Johan'] },
  { name: '肯尼亚', weight: 2, names: ['Brian', 'Wanjiru', 'Kevin', 'Aisha', 'Mwangi'] },
  { name: '摩洛哥', weight: 2, names: ['Yassine', 'Salma', 'Hamza', 'Imane'] },
  { name: '加纳', weight: 2, names: ['Kwame', 'Ama', 'Kofi', 'Abena'] },
  { name: '埃及', weight: 2, names: ['Ahmed', 'Mona', 'Youssef', 'Sara', 'Karim'] },
  { name: '坦桑尼亚', weight: 1, names: ['Juma', 'Neema', 'Baraka', 'Zawadi'] },
  { name: '乌干达', weight: 1, names: ['Moses', 'Grace', 'Samuel', 'Joy'] },
  { name: '阿尔及利亚', weight: 1, names: ['Yacine', 'Amel', 'Riad', 'Nadia'] },
  // ── 南美洲 ──
  { name: '巴西', weight: 3, names: ['Lucas', 'Ana', 'Pedro', 'Julia', 'Rafael', 'Camila'] },
  { name: '阿根廷', weight: 2, names: ['Mateo', 'Sofia', 'Nicolas', 'Camila', 'Julian'] },
  { name: '哥伦比亚', weight: 2, names: ['Andres', 'Laura', 'Felipe', 'Sara'] },
  { name: '智利', weight: 1, names: ['Matias', 'Constanza', 'Sebastian', 'Antonia'] },
  { name: '秘鲁', weight: 1, names: ['Renzo', 'Valeria', 'Diego', 'Milagros'] },
];

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 字符串稳定哈希（FNV-1a），用于按周生成确定性的用户组合与数值，重启不漂移 */
function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** 可复现伪随机数发生器（mulberry32） */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 昵称匿名化：按变体保留前 2~3 位 + *** + 末 1~2 位（如 Nguyen → Ng***n / Ng***en / Ngu***n） */
function maskNickname(base: string, variant: number): string {
  const safe = base || 'Trader';
  if (safe.length <= 3) return `${safe.slice(0, 1)}***${safe.slice(-1)}`;
  if (variant === 0) return `${safe.slice(0, 2)}***${safe.slice(-1)}`;
  if (variant === 1) return `${safe.slice(0, 2)}***${safe.slice(-2)}`;
  return `${safe.slice(0, 3)}***${safe.slice(-1)}`;
}

interface SeedTrader {
  userId: number;
  nickname: string;
  nationality: string;
}

/**
 * 全局虚拟用户目录（320 名）：国籍按权重抽取，昵称取自对应国家的常见名池，
 * 因此「昵称 ↔ 国籍」始终匹配；同一 userId 的昵称/国籍在全周期内固定不变。
 */
const SEED_DIRECTORY: SeedTrader[] = (() => {
  const rand = mulberry32(20261201);
  const weighted: Array<{ name: string; names: string[] }> = [];
  for (const country of SEED_COUNTRIES) {
    for (let i = 0; i < country.weight; i++) weighted.push({ name: country.name, names: country.names });
  }
  const usedNicknames = new Set<string>();
  const users: SeedTrader[] = [];
  for (let index = 0; index < 320; index++) {
    const country = weighted[Math.floor(rand() * weighted.length)];
    const baseIndex = Math.floor(rand() * country.names.length);
    // 同一国家名池 + 3 种匿名变体组合，尽量保证目录内昵称不重复（仍冲突时允许同名，与真实平台一致）
    let nickname = maskNickname(country.names[baseIndex], 0);
    for (let attempt = 0; usedNicknames.has(nickname) && attempt < country.names.length * 3; attempt++) {
      nickname = maskNickname(country.names[(baseIndex + attempt) % country.names.length], attempt % 3);
    }
    usedNicknames.add(nickname);
    users.push({
      // 6 位 UID，避开真实用户号段（10000001+），看起来像真实用户
      userId: 100000 + ((index * 7919 + 13) % 899999),
      nickname,
      nationality: country.name,
    });
  }
  return users;
})();

/**
 * 每周独立抽取 50 名榜单用户：以周（周一日期）为种子洗牌全局目录，
 * 保证不同周的用户组合、昵称、国籍与指标值都不同，且同周内结果完全可复现。
 */
function tradersOfWeek(week: string): SeedTrader[] {
  const rand = mulberry32(hashString(week));
  const pool = [...SEED_DIRECTORY];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  // 同周榜单内昵称去重（不同周可重复出现同一昵称，与真实平台一致）
  const picked: SeedTrader[] = [];
  const usedNames = new Set<string>();
  for (const trader of pool) {
    if (picked.length >= 50) break;
    if (usedNames.has(trader.nickname)) continue;
    usedNames.add(trader.nickname);
    picked.push(trader);
  }
  return picked;
}

/** 周内进度系数：周一约 0.85（累计起步）→ 周日 1.0（周终口径）；整周数据不随未来周次放大 */
function weekProgressFactor(date: string): number {
  const dayIndex = (parseDate(date).getUTCDay() + 6) % 7; // 0=周一 … 6=周日
  return round2(0.85 + 0.15 * (dayIndex / 6));
}

/**
 * 生成某周某榜单某日的 50 条排名：
 * - 名次按该榜单指标降序；
 * - 1~10 名盈利 12.79 万 ~ 19 万美元（十万美元区间），11~50 名 1.31 万 ~ 9.5 万美元（几万美元区间）；
 * - 每周整体上下浮动约 ±5%，叠加用户组合变化，使各周数据明显不同且量级不越界。
 */
function buildDemoEntries(week: string, factor: number, board: WeeklyBoardKey): WeeklyLeaderboardEntrySnapshot[] {
  const weekFactor = round2(0.95 + mulberry32(hashString(`${week}|scale`))() * 0.1); // 0.95 ~ 1.05
  const rows = tradersOfWeek(week).map((trader, index) => {
    const inTop10 = index < 10;
    const profitUsd =
      (inTop10 ? 190000 - index * 6900 : 95000 - (index - 10) * 2100) * weekFactor;
    const amountUsd =
      (inTop10 ? 3200000 - index * 180000 : 1300000 - (index - 10) * 21000) * weekFactor;
    const trades = (inTop10 ? 340 - index * 12 : 225 - (index - 10) * 4) * (0.96 + (weekFactor - 0.95) * 0.8);
    const winRate = (inTop10 ? 88.6 - index * 0.55 : 82.9 - (index - 10) * 0.62) + (weekFactor - 1) * 3;
    return { trader, profitUsd, amountUsd, trades, winRate };
  });
  const metricOf = (row: (typeof rows)[number]) =>
    board === 'winrate' ? row.winRate : board === 'profit' ? row.profitUsd : row.amountUsd;
  return rows
    .sort((a, b) => metricOf(b) - metricOf(a))
    .map((row, index) => ({
      rank: index + 1,
      userId: row.trader.userId,
      nickname: row.trader.nickname,
      nationality: row.trader.nationality,
      trades: Math.max(1, Math.round(row.trades * factor)),
      winRate: round2(Math.min(99, row.winRate * (0.97 + factor * 0.03))),
      profitUsd: round2(row.profitUsd * factor),
      amountUsd: round2(row.amountUsd * factor),
      maskName: true,
    }));
}


@Injectable()
export class WeeklyLeaderboardService implements OnModuleInit {
  private readonly logger = new Logger(WeeklyLeaderboardService.name);

  constructor(
    @InjectRepository(WeeklyLeaderboardSnapshotEntity)
    private readonly snapshotRepository: Repository<WeeklyLeaderboardSnapshotEntity>,
    private readonly dataSource: DataSource,
    private readonly redis: RedisService,
  ) {}

  /**
   * 启动时维护榜单数据（幂等，失败不阻断启动）：
   * 1) 清理已过期快照（数据日期早于今天）；
   * 2) 以当天为起点补齐未来 60 天（约 2 个月）的三榜单快照，保证 APP 与后台配置页始终有数据；
   * 3) 历史区间（今天及以后）内由系统播种的行会按最新口径重建，运营手工导入的数据（updater=admin）保留。
   */
  async onModuleInit(): Promise<void> {
    try {
      await this.seedDemoData();
    } catch (error) {
      this.logger.warn(`周榜单演示数据播种失败（可忽略或稍后手动导入）: ${error?.['message'] ?? error}`);
    }
  }

  /** 过期快照保留天数=0：数据日期早于今天的快照全部删除（运营只需当前及未来数据） */
  private async purgeExpired(today: string): Promise<number> {
    const result = await this.snapshotRepository.delete({ dataDate: LessThan(today) });
    return result.affected ?? 0;
  }

  /** 未来数据播种天数（含今天）：约 2 个月 */
  private static readonly SEED_FUTURE_DAYS = 60;

  /**
   * 清理过期数据 + 重建未来两个月快照：
   * (week, board, dataDate) 维度幂等；系统播种（updater=system）的今天及以后行先删后插，
   * 保证统一按最新画像口径生成；运营导入（updater=admin）的行跳过不覆盖。
   */
  private async seedDemoData(): Promise<void> {
    const today = todayKey();
    const dates: string[] = [];
    for (let offset = 0; offset <= WeeklyLeaderboardService.SEED_FUTURE_DAYS; offset++) {
      const d = parseDate(today);
      d.setUTCDate(d.getUTCDate() + offset);
      dates.push(`${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`);
    }

    // 1) 清理已过期（早于今天）的快照
    const removed = await this.purgeExpired(today);
    if (removed > 0) {
      this.logger.log(`已清理过期周榜单快照 ${removed} 行（数据日期早于 ${today}）`);
    }

    // 2) 重建今天及以后由系统播种的快照（运营手工导入的不动）
    await this.snapshotRepository.delete({ dataDate: MoreThanOrEqual(today), updater: 'system' });

    // 3) 逐日补齐：运营导入过的 (week, board, date) 已存在则跳过
    const existing = await this.snapshotRepository.find({
      select: ['dataDate', 'board'],
      where: { dataDate: MoreThanOrEqual(today) },
    });
    const existingKeys = new Set(existing.map((row) => `${row.dataDate}|${row.board}`));

    const rows: WeeklyLeaderboardSnapshotEntity[] = [];
    for (const date of dates) {
      const week = mondayOf(date);
      const factor = weekProgressFactor(date);
      // 每周参与人数略有差异（确定性，按周取模），避免所有周完全一致
      const participants = 198000 + (Number(week.replace(/-/g, '')) % 32000);
      for (const board of WEEKLY_BOARD_KEYS) {
        if (existingKeys.has(`${date}|${board}`)) continue;
        rows.push(
          this.snapshotRepository.create({
            week,
            board,
            dataDate: date,
            participants,
            updater: 'system',
            entries: buildDemoEntries(week, factor, board),
          }),
        );
      }
    }

    if (rows.length) {
      await this.snapshotRepository.insert(rows);
      this.logger.log(
        `已播种周榜单数据：${rows.length} 行（3 榜单 × 50 条/天，覆盖 ${dates[0]} ~ ${dates[dates.length - 1]}）`,
      );
    }
  }

  /**
   * 聚合查询入口：
   * - latest=true 只返回最近一天的三榜单快照（约 60KB），供 Web/APP 榜单首屏使用；
   * - 否则返回全部周数据（历史周 + 未来周），供需要周期切换的场景使用。
   */
  async getWeekLeaderboards(
    options: { latest?: boolean; limit?: number; userId?: number } = {},
  ): Promise<WeekLeaderboardPayload[]> {
    const weeks = options.latest ? await this.getLatestWeekLeaderboard() : await this.getAllWeekLeaderboards();
    const limit = options.limit && options.limit > 0 ? options.limit : 0;
    if (!limit) return weeks;

    // 首页卡片只取前 N 名：按日截断 entries，并保留当前用户条目以展示「我的排名」
    return weeks.map((week) => ({
      ...week,
      boards: Object.fromEntries(
        WEEKLY_BOARD_KEYS.map((board) => [
          board,
          {
            daily: week.boards[board].daily.map((day) => {
              const entries = day.entries ?? [];
              const top = entries.slice(0, limit);
              const mine =
                options.userId && !top.some((entry) => Number(entry.userId) === options.userId)
                  ? entries.find((entry) => Number(entry.userId) === options.userId)
                  : undefined;
              return { ...day, entries: mine ? [...top, mine] : top };
            }),
          },
        ]),
      ) as WeekLeaderboardPayload['boards'],
    }));
  }

  /**
   * 最近一天榜单（缓存 60 秒）：每个榜单每天一行，取 dataDate <= 今天的最新三行，
   * 避免全表加载与全量序列化。
   */
  private async getLatestWeekLeaderboard(): Promise<WeekLeaderboardPayload[]> {
    return this.cached(LATEST_CACHE_KEY, async () => {
      const today = todayKey();
      const rows = await this.snapshotRepository
        .createQueryBuilder('snapshot')
        .where('snapshot.dataDate <= :today', { today })
        .orderBy('snapshot.dataDate', 'DESC')
        .addOrderBy('snapshot.id', 'DESC')
        .limit(WEEKLY_BOARD_KEYS.length)
        .getMany();
      if (!rows.length) return [];

      // 最新一天的三条快照（三榜单）；当天数据缺失的榜单返回空数组，前端展示空态
      const latestDate = rows[0].dataDate;
      const latestRows = rows.filter((row) => row.dataDate === latestDate);
      const startDate = mondayOf(latestDate);
      const sunday = sundayOf(latestDate);
      const boards = {} as WeekLeaderboardPayload['boards'];
      for (const board of WEEKLY_BOARD_KEYS) {
        const row = latestRows.find((item) => item.board === board);
        boards[board] = {
          daily: row
            ? [
                {
                  date: row.dataDate,
                  dayLabel: dayLabelOf(row.dataDate),
                  entries: Array.isArray(row.entries) ? row.entries : [],
                  updatedAt: formatDateTime(row.updatedAt),
                  updater: row.updater,
                },
              ]
            : [],
        };
      }

      return [
        {
          week: latestRows[0].week,
          rangeText: rangeTextOf(startDate, sunday),
          startDate,
          status: statusOf(startDate, sunday, today),
          participants: latestRows.reduce((max, row) => Math.max(max, row.participants ?? 0), 0),
          boards,
        },
      ];
    });
  }

  /** 全部周榜单（缓存 60 秒），保留原有聚合口径供周期切换使用 */
  private async getAllWeekLeaderboards(): Promise<WeekLeaderboardPayload[]> {
    return this.cached(FULL_CACHE_KEY, () => this.loadAllWeekLeaderboards());
  }

  /** 读缓存；Redis 不可用或数据损坏时直接回源，不影响接口可用性 */
  private async cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
    try {
      const hit = await this.redis.get(key);
      if (hit) return JSON.parse(hit) as T;
    } catch {
      // 忽略缓存读取异常，回退数据库
    }
    const value = await loader();
    try {
      await this.redis.set(key, JSON.stringify(value), CACHE_TTL_SECONDS);
    } catch {
      // 忽略缓存写入异常，不影响本次响应
    }
    return value;
  }

  /** 导入/新增周后立即失效聚合缓存，避免后台改动延迟 60 秒生效 */
  private async clearCache(): Promise<void> {
    try {
      await this.redis.del(LATEST_CACHE_KEY);
      await this.redis.del(FULL_CACHE_KEY);
    } catch {
      // 缓存失效失败仅影响时效，不阻断业务
    }
  }

  /**
   * 聚合查询：把快照行按周分组，组装为与 admin mock / 前端 App 同构的周榜单数组。
   * - startDate/rangeText 由快照日期所在周的周一推算；
   * - status 由当天日期与该周起止日期推算（进行中 / 已结束 / 未生效）；
   * - participants 取该周内各快照行的最大值；
   * - 周按 startDate 升序、周内快照按日期升序。
   */
  private async loadAllWeekLeaderboards(): Promise<WeekLeaderboardPayload[]> {
    const rows = await this.snapshotRepository.find({ order: { dataDate: 'ASC', id: 'ASC' } });
    const today = todayKey();

    // 按 week 分组
    const weekMap = new Map<
      string,
      { startDate: string; sunday: string; participants: number; boards: Map<string, Map<string, WeeklyLeaderboardSnapshotEntity>> }
    >();
    for (const row of rows) {
      let target = weekMap.get(row.week);
      if (!target) {
        const startDate = mondayOf(row.dataDate);
        target = {
          startDate,
          sunday: sundayOf(row.dataDate),
          participants: 0,
          boards: new Map(),
        };
        weekMap.set(row.week, target);
      }
      target.participants = Math.max(target.participants, row.participants ?? 0);
      let boardMap = target.boards.get(row.board);
      if (!boardMap) {
        boardMap = new Map();
        target.boards.set(row.board, boardMap);
      }
      // 同 (week, board, date) 有唯一索引，此处不会覆盖有效数据
      boardMap.set(row.dataDate, row);
    }

    const result: WeekLeaderboardPayload[] = [];
    for (const [week, group] of weekMap.entries()) {
      const boards = {} as WeekLeaderboardPayload['boards'];
      for (const board of WEEKLY_BOARD_KEYS) {
        const boardMap = group.boards.get(board) ?? new Map<string, WeeklyLeaderboardSnapshotEntity>();
        const daily: DailySnapshotPayload[] = [...boardMap.values()]
          .sort((a, b) => a.dataDate.localeCompare(b.dataDate))
          .map((row) => ({
            date: row.dataDate,
            dayLabel: dayLabelOf(row.dataDate),
            entries: Array.isArray(row.entries) ? row.entries : [],
            updatedAt: formatDateTime(row.updatedAt),
            updater: row.updater,
          }));
        boards[board] = { daily };
      }
      result.push({
        week,
        rangeText: rangeTextOf(group.startDate, group.sunday),
        startDate: group.startDate,
        status: statusOf(group.startDate, group.sunday, today),
        participants: group.participants,
        boards,
      });
    }

    // 周按 startDate 升序（与 admin mock store 排序口径一致）
    return result.sort((a, b) => a.startDate.localeCompare(b.startDate));
  }

  /**
   * 导入/覆盖某周某榜单的一个日终快照（幂等）：
   * 按 (week, board, date) 先删后插，整体替换 entries；同周内已有行的参与人数不丢失。
   */
  async importDailySnapshot(item: ImportDailySnapshotDto): Promise<{ imported: number }> {
    const entries = (item.entries ?? []).map((entry) => ({ ...entry }));

    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(WeeklyLeaderboardSnapshotEntity);
      const existing = await repo.findOne({
        where: { week: item.week, board: item.board, dataDate: item.date },
      });
      // 幂等覆盖：先删同键快照，再写入新快照（保留原参与人数）
      await repo.delete({ week: item.week, board: item.board, dataDate: item.date });
      await repo.insert({
        week: item.week,
        board: item.board,
        dataDate: item.date,
        entries,
        participants: existing?.participants ?? 0,
        updater: 'admin',
      });
    });

    await this.clearCache();
    return { imported: entries.length };
  }

  /**
   * 新增未来周（后台「新增未来周」按钮）：
   * 基于现有快照的最大周次顺延一周（week 字段统一存周一日期），
   * 三榜单各插入一条空快照使该周出现在聚合列表（状态：未生效）；
   * 下一周已存在时抛出明确错误。
   */
  async createNextWeek(): Promise<{ week: string; startDate: string; rangeText: string }> {
    const weekRows = await this.snapshotRepository
      .createQueryBuilder('s')
      .select('DISTINCT s.week', 'week')
      .getRawMany<{ week: string }>();

    // 现有周次全部换算为周一日期取最大值；表内无数据时以当前周为基准顺延
    const mondays = weekRows.map((row) => weekToMonday(row.week)).filter((m): m is string => Boolean(m));
    const baseMonday = mondays.length > 0 ? mondays.sort()[mondays.length - 1] : mondayOf(todayKey());
    const next = parseDate(baseMonday);
    next.setUTCDate(next.getUTCDate() + 7);
    const nextMonday = `${next.getUTCFullYear()}-${p2(next.getUTCMonth() + 1)}-${p2(next.getUTCDate())}`;

    // 重复创建校验：存储值或换算后的周一日期任一命中即视为已存在
    const exists = weekRows.some((row) => row.week === nextMonday || weekToMonday(row.week) === nextMonday);
    if (exists) {
      throw new ConflictException(`下一周（${nextMonday}）已存在，请勿重复创建`);
    }

    const rows = WEEKLY_BOARD_KEYS.map((board) =>
      this.snapshotRepository.create({
        week: nextMonday,
        board,
        dataDate: nextMonday,
        entries: [],
        participants: 0,
        updater: 'admin',
      }),
    );
    await this.snapshotRepository.insert(rows);
    await this.clearCache();

    return { week: nextMonday, startDate: nextMonday, rangeText: rangeTextOf(nextMonday, sundayOf(nextMonday)) };
  }
}

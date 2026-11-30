import { ConflictException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { WeeklyLeaderboardSnapshotEntity, WeeklyLeaderboardEntrySnapshot } from '../entities/weekly-leaderboard-snapshot.entity';
import { ImportDailySnapshotDto, WEEKLY_BOARD_KEYS } from '../dto/weekly-leaderboard.dto';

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

/* ---------- 演示种子数据（与 admin/src/mock/leaderboards.ts 同款口径） ---------- */

/** 头部用户池（周终口径）；生成各日快照时按日系数缩放，体现周一至周日累计递增 */
const SEED_HEAD_USERS: Array<{
  userId: number;
  nickname: string;
  nationality: string;
  trades: number;
  winRate: number;
  profitUsd: number;
  amountUsd: number;
}> = [
  { userId: 1001, nickname: 'N***A', nationality: '越南', trades: 186, winRate: 78.5, profitUsd: 1876.2, amountUsd: 25800 },
  { userId: 1004, nickname: 'P***D', nationality: '越南', trades: 232, winRate: 74.2, profitUsd: 2410.5, amountUsd: 52300 },
  { userId: 1002, nickname: 'T***B', nationality: '越南', trades: 154, winRate: 69.8, profitUsd: 950.0, amountUsd: 14200 },
  { userId: 1006, nickname: 'V***F', nationality: '越南', trades: 128, winRate: 66.5, profitUsd: 742.3, amountUsd: 38150 },
  { userId: 1007, nickname: 'S***J', nationality: '泰国', trades: 98, winRate: 72.4, profitUsd: 1180.6, amountUsd: 21050 },
  { userId: 1008, nickname: 'N***K', nationality: '泰国', trades: 87, winRate: 61.2, profitUsd: 465.1, amountUsd: 9800 },
  { userId: 1009, nickname: 'B***S', nationality: '印度尼西亚', trades: 143, winRate: 70.6, profitUsd: 890.4, amountUsd: 17600 },
  { userId: 1010, nickname: 'D***L', nationality: '印度尼西亚', trades: 76, winRate: 58.9, profitUsd: 210.8, amountUsd: 6400 },
  { userId: 1011, nickname: 'M***S', nationality: '菲律宾', trades: 165, winRate: 75.3, profitUsd: 1520.7, amountUsd: 28900 },
  { userId: 1012, nickname: 'J***R', nationality: '菲律宾', trades: 92, winRate: 63.4, profitUsd: 512.9, amountUsd: 11500 },
  { userId: 1013, nickname: 'A***P', nationality: '印度', trades: 118, winRate: 68.1, profitUsd: 760.2, amountUsd: 15300 },
  { userId: 1014, nickname: 'P***S', nationality: '印度', trades: 84, winRate: 57.6, profitUsd: 180.5, amountUsd: 7200 },
];

/** 种子用户池补齐至 50 名（每个榜单显示 50 个排名）：确定性伪随机，重启不漂移 */
const SEED_NATIONALITIES = ['越南', '泰国', '印度尼西亚', '菲律宾', '印度', '马来西亚', '日本', '土耳其', '巴西', '阿联酋'];
const SEED_NAME_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 确定性伪随机：返回 [0, m) 区间小数（基于 userId 稳定散列） */
function seedRandom(userId: number, salt: number): number {
  const h = (userId * 2654435761 + salt * 40503) % 4294967296;
  return ((h >>> 8) % 100000) / 100000;
}

/** 全量种子用户（50 名）：头部 12 名为精细口径，其余 38 名分布在中低区间 */
const SEED_BASE_USERS = (() => {
  const users = [...SEED_HEAD_USERS];
  for (let userId = 1015; users.length < 50; userId++) {
    const nationality = SEED_NATIONALITIES[userId % SEED_NATIONALITIES.length];
    const a = SEED_NAME_CHARS[(userId * 7) % SEED_NAME_CHARS.length];
    const b = SEED_NAME_CHARS[(userId * 13 + 5) % SEED_NAME_CHARS.length];
    users.push({
      userId,
      nickname: `${a}***${b}`,
      nationality,
      trades: 42 + Math.round(seedRandom(userId, 1) * 120),
      winRate: round2(48 + seedRandom(userId, 2) * 24),
      profitUsd: round2(35 + seedRandom(userId, 3) * 1180),
      amountUsd: Math.round(1800 + seedRandom(userId, 4) * 21000),
    });
  }
  return users;
})();

/** 由用户池生成某榜单某日的条目：按对应指标降序取名次（与前端展示一致） */
function buildDemoEntries(factor: number, board: WeeklyBoardKey): WeeklyLeaderboardEntrySnapshot[] {
  const metricOf = (user: (typeof SEED_BASE_USERS)[number]) =>
    board === 'winrate' ? user.winRate : board === 'profit' ? user.profitUsd : user.amountUsd;
  return [...SEED_BASE_USERS]
    .sort((a, b) => metricOf(b) - metricOf(a))
    .map((user, index) => ({
      rank: index + 1,
      userId: user.userId,
      nickname: user.nickname,
      nationality: user.nationality,
      trades: Math.round(user.trades * factor),
      winRate: round2(user.winRate * (0.96 + factor * 0.04)),
      profitUsd: round2(user.profitUsd * factor),
      amountUsd: round2(user.amountUsd * factor),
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
  ) {}

  /**
   * 启动时播种演示数据（幂等，失败不阻断启动）：
   * 1) 表内无当前周快照时，播种当前周（周一起至昨日）；
   * 2) 未来 10 天缺失的快照（三榜单 × 50 条/天）自动补齐，保证 APP「本周交易榜」与后台配置页始终有未来 10 天数据可看。
   */
  async onModuleInit(): Promise<void> {
    try {
      await this.seedDemoData();
    } catch (error) {
      this.logger.warn(`周榜单演示数据播种失败（可忽略或稍后手动导入）: ${error?.['message'] ?? error}`);
    }
  }

  /** 播种当前周 + 补齐未来 10 天快照（按 week+board+dataDate 幂等，已存在的行不覆盖，人工导入数据不受影响） */
  private async seedDemoData(): Promise<void> {
    const today = todayKey();
    const participants = 213290;
    const rows: WeeklyLeaderboardSnapshotEntity[] = [];

    // 1) 当前周：播种范围 = 该周周一 ~ 昨天（表内已有该周任一快照则跳过，避免覆盖运营数据）
    const currentMonday = mondayOf(today);
    if ((await this.snapshotRepository.count({ where: { week: currentMonday } })) === 0) {
      for (const board of WEEKLY_BOARD_KEYS) {
        let factor = 0.9;
        for (let date = currentMonday; date < today; ) {
          rows.push(
            this.snapshotRepository.create({
              week: currentMonday,
              board,
              dataDate: date,
              participants,
              updater: 'system',
              entries: buildDemoEntries(factor, board),
            }),
          );
          factor = round2(factor + 0.05);
          const next = parseDate(date);
          next.setUTCDate(next.getUTCDate() + 1);
          date = `${next.getUTCFullYear()}-${p2(next.getUTCMonth() + 1)}-${p2(next.getUTCDate())}`;
        }
      }
    }

    // 2) 未来 10 天：三榜单 × 50 条/天，逐 (week, board, date) 判断缺失才插入
    for (let offset = 1; offset <= 10; offset++) {
      const d = parseDate(today);
      d.setUTCDate(d.getUTCDate() + offset);
      const date = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
      const week = mondayOf(date);
      const factor = round2(1.0 + offset * 0.05);
      const missing = await this.snapshotRepository.count({ where: { week, board: WEEKLY_BOARD_KEYS[0], dataDate: date } });
      if (missing > 0) continue;
      for (const board of WEEKLY_BOARD_KEYS) {
        rows.push(
          this.snapshotRepository.create({
            week,
            board,
            dataDate: date,
            participants,
            updater: 'system',
            entries: buildDemoEntries(factor, board),
          }),
        );
      }
    }

    if (rows.length) {
      await this.snapshotRepository.insert(rows);
      this.logger.log(
        `已播种周榜单演示数据：${rows.length} 行（3 榜单 × ${SEED_BASE_USERS.length} 条/天，含未来 10 天）`,
      );
    }
  }

  /**
   * 聚合查询：把快照行按周分组，组装为与 admin mock / 前端 App 同构的周榜单数组。
   * - startDate/rangeText 由快照日期所在周的周一推算；
   * - status 由当天日期与该周起止日期推算（进行中 / 已结束 / 未生效）；
   * - participants 取该周内各快照行的最大值；
   * - 周按 startDate 升序、周内快照按日期升序。
   */
  async getWeekLeaderboards(): Promise<WeekLeaderboardPayload[]> {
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

    return { week: nextMonday, startDate: nextMonday, rangeText: rangeTextOf(nextMonday, sundayOf(nextMonday)) };
  }
}

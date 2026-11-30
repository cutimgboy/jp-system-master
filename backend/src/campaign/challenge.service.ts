import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { In, Repository } from 'typeorm';
import {
  ChallengeTaskClaimEntity,
  ChallengeClaimStatus,
  ChallengePeriodType,
} from './entities/challenge-task-claim.entity';
import { CampaignConfigEntity } from '../rebate/entities/campaign-config.entity';
import { taskNameI18nVars } from './task-name-i18n';
import { UserEntity } from '../user/entities/user.entity';
import { UserAccountEntity, AccountType } from '../user/entities/user-account.entity';
import {
  TradeOrderEntity,
  AccountType as OrderAccountType,
  OrderStatus,
} from '../user/entities/trade-order.entity';
import { DepositRecordEntity } from '../deposit/entities/deposit-record.entity';
import { ProductEntity } from '../cfd/entities/product.entity';
import { ExchangeRateEntity } from '../exchange-rate/entities/exchange-rate.entity';
import { BonusService } from '../user/services/bonus.service';
import { BonusSource } from '../user/entities/bonus-flow-record.entity';
import { NotificationService } from '../notification/notification.service';
import { NewbieService } from './newbie.service';
import { RedisService } from '../redis/redis.service';

/** 活动总奖励池（每月最高可得，USD，后台可配：campaign_configs campaignKey='challenge' configKey='monthly_pool'） */
export const CHALLENGE_MONTHLY_POOL = 600;
/** VND 汇率回退值 */
const FALLBACK_VND_RATE = 25400;
/** 单笔交易计入"累计交易次数"的最低投入（USD） */
const MIN_TRADE_USD = 5;
/** 系统时区：UTC+8（每周一/每月 1 日 00:00 重置） */
const TZ8_MS = 8 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

export type ChallengeMetric = 'tradeCount' | 'deposit' | 'profit' | 'categoryVolume';

/** 交易进阶挑战任务定义（周/月两套，独立进度与领取；与产品任务明细表一一对应） */
export interface ChallengeTaskDef {
  id: string;
  periodType: ChallengePeriodType;
  metric: ChallengeMetric;
  /** 品类（metric=categoryVolume 时使用） */
  category?: string;
  /** 达标阈值：tradeCount/profit=笔数；deposit/categoryVolume=USD 金额 */
  target: number;
  name: string;
  subtitle: string;
  reward: number;
  /** "去完成"跳转路由 */
  targetPath: string;
}

/** 本周任务（14 项，原型明细表口径） */
export const CHALLENGE_WEEK_TASKS: ChallengeTaskDef[] = [
  { id: 'wk-trade-20', periodType: 'week', metric: 'tradeCount', target: 20, name: '累计交易20次(≥5USD)', subtitle: '初试锋芒，建立您的交易节奏', reward: 5.0, targetPath: '/positions' },
  { id: 'wk-trade-50', periodType: 'week', metric: 'tradeCount', target: 50, name: '累计交易50次(≥5USD)', subtitle: '市场脉搏尽在掌握，验证策略执行力', reward: 10.0, targetPath: '/positions' },
  { id: 'wk-trade-100', periodType: 'week', metric: 'tradeCount', target: 100, name: '累计交易100次(≥5USD)', subtitle: '顶尖交易员的试炼', reward: 25.0, targetPath: '/positions' },
  { id: 'wk-deposit-100', periodType: 'week', metric: 'deposit', target: 100, name: '累计入金100USD', subtitle: '注入活力，开启本周真实交易之旅', reward: 5.0, targetPath: '/deposit' },
  { id: 'wk-deposit-500', periodType: 'week', metric: 'deposit', target: 500, name: '累计入金500USD', subtitle: '进阶资金配置，充足弹药助您布局', reward: 10.0, targetPath: '/deposit' },
  { id: 'wk-deposit-1000', periodType: 'week', metric: 'deposit', target: 1000, name: '累计入金1000USD', subtitle: '尊享高净值体验，解锁更优交易权限', reward: 20.0, targetPath: '/deposit' },
  { id: 'wk-profit-10', periodType: 'week', metric: 'profit', target: 10, name: '累计盈利10次', subtitle: '积小胜为大胜，稳定盈利能力', reward: 3.0, targetPath: '/positions' },
  { id: 'wk-profit-30', periodType: 'week', metric: 'profit', target: 30, name: '累计盈利30次', subtitle: '胜率与盈亏比，体验复利魅力', reward: 6.0, targetPath: '/positions' },
  { id: 'wk-profit-50', periodType: 'week', metric: 'profit', target: 50, name: '累计盈利50次', subtitle: '游刃有余，展现卓越的市场嗅觉', reward: 10.0, targetPath: '/positions' },
  { id: 'wk-cat-forex-500', periodType: 'week', metric: 'categoryVolume', category: 'forex', target: 500, name: '外汇累计交易500USD', subtitle: '体验全球最大流动性市场', reward: 2.0, targetPath: '/trading?code=EURUSD' },
  { id: 'wk-cat-index-500', periodType: 'week', metric: 'categoryVolume', category: 'index', target: 500, name: '指数累计交易500USD', subtitle: '交易大盘风向标，捕捉宏观市场趋势', reward: 2.0, targetPath: '/trading?code=NAS100' },
  { id: 'wk-cat-commodity-500', periodType: 'week', metric: 'categoryVolume', category: 'commodity', target: 500, name: '商品累计交易500USD', subtitle: '体验避险与周期资产，跨品种配置', reward: 2.0, targetPath: '/trading?code=XAUUSD' },
  { id: 'wk-cat-stock-500', periodType: 'week', metric: 'categoryVolume', category: 'stock', target: 500, name: '股票累计交易500USD', subtitle: '操盘热门个股，体验股市交易逻辑', reward: 2.0, targetPath: '/trading?code=AAPL' },
  { id: 'wk-cat-crypto-500', periodType: 'week', metric: 'categoryVolume', category: 'crypto', target: 500, name: '加密货币累计交易500USD', subtitle: '捕捉数字资产高弹性红利', reward: 2.0, targetPath: '/trading?code=BTCUSD' },
];

/** 本月任务（14 项，原型明细表口径） */
export const CHALLENGE_MONTH_TASKS: ChallengeTaskDef[] = [
  { id: 'mo-trade-100', periodType: 'month', metric: 'tradeCount', target: 100, name: '累计交易100次(≥5USD)', subtitle: '初试锋芒，实战建立交易体系', reward: 20.0, targetPath: '/positions' },
  { id: 'mo-trade-300', periodType: 'month', metric: 'tradeCount', target: 300, name: '累计交易300次(≥5USD)', subtitle: '市场脉搏尽在掌握，超强执行力', reward: 40.0, targetPath: '/positions' },
  { id: 'mo-trade-500', periodType: 'month', metric: 'tradeCount', target: 500, name: '累计交易500次(≥5USD)', subtitle: '巅峰对决，在实战中淬炼盘感', reward: 60.0, targetPath: '/positions' },
  { id: 'mo-deposit-500', periodType: 'month', metric: 'deposit', target: 500, name: '累计入金500USD', subtitle: '开启本月的长线交易之旅', reward: 20.0, targetPath: '/deposit' },
  { id: 'mo-deposit-1000', periodType: 'month', metric: 'deposit', target: 1000, name: '累计入金1000USD', subtitle: '充足弹药助您从容布局', reward: 40.0, targetPath: '/deposit' },
  { id: 'mo-deposit-5000', periodType: 'month', metric: 'deposit', target: 5000, name: '累计入金5000USD', subtitle: '尊享高净值客户专属交易体验', reward: 100.0, targetPath: '/deposit' },
  { id: 'mo-profit-50', periodType: 'month', metric: 'profit', target: 50, name: '累计盈利50次', subtitle: '积小胜为大胜，稳定盈利能力', reward: 20.0, targetPath: '/positions' },
  { id: 'mo-profit-100', periodType: 'month', metric: 'profit', target: 100, name: '累计盈利100次', subtitle: '见证策略模型在波动中的有效性', reward: 50.0, targetPath: '/positions' },
  { id: 'mo-profit-300', periodType: 'month', metric: 'profit', target: 300, name: '累计盈利300次', subtitle: '用极致的胜率印证顶级交易实力', reward: 80.0, targetPath: '/positions' },
  { id: 'mo-cat-forex-2000', periodType: 'month', metric: 'categoryVolume', category: 'forex', target: 2000, name: '外汇累计交易2000USD', subtitle: '体验全球最大流动性市场', reward: 14.0, targetPath: '/trading?code=EURUSD' },
  { id: 'mo-cat-index-2000', periodType: 'month', metric: 'categoryVolume', category: 'index', target: 2000, name: '指数累计交易2000USD', subtitle: '交易宏观风向标，捕捉核心资产趋势', reward: 14.0, targetPath: '/trading?code=NAS100' },
  { id: 'mo-cat-commodity-2000', periodType: 'month', metric: 'categoryVolume', category: 'commodity', target: 2000, name: '商品累计交易2000USD', subtitle: '跨资产配置，体验黄金与原油魅力', reward: 14.0, targetPath: '/trading?code=XAUUSD' },
  { id: 'mo-cat-stock-2000', periodType: 'month', metric: 'categoryVolume', category: 'stock', target: 2000, name: '股票累计交易2000USD', subtitle: '操盘热门个股，体验股市交易逻辑', reward: 14.0, targetPath: '/trading?code=AAPL' },
  { id: 'mo-cat-crypto-2000', periodType: 'month', metric: 'categoryVolume', category: 'crypto', target: 2000, name: '加密货币累计交易2000USD', subtitle: '捕捉数字资产高弹性红利', reward: 14.0, targetPath: '/trading?code=BTCUSD' },
];

export const CHALLENGE_TASKS: ChallengeTaskDef[] = [...CHALLENGE_WEEK_TASKS, ...CHALLENGE_MONTH_TASKS];

const TASK_DEFS_BY_ID = new Map(CHALLENGE_TASKS.map((task) => [task.id, task]));

/** products.type → 品类键（与品类任务的 category 对齐） */
const PRODUCT_TYPE_CATEGORY: Record<string, string> = {
  外汇: 'forex',
  指数: 'index',
  商品: 'commodity',
  Crypto: 'crypto',
  股票: 'stock',
};

const p2 = (n: number) => String(n).padStart(2, '0');

const fmtTime = (time: Date | null | undefined): string => {
  if (!time) return '';
  const d = typeof time === 'string' ? new Date(time) : time;
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
};

export interface ChallengePeriod {
  /** 'YYYY-MM-Wn' / 'YYYY-MM' */
  key: string;
  /** 周期起始（周一/1 日 00:00 UTC+8，对应绝对时间） */
  start: Date;
  /** 周期结束（下一周一/下月 1 日 00:00 UTC+8） */
  end: Date;
}

/** 交易进阶挑战周期进度（仅真实账户） */
export interface ChallengeProgress {
  /** 统计周期内成功入金合计（USD） */
  depositUsd: number;
  /** 统计周期内平仓盈利（profitLoss>0）订单笔数 */
  profitCount: number;
  /** 统计周期内单笔投入 ≥5USD 的平仓订单笔数 */
  tradeCount: number;
  /** 统计周期内各品类累计交易投入（USD） */
  categoryVolumeUsd: Record<string, number>;
}

@Injectable()
export class ChallengeService {
  private readonly logger = new Logger(ChallengeService.name);

  constructor(
    @InjectRepository(ChallengeTaskClaimEntity)
    private readonly claimRepository: Repository<ChallengeTaskClaimEntity>,
    @InjectRepository(CampaignConfigEntity)
    private readonly configRepository: Repository<CampaignConfigEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(UserAccountEntity)
    private readonly accountRepository: Repository<UserAccountEntity>,
    @InjectRepository(TradeOrderEntity)
    private readonly orderRepository: Repository<TradeOrderEntity>,
    @InjectRepository(DepositRecordEntity)
    private readonly depositRepository: Repository<DepositRecordEntity>,
    @InjectRepository(ProductEntity)
    private readonly productRepository: Repository<ProductEntity>,
    @InjectRepository(ExchangeRateEntity)
    private readonly exchangeRateRepository: Repository<ExchangeRateEntity>,
    private readonly bonusService: BonusService,
    private readonly notificationService: NotificationService,
    private readonly newbieService: NewbieService,
    private readonly redis: RedisService,
  ) {}

  // ── 周期计算（UTC+8）──

  /** 本周任务周期：周一 00:00:00 ~ 周日 23:59:59（UTC+8） */
  weekPeriod(now = new Date()): ChallengePeriod {
    const z = new Date(now.getTime() + TZ8_MS);
    const mondayOffset = (z.getUTCDay() + 6) % 7;
    const start = new Date(Date.UTC(z.getUTCFullYear(), z.getUTCMonth(), z.getUTCDate()) - TZ8_MS - mondayOffset * DAY_MS);
    const end = new Date(start.getTime() + 7 * DAY_MS);
    return { key: this.weekKeyOf(start), start, end };
  }

  /** 本月任务周期：1 日 00:00:00 ~ 下月 1 日 00:00:00（UTC+8） */
  monthPeriod(now = new Date()): ChallengePeriod {
    const z = new Date(now.getTime() + TZ8_MS);
    const start = new Date(Date.UTC(z.getUTCFullYear(), z.getUTCMonth(), 1) - TZ8_MS);
    const end = new Date(Date.UTC(z.getUTCFullYear(), z.getUTCMonth() + 1, 1) - TZ8_MS);
    return { key: `${z.getUTCFullYear()}-${p2(z.getUTCMonth() + 1)}`, start, end };
  }

  /** 周期键：周一所在月 'YYYY-MM-Wn'（n 为当月第几周，从 1 起） */
  private weekKeyOf(weekStart: Date): string {
    const z = new Date(weekStart.getTime() + TZ8_MS);
    const monthKey = `${z.getUTCFullYear()}-${p2(z.getUTCMonth() + 1)}`;
    const monthStartUtc = Date.UTC(z.getUTCFullYear(), z.getUTCMonth(), 1) - TZ8_MS;
    const firstWeekOffset = (new Date(monthStartUtc + TZ8_MS).getUTCDay() + 6) % 7;
    const firstMonday = monthStartUtc - firstWeekOffset * DAY_MS;
    const weekIndex = Math.floor((weekStart.getTime() - firstMonday) / (7 * DAY_MS)) + 1;
    return `${monthKey}-W${weekIndex}`;
  }

  // ── 统计口径（仅真实账户）──

  /** 周期内真实账户进度：入金合计 / 盈利笔数 / 有效交易笔数(≥5USD) / 品类交易额 */
  async getProgress(userId: number, period: ChallengePeriod): Promise<ChallengeProgress> {
    const [deposits, orders, account, vndRateRow] = await Promise.all([
      this.depositRepository.find({
        where: { userId, status: 1 },
        // createTime 必须一并查出：周期过滤依赖它，漏查会导致所有入金记录被误过滤
        select: ['amount', 'createTime'],
      }).then((rows) => rows.filter((row) => {
        const time = row.createTime ? new Date(row.createTime).getTime() : 0;
        return time >= period.start.getTime() && time < period.end.getTime();
      })),
      this.orderRepository.find({
        where: { userId, accountType: OrderAccountType.REAL, status: OrderStatus.CLOSED },
        select: ['stockCode', 'investmentAmount', 'profitLoss', 'closeTime'],
      }).then((rows) => rows.filter((row) => {
        const time = row.closeTime ? new Date(row.closeTime).getTime() : 0;
        return time >= period.start.getTime() && time < period.end.getTime();
      })),
      this.accountRepository.findOne({ where: { userId, accountType: AccountType.REAL } }),
      this.exchangeRateRepository.findOne({ where: { currencyCode: 'VND' } }),
    ]);
    const currency = account?.currency ?? 'USD';
    const vndRate = vndRateRow ? Number(vndRateRow.ratePerUsd) : FALLBACK_VND_RATE;
    const toUsd = (amount: number | string) =>
      currency === 'USD' ? Number(amount) : Number(amount) / vndRate;

    const depositUsd = deposits.reduce((sum, row) => sum + toUsd(row.amount), 0);
    const profitCount = orders.filter((row) => Number(row.profitLoss ?? 0) > 0).length;
    const tradeCount = orders.filter((row) => toUsd(row.investmentAmount ?? 0) >= MIN_TRADE_USD).length;
    const categoryVolumeUsd: Record<string, number> = {};
    const codes = [...new Set(orders.map((row) => row.stockCode).filter((code): code is string => Boolean(code)))];
    if (codes.length) {
      const products = await this.productRepository.find({ where: { code: In(codes) }, select: ['code', 'type'] });
      const categoryByCode = new Map(
        products
          .map((product) => [product.code, PRODUCT_TYPE_CATEGORY[product.type]])
          .filter(([, category]) => Boolean(category)) as Array<[string, string]>,
      );
      for (const order of orders) {
        const category = categoryByCode.get(order.stockCode ?? '');
        if (category) {
          categoryVolumeUsd[category] = (categoryVolumeUsd[category] ?? 0) + toUsd(order.investmentAmount ?? 0);
        }
      }
    }
    return {
      depositUsd: Math.round(depositUsd * 100) / 100,
      profitCount,
      tradeCount,
      categoryVolumeUsd,
    };
  }

  private metricValue(progress: ChallengeProgress, def: ChallengeTaskDef): number {
    switch (def.metric) {
      case 'deposit':
        return progress.depositUsd;
      case 'profit':
        return progress.profitCount;
      case 'tradeCount':
        return progress.tradeCount;
      case 'categoryVolume':
        return progress.categoryVolumeUsd[def.category ?? ''] ?? 0;
      default:
        return 0;
    }
  }

  // ── 配置 ──

  async isEnabled(): Promise<boolean> {
    const row = await this.configRepository.findOne({ where: { campaignKey: 'challenge', configKey: 'enabled' } });
    return row ? Number(row.value) > 0 : true;
  }

  async setEnabled(enabled: boolean): Promise<void> {
    const row = await this.configRepository.findOne({ where: { campaignKey: 'challenge', configKey: 'enabled' } });
    if (row) {
      row.value = enabled ? 1 : 0;
      await this.configRepository.save(row);
    } else {
      await this.configRepository.save(
        this.configRepository.create({ campaignKey: 'challenge', configKey: 'enabled', value: enabled ? 1 : 0 }),
      );
    }
  }

  /** 每月总奖励池（USD，后台可调） */
  async getMonthlyPool(): Promise<number> {
    const row = await this.configRepository.findOne({ where: { campaignKey: 'challenge', configKey: 'monthly_pool' } });
    return row ? Number(row.value) || CHALLENGE_MONTHLY_POOL : CHALLENGE_MONTHLY_POOL;
  }

  async saveMonthlyPool(pool: number): Promise<number> {
    const value = Number(pool);
    if (!Number.isFinite(value) || value <= 0) {
      throw new BadRequestException('奖励池必须大于 0');
    }
    const row = await this.configRepository.findOne({ where: { campaignKey: 'challenge', configKey: 'monthly_pool' } });
    if (row) {
      row.value = value;
      await this.configRepository.save(row);
    } else {
      await this.configRepository.save(
        this.configRepository.create({ campaignKey: 'challenge', configKey: 'monthly_pool', value }),
      );
    }
    return value;
  }

  /** 任务奖励配置（campaignKey='challenge_tasks'，configKey='week:任务ID' / 'month:任务ID'） */
  async getTaskRewards(): Promise<Map<string, number>> {
    const rows = await this.configRepository.find({ where: { campaignKey: 'challenge_tasks' } });
    const map = new Map<string, number>();
    for (const row of rows) {
      const taskId = row.configKey.split(':').pop() ?? '';
      if (TASK_DEFS_BY_ID.has(taskId)) map.set(row.configKey, Number(row.value));
    }
    return map;
  }

  async saveTaskReward(periodType: ChallengePeriodType, taskId: string, reward: number): Promise<number> {
    const def = TASK_DEFS_BY_ID.get(taskId);
    if (!def || def.periodType !== periodType) {
      throw new NotFoundException('任务不存在');
    }
    const value = Number(reward);
    if (!Number.isFinite(value) || value < 0) {
      throw new BadRequestException('奖励金额必须 ≥ 0');
    }
    const configKey = `${periodType}:${taskId}`;
    const row = await this.configRepository.findOne({ where: { campaignKey: 'challenge_tasks', configKey } });
    if (row) {
      row.value = value;
      await this.configRepository.save(row);
    } else {
      await this.configRepository.save(
        this.configRepository.create({ campaignKey: 'challenge_tasks', configKey, value }),
      );
    }
    return value;
  }

  private rewardOf(def: ChallengeTaskDef, rewards: Map<string, number>): number {
    return rewards.get(`${def.periodType}:${def.id}`) ?? def.reward;
  }

  private async currencyOf(userId: number): Promise<string> {
    const account = await this.accountRepository.findOne({ where: { userId, accountType: AccountType.REAL } });
    return account?.currency ?? 'VND';
  }

  // ── 同步（过期 + 物化）──

  /**
   * 同步用户挑战记录，返回最新行列表：
   * - 非当前周期的 claimable 行标记 expired（周/月重置未领取作废，不可补领）
   * - 当期已达标且无记录的任务物化 claimable 行（锁定当时奖励配置）
   */
  private async syncUserRecords(userId: number): Promise<ChallengeTaskClaimEntity[]> {
    const week = this.weekPeriod();
    const month = this.monthPeriod();
    const enabled = await this.isEnabled();
    const rewards = await this.getTaskRewards();
    let rows = await this.claimRepository.find({ where: { userId } });

    // 周期切换：旧周期未领取自动作废
    const stale = rows.filter(
      (row) =>
        row.status === ChallengeClaimStatus.CLAIMABLE &&
        ((row.periodType === 'week' && row.periodKey !== week.key) ||
          (row.periodType === 'month' && row.periodKey !== month.key)),
    );
    for (const row of stale) {
      row.status = ChallengeClaimStatus.EXPIRED;
      await this.claimRepository.save(row);
    }
    if (stale.length) {
      rows = await this.claimRepository.find({ where: { userId } });
    }
    if (!enabled) {
      return rows;
    }

    // 当期已达标任务物化 claimable
    const [weekProgress, monthProgress] = await Promise.all([
      this.getProgress(userId, week),
      this.getProgress(userId, month),
    ]);
    const existing = new Set(
      rows
        .filter((row) => row.periodKey === week.key || row.periodKey === month.key)
        .map((row) => `${row.periodType}:${row.periodKey}:${row.taskId}`),
    );
    const createdRows: ChallengeTaskClaimEntity[] = [];
    for (const def of CHALLENGE_TASKS) {
      const period = def.periodType === 'week' ? week : month;
      const progress = def.periodType === 'week' ? weekProgress : monthProgress;
      const marker = `${def.periodType}:${period.key}:${def.id}`;
      if (existing.has(marker)) continue;
      if (this.metricValue(progress, def) >= def.target) {
        const created = await this.claimRepository.save(
          this.claimRepository.create({
            userId,
            periodType: def.periodType,
            periodKey: period.key,
            taskId: def.id,
            status: ChallengeClaimStatus.CLAIMABLE,
            reward: this.rewardOf(def, rewards),
          }),
        );
        rows.push(created);
        createdRows.push(created);
      }
    }
    // 任务达标推送（bizKey 幂等：每任务每周期仅首次物化时推送）
    if (createdRows.length) {
      void this.notifyTasksDone(userId, createdRows);
    }
    return rows;
  }

  private async notifyTasksDone(userId: number, rows: ChallengeTaskClaimEntity[]): Promise<void> {
    try {
      const currency = await this.currencyOf(userId);
      const rewards = await this.getTaskRewards();
      for (const row of rows) {
        const def = TASK_DEFS_BY_ID.get(row.taskId);
        if (!def) continue;
        await this.notificationService.push({
          userIds: [userId],
          templateCode: 'challenge_task_done',
          vars: {
            taskName: def.name,
            rewardAmount: this.notificationService.formatUsd(Number(row.reward) || this.rewardOf(def, rewards), currency),
          },
          // 任务名称按语言翻译（模板各语言文案插值对应语言的任务名，缺失语言回落英文/中文）
          varsI18n: taskNameI18nVars(def.name),
          bizKey: `challenge_task:${userId}:${row.periodType}:${row.periodKey}:${row.taskId}`,
          relatedNo: `U${userId}`,
        });
      }
    } catch (pushError) {
      this.logger.warn(`挑战任务推送失败: ${pushError?.['message'] ?? pushError}`);
    }
  }

  // ── 用户侧运行时 ──

  // ── 定时推送 ──

  /** cron 分布式锁封装：多实例部署下同一任务仅一台执行（防重复推送） */
  private async withCronLock<T>(name: string, fn: () => Promise<T>): Promise<T | undefined> {
    const lockKey = `cron:challenge:${name}`;
    if (!(await this.redis.acquireLock(lockKey, 600))) {
      return undefined;
    }
    try {
      return await fn();
    } finally {
      await this.redis.releaseLock(lockKey);
    }
  }

  /** 每周五 10:00（GMT+7）：本周/本月剩余奖励提醒（口径：周期任务理论奖励上限 − 已领取） */
  @Cron('0 0 10 * * 5', { timeZone: 'Asia/Ho_Chi_Minh' })
  async fridayRemainderJobs(): Promise<void> {
    await this.withCronLock('friday-remainder', async () => {
      if (!(await this.isEnabled())) return;
      await this.remainderNotice('week', 'challenge_week_remainder', 'challenge_week');
      await this.remainderNotice('month', 'challenge_month_remainder', 'challenge_month');
    });
  }

  /** 每周一 10:00（GMT+7）：新周期开始提醒（周任务刷新） */
  @Cron('0 0 10 * * 1', { timeZone: 'Asia/Ho_Chi_Minh' })
  async weeklyResetNotice(): Promise<void> {
    await this.withCronLock('weekly-reset', async () => {
      await this.periodResetNotice('week', 'challenge_reset');
    });
  }

  /** 每月 1 日 10:00（GMT+7）：新周期开始提醒（月任务刷新） */
  @Cron('0 0 10 1 * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async monthlyResetNotice(): Promise<void> {
    await this.withCronLock('monthly-reset', async () => {
      await this.periodResetNotice('month', 'challenge_reset_m');
    });
  }

  /** 周期任务理论奖励上限（按当前奖励配置） */
  private async periodTotalReward(periodType: ChallengePeriodType, rewards: Map<string, number>): Promise<number> {
    const total = CHALLENGE_TASKS.filter((def) => def.periodType === periodType).reduce(
      (sum, def) => sum + this.rewardOf(def, rewards),
      0,
    );
    return Math.round(total * 100) / 100;
  }

  /** 剩余奖励提醒：面向已解锁挑战的用户，剩余 = 理论上限 − 周期内已领取，剩余 > 0 才推送（bizKey 按周期幂等） */
  private async remainderNotice(
    periodType: ChallengePeriodType,
    templateCode: string,
    bizPrefix: string,
  ): Promise<void> {
    const rewards = await this.getTaskRewards();
    const total = await this.periodTotalReward(periodType, rewards);
    if (!(total > 0)) return;
    const period = periodType === 'week' ? this.weekPeriod() : this.monthPeriod();
    const users = await this.userRepository.find({ where: { status: 1 } });
    let sent = 0;
    for (const user of users) {
      if (!(await this.isNewbieCompleted(user.id))) continue;
      const claimed = await this.claimedTotalIn(user.id, period.start, period.end);
      const remain = Math.round((total - claimed) * 100) / 100;
      if (!(remain > 0)) continue;
      const currency = await this.currencyOf(user.id);
      await this.notificationService.push({
        userIds: [user.id],
        templateCode,
        vars: { remainAmount: this.notificationService.formatUsd(remain, currency) },
        bizKey: `${bizPrefix}:${user.id}:${period.key}`,
      });
      sent++;
    }
    this.logger.log(`挑战${periodType === 'week' ? '周' : '月'}剩余提醒完成：${sent} 人`);
  }

  /** 新周期开始提醒：仅强调新周期开启，bizKey 按周期幂等 */
  private async periodResetNotice(periodType: ChallengePeriodType, bizPrefix: string): Promise<void> {
    if (!(await this.isEnabled())) return;
    const period = periodType === 'week' ? this.weekPeriod() : this.monthPeriod();
    const users = await this.userRepository.find({ where: { status: 1 } });
    let sent = 0;
    for (const user of users) {
      if (!(await this.isNewbieCompleted(user.id))) continue;
      await this.notificationService.push({
        userIds: [user.id],
        templateCode: 'challenge_period_reset',
        bizKey: `${bizPrefix}:${user.id}:${period.key}`,
      });
      sent++;
    }
    this.logger.log(`挑战${periodType === 'week' ? '周' : '月'}新周期提醒完成：${sent} 人`);
  }

  /** 新手启航任务是否已完成（挑战解锁前置条件）：全部任务已领取，或新手 30 天周期已结束 */
  private async isNewbieCompleted(userId: number): Promise<boolean> {
    try {
      const runtime = await this.newbieService.getRuntime(userId);
      return runtime.tasks.every((task) => task.status === 'claimed') || runtime.daysLeft <= 0;
    } catch {
      return false;
    }
  }

  /** 已领取奖励合计（按领取时间落在统计区间内计算，覆盖周/月两类任务） */
  private async claimedTotalIn(userId: number, start: Date, end: Date): Promise<number> {
    const result = await this.claimRepository.createQueryBuilder('c')
      .select('COALESCE(SUM(c.reward), 0)', 'total')
      .where('c.userId = :userId', { userId })
      .andWhere('c.status = :status', { status: ChallengeClaimStatus.CLAIMED })
      .andWhere('c.claimedAt >= :start', { start })
      .andWhere('c.claimedAt < :end', { end })
      .getRawOne();
    return Math.round(Number(result?.total ?? 0) * 100) / 100;
  }

  /** 单周期任务运行时视图 */
  private buildPeriodTasks(
    periodType: ChallengePeriodType,
    period: ChallengePeriod,
    progress: ChallengeProgress,
    rows: ChallengeTaskClaimEntity[],
    rewards: Map<string, number>,
    enabled: boolean,
  ) {
    const rowByTask = new Map(
      rows.filter((row) => row.periodType === periodType && row.periodKey === period.key).map((row) => [row.taskId, row]),
    );
    return CHALLENGE_TASKS.filter((def) => def.periodType === periodType).map((def) => {
      const row = rowByTask.get(def.id) ?? null;
      const status = row
        ? row.status === ChallengeClaimStatus.CLAIMED
          ? 'claimed'
          : row.status === ChallengeClaimStatus.CLAIMABLE && enabled
            ? 'claimable'
            : 'todo'
        : 'todo';
      const current = this.metricValue(progress, def);
      return {
        id: def.id,
        metric: def.metric,
        name: def.name,
        subtitle: def.subtitle,
        target: def.target,
        targetPath: def.targetPath,
        reward: row && row.status !== ChallengeClaimStatus.EXPIRED ? Number(row.reward) : this.rewardOf(def, rewards),
        progress: Math.round(Math.min(current, def.target) * 100) / 100,
        completed: current >= def.target,
        status,
      };
    });
  }

  /** APP 端挑战运行时（解锁状态 + 周/月任务进度 + 倒计时 + 领取汇总） */
  async getRuntime(userId: number) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    const enabled = await this.isEnabled();
    const rows = enabled ? await this.syncUserRecords(userId) : await this.claimRepository.find({ where: { userId } });
    const [rewardPool, unlocked] = await Promise.all([
      this.getMonthlyPool(),
      this.isNewbieCompleted(userId),
    ]);
    const week = this.weekPeriod();
    const month = this.monthPeriod();
    const [weekProgress, monthProgress, weekClaimedTotal, monthClaimedTotal, rewards] = await Promise.all([
      this.getProgress(userId, week),
      this.getProgress(userId, month),
      this.claimedTotalIn(userId, week.start, week.end),
      this.claimedTotalIn(userId, month.start, month.end),
      this.getTaskRewards(),
    ]);

    const weekRemainingMs = Math.max(0, week.end.getTime() - Date.now());
    const monthRemainingMs = Math.max(0, month.end.getTime() - Date.now());

    return {
      enabled,
      unlocked,
      rewardPool,
      weekly: {
        tasks: this.buildPeriodTasks('week', week, weekProgress, rows, rewards, enabled),
        claimedTotal: weekClaimedTotal,
        resetAt: fmtTime(week.end),
        countdown: {
          days: Math.floor(weekRemainingMs / DAY_MS),
          hours: Math.floor((weekRemainingMs % DAY_MS) / 3600000),
          totalMs: weekRemainingMs,
        },
      },
      monthly: {
        tasks: this.buildPeriodTasks('month', month, monthProgress, rows, rewards, enabled),
        claimedTotal: monthClaimedTotal,
        resetAt: fmtTime(month.end),
        countdown: {
          days: Math.ceil(monthRemainingMs / DAY_MS),
          totalMs: monthRemainingMs,
        },
      },
    };
  }

  /** APP 端领取挑战奖励：当期达标校验 → 台账标记 → 赠金入账（活动发放，绕过 20% 上限） */
  async claim(userId: number, periodType: ChallengePeriodType, taskId: string) {
    const def = TASK_DEFS_BY_ID.get(taskId);
    if (!def || def.periodType !== periodType) {
      throw new NotFoundException('任务不存在');
    }
    if (!(await this.isEnabled())) {
      throw new BadRequestException('活动未启用，暂无法领取');
    }
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    const rows = await this.syncUserRecords(userId);
    const period = def.periodType === 'week' ? this.weekPeriod() : this.monthPeriod();
    const row = rows.find(
      (item) => item.periodType === periodType && item.periodKey === period.key && item.taskId === taskId,
    );
    if (!row) {
      throw new BadRequestException('任务尚未完成，暂不可领取');
    }
    if (row.status === ChallengeClaimStatus.CLAIMED) {
      throw new BadRequestException('该任务奖励已领取');
    }
    if (row.status === ChallengeClaimStatus.EXPIRED) {
      throw new BadRequestException('该任务奖励已过期作废');
    }

    row.status = ChallengeClaimStatus.CLAIMED;
    row.claimedAt = new Date();
    await this.claimRepository.save(row);

    const amount = Number(row.reward);
    await this.bonusService.grantBonus({
      userId,
      amount,
      source: BonusSource.ACTIVITY,
      entryMode: 'direct',
      bypassCap: true,
      refType: 'activity',
      refId: row.id,
      remark: `交易进阶挑战：${def.name}`,
    });

    // 奖励到账推送（异步）
    void (async () => {
      try {
        const currency = await this.currencyOf(userId);
        await this.notificationService.push({
          userIds: [userId],
          templateCode: 'challenge_reward_claimed',
          vars: { rewardAmount: this.notificationService.formatUsd(amount, currency) },
          bizKey: `challenge_claimed:${row.id}`,
          relatedNo: `CH${row.id}`,
        });
      } catch (pushError) {
        this.logger.warn(`挑战奖励到账推送失败: ${pushError?.['message'] ?? pushError}`);
      }
    })();

    return { taskId, taskName: def.name, reward: amount, claimedTime: fmtTime(row.claimedAt) };
  }

  // ── 管理端总览 ──

  /** 交易进阶挑战总览：配置 + 任务（含领取统计）+ 参与用户 + 奖励明细 */
  async getAdminOverview() {
    const [enabled, rewardPool, rewards] = await Promise.all([
      this.isEnabled(),
      this.getMonthlyPool(),
      this.getTaskRewards(),
    ]);
    const users = await this.userRepository.find();
    const week = this.weekPeriod();
    const month = this.monthPeriod();
    const allRows = await this.claimRepository.find();

    // 累计客损换算基准：VND 汇率 + 参与用户真实账户（账户级勾稽口径）
    const [vndRateRow, accounts] = await Promise.all([
      this.exchangeRateRepository.findOne({ where: { currencyCode: 'VND' } }),
      this.accountRepository.find({ where: { accountType: AccountType.REAL } }),
    ]);
    const vndRate = vndRateRow ? Number(vndRateRow.ratePerUsd) : FALLBACK_VND_RATE;
    const accountByUser = new Map(accounts.map((acc) => [acc.userId, acc]));

    // 任务配置 + 领取统计
    const tasks = CHALLENGE_TASKS.map((task) => ({
      id: task.id,
      periodType: task.periodType,
      metric: task.metric,
      name: task.name,
      subtitle: task.subtitle,
      target: task.target,
      reward: this.rewardOf(task, rewards),
      claimedCount: allRows.filter(
        (row) => row.taskId === task.id && row.status === ChallengeClaimStatus.CLAIMED,
      ).length,
    }));

    // 参与用户（有挑战记录即参与）
    const userById = new Map(users.map((user) => [user.id, user]));
    const rowsByUser = new Map<number, ChallengeTaskClaimEntity[]>();
    for (const row of allRows) {
      rowsByUser.set(row.userId, [...(rowsByUser.get(row.userId) ?? []), row]);
    }
    const participants = [] as Array<Record<string, unknown>>;
    for (const [userId, rows] of rowsByUser.entries()) {
      const user = userById.get(userId);
      if (!user) continue;
      const account = accountByUser.get(userId);
      const currency = account?.currency ?? 'USD';
      const toUsd = (amount: number | string) => (currency === 'USD' ? Number(amount) : Number(amount) / vndRate);
      // 累计客损（去除赠金，账户级勾稽）= 累计入金 − 累计出金 − 当前可取金额，与账户余额变动勾稽
      const customerLossUsd = account
        ? Math.round(
            toUsd(
              Number(account.totalDeposit) -
                Number(account.totalWithdrawal) -
                (Number(account.balance) - Number(account.frozenBalance)),
            ) * 100,
          ) / 100
        : 0;
      const claimedRows = rows.filter((row) => row.status === ChallengeClaimStatus.CLAIMED);
      const pendingRows = rows.filter(
        (row) =>
          row.status === ChallengeClaimStatus.CLAIMABLE &&
          ((row.periodType === 'week' && row.periodKey === week.key) ||
            (row.periodType === 'month' && row.periodKey === month.key)),
      );
      participants.push({
        userId,
        nickname: user.nickname ?? `用户${userId}`,
        joinedTime: fmtTime(rows.reduce<Date | null>((earliest, row) => (!earliest || row.createTime < earliest ? row.createTime : earliest), null)),
        weekClaimedReward: Math.round(claimedRows.filter((row) => row.periodType === 'week').reduce((sum, row) => sum + Number(row.reward), 0) * 100) / 100,
        monthClaimedReward: Math.round(claimedRows.filter((row) => row.periodType === 'month').reduce((sum, row) => sum + Number(row.reward), 0) * 100) / 100,
        pendingReward: Math.round(pendingRows.reduce((sum, row) => sum + Number(row.reward), 0) * 100) / 100,
        customerLossUsd,
        lastActive: fmtTime(rows.reduce<Date | null>((latest, row) => (!latest || row.updateTime > latest ? row.updateTime : latest), null)),
      });
    }
    participants.sort((a, b) => Number(b.userId) - Number(a.userId));

    // 奖励明细（CampaignRewardRecord 契约）
    const records = allRows
      .slice()
      .sort((a, b) => (a.updateTime < b.updateTime ? 1 : -1))
      .map((row) => {
        const def = TASK_DEFS_BY_ID.get(row.taskId);
        const isClaimed = row.status === ChallengeClaimStatus.CLAIMED;
        return {
          id: row.id,
          campaign: 'challenge' as const,
          userId: row.userId,
          nickname: userById.get(row.userId)?.nickname ?? `用户${row.userId}`,
          source: def?.name ?? row.taskId,
          taskCategory: row.periodType,
          taskName: def?.name ?? row.taskId,
          amount: Number(row.reward),
          status: isClaimed ? ('claimed' as const) : ('unclaimed' as const),
          time: fmtTime(isClaimed ? row.claimedAt : row.updateTime),
          note:
            row.status === ChallengeClaimStatus.CLAIMABLE
              ? '已达标，等待用户手动领取'
              : row.status === ChallengeClaimStatus.EXPIRED
                ? '周期重置未领取，已过期作废'
                : null,
        };
      });

    return {
      campaign: {
        key: 'challenge',
        name: '交易进阶挑战',
        description: '周/月双周期交易与入金任务，阶梯奖励激励持续活跃',
        enabled,
        scope: '已完成新手启航任务的用户',
        budgetNote: `单用户每月累计上限 ${rewardPool} USD`,
        monthlyPool: rewardPool,
        rules: [
          '仅统计真实账户数据：累计入金按成功入金记录，盈利次数按平仓盈利订单笔数，交易次数按单笔投入≥5USD 的平仓订单',
          '每周一 00:00（UTC+8）重置本周任务，每月 1 日 00:00 重置本月任务，独立计算进度与奖励',
          '已达标但未点击领取的奖励，周期重置后直接过期作废，不可补领',
          '奖励以赠金形式发放，先进入待解锁赠金，可取金额（余额−冻结）达标后按 1:4 自动解锁，赠金不可出金',
        ],
      },
      tasks,
      participants,
      records,
    };
  }

  /**
   * 交易进阶挑战数据分析（活动数据 Tab，只读聚合）：
   * - summary：参与规模（全量/本周期）、发放金额（周/月/累计）、达标待领取、过期作废（笔数/金额/作废率）与领取率
   * - task_types：按任务类型（交易笔数/入金/盈利/品类交易额）聚合，看用户偏好与任务吸引力
   * - tasks：28 项任务逐项达成/领取/过期（指导任务门槛与奖励调优）
   * - weekly/monthly：按周期键聚合发放与作废趋势（跨周期对比，作废高=提醒/激励不足）
   * - top_users：累计领取 TOP 用户（核心活跃贡献者识别）
   */
  async getAdminAnalytics() {
    const [rewards, rewardPool] = await Promise.all([this.getTaskRewards(), this.getMonthlyPool()]);
    const users = await this.userRepository.find();
    const userById = new Map(users.map((user) => [user.id, user]));
    const allRows = await this.claimRepository.find();
    const week = this.weekPeriod();
    const month = this.monthPeriod();

    const round2 = (value: number) => Math.round(value * 100) / 100;
    const rate = (part: number, base: number) => (base > 0 ? Math.round((part / base) * 1000) / 10 : null);
    const isCurrentPeriod = (row: ChallengeTaskClaimEntity) =>
      (row.periodType === 'week' && row.periodKey === week.key) ||
      (row.periodType === 'month' && row.periodKey === month.key);

    const claimedRows = allRows.filter((row) => row.status === ChallengeClaimStatus.CLAIMED);
    const claimableRows = allRows.filter(
      (row) => row.status === ChallengeClaimStatus.CLAIMABLE && isCurrentPeriod(row),
    );
    const expiredRows = allRows.filter((row) => row.status === ChallengeClaimStatus.EXPIRED);
    const sumReward = (rows: ChallengeTaskClaimEntity[]) =>
      round2(rows.reduce((sum, row) => sum + Number(row.reward), 0));

    const participantsOf = (rows: ChallengeTaskClaimEntity[]) => new Set(rows.map((row) => row.userId)).size;
    const weekRows = allRows.filter((row) => row.periodType === 'week' && row.periodKey === week.key);
    const monthRows = allRows.filter((row) => row.periodType === 'month' && row.periodKey === month.key);
    const monthClaimedAmount = sumReward(claimedRows.filter((row) => row.periodType === 'month' && row.periodKey === month.key));
    const weekClaimedAmount = sumReward(claimedRows.filter((row) => row.periodType === 'week' && row.periodKey === week.key));

    // 任务类型聚合（交易笔数/入金/盈利/品类交易额）
    const METRIC_LABELS: Record<ChallengeMetric, string> = {
      tradeCount: '交易笔数任务',
      deposit: '累计入金任务',
      profit: '盈利次数任务',
      categoryVolume: '品类交易额任务',
    };
    const task_types = (Object.keys(METRIC_LABELS) as ChallengeMetric[]).map((metric) => {
      const rows = allRows.filter((row) => TASK_DEFS_BY_ID.get(row.taskId)?.metric === metric);
      return {
        metric,
        label: METRIC_LABELS[metric],
        achieved: rows.length,
        claimed: rows.filter((row) => row.status === ChallengeClaimStatus.CLAIMED).length,
        claimable: rows.filter((row) => row.status === ChallengeClaimStatus.CLAIMABLE && isCurrentPeriod(row)).length,
        expired: rows.filter((row) => row.status === ChallengeClaimStatus.EXPIRED).length,
        claimedAmount: sumReward(rows.filter((row) => row.status === ChallengeClaimStatus.CLAIMED)),
      };
    });

    // 28 项任务逐项统计（领取率 = 已领取 / 达成记录数，含过期）
    const tasks = CHALLENGE_TASKS.map((def) => {
      const rows = allRows.filter((row) => row.taskId === def.id);
      const claimed = rows.filter((row) => row.status === ChallengeClaimStatus.CLAIMED).length;
      return {
        id: def.id,
        periodType: def.periodType,
        name: def.name,
        target: def.target,
        reward: this.rewardOf(def, rewards),
        achieved: rows.length,
        claimed,
        claimable: rows.filter((row) => row.status === ChallengeClaimStatus.CLAIMABLE && isCurrentPeriod(row)).length,
        expired: rows.filter((row) => row.status === ChallengeClaimStatus.EXPIRED).length,
        claimRate: rate(claimed, rows.length),
        claimedAmount: sumReward(rows.filter((row) => row.status === ChallengeClaimStatus.CLAIMED)),
      };
    });

    // 周期趋势：week 按 periodKey、month 按 periodKey 聚合（时间正序）
    const periodSeries = (periodType: ChallengePeriodType) => {
      const keys = [...new Set(allRows.filter((row) => row.periodType === periodType).map((row) => row.periodKey))].sort();
      return keys.map((key) => {
        const rows = allRows.filter((row) => row.periodType === periodType && row.periodKey === key);
        const claimed = rows.filter((row) => row.status === ChallengeClaimStatus.CLAIMED);
        const expired = rows.filter((row) => row.status === ChallengeClaimStatus.EXPIRED);
        const current = periodType === 'week' ? week.key : month.key;
        return {
          periodKey: key,
          isCurrent: key === current,
          participants: participantsOf(rows),
          achieved: rows.length,
          claimedCount: claimed.length,
          claimedAmount: sumReward(claimed),
          expiredCount: expired.length,
          expiredAmount: sumReward(expired),
          claimRate: rate(claimed.length, claimed.length + expired.length),
        };
      });
    };
    const weekly = periodSeries('week').slice(-8);
    const monthly = periodSeries('month');

    // TOP 用户（按累计领取金额，最多 10）
    const byUser = new Map<number, ChallengeTaskClaimEntity[]>();
    for (const row of allRows) {
      byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);
    }
    const top_users = [...byUser.entries()]
      .map(([userId, rows]) => {
        const claimed = rows.filter((row) => row.status === ChallengeClaimStatus.CLAIMED);
        const expired = rows.filter((row) => row.status === ChallengeClaimStatus.EXPIRED);
        return {
          userId,
          nickname: userById.get(userId)?.nickname ?? `用户${userId}`,
          claimedCount: claimed.length,
          claimedAmount: sumReward(claimed),
          expiredCount: expired.length,
          expiredAmount: sumReward(expired),
        };
      })
      .sort((a, b) => b.claimedAmount - a.claimedAmount || b.claimedCount - a.claimedCount)
      .slice(0, 10);

    return {
      week_key: week.key,
      month_key: month.key,
      monthly_pool: rewardPool,
      summary: {
        total_participants: participantsOf(allRows),
        week_participants: participantsOf(weekRows),
        month_participants: participantsOf(monthRows),
        total_achieved: allRows.length,
        total_claimed_count: claimedRows.length,
        claimed_amount_total: sumReward(claimedRows),
        week_claimed_amount: weekClaimedAmount,
        month_claimed_amount: monthClaimedAmount,
        month_pending_amount: sumReward(claimableRows),
        month_pending_count: claimableRows.length,
        expired_count: expiredRows.length,
        expired_amount: sumReward(expiredRows),
        /** 作废率：过期作废记录 / 全部达成记录（高=用户忘记领取，提醒策略失效） */
        expire_rate: rate(expiredRows.length, allRows.length),
        /** 领取率：已领取 /（已领取 + 已过期作废） */
        claim_rate: rate(claimedRows.length, claimedRows.length + expiredRows.length),
        /** 人均奖励成本：本月已发放 / 本月参与用户 */
        avg_reward_cost: monthRows.length > 0 ? round2(monthClaimedAmount / Math.max(participantsOf(monthRows), 1)) : null,
      },
      task_types,
      tasks,
      weekly,
      monthly,
      top_users,
    };
  }
}

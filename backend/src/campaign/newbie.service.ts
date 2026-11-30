import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { NewbieTaskClaimEntity, NewbieClaimStatus } from './entities/newbie-task-claim.entity';
import { InteractionEventEntity, INTERACTION_EVENT_TYPES } from './entities/interaction-event.entity';
import { CampaignConfigEntity } from '../rebate/entities/campaign-config.entity';
import { taskNameI18nVars } from './task-name-i18n';
import { UserEntity } from '../user/entities/user.entity';
import { UserAccountEntity, AccountType } from '../user/entities/user-account.entity';
import { UserAccountOpenEntity } from '../user/entities/user-account-open.entity';
import {
  TradeOrderEntity,
  AccountType as OrderAccountType,
  OrderStatus,
  OrderResult,
} from '../user/entities/trade-order.entity';
import { DepositRecordEntity } from '../deposit/entities/deposit-record.entity';
import { BankCardEntity } from '../bank-card/entities/bank-card.entity';
import { ProductEntity } from '../cfd/entities/product.entity';
import { ExchangeRateEntity } from '../exchange-rate/entities/exchange-rate.entity';
import { BonusService } from '../user/services/bonus.service';
import { BonusSource } from '../user/entities/bonus-flow-record.entity';
import { NotificationService } from '../notification/notification.service';

/** 活动总奖励与周期（与 APP 端 NEWBIE_TOTAL_REWARD / NEWBIE_ACTIVITY_DAYS 对齐） */
export const NEWBIE_TOTAL_REWARD = 500;
export const NEWBIE_ACTIVITY_DAYS = 30;
/** VND 汇率回退值 */
const FALLBACK_VND_RATE = 25400;

export type NewbieCategory = 'account' | 'interaction' | 'demo' | 'deposit' | 'real';

/** 新手任务静态定义（与 APP 端 frontend/src/mock/newbieTaskData.ts NEWBIE_TASKS 一一对应） */
export interface NewbieTaskDef {
  id: string;
  category: NewbieCategory;
  name: string;
  reward: number;
  target: string;
}

export const NEWBIE_TASKS: NewbieTaskDef[] = [
  // —— 开户（5 项，合计 8.00）——
  { id: 'account-profile', category: 'account', name: '完善个人信息', reward: 1.0, target: '/account-open?step=personal' },
  { id: 'account-finance', category: 'account', name: '完善财务信息', reward: 1.0, target: '/account-open?step=employment' },
  { id: 'account-risk', category: 'account', name: '完善风险评估', reward: 1.0, target: '/account-open?step=suitability' },
  { id: 'account-identity', category: 'account', name: '完成身份验证', reward: 2.0, target: '/account-open?step=identity' },
  { id: 'account-address', category: 'account', name: '完成地址验证', reward: 3.0, target: '/account-open?step=address' },
  // —— 新手互动（4 项，合计 9.00，按真实行为校验：安装事件/分享事件/邀请注册记录/晒盈利单）——
  { id: 'interact-install', category: 'interaction', name: '添加桌面APP', reward: 1.0, target: '/install-app' },
  { id: 'interact-share', category: 'interaction', name: '对外分享APP', reward: 1.0, target: '/about-us' },
  { id: 'interact-invite', category: 'interaction', name: '对外邀请好友', reward: 5.0, target: '/community' },
  { id: 'interact-first-profit', category: 'interaction', name: '对外晒盈利订单', reward: 2.0, target: '/positions' },
  // —— 模拟交易（9 项，合计 13.00）——
  { id: 'demo-count-1', category: 'demo', name: '模拟交易1笔', reward: 1.0, target: '/trading' },
  { id: 'demo-count-10', category: 'demo', name: '模拟交易10笔', reward: 1.0, target: '/trading' },
  { id: 'demo-count-50', category: 'demo', name: '模拟交易50笔', reward: 1.0, target: '/trading' },
  { id: 'demo-profit-20', category: 'demo', name: '模拟交易盈利20笔', reward: 5.0, target: '/positions' },
  { id: 'demo-first-gold', category: 'demo', name: '模拟交易第一笔黄金', reward: 1.0, target: '/trading?code=XAUUSD' },
  { id: 'demo-first-index', category: 'demo', name: '模拟交易第一笔指数', reward: 1.0, target: '/trading?code=NAS100' },
  { id: 'demo-first-stock', category: 'demo', name: '模拟交易第一笔股票', reward: 1.0, target: '/trading?code=AAPL' },
  { id: 'demo-first-forex', category: 'demo', name: '模拟交易第一笔外汇', reward: 1.0, target: '/trading?code=EURUSD' },
  { id: 'demo-first-crypto', category: 'demo', name: '模拟交易第一笔加密货币', reward: 1.0, target: '/trading?code=BTCUSD' },
  // —— 入金（7 项，合计 270.00）——
  { id: 'deposit-bank', category: 'deposit', name: '添加银行账户', reward: 5.0, target: '/my-bank' },
  { id: 'deposit-first-50', category: 'deposit', name: '单笔入金50USD', reward: 10.0, target: '/deposit' },
  { id: 'deposit-first-100', category: 'deposit', name: '单笔入金100USD', reward: 20.0, target: '/deposit' },
  { id: 'deposit-first-500', category: 'deposit', name: '单笔入金500USD', reward: 55.0, target: '/deposit' },
  { id: 'deposit-first-1000', category: 'deposit', name: '单笔入金1000USD', reward: 100.0, target: '/deposit' },
  { id: 'deposit-total-200', category: 'deposit', name: '累计入金200USD', reward: 30.0, target: '/deposit' },
  { id: 'deposit-total-5000', category: 'deposit', name: '累计入金5000USD', reward: 50.0, target: '/deposit' },
  // —— 真实交易（12 项，合计 200.00）——
  { id: 'real-first-forex', category: 'real', name: '真实交易首次外汇≥5USD', reward: 5.0, target: '/trading?code=EURUSD' },
  { id: 'real-first-index', category: 'real', name: '真实交易首次指数≥5USD', reward: 5.0, target: '/trading?code=NAS100' },
  { id: 'real-first-commodity', category: 'real', name: '真实交易首次商品≥5USD', reward: 5.0, target: '/trading?code=XAUUSD' },
  { id: 'real-first-crypto', category: 'real', name: '真实交易首次加密货币≥5USD', reward: 5.0, target: '/trading?code=BTCUSD' },
  { id: 'real-first-stock', category: 'real', name: '真实交易首次股票≥5USD', reward: 5.0, target: '/trading?code=AAPL' },
  { id: 'real-profit-50', category: 'real', name: '真实交易单笔盈利50USD', reward: 5.0, target: '/positions' },
  { id: 'real-profit-100', category: 'real', name: '真实交易单笔盈利100USD', reward: 10.0, target: '/positions' },
  { id: 'real-profit-500', category: 'real', name: '真实交易单笔盈利500USD', reward: 50.0, target: '/positions' },
  { id: 'real-total-win-10', category: 'real', name: '真实交易累计盈利≥10笔', reward: 30.0, target: '/positions' },
  { id: 'real-total-win-50', category: 'real', name: '真实交易累计盈利≥50笔', reward: 20.0, target: '/positions' },
  { id: 'real-winrate-50', category: 'real', name: '近20笔交易胜率≥50%', reward: 10.0, target: '/positions' },
  { id: 'real-winrate-70', category: 'real', name: '近20笔交易胜率≥70%', reward: 50.0, target: '/positions' },
];

const TASK_DEFS_BY_ID = new Map(NEWBIE_TASKS.map((task) => [task.id, task]));

/** products.type → 品类键（与任务 id 中的品类词对齐） */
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

interface EvaluationResult {
  completed: Set<string>;
  lastRealTradeTime: Date | null;
}

@Injectable()
export class NewbieService {
  private readonly logger = new Logger(NewbieService.name);

  constructor(
    @InjectRepository(NewbieTaskClaimEntity)
    private readonly claimRepository: Repository<NewbieTaskClaimEntity>,
    @InjectRepository(CampaignConfigEntity)
    private readonly configRepository: Repository<CampaignConfigEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(UserAccountEntity)
    private readonly accountRepository: Repository<UserAccountEntity>,
    @InjectRepository(UserAccountOpenEntity)
    private readonly openRepository: Repository<UserAccountOpenEntity>,
    @InjectRepository(TradeOrderEntity)
    private readonly orderRepository: Repository<TradeOrderEntity>,
    @InjectRepository(DepositRecordEntity)
    private readonly depositRepository: Repository<DepositRecordEntity>,
    @InjectRepository(BankCardEntity)
    private readonly bankCardRepository: Repository<BankCardEntity>,
    @InjectRepository(ProductEntity)
    private readonly productRepository: Repository<ProductEntity>,
    @InjectRepository(ExchangeRateEntity)
    private readonly exchangeRateRepository: Repository<ExchangeRateEntity>,
    @InjectRepository(InteractionEventEntity)
    private readonly interactionEventRepository: Repository<InteractionEventEntity>,
    private readonly bonusService: BonusService,
    private readonly notificationService: NotificationService,
  ) {}

  // ── 互动行为上报 ──

  /**
   * 互动行为上报（新手互动任务真实校验依据），幂等落库：
   * - app_install / app_share / invite_share：直接记录（唯一键去重）
   * - profit_order_share：refId 必须是本人订单号（归属校验，不限定模拟/真实）；
   *   订单详情页点击「分享交易」按钮即上报，任务达成以点击记录为准
   */
  async reportInteraction(
    userId: number,
    eventType: string,
    refId?: string,
  ): Promise<{ recorded: boolean }> {
    if (!(INTERACTION_EVENT_TYPES as readonly string[]).includes(eventType)) {
      throw new BadRequestException('不支持的行为类型');
    }
    const normalizedRef = String(refId ?? '').trim();
    if (eventType === 'profit_order_share') {
      if (!normalizedRef) {
        throw new BadRequestException('缺少关联订单号');
      }
      const order = await this.orderRepository.findOne({
        where: { orderNo: normalizedRef, userId },
        select: ['id'],
      });
      if (!order) {
        throw new BadRequestException('订单不存在');
      }
    }
    try {
      await this.interactionEventRepository.insert({ userId, eventType, refId: normalizedRef });
      return { recorded: true };
    } catch {
      // 唯一键冲突：同一行为重复上报，幂等忽略
      return { recorded: false };
    }
  }

  // ── 配置 ──

  /** 活动启停（campaign_configs: campaignKey='newbie' / configKey='enabled'，缺省启用） */
  async isEnabled(): Promise<boolean> {
    const row = await this.configRepository.findOne({
      where: { campaignKey: 'newbie', configKey: 'enabled' },
    });
    return row ? Number(row.value) > 0 : true;
  }

  async setEnabled(enabled: boolean): Promise<void> {
    const row = await this.configRepository.findOne({
      where: { campaignKey: 'newbie', configKey: 'enabled' },
    });
    if (row) {
      row.value = enabled ? 1 : 0;
      await this.configRepository.save(row);
    } else {
      await this.configRepository.save(
        this.configRepository.create({ campaignKey: 'newbie', configKey: 'enabled', value: enabled ? 1 : 0 }),
      );
    }
    // 新手启航活动结束 → 向参与过新手计划的用户推送交易进阶挑战介绍（幂等，一人一次）
    if (!enabled) {
      void (async () => {
        try {
          const rows = await this.claimRepository.find();
          const userIds = [...new Set(rows.map((item) => item.userId))];
          for (const userId of userIds) {
            await this.pushChallengeIntro(userId);
          }
          this.logger.log(`新手启航活动结束，挑战介绍推送完成：${userIds.length} 人`);
        } catch (error) {
          this.logger.warn(`活动结束挑战介绍推送失败: ${error?.['message'] ?? error}`);
        }
      })();
    }
  }

  /** 任务奖励配置（campaignKey='newbie_tasks'，configKey=taskId 覆盖默认值） */
  async getTaskRewards(): Promise<Map<string, number>> {
    const rows = await this.configRepository.find({ where: { campaignKey: 'newbie_tasks' } });
    const map = new Map<string, number>();
    for (const row of rows) {
      if (TASK_DEFS_BY_ID.has(row.configKey)) map.set(row.configKey, Number(row.value));
    }
    return map;
  }

  async saveTaskReward(taskId: string, reward: number): Promise<number> {
    const def = TASK_DEFS_BY_ID.get(taskId);
    if (!def) {
      throw new NotFoundException('任务不存在');
    }
    const value = Number(reward);
    if (!Number.isFinite(value) || value < 0) {
      throw new BadRequestException('奖励金额必须 ≥ 0');
    }
    const row = await this.configRepository.findOne({
      where: { campaignKey: 'newbie_tasks', configKey: taskId },
    });
    if (row) {
      row.value = value;
      await this.configRepository.save(row);
    } else {
      await this.configRepository.save(
        this.configRepository.create({ campaignKey: 'newbie_tasks', configKey: taskId, value }),
      );
    }
    return value;
  }

  /** VND→USD 换算汇率（无配置回退 25400） */
  private async getVndRate(): Promise<number> {
    const vnd = await this.exchangeRateRepository.findOne({ where: { currencyCode: 'VND' } });
    return vnd ? Number(vnd.ratePerUsd) : FALLBACK_VND_RATE;
  }

  /** 记账币种金额 → USD */
  private toUsd(amount: number | string, currency: string, vndRate: number): number {
    const value = Number(amount);
    return currency === 'USD' ? value : value / vndRate;
  }

  // ── 任务达成评估 ──

  /**
   * 评估用户任务达成情况：
   * 开户任务取开户资料/审核状态；互动任务自报完成；
   * 模拟/真实交易任务取已平仓订单（金额按账户记账币种换算 USD）；
   * 入金任务取银行卡与成功入金记录。
   */
  async evaluate(userId: number): Promise<EvaluationResult> {
    const [open, accounts, bankCount, deposits, demoOrders, realOrders, vndRate] = await Promise.all([
      this.openRepository.findOne({ where: { userId } }),
      this.accountRepository.find({ where: { userId } }),
      this.bankCardRepository.count({ where: { userId } }),
      this.depositRepository.find({ where: { userId, status: 1 }, select: ['amount'] }),
      this.orderRepository.find({
        where: { userId, accountType: OrderAccountType.DEMO, status: OrderStatus.CLOSED },
        select: ['stockCode', 'result', 'profitLoss'],
      }),
      this.orderRepository.find({
        where: { userId, accountType: OrderAccountType.REAL, status: OrderStatus.CLOSED },
        order: { closeTime: 'DESC' },
      }),
      this.getVndRate(),
    ]);

    const currencyByType = new Map(accounts.map((account) => [account.accountType, account.currency ?? 'USD']));
    const realCurrency = currencyByType.get(AccountType.REAL) ?? 'USD';
    const demoCurrency = currencyByType.get(AccountType.DEMO) ?? 'USD';

    // 品类映射（stockCode → products.type → 品类键）
    const codes = new Set(
      [...demoOrders, ...realOrders].map((order) => order.stockCode).filter((code): code is string => Boolean(code)),
    );
    const categoryByCode = new Map<string, string>();
    if (codes.size) {
      const products = await this.productRepository.find({
        where: { code: In([...codes]) },
        select: ['code', 'type'],
      });
      for (const product of products) {
        const category = PRODUCT_TYPE_CATEGORY[product.type];
        if (category) categoryByCode.set(product.code, category);
      }
    }

    const completed = new Set<string>();

    // 开户任务
    if (open?.fullName?.trim()) completed.add('account-profile');
    if (open?.employmentStatus?.trim()) completed.add('account-finance');
    if (open?.investAnswers && Object.keys(open.investAnswers).length > 0) completed.add('account-risk');
    if (open?.kycStatus === 1) completed.add('account-identity');
    if (open?.addressStatus === 1) completed.add('account-address');

    // 互动任务：按真实行为校验（不再自报完成）
    // - interact-share：我的页分享 APP 分享卡任意分享动作（app_share）
    // - interact-invite：邀请好友页复制邀请链接 / 二维码入口分享窗内执行动作（invite_share）
    // - interact-first-profit：订单详情页点击「分享交易」按钮的记录（profit_order_share，不要求订单盈利）
    const interactionEvents = await this.interactionEventRepository.find({ where: { userId } });
    if (interactionEvents.some((event) => event.eventType === 'app_install')) completed.add('interact-install');
    if (interactionEvents.some((event) => event.eventType === 'app_share')) completed.add('interact-share');
    if (interactionEvents.some((event) => event.eventType === 'invite_share')) completed.add('interact-invite');
    if (interactionEvents.some((event) => event.eventType === 'profit_order_share')) completed.add('interact-first-profit');

    // 模拟交易任务
    const demoCount = demoOrders.length;
    if (demoCount >= 1) completed.add('demo-count-1');
    if (demoCount >= 10) completed.add('demo-count-10');
    if (demoCount >= 50) completed.add('demo-count-50');
    if (demoOrders.filter((order) => order.result === OrderResult.WIN).length >= 20) completed.add('demo-profit-20');
    const demoFirstCategory = new Set(
      demoOrders.map((order) => categoryByCode.get(order.stockCode ?? '')).filter(Boolean) as string[],
    );
    if (demoFirstCategory.has('commodity')) completed.add('demo-first-gold');
    if (demoFirstCategory.has('index')) completed.add('demo-first-index');
    if (demoFirstCategory.has('stock')) completed.add('demo-first-stock');
    if (demoFirstCategory.has('forex')) completed.add('demo-first-forex');
    if (demoFirstCategory.has('crypto')) completed.add('demo-first-crypto');

    // 入金任务（成功入金按真实账户记账币种换算 USD）
    const depositUsdList = deposits.map((deposit) => this.toUsd(deposit.amount, realCurrency, vndRate));
    const depositSum = depositUsdList.reduce((sum, value) => sum + value, 0);
    const depositMax = depositUsdList.reduce((max, value) => Math.max(max, value), 0);
    if (bankCount > 0) completed.add('deposit-bank');
    if (depositMax >= 50) completed.add('deposit-first-50');
    if (depositMax >= 100) completed.add('deposit-first-100');
    if (depositMax >= 500) completed.add('deposit-first-500');
    if (depositMax >= 1000) completed.add('deposit-first-1000');
    if (depositSum >= 200) completed.add('deposit-total-200');
    if (depositSum >= 5000) completed.add('deposit-total-5000');

    // 真实交易任务
    const realWinCount = realOrders.filter((order) => order.result === OrderResult.WIN).length;
    const last20 = realOrders.slice(0, 20);
    const last20Win = last20.filter((order) => order.result === OrderResult.WIN).length;
    const last20Rate = last20.length ? last20Win / last20.length : 0;
    const realFirstCategory = new Set<string>();
    for (const order of realOrders) {
      const category = categoryByCode.get(order.stockCode ?? '');
      if (category && this.toUsd(order.investmentAmount, realCurrency, vndRate) >= 5) {
        realFirstCategory.add(category);
      }
    }
    if (realFirstCategory.has('forex')) completed.add('real-first-forex');
    if (realFirstCategory.has('index')) completed.add('real-first-index');
    if (realFirstCategory.has('commodity')) completed.add('real-first-commodity');
    if (realFirstCategory.has('crypto')) completed.add('real-first-crypto');
    if (realFirstCategory.has('stock')) completed.add('real-first-stock');
    const maxProfitUsd = realOrders.reduce(
      (max, order) => Math.max(max, this.toUsd(order.profitLoss ?? 0, realCurrency, vndRate)),
      0,
    );
    if (maxProfitUsd >= 50) completed.add('real-profit-50');
    if (maxProfitUsd >= 100) completed.add('real-profit-100');
    if (maxProfitUsd >= 500) completed.add('real-profit-500');
    if (realWinCount >= 10) completed.add('real-total-win-10');
    if (realWinCount >= 50) completed.add('real-total-win-50');
    if (last20.length >= 20 && last20Rate >= 0.5) completed.add('real-winrate-50');
    if (last20.length >= 20 && last20Rate >= 0.7) completed.add('real-winrate-70');

    const lastRealTradeTime = realOrders.find((order) => order.closeTime)?.closeTime ?? null;
    return { completed, lastRealTradeTime };
  }

  /** 活动周期截止时间（注册起 30 天） */
  private expireOf(user: UserEntity): Date {
    const start = user.createTime ? new Date(user.createTime) : new Date();
    return new Date(start.getTime() + NEWBIE_ACTIVITY_DAYS * 24 * 3600 * 1000);
  }

  /**
   * 同步用户任务记录（评估 → 物化/过期），返回最新行列表：
   * - 已达成且无记录的任务物化 claimable 行（锁定当时奖励配置）
   * - 周期结束（注册起 30 天）未领取的 claimable 标记 expired
   */
  private async syncUserRecords(userId: number, user: UserEntity): Promise<NewbieTaskClaimEntity[]> {
    const rewards = await this.getTaskRewards();
    const expireAt = this.expireOf(user);
    let rows = await this.claimRepository.find({ where: { userId } });

    // 周期结束：未领取自动失效
    const now = Date.now();
    if (now > expireAt.getTime()) {
      const stale = rows.filter((row) => row.status === NewbieClaimStatus.CLAIMABLE);
      for (const row of stale) {
        row.status = NewbieClaimStatus.EXPIRED;
        await this.claimRepository.save(row);
      }
      if (stale.length) {
        rows = await this.claimRepository.find({ where: { userId } });
      }
      // 活动已结束：仅作废未领取记录，不再物化新达标任务（防止过期后经 claim 补领）
      return rows;
    }

    // 物化已达成但无记录的任务
    const { completed } = await this.evaluate(userId);
    // 互动任务真实校验：旧「自报完成」机制物化的 claimable 记录若已不满足真实条件，删除回落
    // （interact-* 现在只能由真实行为达成，无记录即视为未完成，删除与物化口径一致）
    const staleInteraction = rows.filter(
      (row) => row.taskId.startsWith('interact') && row.status === NewbieClaimStatus.CLAIMABLE && !completed.has(row.taskId),
    );
    for (const row of staleInteraction) {
      await this.claimRepository.delete(row.id);
    }
    if (staleInteraction.length) {
      rows = rows.filter((row) => !staleInteraction.includes(row));
    }
    const existingIds = new Set(rows.map((row) => row.taskId));
    const toCreate = NEWBIE_TASKS.filter((task) => completed.has(task.id) && !existingIds.has(task.id));
    const createdRows: NewbieTaskClaimEntity[] = [];
    for (const task of toCreate) {
      const created = await this.claimRepository.save(
        this.claimRepository.create({
          userId,
          taskId: task.id,
          status: NewbieClaimStatus.CLAIMABLE,
          reward: rewards.get(task.id) ?? task.reward,
        }),
      );
      rows.push(created);
      createdRows.push(created);
    }
    // N3：任务完成可领取推送（bizKey 幂等，每任务仅首次物化时推送）
    if (createdRows.length && (await this.isEnabled())) {
      void this.notifyTasksDone(userId, createdRows, rewards);
    }
    return rows;
  }

  /** N3：任务完成推送（受每日频控限制，多次完成仅推送前 2 条） */
  private async notifyTasksDone(
    userId: number,
    rows: NewbieTaskClaimEntity[],
    rewards: Map<string, number>,
  ): Promise<void> {
    try {
      const currency = await this.currencyOf(userId);
      for (const row of rows) {
        const def = TASK_DEFS_BY_ID.get(row.taskId);
        if (!def) continue;
        await this.notificationService.push({
          userIds: [userId],
          templateCode: 'newbie_task_done',
          vars: {
            taskName: def.name,
            rewardAmount: this.notificationService.formatUsd(Number(row.reward) || Number(rewards.get(row.taskId) ?? 0), currency),
          },
          // 任务名称按语言翻译（模板各语言文案插值对应语言的任务名，缺失语言回落英文/中文）
          varsI18n: taskNameI18nVars(def.name),
          bizKey: `newbie_task:${userId}:${row.taskId}`,
          relatedNo: `U${userId}`,
        });
      }
    } catch (pushError) {
      this.logger.warn(`新手任务推送失败: ${pushError?.['message'] ?? pushError}`);
    }
  }

  private async currencyOf(userId: number): Promise<string> {
    const account = await this.accountRepository.findOne({
      where: { userId, accountType: AccountType.REAL },
    });
    return account?.currency ?? 'VND';
  }

  // ── 用户侧运行时 ──

  /** APP 端新手任务运行时（任务状态 + 汇总） */
  async getRuntime(userId: number) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    const enabled = await this.isEnabled();
    const rewards = await this.getTaskRewards();
    const rows = enabled ? await this.syncUserRecords(userId, user) : await this.claimRepository.find({ where: { userId } });

    const rowByTask = new Map(rows.map((row) => [row.taskId, row]));
    const expireAt = this.expireOf(user);
    const claimedTotal = Math.round(
      rows.filter((row) => row.status === NewbieClaimStatus.CLAIMED).reduce((sum, row) => sum + Number(row.reward), 0) * 100,
    ) / 100;

    const tasks = NEWBIE_TASKS.map((task) => {
      const row = rowByTask.get(task.id);
      // expired 回退为 todo（不可领取）；已达成但活动停用时不物化新记录
      const status = row
        ? row.status === NewbieClaimStatus.CLAIMED
          ? 'claimed'
          : row.status === NewbieClaimStatus.CLAIMABLE && enabled
            ? 'claimable'
            : 'todo'
        : 'todo';
      return {
        id: task.id,
        category: task.category,
        reward: row && row.status !== NewbieClaimStatus.EXPIRED ? Number(row.reward) : rewards.get(task.id) ?? task.reward,
        status,
      };
    });

    return {
      enabled,
      tasks,
      claimedTotal,
      remainingReward: Math.max(0, Math.round((NEWBIE_TOTAL_REWARD - claimedTotal) * 100) / 100),
      totalReward: NEWBIE_TOTAL_REWARD,
      daysLeft: Math.max(0, Math.ceil((expireAt.getTime() - Date.now()) / (24 * 3600 * 1000))),
    };
  }

  /** APP 端领取任务奖励：达成校验 → 台账标记 → 赠金入账（活动发放，绕过 20% 上限） */
  async claim(userId: number, taskId: string) {
    const def = TASK_DEFS_BY_ID.get(taskId);
    if (!def) {
      throw new NotFoundException('任务不存在');
    }
    if (!(await this.isEnabled())) {
      throw new BadRequestException('活动未启用，暂无法领取');
    }
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    const rows = await this.syncUserRecords(userId, user);
    const row = rows.find((item) => item.taskId === taskId);
    if (!row) {
      throw new BadRequestException('任务尚未完成，暂不可领取');
    }
    if (row.status === NewbieClaimStatus.CLAIMED) {
      throw new BadRequestException('该任务奖励已领取');
    }
    if (row.status === NewbieClaimStatus.EXPIRED) {
      throw new BadRequestException('该任务奖励已过期作废');
    }

    row.status = NewbieClaimStatus.CLAIMED;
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
      remark: `新手启航计划：${def.name}`,
    });

    // N4：新手奖励到账推送（异步）
    void (async () => {
      try {
        const currency = await this.currencyOf(userId);
        await this.notificationService.push({
          userIds: [userId],
          templateCode: 'newbie_reward_claimed',
          vars: { rewardAmount: this.notificationService.formatUsd(amount, currency) },
          bizKey: `newbie_claimed:${row.id}`,
          relatedNo: `NB${row.id}`,
        });
      } catch (pushError) {
        this.logger.warn(`新手奖励到账推送失败: ${pushError?.['message'] ?? pushError}`);
      }
    })();

    // 新手启航全部任务完成 → 推送交易进阶挑战介绍（幂等，一人一次）
    void (async () => {
      try {
        const claimedCount = await this.claimRepository.count({
          where: { userId, status: NewbieClaimStatus.CLAIMED },
        });
        if (claimedCount >= NEWBIE_TASKS.length) {
          await this.pushChallengeIntro(userId);
        }
      } catch (introError) {
        this.logger.warn(`挑战介绍推送判定失败: ${introError?.['message'] ?? introError}`);
      }
    })();

    return { taskId, taskName: def.name, reward: amount, claimedTime: fmtTime(row.claimedAt) };
  }

  /** 交易进阶挑战介绍推送（bizKey 幂等：同一用户只推一次） */
  private async pushChallengeIntro(userId: number): Promise<void> {
    try {
      const poolRow = await this.configRepository.findOne({
        where: { campaignKey: 'challenge', configKey: 'monthly_pool' },
      });
      const pool = poolRow ? Number(poolRow.value) || 600 : 600;
      const currency = await this.currencyOf(userId);
      await this.notificationService.push({
        userIds: [userId],
        templateCode: 'challenge_intro',
        vars: { monthlyPool: this.notificationService.formatUsd(pool, currency) },
        bizKey: `challenge_intro:${userId}`,
      });
    } catch (error) {
      this.logger.warn(`交易进阶挑战介绍推送失败: ${error?.['message'] ?? error}`);
    }
  }

  // ── 管理端总览 ──

  /** 新手启航计划总览：campaign 配置 + 任务（含领取统计）+ 参与用户 + 奖励明细 */
  async getAdminOverview() {
    const enabled = await this.isEnabled();
    const rewards = await this.getTaskRewards();
    const vndRate = await this.getVndRate();

    // 全量用户同步（物化达成记录，管理端即可见待领取）
    const users = await this.userRepository.find();
    const rowsByUser = new Map<number, NewbieTaskClaimEntity[]>();
    if (enabled) {
      for (const user of users) {
        const rows = await this.syncUserRecords(user.id, user);
        if (rows.length) rowsByUser.set(user.id, rows);
      }
    } else {
      const allRows = await this.claimRepository.find();
      for (const row of allRows) {
        rowsByUser.set(row.userId, [...(rowsByUser.get(row.userId) ?? []), row]);
      }
    }

    // 任务配置 + 领取统计
    const allRows = await this.claimRepository.find();
    const tasks = NEWBIE_TASKS.map((task) => ({
      id: task.id,
      category: task.category,
      name: task.name,
      reward: rewards.get(task.id) ?? task.reward,
      claimedCount: allRows.filter((row) => row.taskId === task.id && row.status === NewbieClaimStatus.CLAIMED).length,
    }));

    // 参与用户（有任务记录即参与）
    const participants = [] as Array<Record<string, unknown>>;
    const userById = new Map(users.map((user) => [user.id, user]));
    const evaluationCache = new Map<number, EvaluationResult>();
    for (const [userId, rows] of rowsByUser.entries()) {
      const user = userById.get(userId);
      if (!user) continue;
      const account = await this.accountRepository.findOne({
        where: { userId, accountType: AccountType.REAL },
      });
      const currency = account?.currency ?? 'VND';
      const totalAssetsUsd = account
        ? Math.round(
            (this.toUsd(Number(account.balance) + Number(account.bonusUnlocked), currency, vndRate)) * 100,
          ) / 100
        : 0;
      const netDepositUsd = account
        ? Math.round(
            this.toUsd(Number(account.totalDeposit) - Number(account.totalWithdrawal), currency, vndRate) * 100,
          ) / 100
        : 0;
      // 累计客损（去除赠金，账户级勾稽）= 累计入金 − 累计出金 − 当前可取金额，与账户余额变动勾稽
      const customerLossUsd = account
        ? Math.round(
            this.toUsd(
              Number(account.totalDeposit) -
                Number(account.totalWithdrawal) -
                (Number(account.balance) - Number(account.frozenBalance)),
              currency,
              vndRate,
            ) * 100,
          ) / 100
        : 0;

      let evaluation = evaluationCache.get(userId);
      if (!evaluation) {
        evaluation = await this.evaluate(userId);
        evaluationCache.set(userId, evaluation);
      }
      const claimedRows = rows.filter((row) => row.status === NewbieClaimStatus.CLAIMED);
      const pendingRows = rows.filter((row) => row.status === NewbieClaimStatus.CLAIMABLE);
      const tasksDone = claimedRows.length;
      const lastActive = rows.reduce<Date | null>(
        (latest, row) => (!latest || row.updateTime > latest ? row.updateTime : latest),
        null,
      );

      participants.push({
        userId,
        nickname: user.nickname ?? `用户${userId}`,
        joinedTime: fmtTime(rows.reduce<Date | null>((earliest, row) => (!earliest || row.createTime < earliest ? row.createTime : earliest), null)),
        expireTime: fmtTime(this.expireOf(user)),
        tasksDone,
        tasksTotal: NEWBIE_TASKS.length,
        claimedReward: Math.round(claimedRows.reduce((sum, row) => sum + Number(row.reward), 0) * 100) / 100,
        pendingReward: Math.round(pendingRows.reduce((sum, row) => sum + Number(row.reward), 0) * 100) / 100,
        totalAssetsUsd,
        netDepositUsd,
        customerLossUsd,
        assetStatus: user.status === 0 ? 'frozen' : totalAssetsUsd <= 0 ? 'empty' : 'normal',
        lastTradeTime: evaluation.lastRealTradeTime ? fmtTime(evaluation.lastRealTradeTime) : null,
        lastLoginTime: null as string | null,
        status: tasksDone >= NEWBIE_TASKS.length ? 'completed' : 'ongoing',
        lastActive: fmtTime(lastActive),
      });
    }
    participants.sort((a, b) => Number(b.userId) - Number(a.userId));

    // 奖励明细（CampaignRewardRecord 契约）
    const records = allRows
      .slice()
      .sort((a, b) => (a.updateTime < b.updateTime ? 1 : -1))
      .map((row) => {
        const def = TASK_DEFS_BY_ID.get(row.taskId);
        const isClaimed = row.status === NewbieClaimStatus.CLAIMED;
        return {
          id: row.id,
          campaign: 'newbie' as const,
          userId: row.userId,
          nickname: userById.get(row.userId)?.nickname ?? `用户${row.userId}`,
          source: def?.name ?? row.taskId,
          taskCategory: def?.category ?? null,
          taskName: def?.name ?? row.taskId,
          amount: Number(row.reward),
          status: isClaimed ? ('claimed' as const) : ('unclaimed' as const),
          time: fmtTime(isClaimed ? row.claimedAt : row.updateTime),
          note:
            row.status === NewbieClaimStatus.CLAIMABLE
              ? '已达成，等待用户手动领取'
              : row.status === NewbieClaimStatus.EXPIRED
                ? '活动周期结束未领取，已过期作废'
                : null,
        };
      });

    return {
      campaign: {
        key: 'newbie',
        name: '新手启航计划',
        description: '开户/互动/模拟/入金/真实交易五大类任务，解锁 500 USD 增金',
        enabled,
        scope: '全部注册用户',
        budgetNote: '单用户累计上限 500 USD',
        rules: [
          '单笔入金仅可满足一个新手门槛，累计入金可满足多个',
          '达标后资格永久保留，后续胜率下降不影响已获取资格',
          '有效交易口径：计入平局、赠金出资、混合出资',
          '奖励以赠金形式发放，计入已解锁赠金，不可出金',
        ],
      },
      tasks,
      participants,
      records,
    };
  }

  // ── 管理端活动数据分析 ──

  /**
   * 活动数据分析（活动数据 Tab，只读聚合，不做任务同步）：
   * - summary：参与规模/参与率/全勤/人均任务/奖励成本与 ROI（参与者净入金 ÷ 已发放奖励）
   * - funnel：参与者中 KYC/入金/真实交易转化（user_lifecycle_ds 口径）
   * - task_stats：逐任务达成/领取/过期与领取率（指导任务难度与奖励定价调优）
   * - category_stats：五大类汇总；daily：参与与领取日趋势；country_breakdown：参与者国别分布
   */
  async getAdminAnalytics() {
    // 汇总：参与规模与奖励台账
    const totalsRows = await this.claimRepository.query(
      `SELECT
        COUNT(DISTINCT user_id) AS participants,
        SUM(status = 'claimed') AS claimed_tasks,
        SUM(status = 'claimable') AS claimable_tasks,
        SUM(status = 'expired') AS expired_tasks,
        COALESCE(SUM(CASE WHEN status = 'claimed' THEN reward END), 0) AS claimed_amount,
        COALESCE(SUM(CASE WHEN status = 'claimable' THEN reward END), 0) AS claimable_amount,
        COALESCE(SUM(CASE WHEN status = 'expired' THEN reward END), 0) AS expired_amount
       FROM newbie_task_claims`,
    );
    const t = totalsRows?.[0] ?? {};
    const num = (v: unknown) => Number(v) || 0;
    const participants = num(t.participants);

    // 注册总数 → 参与率；逐用户完成任务数 → 全勤/人均
    const [registeredRows, perUserRows] = await Promise.all([
      this.userRepository.query(`SELECT COUNT(*) AS total FROM users`),
      this.claimRepository.query(
        `SELECT user_id,
          SUM(status = 'claimed') AS claimed_cnt,
          COUNT(*) AS reached_cnt
         FROM newbie_task_claims
         GROUP BY user_id`,
      ),
    ]);
    const registeredTotal = num(registeredRows?.[0]?.total);
    const perUser = perUserRows.map((row: Record<string, unknown>) => ({
      userId: Number(row.user_id),
      claimedCnt: num(row.claimed_cnt),
      reachedCnt: num(row.reached_cnt),
    }));
    const fullAttendance = perUser.filter((row) => row.claimedCnt >= NEWBIE_TASKS.length).length;
    const avgTasksDone = perUser.length
      ? Math.round((perUser.reduce((sum, row) => sum + row.claimedCnt, 0) / perUser.length) * 10) / 10
      : 0;
    const avgTasksReached = perUser.length
      ? Math.round((perUser.reduce((sum, row) => sum + row.reachedCnt, 0) / perUser.length) * 10) / 10
      : 0;

    const claimedAmount = Math.round(num(t.claimed_amount) * 100) / 100;
    const claimableAmount = Math.round(num(t.claimable_amount) * 100) / 100;
    const expiredAmount = Math.round(num(t.expired_amount) * 100) / 100;

    // 参与者真实账户净入金合计（记账币种换算 USD）
    const accountRows = await this.accountRepository.query(
      `SELECT user_id, currency, total_deposit, total_withdrawal
       FROM user_accounts
       WHERE account_type = 'real'
         AND user_id IN (SELECT DISTINCT user_id FROM newbie_task_claims)`,
    );
    const vndRate = await this.getVndRate();
    const netDepositTotal = Math.round(
      accountRows.reduce(
        (sum: number, row: Record<string, unknown>) =>
          sum + (this.toUsd(num(row.total_deposit) - num(row.total_withdrawal), String(row.currency ?? 'USD'), vndRate)),
        0,
      ) * 100,
    ) / 100;

    // 参与者转化漏斗（生命周期快照口径）
    const funnelRows = await this.claimRepository.query(
      `SELECT
        COUNT(DISTINCT c.user_id) AS participants,
        COUNT(DISTINCT CASE WHEN l.kyc_passed_at IS NOT NULL THEN c.user_id END) AS kyc_passed,
        COUNT(DISTINCT CASE WHEN l.first_deposit_at IS NOT NULL THEN c.user_id END) AS deposited,
        COUNT(DISTINCT CASE WHEN l.first_real_trade_at IS NOT NULL THEN c.user_id END) AS real_traded
       FROM (SELECT DISTINCT user_id FROM newbie_task_claims) c
       LEFT JOIN user_lifecycle_ds l ON l.user_id = c.user_id`,
    );
    const f = funnelRows?.[0] ?? {};
    const rate = (part: number, base: number) =>
      base > 0 ? Math.round((part / base) * 1000) / 10 : null;

    // 逐任务达成/领取统计，合并静态定义与奖励配置
    const [taskStatRows, rewards] = await Promise.all([
      this.claimRepository.query(
        `SELECT task_id,
          COUNT(*) AS reached,
          SUM(status = 'claimed') AS claimed,
          SUM(status = 'claimable') AS claimable,
          SUM(status = 'expired') AS expired
         FROM newbie_task_claims
         GROUP BY task_id`,
      ),
      this.getTaskRewards(),
    ]);
    const statByTask = new Map<string, Record<string, unknown>>(
      taskStatRows.map((row: Record<string, unknown>) => [String(row.task_id), row]),
    );
    const taskStats = NEWBIE_TASKS.map((task) => {
      const stat = statByTask.get(task.id);
      const reached = num(stat?.reached);
      const claimed = num(stat?.claimed);
      return {
        id: task.id,
        category: task.category,
        name: task.name,
        reward: rewards.get(task.id) ?? task.reward,
        reached,
        claimed,
        claimable: num(stat?.claimable),
        expired: num(stat?.expired),
        /** 达成率：达成人数 / 参与人数（%） */
        reach_rate: rate(reached, participants),
        /** 领取率：已领取 / 达成（%）——反映「达标未领取」流失 */
        claim_rate: rate(claimed, reached),
      };
    });

    // 五大类汇总
    const categoryStats = (['account', 'interaction', 'demo', 'deposit', 'real'] as NewbieCategory[]).map((category) => {
      const rows = taskStats.filter((task) => task.category === category);
      const reached = rows.reduce((sum, row) => sum + row.reached, 0);
      const claimed = rows.reduce((sum, row) => sum + row.claimed, 0);
      return {
        category,
        reached,
        claimed,
        claimable: rows.reduce((sum, row) => sum + row.claimable, 0),
        expired: rows.reduce((sum, row) => sum + row.expired, 0),
        claimed_amount: Math.round(rows.reduce((sum, row) => sum + row.claimed * row.reward, 0) * 100) / 100,
        reach_rate: rate(reached, participants * rows.length),
        claim_rate: rate(claimed, reached),
      };
    });

    // 日趋势：新增参与用户（首条任务记录日）+ 奖励领取（笔数/金额）
    const [dailyJoinRows, dailyClaimRows] = await Promise.all([
      this.claimRepository.query(
        `SELECT DATE_FORMAT(t.first_seen, '%Y-%m-%d') AS day, COUNT(*) AS new_users
         FROM (SELECT user_id, MIN(create_time) AS first_seen FROM newbie_task_claims GROUP BY user_id) t
         GROUP BY day ORDER BY day ASC`,
      ),
      this.claimRepository.query(
        `SELECT DATE_FORMAT(claimed_at, '%Y-%m-%d') AS day,
          COUNT(*) AS claims,
          COALESCE(SUM(reward), 0) AS amount
         FROM newbie_task_claims
         WHERE status = 'claimed' AND claimed_at IS NOT NULL
         GROUP BY day ORDER BY day ASC`,
      ),
    ]);
    const dayMap = new Map<string, { day: string; new_participants: number; claims: number; claim_amount: number }>();
    for (const row of dailyJoinRows) {
      dayMap.set(String(row.day), { day: String(row.day), new_participants: num(row.new_users), claims: 0, claim_amount: 0 });
    }
    for (const row of dailyClaimRows) {
      const day = String(row.day);
      const item = dayMap.get(day) ?? { day, new_participants: 0, claims: 0, claim_amount: 0 };
      item.claims = num(row.claims);
      item.claim_amount = Math.round(num(row.amount) * 100) / 100;
      dayMap.set(day, item);
    }
    const daily = [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day));

    // 参与者国别分布（开户国家口径）
    const countryRows = await this.claimRepository.query(
      `SELECT COALESCE(o.country, '未知') AS country, COUNT(DISTINCT c.user_id) AS participants
       FROM (SELECT DISTINCT user_id FROM newbie_task_claims) c
       LEFT JOIN user_account_open o ON o.userId = c.user_id
       GROUP BY country
       ORDER BY participants DESC
       LIMIT 20`,
    );

    return {
      summary: {
        participants,
        registered_total: registeredTotal,
        /** 参与率：参与用户 / 全部注册用户（%） */
        participate_rate: rate(participants, registeredTotal),
        full_attendance: fullAttendance,
        avg_tasks_done: avgTasksDone,
        avg_tasks_reached: avgTasksReached,
        avg_reward_per_user: participants > 0 ? Math.round((claimedAmount / participants) * 100) / 100 : null,
        claimed_amount: claimedAmount,
        claimable_amount: claimableAmount,
        expired_amount: expiredAmount,
        /** 活动预算消耗率：已发放 / 单用户上限 500（按人头上限口径参考） */
        budget_used_rate: rate(claimedAmount, participants * NEWBIE_TOTAL_REWARD),
        net_deposit_total: netDepositTotal,
        /** ROI：参与者净入金 ÷ 已发放奖励（>1 表示活动带来的净入金超过奖励成本） */
        roi: claimedAmount > 0 ? Math.round((netDepositTotal / claimedAmount) * 100) / 100 : null,
      },
      funnel: {
        participants: num(f.participants),
        kyc_passed: num(f.kyc_passed),
        deposited: num(f.deposited),
        real_traded: num(f.real_traded),
        kyc_rate: rate(num(f.kyc_passed), num(f.participants)),
        deposit_rate: rate(num(f.deposited), num(f.participants)),
        real_trade_rate: rate(num(f.real_traded), num(f.participants)),
      },
      task_stats: taskStats,
      category_stats: categoryStats,
      daily,
      country_breakdown: countryRows.map((row: Record<string, unknown>) => ({
        country: String(row.country ?? '未知') || '未知',
        participants: num(row.participants),
      })),
    };
  }
}

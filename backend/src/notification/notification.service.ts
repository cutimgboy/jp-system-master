import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { PushTemplateEntity } from './entities/push-template.entity';
import { PushRecordEntity } from './entities/push-record.entity';
import { UserMessageEntity } from './entities/user-message.entity';
import { UserEntity } from '../user/entities/user.entity';
import { isAppLanguage, normalizeUserLanguage } from '../common/app-languages';
import { UserAccountEntity, AccountType } from '../user/entities/user-account.entity';
import { UserAccountOpenEntity } from '../user/entities/user-account-open.entity';
import { CountryConfigEntity } from '../country-config/entities/country-config.entity';
import { TradeOrderEntity, AccountType as OrderAccountType, OrderStatus, OrderResult, TradeType } from '../user/entities/trade-order.entity';
import { ExchangeRateEntity } from '../exchange-rate/entities/exchange-rate.entity';
import { DepositRecordEntity } from '../deposit/entities/deposit-record.entity';
import { InviteRewardClaimEntity } from '../rebate/entities/invite-reward-claim.entity';
import { CampaignConfigEntity } from '../rebate/entities/campaign-config.entity';
import { PUSH_TEMPLATE_SEEDS, TEMPLATE_MESSAGE_TYPE } from './notification-templates';
import { resolveWebJumpPage } from './notification-jump';

/** 邀请档位达成条件（与 rebate.service LEVEL_CONDITIONS 对齐；本地副本以避免与 rebate 模块形成文件级循环依赖） */
const INVITE_LEVEL_CONDITIONS: Record<number, { deposit: number; trades: number }> = {
  1: { deposit: 50, trades: 5 },
  2: { deposit: 200, trades: 30 },
  3: { deposit: 500, trades: 100 },
};

/** 多语言回退链：用户语言 → en（兜底语言）→ vi → zh-CN → 首个可用 */
const LANGUAGE_FALLBACK = ['en', 'vi', 'zh-CN'];

/** 邀请档位默认奖励（与 rebate.service DEFAULT_LEVEL_REWARDS 对齐，campaign_configs 'invite_levels' 可覆盖） */
const DEFAULT_LEVEL_REWARDS: Record<number, number> = { 1: 5, 2: 25, 3: 80 };

export interface PushParams {
  userIds: number[];
  templateCode: string;
  /** 文案变量（值为已格式化字符串/数字） */
  vars?: Record<string, string | number>;
  /** 按语言覆盖的文案变量（如任务名称多语言）：渲染各语言文案时合并到 vars 之上 */
  varsI18n?: Record<string, Record<string, string | number>> | null;
  /** 跳转参数（与模板固定参数合并） */
  jumpParams?: Record<string, unknown>;
  /** 业务幂等键：同一用户同一 bizKey 只发送一次 */
  bizKey?: string;
  /** 关联业务单号（追溯用） */
  relatedNo?: string;
  /** 触发方式 */
  triggerType?: 'auto' | 'test' | 'broadcast';
  /** 跳转页覆盖（默认用模板配置） */
  jumpPage?: string;
}

/** 运营群发人群定义：type + 可选参数（country / userIds） */
export interface BroadcastAudience {
  type: 'all' | 'demo' | 'deposited' | 'real_traders' | 'country' | 'custom';
  /** type=country 时：国家/地区（取自开户资料 user_account_open.country） */
  country?: string;
  /** type=custom 时：指定用户 ID 列表（发送前会过滤 status=1） */
  userIds?: number[];
}

export interface BroadcastParams {
  templateCode: string;
  vars?: Record<string, string | number>;
  language?: string;
  /** 旧版注册时间筛选（保留兼容，新控制器不再传入） */
  registeredAfter?: string;
  registeredBefore?: string;
  /** 人群圈选（传入时优先生效） */
  audience?: BroadcastAudience;
}

/**
 * 系统推送服务：
 * 业务节点 → push() → 模板多语言渲染 → 站内信（user_messages，必达）+ 推送记录（push_records）
 * 全程异步容错：任何失败只记日志/记录状态，不阻塞业务事务。
 * 推送通道本期为模拟实现（见 PushChannel 占位），站内信保证必达。
 */
@Injectable()
export class NotificationService implements OnModuleInit {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectRepository(PushTemplateEntity)
    private readonly templateRepository: Repository<PushTemplateEntity>,
    @InjectRepository(PushRecordEntity)
    private readonly recordRepository: Repository<PushRecordEntity>,
    @InjectRepository(UserMessageEntity)
    private readonly messageRepository: Repository<UserMessageEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(UserAccountEntity)
    private readonly accountRepository: Repository<UserAccountEntity>,
    @InjectRepository(UserAccountOpenEntity)
    private readonly accountOpenRepository: Repository<UserAccountOpenEntity>,
    @InjectRepository(TradeOrderEntity)
    private readonly orderRepository: Repository<TradeOrderEntity>,
    @InjectRepository(ExchangeRateEntity)
    private readonly exchangeRateRepository: Repository<ExchangeRateEntity>,
    @InjectRepository(DepositRecordEntity)
    private readonly depositRepository: Repository<DepositRecordEntity>,
    @InjectRepository(InviteRewardClaimEntity)
    private readonly inviteClaimRepository: Repository<InviteRewardClaimEntity>,
    @InjectRepository(CampaignConfigEntity)
    private readonly campaignConfigRepository: Repository<CampaignConfigEntity>,
    @InjectRepository(CountryConfigEntity)
    private readonly countryConfigRepository: Repository<CountryConfigEntity>,
  ) {}

  onModuleInit(): void {
    void this.seedTemplates();
  }

  /** 模板种子：缺则插入（多实例启动幂等） */
  async seedTemplates(): Promise<void> {
    try {
      const existing = await this.templateRepository.find();
      const existingCodes = new Set(existing.map((row) => row.templateCode));
      const toCreate = PUSH_TEMPLATE_SEEDS.filter((def) => !existingCodes.has(def.templateCode));
      for (const def of toCreate) {
        await this.templateRepository.save(
          this.templateRepository.create({
            templateCode: def.templateCode,
            sceneGroup: def.sceneGroup,
            nameCn: def.nameCn,
            nameVi: def.nameVi,
            titleI18n: JSON.stringify(def.titleI18n),
            bodyI18n: JSON.stringify(def.bodyI18n),
            jumpPage: def.jumpPage,
            jumpParams: null,
            variables: JSON.stringify(def.variables),
            channelSwitch: '{"push":true,"inbox":true}',
            isEnabled: 1,
            freqPerDay: def.freqPerDay,
          }),
        );
      }
      if (toCreate.length) {
        this.logger.log(`推送模板种子完成：新增 ${toCreate.length} 个模板`);
      }
      await this.backfillTemplateLanguages(existing);
    } catch (error) {
      this.logger.error(`推送模板种子失败: ${error?.['message'] ?? error}`);
    }
  }

  /**
   * 存量模板语言回填：仅补齐缺失语言的 key（如新增「ar」），不覆盖运营在后台改过的既有文案。
   * 解决「种子只插新增模板」导致老库拿不到新增语种的问题。
   */
  private async backfillTemplateLanguages(existing: PushTemplateEntity[]): Promise<void> {
    const seedMap = new Map(PUSH_TEMPLATE_SEEDS.map((def) => [def.templateCode, def]));
    let patched = 0;
    for (const row of existing) {
      const def = seedMap.get(row.templateCode);
      if (!def) continue;
      const mergeLang = (raw: string | null, seedI18n: Record<string, string>) => {
        let parsed: Record<string, string> = {};
        try {
          parsed = raw ? JSON.parse(raw) : {};
        } catch {
          parsed = {};
        }
        let changed = false;
        for (const [lang, text] of Object.entries(seedI18n)) {
          if (text && !parsed[lang]) {
            parsed[lang] = text;
            changed = true;
          }
        }
        return { changed, value: changed ? JSON.stringify(parsed) : (raw ?? '') };
      };
      const title = mergeLang(row.titleI18n, def.titleI18n);
      const body = mergeLang(row.bodyI18n, def.bodyI18n);
      if (title.changed || body.changed) {
        const patch: { titleI18n?: string; bodyI18n?: string } = {};
        if (title.changed) patch.titleI18n = title.value;
        if (body.changed) patch.bodyI18n = body.value;
        await this.templateRepository.update(row.id, patch);
        patched += 1;
      }
    }
    if (patched) {
      this.logger.log(`推送模板语言回填完成：更新 ${patched} 个模板`);
    }
  }

  // ── 核心发送 ──

  /**
   * 推送主入口（调用方以 `void this.notification.push(...)` 异步触发，不阻塞业务）
   * 返回实际发送条数
   */
  async push(params: PushParams): Promise<number> {
    try {
      if (this.rateCache.size === 0) await this.loadRates();
      const template = await this.templateRepository.findOne({ where: { templateCode: params.templateCode } });
      if (!template || !template.isEnabled) return 0;
      if (!params.userIds?.length) return 0;

      // 去重：bizKey 幂等
      let blockedUserIds = new Set<number>();
      if (params.bizKey) {
        const existing = await this.recordRepository.find({
          where: { bizKey: params.bizKey, userId: In(params.userIds) },
        });
        blockedUserIds = new Set(existing.map((row) => row.userId));
      }

      const targetIds = params.userIds.filter((id) => !blockedUserIds.has(id));
      if (!targetIds.length) return 0;

      const users = await this.userRepository.find({ where: { id: In(targetIds) } });
      const userById = new Map(users.map((user) => [user.id, user]));

      // 频控：同一用户同一模板当日发送条数（auto 触发才限）
      let dailyCounts = new Map<number, number>();
      if ((params.triggerType ?? 'auto') === 'auto' && template.freqPerDay > 0) {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const rows = await this.recordRepository
          .createQueryBuilder('r')
          .select('r.userId', 'userId')
          .addSelect('COUNT(*)', 'cnt')
          .where('r.templateCode = :code', { code: template.templateCode })
          .andWhere('r.userId IN (:...ids)', { ids: targetIds })
          .andWhere('r.createTime >= :start', { start: startOfDay })
          .groupBy('r.userId')
          .getRawMany<{ userId: string; cnt: string }>();
        dailyCounts = new Map(rows.map((row) => [Number(row.userId), Number(row.cnt)]));
      }

      const jumpParamsJson = this.mergeJumpParams(template.jumpParams, params.jumpParams);
      const messageType = TEMPLATE_MESSAGE_TYPE[template.templateCode] ?? 'info';
      // 多语言快照：模板各语言文案先渲染变量（含按语言覆盖的 varsI18n），站内信按快照存多语言（APP 消息中心按用户当前语言选取）
      const titleI18nSnapshot = this.renderI18nSnapshot(template.titleI18n, params.vars, params.varsI18n);
      const contentI18nSnapshot = this.renderI18nSnapshot(template.bodyI18n, params.vars, params.varsI18n);
      let sent = 0;

      for (const userId of targetIds) {
        const count = dailyCounts.get(userId) ?? 0;
        if ((params.triggerType ?? 'auto') === 'auto' && template.freqPerDay > 0 && count >= template.freqPerDay) {
          continue;
        }
        const user = userById.get(userId);
        const language = this.pickLanguage(user?.language);
        let title = '';
        let body = '';
        try {
          const langVars = { ...params.vars, ...(params.varsI18n?.[language] ?? {}) };
          title = this.render(this.pickI18n(this.safeParse(template.titleI18n), language), langVars);
          body = this.render(this.pickI18n(this.safeParse(template.bodyI18n), language), langVars);
        } catch (renderError) {
          this.logger.error(`推送渲染失败(${template.templateCode}): ${renderError?.['message'] ?? renderError}`);
          continue;
        }

        try {
          // 推送记录（先落库取 id，站内信通过 recordId 关联，用户已读时回写 read_at）
          const record = await this.recordRepository.save(
            this.recordRepository.create({
              userId,
              templateCode: template.templateCode,
              sceneGroup: template.sceneGroup,
              title,
              body,
              language,
              jumpPage: params.jumpPage || template.jumpPage,
              jumpParams: jumpParamsJson,
              bizKey: params.bizKey ?? null,
              triggerType: params.triggerType ?? 'auto',
              relatedNo: params.relatedNo ?? null,
              status: 'sent',
            }),
          );
          // 站内信（必达）
          await this.messageRepository.save(
            this.messageRepository.create({
              userId,
              templateCode: template.templateCode,
              recordId: record.id,
              title,
              content: body,
              titleI18n: titleI18nSnapshot,
              contentI18n: contentI18nSnapshot,
              jumpPage: params.jumpPage || template.jumpPage,
              jumpPageWeb: resolveWebJumpPage(template.jumpPageWeb, params.jumpPage || template.jumpPage),
              jumpParams: jumpParamsJson,
              type: messageType,
              isRead: 0,
            }),
          );
          // 推送通道（本期模拟：输出日志；接入 FCM/APNs 时在此分发）
          this.mockPushChannel(userId, title, body, params.jumpPage || template.jumpPage, jumpParamsJson);
          sent += 1;
        } catch (sendError) {
          // 唯一键冲突（bizKey 重复）等：静默跳过；其他错误落失败记录
          const messageText = sendError?.['message'] ?? String(sendError);
          if (!String(messageText).includes('Duplicate entry')) {
            this.logger.error(`推送发送失败(${template.templateCode}/用户${userId}): ${messageText}`);
            try {
              await this.recordRepository.save(
                this.recordRepository.create({
                  userId,
                  templateCode: template.templateCode,
                  sceneGroup: template.sceneGroup,
                  title,
                  body,
                  language,
                  jumpPage: params.jumpPage || template.jumpPage,
                  jumpParams: jumpParamsJson,
                  bizKey: null,
                  triggerType: params.triggerType ?? 'auto',
                  relatedNo: params.relatedNo ?? null,
                  status: 'failed',
                  failReason: messageText.slice(0, 480),
                }),
              );
            } catch {
              // 忽略
            }
          }
        }
      }
      if (sent > 0) {
        this.logger.log(`推送完成: ${template.templateCode} → ${sent}/${targetIds.length} 人`);
      }
      return sent;
    } catch (error) {
      this.logger.error(`推送异常(${params.templateCode}): ${error?.['message'] ?? error}`);
      return 0;
    }
  }

  /**
   * 人工单发站内信（admin 用户详情-发送站内信）：
   * 不走模板渲染，title/content 原样下发，push_records + user_messages 各落一条（未读，APP 消息中心必达）。
   */
  async sendDirectMessage(params: {
    userId: number;
    title: string;
    content: string;
    jumpPage?: string;
    jumpPageWeb?: string | null;
    jumpParams?: Record<string, unknown> | null;
  }): Promise<{ recordId: number; messageId: number }> {
    const user = await this.userRepository.findOne({ where: { id: params.userId } });
    const language = user?.language || this.pickLanguage(user?.language);
    const jumpPage = params.jumpPage || 'home';
    const record = await this.recordRepository.save(
      this.recordRepository.create({
        userId: params.userId,
        templateCode: 'direct_manual',
        sceneGroup: 'manual',
        title: params.title,
        body: params.content,
        language,
        jumpPage,
        jumpParams: params.jumpParams && Object.keys(params.jumpParams).length ? JSON.stringify(params.jumpParams) : null,
        bizKey: null,
        triggerType: 'manual',
        relatedNo: null,
        status: 'sent',
      }),
    );
    const message = await this.messageRepository.save(
      this.messageRepository.create({
        userId: params.userId,
        templateCode: 'direct_manual',
        recordId: record.id,
        title: params.title,
        content: params.content,
        // 人工单发只有单语文案：快照记录发送语言，APP 按当前语言选取（无匹配时回落该条快照）
        titleI18n: JSON.stringify({ [normalizeUserLanguage(language)]: params.title }),
        contentI18n: JSON.stringify({ [normalizeUserLanguage(language)]: params.content }),
        jumpPage,
        jumpPageWeb:
          params.jumpPageWeb !== undefined && params.jumpPageWeb !== null
            ? params.jumpPageWeb || null
            : resolveWebJumpPage(null, jumpPage),
        jumpParams: null,
        type: 'info',
        isRead: 0,
      }),
    );
    this.mockPushChannel(params.userId, params.title, params.content, jumpPage, null);
    return { recordId: record.id, messageId: message.id };
  }

  /**
   * 运营群发：按人群圈选发送（audience 优先；未传 audience 时回退旧版注册时间/语言筛选）
   * language 传 'all' 或空 = 按用户各自语言发送
   */
  async broadcast(params: BroadcastParams): Promise<number> {
    let userIds: number[];
    if (params.audience) {
      userIds = await this.resolveAudienceIds(params.audience, params.language);
    } else {
      const qb = this.userRepository
        .createQueryBuilder('u')
        .select('u.id', 'id')
        .where('u.status = 1');
      if (params.language && params.language !== 'all') qb.andWhere('u.language = :language', { language: params.language });
      if (params.registeredAfter) qb.andWhere('u.createTime >= :after', { after: params.registeredAfter });
      if (params.registeredBefore) qb.andWhere('u.createTime <= :before', { before: params.registeredBefore });
      const rows = await qb.getRawMany<{ id: number }>();
      userIds = rows.map((row) => Number(row.id));
    }
    return this.sendToUsers(params.templateCode, userIds, params.vars);
  }

  /**
   * 人群圈选：返回符合条件且 status=1 的用户 ID 列表
   * - all：全部启用用户
   * - demo：未入金用户（无 totalDeposit>0 的真实账户）
   * - deposited：入金用户（真实账户 totalDeposit>0）
   * - real_traders：有真实账户成交订单（open/closed）的用户
   * - country：开户资料国家/地区匹配的用户（user_account_open.country）
   * - custom：指定用户 ID 列表 ∩ 启用用户
   */
  async resolveAudienceIds(audience: BroadcastAudience, language?: string): Promise<number[]> {
    const filterLanguage = language && language !== 'all' ? language : null;
    switch (audience.type) {
      case 'all': {
        const qb = this.userRepository.createQueryBuilder('u').select('u.id', 'id').where('u.status = 1');
        if (filterLanguage) qb.andWhere('u.language = :language', { language: filterLanguage });
        const rows = await qb.getRawMany<{ id: number }>();
        return rows.map((row) => Number(row.id));
      }
      case 'demo': {
        const qb = this.userRepository.createQueryBuilder('u').select('u.id', 'id').where('u.status = 1');
        if (filterLanguage) qb.andWhere('u.language = :language', { language: filterLanguage });
        // 排除真实账户累计充值 > 0 的用户（子查询用字面量，避免嵌套参数不合并）
        const depositSub = this.accountRepository
          .createQueryBuilder('a')
          .select('1')
          .where('a.userId = u.id')
          .andWhere("a.accountType = 'real'")
          .andWhere('a.totalDeposit > 0')
          .getQuery();
        qb.andWhere(`NOT EXISTS (${depositSub})`);
        const rows = await qb.getRawMany<{ id: number }>();
        return rows.map((row) => Number(row.id));
      }
      case 'deposited': {
        const rows = await this.accountRepository
          .createQueryBuilder('a')
          .select('DISTINCT a.userId', 'userId')
          .where('a.accountType = :accType', { accType: AccountType.REAL })
          .andWhere('a.totalDeposit > 0')
          .getRawMany<{ userId: number }>();
        return this.filterActiveUserIds(rows.map((row) => Number(row.userId)), filterLanguage);
      }
      case 'real_traders': {
        // 成交口径：真实账户订单状态为 交易中(open) 或 已平仓(closed)
        const rows = await this.orderRepository
          .createQueryBuilder('o')
          .select('DISTINCT o.userId', 'userId')
          .where('o.accountType = :accType', { accType: OrderAccountType.REAL })
          .andWhere('o.status IN (:...status)', { status: [OrderStatus.OPEN, OrderStatus.CLOSED] })
          .getRawMany<{ userId: number }>();
        return this.filterActiveUserIds(rows.map((row) => Number(row.userId)), filterLanguage);
      }
      case 'country': {
        const country = String(audience.country ?? '').trim();
        if (!country) return [];
        const rows = await this.accountOpenRepository
          .createQueryBuilder('o')
          .select('o.userId', 'userId')
          .where('o.country = :country', { country })
          .getRawMany<{ userId: number }>();
        return this.filterActiveUserIds(rows.map((row) => Number(row.userId)), filterLanguage);
      }
      case 'custom': {
        const ids = [...new Set((audience.userIds ?? []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
        return this.filterActiveUserIds(ids, filterLanguage);
      }
      default:
        return [];
    }
  }

  /**
   * 人群圈选游标查询构建器（广播队列 keyset 分批发送用）：
   * 返回带筛选条件的用户查询（status=1 可叠加语言/人群条件，且 id > afterId），
   * 调用方自行 orderBy('u.id','ASC') + take(batch) 分批取数，
   * 避免一次性把数百万用户 ID 读进内存。
   */
  audienceCursorQB(audience: BroadcastAudience, language: string | undefined, afterId: number) {
    const filterLanguage = language && language !== 'all' ? language : null;
    const qb = this.userRepository
      .createQueryBuilder('u')
      .select('u.id', 'id')
      .where('u.status = 1')
      .andWhere('u.id > :afterId', { afterId });
    if (filterLanguage) qb.andWhere('u.language = :language', { language: filterLanguage });
    // 品类子查询统一用 EXISTS（按 userId 索引命中，配合游标分批不产生大结果集）；
    // 子查询参数一律挂在外层 qb 上（内层 qb 参数嵌入 SQL 后不会合并）
    const depositExists =
      "SELECT 1 FROM user_accounts a WHERE a.user_id = u.id AND a.account_type = 'real' AND a.total_deposit > 0";
    switch (audience.type) {
      case 'all':
        break;
      case 'demo':
        qb.andWhere(`NOT EXISTS (${depositExists})`);
        break;
      case 'deposited':
        qb.andWhere(`EXISTS (${depositExists})`);
        break;
      case 'real_traders':
        qb.andWhere(
          `EXISTS (SELECT 1 FROM trade_orders o WHERE o.user_id = u.id AND o.account_type = '${OrderAccountType.REAL}' AND o.status IN ('${OrderStatus.OPEN}', '${OrderStatus.CLOSED}'))`,
        );
        break;
      case 'country': {
        const country = String(audience.country ?? '').trim();
        if (!country) qb.andWhere('1 = 0');
        else {
          qb.andWhere('EXISTS (SELECT 1 FROM user_account_open ao WHERE ao.user_id = u.id AND ao.country = :bcastCountry)')
            .setParameters({ bcastCountry: country });
        }
        break;
      }
      default:
        // custom 人群走 ids 通道（广播队列 worker 直接按 ID 批次发送），此处圈不到人
        qb.andWhere('1 = 0');
        break;
    }
    return qb;
  }

  /** 人群人数预览（COUNT 聚合，不再把全部用户 ID 读进内存） */
  async countAudience(audience: BroadcastAudience, language?: string): Promise<number> {
    if (audience.type === 'custom') {
      const ids = await this.filterActiveUserIds(
        [...new Set((audience.userIds ?? []).map(Number).filter((id) => Number.isInteger(id) && id > 0))],
        language && language !== 'all' ? language : null,
      );
      return ids.length;
    }
    return await this.audienceCursorQB(audience, language, 0).getCount();
  }

  /** 过滤出启用中（status=1，可叠加语言）的用户 ID（分块查询避免 IN 过大） */
  private async filterActiveUserIds(ids: number[], language?: string | null): Promise<number[]> {    if (!ids.length) return [];
    const result: number[] = [];
    const chunkSize = 1000;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const qb = this.userRepository
        .createQueryBuilder('u')
        .select('u.id', 'id')
        .where('u.status = 1')
        .andWhere('u.id IN (:...chunk)', { chunk: ids.slice(i, i + chunkSize) });
      if (language) qb.andWhere('u.language = :language', { language });
      const rows = await qb.getRawMany<{ id: number }>();
      result.push(...rows.map((row) => Number(row.id)));
    }
    return result;
  }

  /** 分批发送群发（200/批），立即群发与定时群发共用 */
  async sendToUsers(templateCode: string, userIds: number[], vars?: Record<string, string | number>): Promise<number> {
    const chunkSize = 200;
    let sent = 0;
    for (let i = 0; i < userIds.length; i += chunkSize) {
      sent += await this.push({
        userIds: userIds.slice(i, i + chunkSize),
        templateCode,
        vars,
        triggerType: 'broadcast',
      });
    }
    return sent;
  }

  /** 群发默认变量：按模板变量说明生成兜底值（立即群发与定时任务共用，避免占位符渲染为空） */
  buildBroadcastVars(template: PushTemplateEntity): Record<string, string> {
    const variables = this.safeParse(template.variables) ?? [];
    const varList = Array.isArray(variables) ? (variables as Array<{ key: string; desc: string }>) : [];
    const defaultVars: Record<string, string> = {};
    for (const item of varList) {
      if (item.key === 'reason') defaultVars[item.key] = '运营通知';
      else if (item.key.endsWith('Count')) defaultVars[item.key] = '1';
      else if (item.key === 'daysLeft' || item.key === 'level' || item.key === 'month') defaultVars[item.key] = '1';
      else if (item.key === 'direction') defaultVars[item.key] = '涨';
      else if (item.key === 'symbol') defaultVars[item.key] = 'BTCUSD';
      else if (item.key === 'symbolName') defaultVars[item.key] = '比特币';
      else if (item.key === 'duration') defaultVars[item.key] = '60秒';
      else if (item.key === 'tierName') defaultVars[item.key] = '累计签到7天';
      else if (item.key === 'taskName') defaultVars[item.key] = '完善个人信息';
      else if (item.key === 'period') defaultVars[item.key] = '本周';
      else if (item.key === 'friendNickname') defaultVars[item.key] = '好友';
      else if (item.key.includes('Amount') || item.key === 'pnl') defaultVars[item.key] = '100,000 VND';
      else defaultVars[item.key] = item.desc || item.key;
    }
    return defaultVars;
  }

  // ── 注册欢迎（A1/N1：与新手启航计划引导合并） ──

  /** 注册成功欢迎推送：奖励总额 = 新手任务奖励合计（USD，按用户国家币种展示，注册时账户尚未建立） */
  async pushRegisterWelcome(userId: number): Promise<void> {
    try {
      const bonusUsd = this.welcomeBonusUsd();
      const currency = await this.welcomeCurrencyOf(userId);
      await this.push({
        userIds: [userId],
        templateCode: 'register_welcome',
        vars: { bonusAmount: this.formatUsd(bonusUsd, currency) },
        bizKey: `register_welcome:${userId}`,
        relatedNo: `U${userId}`,
      });
    } catch (error) {
      this.logger.warn(`注册欢迎推送失败: ${error?.['message'] ?? error}`);
    }
  }

  /**
   * 欢迎推送展示币种（注册时账户尚未建立，取不到账户币种）：
   * 1. 开户资料国家（user_account_open.country）→ 开户国家配置 currencyCode（与交易推送同链路）；
   * 2. 手机号国际区号前缀匹配（仅认「区号(≥2位)+8~12位号码」的国际格式，避免本地格式号码误配）；
   * 3. 兜底 USD（formatUsd 对无汇率币种同样回退 USD 文本）。
   */
  private async welcomeCurrencyOf(userId: number): Promise<string> {
    try {
      const configs = await this.countryConfigRepository.find();
      // 1. 开户资料国家 → 币种（国家可能存代码或中/英文名，与 trade-order.service 同键匹配）
      const open = await this.accountOpenRepository.findOne({ where: { userId } });
      const country = (open?.country || '').trim();
      if (country) {
        const matched = configs.find(
          (cfg) =>
            cfg.currencyCode &&
            (cfg.countryCode.toUpperCase() === country.toUpperCase() ||
              cfg.countryNameZh === country ||
              cfg.countryNameEn.toLowerCase() === country.toLowerCase()),
        );
        if (matched?.currencyCode) return matched.currencyCode;
      }
      // 2. 手机号国际区号前缀匹配：区号 ≥2 位且剩余号码 8~12 位才视为国际格式
      const user = await this.userRepository.findOne({ where: { id: userId }, select: ['id', 'phone'] });
      const digits = String(user?.phone || '').replace(/\D/g, '');
      if (digits) {
        const candidates = configs
          .map((cfg) => ({ dial: String(cfg.dialCode || '').replace(/\D/g, ''), currency: cfg.currencyCode, supported: cfg.supported, order: cfg.displayOrder }))
          .filter(
            (cfg) =>
              cfg.dial.length >= 2 &&
              cfg.currency &&
              digits.startsWith(cfg.dial) &&
              digits.length - cfg.dial.length >= 8 &&
              digits.length - cfg.dial.length <= 12,
          )
          .sort((a, b) => b.dial.length - a.dial.length || b.supported - a.supported || a.order - b.order);
        if (candidates[0]?.currency) return candidates[0].currency;
      }
      return 'USD';
    } catch (error) {
      this.logger.warn(`欢迎推送币种解析失败(userId=${userId}): ${error?.['message'] ?? error}`);
      return 'USD';
    }
  }

  /** 新手任务奖励总额（USD）：延迟取 NEWBIE_TASKS 避免与 campaign 模块形成顶层循环依赖 */
  private welcomeBonusUsd(): number {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { NEWBIE_TASKS } = require('../campaign/newbie.service') as { NEWBIE_TASKS: Array<{ reward: number }> };
      const total = NEWBIE_TASKS.reduce((sum, task) => sum + Number(task.reward), 0);
      return total > 0 ? total : 500;
    } catch {
      return 500;
    }
  }

  // ── 交易推送（T1 建仓 / T2 盈利 / T3 亏损 / T5 首笔真实 / I1·I3 邀请里程碑） ──

  /** 账户金额展示文本：真实账户按记账币种整数化；模拟账户按 USD */
  private async moneyTextOfAccount(
    userId: number,
    accountType: string,
    amount: number,
  ): Promise<string> {
    if (String(accountType) === OrderAccountType.REAL) {
      const currency = await this.currencyOf(userId);
      if (currency === 'USD') return `${Number(amount).toFixed(2)} USD`;
      return `${Math.round(Number(amount)).toLocaleString('en-US')} ${currency}`;
    }
    return `${Number(amount)} USD`;
  }

  private async languageOf(userId: number): Promise<string> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    return this.pickLanguage(user?.language);
  }

  /** T1：建仓成功推送（仅真实账户，模拟账户不打扰用户） */
  async pushTradeOpened(order: TradeOrderEntity): Promise<void> {
    try {
      if (String(order.accountType) !== OrderAccountType.REAL) return;
      const language = await this.languageOf(order.userId);
      // 方向词按用户语言渲染：ru 用俄区期权标准按钮词 Вверх/Вниз，hi 用 ऊपर/नीचे，ko 用 상승/하락；vi 保留越南语；其余历史回退为中文
      const direction =
        String(order.tradeType) === TradeType.BULL
          ? language === 'vi'
            ? 'Lên'
            : language === 'ru'
              ? 'Вверх'
              : language === 'hi'
                ? 'ऊपर'
                : language === 'ko'
                  ? '상승'
                  : language === 'ja'
                    ? '上昇'
                    : language === 'bn'
                      ? 'ঊর্ধ্বমুখী'
                      : language === 'ur'
                        ? 'اوپر'
                        : '涨'
          : language === 'vi'
            ? 'Xuống'
            : language === 'ru'
              ? 'Вниз'
              : language === 'hi'
                ? 'नीचे'
                : language === 'ko'
                  ? '하락'
                  : language === 'ja'
                    ? '下落'
                    : language === 'bn'
                      ? 'নিম্নমুখী'
                      : language === 'ur'
                        ? 'نیچے'
                        : '跌';
      const amountText = await this.moneyTextOfAccount(order.userId, order.accountType, Number(order.investmentAmount));
      const duration =
        language === 'vi'
          ? `${order.durationSeconds} giây`
          : language === 'en'
            ? `${order.durationSeconds}s`
            : language === 'ru'
              ? `${order.durationSeconds} сек.`
              : language === 'hi'
                ? `${order.durationSeconds} सेकंड`
                : language === 'ko'
                  ? `${order.durationSeconds}초`
                  : language === 'ja'
                    ? `${order.durationSeconds}秒`
                    : language === 'bn'
                      ? `${order.durationSeconds} সেকেন্ড`
                      : language === 'ur'
                        ? `${order.durationSeconds} سیکنڈ`
                        : `${order.durationSeconds}秒`;
      await this.push({
        userIds: [order.userId],
        templateCode: 'trade_opened',
        vars: { direction, symbol: order.stockCode, amount: amountText, duration },
        bizKey: `trade_opened:${order.id}`,
        relatedNo: order.orderNo ?? `ORD${order.id}`,
      });
    } catch (error) {
      this.logger.warn(`建仓推送失败: ${error?.['message'] ?? error}`);
    }
  }

  /** 结算推送（T2/T3/T5 + I1/I3）：REAL 才推用户，DEMO 仅触发邀请里程碑 */
  async pushTradeSettled(order: TradeOrderEntity): Promise<void> {
    try {
      if (String(order.accountType) !== OrderAccountType.REAL) {
        // I1：好友完成模拟交易 → 通知邀请人
        await this.pushInviteMilestone(order.userId, 'demo_trade');
        return;
      }

      const amountText = await this.moneyTextOfAccount(order.userId, order.accountType, Math.abs(Number(order.profitLoss)));
      if (String(order.result) === OrderResult.WIN) {
        await this.push({
          userIds: [order.userId],
          templateCode: 'trade_settled_win',
          vars: { symbol: order.stockCode, pnl: `+${amountText}` },
          bizKey: `trade_settled:${order.id}`,
          relatedNo: order.orderNo ?? `ORD${order.id}`,
        });
      } else if (String(order.result) === OrderResult.LOSS) {
        await this.push({
          userIds: [order.userId],
          templateCode: 'trade_settled_lose',
          vars: { symbol: order.stockCode, pnl: `-${amountText}` },
          bizKey: `trade_settled:${order.id}`,
          relatedNo: order.orderNo ?? `ORD${order.id}`,
        });
      }

      // T5：首笔真实交易达成
      const closedRealCount = await this.orderRepository.count({
        where: { userId: order.userId, accountType: OrderAccountType.REAL, status: OrderStatus.CLOSED },
      });
      if (closedRealCount === 1) {
        await this.push({
          userIds: [order.userId],
          templateCode: 'trade_first_real',
          bizKey: `trade_first_real:${order.userId}`,
        });
      }

      // I3：好友完成真实交易 → 通知邀请人（含 I4 档位可领取检测）
      await this.pushInviteMilestone(order.userId, 'real_trade');
    } catch (error) {
      this.logger.warn(`结算推送失败: ${error?.['message'] ?? error}`);
    }
  }

  /**
   * 条件单撤单/过期/触发失败推送（仅真实账户；模板缺失时 push 静默返回 0，不影响主流程）
   */
  async pushConditionalClosed(
    order: TradeOrderEntity,
    outcome: 'cancelled' | 'expired' | 'failed',
  ): Promise<void> {
    try {
      if (String(order.accountType) !== OrderAccountType.REAL) return;
      const amountText = await this.moneyTextOfAccount(
        order.userId,
        order.accountType,
        Number(order.investmentAmount),
      );
      await this.push({
        userIds: [order.userId],
        templateCode: `trade_conditional_${outcome}`,
        vars: { symbol: order.stockCode, amount: amountText },
        bizKey: `trade_conditional:${outcome}:${order.id}`,
        relatedNo: order.orderNo ?? `ORD${order.id}`,
        // 直达该条件单的订单详情（APP /positions/order/:id），便于查看状态或重新下单
        jumpPage: 'order',
        jumpParams: { orderId: order.id },
      });
    } catch (error) {
      this.logger.warn(`条件单状态推送失败: ${error?.['message'] ?? error}`);
    }
  }

  // ── 邀请好友里程碑（I1/I2/I3 + I4 可领取联动） ──
  /**
   * 好友里程碑推送：好友完成模拟交易 / 首笔入金 / 真实交易后通知邀请人；
   * 同时检测邀请档位是否新达成可领取 → 追加 invite_reward_claimable。
   */
  async pushInviteMilestone(
    friendUserId: number,
    milestone: 'demo_trade' | 'deposit' | 'real_trade',
  ): Promise<void> {
    try {
      const friend = await this.userRepository.findOne({ where: { id: friendUserId } });
      if (!friend?.inviterId) return;
      const inviterId = Number(friend.inviterId);
      const friendNickname = friend.nickname ?? `用户${friend.id}`;

      const templateByMilestone = {
        demo_trade: { code: 'invite_friend_demo_trade', biz: `invite_demo:${friendUserId}` },
        deposit: { code: 'invite_friend_deposit', biz: `invite_deposit:${friendUserId}` },
        real_trade: { code: 'invite_friend_real_trade', biz: `invite_real:${friendUserId}:${this.weekKeyOf(new Date())}` },
      } as const;
      const target = templateByMilestone[milestone];

      await this.push({
        userIds: [inviterId],
        templateCode: target.code,
        vars: { friendNickname },
        bizKey: target.biz,
        relatedNo: `U${friendUserId}`,
      });

      // I4：档位奖励可领取检测（新达成且未领取）
      const claimable = await this.detectClaimableLevel(inviterId, friendUserId);
      if (claimable) {
        const currency = await this.currencyOf(inviterId);
        const reward = await this.levelRewardOf(claimable.level);
        await this.push({
          userIds: [inviterId],
          templateCode: 'invite_reward_claimable',
          vars: {
            friendNickname,
            rewardAmount: this.formatUsd(reward, currency),
          },
          bizKey: `invite_claimable:${friendUserId}:L${claimable.level}`,
          relatedNo: `U${friendUserId}`,
        });
      }
    } catch (error) {
      this.logger.error(`邀请里程碑推送失败: ${error?.['message'] ?? error}`);
    }
  }

  /** 检测好友档位是否新达成可领取：返回 {level} 或 null */
  private async detectClaimableLevel(
    inviterId: number,
    friendId: number,
  ): Promise<{ level: number } | null> {
    const [claims, deposits, orderCount] = await Promise.all([
      this.inviteClaimRepository.find({ where: { userId: inviterId, friendId } }),
      this.depositRepository
        .createQueryBuilder('d')
        .select('COALESCE(MAX(d.amount), 0)', 'maxSingle')
        .where('d.status = 1')
        .andWhere('d.userId = :friendId', { friendId })
        .getRawOne<{ maxSingle: string }>(),
      this.orderRepository.count({
        where: { userId: friendId, accountType: OrderAccountType.REAL, status: OrderStatus.CLOSED },
      }),
    ]);
    const claimedLevels = new Set(claims.map((claim) => claim.level));
    const higherClaimed = [1, 2, 3].some((lv) => claimedLevels.has(lv) && lv > 0);
    // 与 rebate.service 口径一致：已领更高档则低档作废 → 仅未领任何档时可提示最高可领档
    if (claimedLevels.size > 0 || higherClaimed) return null;
    const maxSingleDepositUsd = Number(deposits?.maxSingle ?? 0);
    for (const level of [3, 2, 1]) {
      const condition = INVITE_LEVEL_CONDITIONS[level];
      if (maxSingleDepositUsd >= condition.deposit && orderCount >= condition.trades) {
        return { level };
      }
    }
    return null;
  }

  private async levelRewardOf(level: number): Promise<number> {
    const rows = await this.campaignConfigRepository.find({ where: { campaignKey: 'invite_levels' } });
    const map = { ...DEFAULT_LEVEL_REWARDS };
    for (const row of rows) {
      const lv = Number(String(row.configKey).replace('L', ''));
      if (lv >= 1 && lv <= 3) map[lv] = Number(row.value);
    }
    return map[level] ?? 0;
  }

  // ── 工具 ──

  /** USD 等值金额 → 账户币种展示文本（VND/IDR 整数千分位；THB/PHP/INR 两位小数；USD 两位小数） */
  async formatUsdByUser(userId: number, amountUsd: number): Promise<string> {
    const currency = await this.currencyOf(userId);
    return this.formatUsd(amountUsd, currency);
  }

  formatUsd(amountUsd: number, currency: string): string {
    const value = Number(amountUsd) || 0;
    if (currency === 'USD') return `${value.toFixed(2)} USD`;
    const rate = this.rateCache.get(currency) ?? null;
    if (!rate) return `${value.toFixed(2)} USD`;
    const converted = value * rate;
    if (currency === 'VND' || currency === 'IDR') {
      return `${Math.round(converted).toLocaleString('en-US')} ${currency}`;
    }
    return `${converted.toFixed(2)} ${currency}`;
  }

  private rateCache = new Map<string, number>();

  async loadRates(): Promise<void> {
    try {
      const rows = await this.exchangeRateRepository.find();
      for (const row of rows) {
        this.rateCache.set(row.currencyCode, Number(row.ratePerUsd));
      }
    } catch {
      // 汇率加载失败时回退 USD 展示
    }
  }

  async currencyOf(userId: number): Promise<string> {
    const account = await this.accountRepository.findOne({
      where: { userId, accountType: AccountType.REAL },
    });
    return account?.currency ?? 'VND';
  }

  private pickLanguage(language?: string | null): string {
    if (isAppLanguage(language)) return language;
    return 'en';
  }

  private pickI18n(i18n: Record<string, string>, language: string): string {
    const chain = [language, ...LANGUAGE_FALLBACK];
    for (const lang of chain) {
      if (typeof i18n[lang] === 'string' && i18n[lang]) return i18n[lang];
    }
    return Object.values(i18n)[0] ?? '';
  }

  /** 多语言快照渲染：模板各语言文案用变量渲染后输出 JSON（无语言内容时返回 null）；varsI18n 按模板语言 key 合并覆盖 */
  private renderI18nSnapshot(
    i18nText: string | null | undefined,
    vars?: Record<string, string | number>,
    varsI18n?: Record<string, Record<string, string | number>> | null,
  ): string | null {
    const parsed = this.safeParse(i18nText);
    const keys = Object.keys(parsed).filter((key) => typeof parsed[key] === 'string' && parsed[key]);
    if (!keys.length) return null;
    const snapshot: Record<string, string> = {};
    for (const key of keys) {
      snapshot[key] = this.render(parsed[key], { ...vars, ...(varsI18n?.[key] ?? {}) });
    }
    return JSON.stringify(snapshot);
  }

  private safeParse(text: string | null | undefined): Record<string, string> {
    try {
      const parsed = JSON.parse(text || '{}');
      return typeof parsed === 'object' && parsed ? parsed : {};
    } catch {
      return {};
    }
  }

  /** {{变量}} 渲染：缺失变量置空 */
  private render(text: string, vars?: Record<string, string | number>): string {
    if (!vars) return text;
    return text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
      const value = vars[key];
      return value === undefined || value === null ? '' : String(value);
    });
  }

  private mergeJumpParams(fixed: string | null, runtime?: Record<string, unknown>): string | null {
    const merged: Record<string, unknown> = {};
    try {
      if (fixed) Object.assign(merged, JSON.parse(fixed));
    } catch {
      // 忽略固定参数解析失败
    }
    if (runtime) Object.assign(merged, runtime);
    return Object.keys(merged).length ? JSON.stringify(merged) : null;
  }

  private weekKeyOf(date: Date): string {
    const target = new Date(date.getTime());
    const day = (target.getDay() + 6) % 7; // 周一=0
    target.setDate(target.getDate() - day + 3); // 本周四（ISO 周）
    const firstThursday = new Date(target.getFullYear(), 0, 4);
    const week =
      1 + Math.round(((target.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getDay() + 6) % 7)) / 7);
    return `${target.getFullYear()}-W${String(week).padStart(2, '0')}`;
  }

  /** 模拟推送通道：接入 FCM/APNs/极光时替换此实现 */
  private mockPushChannel(
    userId: number,
    title: string,
    body: string,
    jumpPage: string,
    jumpParams: string | null,
  ): void {
    this.logger.debug(`[MOCK-PUSH] user=${userId} title=${title} body=${body} jump=${jumpPage}?${jumpParams ?? ''}`);
  }
}

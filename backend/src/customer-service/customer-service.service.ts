import { Injectable, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ServiceMessageEntity } from './entities/service-message.entity';
import { ServiceChatConversationEntity } from './entities/service-chat-conversation.entity';
import { ServiceQuickReplyEntity } from './entities/service-quick-reply.entity';
import { UserEntity } from '../user/entities/user.entity';
import { UserAccountEntity, AccountType } from '../user/entities/user-account.entity';
import { UserAccountOpenEntity } from '../user/entities/user-account-open.entity';
import { UserIdentityEntity } from '../user/entities/user-identity.entity';
import { TradeOrderEntity } from '../user/entities/trade-order.entity';
import { FundFlowEntity } from '../user/entities/fund-flow.entity';
import { DepositRecordEntity } from '../deposit/entities/deposit-record.entity';
import { WithdrawalRecordEntity } from '../withdrawal/entities/withdrawal-record.entity';
import { CountryConfigEntity } from '../country-config/entities/country-config.entity';
import { StaffAlertService } from '../alert/alert.service';
import { AlertConfigService } from '../alert/alert-config.service';
import { HeartbeatMonitorService } from '../alert/heartbeat-monitor.service';
import { RedisService } from '../redis/redis.service';

/** 专属客服信息（按用户开户国家配置下发，未配置时用兜底值） */
export interface ServiceAgentInfo {
  agentName: string;
  agentAvatar: string | null;
  greeting: string;
  guideQuestions: string[];
}

/** 兜底客服配置（国家配置缺失/未填写时使用） */
const FALLBACK_AGENT_INFO: ServiceAgentInfo = {
  agentName: 'VIP专属客服',
  agentAvatar: null,
  greeting: '您好，我是您的专属客服，有任何问题都可以随时联系我。',
  guideQuestions: ['如何入金？', '如何提现？', '交易手续费是多少？'],
};

/** 默认招呼语英文兜底（非中文语言且未配置英文招呼语时使用） */
const FALLBACK_GREETING_EN = 'Hello! This is your dedicated account manager. Feel free to reach out anytime if you have any questions.';

@Injectable()
export class CustomerServiceChatService {
  private readonly logger = new Logger(CustomerServiceChatService.name);
  /** 本实例是否正在超时扫描（防同实例 cron 重入；跨实例由 Redis 分布式锁保证） */
  private timeoutScanRunning = false;
  /** 当前处于「回复超时」告警态的用户 → 未恢复的超时告警 dedupKey（客服回复后据此闭环） */
  private readonly pendingTimeoutByUser = new Map<number, string>();

  constructor(
    @InjectRepository(ServiceMessageEntity)
    private readonly msgRepo: Repository<ServiceMessageEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(UserAccountEntity)
    private readonly accountRepo: Repository<UserAccountEntity>,
    @InjectRepository(UserAccountOpenEntity)
    private readonly openRepo: Repository<UserAccountOpenEntity>,
    @InjectRepository(CountryConfigEntity)
    private readonly countryRepo: Repository<CountryConfigEntity>,
    @InjectRepository(ServiceChatConversationEntity)
    private readonly conversationRepo: Repository<ServiceChatConversationEntity>,
    @InjectRepository(ServiceQuickReplyEntity)
    private readonly quickReplyRepo: Repository<ServiceQuickReplyEntity>,
    @InjectRepository(TradeOrderEntity)
    private readonly orderRepo: Repository<TradeOrderEntity>,
    @InjectRepository(FundFlowEntity)
    private readonly flowRepo: Repository<FundFlowEntity>,
    @InjectRepository(DepositRecordEntity)
    private readonly depositRepo: Repository<DepositRecordEntity>,
    @InjectRepository(WithdrawalRecordEntity)
    private readonly withdrawalRepo: Repository<WithdrawalRecordEntity>,
    @InjectRepository(UserIdentityEntity)
    private readonly identityRepo: Repository<UserIdentityEntity>,
    private readonly staffAlert: StaffAlertService,
    private readonly alertConfig: AlertConfigService,
    private readonly heartbeat: HeartbeatMonitorService,
    private readonly redis: RedisService,
  ) {}

  /**
   * 解析用户专属客服配置：用户开户国家（user_account_open.country）→ 开户国家配置
   * （匹配口径与 user.controller buildUserInfo 一致：国家代码/中文名/英文名）→ 第一个支持开户国家 → 兜底
   * @param language 用户当前 APP 语言：招呼语/引导问题按语言选取——
   *   招呼语：zh-CN 走 serviceGreeting（中文列）、en 走 serviceGreetingEn（英文列），
   *   其余语言优先 serviceGreetingI18n[lang]，逐级回退（zh 系→中文列，其他→英文列→中文列→内置英文兜底）；
   *   引导问题：优先 serviceGuideQuestionsI18n[lang]，回退基础 serviceGuideQuestions，再内置兜底
   */
  async resolveAgentInfoForUser(userId: number, language?: string | null): Promise<ServiceAgentInfo> {
    let config: CountryConfigEntity | null = null;
    try {
      const open = await this.openRepo.findOne({ where: { userId } });
      const country = (open?.country || '').trim();
      if (country) {
        const upper = country.toUpperCase();
        config = await this.countryRepo.findOne({ where: { countryCode: upper } })
          ?? await this.countryRepo.findOne({ where: { countryNameZh: country } })
          ?? await this.countryRepo.findOne({ where: { countryNameEn: country } });
        if (!config) {
          const supported = await this.countryRepo.find({ where: { supported: 1 }, order: { displayOrder: 'ASC', id: 'ASC' } });
          config = supported.find(item =>
            item.countryCode?.toUpperCase() === upper
            || item.countryNameZh === country
            || item.countryNameEn?.toLowerCase() === country.toLowerCase()) ?? null;
        }
      }
      if (!config) {
        config = (await this.countryRepo.find({ where: { supported: 1 }, order: { displayOrder: 'ASC', id: 'ASC' } }))[0] ?? null;
      }
    } catch {
      config = null;
    }
    // 语言归一：zh-Hant/zh-TW/zh-HK → zh-TW，zh-* → zh-CN，en-US → en，未知语言原样小写
    const normalizeLangKey = (raw?: string | null): string => {
      const value = (raw || '').trim();
      if (!value) return '';
      const lower = value.toLowerCase();
      if (lower.startsWith('zh')) {
        return /hant|tw|hk|mo/.test(lower) ? 'zh-TW' : 'zh-CN';
      }
      return lower.split(/[-_]/)[0];
    };
    const langKey = normalizeLangKey(language);
    const greetingI18n = config?.serviceGreetingI18n && typeof config.serviceGreetingI18n === 'object'
      ? config.serviceGreetingI18n
      : {};
    const questionsI18n = config?.serviceGuideQuestionsI18n && typeof config.serviceGuideQuestionsI18n === 'object'
      ? config.serviceGuideQuestionsI18n
      : {};
    // 招呼语：i18n[lang] → zh 系回退中文列 / 其他回退英文列→中文列 → 内置兜底
    const greetingByLang = (key: string): string | null => (greetingI18n[key] || '').trim() || null;
    let greeting: string;
    if (!langKey || langKey === 'zh-CN') {
      greeting = config?.serviceGreeting?.trim() || FALLBACK_AGENT_INFO.greeting;
    } else if (langKey === 'zh-TW') {
      greeting = greetingByLang('zh-TW')
        || config?.serviceGreeting?.trim()
        || FALLBACK_AGENT_INFO.greeting;
    } else {
      greeting = greetingByLang(langKey)
        || config?.serviceGreetingEn?.trim()
        || config?.serviceGreeting?.trim() // 英文桶与该语言 i18n 均未配置时回退国家本地语言招呼语，避免直接掉到内置英文
        || FALLBACK_GREETING_EN;
    }
    // 引导问题：i18n[lang] → 基础 JSON（国家本地语言）→ 内置兜底
    const pickQuestions = (): string[] => {
      const fromI18n = langKey ? questionsI18n[langKey] : null;
      if (Array.isArray(fromI18n)) {
        const cleaned = fromI18n.filter((q) => typeof q === 'string' && q.trim()).map((q) => q.trim());
        if (cleaned.length) return cleaned;
      }
      const base = Array.isArray(config?.serviceGuideQuestions)
        ? config.serviceGuideQuestions.filter((q) => typeof q === 'string' && q.trim()).map((q) => q.trim())
        : [];
      return base.length ? base : FALLBACK_AGENT_INFO.guideQuestions;
    };
    return {
      agentName: config?.serviceAgentName?.trim() || FALLBACK_AGENT_INFO.agentName,
      agentAvatar: config?.serviceAgentAvatar?.trim() || null,
      greeting,
      guideQuestions: pickQuestions(),
    };
  }

  /** 客服信息（APP 聊天页头部/招呼语/问题引导） */
  async getAgentInfo(userId: number, language?: string | null): Promise<ServiceAgentInfo> {
    return await this.resolveAgentInfoForUser(userId, language);
  }

  /** 拉取聊天记录：afterId 增量拉取，否则返回最近 500 条（正序） */
  async getMessages(userId: number, afterId?: number): Promise<ServiceMessageEntity[]> {
    const qb = this.msgRepo.createQueryBuilder('m')
      .where('m.userId = :userId', { userId })
      .orderBy('m.id', 'ASC')
      .limit(500);
    if (afterId && afterId > 0) {
      qb.andWhere('m.id > :afterId', { afterId });
    }
    return await qb.getMany();
  }

  /** 用户发送消息（text/image），并快照当前国家配置的客服名称 */
  async sendUserMessage(userId: number, msgType: 'text' | 'image', content: string, imageUrl?: string): Promise<ServiceMessageEntity> {
    const trimmed = (content || '').trim();
    if (msgType === 'text') {
      if (!trimmed) throw new BadRequestException('消息内容不能为空');
      if (trimmed.length > 1000) throw new BadRequestException('消息内容过长');
    } else if (msgType === 'image') {
      if (!imageUrl || !imageUrl.startsWith('/uploads/')) throw new BadRequestException('图片地址无效');
    } else {
      throw new BadRequestException('不支持的消息类型');
    }
    const agentInfo = await this.resolveAgentInfoForUser(userId);
    const entity = this.msgRepo.create({
      userId,
      sender: 'user',
      msgType,
      content: msgType === 'image' ? '' : trimmed,
      imageUrl: msgType === 'image' ? imageUrl : null,
      agentName: agentInfo.agentName,
      readByAgent: 0,
    });
    const saved = await this.msgRepo.save(entity);
    // 用户发消息即视为会话活跃：无记录则创建，已解决（resolved）自动恢复进行中
    const conversation = await this.ensureConversationActive(userId);

    // 后台事件通知：新会话首条消息（P2，dedupKey 按用户+日去重，当天多次发言只提醒一次）
    void this.emitNewConversationAlert(conversation, saved);
    // 用户追加新消息：若存在未恢复的超时告警，按「用户已补充信息」闭环原告警
    void this.recoverPendingTimeout(userId, conversation?.id ?? null, '用户已发送新消息');

    return saved;
  }

  /** 新会话事件通知：dedupKey = svc:new:{userId}:{yyyymmdd}，首条消息摘要 ≤60 字 */
  private async emitNewConversationAlert(
    conversation: ServiceChatConversationEntity | null,
    msg: ServiceMessageEntity,
  ): Promise<void> {
    try {
      const now = new Date();
      const p = (n: number) => String(n).padStart(2, '0');
      const ymd = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}`;
      const digest = (msg.msgType === 'image' ? '[图片]' : msg.content).slice(0, 60);
      await this.staffAlert.emit({
        module: 'service',
        eventType: 'service.new-conversation',
        level: 'P2',
        title: '用户发起客服会话',
        summary: `用户 #${msg.userId} 发起会话：${digest}`,
        payload: {
          userId: msg.userId,
          conversationId: conversation?.id ?? null,
          firstMessage: digest,
        },
        dedupKey: `svc:new:${msg.userId}:${ymd}`,
        occurredAt: now,
      });
    } catch (error) {
      // 通知失败不影响消息主流程
      this.logger.warn(`新会话通知失败: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** 客服回复（后台客服工作台调用），客服名称/头像按该用户国家配置快照 */
  async sendAgentMessage(userId: number, msgType: 'text' | 'image', content: string, imageUrl?: string): Promise<ServiceMessageEntity> {
    const trimmed = (content || '').trim();
    if (msgType === 'text') {
      if (!trimmed) throw new BadRequestException('回复内容不能为空');
      if (trimmed.length > 1000) throw new BadRequestException('回复内容过长');
    } else if (msgType === 'image') {
      if (!imageUrl || !imageUrl.startsWith('/uploads/')) throw new BadRequestException('图片地址无效');
    } else {
      throw new BadRequestException('不支持的消息类型');
    }
    const agentInfo = await this.resolveAgentInfoForUser(userId);
    const entity = this.msgRepo.create({
      userId,
      sender: 'agent',
      msgType,
      content: msgType === 'image' ? '' : trimmed,
      imageUrl: msgType === 'image' ? imageUrl : null,
      agentName: agentInfo.agentName,
      readByAgent: 1,
      readByUser: 0,
    });
    const saved = await this.msgRepo.save(entity);
    // 客服主动发起的首条消息也建立会话记录（用户详情页「联系客户」直达场景，用户尚未发言时列表可见）
    let conversation: ServiceChatConversationEntity | null = null;
    try {
      conversation = await this.ensureConversationActive(userId);
    } catch {
      // 会话记录创建失败不影响消息发送
    }

    // 后台事件通知：客服回复了处于「回复超时」态的会话 → 恢复原超时告警（recoverOf 指向该条超时）
    void this.recoverPendingTimeout(userId, conversation?.id ?? null, '客服已回复');

    return saved;
  }

  /** 超时告警闭环：客服回复或用户补充消息后，恢复原 open 超时告警 */
  private async recoverPendingTimeout(
    userId: number,
    conversationId: number | null,
    trigger: string,
  ): Promise<void> {
    try {
      const pendingKey = this.pendingTimeoutByUser.get(userId);
      if (!pendingKey) return;
      this.pendingTimeoutByUser.delete(userId);
      await this.staffAlert.emit({
        module: 'service',
        eventType: 'service.reply-recover',
        level: 'P2',
        title: '客服回复超时已恢复',
        summary: `用户 #${userId} 的超时会话已恢复（${trigger}）`,
        payload: { userId, conversationId, trigger },
        dedupKey: pendingKey,
        recoverOf: pendingKey,
        occurredAt: new Date(),
      });
    } catch (error) {
      this.logger.warn(`超时恢复通知失败: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** 用户未读客服消息数（APP 入口红点） */
  async getUnreadCount(userId: number): Promise<number> {
    return await this.msgRepo.count({ where: { userId, sender: 'agent', readByUser: 0 } });
  }

  /** 标记客服消息已被用户阅读（用户拉取聊天记录时调用，清除红点） */
  async markReadByUser(userId: number): Promise<void> {
    await this.msgRepo.update({ userId, sender: 'agent', readByUser: 0 }, { readByUser: 1 });
  }

  /** 标记某用户的消息已被客服阅读 */
  async markReadByAgent(userId: number): Promise<void> {
    await this.msgRepo.update({ userId, sender: 'user', readByAgent: 0 }, { readByAgent: 1 });
  }

  /**
   * 后台会话列表（分页版）：按用户聚合最后一条消息 + 未读数 + 用户基本信息 + 可用余额。
   * 面向几十万客户量级：SQL 层分页（默认 30 条/页，上限 200），避免全量聚合导致内存/加载崩溃。
   * @param params.page 页码（从 1 起）
   * @param params.pageSize 每页条数
   * @param params.keyword 搜索手机号 / 昵称 / 用户ID（命中 users 表）
   * @param params.status 会话状态筛选（无会话记录视为 active）
   * @param params.sortByUnread true 时未读数优先排序，否则按最后消息时间倒序
   */
  async listConversations(params?: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    sortByUnread?: boolean;
  }): Promise<{ list: Array<Record<string, unknown>>; total: number; page: number; pageSize: number }> {
    const page = Math.max(1, Math.floor(Number(params?.page) || 1));
    const pageSize = Math.min(200, Math.max(1, Math.floor(Number(params?.pageSize) || 30)));
    const keyword = (params?.keyword || '').trim();
    const status = params?.status === 'active' || params?.status === 'resolved' ? params.status : '';
    const sortByUnread = !!params?.sortByUnread;

    // 关键词/状态过滤（每次调用新建 builder，避免两处查询参数互相污染）
    const buildFiltered = () => {
      const qb = this.msgRepo.createQueryBuilder('m');
      if (keyword) {
        const numericId = /^\d{1,12}$/.test(keyword) ? Number(keyword) : 0;
        qb.innerJoin(UserEntity, 'u', 'u.id = m.userId')
          .andWhere('(u.phone LIKE :kw OR u.nickname LIKE :kw OR (:uid > 0 AND m.userId = :uid))', {
            kw: `%${keyword}%`,
            uid: numericId,
          });
      }
      if (status) {
        qb.leftJoin(ServiceChatConversationEntity, 'c', 'c.userId = m.userId');
        // 无会话记录（c 为 NULL）视为进行中
        if (status === 'active') qb.andWhere('(c.status = :st OR c.status IS NULL)', { st: status });
        else qb.andWhere('c.status = :st', { st: status });
      }
      return qb;
    };

    // 1. 总数 + 当前页聚合：最后消息 ID、未读数（并行查询）
    const [totalRow, grouped] = await Promise.all([
      buildFiltered().select('COUNT(DISTINCT m.userId)', 'total').getRawOne<{ total: string }>(),
      buildFiltered()
        .select('m.userId', 'userId')
        .addSelect('MAX(m.id)', 'lastId')
        .addSelect('SUM(CASE WHEN m.sender = \'user\' AND m.readByAgent = 0 THEN 1 ELSE 0 END)', 'unread')
        .groupBy('m.userId')
        .orderBy(sortByUnread ? 'unread' : 'lastId', 'DESC')
        .addOrderBy('lastId', 'DESC')
        .limit(pageSize)
        .offset((page - 1) * pageSize)
        .getRawMany<{ userId: number; lastId: number; unread: string }>(),
    ]);
    const total = Number(totalRow?.total) || 0;
    if (!grouped.length) return { list: [], total, page, pageSize };

    // 2. 最后一条消息
    const lastIds = grouped.map((item) => Number(item.lastId));
    const lastMsgs = await this.msgRepo.find({ where: { id: In(lastIds) } });
    const lastMsgByUser = new Map(lastMsgs.map((msg) => [msg.userId, msg]));

    // 3. 用户信息 + 资产 + 开户国家（仅当前页用户，In 数量受 pageSize 约束）
    const userIds = grouped.map((item) => Number(item.userId));
    const users = await this.userRepo.find({ where: { id: In(userIds) } });
    const accounts = await this.accountRepo.find({ where: { userId: In(userIds) } });
    const opens = await this.openRepo.find({ where: { userId: In(userIds) } });
    const userById = new Map(users.map((item) => [item.id, item]));
    const accountByUser = new Map(accounts.map((item) => [item.userId, item]));
    const countryByUser = new Map(opens.map((item) => [item.userId, item.country]));

    // 4. 会话状态（无记录视为 active）
    let conversations: ServiceChatConversationEntity[] = [];
    try {
      conversations = await this.conversationRepo.find({ where: { userId: In(userIds) } });
    } catch {
      conversations = [];
    }
    const statusByUser = new Map(conversations.map((item) => [item.userId, item.status]));

    const list = grouped.map((item) => {
      const userId = Number(item.userId);
      const user = userById.get(userId);
      const account = accountByUser.get(userId);
      const lastMsg = lastMsgByUser.get(userId);
      return {
        userId,
        phone: user?.phone ?? null,
        nickname: user?.nickname ?? null,
        avatar: user?.avatar ?? null,
        country: countryByUser.get(userId) ?? null,
        userCreateTime: user?.createTime ?? null,
        status: statusByUser.get(userId) ?? 'active',
        // 可用余额口径与用户端一致：balance + bonusUnlocked - frozen - bonusFrozen
        balance: account ? Number(account.balance) : 0,
        availableBalance: account ? Number(account.getAvailableBalance()) : 0,
        lastMessage: lastMsg ? {
          id: lastMsg.id,
          sender: lastMsg.sender,
          msgType: lastMsg.msgType,
          content: lastMsg.msgType === 'image' ? '[图片]' : lastMsg.content,
          imageUrl: lastMsg.imageUrl,
          createTime: lastMsg.createTime,
        } : null,
        unread: Number(item.unread) || 0,
      };
    });
    return { list, total, page, pageSize };
  }

  /** 后台拉取指定用户聊天记录（增量 afterId） */
  async getMessagesForAdmin(userId: number, afterId?: number): Promise<ServiceMessageEntity[]> {
    return await this.getMessages(userId, afterId);
  }

  /** 后台会话详情补充的用户信息（含资产/国家/最近订单/资金流水/待处理出入金/实名状态/赠金） */
  async getUserBrief(userId: number): Promise<Record<string, unknown> | null> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) return null;
    const account = await this.accountRepo.findOne({ where: { userId } });
    const open = await this.openRepo.findOne({ where: { userId } });

    // 以下业务上下文全部容错：某类数据查询失败返回空值，不影响整个端点
    // 最近 5 条交易订单（按 id 倒序）
    let recentOrders: Array<Record<string, unknown>> = [];
    try {
      const orders = await this.orderRepo.find({ where: { userId }, order: { id: 'DESC' }, take: 5 });
      recentOrders = orders.map((order) => ({
        orderNo: order.orderNo,
        investment: Number(order.investmentAmount),
        period: order.durationSeconds,
        result: order.result,
        createTime: order.createdAt,
      }));
    } catch {
      recentOrders = [];
    }

    // 最近 5 条资金流水（按 id 倒序）
    let recentFlows: Array<Record<string, unknown>> = [];
    try {
      const flows = await this.flowRepo.find({ where: { userId }, order: { id: 'DESC' }, take: 5 });
      recentFlows = flows.map((flow) => ({
        bizType: flow.flowType,
        direction: flow.direction,
        amount: Number(flow.amount),
        relatedNo: flow.relatedNo,
        createTime: flow.createdAt,
      }));
    } catch {
      recentFlows = [];
    }

    // 进行中的出入金申请数（status=0 待审核）
    let pendingDepositCount = 0;
    let pendingWithdrawalCount = 0;
    try {
      pendingDepositCount = await this.depositRepo.count({ where: { userId, status: 0 } });
    } catch {
      pendingDepositCount = 0;
    }
    try {
      pendingWithdrawalCount = await this.withdrawalRepo.count({ where: { userId, status: 0 } });
    } catch {
      pendingWithdrawalCount = 0;
    }

    // 实名认证状态（user_identities.status 原始值：0-待审核 1-已通过 2-已拒绝；无记录为 null）
    let kycStatus: number | null = null;
    try {
      const identity = await this.identityRepo.findOne({ where: { userId }, order: { id: 'DESC' } });
      kycStatus = identity ? identity.status : null;
    } catch {
      kycStatus = null;
    }

    // 赠金（仅真实账户使用，取真实账户口径）
    let bonusUnlocked = 0;
    let bonusFrozen = 0;
    try {
      const realAccount = await this.accountRepo.findOne({ where: { userId, accountType: AccountType.REAL } });
      bonusUnlocked = realAccount ? Number(realAccount.bonusUnlocked) : 0;
      bonusFrozen = realAccount ? Number(realAccount.bonusFrozen) : 0;
    } catch {
      bonusUnlocked = 0;
      bonusFrozen = 0;
    }

    return {
      userId,
      phone: user.phone,
      nickname: user.nickname,
      avatar: user.avatar,
      country: open?.country ?? null,
      userCreateTime: user.createTime,
      balance: account ? Number(account.balance) : 0,
      availableBalance: account ? Number(account.getAvailableBalance()) : 0,
      recentOrders,
      recentFlows,
      pendingDepositCount,
      pendingWithdrawalCount,
      kycStatus,
      bonusUnlocked,
      bonusFrozen,
    };
  }

  /**
   * 设置会话状态：active-进行中 / resolved-已解决归档
   * 校验枚举，非法值抛 400；无会话记录时创建
   */
  async setConversationStatus(userId: number, status: 'active' | 'resolved'): Promise<void> {
    if (!Number.isInteger(userId) || userId <= 0) throw new BadRequestException('userId 无效');
    if (status !== 'active' && status !== 'resolved') {
      throw new BadRequestException('status 取值无效，仅支持 active/resolved');
    }
    const existing = await this.conversationRepo.findOne({ where: { userId } });
    if (existing) {
      await this.conversationRepo.update({ id: existing.id }, { status });
    } else {
      await this.conversationRepo.insert({ userId, status });
    }
  }

  /** 用户发消息时维护会话状态：无记录创建 active，已解决自动恢复进行中（失败不影响发消息主流程） */
  private async ensureConversationActive(userId: number): Promise<ServiceChatConversationEntity | null> {
    try {
      const existing = await this.conversationRepo.findOne({ where: { userId } });
      if (!existing) {
        return await this.conversationRepo.save(
          this.conversationRepo.create({ userId, status: 'active' }),
        );
      }
      if (existing.status !== 'active') {
        await this.conversationRepo.update({ id: existing.id }, { status: 'active' });
      }
      return existing;
    } catch {
      // 会话状态维护失败不阻断用户发消息
      return null;
    }
  }

  /**
   * 客服回复超时扫描（后台事件通知埋点，每 60 秒一次）：
   * - 最后一条消息来自用户、等待时间 > slaMinutes（events 配置 svc.timeout.threshold，
   *   形如 { "slaMinutes": 10 }，缺省 10 分钟）且会话未关闭（resolved 除外）→ emit service.reply-timeout（P1）
   * - dedupKey = svc:timeout:{conversationId}:{该条用户消息id}，同一用户同一消息只告警一次（内存态防重，
   *   客服回复/用户补充消息后由 recoverPendingTimeout 闭环）
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async scanReplyTimeout(): Promise<void> {
    void this.heartbeat.beat('svc-reply-timeout');
    if (this.timeoutScanRunning) return;
    this.timeoutScanRunning = true;
    let locked = false;
    try {
      locked = await this.redis.acquireLock('cron:svc-reply-timeout', 55);
      if (!locked) return;

      // slaMinutes 配置读取（30s 配置缓存后生效），缺省 10
      let slaMinutes = 10;
      const cfg = await this.alertConfig.getEventThreshold('svc.timeout');
      const parsed = Number(cfg?.['slaMinutes']);
      if (Number.isFinite(parsed) && parsed > 0) slaMinutes = parsed;
      const cutoffMs = Date.now() - slaMinutes * 60_000;

      // 1. 每个用户的最后一条消息 ID
      const grouped = await this.msgRepo
        .createQueryBuilder('m')
        .select('m.userId', 'userId')
        .addSelect('MAX(m.id)', 'lastId')
        .groupBy('m.userId')
        .getRawMany<{ userId: number; lastId: number }>();
      if (!grouped.length) return;

      // 2. 取消息实体：仅保留「最后一条来自用户且早于 cutoff」的记录
      const lastIds = grouped.map((item) => Number(item.lastId));
      const lastMsgs = await this.msgRepo.find({ where: { id: In(lastIds), sender: 'user' } });
      const candidates = lastMsgs.filter(
        (msg) => new Date(msg.createTime).getTime() <= cutoffMs,
      );
      if (!candidates.length) return;

      // 3. 会话未关闭过滤（无会话记录视为进行中，与列表口径一致）
      const userIds = candidates.map((msg) => msg.userId);
      const conversations = await this.conversationRepo.find({ where: { userId: In(userIds) } });
      const activeByUser = new Map(
        conversations.filter((item) => item.status === 'active').map((item) => [item.userId, item]),
      );

      const now = Date.now();
      for (const msg of candidates) {
        const conversation = activeByUser.get(msg.userId) ?? null;
        const dedupKey = `svc:timeout:${conversation?.id ?? 0}:${msg.id}`;
        if (this.pendingTimeoutByUser.get(msg.userId) === dedupKey) continue; // 已告警未恢复
        this.pendingTimeoutByUser.set(msg.userId, dedupKey);
        const waitedMin = Math.max(1, Math.round((now - new Date(msg.createTime).getTime()) / 60_000));
        void this.staffAlert.emit({
          module: 'service',
          eventType: 'service.reply-timeout',
          level: 'P1',
          title: '客服回复超时',
          summary: `用户 #${msg.userId} 会话等待 ${waitedMin} 分钟未回复（SLA ${slaMinutes} 分钟）`,
          payload: {
            conversationId: conversation?.id ?? null,
            userId: msg.userId,
            waitedMin,
            lastUserMessageId: msg.id,
          },
          dedupKey,
          occurredAt: new Date(),
        });
      }
    } catch (error) {
      this.logger.error(`客服超时扫描异常: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      // releaseLock 失败不能阻断 running 重置：否则锁 TTL 兜底前扫描将永久跳过
      if (locked) {
        try {
          await this.redis.releaseLock('cron:svc-reply-timeout');
        } catch (releaseError) {
          this.logger.error(`释放扫描锁失败（等待 TTL 兜底）: ${releaseError instanceof Error ? releaseError.message : String(releaseError)}`);
        }
      }
      this.timeoutScanRunning = false;
    }
  }

  /** 快捷回复短语列表（仅启用，按 sortOrder 升序） */
  async listQuickReplies(): Promise<ServiceQuickReplyEntity[]> {
    return await this.quickReplyRepo.find({ where: { enabled: 1 }, order: { sortOrder: 'ASC', id: 'ASC' } });
  }

  /** 新建快捷回复短语（校验标题 ≤50 字、内容 ≤500 字） */
  async createQuickReply(title: string, content: string): Promise<ServiceQuickReplyEntity> {
    const trimmedTitle = (title || '').trim();
    const trimmedContent = (content || '').trim();
    if (!trimmedTitle) throw new BadRequestException('标题不能为空');
    if (trimmedTitle.length > 50) throw new BadRequestException('标题不能超过 50 字');
    if (!trimmedContent) throw new BadRequestException('内容不能为空');
    if (trimmedContent.length > 500) throw new BadRequestException('内容不能超过 500 字');
    const entity = this.quickReplyRepo.create({ title: trimmedTitle, content: trimmedContent });
    return await this.quickReplyRepo.save(entity);
  }

  /** 更新快捷回复短语（部分更新：标题/内容/启用状态） */
  async updateQuickReply(id: number, patch: { title?: string; content?: string; enabled?: number }): Promise<void> {
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestException('id 无效');
    const target = await this.quickReplyRepo.findOne({ where: { id } });
    if (!target) throw new NotFoundException('快捷回复不存在');
    const update: Partial<ServiceQuickReplyEntity> = {};
    if (patch.title !== undefined) {
      const trimmedTitle = (patch.title || '').trim();
      if (!trimmedTitle) throw new BadRequestException('标题不能为空');
      if (trimmedTitle.length > 50) throw new BadRequestException('标题不能超过 50 字');
      update.title = trimmedTitle;
    }
    if (patch.content !== undefined) {
      const trimmedContent = (patch.content || '').trim();
      if (!trimmedContent) throw new BadRequestException('内容不能为空');
      if (trimmedContent.length > 500) throw new BadRequestException('内容不能超过 500 字');
      update.content = trimmedContent;
    }
    if (patch.enabled !== undefined) {
      const enabled = Number(patch.enabled);
      if (enabled !== 0 && enabled !== 1) throw new BadRequestException('enabled 取值无效，仅支持 0/1');
      update.enabled = enabled;
    }
    if (Object.keys(update).length) {
      await this.quickReplyRepo.update({ id }, update);
    }
  }

  /** 删除快捷回复短语（物理删除） */
  async deleteQuickReply(id: number): Promise<void> {
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestException('id 无效');
    const result = await this.quickReplyRepo.delete({ id });
    if (!result.affected) throw new NotFoundException('快捷回复不存在');
  }
}

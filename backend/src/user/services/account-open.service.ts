import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { UserAccountOpenEntity } from '../entities/user-account-open.entity';
import { UserEntity } from '../entities/user.entity';
import { UserAccountEntity, AccountType } from '../entities/user-account.entity';
import { UserIdentityEntity } from '../entities/user-identity.entity';
import { UserOperationLogEntity } from '../entities/user-operation-log.entity';
import { UserLoginLogEntity } from '../entities/user-login-log.entity';
import { getRequestIp } from '../../common/request-context';
import { DepositRecordEntity } from '../../deposit/entities/deposit-record.entity';
import { TradeOrderEntity } from '../entities/trade-order.entity';
import { OrderStatus } from '../entities/trade-order.entity';
import { resolveTimezone, getTradingDayUtcRange } from '../../common/trading-day';
import { normalizeCountryZh } from '../../common/country-name';
import { CountryConfigEntity } from '../../country-config/entities/country-config.entity';
import { UserService } from './user.service';
import { NotificationService } from '../../notification/notification.service';
import { TrackService } from '../../track/track.service';
import {
  KYC_ADDRESS_REJECT_REASONS,
  KYC_IDENTITY_REJECT_REASONS,
} from '../../common/kyc-reject-reasons';
import { RejectReasonService, reasonI18nToVars } from '../../common/reject-reason.service';

/** 草稿可保存字段白名单（与 H5 AccountOpenData 对齐） */
const TEXT_FIELDS = [
  'country',
  'nationality',
  'inviteCode',
  'fullName',
  'birthDate',
  'language',
  'employmentStatus',
  'industry',
  'jobTitle',
  'sourceOfFunds',
  'companyName',
  'idType',
  'idNumber',
  'detailAddress',
  'city',
  'zipCode',
] as const;

const IMAGE_FIELDS = ['idFront', 'idBack', 'selfie', 'addressProof'] as const;

const JSON_FIELDS = ['investAnswers', 'investAnswersDisplay', 'knowledgeAnswers'] as const;

const BOOL_FIELDS = ['acceptNotUs', 'acceptPrivacy', 'acceptNotPep'] as const;

/** 知识评估题目文案（管理端展示用） */
const KNOWLEDGE_QUESTION_TEXT: Record<string, string> = {
  q1: '二元期权的收益与亏损金额是预先固定的，与标的资产的价格涨跌幅度无关。',
  q2: '交易二元期权并不赋予您持有标的资产的权利，您仅拥有在到期时获得固定回报（或损失）的权利。',
};

/** 适用性评估题目文案（管理端展示用，与 H5 题干一致） */
const INVEST_QUESTION_TEXT: Record<string, string> = {
  goal: '您开通此交易账户的主要目的是什么?',
  income: '您的年收入是多少?',
  savings: '您的储蓄、投资及证券价值（不包括物业）是?',
  annualInvest: '您打算每年投资多少?',
};

/** 资产档位阈值（与前端 AssessSteps ASSET_THRESHOLDS 保持一致） */
const INVEST_ASSET_THRESHOLDS: Record<string, { income: number[]; savings: number[]; invest: number[] }> = {
  VND: {
    income: [10_000_000, 60_000_000, 2_200_000_000, 3_200_000_000],
    savings: [5_000_000, 50_000_000, 2_000_000_000, 9_000_000_000],
    invest: [120_000_000, 2_400_000_000, 12_200_000_000],
  },
  AUD: {
    income: [500, 3_000, 110_000, 160_000],
    savings: [250, 2_500, 100_000, 450_000],
    invest: [6_000, 120_000, 600_000],
  },
  USD: {
    income: [500, 3_000, 110_000, 160_000],
    savings: [250, 2_500, 100_000, 450_000],
    invest: [6_000, 120_000, 600_000],
  },
};

/** 居住国家（库中存中文名）→ 展示货币：越南 VND、澳大利亚 AUD，其余 USD */
const INVEST_CURRENCY_BY_COUNTRY: Record<string, string> = {
  越南: 'VND',
  澳大利亚: 'AUD',
};

const fmtAmount = (n: number) => n.toLocaleString('en-US');

const fmtTime = (time: Date | null | undefined): string => {
  if (!time) return '';
  const d = new Date(time);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

export interface AccountOpenSaveBody {
  step?: string;
  data?: Record<string, any>;
  identitySkipped?: boolean;
  addressSkipped?: boolean;
  /** 用户在身份验证步骤显式点击"下一步/重新提交"：本次保存触发 KYC 进入审核流 */
  submitIdentity?: boolean;
  /** 用户在地址验证步骤显式点击"提交"：本次保存触发地址审核进入审核流 */
  submitAddress?: boolean;
}

@Injectable()
export class AccountOpenService {
  private readonly logger = new Logger(AccountOpenService.name);

  constructor(
    @InjectRepository(UserAccountOpenEntity)
    private readonly openRepository: Repository<UserAccountOpenEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(UserAccountEntity)
    private readonly accountRepository: Repository<UserAccountEntity>,
    @InjectRepository(UserIdentityEntity)
    private readonly identityRepository: Repository<UserIdentityEntity>,
    @InjectRepository(DepositRecordEntity)
    private readonly depositRepository: Repository<DepositRecordEntity>,
    @InjectRepository(TradeOrderEntity)
    private readonly tradeOrderRepository: Repository<TradeOrderEntity>,
    private readonly notificationService: NotificationService,
    private readonly trackService: TrackService,
    @InjectRepository(UserOperationLogEntity)
    private readonly operationLogRepository: Repository<UserOperationLogEntity>,
    @InjectRepository(UserLoginLogEntity)
    private readonly loginLogRepository: Repository<UserLoginLogEntity>,
    private readonly userService: UserService,
    private readonly rejectReasonService: RejectReasonService,
  ) {}

  /** 读取用户开户数据（草稿） */
  async getForUser(userId: number): Promise<UserAccountOpenEntity | null> {
    return this.openRepository.findOne({ where: { userId } });
  }

  /**
   * 登录后开户门禁（APP 直进 vs 跳转开户流程）：
   * 身份验证之前的步骤（国家/个人信息/就业信息/适用性评估/知识评估）全部完成 → 'app'
   * （可直接进入 APP，剩余的身份/地址验证稍后在开户流程内继续完成）；
   * 任一未完成 → 'account-open'（跳转开户流程，页面按草稿自动续到对应步骤）。
   * 各步骤完成口径与 H5 步骤顺序锁定（isStepComplete）一致。
   */
  async getAccountOpenGate(
    userId: number,
  ): Promise<{ country: string | null; accountOpenGate: 'app' | 'account-open' }> {
    const open = await this.openRepository.findOne({ where: { userId } });
    const country = open?.country || null;
    // 个人信息：完整姓名 + 出生日期
    const personalComplete = Boolean(open?.fullName?.trim() && open?.birthDate);
    // 就业信息：就业状态 + 资金来源；在职/自营另需行业与职位
    const employed =
      open?.employmentStatus === 'employed' || open?.employmentStatus === 'selfEmployed';
    const employmentComplete =
      Boolean(open?.employmentStatus && open?.sourceOfFunds) &&
      (!employed || Boolean(open?.industry && open?.jobTitle));
    // 适用性评估：投资目标 + 收入/积蓄/年投任一
    const invest = (open?.investAnswers ?? {}) as Record<string, string>;
    const suitabilityComplete =
      Boolean(invest.goal) &&
      ['income', 'savings', 'annualInvest'].some((key) => invest[key] !== undefined);
    // 知识评估：答案默认选中"正确"，仅在明确答错时视为未完成（与 H5 口径一致）
    const knowledge = (open?.knowledgeAnswers ?? {}) as Record<string, string>;
    const knowledgeComplete =
      (knowledge.q1 ?? 'true') === 'true' && (knowledge.q2 ?? 'true') === 'true';
    const preIdentityComplete =
      Boolean(country) &&
      personalComplete &&
      employmentComplete &&
      suitabilityComplete &&
      knowledgeComplete;
    return { country, accountOpenGate: preIdentityComplete ? 'app' : 'account-open' };
  }

  /**
   * 草稿保存/提交（upsert 合并，前端每步自动调用）
   * - 仅在用户显式提交（submitIdentity/submitAddress 标记）且材料齐全时进入审核流；
   *   未提交(-1)→待审核或按国家配置自动通过，已拒绝(2)→重新审核。仅保存草稿不改变审核状态
   * - step=done → 标记完成开户并记录提交时间
   */
  async save(userId: number, body: AccountOpenSaveBody): Promise<UserAccountOpenEntity> {
    let record = await this.openRepository.findOne({ where: { userId } });
    if (!record) {
      record = this.openRepository.create({ userId, kycStatus: -1, addressStatus: -1 });
    }

    const data = body.data ?? {};
    for (const key of TEXT_FIELDS) {
      if (typeof data[key] === 'string' && data[key] !== '') {
        record[key] = data[key];
      }
    }
    // 国家/国籍归一化：历史版本草稿可能存 ISO 码（如 'VN'）或英文名，统一落中文名，
    // 保证后台列表/详情、本币换算与今日盈亏时区归日的口径一致
    if (typeof record.country === 'string' && record.country) {
      record.country = normalizeCountryZh(record.country) ?? record.country;
    }
    if (typeof record.nationality === 'string' && record.nationality) {
      record.nationality = normalizeCountryZh(record.nationality) ?? record.nationality;
    }
    for (const key of IMAGE_FIELDS) {
      if (typeof data[key] === 'string') {
        record[key] = data[key] || null;
      }
    }
    const writable = record as unknown as Record<string, unknown>;
    for (const key of JSON_FIELDS) {
      if (data[key] !== undefined && data[key] !== null) {
        // 评估答案增量深合并（前端每步可能只传部分题目，避免覆盖已有答案）
        writable[key] = {
          ...((writable[key] as Record<string, unknown> | undefined) ?? {}),
          ...(data[key] as Record<string, unknown>),
        };
      }
    }
    for (const key of BOOL_FIELDS) {
      if (typeof data[key] === 'boolean') {
        record[key] = data[key] ? 1 : 0;
      }
    }
    if (body.identitySkipped !== undefined) {
      record.identitySkipped = body.identitySkipped ? 1 : 0;
    }
    if (body.addressSkipped !== undefined) {
      record.addressSkipped = body.addressSkipped ? 1 : 0;
    }

    if (body.step) {
      record.currentStep = body.step;
    }

    // 步骤顺序校验：前置步骤未完成（未保存数据）时不允许保存后置步骤的数据
    this.assertStepOrder(record, body.step);

    // KYC 状态流转：仅在用户显式提交（点击"下一步/重新提交"按钮，body.submitIdentity=true）
    // 且材料齐全时才进入审核流（未提交(-1)→待审核或按国家配置自动通过，已拒绝(2)→重新审核）。
    // 仅保存草稿（上传材料、浏览页面、离开流程）不改变审核状态。
    // 护照只有资料页：不要求背面；身份证/驾驶证要求正反面齐全
    const identityComplete = Boolean(
      record.idNumber && record.idFront && (record.idType === 'passport' || record.idBack),
    );
    if (identityComplete && body.submitIdentity === true && (record.kycStatus === -1 || record.kycStatus === 2)) {
      const autoIdentity = await this.resolveAutoReview(record.country, 'identity');
      if (autoIdentity) {
        record.kycStatus = 1;
        record.kycRemark = '系统自动审核通过';
      } else {
        record.kycStatus = 0;
        record.kycRemark = null;
      }
      await this.syncIdentityRecord(record, autoIdentity);
    }

    // 地址审核状态流转：仅在用户显式提交（点击"提交"按钮，body.submitAddress=true）且
    // 证明材料齐全时才进入审核流，仅保存草稿不改变审核状态
    const addressComplete = Boolean(record.detailAddress && record.addressProof);
    if (addressComplete && body.submitAddress === true && (record.addressStatus === -1 || record.addressStatus === 2)) {
      const autoAddress = await this.resolveAutoReview(record.country, 'address');
      if (autoAddress) {
        record.addressStatus = 1;
        record.addressRemark = '系统自动审核通过';
      } else {
        record.addressStatus = 0;
        record.addressRemark = null;
      }
    }

    if (body.step === 'done') {
      record.submitted = 1;
      record.submitTime = new Date();
    }

    const saved = await this.openRepository.save(record);

    // 邀请关系绑定：填写了邀请码且尚未绑定时尝试绑定（一次性，无效码静默跳过不阻断开户）
    await this.tryBindInviter(userId, typeof data.inviteCode === 'string' ? data.inviteCode : null);

    return saved;
  }

  /**
   * 步骤顺序校验：开户流程按 国家 → 个人 → 就业 → 适用性 → 知识 → 身份 → 地址 固定顺序，
   * 保存后置步骤数据前要求前置步骤的数据已在库中（或已标记跳过）。
   * 校验基于合并后的记录（当前请求 + 已保存数据），不通过抛 BadRequest，不落库。
   */
  private assertStepOrder(record: UserAccountOpenEntity, step?: string): void {
    const order = ['country', 'personal', 'employment', 'suitability', 'knowledge', 'identity', 'address', 'done'];
    const index = step ? order.indexOf(step) : -1;
    if (index < 1) return; // country 或未带 step 的首次保存无需校验
    const done = (condition: boolean, message: string) => {
      if (!condition) throw new BadRequestException(message);
    };
    const investAnswers = (record.investAnswers ?? {}) as Record<string, string>;
    const knowledgeAnswers = (record.knowledgeAnswers ?? {}) as Record<string, string>;
    // personal(index1) 需要已选国家/地区
    if (index >= 1) done(Boolean(record.country), '请先完成国家/地区选择');
    // employment(index2) 需要个人信息（姓名+出生日期）
    if (index >= 2) done(Boolean(record.fullName && record.birthDate), '请先完成个人信息');
    // suitability(index3) 需要就业信息（在职/自营需行业与职位）
    if (index >= 3) {
      const employed = record.employmentStatus === 'employed' || record.employmentStatus === 'selfEmployed';
      done(
        Boolean(record.employmentStatus && record.sourceOfFunds && (!employed || (record.industry && record.jobTitle))),
        '请先完成就业信息',
      );
    }
    // knowledge(index4) 需要适用性评估（开户目的 + 资产信息任一项）
    if (index >= 4) {
      done(
        Boolean(investAnswers.goal) && ['income', 'savings', 'annualInvest'].some((key) => investAnswers[key] !== undefined),
        '请先完成适用性评估',
      );
    }
    // identity(index5) 需要知识评估（两题均已作答）
    if (index >= 5) done(Boolean(knowledgeAnswers.q1 && knowledgeAnswers.q2), '请先完成知识评估');
    // address(index6) 需要身份验证（资料齐全或已跳过）
    if (index >= 6) {
      done(
        Boolean(
          record.identitySkipped
            || (record.idType && record.idNumber && record.idFront
              && (record.idType === 'passport' || record.idBack)),
        ),
        '请先完成身份验证',
      );
    }
    // done(index7) 需要地址验证（材料齐全或已跳过）
    if (index >= 7) {
      done(Boolean(record.addressSkipped || (record.detailAddress && record.addressProof)), '请先完成地址验证');
    }
  }

  /** 尝试绑定邀请关系（已绑定/无码/无效码静默跳过） */
  private async tryBindInviter(userId: number, code: string | null): Promise<void> {
    const normalized = (code || '').trim().toUpperCase();
    if (!normalized) return;
    try {
      await this.userService.bindInviter(userId, normalized);
      this.logger.log(`用户 ${userId} 已绑定邀请关系（邀请码 ${normalized}）`);
    } catch {
      // 无效码/重复绑定不阻断开户草稿保存，前端已有实时校验提示
    }
  }

  /**
   * 解析用户现居国家的 KYC 自动审核开关（CFG-005）
   * - user_account_open.country 存中文国名（normalizeCountryZh 归一化），按 countryNameZh 匹配国家配置
   * - kind='identity' → identityReviewAuto；kind='address' → addressReviewAuto；无配置/未开启返回 false（保持人工审核）
   */
  private async resolveAutoReview(
    country: string | null | undefined,
    kind: 'identity' | 'address',
  ): Promise<boolean> {
    if (!country) return false;
    try {
      const config = await this.openRepository.manager
        .getRepository(CountryConfigEntity)
        .findOne({ where: { countryNameZh: country } });
      if (!config) return false;
      return kind === 'identity' ? Number(config.identityReviewAuto) === 1 : Number(config.addressReviewAuto) === 1;
    } catch {
      return false;
    }
  }

  /** 提交身份资料时同步写入 user_identities（兼容既有身份审核列表）；autoApproved=开启自动审核时直接置为已通过 */
  private async syncIdentityRecord(record: UserAccountOpenEntity, autoApproved = false): Promise<void> {
    await this.identityRepository.save(
      this.identityRepository.create({
        userId: record.userId,
        name: record.fullName ?? record.idNumber ?? '',
        idNumber: record.idNumber ?? '',
        idFrontImage: record.idFront ?? '',
        idBackImage: record.idBack ?? '',
        selfieImage: record.selfie ?? '',
        status: autoApproved ? 1 : 0,
        remark: autoApproved ? '系统自动审核通过' : null,
      }),
    );
  }

  // ── 管理端 ──

  /** 用户列表（分页/搜索，MockUser 形状供管理端直接渲染） */
  async listUsers(params: {
    page?: number;
    limit?: number;
    search?: string;
    status?: number;
    kycStatus?: number;
  }) {
    const safePage = Math.max(Number(params.page) || 1, 1);
    const safeLimit = Math.min(Math.max(Number(params.limit) || 20, 1), 100);

    const qb = this.userRepository.createQueryBuilder('u');
    // 后台用户管理只展示业务用户，管理员登录账号（role=admin）不进入列表
    qb.andWhere("u.role != 'admin'");
    const search = params.search?.trim();
    if (search) {
      qb.andWhere(
        '(CAST(u.id AS CHAR) LIKE :kw OR u.phone LIKE :kw OR u.email LIKE :kw OR u.nickname LIKE :kw OR u.username LIKE :kw)',
        { kw: `%${search}%` },
      );
    }
    if (params.status === 0 || params.status === 1) {
      qb.andWhere('u.status = :status', { status: params.status });
    }
    if (params.kycStatus !== undefined && params.kycStatus !== null && !Number.isNaN(params.kycStatus)) {
      qb.leftJoin(UserAccountOpenEntity, 'ao', 'ao.userId = u.id');
      if (Number(params.kycStatus) === -1) {
        qb.andWhere('(ao.kycStatus = -1 OR ao.kycStatus IS NULL)');
      } else {
        qb.andWhere('ao.kycStatus = :kyc', { kyc: params.kycStatus });
      }
    }
    qb.orderBy('u.createTime', 'DESC');

    const total = await qb.getCount();
    const users = await qb
      .skip((safePage - 1) * safeLimit)
      .take(safeLimit)
      .getMany();

    return {
      records: await this.enrichUsers(users),
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
    };
  }

  /**
   * 用户列表 CSV 流式导出：按主键游标分批（1000/批），复用 listUsers 同款筛选与 enrich 逻辑，
   * 逐批写响应流。百万级用户导出时服务端内存占用恒定（仅单批数据），替代前端拼全量数据的方式。
   * 顺序为 id 升序（导出与列表的 createTime 排序无关，游标走主键保证分批稳定）。
   */
  async exportUsersCsvStream(
    params: { search?: string; status?: number; kycStatus?: number },
    res: import('express').Response,
  ): Promise<void> {
    const header = [
      '用户ID', '昵称', '手机号', '邮箱', '国家地区', '注册渠道',
      '实名状态', '状态', '实际余额', '赠金余额', '累计入金', '累计出金', '注册时间',
    ];
    const KYC_TEXT: Record<number, string> = { [-1]: '未提交', 0: '待审核', 1: '已通过', 2: '已拒绝' };
    const CHANNEL_TEXT: Record<string, string> = {
      phone: '手机', email: '邮箱', google: 'Google', facebook: 'Facebook',
    };
    const esc = (value: unknown): string => {
      const text = value === null || value === undefined ? '' : String(value);
      return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="users_${new Date().toISOString().slice(0, 10)}.csv"`,
    );
    res.write('\uFEFF' + header.join(',') + '\n');

    const pageSize = 1000;
    let lastId = 0;
    for (;;) {
      const qb = this.userRepository.createQueryBuilder('u');
      qb.andWhere("u.role != 'admin'");
      const search = params.search?.trim();
      if (search) {
        qb.andWhere(
          '(CAST(u.id AS CHAR) LIKE :kw OR u.phone LIKE :kw OR u.email LIKE :kw OR u.nickname LIKE :kw OR u.username LIKE :kw)',
          { kw: `%${search}%` },
        );
      }
      if (params.status === 0 || params.status === 1) {
        qb.andWhere('u.status = :status', { status: params.status });
      }
      if (params.kycStatus !== undefined && params.kycStatus !== null && !Number.isNaN(params.kycStatus)) {
        qb.leftJoin(UserAccountOpenEntity, 'ao', 'ao.userId = u.id');
        if (Number(params.kycStatus) === -1) {
          qb.andWhere('(ao.kycStatus = -1 OR ao.kycStatus IS NULL)');
        } else {
          qb.andWhere('ao.kycStatus = :kyc', { kyc: params.kycStatus });
        }
      }
      qb.andWhere('u.id > :lastId', { lastId }).orderBy('u.id', 'ASC').take(pageSize);
      const users = await qb.getMany();
      if (users.length === 0) break;
      lastId = users[users.length - 1].id;

      const enriched = await this.enrichUsers(users);
      for (const item of enriched) {
        res.write(
          [
            item.id,
            item.nickname,
            item.phone,
            item.email,
            item.profile.nationality || '未知',
            CHANNEL_TEXT[item.registerChannel] ?? item.registerChannel,
            KYC_TEXT[item.kycStatus] ?? String(item.kycStatus),
            item.status === 1 ? '正常' : '禁用',
            item.realAccount.balance,
            item.realAccount.bonusUnlocked,
            item.realAccount.totalDeposit,
            item.realAccount.totalWithdrawal,
            item.createTime,
          ]
            .map(esc)
            .join(',') + '\n',
        );
      }
      if (users.length < pageSize) break;
    }
    res.end();
  }

  /** 管理端用户详情（含开户信息） */
  async getUserDetail(userId: number) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    const [record] = await this.enrichUsers([user]);
    return record;
  }

  /** 管理端：某用户的下级邀请列表 */
  async listInvitees(userId: number) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    const invitees = await this.userService.findInvitees(userId);
    return invitees.map((invitee) => ({
      id: invitee.id,
      nickname: invitee.nickname,
      phone: invitee.phone,
      email: invitee.email,
      registerChannel: invitee.registerChannel
        ?? (invitee.googleId
          ? 'google'
          : invitee.facebookId
            ? 'facebook'
            : invitee.phone
              ? 'phone'
              : 'email'),
      status: invitee.status,
      createTime: fmtTime(invitee.createTime),
      invitedAt: invitee.invitedAt ? fmtTime(invitee.invitedAt) : null,
    }));
  }

  /** 管理端：启用/禁用用户账户（契约：POST /admin/users/:id/status），原因落库 + 操作日志；reasonKey 供 APP 登录报错多语言展示 */
  async updateStatus(
    userId: number,
    status: 0 | 1,
    reason?: string,
    reasonKey?: string,
    operator?: { id?: number; name?: string },
  ) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    if (user.role === 'admin' && status === 0) {
      throw new BadRequestException('不能禁用管理员账户');
    }
    user.status = status;
    // 禁用原因落库：reasonKey 多语言标识（APP 登录报错翻译用）+ 中文文案兜底；启用时清空
    user.disableReasonKey = status === 0 ? reasonKey?.trim() || null : null;
    user.disableReason = status === 0 ? reason?.trim() || null : null;
    await this.userRepository.save(user);

    // 操作日志落库（禁用原因必带，启用记录操作）
    await this.recordOperation(
      userId,
      operator,
      '账户状态变更',
      status === 1 ? '账户启用' : `账户禁用（原因：${reason?.trim() || '未填写'}）`,
    );

    return { id: user.id, status: user.status };
  }

  /**
   * 管理端：设置/解除「禁止出入金」限制（契约：POST /admin/users/:id/deposit-ban { enabled, reasonKey, reason }）
   * 高危操作：原因 reasonKey 落库（APP 入金报错按用户语言翻译）+ 文案兜底，变更必落操作日志
   */
  async setDepositBan(
    userId: number,
    enabled: boolean,
    reason?: string,
    reasonKey?: string,
    operator?: { id?: number; name?: string },
  ) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    user.depositBanStatus = enabled ? 1 : 0;
    user.depositBanReasonKey = enabled ? reasonKey?.trim() || null : null;
    user.depositBanReason = enabled ? reason?.trim() || null : null;
    await this.userRepository.save(user);

    await this.recordOperation(
      userId,
      operator,
      '出入金限制',
      enabled ? `禁止出入金（原因：${reason?.trim() || '未填写'}）` : '解除禁止出入金',
    );

    return {
      id: user.id,
      depositBanStatus: user.depositBanStatus,
      depositBanReasonKey: user.depositBanReasonKey,
      depositBanReason: user.depositBanReason,
    };
  }

  /**
   * 管理端：设置/解除「禁止交易」限制（契约：POST /admin/users/:id/trade-ban { enabled, reasonKey, reason }）
   * 仅限定真实账户的交易限制（模拟账户不受影响）；高危操作，变更必落操作日志
   */
  async setTradeBan(
    userId: number,
    enabled: boolean,
    reason?: string,
    reasonKey?: string,
    operator?: { id?: number; name?: string },
  ) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    user.tradeBanStatus = enabled ? 1 : 0;
    user.tradeBanReasonKey = enabled ? reasonKey?.trim() || null : null;
    user.tradeBanReason = enabled ? reason?.trim() || null : null;
    await this.userRepository.save(user);

    await this.recordOperation(
      userId,
      operator,
      '交易限制',
      enabled ? `禁止交易-仅真实账户（原因：${reason?.trim() || '未填写'}）` : '解除禁止交易',
    );

    return {
      id: user.id,
      tradeBanStatus: user.tradeBanStatus,
      tradeBanReasonKey: user.tradeBanReasonKey,
      tradeBanReason: user.tradeBanReason,
    };
  }

  /**
   * 记录用户操作日志（管理端敏感操作审计：状态变更/实名审核/地址审核/资金调账等）
   */
  async recordOperation(
    userId: number,
    operator: { id?: number | string; name?: string } | undefined,
    action: string,
    detail: string,
    opts?: { orderNo?: string | null; ip?: string | null },
  ) {
    try {
      // 兼容双身份：staff JWT 的 id 为 'staff:{n}' 字符串，legacy 管理员为数字 users.id；
      // operator_id 列为 int，统一归一化为数字，无法解析时记 null
      const rawId = operator?.id;
      let operatorId: number | null = null;
      if (typeof rawId === 'number' && Number.isFinite(rawId)) {
        operatorId = rawId;
      } else if (typeof rawId === 'string' && rawId.startsWith('staff:')) {
        const parsed = Number(rawId.slice('staff:'.length));
        if (Number.isFinite(parsed)) operatorId = parsed;
      }
      const log = this.operationLogRepository.create({
        userId,
        operatorId,
        operatorName: operator?.name?.trim() || '管理员',
        action,
        detail: detail.slice(0, 255),
        orderNo: opts?.orderNo?.trim() || null,
        ip: opts?.ip?.trim() || getRequestIp() || null,
      });
      await this.operationLogRepository.save(log);
    } catch (error) {
      // 日志失败不阻断主流程，但需留痕排查
      this.logger.error(`写入用户操作日志失败: userId=${userId}, action=${action}, ${error.message}`);
    }
  }

  /** 管理端：用户操作日志（按时间倒序，AuditTab 同源展示） */
  async listAuditLogs(userId: number, limit = 100) {
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);
    const logs = await this.operationLogRepository.find({
      where: { userId },
      order: { createTime: 'DESC' },
      take: safeLimit,
    });
    return logs.map((log) => this.auditLogDto(log));
  }

  /** 管理端：审计日志检索（按单号/用户/动作过滤，出金/入金审核按单号完整追溯入口） */
  async listAuditLogsFiltered(query: { orderNo?: string; userId?: number; action?: string; limit?: number }) {
    const safeLimit = Math.min(Math.max(Number(query.limit) || 100, 1), 200);
    const where: Record<string, any> = {};
    if (query.orderNo?.trim()) where.orderNo = query.orderNo.trim();
    if (Number.isFinite(query.userId)) where.userId = Number(query.userId);
    if (query.action?.trim()) where.action = query.action.trim();
    const logs = await this.operationLogRepository.find({
      where,
      order: { createTime: 'DESC' },
      take: safeLimit,
    });
    return logs.map((log) => this.auditLogDto(log));
  }

  /** 审计日志 DTO：含操作人/时间/IP/动作/意见与关联单号 */
  private auditLogDto(log: UserOperationLogEntity) {
    return {
      id: log.id,
      userId: log.userId,
      time: fmtTime(log.createTime),
      operatorName: log.operatorName,
      action: log.action,
      detail: log.detail,
      orderNo: log.orderNo,
      ip: log.ip,
    };
  }

  /** 管理端：登录日志（安全页展示），UA 简单解析设备与浏览器 */
  async listLoginLogs(userId: number, limit = 50) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const logs = await this.loginLogRepository.find({
      where: { userId },
      order: { createTime: 'DESC' },
      take: safeLimit,
    });
    return logs.map((log) => {
      const ua = log.userAgent ?? '';
      const browser = /Edg\//.test(ua)
        ? 'Edge'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : /Firefox\//.test(ua)
              ? 'Firefox'
              : ua && ua !== '-' ? '其他' : '-';
      const device = /iPhone/.test(ua)
        ? 'iPhone'
        : /iPad/.test(ua)
          ? 'iPad'
          : /Android/.test(ua)
            ? 'Android'
            : /Macintosh/.test(ua)
              ? 'Mac'
              : /Windows/.test(ua)
                ? 'Windows'
                : ua && ua !== '-' ? '其他设备' : '-';
      return {
        id: log.id,
        time: fmtTime(log.createTime),
        location: '',
        ip: log.ip,
        device,
        deviceId: log.deviceId ?? '-',
        browser,
        result: log.result === 1 ? 'success' : 'fail',
        remark: log.remark,
        channel: log.channel,
      };
    });
  }

  /** 管理端：编辑用户基础资料（昵称/头像，后台修改后 APP 端 /user/info 同源生效） */
  async updateProfile(
    userId: number,
    data: { nickname?: string; avatar?: string },
    operator?: { id?: number; name?: string },
  ) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    const changes: string[] = [];
    if (data.nickname !== undefined) {
      const nickname = data.nickname.trim();
      if (!nickname) {
        throw new BadRequestException('昵称不能为空');
      }
      if (nickname.length > 32) {
        throw new BadRequestException('昵称长度不能超过 32 个字符');
      }
      if (nickname !== user.nickname) {
        changes.push(`昵称：${user.nickname || '未设置'} → ${nickname}`);
        user.nickname = nickname;
      }
    }
    if (data.avatar !== undefined) {
      if (data.avatar && data.avatar.length > 512 * 1024) {
        throw new BadRequestException('头像数据过大，请压缩后重试');
      }
      if ((data.avatar || null) !== (user.avatar || null)) {
        changes.push(data.avatar ? '头像更新' : '头像清空');
        user.avatar = data.avatar || null;
      }
    }

    await this.userRepository.save(user);

    if (changes.length) {
      await this.recordOperation(userId, operator, '资料编辑', changes.join('；'));
    }
    return {
      id: user.id,
      nickname: user.nickname,
      avatar: user.avatar,
    };
  }

  /** 管理端：运营备注/标签保存（契约：PUT /admin/users/:id/remark { tags, note }），变更落操作日志 */
  async updateRemark(
    userId: number,
    data: { tags: string[]; note: string },
    operator?: { id?: number; name?: string },
  ) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }
    const tags = Array.isArray(data.tags)
      ? data.tags.map((tag) => String(tag).trim()).filter(Boolean)
      : [];
    if (tags.length > 10) {
      throw new BadRequestException('标签数量不能超过 10 个');
    }
    if (tags.some((tag) => tag.length > 20)) {
      throw new BadRequestException('单个标签不能超过 20 个字符');
    }
    const note = (data.note ?? '').toString().trim();
    if (note.length > 500) {
      throw new BadRequestException('备注不能超过 500 个字符');
    }
    if (!tags.length && !note) {
      throw new BadRequestException('标签与备注至少填写一项');
    }

    const beforeTags = user.adminTags ?? [];
    const beforeNote = (user.adminNote ?? '').trim();
    const changes: string[] = [];
    if (JSON.stringify(beforeTags) !== JSON.stringify(tags)) {
      changes.push(`标签：${beforeTags.length ? beforeTags.join('、') : '无'} → ${tags.length ? tags.join('、') : '无'}`);
    }
    if (beforeNote !== note) {
      changes.push(`备注：${beforeNote || '无'} → ${note || '无'}`);
    }

    user.adminTags = tags.length ? tags : null;
    user.adminNote = note || null;
    await this.userRepository.save(user);

    if (changes.length) {
      await this.recordOperation(userId, operator, '运营备注', changes.join('；'));
    }
    return {
      tags,
      note,
      updateTime: fmtTime(user.updateTime),
    };
  }

  /** KYC 审核 */
  async reviewIdentity(
    userId: number,
    action: 'approve' | 'reject',
    remark?: string,
  ): Promise<UserAccountOpenEntity> {
    const record = await this.getForUser(userId);
    if (!record) {
      throw new NotFoundException('该用户尚未提交开户资料');
    }
    record.kycStatus = action === 'approve' ? 1 : 2;
    record.kycRemark = action === 'reject'
      ? remark?.trim() || KYC_IDENTITY_REJECT_REASONS[KYC_IDENTITY_REJECT_REASONS.length - 1].key
      : null;

    // 同步最新一条身份认证记录的状态
    const latest = await this.identityRepository.findOne({
      where: { userId },
      order: { createTime: 'DESC' },
    });
    if (latest) {
      latest.status = record.kycStatus;
      latest.remark = record.kycRemark;
      await this.identityRepository.save(latest);
    }

    const saved = await this.openRepository.save(record);
    // kyc_review_result：KYC 审核出结果（服务端口径），result=approved 时推进生命周期 kyc_passed
    void this.trackService.trackServer('kyc_review_result', userId, {
      result: action === 'approve' ? 'approved' : 'rejected',
      reject_reason: action === 'approve' ? '' : record.kycRemark ?? '',
      review_type: 'identity',
    });
    // V1/V2：身份认证审核结果推送（拒绝原因命中字典时按用户语言渲染 {reason}）
    const reasonI18n = action === 'approve' ? null : await this.rejectReasonService.resolveI18n('kyc_identity', record.kycRemark);
    void this.notificationService.push({
      userIds: [userId],
      templateCode: action === 'approve' ? 'kyc_identity_approved' : 'kyc_identity_rejected',
      vars: action === 'approve'
        ? {}
        : { reason: reasonI18n?.['en'] ?? record.kycRemark ?? '' },
      varsI18n: reasonI18nToVars(reasonI18n),
      bizKey: `kyc_identity:${userId}:${action}:${saved.updateTime ? new Date(saved.updateTime).getTime() : Date.now()}`,
    });
    return saved;
  }

  /** 地址验证审核 */
  async reviewAddress(
    userId: number,
    action: 'approve' | 'reject',
    remark?: string,
  ): Promise<UserAccountOpenEntity> {
    const record = await this.getForUser(userId);
    if (!record) {
      throw new NotFoundException('该用户尚未提交开户资料');
    }
    record.addressStatus = action === 'approve' ? 1 : 2;
    record.addressRemark = action === 'reject'
      ? remark?.trim() || KYC_ADDRESS_REJECT_REASONS[KYC_ADDRESS_REJECT_REASONS.length - 1].key
      : null;
    const saved = await this.openRepository.save(record);
    // V3/V4：地址认证审核结果推送（拒绝原因命中字典时按用户语言渲染 {reason}）
    const reasonI18n = action === 'approve' ? null : await this.rejectReasonService.resolveI18n('kyc_address', record.addressRemark);
    void this.notificationService.push({
      userIds: [userId],
      templateCode: action === 'approve' ? 'kyc_address_approved' : 'kyc_address_rejected',
      vars: action === 'approve'
        ? {}
        : { reason: reasonI18n?.['en'] ?? record.addressRemark ?? '' },
      varsI18n: reasonI18nToVars(reasonI18n),
      // 跳转定位参数：地址被拒的消息点击后进开户流程地址认证重提页（前端按 params.step 分流）
      jumpParams: action === 'reject' ? { step: 'address' } : undefined,
      bizKey: `kyc_address:${userId}:${action}:${saved.updateTime ? new Date(saved.updateTime).getTime() : Date.now()}`,
    });
    return saved;
  }

  /** 聚合开户信息/账户/最近入金与交易时间，输出管理端列表所需形状 */
  private async enrichUsers(users: UserEntity[]) {
    if (!users.length) return [];
    const ids = users.map((u) => u.id);

    const [opens, accounts, depositTimes, tradeTimes] = await Promise.all([
      this.openRepository.find({ where: { userId: In(ids) } }),
      this.accountRepository.find({ where: { userId: In(ids) } }),
      this.depositRepository
        .createQueryBuilder('d')
        .select('d.userId', 'userId')
        .addSelect('MAX(d.createTime)', 'time')
        .where('d.status = 1')
        .andWhere('d.userId IN (:...ids)', { ids })
        .groupBy('d.userId')
        .getRawMany<{ userId: number; time: Date }>(),
      this.tradeOrderRepository
        .createQueryBuilder('t')
        .select('t.userId', 'userId')
        .addSelect('t.accountType', 'accountType')
        .addSelect('MAX(t.created_at)', 'time')
        .where('t.userId IN (:...ids)', { ids })
        .groupBy('t.userId')
        .addGroupBy('t.accountType')
        .getRawMany<{ userId: number; accountType: string; time: Date }>(),
    ]);

    const openMap = new Map(opens.map((item) => [item.userId, item]));
    // 账户按 (userId, accountType) 建索引：真实/模拟账户各归各位，缺账户时用零值兜底
    const realAccountMap = new Map(
      accounts.filter((item) => item.accountType === AccountType.REAL).map((item) => [item.userId, item]),
    );
    const demoAccountMap = new Map(
      accounts.filter((item) => item.accountType === AccountType.DEMO).map((item) => [item.userId, item]),
    );
    const depositMap = new Map(depositTimes.map((item) => [Number(item.userId), item.time]));

    // 邀请关系：下级人数统计 + 邀请人昵称
    const [inviteeCounts, inviterRows] = await Promise.all([
      this.userRepository
        .createQueryBuilder('iu')
        .select('iu.inviterId', 'inviterId')
        .addSelect('COUNT(*)', 'cnt')
        .where('iu.inviterId IN (:...ids)', { ids })
        .groupBy('iu.inviterId')
        .getRawMany<{ inviterId: number; cnt: string }>(),
      this.userRepository.find({
        where: { inviterId: In(ids) },
        select: ['id', 'inviterId'],
      }),
    ]);
    const inviterIds = [...new Set(inviterRows.map((row) => row.inviterId).filter((id): id is number => !!id))];
    const inviters = inviterIds.length ? await this.userRepository.findByIds(inviterIds) : [];
    const inviteeCountMap = new Map(inviteeCounts.map((item) => [Number(item.inviterId), Number(item.cnt)]));
    const inviterMap = new Map(inviters.map((item) => [item.id, item]));
    const realTradeMap = new Map(
      tradeTimes.filter((t) => t.accountType === AccountType.REAL).map((t) => [Number(t.userId), t.time]),
    );
    const demoTradeMap = new Map(
      tradeTimes.filter((t) => t.accountType === AccountType.DEMO).map((t) => [Number(t.userId), t.time]),
    );

    // 今日盈亏（真实/模拟）：按各用户国家时区的交易日（本地 00:00–24:00）统计已平仓订单盈亏。
    // 取近 48h 已平仓订单（覆盖 ±14h 时区），JS 内按各用户本地日窗口过滤求和（列表与详情同源）。
    const pnlSince = new Date(Date.now() - 48 * 3600 * 1000);
    const pnlRows = await this.tradeOrderRepository
      .createQueryBuilder('t')
      .select('t.userId', 'userId')
      .addSelect('t.accountType', 'accountType')
      .addSelect('t.closeTime', 'closeTime')
      .addSelect('t.profitLoss', 'profitLoss')
      .where('t.userId IN (:...ids)', { ids })
      .andWhere('t.status = :closed', { closed: OrderStatus.CLOSED })
      .andWhere('t.closeTime >= :since', { since: pnlSince })
      .getRawMany<{ userId: number; accountType: string; closeTime: Date | string; profitLoss: string }>();
    // userId → 该用户时区交易日 UTC 区间（仅对近 48h 有平仓单的用户计算）
    const pnlRangeCache = new Map<number, { start: Date; end: Date }>();
    const rangeOfUser = (userId: number) => {
      let range = pnlRangeCache.get(userId);
      if (!range) {
        const country = openMap.get(userId)?.country;
        range = getTradingDayUtcRange(resolveTimezone(country));
        pnlRangeCache.set(userId, range);
      }
      return range;
    };
    const todayPnlMap = new Map<number, { real: number; demo: number }>();
    for (const row of pnlRows) {
      const userId = Number(row.userId);
      const { start, end } = rangeOfUser(userId);
      const closeTime = new Date(row.closeTime);
      if (closeTime < start || closeTime >= end) continue;
      const entry = todayPnlMap.get(userId) ?? { real: 0, demo: 0 };
      const pnl = Number(row.profitLoss || 0);
      if (row.accountType === AccountType.REAL) entry.real += pnl;
      else entry.demo += pnl;
      todayPnlMap.set(userId, entry);
    }

    const emptyAccount = (accountType: 'real' | 'demo', currency: string) => ({
      accountType,
      balance: 0,
      frozenBalance: 0,
      totalDeposit: 0,
      totalWithdrawal: 0,
      totalProfit: 0,
      totalLoss: 0,
      currency,
      bonusUnlocked: 0,
      bonusFrozen: 0,
      bonusDeducted: 0,
      bonusPending: 0,
    });

    return users.map((user) => {
      const open = openMap.get(user.id);
      const realRow = realAccountMap.get(user.id);
      const demoRow = demoAccountMap.get(user.id);
      const registerChannel = user.registerChannel
        ?? (user.googleId
          ? 'google'
          : user.facebookId
            ? 'facebook'
            : user.phone
              ? 'phone'
              : 'email');

      return {
        id: user.id,
        username: user.username,
        phone: user.phone,
        email: user.email,
        nickname: user.nickname,
        avatar: user.avatar ?? null,
        registerChannel,
        status: user.status,
        role: user.role,
        // 账户限制状态（后台用户详情高危操作展示）：禁止出入金 / 禁止交易（仅真实账户）
        depositBanStatus: user.depositBanStatus ?? 0,
        depositBanReasonKey: user.depositBanReasonKey ?? null,
        depositBanReason: user.depositBanReason ?? null,
        tradeBanStatus: user.tradeBanStatus ?? 0,
        tradeBanReasonKey: user.tradeBanReasonKey ?? null,
        tradeBanReason: user.tradeBanReason ?? null,
        /** 登录密码状态（APP 修改密码 PUT /user/password/change 后同源刷新） */
        hasPassword: Boolean(user.password),
        createTime: fmtTime(user.createTime),
        lastLoginTime: null as string | null,
        lastDepositTime: depositMap.has(user.id) ? fmtTime(depositMap.get(user.id)) : null,
        lastRealTradeTime: realTradeMap.has(user.id) ? fmtTime(realTradeMap.get(user.id)) : null,
        lastDemoTradeTime: demoTradeMap.has(user.id) ? fmtTime(demoTradeMap.get(user.id)) : null,
        kycStatus: open?.kycStatus ?? -1,
        kycRemark: open?.kycRemark ?? null,
        ownInviteCode: user.inviteCode,
        inviterId: user.inviterId,
        inviterName: user.inviterId
          ? inviterMap.get(user.inviterId)?.nickname ?? `用户${user.inviterId}`
          : null,
        invitedAt: user.invitedAt ? fmtTime(user.invitedAt) : null,
        inviteeCount: inviteeCountMap.get(user.id) ?? 0,
        remark: {
          tags: Array.isArray(user.adminTags) ? user.adminTags : [],
          note: user.adminNote ?? '',
          updateTime: fmtTime(user.updateTime),
        },
        profile: this.profileOf(user, open),
        realAccount: realRow
          ? { ...emptyAccount('real', realRow.currency), ...realRow, accountType: 'real' }
          : emptyAccount('real', 'VND'),
        demoAccount: demoRow
          ? { ...emptyAccount('demo', demoRow.currency), ...demoRow, accountType: 'demo' }
          : emptyAccount('demo', 'USD'),
        // 今日盈亏（按用户国家时区交易日统计的已平仓订单盈亏）
        todayRealPnl: todayPnlMap.get(user.id)?.real ?? 0,
        todayDemoPnl: todayPnlMap.get(user.id)?.demo ?? 0,
      };
    });
  }

  /** 开户数据 → 管理端 profile 形状（language 取账号语言，注册时落库） */
  private profileOf(user: UserEntity, open: UserAccountOpenEntity | undefined) {
    const knowledgeAnswers = Object.entries(open?.knowledgeAnswers ?? {}).map(([key, value]) => ({
      question: KNOWLEDGE_QUESTION_TEXT[key] ?? key,
      answer: value,
    }));
    const investAnswers = open
      ? this.investAnswerRows(open.country, (open.investAnswers ?? {}) as Record<string, string>)
      : [];

    return {
      country: normalizeCountryZh(open?.country) ?? '',
      nationality: normalizeCountryZh(open?.nationality) ?? '',
      acceptNotUs: Boolean(open?.acceptNotUs),
      acceptPrivacy: Boolean(open?.acceptPrivacy),
      acceptNotPep: Boolean(open?.acceptNotPep),
      inviteCode: open?.inviteCode ?? null,
      fullName: open?.fullName ?? '',
      birthDate: open?.birthDate ?? '',
      language: user.language ?? open?.language ?? 'en',
      employmentStatus: open?.employmentStatus ?? '',
      industry: open?.industry ?? '',
      jobTitle: open?.jobTitle ?? '',
      sourceOfFunds: open?.sourceOfFunds ?? '',
      companyName: open?.companyName ?? '',
      investAnswers,
      investPassed: true,
      knowledgeAnswers,
      knowledgePassed: true,
      idType: open?.idType ?? '',
      idNumber: open?.idNumber ?? '',
      idFront: open?.idFront ?? '',
      idBack: open?.idBack ?? '',
      selfie: open?.selfie ?? '',
      identitySkipped: Boolean(open?.identitySkipped),
      detailAddress: open?.detailAddress ?? '',
      city: open?.city ?? '',
      zipCode: open?.zipCode ?? '',
      addressProof: open?.addressProof ?? '',
      addressSkipped: Boolean(open?.addressSkipped),
      addressStatus: (open?.addressStatus ?? -1) as -1 | 0 | 1 | 2,
      currentStep: (open?.currentStep ?? 'country') as any,
      completedTime: open?.submitTime ? fmtTime(open.submitTime) : null,
      draftUpdateTime: open ? fmtTime(open.updateTime) : '',
    };
  }

  /**
   * 适用性评估作答 → 管理端展示行（[{question, answer}]）：
   * investAnswers 落库的是档位索引字符串（income/savings/annualInvest）与中文目的值（goal），
   * 这里按国家货币把索引还原为与 H5 选项一致的区间文本（年投资额首档为"最多"）。
   */
  private investAnswerRows(country: string | null | undefined, invest: Record<string, string>) {
    const currency = INVEST_CURRENCY_BY_COUNTRY[country ?? ''] ?? 'USD';
    const thresholds = INVEST_ASSET_THRESHOLDS[currency];
    const bandLabel = (key: 'income' | 'savings' | 'annualInvest'): string => {
      const values = key === 'annualInvest' ? thresholds.invest : thresholds[key];
      const labels: string[] = [];
      if (key === 'annualInvest') {
        labels.push(`最多 ${currency} ${fmtAmount(values[0])}`);
      } else {
        labels.push(`${currency} 0 - ${fmtAmount(values[0])}`);
      }
      for (let i = 0; i < values.length - 1; i++) {
        labels.push(`${currency} ${fmtAmount(values[i])} - ${fmtAmount(values[i + 1])}`);
      }
      labels.push(`${currency} ${fmtAmount(values[values.length - 1])} +`);
      const index = Number(invest[key]);
      return Number.isInteger(index) && labels[index] !== undefined ? labels[index] : invest[key] ?? '';
    };
    const rows: { question: string; answer: string }[] = [];
    if (invest.goal !== undefined) {
      rows.push({ question: INVEST_QUESTION_TEXT.goal, answer: invest.goal });
    }
    for (const key of ['income', 'savings', 'annualInvest'] as const) {
      if (invest[key] !== undefined) {
        rows.push({ question: INVEST_QUESTION_TEXT[key], answer: bandLabel(key) });
      }
    }
    return rows;
  }
}

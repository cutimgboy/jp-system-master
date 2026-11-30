import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { normalizeCountryZh } from '../common/country-name';
import { FeedbackRecordEntity } from './entities/feedback-record.entity';
import { FeedbackReplyEntity } from './entities/feedback-reply.entity';
import { StaffAlertService } from '../alert/alert.service';
import { AlertConfigService } from '../alert/alert-config.service';

const MAX_CONTENT_LENGTH = 1000;
const MAX_IMAGES = 4;
/** 防重复提交：同一用户两次提交的最小间隔（秒） */
const SUBMIT_INTERVAL_SECONDS = 10;

export interface FeedbackReplyView {
  id: number;
  content: string;
  isOfficial: boolean;
  author: string | null;
  createTime: Date;
}

export interface FeedbackListItem {
  id: number;
  content: string;
  images: string[] | null;
  status: 'pending' | 'processing' | 'replied' | 'closed';
  createTime: Date;
  updateTime: Date;
  replies: FeedbackReplyView[];
}

@Injectable()
export class FeedbackService {
  private readonly logger = new Logger(FeedbackService.name);

  constructor(
    @InjectRepository(FeedbackRecordEntity)
    private readonly feedbackRepository: Repository<FeedbackRecordEntity>,
    @InjectRepository(FeedbackReplyEntity)
    private readonly replyRepository: Repository<FeedbackReplyEntity>,
    private readonly staffAlert: StaffAlertService,
    private readonly alertConfig: AlertConfigService,
  ) {}

  /** 用户提交反馈：内容校验 + 节流防重复提交 */
  async create(
    userId: number,
    content: string,
    images?: string[] | null,
  ): Promise<FeedbackRecordEntity> {
    const trimmed = (content || '').trim();
    if (!trimmed) {
      throw new BadRequestException('请填写反馈内容');
    }
    if (trimmed.length > MAX_CONTENT_LENGTH) {
      throw new BadRequestException(`反馈内容不能超过 ${MAX_CONTENT_LENGTH} 字`);
    }
    const normalizedImages = this.normalizeImages(images);

    const last = await this.feedbackRepository.findOne({
      where: { userId },
      order: { createTime: 'DESC' },
    });
    if (last) {
      const elapsed = (Date.now() - new Date(last.createTime).getTime()) / 1000;
      if (elapsed < SUBMIT_INTERVAL_SECONDS) {
        throw new BadRequestException('提交过于频繁，请稍后再试');
      }
    }

    const created = await this.feedbackRepository.save(
      this.feedbackRepository.create({
        userId,
        content: trimmed,
        images: normalizedImages,
        status: 'pending',
      }),
    );
    this.logger.log(`用户 ${userId} 提交反馈 #${created.id}`);

    // 后台事件通知：严重关键词命中 → feedback.severe（P1）；未命中 → feedback.new（P2）
    // 两个事件开关独立可配；keywords 可通过 events 配置 feedback.severe 覆盖
    void this.emitFeedbackAlerts(created, trimmed);

    return created;
  }

  /** 反馈事件通知：严重关键词匹配，命中/未命中分别 emit 独立事件 */
  private async emitFeedbackAlerts(
    feedback: FeedbackRecordEntity,
    content: string,
  ): Promise<void> {
    try {
      const cfg = await this.alertConfig.getEventThreshold('feedback.severe');
      const configured = Array.isArray(cfg?.['keywords'])
        ? (cfg['keywords'] as unknown[]).filter((k): k is string => typeof k === 'string' && k.length > 0)
        : [];
      const keywords = configured.length > 0
        ? configured
        : ['投诉', '举报', '报警', '警察', '律师', '法务', '监管', '自杀', '洗钱'];
      const hitKeywords = keywords.filter((kw) => content.includes(kw));

      if (hitKeywords.length > 0) {
        await this.staffAlert.emit({
          module: 'community',
          eventType: 'feedback.severe',
          level: 'P1',
          title: '反馈命中严重关键词',
          summary: `反馈 #${feedback.id} 命中关键词：${hitKeywords.join('、')}`,
          payload: { feedbackId: feedback.id, userId: feedback.userId, hitKeywords },
          dedupKey: `fb:severe:${feedback.id}`,
          occurredAt: new Date(),
        });
      } else {
        await this.staffAlert.emit({
          module: 'community',
          eventType: 'feedback.new',
          level: 'P2',
          title: '收到新反馈',
          summary: `用户 #${feedback.userId} 提交新反馈：${content.slice(0, 80)}`,
          payload: { feedbackId: feedback.id, content: content.slice(0, 80) },
          dedupKey: `fb:new:${feedback.id}`,
          occurredAt: new Date(),
        });
      }
    } catch (error) {
      // 通知失败不影响反馈主流程
      this.logger.warn(`反馈事件通知失败: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** 我的反馈列表（含官方回复），每页上限 50 条 */
  async listByUser(userId: number): Promise<FeedbackListItem[]> {
    const records = await this.feedbackRepository.find({
      where: { userId },
      order: { createTime: 'DESC' },
      take: 50,
    });
    return this.attachReplies(records);
  }

  /**
   * 管理端分页列表（可按状态/用户关键词筛选），附带用户昵称/手机号、
   * 开户国家（user_account_open.country 归一化为中文）与是否入金（真实账户累计充值>0）及全部回复
   */
  async listForAdmin(
    page = 1,
    limit = 20,
    status?: FeedbackRecordEntity['status'],
    search?: string,
    userId?: number,
    dateStart?: string,
    dateEnd?: string,
  ): Promise<{
    items: Array<
      FeedbackListItem & {
        nickname: string | null;
        phone: string | null;
        country: string | null;
        hasDeposit: boolean;
      }
    >;
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const safePage = Math.max(Number(page) || 1, 1);
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);

    const qb = this.feedbackRepository
      .createQueryBuilder('feedback')
      .leftJoin('users', 'user', 'user.id = feedback.userId')
      .addSelect(['user.id', 'user.nickname', 'user.phone'])
      .leftJoin('user_account_open', 'ao', 'ao.userId = feedback.userId')
      .addSelect('ao.country', 'user_country')
      .addSelect(
        "EXISTS(SELECT 1 FROM user_accounts a WHERE a.user_id = feedback.userId AND a.account_type = 'real' AND a.total_deposit > 0)",
        'user_has_deposit',
      );

    if (status) {
      qb.andWhere('feedback.status = :status', { status });
    }
    const keyword = (search || '').trim();
    if (keyword) {
      const conditions = [
        'feedback.content LIKE :kw',
        'user.nickname LIKE :kw',
        'user.phone LIKE :kw',
      ];
      const params: Record<string, unknown> = { kw: `%${keyword}%` };
      // 纯数字关键词额外命中 UID 精确匹配
      if (/^\d+$/.test(keyword)) {
        conditions.push('feedback.userId = :uid');
        params.uid = Number(keyword);
      }
      qb.andWhere(`(${conditions.join(' OR ')})`, params);
    }
    if (userId) {
      qb.andWhere('feedback.userId = :userId', { userId });
    }
    const start = dateStart ? new Date(`${dateStart}T00:00:00`) : null;
    if (start && !Number.isNaN(start.getTime())) {
      qb.andWhere('feedback.createTime >= :start', { start });
    }
    const end = dateEnd ? new Date(`${dateEnd}T23:59:59.999`) : null;
    if (end && !Number.isNaN(end.getTime())) {
      qb.andWhere('feedback.createTime <= :end', { end });
    }

    const total = await qb.getCount();
    const rows = await qb
      .orderBy('feedback.createTime', 'DESC')
      .skip((safePage - 1) * safeLimit)
      .take(safeLimit)
      .getRawAndEntities()
      .then(({ entities, raw }) =>
        entities.map((entity, index) => ({
          entity,
          nickname: raw[index]?.user_nickname ?? null,
          phone: raw[index]?.user_phone ?? null,
          country: normalizeCountryZh(raw[index]?.user_country ?? null),
          hasDeposit: Number(raw[index]?.user_has_deposit ?? 0) === 1,
        })),
      );

    const items = await this.attachReplies(rows.map((row) => row.entity));
    return {
      items: items.map((item, index) => ({
        ...item,
        nickname: rows[index].nickname ?? null,
        phone: rows[index].phone ?? null,
        country: rows[index].country ?? null,
        hasDeposit: rows[index].hasDeposit,
      })),
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
    };
  }

  /** 管理端统计：各状态数量 + 今日新增（供顶部统计卡） */
  async statsForAdmin(): Promise<{
    total: number;
    pending: number;
    processing: number;
    replied: number;
    closed: number;
    today: number;
  }> {
    const statusRows = await this.feedbackRepository
      .createQueryBuilder('feedback')
      .select('feedback.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('feedback.status')
      .getRawMany<{ status: string; count: string }>();

    const byStatus = new Map(statusRows.map((row) => [row.status, Number(row.count)]));
    const total = statusRows.reduce((sum, row) => sum + Number(row.count), 0);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const today = await this.feedbackRepository
      .createQueryBuilder('feedback')
      .where('feedback.createTime >= :todayStart', { todayStart })
      .getCount();

    return {
      total,
      pending: byStatus.get('pending') ?? 0,
      processing: byStatus.get('processing') ?? 0,
      replied: byStatus.get('replied') ?? 0,
      closed: byStatus.get('closed') ?? 0,
      today,
    };
  }

  /** 官方回复：写入回复并把状态置为 replied */
  async reply(feedbackId: number, content: string, operator?: string): Promise<void> {
    const trimmed = (content || '').trim();
    if (!trimmed) {
      throw new BadRequestException('请填写回复内容');
    }
    if (trimmed.length > MAX_CONTENT_LENGTH) {
      throw new BadRequestException(`回复内容不能超过 ${MAX_CONTENT_LENGTH} 字`);
    }
    const feedback = await this.feedbackRepository.findOne({ where: { id: feedbackId } });
    if (!feedback) {
      throw new BadRequestException('反馈不存在');
    }
    await this.replyRepository.save(
      this.replyRepository.create({
        feedbackId,
        content: trimmed,
        isOfficial: 1,
        author: operator || null,
      }),
    );
    await this.feedbackRepository.update(feedbackId, { status: 'replied' });
  }

  /** 管理端更新处理状态 */
  async updateStatus(
    feedbackId: number,
    status?: FeedbackRecordEntity['status'],
  ): Promise<void> {
    if (!status || !['pending', 'processing', 'replied', 'closed'].includes(status)) {
      throw new BadRequestException('无效的状态');
    }
    const feedback = await this.feedbackRepository.findOne({ where: { id: feedbackId } });
    if (!feedback) {
      throw new BadRequestException('反馈不存在');
    }
    await this.feedbackRepository.update(feedbackId, { status });
  }

  /** 批量填充回复列表（两条查询，避免 N+1） */
  private async attachReplies<T extends FeedbackRecordEntity>(records: T[]): Promise<
    Array<T & { replies: FeedbackReplyView[] }>
  > {
    if (records.length === 0) return [];
    const replyRows = await this.replyRepository.find({
      where: { feedbackId: In(records.map((item) => item.id)) },
      order: { createTime: 'ASC' },
    });
    const repliesByFeedback = new Map<number, FeedbackReplyView[]>();
    for (const reply of replyRows) {
      const list = repliesByFeedback.get(reply.feedbackId) || [];
      list.push({
        id: reply.id,
        content: reply.content,
        isOfficial: reply.isOfficial === 1,
        author: reply.author ?? null,
        createTime: reply.createTime,
      });
      repliesByFeedback.set(reply.feedbackId, list);
    }
    return records.map((record) => ({
      ...record,
      replies: repliesByFeedback.get(record.id) || [],
    }));
  }

  /** 图片URL归一化：最多4张，仅接受 /uploads/ 路径或 http(s) 链接 */
  private normalizeImages(images?: string[] | null): string[] | null {
    if (!Array.isArray(images)) return null;
    const normalized = images
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(
        (item) =>
          item.length > 0 &&
          item.length <= 500 &&
          (item.startsWith('/uploads/') || item.startsWith('http://') || item.startsWith('https://')),
      )
      .slice(0, MAX_IMAGES);
    return normalized.length > 0 ? normalized : null;
  }
}

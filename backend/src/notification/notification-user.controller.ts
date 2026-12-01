import { Controller, Get, Post, Body, Req, UseGuards, Query } from '@nestjs/common';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { UserMessageEntity } from './entities/user-message.entity';
import { PushRecordEntity } from './entities/push-record.entity';
import { Repository, In } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { normalizeUserLanguage } from '../common/app-languages';

/**
 * 用户端消息接口：APP 消息中心「我的消息」
 */
@Controller('api/user/messages')
@UseGuards(JwtAuthGuard)
export class NotificationUserController {
  constructor(
    @InjectRepository(UserMessageEntity)
    private readonly messageRepository: Repository<UserMessageEntity>,
    @InjectRepository(PushRecordEntity)
    private readonly recordRepository: Repository<PushRecordEntity>,
  ) {}

  /** 我的消息列表（含未读数）：GET /api/user/messages?lang=zh-CN
   * lang = 用户当前 APP 语言：优先取多语言快照中的对应语言，缺失时英文兜底 */
  @Get()
  async list(
    @Req() req: { user?: { id?: number } },
    @Query('limit') limit?: string,
    @Query('lang') lang?: string,
  ) {
    const userId = Number(req.user?.id);
    const take = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const language = normalizeUserLanguage(lang);
    const [items, unread] = await Promise.all([
      this.messageRepository.find({
        where: { userId },
        order: { createTime: 'DESC' },
        take,
      }),
      this.messageRepository.count({ where: { userId, isRead: 0 } }),
    ]);
    return {
      code: 0,
      msg: '请求成功',
      data: {
        unreadCount: unread,
        items: items.map((item) => {
          const localized = this.pickLocalized(item, language);
          return {
            id: item.id,
            title: localized.title,
            content: localized.content,
            type: item.type,
            jumpPage: item.jumpPage,
            jumpPageWeb: item.jumpPageWeb,
            jumpParams: item.jumpParams ? this.safeParse(item.jumpParams) : null,
            isRead: Boolean(item.isRead),
            createTime: item.createTime,
          };
        }),
      },
    };
  }

  /**
   * 按用户当前语言选取标题/内容：
   * 多语言快照（title_i18n/content_i18n JSON）存在时按 [当前语言 → en → 其余语言] 选取；
   * 快照缺失（历史数据）回落单语 title/content 字段。
   */
  private pickLocalized(
    item: UserMessageEntity,
    language: string,
  ): { title: string; content: string } {
    const titleI18n = this.safeParseI18n(item.titleI18n);
    const contentI18n = this.safeParseI18n(item.contentI18n);
    const pick = (i18n: Record<string, string>, fallback: string): string => {
      if (!Object.keys(i18n).length) return fallback;
      const chain = [language, 'en', ...Object.keys(i18n).sort()];
      for (const lang of chain) {
        if (typeof i18n[lang] === 'string' && i18n[lang]) return i18n[lang];
      }
      return fallback;
    };
    return { title: pick(titleI18n, item.title), content: pick(contentI18n, item.content) };
  }

  private safeParseI18n(text: string | null | undefined): Record<string, string> {
    try {
      const parsed = JSON.parse(text || '{}');
      return typeof parsed === 'object' && parsed && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  /**
   * 标记已读：POST /api/user/messages/read {ids?: number[], all?: boolean}
   * 站内信置 is_read=1，同时按 recordId 回写 push_records.read_at
   * （联动后台消息管理-发送记录的已读列与今日触达率统计）
   */
  @Post('read')
  async markRead(@Req() req: { user?: { id?: number } }, @Body() body: { ids?: number[]; all?: boolean }) {
    const userId = Number(req.user?.id);
    let targetIds: number[] = [];
    if (body.all) {
      const unreadMessages = await this.messageRepository.find({ where: { userId, isRead: 0 } });
      targetIds = unreadMessages.map((item) => item.id);
      await this.messageRepository.update({ userId, isRead: 0 }, { isRead: 1 });
    } else if (body.ids?.length) {
      targetIds = body.ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0);
      if (targetIds.length) {
        await this.messageRepository.update({ userId, id: In(targetIds) }, { isRead: 1 });
      }
    }
    if (targetIds.length) {
      await this.writeBackReadAt(userId, targetIds);
    }
    const unread = await this.messageRepository.count({ where: { userId, isRead: 0 } });
    return { code: 0, msg: '请求成功', data: { unreadCount: unread } };
  }

  /** 已读回写：站内信 record_id → push_records.read_at（仅更新未读记录，不覆盖首次阅读时间） */
  private async writeBackReadAt(userId: number, messageIds: number[]): Promise<void> {
    try {
      const messages = await this.messageRepository.find({
        where: { userId, id: In(messageIds), isRead: 1 },
        select: ['id', 'recordId'],
      });
      const recordIds = [...new Set(messages.map((item) => item.recordId).filter((id): id is number => !!id))];
      if (!recordIds.length) return;
      // readAt IS NULL 条件用 QueryBuilder 表达：不覆盖首次阅读时间
      await this.recordRepository
        .createQueryBuilder()
        .update(PushRecordEntity)
        .set({ readAt: new Date() })
        .where('id IN (:...ids)', { ids: recordIds })
        .andWhere('read_at IS NULL')
        .execute();
    } catch {
      // 回写失败不影响已读主流程
    }
  }

  private safeParse(text: string): Record<string, unknown> {
    try {
      return JSON.parse(text) ?? {};
    } catch {
      return {};
    }
  }
}

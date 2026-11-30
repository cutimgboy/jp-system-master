import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';
import { RolesGuard } from '../user/guards/roles.guard';
import { Roles } from '../user/decorators/roles.decorator';
import { UserEntity } from '../user/entities/user.entity';
import { PushTemplateEntity } from './entities/push-template.entity';
import { PushRecordEntity } from './entities/push-record.entity';
import { ScheduledBroadcastEntity } from './entities/scheduled-broadcast.entity';

const ok = (data: unknown, msg = '请求成功') => ({ data, code: 0, msg });

const formatTime = (value: Date | null | undefined): string => {
  if (!value) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`;
};

function safeParse<T = unknown>(text: string | null | undefined): T {
  try {
    return (JSON.parse(text || 'null') ?? null) as T;
  } catch {
    return null as T;
  }
}

/** APP 跳转页面中文短标注 */
const JUMP_PAGE_SHORT: Record<string, string> = {
  home: '消息中心',
  market: '行情列表',
  trade: '交易下单页',
  orders: '持仓与订单页',
  assets: '我的资产',
  deposit: '充值页',
  withdraw: '提现页',
  invite: '邀请返佣',
  newbie: '新手任务中心',
  checkin: '每日签到',
  kyc: '实名认证',
  'profile/security': '账户与安全',
};

/** sceneGroup → 业务节点（对齐前端 AppPushBizType 枚举） */
const SCENE_GROUP_BIZ: Record<string, string> = {
  fund: 'deposit',
  trade: 'trade',
  activity: 'activity',
  account: 'kyc',
  review: 'kyc',
  system: 'system',
  manual: 'system',
};

/** sceneGroup → 触发节点说明（模板缺失时的兜底） */
const SCENE_GROUP_TEXT: Record<string, string> = {
  fund: '资金节点',
  trade: '交易节点',
  activity: '活动节点',
  account: '账户节点',
  review: '审核节点',
  system: '系统公告',
  manual: '运营手动',
};

/** 人群类型中文描述（定时群发展示） */
const AUDIENCE_TYPE_TEXT: Record<string, string> = {
  all: '全部注册用户',
  demo: '模拟交易用户（未入金）',
  deposited: '入金用户',
  real_traders: '真实交易用户',
  country: '国家/地区用户',
  custom: '自定义用户',
};

const CREATOR_BY_TRIGGER: Record<string, string> = {
  auto: '系统 · 自动触发',
  broadcast: '运营 · 群发',
  manual: '运营 · 手动发送',
  test: '系统 · 测试发送',
};

type AppPushMessageItem = {
  id: number;
  pushType: 'auto' | 'manual';
  bizType: string;
  triggerNode: string;
  title: string;
  content: string;
  jumpPage: string;
  targetScope: string;
  receiverCount: number;
  readCount: number;
  status: string;
  scheduledTime: string | null;
  sendTime: string | null;
  creator: string;
  failReason: string | null;
};

/**
 * 管理端消息管理（APP 推送记录聚合）：
 * - push_records（单用户粒度）按 bizKey 聚合为一次逻辑推送；群发（bizKey 为空且 triggerType=broadcast）
 *   按 模板+分钟 桶聚合并统计接收/已读人数
 * - 合并 scheduled_broadcasts（pending→scheduled / cancelled→cancelled），支持「定时待发」筛选
 * 返回数组与前端 AppPushRecord 展示模型字段兼容
 */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AppPushMessageAdminController {
  constructor(
    @InjectRepository(PushRecordEntity)
    private readonly recordRepository: Repository<PushRecordEntity>,
    @InjectRepository(PushTemplateEntity)
    private readonly templateRepository: Repository<PushTemplateEntity>,
    @InjectRepository(ScheduledBroadcastEntity)
    private readonly scheduledRepository: Repository<ScheduledBroadcastEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
  ) {}

  /** APP 推送记录（聚合）：GET /admin/app-push-messages?limit=200 */
  @Get('app-push-messages')
  async listAppPushMessages(@Query('limit') limit?: string) {
    const take = Math.min(Math.max(Number(limit) || 200, 1), 500);

    const [rows, scheduled] = await Promise.all([
      this.recordRepository
        .createQueryBuilder('r')
        .orderBy('r.createTime', 'DESC')
        .addOrderBy('r.id', 'DESC')
        .take(1000)
        .getMany(),
      this.scheduledRepository.createQueryBuilder('s').orderBy('s.createTime', 'DESC').take(100).getMany(),
    ]);

    // 关联模板（触发节点/业务节点/跳转页）与用户昵称
    const templateCodes = [...new Set([...rows.map((row) => row.templateCode), ...scheduled.map((row) => row.templateCode)])];
    const templates = templateCodes.length
      ? await this.templateRepository.find({ where: { templateCode: In(templateCodes) } })
      : [];
    const templateByCode = new Map(templates.map((item) => [item.templateCode, item]));

    const userIds = [...new Set(rows.map((row) => row.userId))];
    const users = userIds.length
      ? await this.userRepository.find({ where: { id: In(userIds.slice(0, 500)) } })
      : [];
    const nicknameById = new Map(users.map((user) => [user.id, user.nickname ?? `用户${user.id}`]));

    // 聚合分组：bizKey 幂等键 → 一次逻辑推送；群发按 模板+分钟 桶；其余单条成组
    const groups = new Map<string, PushRecordEntity[]>();
    for (const row of rows) {
      const key = row.bizKey
        ? `bk:${row.bizKey}`
        : row.triggerType === 'broadcast'
          ? `bc:${row.templateCode}:${formatTime(row.createTime).slice(0, 16)}`
          : `id:${row.id}`;
      const list = groups.get(key);
      if (list) list.push(row);
      else groups.set(key, [row]);
    }

    const items: AppPushMessageItem[] = [...groups.values()].map((list) => {
      const first = list[0];
      const template = templateByCode.get(first.templateCode);
      const failedRows = list.filter((row) => row.status === 'failed');
      const receiverCount = list.length;
      const readCount = list.filter((row) => row.readAt).length;
      const allFailed = failedRows.length === receiverCount;
      const triggerType = first.triggerType || 'auto';
      return {
        id: first.id,
        pushType: triggerType === 'broadcast' || triggerType === 'manual' ? 'manual' : 'auto',
        bizType: SCENE_GROUP_BIZ[template?.sceneGroup ?? first.sceneGroup] ?? 'system',
        triggerNode: template?.nameCn || SCENE_GROUP_TEXT[first.sceneGroup] || first.sceneGroup,
        title: first.title,
        content: first.body,
        jumpPage: JUMP_PAGE_SHORT[first.jumpPage] ?? first.jumpPage,
        targetScope:
          receiverCount === 1
            ? `指定用户 UID ${first.userId}（${nicknameById.get(first.userId) ?? `用户${first.userId}`}）`
            : `按人群群发（${receiverCount} 人）`,
        receiverCount,
        readCount,
        status: allFailed ? 'failed' : 'sent',
        scheduledTime: null,
        sendTime: formatTime(first.createTime),
        creator: CREATOR_BY_TRIGGER[triggerType] ?? CREATOR_BY_TRIGGER.auto,
        failReason: allFailed ? failedRows[0]?.failReason ?? null : null,
      };
    });

    // 定时群发任务合并进列表（pending=定时待发 / cancelled=已作废 / failed=发送失败 / sent=已发送）
    for (const row of scheduled) {
      const template = templateByCode.get(row.templateCode);
      const templateJumpPage = template?.jumpPage;
      const titleI18n = safeParse<Record<string, string>>(row.titleI18n);
      const bodyI18n = safeParse<Record<string, string>>(row.bodyI18n);
      const param = safeParse<{ country?: string; userIds?: number[] }>(row.audienceParam);
      const status =
        row.status === 'pending' ? 'scheduled' : row.status === 'cancelled' ? 'cancelled' : row.status === 'failed' ? 'failed' : 'sent';
      let targetScope = AUDIENCE_TYPE_TEXT[row.audienceType] ?? row.audienceType;
      if (row.audienceType === 'country' && param?.country) targetScope = `${targetScope}：${param.country}`;
      if (row.audienceType === 'custom' && Array.isArray(param?.userIds)) targetScope = `${targetScope}（${param.userIds.length} 人）`;
      items.push({
        id: 100000000 + row.id,
        pushType: 'manual',
        bizType: SCENE_GROUP_BIZ[template?.sceneGroup ?? ''] ?? 'system',
        triggerNode: template?.nameCn || row.templateCode,
        title: titleI18n?.['zh-CN'] || titleI18n?.en || '',
        content: bodyI18n?.['zh-CN'] || bodyI18n?.en || '',
        jumpPage: (templateJumpPage && JUMP_PAGE_SHORT[templateJumpPage]) || templateJumpPage || '消息中心',
        targetScope,
        receiverCount: row.sentCount,
        readCount: 0,
        status,
        scheduledTime: status === 'scheduled' ? formatTime(row.scheduleTime) : null,
        sendTime: status === 'sent' ? formatTime(row.updateTime) : null,
        creator: '运营 · 定时群发',
        failReason: row.failReason,
      });
    }

    // 按发送/定时时间倒序，截取 limit 条
    const sortKey = (item: AppPushMessageItem) => (item.status === 'scheduled' ? item.scheduledTime : item.sendTime) ?? '';
    items.sort((a, b) => sortKey(b).localeCompare(sortKey(a)));

    return ok(items.slice(0, take));
  }
}

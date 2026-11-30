import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 用户互动行为事件表：新手互动任务（interact-*）的真实校验依据。
 * 由 APP 端在真实行为发生时上报（POST /user/interactions/report），服务端幂等落库：
 * - app_install：添加到主屏幕（PWA appinstalled 事件 / 已处于 standalone 模式 / 安装引导页确认按钮）
 * - app_share：对外分享 APP（分享卡保存图片/复制链接/跨平台分享等动作成功后）
 * - invite_share：邀请好友页的邀请行为（复制邀请链接 / 二维码入口唤起分享窗后执行保存/复制/第三方分享）
 * - profit_order_share：晒单分享（订单详情页点击"分享交易"即上报），refId 记录被分享的订单号
 * 唯一键 (user_id, event_type, ref_id) 保证同一行为只记一条；ref_id 无单据语义时固定空串。
 */
@Entity('user_interaction_events')
@Index('uk_interaction_events_user_type_ref', ['userId', 'eventType', 'refId'], { unique: true })
@Index('idx_interaction_events_user', ['userId'])
export class InteractionEventEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'user_id', type: 'int', comment: '用户ID' })
  userId: number;

  @Column({
    name: 'event_type',
    type: 'varchar',
    length: 32,
    comment: '事件类型：app_install/app_share/invite_share/profit_order_share',
  })
  eventType: string;

  @Column({
    name: 'ref_id',
    type: 'varchar',
    length: 64,
    default: '',
    comment: '关联单号（晒单为订单号，其余事件空串）',
  })
  refId: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', comment: '记录时间' })
  createdAt: Date;
}

/** 允许上报的互动事件类型白名单 */
export const INTERACTION_EVENT_TYPES = ['app_install', 'app_share', 'invite_share', 'profit_order_share'] as const;

export type InteractionEventType = (typeof INTERACTION_EVENT_TYPES)[number];

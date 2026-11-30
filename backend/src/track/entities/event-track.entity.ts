import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 用户行为事件明细表（event_track_di）：用户转化看板的数据底座。
 * - 前端事件：APP 端统一 SDK（frontend/src/utils/track.ts）批量上报 POST /track/batch，source = client；
 * - 服务端事件：注册/KYC 审核/订单结算/入金/出金等状态机节点由后端直写 TrackService.trackServer，source = server（资金与状态机口径以服务端为准）。
 * 事件命名协议：对象_动作 小写下划线；金额类统计一律取服务端事件。
 */
@Entity('event_track_di')
@Index('idx_event_track_di_event_ts', ['event', 'ts'])
@Index('idx_event_track_di_user_ts', ['userId', 'ts'])
export class EventTrackDiEntity {
  @PrimaryGeneratedColumn({ name: 'id' })
  id: number;

  @Column({ name: 'user_id', type: 'int', nullable: true, comment: '用户ID（未登录为空）' })
  userId: number | null;

  @Column({
    name: 'anonymous_id',
    type: 'varchar',
    length: 64,
    default: '',
    comment: '匿名设备ID（首次打开生成，登录后仍随事件上报用于渠道归因）',
  })
  anonymousId: string;

  @Column({ name: 'event', type: 'varchar', length: 64, comment: '事件名（对象_动作 小写下划线）' })
  event: string;

  @Column({ name: 'props', type: 'json', comment: '事件属性（JSON 对象）' })
  props: Record<string, unknown>;

  @Column({ name: 'ts', type: 'datetime', comment: '事件发生时间' })
  ts: Date;

  @Column({ name: 'utm_source', type: 'varchar', length: 64, default: '', comment: '渠道来源' })
  utmSource: string;

  @Column({ name: 'utm_medium', type: 'varchar', length: 64, default: '', comment: '渠道媒介' })
  utmMedium: string;

  @Column({ name: 'utm_campaign', type: 'varchar', length: 64, default: '', comment: '渠道活动' })
  utmCampaign: string;

  @Column({ name: 'language', type: 'varchar', length: 16, default: '', comment: '用户语言' })
  language: string;

  @Column({ name: 'country', type: 'varchar', length: 8, default: '', comment: '国家/地区码' })
  country: string;

  @Column({ name: 'display_currency', type: 'varchar', length: 8, default: '', comment: '显示币种' })
  displayCurrency: string;

  @Column({
    name: 'account_type',
    type: 'varchar',
    length: 8,
    default: '',
    comment: '账户类型：demo/real（无账户语义事件为空）',
  })
  accountType: string;

  @Column({ name: 'app_version', type: 'varchar', length: 16, default: '', comment: 'APP 版本' })
  appVersion: string;

  @Column({
    name: 'source',
    type: 'varchar',
    length: 8,
    default: 'client',
    comment: '事件来源：client=前端 SDK / server=服务端状态机',
  })
  source: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', comment: '入库时间' })
  createdAt: Date;
}

import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/** 场景分组 */
export type PushSceneGroup = 'account' | 'fund' | 'trade' | 'activity' | 'review' | 'system' | 'manual';

/**
 * 推送模板表：系统自动推送 + 人工运营群发的多语言文案模板
 * triggerType 区分来源：auto=系统业务自动触发（不可删除/不可群发）、manual=人工群发模板（仅运营群发可用）
 * title_i18n / body_i18n 为 JSON，语种与品种信息管理一致（en/vi/th/my/ms/id/ph/es/pt/zh-CN/zh-TW），英语为兜底；
 * 支持 {{变量}} 占位符
 */
@Entity('push_templates')
@Index('uk_push_templates_code', ['templateCode'], { unique: true })
export class PushTemplateEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 64, name: 'template_code', comment: '模板编码（唯一）' })
  templateCode: string;

  @Column({ type: 'varchar', length: 20, name: 'scene_group', comment: '场景分组：account/fund/trade/activity/review/system/manual' })
  sceneGroup: string;

  @Column({ type: 'varchar', length: 20, default: 'auto', name: 'trigger_type', comment: '模板类型：auto=系统自动触发 manual=人工运营群发' })
  triggerType: string;

  @Column({ type: 'varchar', length: 100, name: 'name_cn', comment: '模板名称（中文，后台展示）' })
  nameCn: string;

  @Column({ type: 'varchar', length: 100, name: 'name_vi', comment: '模板名称（越南语，后台展示）' })
  nameVi: string;

  @Column({ type: 'text', name: 'title_i18n', comment: '多语言标题 JSON' })
  titleI18n: string;

  @Column({ type: 'text', name: 'body_i18n', comment: '多语言内容 JSON' })
  bodyI18n: string;

  @Column({ type: 'varchar', length: 50, name: 'jump_page', comment: 'APP 跳转页' })
  jumpPage: string;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'jump_page_web', comment: 'Web 端跳转路由（空=按 APP 跳转页自动映射）' })
  jumpPageWeb: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'jump_params', comment: '跳转固定参数 JSON' })
  jumpParams: string | null;

  @Column({ type: 'text', nullable: true, name: 'variables', comment: '变量说明 JSON：[{key,desc}]' })
  variables: string | null;

  @Column({ type: 'varchar', length: 100, name: 'channel_switch', default: '{"push":true,"inbox":true}', comment: '通道开关 JSON' })
  channelSwitch: string;

  @Column({ type: 'tinyint', default: 1, name: 'is_enabled', comment: '启停开关' })
  isEnabled: number;

  @Column({ type: 'int', default: 2, name: 'freq_per_day', comment: '同一用户每日最多发送条数' })
  freqPerDay: number;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;

  @UpdateDateColumn({ name: 'update_time' })
  updateTime: Date;
}

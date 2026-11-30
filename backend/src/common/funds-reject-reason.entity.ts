import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 审核驳回原因字典（DB 化维护）：
 * - scene 审核场景：deposit 入金 / withdrawal 出金 / rebate 返佣 / kyc_identity 身份 / kyc_address 地址
 * - reasonKey 即 zh-CN 文案（与「中文文案即 key」约定一致），审核驳回时落库 rejectReason/remark
 * - i18n 多语言文案 JSON（推送模板 varsI18n 与 APP 端展示同源），种子数据来自静态常量（funds-reject-reasons / kyc-reject-reasons）
 * - 后台「审核管理-驳回原因字典」可新增/编辑/启停；审核端校验以 DB 启用键为准（静态常量兜底）
 */
@Entity('funds_reject_reasons')
export class FundRejectReasonEntity {
  @PrimaryGeneratedColumn({ type: 'int' })
  id: number;

  @Column({ type: 'varchar', length: 20, name: 'scene' })
  scene: string;

  @Column({ type: 'varchar', length: 128, name: 'reasonKey' })
  reasonKey: string;

  @Column({ type: 'json' })
  i18n: Record<string, string>;

  @Column({ type: 'tinyint', width: 1, default: 1, comment: '1=启用 0=停用（停用后审核端不可选）' })
  status: number;

  @Column({ type: 'int', default: 0, comment: '展示排序（小在前）' })
  sort: number;

  @Column({ type: 'varchar', length: 50, nullable: true, comment: '最后操作人' })
  updater: string | null;

  @Column({ type: 'datetime', name: 'createdAt', default: () => 'CURRENT_TIMESTAMP(6)' })
  createdAt: Date;

  @Column({ type: 'datetime', name: 'updateTime', default: () => 'CURRENT_TIMESTAMP(6)', onUpdate: 'CURRENT_TIMESTAMP(6)' })
  updateTime: Date;
}

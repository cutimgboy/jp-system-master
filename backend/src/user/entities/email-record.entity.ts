import { Entity, PrimaryGeneratedColumn, Column, Index, CreateDateColumn } from 'typeorm';

/**
 * 邮件发送记录
 * 记录验证码邮件每一次发送尝试（成功与失败），供后台「消息管理-邮件记录」展示与对账。
 * 注意：验证码本体绝不落库，content 仅存脱敏内容摘要。
 */
@Entity('email_records')
@Index(['email', 'createTime'])
@Index(['createTime'])
export class EmailRecordEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id', type: 'int', nullable: true, comment: '关联用户 ID（发送时可能未登录，可为空）' })
  userId: number | null;

  @Column({ type: 'varchar', length: 128, comment: '收件邮箱' })
  email: string;

  @Column({
    type: 'varchar',
    length: 32,
    default: 'register',
    comment: '业务场景：register/bindEmail/withdrawVerify 等',
  })
  scene: string;

  @Column({ type: 'varchar', length: 255, comment: '内容摘要（验证码脱敏为 ***）' })
  content: string;

  @Column({ type: 'varchar', length: 64, default: '内置邮件通道', comment: '邮件通道/供应商名称' })
  channel: string;

  @Column({ type: 'tinyint', default: 1, comment: '发送结果 1=成功 0=失败' })
  status: number;

  @Column({ name: 'fail_reason', type: 'varchar', length: 255, nullable: true, comment: '失败原因' })
  failReason: string | null;

  @CreateDateColumn({ name: 'create_time', comment: '发送时间' })
  createTime: Date;
}

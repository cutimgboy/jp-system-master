import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

/**
 * 渠道变更留痕实体
 * 渠道的每次新增、修改与启用/停用均记录操作人与变更内容
 */
@Entity('payment_channel_logs')
@Index(['channelId', 'createTime'])
export class PaymentChannelLogEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', nullable: true, comment: '渠道ID' })
  channelId: number | null;

  @Column({
    type: 'varchar',
    length: 20,
    comment: '操作类型：create-新增，update-修改配置，enable-启用，disable-停用',
  })
  action: 'create' | 'update' | 'enable' | 'disable';

  @Column({ type: 'varchar', length: 500, comment: '变更内容描述' })
  detail: string;

  @Column({ type: 'varchar', length: 50, comment: '操作人' })
  operator: string;

  @CreateDateColumn({ type: 'timestamp', comment: '操作时间' })
  createTime: Date;
}

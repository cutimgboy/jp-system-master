import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/**
 * 客服会话状态实体（按用户维度维护）
 * - status：active-进行中，resolved-已解决归档
 * - 用户发新消息时自动把已解决会话恢复为 active（见 CustomerServiceChatService.sendUserMessage）
 */
@Entity('service_chat_conversations')
@Index('uk_service_conversation_user', ['userId'], { unique: true })
export class ServiceChatConversationEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', name: 'user_id', comment: '用户 ID' })
  userId: number;

  @Column({ type: 'varchar', length: 20, default: 'active', comment: '会话状态：active-进行中 resolved-已解决归档' })
  status: 'active' | 'resolved';

  @CreateDateColumn({ type: 'timestamp', name: 'create_time', comment: '创建时间' })
  createTime: Date;

  @UpdateDateColumn({ type: 'timestamp', name: 'update_time', comment: '更新时间' })
  updateTime: Date;
}

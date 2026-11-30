import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index } from 'typeorm';

/**
 * 专属客服聊天消息实体（APP 用户 ↔ 客服）
 * - sender：user-用户发送，agent-客服发送（客服侧消息由后台管理系统客服工作台发出）
 * - msgType：text-文本，image-图片（content 存文本内容或说明，imageUrl 存图片地址）
 * - agentName：客服发送消息时的客服名称快照（按用户开户国家配置），展示历史消息不随配置变化
 * - readByAgent：用户发送的消息是否已被客服阅读（后台客服工作台未读数统计）
 */
@Entity('service_chat_message')
@Index('idx_service_msg_user', ['userId', 'id'])
export class ServiceMessageEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', name: 'user_id', comment: '用户 ID' })
  userId: number;

  @Column({ type: 'varchar', length: 8, comment: '发送方：user-用户 agent-客服' })
  sender: 'user' | 'agent';

  @Column({ type: 'varchar', length: 8, default: 'text', comment: '消息类型：text-文本 image-图片' })
  msgType: 'text' | 'image';

  @Column({ type: 'varchar', length: 1000, default: '', comment: '文本内容（图片消息可为空）' })
  content: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'image_url', comment: '图片地址（/uploads/...）' })
  imageUrl: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true, name: 'agent_name', comment: '客服名称快照（按用户国家配置）' })
  agentName: string | null;

  @Column({ type: 'tinyint', width: 1, default: 0, name: 'read_by_agent', comment: '用户消息是否已被客服阅读：0-未读 1-已读' })
  readByAgent: number;

  @Column({ type: 'tinyint', width: 1, default: 0, name: 'read_by_user', comment: '客服消息是否已被用户阅读：0-未读 1-已读（APP 红点）' })
  readByUser: number;

  @CreateDateColumn({ type: 'timestamp', comment: '创建时间' })
  createTime: Date;
}

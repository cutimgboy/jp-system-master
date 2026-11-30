import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('users')
@Index('uk_users_invite_code', ['inviteCode'], { unique: true })
@Index('idx_users_inviter_id', ['inviterId'])
export class UserEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 50, unique: true, nullable: true, comment: '用户名' })
  username: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '密码' })
  password: string | null;

  @Column({ type: 'varchar', length: 20, default: 'user', comment: '角色：user-普通用户，admin-管理员' })
  role: string;

  @Column({ type: 'varchar', length: 20, unique: true, nullable: true, comment: '手机号（含国际区号，中东号码最长 12-13 位）' })
  phone: string | null;

  @Column({ type: 'varchar', length: 100, unique: true, nullable: true, comment: '邮箱' })
  email: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '昵称' })
  nickname: string | null;

  @Column({ type: 'longtext', nullable: true, comment: '头像' })
  avatar: string | null;

  @Column({ type: 'varchar', length: 8, default: 'en', comment: '账号语言（APP_LANGUAGES 之一，注册时写入，H5 切换语言时同步）' })
  language: string;

  @Column({ type: 'varchar', length: 16, default: 'phone', comment: '注册渠道：phone/email/google/facebook（首次注册定死）' })
  registerChannel: string;

  @Column({ type: 'varchar', length: 50, unique: true, nullable: true, comment: 'Google ID' })
  googleId: string | null;

  @Column({ type: 'varchar', length: 50, unique: true, nullable: true, comment: 'Facebook ID' })
  facebookId: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true, comment: '我的专属邀请码' })
  inviteCode: string | null;

  @Column({ type: 'int', nullable: true, comment: '邀请人用户 ID（注册时填写邀请码绑定）' })
  inviterId: number | null;

  @Column({ type: 'datetime', nullable: true, comment: '邀请关系绑定时间' })
  invitedAt: Date | null;

  @Column({ type: 'tinyint', default: 1, comment: '状态：1-正常，0-禁用' })
  status: number;

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '禁用原因标识（预设多语言 key，登录报错按用户语言翻译）' })
  disableReasonKey: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '禁用原因文案（后台选择原因+补充说明，翻译未命中时兜底展示）' })
  disableReason: string | null;

  @Column({ type: 'tinyint', default: 0, comment: '出入金限制：1-禁止出入金，0-未限制（后台用户详情高危操作）' })
  depositBanStatus: number;

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '出入金限制原因标识（预设多语言 key，APP 入金报错按用户语言翻译）' })
  depositBanReasonKey: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '出入金限制原因文案（后台选择原因+补充说明，翻译未命中时兜底展示）' })
  depositBanReason: string | null;

  @Column({ type: 'tinyint', default: 0, comment: '交易限制：1-禁止交易（仅真实账户），0-未限制（后台用户详情高危操作）' })
  tradeBanStatus: number;

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '交易限制原因标识（预设多语言 key，APP 下单报错按用户语言翻译）' })
  tradeBanReasonKey: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '交易限制原因文案（后台选择原因+补充说明，翻译未命中时兜底展示）' })
  tradeBanReason: string | null;

  @Column({ type: 'json', nullable: true, comment: '运营标签（后台用户详情备注区）' })
  adminTags: string[] | null;

  @Column({ type: 'varchar', length: 500, nullable: true, comment: '运营备注（后台用户详情备注区）' })
  adminNote: string | null;

  @CreateDateColumn({ type: 'timestamp', comment: '创建时间' })
  createTime: Date;

  @UpdateDateColumn({ type: 'timestamp', comment: '更新时间' })
  updateTime: Date;
}

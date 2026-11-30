import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 用户开户流程数据（一人一条，草稿 upsert 合并保存）
 *
 * KYC 审核状态 kycStatus / 地址审核状态 addressStatus：
 * -1 未提交，0 待审核，1 已通过，2 已拒绝
 * 拒绝后用户在 H5 重新提交（保存身份/地址资料时）状态自动回到 0
 */
@Entity('user_account_open')
export class UserAccountOpenEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', unique: true, comment: '用户ID' })
  userId: number;

  // ── 国家信息 ──
  @Column({ type: 'varchar', length: 100, nullable: true, comment: '居住国家/地区' })
  country: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '国籍' })
  nationality: string | null;

  @Column({ type: 'tinyint', default: 1, comment: '非美国税务居民确认' })
  acceptNotUs: number;

  @Column({ type: 'tinyint', default: 1, comment: '同意隐私政策' })
  acceptPrivacy: number;

  @Column({ type: 'tinyint', default: 1, comment: '非政治敏感人物确认' })
  acceptNotPep: number;

  @Column({ type: 'varchar', length: 50, nullable: true, comment: '邀请码' })
  inviteCode: string | null;

  // ── 个人信息 ──
  @Column({ type: 'varchar', length: 100, nullable: true, comment: '完整姓名' })
  fullName: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true, comment: '出生日期' })
  birthDate: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true, comment: '语言偏好（zh-CN/vi）' })
  language: string | null;

  // ── 就业信息 ──
  @Column({ type: 'varchar', length: 50, nullable: true, comment: '就业状态' })
  employmentStatus: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '所属行业' })
  industry: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '职位级别' })
  jobTitle: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '资金来源' })
  sourceOfFunds: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '公司名称' })
  companyName: string | null;

  // ── 评估作答 ──
  @Column({ type: 'json', nullable: true, comment: '适用性评估作答（题目id->选项value）' })
  investAnswers: Record<string, string> | null;

  @Column({ type: 'json', nullable: true, comment: '适用性评估展示用作答（question/answer 文案数组）' })
  investAnswersDisplay: Array<{ question: string; answer: string }> | null;

  @Column({ type: 'json', nullable: true, comment: '知识评估作答（题目id->true/false）' })
  knowledgeAnswers: Record<string, string> | null;

  // ── 身份验证 ──
  @Column({ type: 'varchar', length: 50, nullable: true, comment: '证件类型' })
  idType: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '证件号码' })
  idNumber: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true, comment: '证件正面图片URL' })
  idFront: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true, comment: '证件反面图片URL' })
  idBack: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true, comment: '手持证件照URL（预留）' })
  selfie: string | null;

  @Column({ type: 'tinyint', default: 0, comment: '是否跳过身份验证' })
  identitySkipped: number;

  // ── 地址验证 ──
  @Column({ type: 'varchar', length: 255, nullable: true, comment: '详细地址' })
  detailAddress: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '城市' })
  city: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true, comment: '邮政编码' })
  zipCode: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true, comment: '地址证明文件URL' })
  addressProof: string | null;

  @Column({ type: 'tinyint', default: 0, comment: '是否跳过地址验证' })
  addressSkipped: number;

  // ── 审核状态 ──
  @Column({ type: 'tinyint', default: -1, comment: 'KYC审核状态：-1未提交，0待审核，1已通过，2已拒绝' })
  kycStatus: number;

  @Column({ type: 'varchar', length: 500, nullable: true, comment: 'KYC拒绝原因' })
  kycRemark: string | null;

  @Column({ type: 'tinyint', default: -1, comment: '地址审核状态：-1未提交，0待审核，1已通过，2已拒绝' })
  addressStatus: number;

  @Column({ type: 'varchar', length: 500, nullable: true, comment: '地址审核拒绝原因' })
  addressRemark: string | null;

  // ── 进度 ──
  @Column({ type: 'varchar', length: 20, nullable: true, comment: '开户流程当前步骤' })
  currentStep: string | null;

  @Column({ type: 'tinyint', default: 0, comment: '是否已提交完成开户' })
  submitted: number;

  @Column({ type: 'timestamp', nullable: true, comment: '开户提交时间' })
  submitTime: Date | null;

  @CreateDateColumn({ type: 'timestamp', comment: '创建时间' })
  createTime: Date;

  @UpdateDateColumn({ type: 'timestamp', comment: '更新时间' })
  updateTime: Date;
}

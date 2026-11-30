import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { UserEntity } from '../../user/entities/user.entity';

@Entity('bank_cards')
export class BankCardEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', comment: '用户ID' })
  userId: number;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: 'userId' })
  user: UserEntity;

  @Column({ type: 'varchar', length: 100, comment: '卡产品名称（Visa 信用卡）' })
  bankName: string;

  @Column({ type: 'varchar', length: 100, comment: '持卡人姓名' })
  accountName: string;

  @Column({ type: 'varchar', length: 50, comment: '卡号（仅内部存储，对外一律脱敏）' })
  accountNumber: string;

  @Column({ type: 'varchar', length: 20, nullable: true, comment: 'SWIFT代码（信用卡场景不再使用，兼容保留）' })
  swiftCode: string | null;

  @Column({ type: 'varchar', length: 10, default: 'VISA', comment: '卡组织品牌：VISA' })
  cardBrand: string;

  @Column({ type: 'varchar', length: 20, default: 'credit', comment: '卡类型：credit-信用卡' })
  cardType: string;

  @Column({ type: 'varchar', length: 4, nullable: true, comment: '卡号后四位' })
  cardTail: string | null;

  @Column({ type: 'varchar', length: 6, nullable: true, comment: '卡BIN（前6位）' })
  cardBin: string | null;

  @Column({ type: 'varchar', length: 2, nullable: true, comment: 'BIN国家/地区码（ISO 3166-1 alpha-2）' })
  cardBinCountry: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '发卡行' })
  cardIssuingBank: string | null;

  @Column({ type: 'varchar', length: 5, nullable: true, comment: '有效期（MM/YY）' })
  expiry: string | null;

  @Column({ type: 'tinyint', default: 1, comment: '验证状态：1-验证通过（3DS/预授权），0-待验证' })
  verifyStatus: number;

  @Column({ type: 'tinyint', default: 1, comment: '状态：1-正常，0-禁用（风控停用后用户出入金不可选）' })
  status: number;

  @CreateDateColumn({ type: 'timestamp', comment: '创建时间' })
  createTime: Date;

  @UpdateDateColumn({ type: 'timestamp', comment: '更新时间' })
  updateTime: Date;
}

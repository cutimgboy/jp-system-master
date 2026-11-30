import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

/**
 * 休市日历实体（后台管理端「行情管理-休市日历」）
 * 一行 = 一个假期/临时休市配置：
 * - scope / symbols：生效范围（all=全部品种；symbol=指定品种，可多选）
 * - dateStart / dateEnd：休市起止日期（YYYY-MM-DD，含当天）；临时休市恢复前 dateEnd 为 null
 * - type：scheduled=预先配置的常规假期；emergency=临时休市（立即生效）
 * - status：active=进行中（未结束）；ended=已结束/已恢复
 */
@Entity('market_holiday')
export class MarketHolidayEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 128, comment: '假期名称，如 圣诞节休市/临时休市（全部品种）' })
  name: string;

  @Column({ type: 'varchar', length: 16, default: 'all', comment: '生效范围：all=全部品种 symbol=指定品种' })
  scope: string;

  @Column({ type: 'json', comment: 'scope=symbol 时的生效品种列表，如 ["BTCUSD","US30"]' })
  symbols: string[];

  @Column({ type: 'varchar', length: 10, name: 'date_start', comment: '休市开始日期 YYYY-MM-DD（含当天）' })
  dateStart: string;

  @Column({ type: 'varchar', length: 10, nullable: true, name: 'date_end', comment: '休市结束日期 YYYY-MM-DD（含当天）；临时休市恢复前为 null' })
  dateEnd: string | null;

  @Column({ type: 'varchar', length: 16, default: 'scheduled', comment: '类型：scheduled=常规假期 emergency=临时休市' })
  type: string;

  @Column({ type: 'varchar', length: 16, default: 'active', comment: '状态：active=进行中（未结束）ended=已结束/已恢复' })
  status: string;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '备注（收市安排、休市原因等）' })
  remark: string | null;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '更新时间' })
  updatedAt: Date;
}

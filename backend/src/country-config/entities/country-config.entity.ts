import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/**
 * 开户国家配置实体（后台管理端「前端数据配置-开户国家配置」）
 * 一行 = 一个国家/地区的开户支持与本地化配置：
 * - supported：是否支持该国家/地区开户（未开启时 APP 开户流程提示「暂不支持该国家地区开户」）
 * - switchableCurrencies / defaultDisplayCurrency / displayDecimals：持仓页可切换币种与默认展示币种
 * - minDepositUsd / minWithdrawUsd：出入金最低额度（USD 计价，APP 按展示币种汇率换算）
 * - requireNationalityMatch：国籍与现居国不一致时是否禁止开户（双校验）
 */
@Entity('registration_country_config')
@Index('uk_country_config_code', ['countryCode'], { unique: true })
export class CountryConfigEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 2, name: 'country_code', comment: 'ISO 3166-1 alpha-2 国家代码，如 VN/TH/US' })
  countryCode: string;

  @Column({ type: 'varchar', length: 8, default: '', name: 'dial_code', comment: '国际电话区号，如 +84/+86（APP 登录页手机号区号选择）' })
  dialCode: string;

  @Column({ type: 'varchar', length: 64, name: 'country_name_zh', comment: '国家中文名称（开户下拉与后台展示）' })
  countryNameZh: string;

  @Column({ type: 'varchar', length: 64, name: 'country_name_en', comment: '国家英文名称' })
  countryNameEn: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'flag_logo', comment: '国旗图标 URL（APP 排行榜用户国籍标识展示，/uploads/... 或外链，未配置时 APP 用国家代码推导 emoji 国旗）' })
  flagLogo: string | null;

  @Column({ type: 'varchar', length: 8, name: 'currency_code', comment: '该国本币代码，如 VND/THB/IDR' })
  currencyCode: string;

  @Column({ type: 'tinyint', width: 1, default: 1, name: 'supported', comment: '是否支持开户：1=支持 0=暂不支持（APP 显示「暂不支持该国家地区开户」）' })
  supported: number;

  @Column({ type: 'varchar', length: 8, default: 'USD', name: 'default_display_currency', comment: '持仓页默认展示币种：USD/USDT/本币代码' })
  defaultDisplayCurrency: string;

  @Column({ type: 'json', name: 'switchable_currencies', comment: '持仓页可切换币种数组，如 ["USD","USDT","VND"]' })
  switchableCurrencies: string[];

  @Column({ type: 'int', default: 2, name: 'display_decimals', comment: '本币金额显示小数位（VND 等 0 位，USDT 等 2 位）' })
  displayDecimals: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0, name: 'investment_step', comment: '本币投资金额步长（下单页投资金额 +/- 按钮步长，本币口径，0=自动）' })
  investmentStep: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0, name: 'min_deposit_usd', comment: '入金最低额度（USD 计价，0=不限）' })
  minDepositUsd: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0, name: 'min_withdraw_usd', comment: '出金最低额度（USD 计价，0=不限）' })
  minWithdrawUsd: number;

  @Column({ type: 'tinyint', width: 1, default: 0, name: 'require_nationality_match', comment: '国籍与现居国需一致：1=开启（不一致禁止开户）0=不校验' })
  requireNationalityMatch: number;

  @Column({ type: 'tinyint', width: 1, default: 0, name: 'identityReviewAuto', comment: '身份审核自动通过：1=用户提交 KYC 后系统直接置为已通过，0=人工审核' })
  identityReviewAuto: number;

  @Column({ type: 'tinyint', width: 1, default: 0, name: 'addressReviewAuto', comment: '地址审核自动通过：1=用户提交地址证明后系统直接置为已通过，0=人工审核' })
  addressReviewAuto: number;

  @Column({ type: 'varchar', length: 64, default: 'VIP专属客服', name: 'service_agent_name', comment: '专属客服名称（APP 专属客服聊天页展示）' })
  serviceAgentName: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'service_agent_avatar', comment: '专属客服头像 URL（/uploads/... 或外链）' })
  serviceAgentAvatar: string | null;

  @Column({ type: 'varchar', length: 255, default: '', name: 'service_greeting', comment: '专属客服招呼语（聊天页首条气泡展示）' })
  serviceGreeting: string;

  @Column({ type: 'varchar', length: 255, default: '', name: 'service_greeting_en', comment: '专属客服招呼语-英文（非中文语言展示，未配置时用内置英文兜底）' })
  serviceGreetingEn: string;

  @Column({ type: 'json', nullable: true, name: 'service_guide_questions', comment: '专属客服问题引导列表（聊天页引导 chips，如 ["如何入金？"]）' })
  serviceGuideQuestions: string[] | null;

  @Column({ type: 'json', nullable: true, name: 'service_greeting_i18n', comment: '专属客服招呼语多语言（JSON：语言键→文案；zh-CN 走 service_greeting、en 走 service_greeting_en，其余 16 语种存此）' })
  serviceGreetingI18n: Record<string, string> | null;

  @Column({ type: 'json', nullable: true, name: 'service_guide_questions_i18n', comment: '专属客服引导问题多语言（JSON：语言键→string[]，键同 service_greeting_i18n）' })
  serviceGuideQuestionsI18n: Record<string, string[]> | null;

  @Column({ type: 'int', default: 0, name: 'display_order', comment: '开户下拉排序（小者靠前）' })
  displayOrder: number;

  @Column({ type: 'varchar', length: 255, nullable: true, comment: '备注' })
  remark: string;

  @CreateDateColumn({ name: 'created_at', comment: '创建时间' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', comment: '更新时间' })
  updatedAt: Date;
}

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  DEPOSIT_REJECT_REASONS,
  REBATE_REJECT_REASONS,
  WITHDRAWAL_REJECT_REASONS,
} from '../common/funds-reject-reasons';
import { KYC_ADDRESS_REJECT_REASONS, KYC_IDENTITY_REJECT_REASONS, KycRejectReasonDef } from '../common/kyc-reject-reasons';
import { REJECT_REASON_I18N_EXTRA } from '../common/reject-reason-i18n-extra';

@Injectable()
export class MigrationService implements OnModuleInit {
  private readonly logger = new Logger(MigrationService.name);

  constructor(
    @InjectDataSource()
    private dataSource: DataSource,
  ) {}

  async onModuleInit() {
    await this.runMigrations();
  }

  private async runMigrations() {
    try {
      // 确保 migrations 表存在
      await this.ensureMigrationsTable();

      // 获取已执行的迁移
      const executedMigrations = await this.getExecutedMigrations();

      // 定义需要执行的迁移
      const migrations = [
        {
          name: '001-update-user-id-start',
          sqls: ['ALTER TABLE users AUTO_INCREMENT = 80000000'],
          description: '修改用户ID起始值为80000000',
        },
        {
          name: '002-create-quote-history-tables',
          sqls: [
            `
              CREATE TABLE IF NOT EXISTS stock_ticks (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                code VARCHAR(20) NOT NULL COMMENT '股票代码',
                seq VARCHAR(64) NOT NULL COMMENT '行情源序列号',
                tick_time TIMESTAMP NOT NULL COMMENT 'tick时间戳',
                price DECIMAL(18,6) NOT NULL COMMENT '成交价格',
                volume BIGINT NOT NULL DEFAULT 0 COMMENT '成交量',
                turnover DECIMAL(20,2) NOT NULL DEFAULT 0 COMMENT '成交额',
                trade_direction TINYINT NULL COMMENT '交易方向：1-买入，2-卖出',
                received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '接收时间',
                PRIMARY KEY (id),
                UNIQUE KEY uk_stock_ticks_code_seq (code, seq),
                KEY idx_stock_ticks_code_tick_time (code, tick_time),
                KEY idx_stock_ticks_tick_time (tick_time)
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='股票原始Tick表'
            `,
            `
              CREATE TABLE IF NOT EXISTS stock_klines (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                code VARCHAR(20) NOT NULL COMMENT '股票代码',
                interval_sec INT NOT NULL COMMENT 'K线周期，单位秒',
                bucket_time TIMESTAMP NOT NULL COMMENT 'K线桶起始时间',
                open DECIMAL(18,6) NOT NULL COMMENT '开盘价',
                high DECIMAL(18,6) NOT NULL COMMENT '最高价',
                low DECIMAL(18,6) NOT NULL COMMENT '最低价',
                close DECIMAL(18,6) NOT NULL COMMENT '收盘价',
                volume BIGINT NOT NULL DEFAULT 0 COMMENT '成交量',
                turnover DECIMAL(20,2) NOT NULL DEFAULT 0 COMMENT '成交额',
                trade_count INT NOT NULL DEFAULT 0 COMMENT '成交笔数',
                first_tick_time TIMESTAMP NOT NULL COMMENT '桶内最早tick时间',
                last_tick_time TIMESTAMP NOT NULL COMMENT '桶内最晚tick时间',
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
                PRIMARY KEY (id),
                UNIQUE KEY uk_stock_klines_code_interval_bucket (code, interval_sec, bucket_time),
                KEY idx_stock_klines_interval_bucket (interval_sec, bucket_time)
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='股票K线聚合表'
            `,
          ],
          description: '创建行情K线表和可选原始tick表',
        },
        // Destructive data-reset operations must live in explicit scripts, never startup migrations.
        {
          name: '003-guard-user-contact-null',
          sqls: [
            `
              CREATE TRIGGER trg_users_contact_no_null_guard BEFORE UPDATE ON users
              FOR EACH ROW
              BEGIN
                IF OLD.phone IS NOT NULL AND NEW.phone IS NULL THEN
                  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN: clearing bound phone is not allowed';
                END IF;
                IF OLD.email IS NOT NULL AND NEW.email IS NULL THEN
                  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN: clearing bound email is not allowed';
                END IF;
              END
            `,
          ],
          description: '数据库层兜底：禁止任何 UPDATE 将已绑定的手机号/邮箱置空（防止绕过应用层的直接 SQL 或误操作破坏核心账号数据）',
        },
        {
          name: '004-tighten-user-contact-guards',
          sqls: [
            'DROP TRIGGER IF EXISTS trg_users_contact_no_null_guard',
            `
              CREATE TRIGGER trg_users_contact_no_null_guard BEFORE UPDATE ON users
              FOR EACH ROW
              BEGIN
                IF OLD.phone IS NOT NULL AND (NEW.phone IS NULL OR NEW.phone = '') THEN
                  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN: clearing bound phone is not allowed';
                END IF;
                IF OLD.email IS NOT NULL AND (NEW.email IS NULL OR NEW.email = '') THEN
                  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN: clearing bound email is not allowed';
                END IF;
              END
            `,
            // 注册规则：手机号/邮箱至少存在其一（OAuth/管理员账号凭 googleId/facebookId/username 豁免）。
            // 存量豁免： createTime 早于 2026-11-12 11:56 事故（DROP COLUMN phone 清空历史数据）的旧行不受限，
            // 避免影响 13 个待恢复的旧测试账号登录；事故后新建行必须满足约束。
            `
              ALTER TABLE users ADD CONSTRAINT chk_users_contact_channel CHECK (
                (phone IS NOT NULL AND phone <> '')
                OR (email IS NOT NULL AND email <> '')
                OR (googleId IS NOT NULL AND googleId <> '')
                OR (facebookId IS NOT NULL AND facebookId <> '')
                OR (username IS NOT NULL AND username <> '')
                OR createTime < '2026-11-12 11:56:50'
              )
            `,
          ],
          description: '升级防置空触发器（同时拦截 NULL 和空字符串），并增加 CHECK 约束：手机号/邮箱/OAuth/管理员标识至少存在一个（事故前存量行豁免）',
        },
        {
          name: '005-user-language-default-en',
          sqls: [
            // 仅改新行默认值，存量用户 language 字段不动（非破坏性）
            `ALTER TABLE users MODIFY COLUMN language VARCHAR(8) NOT NULL DEFAULT 'en' COMMENT '账号语言（APP_LANGUAGES 之一，注册时写入，H5 切换语言时同步）'`,
          ],
          description: 'users.language 列默认值 vi → en：非法/缺失语言统一回退英语，避免俄语等新市场用户看到越南语',
        },
        {
          name: '006-products-description-ru',
          sqls: [
            // 品种简介多语言列沿用 description_* 模式；品种名称无逐语言列（仅 cn/en/vn，其余语言回退英文名），故不加 name_ru
            `ALTER TABLE products ADD COLUMN description_ru text NULL COMMENT '俄语介绍'`,
          ],
          description: '品种表新增俄语简介列 description_ru（后台品种信息管理可维护，APP ru 用户读取，缺省回退英语列）',
        },
        // 007: products 印地语简介列（与 006 description_ru 同模式；品种名称无逐语言列，hi 用户名称回退英文名）
        {
          name: '007-products-description-hi',
          sqls: [
            // 幂等：先查 INFORMATION_SCHEMA 列是否存在再加（MySQL 8 不支持 ADD COLUMN IF NOT EXISTS），
            // 列已存在时跳过，避免重复执行或手工加列后迁移报错阻断启动。
            `SET @has_description_hi = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'description_hi')`,
            `SET @ddl = IF(@has_description_hi = 0, 'ALTER TABLE products ADD COLUMN description_hi text NULL COMMENT ''印地语介绍''', 'SELECT ''description_hi 已存在，跳过''')`,
            `PREPARE stmt FROM @ddl`,
            `EXECUTE stmt`,
            `DEALLOCATE PREPARE stmt`,
          ],
          description: '品种表新增印地语简介列 description_hi（后台品种信息管理可维护，APP hi 用户读取，缺省回退英语列）',
        },
        // 008: products 韩语简介列（与 007 description_hi 同模式；品种名称无逐语言列，ko 用户名称回退英文名）
        {
          name: '008-products-description-ko',
          sqls: [
            // 幂等：先查 INFORMATION_SCHEMA 列是否存在再加（MySQL 8 不支持 ADD COLUMN IF NOT EXISTS），
            // 列已存在时跳过，避免重复执行或手工加列后迁移报错阻断启动。
            `SET @has_description_ko = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'description_ko')`,
            `SET @ddl = IF(@has_description_ko = 0, 'ALTER TABLE products ADD COLUMN description_ko text NULL COMMENT ''韩语介绍''', 'SELECT ''description_ko 已存在，跳过''')`,
            `PREPARE stmt FROM @ddl`,
            `EXECUTE stmt`,
            `DEALLOCATE PREPARE stmt`,
          ],
          description: '品种表新增韩语简介列 description_ko（后台品种信息管理可维护，APP ko 用户读取，缺省回退英语列）',
        },
        // 009: products 日语简介列（与 008 description_ko 同模式；品种名称无逐语言列，ja 用户名称回退英文名）
        {
          name: '009-products-description-ja',
          sqls: [
            // 幂等：先查 INFORMATION_SCHEMA 列是否存在再加（MySQL 8 不支持 ADD COLUMN IF NOT EXISTS），
            // 列已存在时跳过，避免重复执行或手工加列后迁移报错阻断启动。
            `SET @has_description_ja = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'description_ja')`,
            `SET @ddl = IF(@has_description_ja = 0, 'ALTER TABLE products ADD COLUMN description_ja text NULL COMMENT ''日语介绍''', 'SELECT ''description_ja 已存在，跳过''')`,
            `PREPARE stmt FROM @ddl`,
            `EXECUTE stmt`,
            `DEALLOCATE PREPARE stmt`,
          ],
          description: '品种表新增日语简介列 description_ja（后台品种信息管理可维护，APP ja 用户读取，缺省回退英语列）',
        },
        // 010: products 孟加拉语简介列（与 009 description_ja 同模式；品种名称无逐语言列，bn 用户名称回退英文名）
        {
          name: '010-products-description-bn',
          sqls: [
            // 幂等：先查 INFORMATION_SCHEMA 列是否存在再加（MySQL 8 不支持 ADD COLUMN IF NOT EXISTS），
            // 列已存在时跳过，避免重复执行或手工加列后迁移报错阻断启动。
            `SET @has_description_bn = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'description_bn')`,
            `SET @ddl = IF(@has_description_bn = 0, 'ALTER TABLE products ADD COLUMN description_bn text NULL COMMENT ''孟加拉语介绍''', 'SELECT ''description_bn 已存在，跳过''')`,
            `PREPARE stmt FROM @ddl`,
            `EXECUTE stmt`,
            `DEALLOCATE PREPARE stmt`,
          ],
          description: '品种表新增孟加拉语简介列 description_bn（后台品种信息管理可维护，APP bn 用户读取，缺省回退英语列）',
        },
        // 011: products 乌尔都语简介列（与 009/010 同模式；品种名称无逐语言列，ur 用户名称回退英文名）
        {
          name: '011-products-description-ur',
          sqls: [
            // 幂等：先查 INFORMATION_SCHEMA 列是否存在再加（MySQL 8 不支持 ADD COLUMN IF NOT EXISTS），
            // 列已存在时跳过，避免重复执行或手工加列后迁移报错阻断启动。
            `SET @has_description_ur = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'description_ur')`,
            `SET @ddl = IF(@has_description_ur = 0, 'ALTER TABLE products ADD COLUMN description_ur text NULL COMMENT ''乌尔都语介绍''', 'SELECT ''description_ur 已存在，跳过''')`,
            `PREPARE stmt FROM @ddl`,
            `EXECUTE stmt`,
            `DEALLOCATE PREPARE stmt`,
          ],
          description: '品种表新增乌尔都语简介列 description_ur（后台品种信息管理可维护，APP ur 用户读取，缺省回退英语列）',
        },
        // 012: 开户国家配置专属客服招呼语/引导问题多语言列（zh-CN 走 service_greeting 中文列、en 走 service_greeting_en 英文列，
        // 其余 16 语种（zh-TW/vi/th/ms/id/fil/es/pt/ar/tr/ru/hi/ko/ja/bn/ur）走 i18n JSON，APP 按用户语言选取）
        {
          name: '012-country-config-service-i18n',
          sqls: [
            // 幂等：先查 INFORMATION_SCHEMA 列是否存在再加（MySQL 8 不支持 ADD COLUMN IF NOT EXISTS）
            `SET @has_greeting_i18n = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'registration_country_config' AND COLUMN_NAME = 'service_greeting_i18n')`,
            `SET @ddl = IF(@has_greeting_i18n = 0, 'ALTER TABLE registration_country_config ADD COLUMN service_greeting_i18n json NULL COMMENT ''专属客服招呼语多语言（JSON：语言键→文案）''', 'SELECT ''service_greeting_i18n 已存在，跳过''')`,
            `PREPARE stmt FROM @ddl`,
            `EXECUTE stmt`,
            `DEALLOCATE PREPARE stmt`,
            `SET @has_questions_i18n = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'registration_country_config' AND COLUMN_NAME = 'service_guide_questions_i18n')`,
            `SET @ddl = IF(@has_questions_i18n = 0, 'ALTER TABLE registration_country_config ADD COLUMN service_guide_questions_i18n json NULL COMMENT ''专属客服引导问题多语言（JSON：语言键→string[]）''', 'SELECT ''service_guide_questions_i18n 已存在，跳过''')`,
            `PREPARE stmt FROM @ddl`,
            `EXECUTE stmt`,
            `DEALLOCATE PREPARE stmt`,
          ],
          description: '开户国家配置新增专属客服招呼语/引导问题多语言 JSON 列（16 语种，APP 按用户语言选取，缺省回退现有 zh/en 列）',
        },
        // 013: 入金动态国籍数据回填：历史中文名 → ISO 3166-1 alpha-2 代码（语言中立，前端 flagFor 按代码映射国旗）。
        // JOIN JSON_TABLE 只命中仍为中文国名的行，重跑/已 ISO 化数据零影响。
        {
          name: '013-deposit-feed-nationality-iso',
          sqls: [
            `
              UPDATE deposit_feed_config d
              JOIN JSON_TABLE(
                '[["阿联酋","AE"],["阿根廷","AR"],["澳大利亚","AU"],["孟加拉国","BD"],["巴林","BH"],["文莱","BN"],["巴西","BR"],["博茨瓦纳","BW"],["加拿大","CA"],["瑞士","CH"],["智利","CL"],["中国大陆","CN"],["哥伦比亚","CO"],["哥斯达黎加","CR"],["捷克","CZ"],["德国","DE"],["丹麦","DK"],["多米尼加","DO"],["厄瓜多尔","EC"],["埃及","EG"],["西班牙","ES"],["法国","FR"],["英国","GB"],["加纳","GH"],["中国香港","HK"],["印度尼西亚","ID"],["以色列","IL"],["印度","IN"],["伊拉克","IQ"],["意大利","IT"],["约旦","JO"],["日本","JP"],["肯尼亚","KE"],["吉尔吉斯斯坦","KG"],["柬埔寨","KH"],["韩国","KR"],["科威特","KW"],["哈萨克斯坦","KZ"],["老挝","LA"],["斯里兰卡","LK"],["摩洛哥","MA"],["摩尔多瓦","MD"],["马达加斯加","MG"],["缅甸","MM"],["蒙古","MN"],["中国澳门","MO"],["墨西哥","MX"],["马来西亚","MY"],["莫桑比克","MZ"],["纳米比亚","NA"],["尼日利亚","NG"],["荷兰","NL"],["挪威","NO"],["尼泊尔","NP"],["新西兰","NZ"],["阿曼","OM"],["秘鲁","PE"],["菲律宾","PH"],["巴基斯坦","PK"],["波兰","PL"],["巴拉圭","PY"],["卡塔尔","QA"],["罗马尼亚","RO"],["卢旺达","RW"],["沙特阿拉伯","SA"],["瑞典","SE"],["新加坡","SG"],["萨尔瓦多","SV"],["泰国","TH"],["塔吉克斯坦","TJ"],["土耳其","TR"],["中国台湾","TW"],["坦桑尼亚","TZ"],["乌干达","UG"],["乌拉圭","UY"],["乌兹别克斯坦","UZ"],["越南","VN"],["南非","ZA"],["赞比亚","ZM"],["津巴布韦","ZW"],["中国","CN"]]',
                '$[*]' COLUMNS (zh VARCHAR(32) PATH '$[0]', iso VARCHAR(2) PATH '$[1]')
              ) m ON d.nationality = m.zh COLLATE utf8mb4_unicode_ci
              SET d.nationality = m.iso
            `,
          ],
          description: '入金动态国籍数据回填：历史中文名 → ISO 3166-1 alpha-2 代码（APP 按代码映射国旗，语言中立）',
        },
        // 014: 学习中心两表（官网 /learn 学习页数据源，后台「前端数据配置-学习中心」可配置）。
        // 多语言列统一 JSON：键为官网 18 locale（en/zh-Hans/zh-Hant/vi/th/id/ms/fil/ko/es/ar/pt/tr/ru/hi/ja/bn/ur），
        // 种子数据由 LearnSeedService 首次启动时从官网 i18n 全量回填（仅表空时执行，幂等）。
        {
          name: '014-create-learn-center-tables',
          sqls: [
            `
              CREATE TABLE IF NOT EXISTS learn_categories (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                category_key VARCHAR(32) NOT NULL COMMENT '分类标识（官网 slug，如 basics/strategies）',
                emoji VARCHAR(16) NOT NULL DEFAULT '' COMMENT '分类图标 emoji（官网分类筛选条与卡片展示）',
                name_i18n JSON NULL COMMENT '分类名称多语言（JSON：官网 locale 键→名称）',
                display_order INT NOT NULL DEFAULT 0 COMMENT '展示顺序（官网分类筛选条排序，小者靠前）',
                enabled TINYINT(1) NOT NULL DEFAULT 1 COMMENT '上下线状态：1=展示中 0=已下线',
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
                PRIMARY KEY (id),
                UNIQUE KEY uk_learn_categories_key (category_key)
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='学习中心分类配置（官网 /learn 页分类筛选数据源）'
            `,
            `
              CREATE TABLE IF NOT EXISTS learn_articles (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                slug VARCHAR(64) NOT NULL COMMENT '文章 slug（官网 URL /learn/{slug}，如 basics-1）',
                category_key VARCHAR(32) NOT NULL COMMENT '所属分类标识（learn_categories.category_key）',
                read_time VARCHAR(16) NOT NULL DEFAULT '5 min' COMMENT '预估阅读时长（官网详情页「xx read」）',
                title_i18n JSON NULL COMMENT '标题多语言（JSON：官网 locale 键→标题）',
                desc_i18n JSON NULL COMMENT '简介多语言（JSON：官网 locale 键→简介，官网列表卡片与详情页导语）',
                content_i18n JSON NULL COMMENT '正文多语言（JSON：官网 locale 键→正文，段落间双换行分隔）',
                seo_title_i18n JSON NULL COMMENT 'SEO 标题多语言（JSON；缺失语言公开接口回退 title_i18n）',
                seo_description_i18n JSON NULL COMMENT 'SEO 描述多语言（JSON；缺失语言公开接口回退 desc_i18n）',
                seo_keywords_i18n JSON NULL COMMENT 'SEO 关键词多语言（JSON：逗号分隔；缺失语言回退 en 键）',
                display_order INT NOT NULL DEFAULT 0 COMMENT '展示顺序（官网列表排序，小者靠前）',
                enabled TINYINT(1) NOT NULL DEFAULT 1 COMMENT '上下线状态：1=展示中 0=已下线',
                published_at TIMESTAMP NULL COMMENT '发布时间（官网详情页展示；seed 为首次回填时间）',
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
                PRIMARY KEY (id),
                UNIQUE KEY uk_learn_articles_slug (slug),
                KEY idx_learn_articles_category (category_key)
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='学习中心文章配置（官网 /learn 列表与详情页数据源）'
            `,
          ],
          description: '学习中心两表（learn_categories/learn_articles）：官网 /learn 学习页数据源，后台前端数据配置-学习中心可配置，多语言 JSON 列含 SEO 三件套',
        },
        {
          name: '015-withdrawal-fee-snapshot',
          sqls: [
            `
              ALTER TABLE withdrawal_records
                ADD COLUMN channelId INT NULL COMMENT '锁定的出金渠道ID（payment_channels.id，下单时快照）',
                ADD COLUMN fee DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '手续费（下单按渠道费率/固定费锁定，0=免手续费合法配置）',
                ADD COLUMN feeRateSnapshot DECIMAL(6,3) NULL COMMENT '费率快照（%，审计追溯）',
                ADD COLUMN feeFixedUsdSnapshot DECIMAL(10,2) NULL COMMENT '固定手续费快照（USD/笔，审计追溯）',
                ADD COLUMN actualAmount DECIMAL(18,2) NOT NULL DEFAULT 0 COMMENT '实际打款净额=amount-fee（审核通过按净额出账）'
            `,
            `UPDATE withdrawal_records SET actualAmount = amount WHERE actualAmount = 0`,
          ],
          description: '出金手续费快照与净额打款：下单锁定渠道费率快照，审核通过按净额（amount-fee）出账并累计；存量单回填 actualAmount=amount 保持全额口径',
        },
        {
          name: '016-create-funds-reject-reasons',
          sqls: [
            `
              CREATE TABLE IF NOT EXISTS funds_reject_reasons (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                scene VARCHAR(20) NOT NULL COMMENT '审核场景：deposit/withdrawal/rebate/kyc_identity/kyc_address',
                reasonKey VARCHAR(128) NOT NULL COMMENT '原因键（=zh-CN 文案，审核驳回落库值）',
                i18n JSON NOT NULL COMMENT '多语言文案 JSON（zh-CN/vi/en/ar/tr/ru/hi/ko/ja/bn/ur）',
                status TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1=启用 0=停用（停用后审核端不可选）',
                sort INT NOT NULL DEFAULT 0 COMMENT '展示排序（小在前）',
                updater VARCHAR(50) NULL COMMENT '最后操作人',
                createdAt DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                updateTime DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                PRIMARY KEY (id),
                UNIQUE KEY uk_funds_reject_reasons_scene_key (scene, reasonKey)
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='审核驳回原因字典（后台审核管理可维护，种子来自静态常量）'
            `,
          ],
          description: '审核驳回原因字典表：5 场景（入金/出金/返佣/KYC身份/KYC地址），DB 启用键为审核端校验口径（静态常量兜底），种子在迁移完成后幂等写入',
        },
        {
          name: '017-withdrawal-secondary-approval-audit',
          sqls: [
            `
              CREATE TABLE IF NOT EXISTS system_configs (
                configKey VARCHAR(64) NOT NULL COMMENT '配置键',
                configValue VARCHAR(255) NOT NULL DEFAULT '' COMMENT '配置值',
                remark VARCHAR(255) NULL COMMENT '配置说明',
                updateTime DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
                PRIMARY KEY (configKey)
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='系统配置（KV）：大额出金二级审批阈值等'
            `,
            `INSERT IGNORE INTO system_configs (configKey, configValue, remark)
               VALUES ('withdrawal_secondary_threshold_usd', '0', '大额出金二级审批阈值（USD，0=关闭二级审批）')`,
            `ALTER TABLE withdrawal_records
               ADD COLUMN requireSecondary TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否需二级审批：1=超阈值大额出金，一审通过后进入二审，二审通过才打款'`,
            `ALTER TABLE admin_approvals
               ADD COLUMN orderNo VARCHAR(32) NULL COMMENT '关联业务单号（withdrawal 二审为出金单号 WD…）'`,
            `ALTER TABLE user_operation_logs
               ADD COLUMN orderNo VARCHAR(64) NULL COMMENT '关联业务单号（入金 DP…/出金 WD…，按单号审计查询）',
               ADD COLUMN ip VARCHAR(64) NULL COMMENT '操作人来源 IP（x-forwarded-for 首段兜底 socket）'`,
          ],
          description: '大额出金二级审批流 + 审计日志增强：system_configs 阈值配置（默认 0=关闭）、出金单 requireSecondary 标记、审批单关联出金单号、操作日志补 orderNo/IP 字段',
        },
        {
          name: '018-kyc-auto-review-switch',
          sqls: [
            `ALTER TABLE registration_country_config
               ADD COLUMN identityReviewAuto TINYINT(1) NOT NULL DEFAULT 0 COMMENT '身份审核自动通过：1=用户提交 KYC 后系统直接置为已通过，0=人工审核',
               ADD COLUMN addressReviewAuto TINYINT(1) NOT NULL DEFAULT 0 COMMENT '地址审核自动通过：1=用户提交地址证明后系统直接置为已通过，0=人工审核'`,
          ],
          description: '开户国家配置新增身份/地址审核自动通过开关（CFG-005）：按国家维度配置 KYC 审核模式，开启后用户提交资料即时通过',
        },
        // 019: 交易订单补充开仓点K线时间锚点 + 结算结果确认时间（幂等 ADD COLUMN）
        {
          name: '019-trade-order-entry-anchor-and-ack',
          sqls: [
            `SET @has_entry_chart_time = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trade_orders' AND COLUMN_NAME = 'entry_chart_time')`,
            `SET @ddl = IF(@has_entry_chart_time = 0, 'ALTER TABLE trade_orders ADD COLUMN entry_chart_time BIGINT NULL COMMENT ''开仓点K线时间（unix秒，行情源口径）''', 'SELECT ''entry_chart_time 已存在，跳过''')`,
            `PREPARE stmt FROM @ddl`,
            `EXECUTE stmt`,
            `DEALLOCATE PREPARE stmt`,
            `SET @has_result_ack = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trade_orders' AND COLUMN_NAME = 'result_acknowledged_at')`,
            `SET @ddl = IF(@has_result_ack = 0, 'ALTER TABLE trade_orders ADD COLUMN result_acknowledged_at TIMESTAMP NULL COMMENT ''结算结果已确认时间（点击重新交易时写入）''', 'SELECT ''result_acknowledged_at 已存在，跳过''')`,
            `PREPARE stmt FROM @ddl`,
            `EXECUTE stmt`,
            `DEALLOCATE PREPARE stmt`,
          ],
          description: '交易订单表新增 entry_chart_time（开仓点K线时间锚点，用于切页/刷新后精确恢复开仓标识）与 result_acknowledged_at（结算结果确认时间，用于「重新交易」点击后刷新不回滚）',
        },
      ];

      // 执行未执行的迁移
      for (const migration of migrations) {
        if (!executedMigrations.includes(migration.name)) {
          await this.executeMigration(migration);
        } else {
          this.logger.log(`迁移 ${migration.name} 已执行，跳过`);
        }
      }

      // 迁移 016 后置种子：静态驳回原因写入字典表（逐行幂等，不覆盖后台已做的停用/改名）
      await this.seedRejectReasons();
    } catch (error) {
      this.logger.error('迁移执行失败', error);
    }
  }

  /** 驳回原因字典种子：INSERT IGNORE 保证幂等，且不碰已存在的行（保留后台启停/编辑结果） */
  private async seedRejectReasons() {
    const seeds: Array<{ scene: string; items: KycRejectReasonDef[] }> = [
      { scene: 'deposit', items: DEPOSIT_REJECT_REASONS },
      { scene: 'withdrawal', items: WITHDRAWAL_REJECT_REASONS },
      { scene: 'rebate', items: REBATE_REJECT_REASONS },
      { scene: 'kyc_identity', items: KYC_IDENTITY_REJECT_REASONS },
      { scene: 'kyc_address', items: KYC_ADDRESS_REJECT_REASONS },
    ];
    try {
      for (const { scene, items } of seeds) {
        for (let index = 0; index < items.length; index++) {
          const item = items[index];
          // 首批 11 语 + 7 语扩展（reject-reason-i18n-extra）合并为完整 18 语
          const i18n = { ...item.i18n, ...(REJECT_REASON_I18N_EXTRA[scene]?.[item.key] ?? {}) };
          await this.dataSource.query(
            `INSERT IGNORE INTO funds_reject_reasons (scene, reasonKey, i18n, status, sort) VALUES (?, ?, ?, 1, ?)`,
            [scene, item.key, JSON.stringify(i18n), index],
          );
        }
      }
    } catch (error) {
      // 种子失败不阻断启动：审核端校验会回退静态常量
      this.logger.warn(`驳回原因字典种子写入失败（审核端将回退静态常量）：${(error as Error).message}`);
    }
  }

  private async ensureMigrationsTable() {
    const queryRunner = this.dataSource.createQueryRunner();
    try {
      await queryRunner.query(`
        CREATE TABLE IF NOT EXISTS migrations (
          id INT AUTO_INCREMENT PRIMARY KEY,
          name VARCHAR(255) UNIQUE NOT NULL COMMENT '迁移文件名',
          executedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '执行时间'
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='数据库迁移记录表';
      `);
    } finally {
      await queryRunner.release();
    }
  }

  private async getExecutedMigrations(): Promise<string[]> {
    const queryRunner = this.dataSource.createQueryRunner();
    try {
      const result = await queryRunner.query('SELECT name FROM migrations');
      return result.map((row: any) => row.name);
    } finally {
      await queryRunner.release();
    }
  }

  private async executeMigration(migration: {
    name: string;
    sqls: string[];
    description: string;
  }) {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      this.logger.log(
        `开始执行迁移: ${migration.name} - ${migration.description}`,
      );

      // 执行所有迁移 SQL
      for (const sql of migration.sqls) {
        await queryRunner.query(sql);
      }

      // 记录迁移
      await queryRunner.query('INSERT INTO migrations (name) VALUES (?)', [
        migration.name,
      ]);

      await queryRunner.commitTransaction();
      this.logger.log(`迁移 ${migration.name} 执行成功`);
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`迁移 ${migration.name} 执行失败`, error);
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}

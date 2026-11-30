require('reflect-metadata');
const { execFileSync } = require('node:child_process');
const bcrypt = require('bcrypt');
const { NestFactory } = require('@nestjs/core');
const { DataSource } = require('typeorm');
const { AppModule } = require('./dist/src/app.module.js');
const { MigrationService } = require('./dist/src/migration/migration.service.js');
const { AdminSeedService } = require('./dist/src/admin/admin-seed.service.js');
const { BUILTIN_SUPER_ADMIN } = require('./dist/src/admin/permission.constant.js');

const inProgress = 'production-bootstrap-in-progress';
const schemaHead = '019-trade-order-entry-anchor-and-ack';
const baseline = {
  '006-products-description-ru': ['products.description_ru'],
  '015-withdrawal-fee-snapshot': [
    'withdrawal_records.channelId', 'withdrawal_records.fee',
    'withdrawal_records.feeRateSnapshot', 'withdrawal_records.feeFixedUsdSnapshot',
    'withdrawal_records.actualAmount',
  ],
  '017-withdrawal-secondary-approval-audit': [
    'system_configs.configKey', 'withdrawal_records.requireSecondary',
    'admin_approvals.orderNo', 'user_operation_logs.orderNo', 'user_operation_logs.ip',
  ],
  '018-kyc-auto-review-switch': [
    'registration_country_config.identityReviewAuto',
    'registration_country_config.addressReviewAuto',
  ],
};

async function bootstrap() {
  const applicationEnv = { ...process.env };
  // Trigger creation with MySQL binary logging enabled requires the bootstrap database administrator.
  process.env.DB_USER = 'root';
  process.env.DB_PASSWD = process.env.MYSQL_ROOT_PASSWORD;
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  const db = app.get(DataSource);
  const lock = db.createQueryRunner();
  try {
    const [{ acquired }] = await lock.query(
      "SELECT GET_LOCK(CONCAT(DATABASE(), ':production-bootstrap'), 60) AS acquired",
    );
    if (Number(acquired) !== 1) throw new Error('Could not lock database bootstrap');

    const tables = await db.query(
      'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()',
    );
    const hasMigrations = tables.some(({ name }) => name === 'migrations');
    const migrations = hasMigrations ? await db.query('SELECT name FROM migrations') : [];
    const names = new Set(migrations.map(({ name }) => name));
    const isEmpty = tables.length === 0 || (tables.length === 1 && hasMigrations && names.size === 0);

    if (!isEmpty && !names.has(inProgress)) {
      if (!names.has(schemaHead)) throw new Error('Existing database needs a complete JP System backup');
      console.log('Existing database found. Skipping fresh installation.');
      return;
    }

    const password = applicationEnv.ADMIN_PASSWORD;
    if (!password || password.length < 12) throw new Error('ADMIN_PASSWORD must be at least 12 characters');
    await db.query(`
      CREATE TABLE IF NOT EXISTS migrations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL COMMENT '迁移文件名',
        executedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '执行时间'
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='数据库迁移记录表'
    `);
    await db.query('INSERT IGNORE INTO migrations (name) VALUES (?)', [inProgress]);

    const planned = await db.driver.createSchemaBuilder().log();
    for (const { query, parameters } of planned.upQueries) {
      if (!/^(CREATE (TABLE|(?:UNIQUE )?INDEX) |ALTER TABLE .+ ADD CONSTRAINT )/s.test(query)) continue;
      // MySQL requires matching precision for a DATETIME column and its timestamp default.
      const sql = query.startsWith('CREATE TABLE `funds_reject_reasons`')
        ? query.replace(/datetime(?= NOT NULL DEFAULT CURRENT_TIMESTAMP\(6\))/gi, 'datetime(6)')
        : query;
      await db.query(sql, parameters);
    }

    const installed = await db.query(
      'SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()',
    );
    const columns = new Set(installed.map(({ t, c }) => `${t}.${c}`));
    for (const [migration, expected] of Object.entries(baseline)) {
      if (expected.some((column) => !columns.has(column))) throw new Error(`Missing baseline columns for ${migration}`);
      await db.query('INSERT IGNORE INTO migrations (name) VALUES (?)', [migration]);
    }
    await db.query(
      'INSERT IGNORE INTO system_configs (configKey, configValue, remark) VALUES (?, ?, ?)',
      ['withdrawal_secondary_threshold_usd', '0', '大额出金二级审批阈值（USD，0=关闭二级审批）'],
    );
    await app.get(MigrationService).onModuleInit();
    const [head] = await db.query('SELECT name FROM migrations WHERE name = ?', [schemaHead]);
    if (!head) throw new Error('Initial schema migrations did not complete');

    const { username, name, roleKey, remark } = BUILTIN_SUPER_ADMIN;
    await db.query(
      'INSERT IGNORE INTO admin_accounts (username, password, name, role_key, status, remark) VALUES (?, ?, ?, ?, 1, ?)',
      [username, await bcrypt.hash(password, 12), name, roleKey, remark],
    );
    await app.get(AdminSeedService).onApplicationBootstrap();
    const [admin] = await db.query(
      'SELECT a.password FROM admin_accounts a JOIN admin_roles r ON r.`key` = a.role_key WHERE a.username = ? AND a.role_key = ? AND a.status = 1',
      [username, roleKey],
    );
    if (!admin || !await bcrypt.compare(password, admin.password)) throw new Error('Administrator initialization failed');

    execFileSync('npm', ['run', 'seed:prod'], { env: applicationEnv, stdio: 'inherit' });
    await db.query(`
      INSERT INTO trading_settings (
        orderNum, type, code, nameCn, nameEn, nameVn, currencyType, marginCurrency,
        decimalPlaces, bidSpread, askSpread, spread, contractSize, minPriceChange,
        fixedLeverage, liquidationRange, forcedLiquidationRatio, tradingHours, quote_source
      )
      SELECT p.order_num, p.type, p.code, p.name_cn, p.name_en, p.name_vn, p.currency_type, p.margin_currency,
        p.decimal_places, p.bid_spread, p.ask_spread, p.spread, p.contract_size, p.min_price_change,
        p.fixed_leverage, p.liquidation_range, p.forced_liquidation_ratio, p.trading_hours, '模拟行情源'
      FROM products p
      WHERE p.is_active = 1 AND NOT EXISTS (SELECT 1 FROM trading_settings t WHERE t.code = p.code)
    `);
    const [{ total }] = await db.query('SELECT COUNT(*) AS total FROM trading_settings');
    if (!Number(total)) throw new Error('No trading products were initialized');
    await db.query('DELETE FROM migrations WHERE name = ?', [inProgress]);
    console.log('Production database initialization complete.');
  } finally {
    await lock.release();
    await app.close();
  }
}

bootstrap().then(() => process.exit(0)).catch((error) => {
  console.error(error.message);
  process.exit(1);
});

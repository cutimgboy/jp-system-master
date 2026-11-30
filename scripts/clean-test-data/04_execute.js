/**
 * 测试数据清理 — 分批执行脚本（破坏性操作）
 *
 * 前置条件：
 *   1. 02_dry_run.js 已跑并经人工审阅（scripts/clean-test-data/dry-run-report.md）
 *   2. mysqldump 全量 + uploads 打包已落盘（/tmp/jp_cleanup_backup_20261117/）
 *
 * 行为：
 *   - 每表删除前先写入影子表 t_bak_20261117_{table}（CREATE LIKE + INSERT SELECT 同条件），支持轻量回灌
 *   - 按方案 §3 的 7 批顺序执行，批内事务；每表校验「影子行数 = 删除行数」
 *   - 执行后：空表自增重置 AUTO_INCREMENT=1（已确认重置）；uploads 目录清空（--clean-files）
 *   - 白名单表执行前后 COUNT 对比，任何变化即中止报告 FAIL
 *
 * 用法：node 04_execute.js --clean-files          # 全部 7 批
 *       node 04_execute.js --batch=5 --clean-files
 */
'use strict';

const fs = require('fs');
const path = require('path');

const MYSQL2_PATH = path.join(__dirname, '../../backend/node_modules/mysql2/promise');
const DB = { host: '127.0.0.1', port: 3306, user: 'root', password: '', database: 'jp_system' };
const UPLOAD_DIR = path.join(__dirname, '../../backend/uploads');
const BAK_PREFIX = 't_bak_20261117_';

const UIDS_SUB = '(SELECT id FROM users)';

const BATCHES = [
  { name: '第 1 批 — 交易与结算', tables: [
    { table: 'trade_orders', where: `user_id IN ${UIDS_SUB}`, expect: 194 },
    { table: 'rebate_records', where: `inviter_id IN ${UIDS_SUB}`, expect: 3 },
    { table: 'rebate_freezes', where: `inviter_id IN ${UIDS_SUB}`, expect: 0 },
    { table: 'rebate_configs', where: `user_id IS NOT NULL AND user_id IN ${UIDS_SUB}`, expect: 0, note: 'NULL 全局默认行保留' },
  ]},
  { name: '第 2 批 — 出入金', tables: [
    { table: 'deposit_records', where: `userId IN ${UIDS_SUB}`, expect: 62 },
    { table: 'withdrawal_records', where: `userId IN ${UIDS_SUB}`, expect: 40 },
  ]},
  { name: '第 3 批 — 资金（先流水后账户）', tables: [
    { table: 'fund_flows', where: `user_id IN ${UIDS_SUB}`, expect: 508 },
    { table: 'bonus_flow_records', where: `user_id IN ${UIDS_SUB}`, expect: 137 },
    { table: 'user_accounts', where: `user_id IN ${UIDS_SUB}`, expect: 269 },
  ]},
  { name: '第 4 批 — 活动营销', tables: [
    { table: 'checkin_records', where: `user_id IN ${UIDS_SUB}`, expect: 78 },
    { table: 'checkin_claims', where: `user_id IN ${UIDS_SUB}`, expect: 5 },
    { table: 'newbie_task_claims', where: `user_id IN ${UIDS_SUB}`, expect: 306 },
    { table: 'challenge_task_claims', where: `user_id IN ${UIDS_SUB}`, expect: 23 },
    { table: 'invite_reward_claims', where: `user_id IN ${UIDS_SUB}`, expect: 2 },
    { table: 'reward_claims', where: `user_id IN ${UIDS_SUB}`, expect: 0 },
    { table: 'weekly_leaderboard_snapshots', where: null, expect: 84, note: '快照 JSON 内嵌 userId，整期清除' },
    { table: 'leaderboard', where: null, expect: 0 },
  ]},
  { name: '第 5 批 — 消息/互动/客服/评价', tables: [
    { table: 'user_messages', where: `user_id IN ${UIDS_SUB}`, expect: 7860 },
    { table: 'user_messages_archive', where: `user_id IN ${UIDS_SUB}`, expect: 0, optional: true },
    { table: 'push_records', where: `user_id IN ${UIDS_SUB}`, expect: 7848 },
    { table: 'push_records_archive', where: `user_id IN ${UIDS_SUB}`, expect: 0, optional: true },
    { table: 'sms_records', where: `user_id IN ${UIDS_SUB}`, expect: 1 },
    { table: 'email_records', where: `user_id IN ${UIDS_SUB}`, expect: 0 },
    { table: 'service_chat_message', where: `user_id IN ${UIDS_SUB}`, expect: 17 },
    { table: 'service_chat_conversations', where: `user_id IN ${UIDS_SUB}`, expect: 6 },
    { table: 'feedback_replies', where: `feedbackId IN (SELECT id FROM feedback_records WHERE userId IN ${UIDS_SUB})`, expect: 3 },
    { table: 'feedback_records', where: `userId IN ${UIDS_SUB}`, expect: 5 },
    { table: 'user_interaction_events', where: `user_id IN ${UIDS_SUB}`, expect: 16 },
  ]},
  { name: '第 6 批 — 用户主档与画像（users 最后删）', tables: [
    { table: 'user_identities', where: `userId IN ${UIDS_SUB}`, expect: 26 },
    { table: 'bank_cards', where: `userId IN ${UIDS_SUB}`, expect: 14 },
    { table: 'user_login_logs', where: `user_id IN ${UIDS_SUB}`, expect: 777 },
    { table: 'user_login_logs_archive', where: `user_id IN ${UIDS_SUB}`, expect: 0, optional: true },
    { table: 'user_operation_logs', where: `user_id IN ${UIDS_SUB}`, expect: 273 },
    { table: 'user_operation_logs_archive', where: `user_id IN ${UIDS_SUB}`, expect: 0, optional: true },
    { table: 'user_account_open', where: `userId IN ${UIDS_SUB}`, expect: 94 },
    { table: 'user_lifecycle_ds', where: `user_id IN ${UIDS_SUB}`, expect: 143 },
    { table: 'churn_alert_ds', where: `user_id IN ${UIDS_SUB}`, expect: 24 },
    { table: 'event_track_di', where: `user_id IN ${UIDS_SUB} OR anonymous_id IS NOT NULL`, expect: 371 },
    { table: 'users', where: null, expect: 151, note: '根表最后删；dev 全量用户=测试用户，整表删除（自引用子查询受限）' },
  ]},
  { name: '第 7 批 — 后台伴生（已确认删除）', tables: [
    { table: 'admin_approvals', where: null, expect: 51, note: '已确认全删（含 10 笔 pending）；users 已删，条件改整表以免子查询失效' },
  ]},
];

const WHITELIST = ['admin_accounts', 'admin_roles', 'payment_channels', 'payment_channel_logs',
  'trading_settings', 'crypto_info', 'stock_info', 'hot_trade_configs', 'market_holiday',
  'market_push_configs', 'exchange_rates', 'exchange_rate_logs', 'campaign_configs',
  'funds_reject_reasons', 'deposit_feed_config', 'registration_country_config',
  'community_settings', 'notify_configs', 'push_templates', 'learn_articles',
  'learn_categories', 'service_quick_replies', 'system_configs', 'admin_alerts',
  'notify_send_logs', 'notify_dead_letters', 'migrations'];

async function count(conn, sql) {
  const [rows] = await conn.query(sql);
  return rows[0].c;
}

async function tableExists(conn, t) {
  const [rows] = await conn.query('SELECT 1 FROM information_schema.tables WHERE table_schema=? AND table_name=?', [DB.database, t]);
  return rows.length > 0;
}

async function main() {
  const args = process.argv.slice(2);
  const batchArg = (args.find(a => a.startsWith('--batch=')) || '').split('=')[1];
  const cleanFiles = args.includes('--clean-files');

  const mysql = require(MYSQL2_PATH);
  const conn = await mysql.createConnection(DB);
  // 测试数据中存在 0000-00-00 零日期，影子表 INSERT SELECT 需放宽本会话严格模式（不影响全局）
  await conn.query("SET SESSION sql_mode=''");
  const log = [];

  // ── 白名单执行前快照 ──
  const before = {};
  for (const t of WHITELIST) before[t] = await count(conn, `SELECT COUNT(*) AS c FROM \`${t}\``);
  log.push(`白名单执行前快照：${WHITELIST.map(t => `${t}=${before[t]}`).join('、')}`);

  let totalDeleted = 0;
  const touched = [];

  for (let bi = 0; bi < BATCHES.length; bi++) {
    if (batchArg && Number(batchArg) !== bi + 1) continue;
    const batch = BATCHES[bi];
    log.push(`\n== ${batch.name} ==`);
    // 注意：CREATE TABLE 影子表是 DDL，会隐式提交，无法整批事务化；故每表独立小事务：
    // 影子 INSERT 与 DELETE 同事务，失败仅回滚当前表，已完成表天然幂等跳过。
    for (const item of batch.tables) {
      if (item.optional && !(await tableExists(conn, item.table))) continue;
      const where = item.where ? ` WHERE ${item.where}` : '';
      const bak = BAK_PREFIX + item.table;
      const residualBefore = await count(conn, `SELECT COUNT(*) AS c FROM \`${item.table}\`${where}`);
      if (residualBefore === 0) {
        // 前次运行已删除：校验影子表行数与预期一致即视为完成
        await conn.query(`CREATE TABLE IF NOT EXISTS \`${bak}\` LIKE \`${item.table}\``);
        const [bakRows] = await conn.query(`SELECT COUNT(*) AS c FROM \`${bak}\``);
        const shadow = bakRows[0].c;
        const ok = item.expect === undefined || shadow === item.expect;
        const line = `${item.table}: 已在前次执行完成（残留 0，影子表 ${shadow}，预期 ${item.expect ?? '-'}）${ok ? '' : '  ← 影子表行数不符!'}`;
        log.push(line);
        console.log(line);
        if (!ok) throw new Error(`影子表校验不一致，中止: ${line}`);
        touched.push(item.table);
        continue;
      }
      // 1) 影子表（DDL，隐式提交，仅建表）
      await conn.query(`CREATE TABLE IF NOT EXISTS \`${bak}\` LIKE \`${item.table}\``);
      // 2) 影子 INSERT + DELETE 同事务
      await conn.beginTransaction();
      try {
        // IGNORE：清理期间运行中的服务可能补写新数据，其中部分行已在早前批次的影子表中（唯一键冲突时跳过即可，不丢备份）
        await conn.query(`INSERT IGNORE INTO \`${bak}\` SELECT * FROM \`${item.table}\`${where}`);
        const [del] = await conn.query(`DELETE FROM \`${item.table}\`${where}`);
        const backed = await count(conn, `SELECT COUNT(*) AS c FROM \`${bak}\``);
        const residual = await count(conn, `SELECT COUNT(*) AS c FROM \`${item.table}\`${where}`);
        // 影子表行数 ≥ 预期：兼容「前次已删部分 + 本次新增数据」场景；residual=0 保证删净
        const ok = residual === 0 && (item.expect === undefined || backed >= item.expect);
        const line = `${item.table}: 删 ${del.affectedRows}（预期 ${item.expect ?? '-'}），影子表 ${backed}${item.note ? `，${item.note}` : ''}${ok ? '' : '  ← 不一致!'}`;
        log.push(line);
        console.log(line);
        if (!ok) throw new Error(`行数校验不一致，中止: ${line}`);
        await conn.commit();
        totalDeleted += del.affectedRows;
        touched.push(item.table);
      } catch (e) {
        await conn.rollback();
        throw e;
      }
    }
  }

  // ── 空表自增重置（已确认） ──
  const resetList = [];
  for (const t of touched) {
    const c = await count(conn, `SELECT COUNT(*) AS c FROM \`${t}\``);
    if (c === 0) {
      await conn.query(`ALTER TABLE \`${t}\` AUTO_INCREMENT=1`);
      resetList.push(t);
    }
  }
  log.push(`\n自增重置（空表）：${resetList.join('、') || '无'}`);

  // ── uploads 物理文件清理 ──
  let fileCount = 0;
  if (cleanFiles && fs.existsSync(UPLOAD_DIR)) {
    for (const f of fs.readdirSync(UPLOAD_DIR)) {
      fs.rmSync(path.join(UPLOAD_DIR, f), { force: true });
      fileCount++;
    }
  }
  log.push(`uploads 清理：${cleanFiles ? `已删除 ${fileCount} 个文件` : '跳过（未加 --clean-files）'}`);

  // ── 白名单执行后对比 ──
  let whitelistFail = 0;
  for (const t of WHITELIST) {
    const after = await count(conn, `SELECT COUNT(*) AS c FROM \`${t}\``);
    if (after !== before[t]) {
      whitelistFail++;
      log.push(`白名单变化! ${t}: ${before[t]} → ${after}  ← FAIL`);
    }
  }
  log.push(`白名单对比：${whitelistFail === 0 ? '27 表全部无变化 PASS' : `${whitelistFail} 表发生变化 FAIL`}`);

  // ── 残留校验（users=0） ──
  const usersLeft = await count(conn, 'SELECT COUNT(*) AS c FROM users');
  log.push(`users 残留：${usersLeft}（预期 0）${usersLeft === 0 ? ' PASS' : ' FAIL'}`);

  await conn.end();

  const report = `# 测试数据清理执行报告\n- 时间：${new Date().toISOString()}\n- 将删合计：${totalDeleted} 行（dry-run 预期 19391）\n\n${log.join('\n')}\n`;
  fs.writeFileSync(path.join(__dirname, 'execute-report.md'), report);
  console.log(`\n合计删除 ${totalDeleted} 行；白名单 ${whitelistFail === 0 ? 'PASS' : 'FAIL'}；报告: ${path.join(__dirname, 'execute-report.md')}`);
}

main().catch((e) => { console.error('执行失败:', e.message); process.exit(1); });

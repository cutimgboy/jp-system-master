/**
 * 测试数据清理 — dry-run 脚本（零写入）
 *
 * 仅执行 SELECT COUNT / information_schema 查询，不做任何 DELETE/UPDATE/ALTER/文件操作。
 * 输出：每表将删行数 + 批次汇总 + 白名单表行数快照，供人工审阅后再进入备份/执行阶段。
 *
 * 用法：node scripts/clean-test-data/02_dry_run.js [--json]
 * 依赖：JP-system-master/backend/node_modules 中的 mysql2
 */
'use strict';

const fs = require('fs');
const path = require('path');

const MYSQL2_PATH = path.join(__dirname, '../../backend/node_modules/mysql2/promise');
const DB = { host: '127.0.0.1', port: 3306, user: 'root', password: '', database: 'jp_system' };
const UPLOAD_DIR = path.join(__dirname, '../../backend/uploads');

/** :uids 语义 = 全量测试用户（dev 已确认 136 用户全为测试）。SQL 用子查询实现，避免暴删语义。 */
const UIDS_SUB = '(SELECT id FROM users)';

/** 批次清单（与 docs/test-data-cleanup-plan.md §3 一一对应）；cols 为候选列，按存在性匹配 */
const BATCHES = [
  {
    name: '第 1 批 — 交易与结算',
    tables: [
      { table: 'trade_orders', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'rebate_records', col: 'inviter_id', where: `inviter_id IN ${UIDS_SUB}` },
      { table: 'rebate_freezes', col: 'inviter_id', where: `inviter_id IN ${UIDS_SUB}` },
      { table: 'rebate_configs', col: 'user_id', where: `user_id IS NOT NULL AND user_id IN ${UIDS_SUB}`, note: 'NULL 全局默认行保留' },
    ],
  },
  {
    name: '第 2 批 — 出入金',
    tables: [
      { table: 'deposit_records', col: 'userId', where: `userId IN ${UIDS_SUB}`, note: '凭证文件同步删' },
      { table: 'withdrawal_records', col: 'userId', where: `userId IN ${UIDS_SUB}` },
    ],
  },
  {
    name: '第 3 批 — 资金（先流水后账户）',
    tables: [
      { table: 'fund_flows', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'bonus_flow_records', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'user_accounts', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
    ],
  },
  {
    name: '第 4 批 — 活动营销',
    tables: [
      { table: 'checkin_records', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'checkin_claims', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'newbie_task_claims', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'challenge_task_claims', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'invite_reward_claims', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'reward_claims', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'weekly_leaderboard_snapshots', where: '1=1', note: '快照 JSON 内嵌 userId，已确认整期清除' },
      { table: 'leaderboard', where: '1=1', optional: true },
    ],
  },
  {
    name: '第 5 批 — 消息/互动/客服/评价',
    tables: [
      { table: 'user_messages', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'user_messages_archive', col: 'user_id', where: `user_id IN ${UIDS_SUB}`, optional: true },
      { table: 'push_records', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'push_records_archive', col: 'user_id', where: `user_id IN ${UIDS_SUB}`, optional: true },
      { table: 'sms_records', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'email_records', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'service_chat_message', col: 'user_id', where: `user_id IN ${UIDS_SUB}`, note: '先删消息' },
      { table: 'service_chat_conversations', col: 'user_id', where: `user_id IN ${UIDS_SUB}`, note: '后删会话' },
      { table: 'feedback_replies', col: 'feedbackId', where: `feedbackId IN (SELECT id FROM feedback_records WHERE userId IN ${UIDS_SUB})`, note: '经 feedback_records 间接关联，先删回复' },
      { table: 'feedback_records', col: 'userId', where: `userId IN ${UIDS_SUB}` },
      { table: 'user_interaction_events', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
    ],
  },
  {
    name: '第 6 批 — 用户主档与画像（users 最后删）',
    tables: [
      { table: 'user_identities', col: 'userId', where: `userId IN ${UIDS_SUB}`, note: '证件/自拍照文件同步删' },
      { table: 'bank_cards', col: 'userId', where: `userId IN ${UIDS_SUB}` },
      { table: 'user_login_logs', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'user_login_logs_archive', col: 'user_id', where: `user_id IN ${UIDS_SUB}`, optional: true },
      { table: 'user_operation_logs', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'user_operation_logs_archive', col: 'user_id', where: `user_id IN ${UIDS_SUB}`, optional: true },
      { table: 'user_account_open', col: 'userId', where: `userId IN ${UIDS_SUB}` },
      { table: 'user_lifecycle_ds', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'churn_alert_ds', col: 'user_id', where: `user_id IN ${UIDS_SUB}` },
      { table: 'event_track_di', col: 'user_id', where: `user_id IN ${UIDS_SUB} OR anonymous_id IS NOT NULL` },
      { table: 'users', col: 'id', where: `id IN ${UIDS_SUB}`, note: '根表，最后删' },
    ],
  },
  {
    name: '第 7 批 — 后台伴生（已确认删除项）',
    tables: [
      { table: 'admin_approvals', where: null, special: 'admin_approvals' },
    ],
  },
];

/** 保留白名单快照（只读 COUNT，供执行前后对比） */
const WHITELIST_SNAPSHOT = [
  'admin_accounts', 'admin_roles', 'payment_channels', 'payment_channel_logs',
  'trading_settings', 'crypto_info', 'stock_info', 'hot_trade_configs',
  'market_holiday', 'market_push_configs', 'exchange_rates', 'exchange_rate_logs',
  'campaign_configs', 'funds_reject_reasons', 'deposit_feed_config',
  'registration_country_config', 'community_settings', 'notify_configs',
  'push_templates', 'learn_articles', 'learn_categories',
  'service_quick_replies', 'system_configs', 'admin_alerts',
  'notify_send_logs', 'notify_dead_letters', 'migrations',
];

async function tableExists(conn, t) {
  const [rows] = await conn.query('SELECT 1 FROM information_schema.tables WHERE table_schema=? AND table_name=?', [DB.database, t]);
  return rows.length > 0;
}

async function countWhere(conn, t, where) {
  const [rows] = await conn.query(`SELECT COUNT(*) AS c FROM \`${t}\`${where ? ` WHERE ${where}` : ''}`);
  return rows[0].c;
}

/** admin_approvals 专项盘点：pending/升级告警/按 kind 分布。userId 均为测试用户 → 全表将删 */
async function inspectAdminApprovals(conn) {
  const [all] = await conn.query('SELECT COUNT(*) AS c FROM admin_approvals');
  const [pending] = await conn.query("SELECT COUNT(*) AS c FROM admin_approvals WHERE status='pending'");
  const [upgrade] = await conn.query("SELECT COUNT(*) AS c FROM admin_alerts WHERE event_type LIKE '%approval%'");
  const [byKind] = await conn.query('SELECT kind, status, COUNT(*) AS c FROM admin_approvals GROUP BY kind, status ORDER BY kind, status');
  return { total: all[0].c, pending: pending[0].c, upgradeAlerts: upgrade[0].c, byTargetType: byKind };
}

async function main() {
  const mysql = require(MYSQL2_PATH);
  const conn = await mysql.createConnection(DB);

  const report = { generatedAt: new Date().toISOString(), db: DB.database, batches: [], whitelist: [] };
  let totalRows = 0;

  for (const batch of BATCHES) {
    const entries = [];
    for (const item of batch.tables) {
      const base = { table: item.table, col: item.col || null, note: item.note || null };
      if (!(await tableExists(conn, item.table))) {
        if (item.optional) continue;
        entries.push({ ...base, exists: false, willDelete: 0 });
        continue;
      }
      if (item.special === 'admin_approvals') {
        const info = await inspectAdminApprovals(conn);
        entries.push({ table: 'admin_approvals', exists: true, willDelete: info.total, pending: info.pending, upgradeAlerts: info.upgradeAlerts, byTargetType: info.byTargetType, note: '已确认删除：userId 均为测试用户，随 users 级联全删（含 10 笔 pending）' });
        totalRows += info.total;
        continue;
      }
      const c = await countWhere(conn, item.table, item.where).catch((e) => { throw new Error(`[${item.table}] ${e.message}`); });
      entries.push({ ...base, exists: true, willDelete: c });
      totalRows += c;
    }
    const sum = entries.reduce((a, e) => a + (e.willDelete || 0), 0);
    report.batches.push({ name: batch.name, entries, subtotal: sum });
  }

  for (const t of WHITELIST_SNAPSHOT) {
    if (!(await tableExists(conn, t))) { report.whitelist.push({ table: t, exists: false }); continue; }
    report.whitelist.push({ table: t, exists: true, rows: await countWhere(conn, t, null) });
  }

  // users 总数 & 物理文件统计
  report.usersTotal = (await countWhere(conn, 'users', null));
  if (fs.existsSync(UPLOAD_DIR)) {
    report.uploadFiles = fs.readdirSync(UPLOAD_DIR).length;
    report.uploadDir = UPLOAD_DIR;
  }
  report.totalRowsToDelete = totalRows;

  await conn.end();

  // ── 输出 ──
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const lines = [];
    lines.push(`# 测试数据清理 dry-run 报告（零写入）`);
    lines.push(`- 时间：${report.generatedAt}　库：${report.db}　用户总数：${report.usersTotal}`);
    lines.push(`- **将删总行数：${report.totalRowsToDelete}**　uploads 文件：${report.uploadFiles ?? '目录不存在'}（${report.uploadDir ?? ''}）`);
    lines.push('');
    for (const b of report.batches) {
      lines.push(`## ${b.name}（小计 ${b.subtotal}）`);
      lines.push('| 表 | 列 | 将删 | 备注 |');
      lines.push('|---|---|---|---|');
      for (const e of b.entries) {
        if (e.special || e.byTargetType) {
          lines.push(`| ${e.table} | - | ${e.willDelete} | pending=${e.pending}，升级告警=${e.upgradeAlerts}，byTargetType=${JSON.stringify(e.byTargetType)} |`);
        } else {
          lines.push(`| ${e.table}${e.exists === false ? '（表不存在）' : ''} | ${e.col ?? '-'} | ${e.willDelete} | ${e.note ?? ''} |`);
        }
      }
      lines.push('');
    }
    lines.push(`## 保留白名单快照（执行前后对比基准）`);
    lines.push(report.whitelist.filter(w => w.exists !== false).map(w => `${w.table}=${w.rows}`).join('、'));
    lines.push('');
    lines.push('> 本报告仅为 COUNT 快照，未执行任何写入操作。审阅通过后：03 备份 → 04 分批执行。');
    const outPath = path.join(__dirname, 'dry-run-report.md');
    fs.writeFileSync(outPath, lines.join('\n'));
    console.log(lines.join('\n'));
    console.log(`\n报告已写入: ${outPath}`);
  }
}

main().catch((e) => { console.error('dry-run 失败:', e.message); process.exit(1); });

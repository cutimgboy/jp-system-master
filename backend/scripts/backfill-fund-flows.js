/* eslint-disable */
// 资金流水回填：清空 fund_flows 后，按时间序从已结算订单、已入账入金、出金记录重建历史流水（幂等）
// 口径与线上挂钩逻辑一致：
//   - 已平仓订单只记结算流水（WIN→trade_win/in、LOSS→trade_loss/out、DRAW→trade_draw/0/unfrozen），
//     开仓冻结与结算返还净额等于结算值，故不重复记开仓流水
//   - 未平仓订单记 trade_open/out/frozen（冻结中）
//   - 入金 status=1 记 deposit/in（入账时刻）
//   - 出金：pending→withdrawal_apply/out/frozen；通过→withdrawal_apply/out（打款成功）；
//           驳回→withdrawal_apply/out/unfrozen（净额0，单条流水口径）
// 用法：node scripts/backfill-fund-flows.js
const mysql = require('mysql2/promise');

async function main() {
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    port: 3306,
    user: 'jp_user',
    database: 'jp_system',
    charset: 'utf8mb4',
  });

  const fmt = (d) => {
    if (!d) return null;
    const t = d instanceof Date ? d : new Date(d);
    if (isNaN(t.getTime())) return null;
    const pad = (n) => String(n).padStart(2, '0');
    return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())} ${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`;
  };

  // 汇率（仅 remark 展示用，金额均为记账币种 VND）
  const [rateRows] = await conn.query(
    "SELECT ratePerUsd FROM exchange_rates WHERE currencyCode='VND' LIMIT 1",
  );
  const rate = Number(rateRows?.[0]?.ratePerUsd) || 25450;

  // 账户币种映射
  const [accounts] = await conn.query(
    "SELECT user_id AS userId, account_type AS accountType, currency FROM user_accounts",
  );
  const currencyOf = new Map(
    accounts.map((a) => [`${a.userId}:${a.accountType}`, a.currency || 'VND']),
  );

  // 事件：{ userId, accountType, time, flowType, direction, amount, status, relatedNo, remark }
  const events = [];

  // 1) 交易订单
  const [orders] = await conn.query(
    `SELECT id, user_id AS userId, account_type AS accountType, stock_code AS stockCode,
            investment_amount AS investmentAmount, profit_loss AS profitLoss,
            result, status, created_at AS createTime, close_time AS closeTime
     FROM trade_orders`,
  );
  for (const o of orders) {
    const accountType = o.accountType || 'real';
    if (o.status === 'closed') {
      const time = o.closeTime || o.createTime;
      if (o.result === 'win') {
        events.push({
          userId: o.userId, accountType, time,
          flowType: 'trade_win', direction: 'in',
          amount: Number(o.profitLoss) || 0, status: 'success',
          relatedNo: `ORD${o.id}`, remark: `${o.stockCode} 交易盈利`,
        });
      } else if (o.result === 'loss') {
        events.push({
          userId: o.userId, accountType, time,
          flowType: 'trade_loss', direction: 'out',
          amount: Number(o.investmentAmount) || 0, status: 'success',
          relatedNo: `ORD${o.id}`, remark: `${o.stockCode} 交易亏损`,
        });
      } else if (o.result === 'draw') {
        events.push({
          userId: o.userId, accountType, time,
          flowType: 'trade_draw', direction: 'out',
          amount: 0, status: 'unfrozen',
          relatedNo: `ORD${o.id}`, remark: `${o.stockCode} 交易持平，本金解冻返还`,
        });
      }
    } else if (o.status === 'pending' || o.status === 'open') {
      events.push({
        userId: o.userId, accountType, time: o.createTime,
        flowType: 'trade_open', direction: 'out',
        amount: Number(o.investmentAmount) || 0, status: 'frozen',
        relatedNo: `ORD${o.id}`, remark: `开仓冻结 ${o.stockCode}`,
      });
    }
  }

  // 2) 入金（仅入账 status=1）
  const [deposits] = await conn.query(
    `SELECT id, userId, amount, userAccountNumber, reviewTime, createTime, remark
     FROM deposit_records WHERE status = 1`,
  );
  for (const d of deposits) {
    events.push({
      userId: d.userId, accountType: 'real', time: d.reviewTime || d.createTime,
      flowType: 'deposit', direction: 'in',
      amount: Number(d.amount) || 0, status: 'success',
      relatedNo: `DEP${d.id}`,
      remark: d.remark ? `入金入账（${d.remark}）` : `入金入账 ← ${d.userAccountNumber || ''}`,
    });
  }

  // 3) 出金（单条流水口径：apply 承载冻结/打款/退回三种终态）
  const [withdrawals] = await conn.query(
    `SELECT id, userId, accountType, amount, userAccountNumber, status, rejectReason, createTime
     FROM withdrawal_records`,
  );
  for (const w of withdrawals) {
    const accountType = w.accountType || 'real';
    const base = {
      userId: w.userId, accountType, time: w.createTime,
      flowType: 'withdrawal_apply', direction: 'out',
      amount: Number(w.amount) || 0,
      relatedNo: `WD${w.id}`,
      remark: `出金申请冻结 → ${w.userAccountNumber || ''}`,
    };
    if (w.status === 1) {
      base.remark = '出金打款成功';
      base.status = 'success';
    } else if (w.status === 2) {
      base.remark = w.rejectReason ? `出金驳回解冻退回：${w.rejectReason}` : '出金驳回解冻退回';
      base.status = 'unfrozen';
    } else {
      base.status = 'frozen';
    }
    events.push(base);
  }

  // 按用户+账户分组、时间排序，重建 running balance
  events.sort((a, b) => new Date(a.time) - new Date(b.time));
  const balanceOf = new Map(); // key: userId:accountType
  const rows = events.map((e, idx) => {
    const key = `${e.userId}:${e.accountType}`;
    const before = balanceOf.get(key) || 0;
    const delta = e.direction === 'in' ? e.amount : -e.amount;
    const after = Number((before + delta).toFixed(2));
    balanceOf.set(key, after);
    const flowNo = `FF${Date.now()}${String(idx).padStart(4, '0')}${Math.floor(100 + Math.random() * 900)}`;
    return [
      flowNo,
      e.userId,
      e.accountType,
      e.flowType,
      e.direction,
      e.amount,
      currencyOf.get(key) || 'VND',
      after,
      e.relatedNo,
      e.status,
      e.remark,
      fmt(e.time),
    ];
  });

  await conn.beginTransaction();
  try {
    await conn.query('DELETE FROM fund_flows');
    if (rows.length > 0) {
      await conn.query(
        `INSERT INTO fund_flows
         (flow_no, user_id, account_type, flow_type, direction, amount, currency, balance_after, related_no, status, remark, createdAt)
         VALUES ?`,
        [rows],
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  }

  console.log(`回填完成：共 ${rows.length} 条流水`);
  const byType = {};
  for (const e of events) byType[e.flowType] = (byType[e.flowType] || 0) + 1;
  console.log('分布：', JSON.stringify(byType));
  console.log(`汇率（VND per USD，仅展示用）：${rate}`);
  await conn.end();
}

main().catch((err) => {
  console.error('回填失败:', err);
  process.exit(1);
});

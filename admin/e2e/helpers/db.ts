/**
 * E2E 造数/清理助手：直连本地 MySQL（仅限验收测试环境使用）。
 * 造数行用唯一 order_no 前缀标记，清理一律按精确主键，禁止无 WHERE 清理。
 */
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const backendRequire = createRequire(
  path.resolve(__dirname, '../../../backend/node_modules/'),
);
const mysql = backendRequire('mysql2/promise') as typeof import('mysql2/promise');

const DB_CONF = {
  host: '127.0.0.1',
  port: 3306,
  user: 'jp_user',
  password: '',
  database: 'jp_system',
};

/** E2E 测试用户（种子数据，勿用于真实账户） */
export const E2E_USER_ID = 80000002;

async function withConn<T>(fn: (conn: import('mysql2/promise').Connection) => Promise<T>): Promise<T> {
  const conn = await mysql.createConnection(DB_CONF);
  try {
    return await fn(conn);
  } finally {
    await conn.end();
  }
}

export interface SeededWithdrawal {
  id: number;
  orderNo: string;
}

/** 造一条待审核出金（status=0 申请中） */
export async function seedPendingWithdrawal(amount = 10): Promise<SeededWithdrawal> {
  const orderNo = `WDE2E${Date.now()}`;
  return withConn(async (conn) => {
    const [r] = await conn.execute(
      `INSERT INTO withdrawal_records
        (order_no, userId, accountType, amount, status, userBankName, userAccountName, userAccountNumber)
       VALUES (?, ?, 'real', ?, 0, 'Visa 信用卡', 'E2E Tester', '4008766543775621')`,
      [orderNo, E2E_USER_ID, amount],
    );
    const [rows] = await conn.execute<import('mysql2/promise').RowDataPacket[]>(
      'SELECT id FROM withdrawal_records WHERE order_no = ?',
      [orderNo],
    );
    return { id: (rows[0] as { id: number }).id, orderNo };
  });
}

/** 按精确 id 清理造数出金 */
export async function cleanupWithdrawal(id: number): Promise<void> {
  await withConn(async (conn) => {
    await conn.execute('DELETE FROM withdrawal_records WHERE id = ?', [id]);
  });
}

export interface SeededOrder {
  id: number;
  orderNo: string;
}

/** 造一条已到期、进行中（open）订单，供人工结算弹窗入口出现 */
export async function seedExpiredOpenOrder(): Promise<SeededOrder> {
  const orderNo = `TDE2E${Date.now()}`;
  return withConn(async (conn) => {
    await conn.execute(
      `INSERT INTO trade_orders
        (order_no, user_id, account_type, stock_code, stock_name, trade_type, status, result,
         investment_amount, fund_source, real_cash_portion, bonus_portion, bonus_deducted,
         profit_rate, open_price, manualSettled, profit_loss, duration_seconds,
         open_time, close_time, expected_close_time)
       VALUES (?, ?, 'real', 'XAU', '黄金', 'bull', 'open', 'pending',
         100.00, 'real_cash', 100.00, 0.00, 0.00,
         92.00, 2650.000000, 0, 0.00, 60,
         NOW() - INTERVAL 10 MINUTE, NOW() - INTERVAL 9 MINUTE, NOW() - INTERVAL 9 MINUTE)`,
      [orderNo, E2E_USER_ID],
    );
    const [rows] = await conn.execute<import('mysql2/promise').RowDataPacket[]>(
      'SELECT id FROM trade_orders WHERE order_no = ?',
      [orderNo],
    );
    return { id: (rows[0] as { id: number }).id, orderNo };
  });
}

/** 按精确 id 清理造数订单 */
export async function cleanupOrder(id: number): Promise<void> {
  await withConn(async (conn) => {
    await conn.execute('DELETE FROM trade_orders WHERE id = ?', [id]);
  });
}

/** 查询订单状态（断言「取消确认后状态不变」用） */
export async function getOrderStatus(id: number): Promise<{ status: string; manualSettled: number; close_price: string | null }> {
  return withConn(async (conn) => {
    const [rows] = await conn.execute<import('mysql2/promise').RowDataPacket[]>(
      'SELECT status, manualSettled, close_price FROM trade_orders WHERE id = ?',
      [id],
    );
    const row = rows[0] as { status: string; manualSettled: number; close_price: string | null };
    return { status: row.status, manualSettled: row.manualSettled, close_price: row.close_price };
  });
}

/** 查询出金状态（断言「取消确认后状态不变」用） */
export async function getWithdrawalStatus(id: number): Promise<{ status: number; rejectReason: string | null }> {
  return withConn(async (conn) => {
    const [rows] = await conn.execute<import('mysql2/promise').RowDataPacket[]>(
      'SELECT status, rejectReason FROM withdrawal_records WHERE id = ?',
      [id],
    );
    const row = rows[0] as { status: number; rejectReason: string | null };
    return { status: row.status, rejectReason: row.rejectReason };
  });
}

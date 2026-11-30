/**
 * 回归测试：用户核心联系方式（phone/email）数据库层防护。
 *
 * 验证对象（dev 数据库 jp_system）：
 *  1. 触发器 trg_users_contact_no_null_guard：禁止 UPDATE 将已绑定 phone/email 置为 NULL 或 ''
 *  2. 约束 chk_users_contact_channel：新建用户必须有 phone/email/OAuth/username 之一；
 *     事故前（2026-11-12 11:56:50 前）存量行豁免
 *
 * 运行：npm run test:e2e -- --testPathPattern user-contact-guard
 */
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import * as mysql from 'mysql2/promise';

// 读取 .env.dev 数据库配置
for (const name of ['.env.dev', '.env.prod']) {
  const full = path.resolve(__dirname, '..', name);
  if (fs.existsSync(full)) {
    dotenv.config({ path: full });
    break;
  }
}

const GUARD_PHONE = '19912340000';
const GUARD_PHONE2 = '19912340001';

async function connect(): Promise<mysql.Connection> {
  return mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'jp_user',
    password: process.env.DB_PASSWD || '',
    database: process.env.DB_DATABASE || 'jp_system',
  });
}

async function cleanup(conn: mysql.Connection) {
  await conn.query('DELETE FROM users WHERE phone IN (?, ?)', [GUARD_PHONE, GUARD_PHONE2]);
  await conn.query("DELETE FROM users WHERE email = 'guard-test@example.com'");
  await conn.query("DELETE FROM users WHERE username = 'guard-admin-test'");
}

/** 期望 SQL 报错（触发器 SIGNAL / CHECK 违约），并校验错误信息 */
async function expectRejected(p: Promise<unknown>, keyword: string) {
  let threw: unknown;
  try {
    await p;
  } catch (e) {
    threw = e;
  }
  expect(threw).toBeTruthy();
  expect((threw as Error).message).toContain(keyword);
}

describe('用户联系方式数据库层防护', () => {
  let conn: mysql.Connection;

  beforeAll(async () => {
    conn = await connect();
    await cleanup(conn);
    // 先验证防护对象存在
    const [trg] = await conn.query(
      "SELECT COUNT(*) n FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME = 'trg_users_contact_no_null_guard'",
    );
    const [chk] = await conn.query(
      "SELECT COUNT(*) n FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND CONSTRAINT_NAME = 'chk_users_contact_channel' AND CONSTRAINT_TYPE = 'CHECK'",
    );
    expect((trg as any)[0].n).toBe(1);
    expect((chk as any)[0].n).toBe(1);
  });

  afterAll(async () => {
    await cleanup(conn);
    await conn.end();
  });

  it('已绑定手机号的用户：UPDATE phone=NULL 和 phone=\'\' 都被拒绝', async () => {
    await conn.query(
      "INSERT INTO users (phone, nickname, status, language, registerChannel, createTime, updateTime) VALUES (?, 'guard-test', 1, 'zh-CN', 'phone', NOW(), NOW())",
      [GUARD_PHONE],
    );
    const [rows] = await conn.query('SELECT id FROM users WHERE phone = ?', [GUARD_PHONE]);
    const id = (rows as any)[0].id as number;

    await expectRejected(
      conn.query('UPDATE users SET phone = NULL WHERE id = ?', [id]),
      'FORBIDDEN: clearing bound phone',
    );
    await expectRejected(
      conn.query("UPDATE users SET phone = '' WHERE id = ?", [id]),
      'FORBIDDEN: clearing bound phone',
    );
  });

  it('已绑定邮箱的用户：UPDATE email=NULL 和 email=\'\' 都被拒绝', async () => {
    await conn.query(
      "INSERT INTO users (email, nickname, status, language, registerChannel, createTime, updateTime) VALUES (?, 'guard-test', 1, 'zh-CN', 'email', NOW(), NOW())",
      ['guard-test@example.com'],
    );
    const [rows] = await conn.query("SELECT id FROM users WHERE email = 'guard-test@example.com'");
    const id = (rows as any)[0].id as number;

    await expectRejected(
      conn.query('UPDATE users SET email = NULL WHERE id = ?', [id]),
      'FORBIDDEN: clearing bound email',
    );
    await expectRejected(
      conn.query("UPDATE users SET email = '' WHERE id = ?", [id]),
      'FORBIDDEN: clearing bound email',
    );
    await conn.query("DELETE FROM users WHERE id = ?", [id]);
  });

  it('正常业务更新（昵称）不受影响，手机号保持不变', async () => {
    const [rows] = await conn.query('SELECT id, phone FROM users WHERE phone = ?', [GUARD_PHONE]);
    const id = (rows as any)[0].id as number;
    await conn.query('UPDATE users SET nickname = ? WHERE id = ?', ['guard-test-2', id]);
    const [after] = await conn.query('SELECT phone, nickname FROM users WHERE id = ?', [id]);
    expect((after as any)[0].phone).toBe(GUARD_PHONE);
    expect((after as any)[0].nickname).toBe('guard-test-2');
  });

  it('CHECK 约束：新建用户无任何联系方式/OAuth/用户名时被拒绝', async () => {
    await expectRejected(
      conn.query(
        "INSERT INTO users (nickname, status, language, registerChannel, createTime, updateTime) VALUES ('chk-test', 1, 'zh-CN', 'phone', NOW(), NOW())",
      ),
      'chk_users_contact_channel',
    );
  });

  it('CHECK 约束：事故前存量行豁免（可无联系方式），但不可再新增此类行', async () => {
    // 存量豁免：createTime 早于事故时间，允许无联系方式（13 个待恢复旧测试号的场景）
    await conn.query(
      "INSERT INTO users (nickname, status, language, registerChannel, createTime, updateTime) VALUES ('legacy-test', 1, 'zh-CN', 'phone', '2026-10-01 00:00:00', '2026-10-01 00:00:00')",
    );
    const [rows] = await conn.query("SELECT id FROM users WHERE nickname = 'legacy-test' AND createTime = '2026-10-01 00:00:00'");
    const id = (rows as any)[0].id as number;
    expect(id).toBeGreaterThan(0);
    await conn.query('DELETE FROM users WHERE id = ?', [id]);
  });

  it('管理员/OAuth 场景：仅 username（无 phone/email）允许存在', async () => {
    await conn.query(
      "INSERT INTO users (username, password, role, status, language, registerChannel, createTime, updateTime) VALUES ('guard-admin-test', 'x', 'admin', 1, 'zh-CN', 'phone', NOW(), NOW())",
    );
    const [rows] = await conn.query("SELECT id FROM users WHERE username = 'guard-admin-test'");
    const id = (rows as any)[0].id as number;
    expect(id).toBeGreaterThan(0);
    await conn.query('DELETE FROM users WHERE id = ?', [id]);
  });
});

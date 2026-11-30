/**
 * 临时脚本：全新数据库初始化管理员账号 admin/admin123（role=admin）。
 * 幂等：已存在同名 admin 直接跳过。用后可删。
 */
const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');

(async () => {
  const conn = await mysql.createConnection({
    host: '127.0.0.1',
    port: 3306,
    user: 'jp_user',
    password: '',
    database: 'jp_system',
  });
  const [rows] = await conn.query("SELECT id FROM users WHERE username = 'admin' AND role = 'admin' LIMIT 1");
  if (rows.length) {
    console.log('[seed-admin] admin 已存在，跳过');
  } else {
    const hash = await bcrypt.hash('admin123', 10);
    await conn.query(
      "INSERT INTO users (username, password, role, language, registerChannel, status) VALUES ('admin', ?, 'admin', 'zh-CN', 'phone', 1)",
      [hash],
    );
    console.log('[seed-admin] 已创建 admin/admin123');
  }
  await conn.end();
})().catch((err) => {
  console.error('[seed-admin] FAILED:', err.message);
  process.exit(1);
});

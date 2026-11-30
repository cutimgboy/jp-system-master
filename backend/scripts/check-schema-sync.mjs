#!/usr/bin/env node
/**
 * CI 守卫：禁止业务代码/脚本重新开启 TypeORM 自动表结构同步。
 *
 * 背景：2026-11-12 事故——实体注释变更触发 synchronize 自动执行
 * `ALTER TABLE users DROP COLUMN phone` + ADD，整列用户手机号被清空。
 * 表结构变更只能走 src/migration/migration.service.ts 的显式迁移。
 *
 * 命中以下任一情况即失败（退出码 1）：
 *   1. src/**、scripts/** 中出现 synchronize: true（测试文件除外）
 *   2. .env* 中出现 DB_SYNCHRONIZE=true
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const violations = [];

const SYNC_LITERAL = /synchronize\s*:\s*true/;
const ENV_LITERAL = /^DB_SYNCHRONIZE\s*=\s*true/m;

function walk(dir, skip = new Set()) {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full, skip);
    } else {
      check(full);
    }
  }
}

function check(file) {
  const ext = extname(file);
  const base = file.split('/').pop();
  let content;
  try {
    content = readFileSync(file, 'utf8');
  } catch {
    return;
  }
  if (ext === '.ts' && SYNC_LITERAL.test(content)) {
    violations.push(`[code] ${file}: 出现 synchronize: true`);
  }
  if (base.startsWith('.env') && ENV_LITERAL.test(content)) {
    violations.push(`[env] ${file}: 出现 DB_SYNCHRONIZE=true`);
  }
}

for (const dir of ['src', 'scripts']) {
  walk(join(root, dir), new Set(['node_modules', 'dist']));
}
for (const name of readdirSync(root)) {
  if (name.startsWith('.env')) check(join(root, name));
}

if (violations.length > 0) {
  console.error('❌ 检测到危险的自动表结构同步配置（禁止提交）：\n');
  for (const v of violations) console.error('  ' + v);
  console.error('\n表结构变更必须走 src/migration/migration.service.ts 显式迁移。');
  process.exit(1);
}

console.log('✅ schema-sync 守卫通过：未发现 synchronize: true / DB_SYNCHRONIZE=true');

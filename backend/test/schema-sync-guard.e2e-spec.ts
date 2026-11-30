/**
 * 回归测试：自动表结构同步必须保持关闭。
 *
 * 背景：2026-11-12 实体注释变更 + synchronize 同步执行了
 * `ALTER TABLE users DROP COLUMN phone`，整列用户手机号被清空。
 * 本测试保证任何提交都不会重新引入 synchronize: true。
 */
import * as fs from 'fs';
import * as path from 'path';

const backendRoot = path.resolve(__dirname, '..');
const SYNC_TRUE = /synchronize\s*:\s*true/;
const ENV_SYNC_TRUE = /^DB_SYNCHRONIZE\s*=\s*true/m;

/** 递归收集 ts 文件（跳过 node_modules/dist） */
function collectTsFiles(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) {
      collectTsFiles(full, out);
    } else if (name.endsWith('.ts') && !name.endsWith('.e2e-spec.ts') && !name.endsWith('.spec.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('schema-sync 守卫（防止 DROP COLUMN 事故复发）', () => {
  it('src/ 与 scripts/ 中不允许出现 synchronize: true', () => {
    const offenders: string[] = [];
    for (const dir of ['src', 'scripts']) {
      for (const file of collectTsFiles(path.join(backendRoot, dir))) {
        if (SYNC_TRUE.test(fs.readFileSync(file, 'utf8'))) {
          offenders.push(file);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('.env 配置中不允许出现 DB_SYNCHRONIZE=true', () => {
    const offenders: string[] = [];
    for (const name of fs.readdirSync(backendRoot)) {
      if (name.startsWith('.env')) {
        const full = path.join(backendRoot, name);
        if (fs.statSync(full).isFile() && ENV_SYNC_TRUE.test(fs.readFileSync(full, 'utf8'))) {
          offenders.push(full);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('app.module.ts 必须显式声明 synchronize: false', () => {
    const content = fs.readFileSync(path.join(backendRoot, 'src/app.module.ts'), 'utf8');
    expect(content).toMatch(/synchronize:\s*false/);
  });
});

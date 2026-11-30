import { defineConfig } from '@playwright/test';

/**
 * 后台 E2E 配置
 * 前置条件（不自动拉起，避免与现有 dev 进程冲突）：
 *   - backend:  http://127.0.0.1:3000
 *   - admin:    http://localhost:5176
 * 数据约定：用例通过 e2e/helpers/db.ts 造数（唯一 order_no 标记），teardown 按精确主键清理。
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5176',
    headless: true,
    locale: 'zh-CN',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});

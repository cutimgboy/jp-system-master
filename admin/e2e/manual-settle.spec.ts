import { test, expect } from '@playwright/test';
import { LoginPage } from './pages/LoginPage';
import { TradeMonitorPage } from './pages/TradeMonitorPage';
import { seedExpiredOpenOrder, cleanupOrder, getOrderStatus } from './helpers/db';

/**
 * 链路三：人工结算（/trade-monitor → POST /admin/orders/:id/manual-settle）
 * 必含断言：人工结算弹窗点「取消」后订单状态不变（仍 open、manualSettled=0、无结算价）。
 */
test.describe('人工结算链路', () => {
  let login: LoginPage;
  let monitor: TradeMonitorPage;
  let seededId: number;
  let seededOrderNo: string;

  test.beforeEach(async ({ page }) => {
    login = new LoginPage(page);
    monitor = new TradeMonitorPage(page);
    const seeded = await seedExpiredOpenOrder();
    seededId = seeded.id;
    seededOrderNo = seeded.orderNo;
    await login.goto();
    await login.login('admin', 'admin123');
    await login.expectLoginSuccess();
  });

  test.afterEach(async () => {
    if (seededId) await cleanupOrder(seededId);
  });

  test('人工结算弹窗点「取消」后订单状态不变（仍进行中、未人工结算）', async ({ page }) => {
    await monitor.goto();
    const row = monitor.rowByOrderNo(seededOrderNo);
    await expect(row).toBeVisible({ timeout: 15_000 });

    // 已到期订单出现「人工结算」入口
    const btn = monitor.manualSettleButtonInRow(0).first();
    await expect(row.getByRole('button', { name: '人工结算', exact: true })).toBeVisible({ timeout: 10_000 });

    // 打开弹窗 → 点取消
    await row.getByRole('button', { name: '人工结算', exact: true }).click();
    await expect(monitor.confirmSettleInModal()).toBeVisible();
    await monitor.cancelInModal().click();
    await expect(monitor.confirmSettleInModal()).toBeHidden();

    // UI 断言：订单行仍在列表且仍提供人工结算入口（未结算离场）
    await expect(row).toBeVisible();

    // DB 断言：仍 open，manualSettled=0，无结算价
    const db = await getOrderStatus(seededId);
    expect(db.status).toBe('open');
    expect(db.manualSettled).toBe(0);
    expect(db.close_price).toBeNull();
  });

  test('人工结算填写结算价与备注确认后订单平仓并标记人工结算', async ({ page }) => {
    await monitor.goto();
    const row = monitor.rowByOrderNo(seededOrderNo);
    await expect(row).toBeVisible({ timeout: 15_000 });

    await row.getByRole('button', { name: '人工结算', exact: true }).click();
    await monitor.settlePriceInput().fill('2651.50');
    await monitor.remarkTextarea().fill('E2E 人工结算验收');

    // 捕获 manual-settle 请求结果（失败时 window.alert 会被 Playwright 自动吞掉，需显式记录）
    const respPromise = page.waitForResponse(
      (r) => r.url().includes('/manual-settle') && r.request().method() === 'POST',
      { timeout: 15_000 },
    ).catch(() => null);
    await monitor.confirmSettleInModal().click();
    const resp = await respPromise;
    if (resp) {
      const body = await resp.text();
      test.info().annotations.push({ type: 'note', description: `manual-settle HTTP ${resp.status()} ${body.slice(0, 300)}` });
    } else {
      test.info().annotations.push({ type: 'note', description: 'manual-settle 请求未发出' });
    }

    // DB 断言：closed + manualSettled=1 + 结算价落库
    const db = await getOrderStatus(seededId);
    expect(db.status).toBe('closed');
    expect(db.manualSettled).toBe(1);
    expect(Number(db.close_price)).toBe(2651.5);
  });
});

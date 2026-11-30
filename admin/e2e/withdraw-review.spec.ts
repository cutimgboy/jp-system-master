import { test, expect } from '@playwright/test';
import { LoginPage } from './pages/LoginPage';
import { WithdrawReviewPage } from './pages/WithdrawReviewPage';
import { seedPendingWithdrawal, cleanupWithdrawal, getWithdrawalStatus } from './helpers/db';

/**
 * 链路二：出金审核（/reviews/withdraw → POST /admin/reviews/withdrawals/:id/reject|approve）
 * 必含断言：拒绝弹窗点「取消」后状态不变（status 仍为 0 申请中，rejectReason 为空）。
 */
test.describe('出金审核链路', () => {
  let login: LoginPage;
  let review: WithdrawReviewPage;
  let seededId: number;
  let seededOrderNo: string;

  test.beforeEach(async ({ page }) => {
    login = new LoginPage(page);
    review = new WithdrawReviewPage(page);
    const seeded = await seedPendingWithdrawal(10);
    seededId = seeded.id;
    seededOrderNo = seeded.orderNo;
    await login.goto();
    await login.login('admin', 'admin123');
    await login.expectLoginSuccess();
  });

  test.afterEach(async () => {
    if (seededId) await cleanupWithdrawal(seededId);
  });

  test('拒绝弹窗点「取消」后出金状态不变（仍为申请中）', async ({ page }) => {
    await review.goto();
    const row = review.rowByOrderNo(`WD${seededId}`);
    await expect(row).toBeVisible({ timeout: 10_000 });
    await expect(review.statusBadgeIn(row)).toHaveText('申请中');

    // 打开拒绝弹窗 → 不选原因 → 点取消
    await review.rejectButtonIn(row).click();
    await expect(review.confirmRejectInModal()).toBeVisible();
    await review.cancelInModal().click();
    await expect(review.confirmRejectInModal()).toBeHidden();

    // UI 断言：行状态徽标仍为「申请中」，且「拒绝」按钮仍在（未变成已审核）
    await expect(review.statusBadgeIn(row)).toHaveText('申请中');
    await expect(review.rejectButtonIn(row)).toBeVisible();

    // DB 断言：status 仍为 0，无拒绝原因
    const db = await getWithdrawalStatus(seededId);
    expect(db.status).toBe(0);
    expect(db.rejectReason).toBeNull();
  });

  test('拒绝弹窗选择原因并确认后状态变为已拒绝', async ({ page }) => {
    await review.goto();
    const row = review.rowByOrderNo(`WD${seededId}`);
    await expect(row).toBeVisible({ timeout: 10_000 });

    await review.rejectButtonIn(row).click();
    await review.reasonSelect().selectOption({ index: 1 }); // 第一条预设原因
    await review.confirmRejectInModal().click();

    // 状态徽标从「申请中」变为「已拒绝」，行内出现拒绝原因文案
    await expect(review.statusBadgeIn(row)).toHaveText('已拒绝', { timeout: 10_000 });

    // DB 断言
    const db = await getWithdrawalStatus(seededId);
    expect(db.status).toBe(2);
    expect(db.rejectReason).toBeTruthy();
  });
});

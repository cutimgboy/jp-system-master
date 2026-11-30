import { expect, type Page } from '@playwright/test';

/**
 * 出金审核页 POM（admin/src/pages/reviews/WithdrawReview.tsx，路由 /reviews/withdraw）
 * 关键交互：pending 行有「通过」「拒绝」按钮；拒绝弹窗含必填原因下拉与「取消」「确认拒绝」；
 * 取消后弹窗关闭、行状态仍为「申请中」。
 */
export class WithdrawReviewPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async goto() {
    await this.page.goto('/reviews/withdraw');
    // 表格容器出现（等待列表加载）
    await expect(this.page.locator('table').first()).toBeVisible({ timeout: 15_000 });
  }

  rowByOrderNo(orderNo: string) {
    return this.page.locator('tbody tr', { hasText: orderNo });
  }

  rejectButtonIn(row: ReturnType<WithdrawReviewPage['rowByOrderNo']>) {
    return row.getByRole('button', { name: '拒绝', exact: true });
  }

  /** 拒绝弹窗：以标题「拒绝出金 ·」锚定 */
  rejectModal() {
    return this.page.locator('div').filter({ hasText: /^拒绝出金 ·/ }).last();
  }

  reasonSelect() {
    // 页面上有状态筛选下拉 + 弹窗内原因下拉，弹窗的取最后一个
    return this.page.locator('select').last();
  }

  cancelInModal() {
    return this.page.getByRole('button', { name: '取消', exact: true });
  }

  confirmRejectInModal() {
    return this.page.getByRole('button', { name: '确认拒绝', exact: true });
  }

  /** 行内状态徽标文本（申请中/汇款中/已拒绝） */
  statusBadgeIn(row: ReturnType<WithdrawReviewPage['rowByOrderNo']>) {
    return row.locator('span').filter({ hasText: /申请中|汇款中|已拒绝/ }).first();
  }

  toast() {
    return this.page.getByText(/审核成功|已拒绝/).first();
  }
}

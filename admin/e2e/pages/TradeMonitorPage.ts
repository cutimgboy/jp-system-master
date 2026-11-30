import { expect, type Page } from '@playwright/test';

/**
 * 交易监控页 POM（admin/src/pages/TradeMonitor.tsx，路由 /trade-monitor）
 * 关键交互：已到期 open 订单行出现「人工结算」按钮；弹窗含结算价输入、备注、
 * 「取消」「确认结算」按钮；取消后订单保持进行中状态。
 */
export class TradeMonitorPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async goto() {
    await this.page.goto('/trade-monitor');
    // 订单表格出现（用例造数先行，列表应有数据）
    await expect(this.page.locator('table').first()).toBeVisible({ timeout: 15_000 });
  }

  rowByOrderNo(orderNo: string) {
    return this.page.locator('tbody tr', { hasText: orderNo });
  }

  manualSettleButtonInRow(rowNo: number) {
    return this.page.locator('tbody tr').nth(rowNo).getByRole('button', { name: '人工结算', exact: true });
  }

  settleModalTitle() {
    return this.page.getByText(/^人工结算 TDE2E/).first();
  }

  settlePriceInput() {
    return this.page.locator('input.font-mono');
  }

  remarkTextarea() {
    return this.page.locator('textarea');
  }

  cancelInModal() {
    return this.page.getByRole('button', { name: '取消', exact: true });
  }

  confirmSettleInModal() {
    return this.page.getByRole('button', { name: '确认结算', exact: true });
  }
}

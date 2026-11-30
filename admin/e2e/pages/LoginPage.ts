import { expect, type Page } from '@playwright/test';

/** 后台登录页 POM（admin/src/pages/Login.tsx） */
export class LoginPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async goto() {
    await this.page.goto('/login');
    await expect(this.page.getByRole('button', { name: '登录', exact: true })).toBeVisible();
  }

  async login(username: string, password: string) {
    await this.page.getByPlaceholder('请输入用户名').fill(username);
    await this.page.getByPlaceholder('请输入密码').fill(password);
    await this.page.getByRole('button', { name: '登录', exact: true }).click();
  }

  /** 错误提示条（rose 色块） */
  errorMessage() {
    return this.page.locator('div.rounded-md.border-rose-200');
  }

  /** 登录成功跳转后台首页（左侧导航出现） */
  async expectLoginSuccess() {
    await expect(this.page).toHaveURL(/^(?!.*\/login).*$/, { timeout: 15_000 });
    const token = await this.page.evaluate(() => localStorage.getItem('admin_token'));
    expect(token, 'localStorage.admin_token 应写入').toBeTruthy();
    expect(token).not.toBe('demo-token');
  }
}

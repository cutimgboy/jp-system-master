import { test, expect } from '@playwright/test';
import { LoginPage } from './pages/LoginPage';
import { BUILTIN_SUPER_ADMIN_NOTE } from './helpers/constants';

/**
 * 链路一：后台登录（RBAC 独立账户体系 POST /auth/admin-login）
 */
test.describe('登录链路', () => {
  let login: LoginPage;

  test.beforeEach(async ({ page }) => {
    login = new LoginPage(page);
    await login.goto();
  });

  test('登录失败时保留错误提示和原始跳转地址', async ({ page }) => {
    await page.route('**/auth/admin-login', (route) => route.fulfill({
      status: 401,
      json: { message: '用户名或密码错误' },
    }));
    await page.goto('/login?redirect=%2Fsystem%2Faccounts');
    await login.login('管理员', 'wrong-password-123');
    await expect(login.errorMessage()).toHaveText('用户名或密码错误');
    await expect(page).toHaveURL(/\/login\?redirect=%2Fsystem%2Faccounts$/);
    await expect(page.getByPlaceholder('请输入用户名')).toHaveValue('管理员');
    const token = await login.page.evaluate(() => localStorage.getItem('admin_token'));
    expect(token).toBeFalsy();
  });

  test('中文用户名去除首尾空格，密码按原样提交', async ({ page }) => {
    await page.route('**/auth/admin-login', (route) => route.fulfill({
      status: 401,
      json: { message: '用户名或密码错误' },
    }));
    const request = page.waitForRequest('**/auth/admin-login');
    await login.login(' 管理员 ', ' test-password ');
    expect((await request).postDataJSON()).toEqual({
      username: '管理员',
      password: ' test-password ',
    });
    await expect(login.errorMessage()).toBeVisible();
  });

  test('超管 admin/admin123 登录成功并写入 token 跳转首页', async () => {
    test.info().annotations.push({ type: 'note', description: BUILTIN_SUPER_ADMIN_NOTE });
    await login.login('admin', 'admin123');
    await login.expectLoginSuccess();
  });
});

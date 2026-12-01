import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { History, Monitor, RefreshCw, Zap } from 'lucide-react';
import { apiClient, extractData } from '../lib/api';
import { Card, CardHeader } from '../components/ui/Card';
import { TradeColorPicker } from '../components/ui/TradeColorPicker';
import { LANGUAGES } from '../lib/languages';
import { currencyDisplayName } from '../lib/currency-name';
import { applyTheme, getTheme, type ThemeMode } from '../lib/theme';
import { isCancelConfirmEnabled, isOrderConfirmEnabled, setCancelConfirmEnabled, setOrderConfirmEnabled } from '../lib/trade-prefs';
import { useCurrency } from '../store/currency';
import { useI18n } from '../store/language';

interface LoginLog {
  id: number;
  time: string;
  ip: string;
  location: string;
  device: string;
  browser: string;
  result: 'success' | 'failed';
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b py-3 last:border-0" style={{ borderColor: 'var(--border-subtle)' }}>
      <div className="min-w-0">
        <p className="text-[12.5px]">{label}</p>
        {hint ? (
          <p className="mt-0.5 text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
            {hint}
          </p>
        ) : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const selectClass = 'rounded-lg border bg-transparent px-2.5 py-1.5 text-[11.5px] outline-none';

export default function SettingsPage() {
  const { currencyCode, setCurrencyCode, options } = useCurrency();
  const { language, setLanguage, t } = useI18n();
  const [theme, setTheme] = useState<ThemeMode>(() => getTheme());
  const [confirmEnabled, setConfirmEnabled] = useState(isOrderConfirmEnabled);
  const [cancelConfirmEnabled, setCancelConfirmEnabledState] = useState(isCancelConfirmEnabled);
  const [loginLogs, setLoginLogs] = useState<LoginLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsError, setLogsError] = useState(false);

  const loadLoginLogs = useCallback(async () => {
    setLogsLoading(true);
    setLogsError(false);
    try {
      const response = await apiClient.get('/user/account-open/login-logs', { params: { limit: 10 } });
      const records = extractData<LoginLog[]>(response);
      setLoginLogs(Array.isArray(records) ? records : []);
    } catch {
      setLogsError(true);
    } finally {
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLoginLogs();
  }, [loadLoginLogs]);

  const handleTheme = (mode: ThemeMode) => {
    setTheme(mode);
    applyTheme(mode);
  };

  const handleConfirmMode = (enabled: boolean) => {
    setConfirmEnabled(enabled);
    setOrderConfirmEnabled(enabled);
  };

  const handleCancelConfirmMode = (enabled: boolean) => {
    setCancelConfirmEnabledState(enabled);
    setCancelConfirmEnabled(enabled);
  };

  return (
    <div className="mx-auto w-full max-w-[1560px] space-y-4">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">{t('设置')}</h1>
        <p className="mt-1 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
          {t('语言、展示币种与外观偏好集中设置')}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <Card className="p-5">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Monitor size={16} style={{ color: 'var(--brand-to)' }} />
                  {t('通用设置')}
                </span>
              }
            />
            <div className="mt-2">
              <Row label={t('界面语言')} hint={t('与 APP 端语言保持一致')}>
                <select
                  value={language}
                  onChange={(event) => setLanguage(event.target.value)}
                  className={selectClass}
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                >
                  {LANGUAGES.map((item) => (
                    <option key={item.code} value={item.code} style={{ background: 'var(--bg-panel)' }}>
                      {item.nativeLabel}
                    </option>
                  ))}
                </select>
              </Row>
              <Row label={t('展示币种')} hint={t('仅展示开户国家支持的币种')}>
                <select
                  value={currencyCode}
                  onChange={(event) => setCurrencyCode(event.target.value)}
                  className={selectClass}
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                >
                  {options.map((item) => (
                    <option key={item.code} value={item.code} style={{ background: 'var(--bg-panel)' }}>
                      {item.code} · {currencyDisplayName(item.code, item.name)}
                    </option>
                  ))}
                </select>
              </Row>
              <Row label={t('外观主题')} hint={t('深色适合长时间盯盘')}>
                <div className="flex rounded-lg p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
                  {(['dark', 'light'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => handleTheme(mode)}
                      className="rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors"
                      style={{
                        background: theme === mode ? 'var(--bg-panel)' : 'transparent',
                        color: theme === mode ? 'var(--text-primary)' : 'var(--text-tertiary)',
                      }}
                    >
                      {mode === 'dark' ? t('深色') : t('浅色')}
                    </button>
                  ))}
                </div>
              </Row>
              <Row label={t('涨跌颜色')} hint={t('同步图表与盈亏颜色')}>
                <TradeColorPicker compact />
              </Row>
            </div>
          </Card>
        </div>

        <div className="xl:col-span-5">
          <Card className="flex h-full flex-col p-5">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <History size={16} style={{ color: 'var(--brand-to)' }} />
                  {t('登录日志')}
                </span>
              }
              subtitle={t('最近登录记录，发现异常请及时修改密码')}
              action={
                <button
                  type="button"
                  onClick={() => void loadLoginLogs()}
                  disabled={logsLoading}
                  className="flex items-center gap-1 text-[11.5px] transition-opacity hover:opacity-80 disabled:opacity-50"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  <RefreshCw size={12} className={logsLoading ? 'animate-spin' : undefined} />
                  {t('刷新')}
                </button>
              }
            />
            <div className="mt-3 max-h-[292px] flex-1 space-y-1.5 overflow-y-auto pe-0.5">
              {logsLoading ? (
                <div className="space-y-1.5">
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="h-[54px] animate-pulse rounded-xl" style={{ background: 'var(--bg-panel-2)' }} />
                  ))}
                </div>
              ) : logsError ? (
                <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-2">
                  <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                    {t('加载失败')}
                  </p>
                  <button type="button" onClick={() => void loadLoginLogs()} className="btn-ghost h-7 px-3 text-[11px]">
                    {t('重试')}
                  </button>
                </div>
              ) : loginLogs.length === 0 ? (
                <div className="flex h-full min-h-[120px] items-center justify-center">
                  <p className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
                    {t('暂无登录记录')}
                  </p>
                </div>
              ) : (
                loginLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border px-3 py-2.5"
                    style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
                    title={log.ip ? `IP ${log.ip}` : undefined}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="tabular text-[12px] font-medium">{log.time}</span>
                      <span
                        className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium leading-4"
                        style={
                          log.result === 'success'
                            ? { background: 'color-mix(in srgb, var(--up) 14%, transparent)', color: 'var(--up)' }
                            : { background: 'color-mix(in srgb, var(--down) 14%, transparent)', color: 'var(--down)' }
                        }
                      >
                        {log.result === 'success' ? t('成功') : t('失败')}
                      </span>
                    </div>
                    <div
                      className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px]"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      <span className="truncate">
                        {t('设备')} {t(log.device || '-')}
                      </span>
                      <span>·</span>
                      <span className="truncate">
                        {t('浏览器')} {t(log.browser || '-')}
                      </span>
                      <span>·</span>
                      <span className="truncate">
                        {t('地点')} {log.location || (log.ip ? `IP ${log.ip}` : '-')}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>

        <div className="xl:col-span-12">
          <Card className="p-5">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Zap size={16} style={{ color: 'var(--brand-to)' }} />
                  {t('交易设置')}
                </span>
              }
            />
            <div className="mt-2">
              <Row label={t('下单确认')} hint={t('选择一键开仓后，点击看涨/看跌将直接下单')}>
                <div className="flex rounded-lg p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
                  {[
                    { value: true, label: t('每次确认') },
                    { value: false, label: t('一键开仓') },
                  ].map((item) => (
                    <button
                      key={String(item.value)}
                      type="button"
                      onClick={() => handleConfirmMode(item.value)}
                      className="rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors"
                      style={{
                        background: confirmEnabled === item.value ? 'var(--bg-panel)' : 'transparent',
                        color: confirmEnabled === item.value ? 'var(--text-primary)' : 'var(--text-tertiary)',
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </Row>
              <Row label={t('撤单确认')} hint={t('选择一键撤单后，撤销条件单将不再弹出确认窗口')}>
                <div className="flex rounded-lg p-0.5" style={{ background: 'var(--bg-panel-2)' }}>
                  {[
                    { value: true, label: t('每次确认') },
                    { value: false, label: t('一键撤单') },
                  ].map((item) => (
                    <button
                      key={String(item.value)}
                      type="button"
                      onClick={() => handleCancelConfirmMode(item.value)}
                      className="rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors"
                      style={{
                        background: cancelConfirmEnabled === item.value ? 'var(--bg-panel)' : 'transparent',
                        color: cancelConfirmEnabled === item.value ? 'var(--text-primary)' : 'var(--text-tertiary)',
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </Row>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

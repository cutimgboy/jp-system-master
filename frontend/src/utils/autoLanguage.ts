import { apiClient, extractData } from './api';
import { changeAppLanguage, languageForCountry, LANGUAGE_SOURCE_KEY } from '../i18n/text';

/**
 * 按用户 IP 所在国家/地区自动设置语言（仅首次生效：appLanguageSource 未标记时执行）；
 * 定位失败或国家未匹配任何支持语言时用英文兜底。
 * Splash 启动页与登录页首次进入时调用，用户手动切换语言后不再自动覆盖。
 */
export async function ensureAutoLanguage(): Promise<void> {
  if (localStorage.getItem(LANGUAGE_SOURCE_KEY)) return;
  try {
    const res = await apiClient.get('/api/config/countries/detect');
    const data = extractData<{ countryCode?: string | null; dialCode?: string | null; geoCountryCode?: string | null }>(res);
    const country = (data?.geoCountryCode || data?.countryCode || '').trim();
    await changeAppLanguage(languageForCountry(country) ?? 'en', { auto: true });
  } catch {
    await changeAppLanguage('en', { auto: true });
  }
}

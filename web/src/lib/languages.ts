/** 与 APP 端 APP_LANGUAGES 对齐的语言清单（不含已下线的 my / ph） */
export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'zh-Hans', label: '简体中文', nativeLabel: '简体中文' },
  { code: 'zh-Hant', label: '繁体中文', nativeLabel: '繁體中文' },
  { code: 'en', label: '英语', nativeLabel: 'English' },
  { code: 'vi', label: '越南语', nativeLabel: 'Tiếng Việt' },
  { code: 'th', label: '泰语', nativeLabel: 'ไทย' },
  { code: 'ms', label: '马来语', nativeLabel: 'Bahasa Melayu' },
  { code: 'id', label: '印尼语', nativeLabel: 'Bahasa Indonesia' },
  { code: 'fil', label: '菲律宾语', nativeLabel: 'Filipino' },
  { code: 'es', label: '西班牙语', nativeLabel: 'Español' },
  { code: 'pt', label: '葡萄牙语', nativeLabel: 'Português' },
  { code: 'ar', label: '阿拉伯语', nativeLabel: 'العربية' },
  { code: 'tr', label: '土耳其语', nativeLabel: 'Türkçe' },
  { code: 'ru', label: '俄语', nativeLabel: 'Русский' },
  { code: 'hi', label: '印地语', nativeLabel: 'हिन्दी' },
  { code: 'ko', label: '韩语', nativeLabel: '한국어' },
  { code: 'ja', label: '日语', nativeLabel: '日本語' },
  { code: 'bn', label: '孟加拉语', nativeLabel: 'বাংলা' },
  { code: 'ur', label: '乌尔都语', nativeLabel: 'اردو' },
];

export function findLanguage(code?: string | null): LanguageOption {
  return LANGUAGES.find((item) => item.code === code) ?? LANGUAGES[0];
}

/** Web 语言码 → 后端接口语言码（后端仅接受 zh-CN / zh-TW 形式的中文） */
export function toApiLanguage(code: string): string {
  if (code === 'zh-Hans') return 'zh-CN';
  if (code === 'zh-Hant') return 'zh-TW';
  return code;
}

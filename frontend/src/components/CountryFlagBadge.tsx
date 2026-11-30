/**
 * 国家/地区国旗徽标：按 ISO 3166-1 alpha-2 国家码生成国旗 emoji。
 * 国家码缺失或非法（非两位字母）时，回退为原来的字母徽标样式。
 */
const FLAG_BASE = 0x1f1e6; // 区域指示符号 A 的码点

function toFlagEmoji(countryCode: string): string | null {
  const code = countryCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return null;
  return String.fromCodePoint(
    FLAG_BASE + (code.charCodeAt(0) - 65),
    FLAG_BASE + (code.charCodeAt(1) - 65),
  );
}

export function CountryFlagBadge({
  countryCode,
  className = 'inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#2a263c]',
}: {
  countryCode: string | null | undefined;
  className?: string;
}) {
  const code = (countryCode ?? '').trim().toUpperCase();
  const flag = toFlagEmoji(code);
  if (flag) {
    return <span className={className}>
        <span className="text-[13px] leading-none" role="img" aria-label={code}>{flag}</span>
      </span>;
  }
  // 兜底：无对应国旗时保留原字母徽标样式
  return <span className={`${className} text-[10px] font-semibold text-[#a58dff]`}>{code || '--'}</span>;
}

/**
 * 阿拉伯-印度数字归一化：٠-٩（U+0660-0669）与 ۰-۹（U+06F0-06F9）→ Western digits 0-9。
 * 用户键盘可能输出阿文数字（沙特手机号 ٠٥٠…），在入口层归一化，避免校验失败/脏数据（方案 §3.1）。
 */
export function normalizeArabicDigits(input: string): string {
  return (input || '')
    .replace(/[\u0660-\u0669]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
    .replace(/[\u06f0-\u06f9]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x06f0 + 48));
}

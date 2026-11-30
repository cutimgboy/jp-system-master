/**
 * 业务单号生成工具
 * 规则：前缀 + yyyymmdd + 8 位大写随机（字符集剔除易混淆的 0/O/1/I）
 * 示例：DP20261106K7M3X9Q2 / WD20261106H4R8T2W5 / TR20261106M3K7X2Q9
 */
import { randomBytes } from 'crypto';

/** 随机段字符集：去除易混淆的 0/O/1/I */
const BUSINESS_NO_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** 生成 yyyymmdd 日期段 */
function dateSegment(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/** 生成 8 位大写随机段（加密安全随机） */
function randomSegment(length: number = 8): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += BUSINESS_NO_ALPHABET[bytes[i] % BUSINESS_NO_ALPHABET.length];
  }
  return out;
}

/**
 * 生成业务单号（不查库，可能极小概率重复）
 * @param prefix 前缀，如 DP / WD / TR
 */
export function generateBusinessNo(prefix: string, now: Date = new Date()): string {
  return `${prefix}${dateSegment(now)}${randomSegment(8)}`;
}

/**
 * 生成不与库内冲突的业务单号：循环重试（默认最多 5 次），全部冲突则抛错
 * @param prefix 前缀，如 DP / WD / TR
 * @param exists 查库判断单号是否已存在
 */
export async function generateUniqueBusinessNo(
  prefix: string,
  exists: (no: string) => Promise<boolean>,
  maxAttempts: number = 5,
): Promise<string> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const no = generateBusinessNo(prefix);
    if (!(await exists(no))) {
      return no;
    }
  }
  throw new Error(`生成唯一业务单号失败（前缀 ${prefix}，重试 ${maxAttempts} 次均冲突）`);
}

#!/usr/bin/env node
/**
 * i18n 语言包 key 一致性守卫（P3）：
 * 断言 frontend/src/i18n/resources 下各语言 common.json 的 key 集合完全一致（含复数后缀键 _one/_few/_many/_other），
 * 以 zh-CN 为基准（source of truth）。漏译/多译直接报错退出，接 CI 防止新增语言时漏 key。
 * 用法：npm run check:i18n（或 node scripts/check-i18n-keys.mjs）
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RESOURCES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'i18n', 'resources');
const BASELINE = 'zh-CN';

const langDirs = readdirSync(RESOURCES_DIR).filter((name) => {
  try {
    readFileSync(join(RESOURCES_DIR, name, 'common.json'), 'utf8');
    return true;
  } catch {
    return false;
  }
});

const keySets = new Map();
for (const lang of langDirs) {
  const json = JSON.parse(readFileSync(join(RESOURCES_DIR, lang, 'common.json'), 'utf8'));
  keySets.set(lang, new Set(Object.keys(json)));
}

const baseline = keySets.get(BASELINE);
if (!baseline) {
  console.error(`[check-i18n] 基准语言包缺失: ${BASELINE}/common.json`);
  process.exit(1);
}

let failed = false;
for (const [lang, keys] of keySets) {
  if (lang === BASELINE) continue;
  const missing = [...baseline].filter((k) => !keys.has(k));
  const extra = [...keys].filter((k) => !baseline.has(k));
  if (missing.length || extra.length) {
    failed = true;
    console.error(`[check-i18n] ${lang} 与 ${BASELINE} key 不一致:`);
    if (missing.length) console.error(`  缺失 ${missing.length} 个: ${missing.slice(0, 20).join(' | ')}${missing.length > 20 ? ' …' : ''}`);
    if (extra.length) console.error(`  多出 ${extra.length} 个: ${extra.slice(0, 20).join(' | ')}${extra.length > 20 ? ' …' : ''}`);
  }
}

if (failed) process.exit(1);
console.log(`[check-i18n] OK: ${langDirs.length} 个语言包 key 完全一致（${baseline.size} keys）`);

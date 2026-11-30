import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderMarkdown } from '@/lib/renderMarkdown';

/**
 * 法律页面共享布局：读取 docs/legal/ 下的 Markdown 文件渲染为页面正文。
 */
export default function LegalArticle({
  docPath,
  meta,
}: {
  /** 相对项目根目录的 Markdown 文件路径，如 'docs/legal/terms-and-policies.md' */
  docPath: string;
  meta: { title: string; description: string };
}) {
  // 构建期/服务端读取，内容随构建产物固化
  const md = fs.readFileSync(path.join(process.cwd(), docPath), 'utf8');

  return (
    <div className="bg-slate-50">
      <article className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-2xl bg-white p-6 shadow-md sm:p-10">{renderMarkdown(md)}</div>
        <p className="mt-6 text-center text-xs text-slate-400">{meta.description}</p>
      </article>
    </div>
  );
}

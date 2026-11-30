import React from 'react';

/**
 * 服务端极简 Markdown 渲染器（法律页面专用）。
 * 支持：# 标题、有序/无序列表、表格、段落、**加粗** 行内样式。
 * 法律文档结构固定（由 docs/legal/*.md 提供），无需完整 Markdown 解析器。
 */

function inline(text: string, keyPrefix: string): React.ReactNode[] {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return parts.map((p, i) =>
    i % 2 === 1 ? (
      <strong key={`${keyPrefix}-b${i}`} className="font-semibold">
        {p}
      </strong>
    ) : (
      <React.Fragment key={`${keyPrefix}-t${i}`}>{p}</React.Fragment>
    )
  );
}

export function renderMarkdown(md: string): React.ReactNode {
  const lines = md.split('\n');
  const out: React.ReactNode[] = [];
  let i = 0;
  let k = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      out.push(
        <h3 key={k++} className="mt-8 mb-3 text-lg font-bold text-slate-900">
          {inline(trimmed.slice(4), `h3-${k}`)}
        </h3>
      );
      i++;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      out.push(
        <h2 key={k++} className="mt-10 mb-4 text-xl font-bold text-slate-900">
          {inline(trimmed.slice(3), `h2-${k}`)}
        </h2>
      );
      i++;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      out.push(
        <h1 key={k++} className="mb-8 text-3xl font-bold text-slate-900">
          {inline(trimmed.slice(2), `h1-${k}`)}
        </h1>
      );
      i++;
      continue;
    }

    // 表格
    if (trimmed.startsWith('|')) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = lines[i]
          .trim()
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim());
        if (!cells.every((c) => /^:?-{3,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      const [head, ...body] = rows;
      out.push(
        <div key={k++} className="my-6 overflow-x-auto">
          <table className="w-full text-sm border-collapse border-slate-300">
            <thead>
              <tr className="bg-slate-50">
                {head.map((c, ci) => (
                  <th key={ci} className="border border-slate-300 px-3 py-2 text-left font-semibold text-slate-900">
                    {inline(c, `th-${k}-${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri} className="border-t border-slate-200">
                  {r.map((c, ci) => (
                    <td key={ci} className="border border-slate-200 px-3 py-2 align-top text-slate-700">
                      {inline(c, `td-${k}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // 无序列表（含缩进子项）
    if (/^[-*]\s/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s/.test(lines[i].trim())) {
        items.push(lines[i].trim().slice(2));
        i++;
      }
      out.push(
        <ul key={k++} className="my-4 list-disc space-y-2 pl-6 text-slate-700">
          {items.map((it, ii) => (
            <li key={ii}>{inline(it, `li-${k}-${ii}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // 有序列表
    if (/^\d+\.\s/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s/, ''));
        i++;
      }
      out.push(
        <ol key={k++} className="my-4 list-decimal space-y-2 pl-6 text-slate-700">
          {items.map((it, ii) => (
            <li key={ii}>{inline(it, `oli-${k}-${ii}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // 段落：连续非空、非块级起始的行合并
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3}\s|\||[-*]\s|\d+\.\s)/.test(lines[i].trim())
    ) {
      para.push(lines[i].trim());
      i++;
    }
    if (para.length) {
      out.push(
        <p key={k++} className="my-3 leading-relaxed text-slate-700">
          {inline(para.join(' '), `p-${k}`)}
        </p>
      );
    }
  }

  return <>{out}</>;
}

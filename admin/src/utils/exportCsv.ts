/**
 * 通用 CSV 导出工具。
 * 带 UTF-8 BOM，Excel 直接打开中文不乱码；含逗号/引号/换行的单元格自动转义。
 */
export function exportCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
) {
  const escapeCell = (value: string | number | null | undefined) => {
    const text = value == null ? '' : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [headers, ...rows].map((row) => row.map(escapeCell).join(','));
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/** 表格导出便捷封装：以第一条记录的键序作为表头，键值作为数据行 */
export function exportCsvTable(
  filename: string,
  records: Array<Record<string, string | number | null | undefined>>,
) {
  if (!records.length) return;
  exportCsv(filename, Object.keys(records[0]), records.map((record) => Object.values(record)));
}

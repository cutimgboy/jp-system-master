import { useRef, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Info, RefreshCw } from 'lucide-react';

type Tone = 'slate' | 'blue' | 'green' | 'yellow' | 'red' | 'violet' | 'cyan';

const toneClasses: Record<Tone, string> = {
  slate: 'border-slate-200 bg-slate-50 text-slate-700',
  blue: 'border-blue-200 bg-blue-50 text-blue-700',
  green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  yellow: 'border-amber-200 bg-amber-50 text-amber-700',
  red: 'border-rose-200 bg-rose-50 text-rose-700',
  violet: 'border-violet-200 bg-violet-50 text-violet-700',
  cyan: 'border-cyan-200 bg-cyan-50 text-cyan-700',
};

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';

const buttonClasses: Record<ButtonVariant, string> = {
  primary: 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700',
  secondary: 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
  danger: 'border-rose-600 bg-rose-600 text-white hover:bg-rose-700',
  ghost: 'border-transparent bg-transparent text-slate-600 hover:bg-slate-100',
  success: 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700',
};

export function Button({
  variant = 'secondary',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
}) {
  return (
    <button
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${buttonClasses[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function RefreshButton({
  loading,
  onClick,
}: {
  loading?: boolean;
  onClick: () => void;
}) {
  return (
    <Button onClick={onClick} disabled={loading}>
      <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
      刷新
    </Button>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-3 lg:flex-row lg:items-center lg:justify-between">
      {children}
    </div>
  );
}

export function StatusBadge({
  children,
  tone = 'slate',
}: {
  children: ReactNode;
  tone?: Tone;
}) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${toneClasses[tone]}`}>
      {children}
    </span>
  );
}

/**
 * 指标说明悬浮提示：鼠标移入展示深色浮层。
 * 不用原生 title 属性（部分环境无悬浮效果/延迟过长），统一走组件浮层。
 * 浮层通过 Portal 渲染到 body（fixed + 最高层级），避免被左侧导航栏、
 * 顶部搜索栏或 sticky 表头等层叠上下文遮挡。
 */
export function InfoTip({ text }: { text: string }) {
  const iconRef = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; below: boolean } | null>(null);

  const show = () => {
    const rect = iconRef.current?.getBoundingClientRect();
    if (!rect) return;
    // 视口上方空间不足时改为向下弹出，避免浮层被顶部搜索栏区域截断
    const below = rect.top < 120;
    setPos({
      top: below ? rect.bottom + 6 : rect.top - 6,
      left: Math.min(Math.max(rect.left + rect.width / 2, 160), window.innerWidth - 160),
      below,
    });
  };

  return (
    <>
      <span
        ref={iconRef}
        className="inline-flex cursor-help items-center align-middle"
        onMouseEnter={show}
        onMouseLeave={() => setPos(null)}
      >
        <Info size={12} className="opacity-70" />
      </span>
      {pos &&
        createPortal(
          <span
            className={`pointer-events-none fixed z-[9999] w-72 -translate-x-1/2 rounded-md bg-slate-900 px-3 py-2 text-left text-xs font-normal leading-relaxed text-white shadow-lg ${
              pos.below ? 'translate-y-0' : '-translate-y-full'
            }`}
            style={{ top: pos.top, left: pos.left }}
          >
            {text}
          </span>,
          document.body,
        )}
    </>
  );
}

export function StatCard({
  label,
  value,
  tone = 'slate',
  info,
}: {
  label: ReactNode;
  value: ReactNode;
  tone?: Tone;
  /** 字段口径说明：鼠标移入标题旁 ⓘ 展示 */
  info?: string;
}) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-4">
      <div className={`mb-2 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs ${toneClasses[tone]}`}>
        {label}
        {info && <InfoTip text={info} />}
      </div>
      <div className="text-2xl font-semibold text-slate-950">{value}</div>
    </div>
  );
}

export interface Column<T> {
  key: string;
  /** 列标题：支持 ReactNode（可内嵌 InfoTip 字段说明） */
  title: ReactNode;
  className?: string;
  /** 冻结列：'left' 冻结在左侧（ID/名称等），'right' 冻结在右侧（操作栏） */
  frozen?: 'left' | 'right';
  render: (row: T) => ReactNode;
}

/** 冻结左列统一宽度（rem），用于计算累计偏移 */
const FROZEN_LEFT_W = 11;
/** 冻结右列（操作栏）统一宽度（rem） */
const FROZEN_RIGHT_W = 9;

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  emptyText = '暂无数据',
  actions,
  toolbar,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  loading?: boolean;
  emptyText?: string;
  actions?: ReactNode;
  toolbar?: ReactNode;
}) {
  const leftIndexByKey = new Map<string, number>();
  columns
    .filter((c) => c.frozen === 'left')
    .forEach((c, i) => leftIndexByKey.set(c.key, i));
  const rightCount = columns.filter((c) => c.frozen === 'right').length;
  const rightIndexByKey = new Map<string, number>();
  columns
    .filter((c) => c.frozen === 'right')
    .forEach((c, i) => rightIndexByKey.set(c.key, i));

  // 手动列宽：拖拽表头右缘调整，双击手柄复位
  const [colWidths, setColWidths] = useState<Record<string, number>>({});

  const startResize = (key: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const th = (e.currentTarget as HTMLElement).parentElement as HTMLElement;
    const startX = e.clientX;
    const startW = th.offsetWidth;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    const onMove = (ev: MouseEvent) => {
      const w = Math.max(60, startW + (ev.clientX - startX));
      setColWidths((prev) => ({ ...prev, [key]: w }));
    };
    const onUp = () => {
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const widthStyle = (key: string): React.CSSProperties =>
    colWidths[key]
      ? { width: colWidths[key], minWidth: colWidths[key], maxWidth: colWidths[key] }
      : {};

  const stickyStyle = (column: Column<T>): React.CSSProperties | undefined => {
    if (column.frozen === 'left') {
      const i = leftIndexByKey.get(column.key) ?? 0;
      return { position: 'sticky', left: `${i * FROZEN_LEFT_W}rem`, zIndex: 10 };
    }
    if (column.frozen === 'right') {
      const i = rightIndexByKey.get(column.key) ?? 0;
      return {
        position: 'sticky',
        right: `${(rightCount - 1 - i) * FROZEN_RIGHT_W}rem`,
        zIndex: 10,
      };
    }
    return undefined;
  };

  const stickyClass = (column: Column<T>, isHeader: boolean): string => {
    const base = isHeader ? 'bg-slate-50' : 'bg-white';
    if (column.frozen === 'left') {
      const i = leftIndexByKey.get(column.key) ?? 0;
      return [
        base,
        i > 0 ? 'border-l border-slate-100' : '',
        'w-44 min-w-[11rem] max-w-[11rem] overflow-hidden text-ellipsis',
      ]
        .filter(Boolean)
        .join(' ');
    }
    if (column.frozen === 'right') {
      return `${base} min-w-[9rem] border-l border-slate-200`;
    }
    return '';
  };

  return (
    <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
      {(toolbar || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div className="flex flex-1 flex-wrap items-center gap-2">{toolbar}</div>
          <div className="flex items-center gap-2">{actions}</div>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200">
          <thead className="bg-slate-50">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  style={{ ...widthStyle(column.key), ...stickyStyle(column) }}
                  className={`relative whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500 ${
                    column.frozen ? `z-20 ${stickyClass(column, true)}` : ''
                  } ${column.className || ''}`}
                >
                  {column.title}
                  <span
                    role="presentation"
                    onMouseDown={(e) => startResize(column.key, e)}
                    onDoubleClick={() =>
                      setColWidths((prev) => {
                        const next = { ...prev };
                        delete next[column.key];
                        return next;
                      })
                    }
                    className="absolute inset-y-0 right-0 z-30 w-1.5 cursor-col-resize bg-transparent transition hover:bg-blue-400/60"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-sm text-slate-500">
                  加载中...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-sm text-slate-500">
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)} className="hover:bg-slate-50">
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      style={{ ...widthStyle(column.key), ...stickyStyle(column) }}
                      className={`whitespace-nowrap px-4 py-3 text-sm text-slate-700 ${
                        column.frozen ? stickyClass(column, false) : ''
                      } ${column.className || ''}`}
                    >
                      {column.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  total,
  limit,
  onPageChange,
  onLimitChange,
}: {
  page: number;
  totalPages: number;
  total?: number;
  limit?: number;
  onPageChange: (page: number) => void;
  onLimitChange?: (limit: number) => void;
}) {
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-md border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 md:flex-row md:items-center md:justify-between">
      <div>
        第 {page} / {totalPages} 页
        {typeof total === 'number' && `，共 ${total.toLocaleString()} 条`}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {onLimitChange && (
          <select
            value={limit}
            onChange={(event) => onLimitChange(Number(event.target.value))}
            className="h-9 rounded-md border border-slate-300 bg-white px-2"
          >
            {Array.from(new Set([10, 20, 50, 100, limit ?? 10]))
              .sort((a, b) => a - b)
              .map((value) => (
                <option key={value} value={value}>
                  {value} 条/页
                </option>
              ))}
          </select>
        )}
        <Button
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
        >
          <ChevronLeft className="h-4 w-4" />
          上一页
        </Button>
        <Button
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
        >
          下一页
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export function Modal({
  title,
  children,
  footer,
  onClose,
  widthClass = 'max-w-xl',
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  widthClass?: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4">
      <div className={`max-h-[90vh] w-full overflow-hidden rounded-md bg-white shadow-xl ${widthClass}`}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-950">{title}</h2>
          <button
            onClick={onClose}
            className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
          >
            关闭
          </button>
        </div>
        <div className="max-h-[68vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmText = '确认',
  danger,
  loading,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: ReactNode;
  confirmText?: string;
  danger?: boolean;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      widthClass="max-w-md"
      footer={
        <>
          <Button onClick={onCancel} disabled={loading}>取消</Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? '处理中...' : confirmText}
          </Button>
        </>
      }
    >
      <div className="flex gap-3 text-sm text-slate-600">
        <AlertTriangle className={`mt-0.5 h-5 w-5 ${danger ? 'text-rose-600' : 'text-amber-500'}`} />
        <div>{message}</div>
      </div>
    </Modal>
  );
}

export const fieldClass =
  'h-9 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

export const textareaClass =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

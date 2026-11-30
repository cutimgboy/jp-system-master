import { useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { apiClient, extractData, isSuccessResponse, API_BASE_URL } from '../../../utils/api';
import { tx } from '../../../i18n/text';

/** 解析图片地址：上传接口返回相对路径（/uploads/...），需拼接 API 基础地址 */
export function resolveFileUrl(url?: string): string {
  if (!url) return '';
  if (/^(https?:|data:|blob:)/.test(url)) return url;
  return `${API_BASE_URL}${url}`;
}

/** 通用底部弹窗（与国家选择弹窗同风格） */
export function BottomSheet({
  open,
  title,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        className="relative mx-auto flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-t-[24px] border-t border-white/8 bg-[#14141c] shadow-[0_-12px_40px_rgba(0,0,0,0.5)]"
        style={{ animation: 'slideUp 0.25s ease-out' }}
      >
        <style>{`@keyframes slideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }`}</style>
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <h2 className="flex-1 text-center text-[17px] font-semibold text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="absolute end-4 flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-2">{children}</div>
        {footer && <div className="px-5 pb-6 pt-3">{footer}</div>}
      </div>
    </div>
  );
}

/** 步骤页头部：大标题 + 副标题（与登录页 ScreenShell 风格一致） */
export function StepHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div>
      <h1 className="text-[28px] font-semibold leading-[1.2] tracking-[-0.03em] text-white">
        {title}
      </h1>
      {subtitle && <p className="mt-4 text-[14px] leading-6 text-white/55">{subtitle}</p>}
    </div>
  );
}

export function FieldLabel({ children }: { children: React.ReactNode }) {
  return <div className="mb-2 text-[13px] text-white/55">{children}</div>;
}

/** 图片上传框（证件照 / 地址证明）：文件直传后端上传接口，保存返回的 URL */
export function UploadBox({
  value,
  onChange,
  label,
}: {
  value?: string;
  onChange: (url: string) => void;
  label: string;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (file?: File) => {
    if (!file || uploading) return;
    setError('');
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await apiClient.post('/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const payload = isSuccessResponse(response) ? extractData<{ url: string }>(response) : null;
      if (payload?.url) {
        onChange(payload.url);
      } else {
        setError(tx('上传失败，请重试'));
      }
    } catch {
      setError(tx('上传失败，请重试'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          void handleFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {value ? (
        <div className="relative overflow-hidden rounded-[20px] border border-white/10 bg-[#14141c]">
          <img src={resolveFileUrl(value)} alt={label} className="h-32 w-full object-cover" />
          {uploading && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/50">
              <Loader2 className="h-6 w-6 animate-spin text-white" />
            </div>
          )}
          <button
            type="button"
            disabled={uploading}
            onClick={() => onChange('')}
            className="absolute end-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="flex h-28 w-full flex-col items-center justify-center gap-2 rounded-[20px] border border-dashed border-white/15 bg-[#14141c] text-white/35 transition active:bg-[#181822]"
        >
          {uploading ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : (
            <ImagePlus className="h-6 w-6" />
          )}
          <span className="text-[13px]">{uploading ? tx('上传中...') : label}</span>
        </button>
      )}
      {error && <div className="mt-1 text-[12px] text-[#f87171]">{error}</div>}
    </div>
  );
}

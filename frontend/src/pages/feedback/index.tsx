import { useCallback, useEffect, useRef, useState } from 'react';
import { CustomerServiceEntry } from '../../components/CustomerServiceEntry';
import {
  ChevronLeft,
  ImagePlus,
  Inbox,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { tx } from '../../i18n/text';
import { API_BASE_URL } from '../../utils/api';
import { Toast } from '../../components/Toast';
import {
  fetchMyFeedback,
  submitFeedback,
  uploadFeedbackImage,
  type FeedbackItem,
  type FeedbackStatus,
} from './service';

const MAX_IMAGES = 4;
const MAX_CONTENT_LENGTH = 1000;

/** 状态徽章样式：与全局状态色一致（琥珀-进行中/蓝-处理/绿-成功/灰-关闭） */
const STATUS_META: Record<FeedbackStatus, { label: string; className: string }> = {
  pending: { label: '待处理', className: 'bg-amber-400/10 text-amber-400 border-amber-400/20' },
  processing: { label: '处理中', className: 'bg-sky-400/10 text-sky-400 border-sky-400/20' },
  replied: { label: '已回复', className: 'bg-emerald-400/10 text-emerald-400 border-emerald-400/20' },
  closed: { label: '已关闭', className: 'bg-white/5 text-[#8a8a93] border-white/10' },
};

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function FeedbackPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'create' | 'mine'>('create');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [listVersion, setListVersion] = useState(0);

  return (
    <div className="min-h-screen bg-[#09090b] text-white">
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button
          onClick={() => navigate(-1)}
          className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10"
          aria-label="back"
        >
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium">{tx('意见反馈')}</h1>
        <CustomerServiceEntry />
      </div>

      <div className="px-5 pb-10 pt-5">
        {/* Tab 切换：与安装APP页同一套分段控件样式 */}
        <div className="relative mb-5 flex rounded-[14px] border border-white/5 bg-[#14141c] p-1">
          <motion.div
            className="absolute inset-y-1 w-[calc(50%-4px)] rounded-[10px] bg-[#2a2a36] shadow-sm"
            initial={false}
            animate={{ x: tab === 'create' ? 0 : '100%', marginLeft: tab === 'create' ? '4px' : '0px' }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          />
          {([
            { key: 'create', label: '新增反馈', icon: MessageSquarePlus },
            { key: 'mine', label: '我的反馈', icon: Inbox },
          ] as const).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-[10px] py-2.5 text-[14px] font-medium transition-colors ${
                tab === key ? 'text-white' : 'text-[#8a8a93] hover:text-white/80'
              }`}
            >
              <Icon size={16} />
              {tx(label)}
            </button>
          ))}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
          >
            {tab === 'create' ? (
              <CreateTab
                onToast={(message, type) => setToast({ message, type })}
                onSubmitted={() => {
                  setListVersion((v) => v + 1);
                  setTab('mine');
                }}
              />
            ) : (
              <MyFeedbackTab listVersion={listVersion} onToast={(message, type) => setToast({ message, type })} onGoCreate={() => setTab('create')} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

/** 新增反馈：内容输入 + 截图上传（+号组件，最多4张）+ 校验与防重复提交 */
function CreateTab({
  onToast,
  onSubmitted,
}: {
  onToast: (message: string, type: 'success' | 'error') => void;
  onSubmitted: () => void;
}) {
  const [content, setContent] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);

  const uploading = uploadingCount > 0;
  const canSubmit = content.trim().length > 0 && !uploading && !submitting;

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const room = MAX_IMAGES - images.length;
    if (room <= 0) {
      onToast(tx('最多上传4张图片'), 'error');
      return;
    }
    const picked = Array.from(files).slice(0, room);
    for (const file of picked) {
      setUploadingCount((count) => count + 1);
      try {
        const url = await uploadFeedbackImage(file);
        setImages((prev) => (prev.length >= MAX_IMAGES ? prev : [...prev, url]));
      } catch {
        onToast(tx('上传失败，请重试'), 'error');
      } finally {
        setUploadingCount((count) => count - 1);
      }
    }
    if (inputRef.current) inputRef.current.value = '';
  };

  const removeImage = (url: string) => {
    setImages((prev) => prev.filter((item) => item !== url));
  };

  const handleSubmit = async () => {
    // 防重复点击：ref + 状态双重拦截
    if (submittingRef.current || !canSubmit) return;
    if (!content.trim()) {
      onToast(tx('请填写反馈内容'), 'error');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const ok = await submitFeedback(content.trim(), images);
      if (ok) {
        onToast(tx('提交成功'), 'success');
        setContent('');
        setImages([]);
        onSubmitted();
      } else {
        onToast(tx('提交失败，请稍后重试'), 'error');
      }
    } catch {
      onToast(tx('提交失败，请稍后重试'), 'error');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[20px] border border-white/5 bg-[#14141c] p-5 shadow-sm">
        <textarea
          value={content}
          onChange={(event) => setContent(event.target.value.slice(0, MAX_CONTENT_LENGTH))}
          placeholder={tx('请描述您遇到的问题或建议…')}
          rows={6}
          className="w-full resize-none bg-transparent text-[14px] leading-relaxed text-white placeholder:text-[#8a8a93] focus:outline-none"
        />
        <div className="mt-2 text-end text-[11px] text-[#8a8a93]">
          {content.length}/{MAX_CONTENT_LENGTH}
        </div>
      </div>

      <div className="rounded-[20px] border border-white/5 bg-[#14141c] p-5 shadow-sm">
        <div className="mb-3 text-[13px] text-white/55">{tx('上传截图')}</div>
        <div className="grid grid-cols-4 gap-2.5">
          {images.map((url) => (
            <div key={url} className="group relative aspect-square overflow-hidden rounded-[12px] border border-white/10 bg-[#09090b]">
              <img src={`${API_BASE_URL}${url}`} alt="feedback" className="h-full w-full object-cover" />
              <button
                onClick={() => removeImage(url)}
                className="absolute end-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white/80"
                aria-label="remove"
              >
                <X size={12} />
              </button>
            </div>
          ))}
          {images.length < MAX_IMAGES && (
            <button
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="flex aspect-square flex-col items-center justify-center gap-1 rounded-[12px] border border-dashed border-white/15 bg-white/[0.03] text-[#8a8a93] transition-colors hover:border-[#6c48f5]/40 hover:text-[#a58dff] disabled:opacity-60"
            >
              {uploading ? <Loader2 size={20} className="animate-spin" /> : <ImagePlus size={20} />}
              <span className="text-[10px]">{uploading ? tx('上传中...') : `+ ${tx('上传截图')}`}</span>
            </button>
          )}
        </div>
        <div className="mt-2 text-[11px] text-[#8a8a93]">{tx('最多上传4张图片')}</div>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={(event) => void handleFiles(event.target.files)}
        />
      </div>

      <button
        onClick={() => void handleSubmit()}
        disabled={!canSubmit}
        className="mt-2 flex items-center justify-center gap-2 rounded-full bg-[#6c48f5] py-3.5 text-[15px] font-medium text-white shadow-[0_4px_16px_rgba(108,72,245,0.4)] transition-opacity disabled:opacity-50"
      >
        {submitting ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            {tx('提交中...')}
          </>
        ) : (
          <>
            <Send size={16} />
            {tx('提交')}
          </>
        )}
      </button>
    </div>
  );
}

/** 我的反馈：下拉刷新 + 空状态插画 + 反馈列表（含官方回复） */
function MyFeedbackTab({
  listVersion,
  onToast,
  onGoCreate,
}: {
  listVersion: number;
  onToast: (message: string, type: 'success' | 'error') => void;
  onGoCreate: () => void;
}) {
  const [items, setItems] = useState<FeedbackItem[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const touchStartY = useRef(0);
  const pullingRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const PULL_THRESHOLD = 64;

  const load = useCallback(async (silent: boolean) => {
    if (!silent) setRefreshing(true);
    try {
      const data = await fetchMyFeedback();
      setItems(data);
    } catch {
      if (!silent) onToast(tx('刷新失败，请稍后重试'), 'error');
    } finally {
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load(true);
  }, [load, listVersion]);

  const handleTouchStart = (event: React.TouchEvent) => {
    if (window.scrollY <= 0 && !refreshing) {
      touchStartY.current = event.touches[0].clientY;
      pullingRef.current = true;
    }
  };

  const handleTouchMove = (event: React.TouchEvent) => {
    if (!pullingRef.current || refreshing) return;
    const distance = event.touches[0].clientY - touchStartY.current;
    if (distance > 0 && window.scrollY <= 0) {
      // 阻尼系数 0.5，最大拉动距离即阈值
      const damped = Math.min(distance * 0.5, PULL_THRESHOLD);
      pullDistanceRef.current = damped;
      setPullDistance(damped);
    } else {
      pullDistanceRef.current = 0;
      setPullDistance(0);
    }
  };

  const handleTouchEnd = () => {
    if (pullingRef.current && pullDistanceRef.current >= PULL_THRESHOLD - 8) {
      void load(false);
    }
    pullingRef.current = false;
    pullDistanceRef.current = 0;
    setPullDistance(0);
  };

  return (
    <div onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd} onTouchCancel={handleTouchEnd}>
      {/* 下拉指示器：拉动时跟随出现，松手刷新时转为旋转加载 */}
      <div
        className="flex items-center justify-center overflow-hidden text-[#8a8a93] transition-[height] duration-150"
        style={{ height: refreshing ? 36 : pullDistance }}
      >
        {refreshing ? (
          <Loader2 size={16} className="animate-spin" />
        ) : (
          <RefreshCw size={14} style={{ transform: `rotate(${pullDistance * 4}deg)` }} />
        )}
      </div>

      {items === null ? (
        <div className="flex justify-center py-16 text-[#8a8a93]">
          <Loader2 size={24} className="animate-spin" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState onGoCreate={onGoCreate} />
      ) : (
        <div className="flex flex-col gap-3.5">
          {items.map((item) => (
            <FeedbackCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}

function FeedbackCard({ item }: { item: FeedbackItem }) {
  const statusMeta = STATUS_META[item.status] || STATUS_META.pending;
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  return (
    <div className="rounded-[20px] border border-white/5 bg-[#14141c] p-5 shadow-sm">
      {/* 顶部：提交时间（左） + 处理状态（右） */}
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <span className="text-[12px] text-[#8a8a93]">{formatTime(item.createTime)}</span>
        <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] ${statusMeta.className}`}>
          {tx(statusMeta.label)}
        </span>
      </div>
      <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-white/90">{item.content}</p>

      {item.images && item.images.length > 0 && (
        <div className="mt-3 grid grid-cols-4 gap-2">
          {item.images.map((url) => (
            <button
              key={url}
              type="button"
              onClick={() => setPreviewImage(url)}
              className="aspect-square overflow-hidden rounded-[10px] border border-white/10 bg-[#09090b]"
              aria-label="preview"
            >
              <img src={`${API_BASE_URL}${url}`} alt="feedback" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {item.replies.filter((reply) => reply.isOfficial).length > 0 && (
        <div className="mt-3.5 flex flex-col gap-2 border-t border-white/5 pt-3.5">
          {item.replies
            .filter((reply) => reply.isOfficial)
            .map((reply) => (
              <div key={reply.id} className="rounded-[12px] border border-[#6c48f5]/20 bg-[#6c48f5]/10 p-3">
                <div className="mb-1 flex items-center gap-1.5 text-[12px] font-medium text-[#a58dff]">
                  <ShieldCheck size={13} />
                  {tx('官方回复')}
                </div>
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-white/85">{reply.content}</p>
                <div className="mt-1.5 text-[11px] text-[#8a8a93]">{formatTime(reply.createTime)}</div>
              </div>
            ))}
        </div>
      )}

      {/* 图片全屏预览：点击遮罩或右上角关闭按钮退出 */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90"
          onClick={() => setPreviewImage(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            className="absolute end-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
            aria-label="close"
          >
            <X size={18} />
          </button>
          <img
            src={`${API_BASE_URL}${previewImage}`}
            alt="feedback"
            className="max-h-[85vh] max-w-[92vw] object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

/** 空状态：插画 + 空空如也 + 引导按钮 */
function EmptyState({ onGoCreate }: { onGoCreate: () => void }) {
  return (
    <div className="flex flex-col items-center py-14">
      <svg width="140" height="110" viewBox="0 0 140 110" fill="none" aria-hidden="true">
        <ellipse cx="70" cy="97" rx="46" ry="7" fill="#14141c" />
        <rect x="30" y="26" width="76" height="54" rx="10" fill="#1a1a24" stroke="#2a2a36" strokeWidth="1.5" />
        <path d="M46 42h44M46 52h32M46 62h20" stroke="#3a3a48" strokeWidth="3" strokeLinecap="round" />
        <path
          d="M95 74l12 12-4 1-1 4-12-12 1-4 4-1z"
          fill="#2a2a36"
          stroke="#3a3a48"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <circle cx="106" cy="30" r="12" fill="#6c48f5" opacity="0.25" />
        <path
          d="M101 30.5l3.5 3.5 7-7"
          stroke="#6c48f5"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="36" cy="20" r="2.5" fill="#2a2a36" />
        <circle cx="112" cy="58" r="2" fill="#2a2a36" />
      </svg>
      <div className="mt-4 text-[15px] font-medium text-white/80">{tx('空空如也')}</div>
      <p className="mt-1.5 text-center text-[13px] leading-relaxed text-[#8a8a93]">
        {tx('暂无反馈记录，遇到问题随时告诉我们')}
      </p>
      <button
        onClick={onGoCreate}
        className="mt-5 rounded-full bg-[#6c48f5] px-6 py-2.5 text-[13px] font-medium text-white shadow-[0_4px_16px_rgba(108,72,245,0.4)]"
      >
        {tx('去反馈')}
      </button>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ImagePlus, Send, Headset } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Toast } from '../../components/Toast';
import { tx } from '../../i18n/text';
import {
  DEFAULT_SERVICE_GREETING,
  fetchServiceInfo,
  fetchServiceMessages,
  sendServiceMessage,
  uploadServiceImage,
  type ServiceChatInfo,
  type ServiceChatMessage,
} from '../../services/customerService';

/** 轮询间隔（ms）：与后台客服工作台实时联动的轻量方案 */
const POLL_INTERVAL = 5000;

export default function CustomerServicePage() {
  const navigate = useNavigate();
  const handleBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/profile', { replace: true });
  };

  const [agentInfo, setAgentInfo] = useState<ServiceChatInfo | null>(null);
  const [messages, setMessages] = useState<ServiceChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastIdRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      const el = listRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }, []);

  // 初始加载：客服信息 + 全量聊天记录（拉取即已读，通知入口红点清零）
  useEffect(() => {
    let cancelled = false;
    void fetchServiceInfo().then((info) => {
      if (!cancelled) setAgentInfo(info);
    });
    void fetchServiceMessages().then((list) => {
      if (cancelled) return;
      setMessages(list);
      lastIdRef.current = list.length ? list[list.length - 1].id : 0;
      scrollToBottom();
      window.dispatchEvent(new Event('app:service-chat-updated'));
    });
    return () => {
      cancelled = true;
    };
  }, [scrollToBottom]);

  // 轮询增量消息（5s）
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const incremental = await fetchServiceMessages(lastIdRef.current);
        if (incremental.length) {
          lastIdRef.current = incremental[incremental.length - 1].id;
          setMessages((prev) => {
            const known = new Set(prev.map((item) => item.id));
            return [...prev, ...incremental.filter((item) => !known.has(item.id))];
          });
          scrollToBottom();
          window.dispatchEvent(new Event('app:service-chat-updated'));
        }
      } catch {
        // 轮询失败静默，下一轮重试
      }
    }, POLL_INTERVAL);
    return () => clearInterval(timer);
  }, [scrollToBottom]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const appendMessage = (msg: ServiceChatMessage) => {
    lastIdRef.current = Math.max(lastIdRef.current, msg.id);
    setMessages((prev) => (prev.some((item) => item.id === msg.id) ? prev : [...prev, msg]));
    scrollToBottom();
  };

  const handleSendText = async () => {
    const content = input.trim();
    if (!content || sending) return;
    setSending(true);
    setInput('');
    const created = await sendServiceMessage({ msgType: 'text', content });
    setSending(false);
    if (created) {
      appendMessage(created);
    } else {
      setInput(content);
      setToast({ message: tx('消息发送失败，请重试'), type: 'error' });
    }
  };

  const handleSendGuide = async (question: string) => {
    if (sending) return;
    setSending(true);
    const created = await sendServiceMessage({ msgType: 'text', content: question });
    setSending(false);
    if (created) appendMessage(created);
    else setToast({ message: tx('消息发送失败，请重试'), type: 'error' });
  };

  const handlePickImage = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || uploading) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setToast({ message: tx('仅支持 JPG/PNG/WebP 图片'), type: 'error' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setToast({ message: tx('图片大小不能超过 5MB'), type: 'error' });
      return;
    }
    setUploading(true);
    try {
      const url = await uploadServiceImage(file);
      const created = await sendServiceMessage({ msgType: 'image', imageUrl: url });
      if (created) appendMessage(created);
      else setToast({ message: tx('消息发送失败，请重试'), type: 'error' });
    } catch {
      setToast({ message: tx('图片上传失败，请重试'), type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  // 是否展示问题引导：用户尚未发出任何消息时
  const showGuide = !messages.some((item) => item.sender === 'user');
  const agentName = agentInfo?.agentName || tx('VIP专属客服');

  return <div className="flex h-screen flex-col bg-[#09090b]">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Header */}
      <div className="z-20 flex h-[60px] shrink-0 items-center gap-2.5 border-b border-white/5 bg-[#09090b]/95 px-3 backdrop-blur-md">
        <button onClick={handleBack} className="-ms-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/10">
          <ChevronLeft size={24} className="rtl:rotate-180 text-white"  />
        </button>
        {agentInfo?.agentAvatar
          ? <img src={agentInfo.agentAvatar} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
          : <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6c48f5] to-[#a58dff]">
              <Headset size={17} className="text-white" />
            </div>}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h1 className="truncate text-[15px] font-bold text-white">{agentName}</h1>
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#34d399]" />
            <span className="shrink-0 text-[11px] font-medium text-[#34d399]">{tx("在线")}</span>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-[#8a8a93]">{tx("1V1通道，7×24小时全天候响应")}</p>
        </div>
      </div>

      {/* 消息列表 */}
      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {/* 招呼语（国家配置下发） */}
        <div className="flex items-start gap-2">
          {agentInfo?.agentAvatar
            ? <img src={agentInfo.agentAvatar} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
            : <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6c48f5] to-[#a58dff]">
                <Headset size={13} className="text-white" />
              </div>}
          <div className="max-w-[78%] rounded-2xl rounded-tl-md bg-[#1a1a24] px-3.5 py-2.5 text-[13px] leading-relaxed text-white/90">
            {/* 招呼语：为空或为默认中文文案时按当前语言翻译；自定义文案（含后台英文配置）原样展示 */}
            {agentInfo?.greeting && agentInfo.greeting !== DEFAULT_SERVICE_GREETING
              ? agentInfo.greeting
              : tx(DEFAULT_SERVICE_GREETING)}
          </div>
        </div>

        {messages.map((msg) => msg.sender === 'agent' ? <div key={msg.id} className="flex items-start gap-2">
              {agentInfo?.agentAvatar
                ? <img src={agentInfo.agentAvatar} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
                : <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6c48f5] to-[#a58dff]">
                    <Headset size={13} className="text-white" />
                  </div>}
              <div className="max-w-[78%] rounded-2xl rounded-tl-md bg-[#1a1a24] px-3.5 py-2.5 text-[13px] leading-relaxed text-white/90">
                {msg.msgType === 'image' && msg.imageUrl
                  ? <img src={msg.imageUrl} alt="" onClick={() => setPreviewImage(msg.imageUrl!)} className="max-h-[220px] max-w-full cursor-pointer rounded-lg object-contain" draggable={false} />
                  : msg.content}
              </div>
            </div> : <div key={msg.id} className="flex justify-end">
              <div className="max-w-[78%] rounded-2xl rounded-tr-md bg-[#6c48f5] px-3.5 py-2.5 text-[13px] leading-relaxed text-white">
                {msg.msgType === 'image' && msg.imageUrl
                  ? <img src={msg.imageUrl} alt="" onClick={() => setPreviewImage(msg.imageUrl!)} className="max-h-[220px] max-w-full cursor-pointer rounded-lg object-contain" draggable={false} />
                  : msg.content}
              </div>
            </div>)}

        {/* 问题引导 chips */}
        {showGuide && agentInfo?.guideQuestions?.length ? <div className="flex flex-wrap gap-2 pt-1 ps-9">
            {agentInfo.guideQuestions.map((question) => (
              <button
                key={question}
                onClick={() => void handleSendGuide(question)}
                className="cursor-pointer rounded-full border border-[#6c48f5]/40 bg-[#6c48f5]/10 px-3 py-1.5 text-[12px] font-medium text-[#a58dff] transition-colors active:opacity-70 hover:bg-[#6c48f5]/20"
              >
                {question}
              </button>
            ))}
          </div> : null}
      </div>

      {/* 输入区 */}
      <div className="shrink-0 border-t border-white/5 bg-[#14141c] px-3 py-3">
        <div className="flex items-center gap-2">
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFileChange} />
          <button
            onClick={handlePickImage}
            disabled={uploading}
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1a1a24] text-[#8a8a93] transition-colors hover:bg-[#22222e] hover:text-white disabled:opacity-50"
            aria-label={tx('发送图片')}
          >
            <ImagePlus size={19} />
          </button>
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) void handleSendText();
            }}
            placeholder={uploading ? tx('图片发送中...') : tx('输入您的问题...')}
            maxLength={1000}
            className="h-10 min-w-0 flex-1 rounded-full bg-[#1a1a24] px-4 text-[13px] text-white placeholder-[#8a8a93]/70 outline-none transition-colors focus:bg-[#22222e]"
          />
          <button
            onClick={() => void handleSendText()}
            disabled={!input.trim() || sending}
            className="flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-[#6c48f5] px-4 text-[13px] font-bold text-white shadow-[0_2px_10px_rgba(108,72,245,0.35)] transition-all hover:bg-[#5b3ad9] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send size={14} />
            {sending || uploading ? tx('发送中...') : tx('发送')}
          </button>
        </div>
      </div>

      {/* 图片预览大图 */}
      {previewImage && (
        <div onClick={() => setPreviewImage(null)} className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6 cursor-zoom-out">
          <img src={previewImage} alt="" className="max-h-full max-w-full rounded-lg object-contain" draggable={false} />
        </div>
      )}
    </div>;
}

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Clock3,
  Headset,
  HelpCircle,
  ImagePlus,
  Loader2,
  Mail,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { Card, CardHeader, EmptyState, Skeleton } from '../components/ui/Card';
import { apiClient, extractData, extractMessage, resolveAvatarUrl } from '../lib/api';
import { useI18n } from '../store/language';

interface ServiceChatInfo {
  agentName: string;
  agentAvatar: string | null;
  greeting: string;
  guideQuestions: string[];
}

interface ServiceChatMessage {
  id: number;
  userId: number;
  sender: 'user' | 'agent';
  msgType: 'text' | 'image';
  content: string;
  imageUrl: string | null;
  agentName: string | null;
  createTime: string;
}

/** 轮询间隔（ms）：与后台客服工作台保持联动 */
const POLL_INTERVAL = 5000;

/** 图片发送大小上限（与后台 /upload 限制一致） */
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

/** 后端兜底招呼语（作为 i18n key 翻译） */
const DEFAULT_GREETING = '您好，我是您的专属客服，有任何问题都可以随时联系我。';

const FIELD_STYLE = {
  borderColor: 'var(--border-subtle)',
  background: 'var(--bg-panel-2)',
  color: 'var(--text-primary)',
};

const FALLBACK_INFO: ServiceChatInfo = {
  agentName: 'VIP专属客服',
  agentAvatar: null,
  greeting: DEFAULT_GREETING,
  guideQuestions: ['如何入金？', '如何提现？', '交易手续费是多少？'],
};

const FAQ_ITEMS: Array<{ question: string; answer: string }> = [
  {
    question: '入金多久可以到账？',
    answer:
      '到账时间取决于支付方式，通常为 10 分钟至 2 小时。如遇银行审核或链上拥堵可能有所延迟，超时未到账请联系在线客服。',
  },
  {
    question: '出金审核需要多久？',
    answer:
      '出金申请提交后一般在 1 个工作日内完成审核，审核通过后按所选通道到账。首次出金需先完成实名认证。',
  },
  {
    question: '开户需要准备哪些资料？',
    answer: '请准备本人有效身份证件、常用手机号与邮箱，并按页面提示完成个人信息、风险评估与身份验证。',
  },
  {
    question: '交易时间是什么时候？',
    answer: '外汇与加密货币通常支持 7×24 小时交易；指数、商品与股票的具体时段以交易页面显示为准。',
  },
  {
    question: '如何保障账户安全？',
    answer:
      '请勿向任何人透露登录密码与验证码，定期更换密码，并核对收款账户信息。平台不会要求您向私人账户转账。',
  },
];

function normalizeInfo(data: ServiceChatInfo | null): ServiceChatInfo | null {
  if (!data) return null;
  const questions = Array.isArray(data.guideQuestions)
    ? data.guideQuestions.filter((item) => typeof item === 'string' && item.trim())
    : [];
  return {
    agentName: String(data.agentName || FALLBACK_INFO.agentName),
    agentAvatar: data.agentAvatar || null,
    greeting: String(data.greeting || FALLBACK_INFO.greeting),
    guideQuestions: questions.length ? questions : FALLBACK_INFO.guideQuestions,
  };
}

function sortMessages(list: ServiceChatMessage[]): ServiceChatMessage[] {
  return [...list].sort(
    (a, b) => new Date(a.createTime).getTime() - new Date(b.createTime).getTime() || a.id - b.id,
  );
}

function mergeMessages(prev: ServiceChatMessage[], incoming: ServiceChatMessage[]): ServiceChatMessage[] {
  const map = new Map<number, ServiceChatMessage>();
  prev.forEach((item) => map.set(item.id, item));
  incoming.forEach((item) => map.set(item.id, item));
  return sortMessages([...map.values()]);
}

function formatMessageTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return sameDay ? time : `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${time}`;
}

export default function SupportPage() {
  const { t, language } = useI18n();
  const [info, setInfo] = useState<ServiceChatInfo | null>(null);
  const [messages, setMessages] = useState<ServiceChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [sendError, setSendError] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [imageError, setImageError] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastIdRef = useRef(0);
  const pollingRef = useRef(false);
  const hasMessagesRef = useRef(false);

  useEffect(() => {
    hasMessagesRef.current = messages.length > 0;
  }, [messages]);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      const el = listRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }, []);

  // 初始加载 / 刷新：客服信息 + 全量聊天记录（拉取即已读）
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    setSendError('');
    (async () => {
      const [infoResult, messageResult] = await Promise.allSettled([
        apiClient.get(`/api/service/chat/info?lang=${encodeURIComponent(language)}`),
        apiClient.get('/api/service/chat/messages'),
      ]);
      if (cancelled) return;
      if (infoResult.status === 'fulfilled') {
        setInfo(normalizeInfo(extractData<ServiceChatInfo>(infoResult.value)) ?? FALLBACK_INFO);
      } else {
        setInfo((prev) => prev ?? FALLBACK_INFO);
      }
      if (messageResult.status === 'fulfilled') {
        const data = extractData<ServiceChatMessage[]>(messageResult.value);
        const list = sortMessages(Array.isArray(data) ? data : []);
        lastIdRef.current = list.length ? list[list.length - 1].id : 0;
        setMessages(list);
        setSyncError(false);
      } else if (hasMessagesRef.current) {
        setSyncError(true);
      } else {
        setLoadError(true);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [language, reloadKey]);

  // 轮询增量消息（5s）；失败静默重试，仅显示轻提示
  useEffect(() => {
    if (loadError) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      if (pollingRef.current) return;
      pollingRef.current = true;
      void (async () => {
        try {
          const afterId = lastIdRef.current;
          const response = await apiClient.get(
            `/api/service/chat/messages${afterId > 0 ? `?afterId=${afterId}` : ''}`,
          );
          const data = extractData<ServiceChatMessage[]>(response);
          const list = Array.isArray(data) ? data : [];
          if (cancelled) return;
          if (list.length) {
            lastIdRef.current = Math.max(lastIdRef.current, ...list.map((item) => item.id));
            setMessages((prev) => mergeMessages(prev, list));
          }
          setSyncError(false);
        } catch {
          if (!cancelled) setSyncError(true);
        } finally {
          pollingRef.current = false;
        }
      })();
    }, POLL_INTERVAL);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [loadError, reloadKey]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const appendMessage = useCallback((message: ServiceChatMessage) => {
    lastIdRef.current = Math.max(lastIdRef.current, message.id);
    setMessages((prev) => mergeMessages(prev, [message]));
  }, []);

  const handleSend = async () => {
    const content = input.trim();
    if (!content || sending || loadError) return;
    setSending(true);
    setSendError('');
    try {
      const response = await apiClient.post('/api/service/chat/send', { msgType: 'text', content });
      const created = extractData<ServiceChatMessage>(response);
      if (!created) throw new Error('empty response');
      setInput('');
      appendMessage(created);
      inputRef.current?.focus();
    } catch (error) {
      setSendError(
        extractMessage(
          (error as { response?: { data?: unknown } }).response?.data,
          t('消息发送失败，请重试'),
        ),
      );
    } finally {
      setSending(false);
    }
  };

  /** 发送图片：先上传到 /upload 取回 /uploads/... 路径，再以图片消息发出 */
  const handleImageFile = useCallback(
    async (file?: File | null) => {
      if (!file || uploading || sending || loadError) return;
      if (!file.type.startsWith('image/')) {
        setImageError(t('请选择图片文件'));
        return;
      }
      if (file.size > MAX_IMAGE_SIZE) {
        setImageError(t('图片大小不能超过 5MB'));
        return;
      }
      setUploading(true);
      setImageError('');
      setSendError('');
      try {
        const form = new FormData();
        form.append('file', file);
        const uploaded = await apiClient.post('/upload', form, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        const url = extractData<{ url?: string }>(uploaded)?.url;
        if (!url) throw new Error('upload failed');
        const response = await apiClient.post('/api/service/chat/send', { msgType: 'image', imageUrl: url });
        const created = extractData<ServiceChatMessage>(response);
        if (!created) throw new Error('empty response');
        appendMessage(created);
      } catch (error) {
        setImageError(
          extractMessage(
            (error as { response?: { data?: unknown } }).response?.data,
            t('图片发送失败，请重试'),
          ),
        );
      } finally {
        setUploading(false);
      }
    },
    [appendMessage, loadError, sending, t, uploading],
  );

  // 支持直接粘贴截图（Cmd/Ctrl + V）发送
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.files ?? []).find((item) => item.type.startsWith('image/'));
      if (!file) return;
      event.preventDefault();
      void handleImageFile(file);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [handleImageFile]);

  // 图片预览：Esc 关闭
  useEffect(() => {
    if (!previewUrl) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewUrl(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewUrl]);

  const handleGuideClick = (question: string) => {
    setInput(t(question));
    inputRef.current?.focus();
  };

  const agentName = info?.agentName || t('VIP专属客服');
  const agentAvatar = resolveAvatarUrl(info?.agentAvatar);
  const greeting =
    info?.greeting && info.greeting !== DEFAULT_GREETING ? info.greeting : t(DEFAULT_GREETING);
  const guideQuestions = info?.guideQuestions ?? FALLBACK_INFO.guideQuestions;
  const firstLoading = loading && messages.length === 0 && !loadError;

  return (
    <div className="mx-auto w-full max-w-[1560px] space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">{t('在线客服')}</h1>
          <p className="mt-1 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>
            {t('7×24 小时在线，交易与账户问题随时联系我们')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11.5px]"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--bg-panel-2)',
              color: 'var(--text-secondary)',
            }}
          >
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ background: loading ? 'var(--text-tertiary)' : 'var(--up)' }}
            />
            {loading ? t('连接中…') : `${t('在线')} · ${t('7×24 小时')}`}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* 聊天区 */}
        <Card className="flex flex-col p-5 xl:col-span-8">
          {syncError ? (
            <p
              className="mb-3 rounded-lg px-3 py-2 text-[11.5px]"
              style={{ background: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b' }}
            >
              {t('消息同步暂时中断，正在自动重试')}
            </p>
          ) : null}

          {/* 客服信息条 */}
          <div
            className="flex items-start gap-3 rounded-2xl border p-3.5"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
          >
            {agentAvatar ? (
              <img src={agentAvatar} alt={agentName} className="h-11 w-11 shrink-0 rounded-full object-cover" />
            ) : (
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white"
                style={{ backgroundImage: 'linear-gradient(135deg, var(--brand-from), var(--brand-to))' }}
              >
                <Headset size={18} />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate text-[14px] font-semibold">{agentName}</p>
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: 'var(--up)' }} />
                <span className="shrink-0 text-[11px]" style={{ color: 'var(--up)' }}>
                  {t('在线')}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-[11.5px] leading-4" style={{ color: 'var(--text-secondary)' }}>
                {greeting}
              </p>
            </div>
          </div>

          {/* 指南问题 */}
          {guideQuestions.length ? (
            <div className="mt-3">
              <p className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                {t('您可能想了解')}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {guideQuestions.map((question) => (
                  <button
                    key={question}
                    type="button"
                    onClick={() => handleGuideClick(question)}
                    className="rounded-full border px-3 py-1.5 text-[11.5px] transition-colors"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      background: 'var(--bg-panel-2)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {t(question)}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* 消息列表 */}
          <div
            ref={listRef}
            className="mt-3 h-[420px] overflow-y-auto rounded-2xl border p-4"
            style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-base)' }}
          >
            {firstLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-[70%]" />
                <Skeleton className="ms-auto h-14 w-[55%]" />
                <Skeleton className="h-16 w-[62%]" />
                <Skeleton className="ms-auto h-12 w-[42%]" />
              </div>
            ) : loadError ? (
              <div className="flex h-full flex-col items-center justify-center gap-3">
                <EmptyState title={t('客服服务暂时不可用')} hint={t('请检查网络连接后重试')} />
                <button
                  type="button"
                  onClick={() => setReloadKey((value) => value + 1)}
                  className="btn-primary h-9 px-4 text-[12.5px]"
                >
                  {t('重新加载')}
                </button>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
                <p
                  className="max-w-[440px] rounded-2xl rounded-tl-md px-4 py-3 text-[13px] leading-relaxed"
                  style={{ background: 'var(--bg-panel-2)', color: 'var(--text-primary)' }}
                >
                  {greeting}
                </p>
                <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                  {t('暂无历史消息，发送您的问题即可开始咨询')}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((message) => {
                  const fromAgent = message.sender === 'agent';
                  const imageSrc = message.msgType === 'image' ? resolveAvatarUrl(message.imageUrl) : null;
                  return (
                    <div
                      key={message.id}
                      className={`flex flex-col ${fromAgent ? 'items-start' : 'items-end'}`}
                    >
                      {imageSrc ? (
                        <button
                          type="button"
                          onClick={() => setPreviewUrl(imageSrc)}
                          className="max-w-[78%] overflow-hidden rounded-2xl border transition-opacity hover:opacity-90"
                          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
                          title={t('点击查看大图')}
                        >
                          <img
                            src={imageSrc}
                            alt={t('图片')}
                            loading="lazy"
                            className="max-h-[240px] w-auto max-w-full object-contain"
                          />
                        </button>
                      ) : (
                        <div
                          className={`max-w-[78%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                            fromAgent ? 'rounded-tl-md' : 'rounded-tr-md'
                          }`}
                          style={
                            fromAgent
                              ? { background: 'var(--bg-panel-2)', color: 'var(--text-primary)' }
                              : {
                                  backgroundImage:
                                    'linear-gradient(135deg, var(--brand-from), var(--brand-to))',
                                  color: '#ffffff',
                                }
                          }
                        >
                          {message.content}
                        </div>
                      )}
                      <span className="mt-1 text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                        {formatMessageTime(message.createTime)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 输入区 */}
          {!loadError ? (
            <div className="mt-3">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  void handleImageFile(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading || sending || firstLoading}
                  className="btn-ghost flex h-10 w-10 shrink-0 items-center justify-center"
                  title={t('发送图片或截图')}
                  aria-label={t('发送图片或截图')}
                >
                  {uploading ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}
                </button>
                <textarea
                  ref={inputRef}
                  value={input}
                  rows={2}
                  maxLength={1000}
                  disabled={firstLoading}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={t('请输入您的问题…')}
                  className="min-h-[64px] w-full min-w-0 flex-1 resize-none rounded-xl border px-3 py-2.5 text-[12.5px] leading-5 outline-none disabled:opacity-60"
                  style={FIELD_STYLE}
                />
                <button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={!input.trim() || sending || firstLoading}
                  className="btn-primary flex h-10 shrink-0 items-center gap-1.5 px-4 text-[12.5px]"
                >
                  <Send size={14} />
                  {sending ? t('发送中…') : t('发送')}
                </button>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                  {t('Enter 发送 · Shift + Enter 换行 · 支持粘贴截图')}
                </span>
                <span className="tabular text-[10.5px]" style={{ color: 'var(--text-tertiary)' }}>
                  {input.length}/1000
                </span>
              </div>
              {sendError ? (
                <p className="mt-1.5 text-[11px] leading-4" style={{ color: 'var(--down)' }}>
                  {sendError}
                </p>
              ) : null}
              {imageError ? (
                <p className="mt-1.5 text-[11px] leading-4" style={{ color: 'var(--down)' }}>
                  {imageError}
                </p>
              ) : null}
            </div>
          ) : null}
        </Card>

        {/* 右栏：常见问题 + 其他联系方式 */}
        <div className="space-y-4 xl:col-span-4">
          <Card className="p-5">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <HelpCircle size={16} style={{ color: 'var(--brand-to)' }} />
                  {t('常见问题')}
                </span>
              }
              subtitle={t('快速了解出入金、开户与账户安全')}
            />
            <div className="mt-2">
              {FAQ_ITEMS.map((item, index) => {
                const expanded = openFaq === index;
                return (
                  <div key={item.question} className="border-b last:border-0" style={{ borderColor: 'var(--border-subtle)' }}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(expanded ? null : index)}
                      className="flex w-full items-center justify-between gap-3 py-3 text-start"
                      aria-expanded={expanded}
                    >
                      <span className="text-[12.5px] font-medium">{t(item.question)}</span>
                      <ChevronDown
                        size={14}
                        className="shrink-0 transition-transform"
                        style={{
                          color: 'var(--text-tertiary)',
                          transform: expanded ? 'rotate(180deg)' : 'none',
                        }}
                      />
                    </button>
                    {expanded ? (
                      <p className="pb-3 pe-5 text-[11.5px] leading-5" style={{ color: 'var(--text-secondary)' }}>
                        {t(item.answer)}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="p-5">
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Mail size={16} style={{ color: 'var(--brand-to)' }} />
                  {t('其他联系方式')}
                </span>
              }
            />
            <div className="mt-3">
              <div
                className="flex items-center justify-between gap-3 border-b py-2.5 text-[12px]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <span style={{ color: 'var(--text-tertiary)' }}>{t('客服邮箱')}</span>
                <a
                  href="mailto:support@jpmtrading.com"
                  className="truncate"
                  style={{ color: 'var(--brand-to)' }}
                >
                  support@jpmtrading.com
                </a>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5 text-[12px]">
                <span className="flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
                  <Clock3 size={12} />
                  {t('服务时间')}
                </span>
                <span style={{ color: 'var(--text-primary)' }}>{t('7×24 小时全天候在线')}</span>
              </div>
            </div>
            <div
              className="mt-3 rounded-xl border p-3"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-panel-2)' }}
            >
              <p className="flex items-center gap-1.5 text-[11.5px] font-medium" style={{ color: '#f59e0b' }}>
                <ShieldAlert size={13} />
                {t('风险提示')}
              </p>
              <p className="mt-1.5 text-[10.5px] leading-4.5" style={{ color: 'var(--text-tertiary)' }}>
                {t(
                  '交易存在风险，请根据自身风险承受能力谨慎决策。客服不会以任何理由索取验证码、密码或要求您向私人账户转账。',
                )}
              </p>
            </div>
          </Card>
        </div>
      </div>
      {/* 图片大图预览 */}
      {previewUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-6"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewUrl(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewUrl(null)}
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/12 text-white transition-colors hover:bg-white/20"
            aria-label={t('关闭')}
          >
            <X size={17} />
          </button>
          <img
            src={previewUrl}
            alt={t('图片')}
            className="max-h-full max-w-full rounded-xl object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      ) : null}
    </div>
  );
}

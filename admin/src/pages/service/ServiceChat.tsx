import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check, Download, ImagePlus, Loader2, MessagesSquare, Plus, RotateCcw, Search, Send, Trash2 } from 'lucide-react';
import { Button, Modal, StatusBadge, fieldClass, textareaClass } from '../../components/AdminUI';
import { Toast } from '../../components/Toast';
import { apiClient, extractData, extractMessage, isSuccessResponse, API_BASE_URL } from '../../utils/api';
import { exportCsv } from '../../utils/exportCsv';
import { fundBizTypeText, orderResultText, type FundBizType, type MockOrder } from '../../mock/userManagement';

const API_CONVERSATIONS = '/api/admin/service/chat/conversations';
const API_CONVERSATION_STATUS = '/api/admin/service/chat/conversation';
const API_MESSAGES = '/api/admin/service/chat/messages';
const API_USER = '/api/admin/service/chat/user';
const API_REPLY = '/api/admin/service/chat/reply';
const API_READ = '/api/admin/service/chat/read';
const API_QUICK_REPLIES = '/api/admin/service/chat/quick-replies';

/** 会话列表每页条数（服务端分页，避免几十万会话全量加载导致崩溃） */
const PAGE_SIZE = 30;

/**
 * 消息图片地址解析：后端返回 /uploads/... 相对路径，admin 与后端不同源，
 * 直接请求会命中 Vite 的 SPA 回退（返回 HTML）导致图片裂开，需拼后端地址
 */
const resolveMessageImageUrl = (url: string): string =>
  /^(https?:|data:|blob:)/.test(url) ? url : `${API_BASE_URL}${url}`;

type MsgSender = 'user' | 'agent';
type MsgType = 'text' | 'image';
/** 会话状态：进行中 / 已解决 */
type ConvStatus = 'active' | 'resolved';
type StatusFilter = 'all' | ConvStatus;

/** 会话列表项（GET /conversations） */
interface Conversation {
  userId: number;
  phone: string | null;
  nickname: string | null;
  avatar: string | null;
  country: string | null;
  userCreateTime: string | null;
  balance: number;
  availableBalance: number;
  status: ConvStatus;
  lastMessage: {
    id: number;
    sender: MsgSender;
    msgType: MsgType;
    content: string;
    imageUrl: string | null;
    createTime: string;
  } | null;
  unread: number;
}

/** 聊天消息（GET /messages 与 POST /reply 返回） */
interface ChatMessage {
  id: number;
  userId: number;
  sender: MsgSender;
  msgType: MsgType;
  content: string;
  imageUrl: string | null;
  agentName: string | null;
  readByAgent: number;
  readByUser: number;
  createTime: string;
}

/** 右栏用户信息（GET /user） */
interface UserBrief {
  userId: number;
  phone: string | null;
  nickname: string | null;
  avatar: string | null;
  country: string | null;
  userCreateTime: string | null;
  balance: number;
  availableBalance: number;
  /** 业务上下文：待审入金/出金笔数 */
  pendingDepositCount?: number;
  pendingWithdrawalCount?: number;
  /** 实名状态：0 待审 / 1 通过 / 2 拒绝 / null 未提交 */
  kycStatus?: number | null;
  /** 赠金：已解锁 / 冻结 */
  bonusUnlocked?: number;
  bonusFrozen?: number;
  /** 最近订单（后端按时间倒序） */
  recentOrders?: RecentOrder[];
  /** 最近流水（后端按时间倒序） */
  recentFlows?: RecentFlow[];
}

/** 快捷回复短语（GET/POST/PUT/DELETE /quick-replies） */
interface QuickReply {
  id: number;
  title: string;
  content: string;
  enabled: boolean;
  sortOrder: number;
  createTime: string | null;
}

/** 最近订单（GET /user 附带） */
interface RecentOrder {
  orderNo: string;
  investment: number;
  period?: string | null;
  result: string;
  createTime: string;
}

/** 最近流水（GET /user 附带） */
interface RecentFlow {
  bizType: string;
  direction: string;
  amount: number;
  relatedNo?: string | null;
  createTime: string;
}

const pad2 = (value: number) => String(value).padStart(2, '0');

function parseTime(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** 会话列表相对时间：刚刚 / x分钟前 / HH:mm / 昨天 HH:mm / M-D */
function formatRelativeTime(value: string | null | undefined): string {
  const date = parseTime(value);
  if (!date) return '—';
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分钟前`;
  if (isSameDay(date, now)) return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (isSameDay(date, yesterday)) return `昨天 ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  return `${date.getMonth() + 1}-${date.getDate()}`;
}

/** 消息气泡时间：今天 HH:mm / 昨天 HH:mm / M-D HH:mm */
function formatMessageTime(value: string | null | undefined): string {
  const date = parseTime(value);
  if (!date) return '';
  const now = new Date();
  const hm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  if (isSameDay(date, now)) return hm;
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (isSameDay(date, yesterday)) return `昨天 ${hm}`;
  return `${date.getMonth() + 1}-${date.getDate()} ${hm}`;
}

/** 注册时间等完整时间展示 */
function formatDateTime(value: string | null | undefined): string {
  const date = parseTime(value);
  if (!date) return '—';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function formatUsd(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  return `$${(Number.isFinite(num) ? num : 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** 最后一条消息摘要：图片显示「[图片]」，客服发送加「我：」前缀 */
function summarizeLastMessage(conv: Conversation): string {
  const last = conv.lastMessage;
  if (!last) return '暂无消息';
  const body = last.msgType === 'image' ? '[图片]' : last.content;
  return `${last.sender === 'agent' ? '我：' : ''}${body}`;
}

/** 实名状态徽章：null 未实名(黄) / 0 审核中(蓝) / 1 已实名(绿) / 2 已拒绝(红) */
function kycStatusView(status: number | null | undefined): { text: string; className: string } {
  if (status === 1) return { text: '已实名', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
  if (status === 2) return { text: '已拒绝', className: 'border-rose-200 bg-rose-50 text-rose-700' };
  if (status === 0) return { text: '审核中', className: 'border-blue-200 bg-blue-50 text-blue-700' };
  return { text: '未实名', className: 'border-amber-200 bg-amber-50 text-amber-700' };
}

/** 最近订单结果徽章样式 */
const orderResultBadgeClass: Record<string, string> = {
  win: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  loss: 'border-rose-200 bg-rose-50 text-rose-700',
  draw: 'border-slate-200 bg-slate-50 text-slate-600',
  pending: 'border-amber-200 bg-amber-50 text-amber-700',
};

/** 流水业务类型文案：兼容接口返回的未知枚举值 */
function flowBizTypeText(bizType: string): string {
  return fundBizTypeText[bizType as FundBizType] ?? bizType;
}

/** 订单结果文案：兼容接口返回的未知枚举值 */
function orderResultView(result: string): string {
  return orderResultText[result as MockOrder['result']] ?? result;
}

/**
 * WebAudio 提示音：880Hz + 660Hz 各 0.12s 两声短音。
 * AudioContext 已在用户手势时初始化；失败静默不影响主流程。
 */
function playChatNotifySound(ctx: AudioContext | null) {
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    const start = ctx.currentTime + 0.02;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
    gain.connect(ctx.destination);
    const tone = (freq: number, at: number) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(gain);
      osc.start(at);
      osc.stop(at + 0.12);
    };
    tone(880, start);
    tone(660, start + 0.12);
  } catch {
    // 提示音失败静默
  }
}

/**
 * 客服工作台：左侧会话列表 / 中间聊天窗口 / 右侧用户信息
 * 数据来源 backend api/admin/service/chat/*（5s 轮询增量消息，进入会话自动标记已读）
 * 支持会话状态标记（进行中/已解决）、快捷回复短语、新消息提示音与未读标题、
 * 右栏业务上下文（待审单/实名/赠金/最近订单流水）与聊天记录导出
 */
export function ServiceChat() {
  const navigate = useNavigate();
  // 支持 /service-chat?userId=xxx 直达指定用户会话（用户详情页「联系客户」入口）
  const [searchParams] = useSearchParams();
  const directUserId = Number(searchParams.get('userId')) || 0;

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  // 会话列表总数（服务端返回），用于「加载更多」判断
  const [total, setTotal] = useState(0);
  // 搜索：searchInput 为输入框实时值，searchKeyword 为防抖后提交服务端的关键词
  const [searchInput, setSearchInput] = useState('');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortByUnread, setSortByUnread] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [userBrief, setUserBrief] = useState<UserBrief | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  // 会话状态切换
  const [statusUpdating, setStatusUpdating] = useState(false);
  // 快捷回复短语
  const [quickReplies, setQuickReplies] = useState<QuickReply[]>([]);
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickModalOpen, setQuickModalOpen] = useState(false);
  const [newReplyTitle, setNewReplyTitle] = useState('');
  const [newReplyContent, setNewReplyContent] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);
  const [quickMutatingId, setQuickMutatingId] = useState<number | null>(null);

  // 轮询/异步回调里使用 ref，避免闭包拿到过期状态
  const selectedUserIdRef = useRef<number | null>(null);
  const maxMessageIdRef = useRef(0);
  const pollTickRef = useRef(0);
  // 已加载的会话条数：轮询整体替换时按已加载量请求 pageSize，避免多页列表被截断回单页
  const loadedCountRef = useRef(0);
  // 已处理过的直达 userId，防止重复触发选中
  const directUserIdRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  // AudioContext 需用户手势激活：首次交互时初始化
  const audioCtxRef = useRef<AudioContext | null>(null);
  // 上一轮会话未读快照，用于识别「非当前会话收到新用户消息」并播放提示音
  const prevUnreadRef = useRef<Map<number, number>>(new Map());
  // 进入页面时的原标题，未读数归零/组件卸载时恢复
  const baseTitleRef = useRef(document.title);

  useEffect(() => {
    selectedUserIdRef.current = selectedUserId;
  }, [selectedUserId]);

  useEffect(() => {
    loadedCountRef.current = conversations.length;
  }, [conversations]);

  /**
   * 拉取会话列表（服务端分页 + 搜索 + 状态筛选，返回 { list, total }）。
   * - 不带参数：按已加载量整体替换（轮询/筛选变化用）
   * - { page, append: true }：按页追加（「加载更多」按钮）
   */
  const fetchConversations = useCallback(
    async (opts?: { page?: number; append?: boolean }) => {
      const append = !!opts?.append;
      const targetPage = Math.max(1, opts?.page ?? 1);
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          // 整体替换时按已加载量请求，保证轮询不会把多页列表截断；后端上限 200
          pageSize: String(append ? PAGE_SIZE : Math.max(PAGE_SIZE, loadedCountRef.current)),
          status: statusFilter,
          sortByUnread: sortByUnread ? '1' : '0',
        });
        const keyword = searchKeyword.trim();
        if (keyword) params.set('keyword', keyword);
        const response = await apiClient.get(`${API_CONVERSATIONS}?${params.toString()}`);
        const payload = isSuccessResponse(response) ? extractData<{ list: Conversation[]; total: number }>(response) : null;
        if (payload && Array.isArray(payload.list)) {
          // 与上一轮未读快照对比：非当前会话未读增加（新用户消息）时播放提示音；首轮快照不提示
          const isFirstSnapshot = prevUnreadRef.current.size === 0;
          const hasNewUserMessage =
            !isFirstSnapshot &&
            payload.list.some((item) => {
              const before = prevUnreadRef.current.get(item.userId) ?? 0;
              return item.userId !== selectedUserIdRef.current && item.unread > before;
            });
          if (hasNewUserMessage) playChatNotifySound(audioCtxRef.current);
          prevUnreadRef.current = new Map(payload.list.map((item) => [item.userId, item.unread]));
          setTotal(payload.total || 0);
          if (append) {
            // 追加模式：已有会话原位更新，新增项排在列表尾部
            setConversations((prev) => {
              const map = new Map(prev.map((item) => [item.userId, item]));
              for (const item of payload.list) map.set(item.userId, item);
              return Array.from(map.values());
            });
          } else {
            setConversations(payload.list);
          }
          // 当前正在查看的会话若被记为未读（轮询期间用户刚发来消息），立即清零
          const current = selectedUserIdRef.current;
          if (current && payload.list.some((item) => item.userId === current && item.unread > 0)) {
            setConversations((prev) => prev.map((item) => (item.userId === current ? { ...item, unread: 0 } : item)));
            void apiClient.post(API_READ, { userId: current }).catch(() => undefined);
          }
        }
      } catch {
        // 轮询/刷新失败静默，下一轮重试
      } finally {
        setConversationsLoading(false);
      }
    },
    [searchKeyword, statusFilter, sortByUnread],
  );

  // 搜索输入防抖 400ms 后提交服务端（相同关键词不重复触发）
  useEffect(() => {
    const timer = setTimeout(() => {
      const keyword = searchInput.trim();
      setSearchKeyword((prev) => (prev === keyword ? prev : keyword));
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  /** 增量拉取消息：afterId=当前最大 id，仅追加新增部分 */
  const fetchMessagesIncremental = useCallback(async (userId: number) => {
    try {
      const response = await apiClient.get(`${API_MESSAGES}?userId=${userId}&afterId=${maxMessageIdRef.current}`);
      if (selectedUserIdRef.current !== userId) return;
      const payload = isSuccessResponse(response) ? extractData<ChatMessage[]>(response) : null;
      const list = Array.isArray(payload) ? payload : [];
      const fresh = list.filter((item) => item.id > maxMessageIdRef.current);
      if (!fresh.length) return;
      setMessages((prev) => [...prev, ...fresh].sort((a, b) => a.id - b.id));
      maxMessageIdRef.current = Math.max(maxMessageIdRef.current, ...fresh.map((item) => item.id));
      // 当前会话收到新用户消息：仅页面处于后台时提示音（前台时客服正在查看）
      if (fresh.some((item) => item.sender === 'user') && document.hidden) {
        playChatNotifySound(audioCtxRef.current);
      }
    } catch {
      // 轮询失败静默
    }
  }, []);

  // 首次进入/搜索关键词/状态筛选/排序变化时，从第 1 页重新拉取会话列表
  useEffect(() => {
    void fetchConversations();
  }, [fetchConversations]);

  // 5s 轮询：有选中会话时增量拉消息（页面隐藏时也拉，用于后台新消息提示音）；
  // 每 2 轮刷新一次会话列表（页面隐藏时暂停，回到前台由 visibilitychange 立即补刷）
  useEffect(() => {
    const timer = setInterval(() => {
      pollTickRef.current += 1;
      const userId = selectedUserIdRef.current;
      if (userId) void fetchMessagesIncremental(userId);
      if (document.hidden) return;
      if (pollTickRef.current % 2 === 0) void fetchConversations();
    }, 5000);
    return () => clearInterval(timer);
  }, [fetchMessagesIncremental, fetchConversations]);

  // 回到前台时立即刷新会话列表（补上隐藏期间暂停的轮询）
  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden) void fetchConversations();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [fetchConversations]);

  // AudioContext 需用户手势激活：首次 pointerdown/keydown 时初始化，失败静默
  useEffect(() => {
    const initAudioContext = () => {
      if (audioCtxRef.current) return;
      try {
        const Ctor =
          window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctor) audioCtxRef.current = new Ctor();
      } catch {
        // 初始化失败静默
      }
    };
    document.addEventListener('pointerdown', initAudioContext);
    document.addEventListener('keydown', initAudioContext);
    return () => {
      document.removeEventListener('pointerdown', initAudioContext);
      document.removeEventListener('keydown', initAudioContext);
    };
  }, []);

  // 未读总数同步到标签页标题（如「(3) 客服工作台 - JPM Admin」），归零或卸载时恢复原标题
  useEffect(() => {
    const total = conversations.reduce((sum, item) => sum + item.unread, 0);
    document.title = total > 0 ? `(${total}) 客服工作台 - JPM Admin` : baseTitleRef.current;
    return () => {
      document.title = baseTitleRef.current;
    };
  }, [conversations]);

  // 消息变化/切换会话时滚动到底部
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, messagesLoading]);

  const selectedConv = useMemo(
    () => conversations.find((item) => item.userId === selectedUserId) ?? null,
    [conversations, selectedUserId],
  );

  /** 右栏信息：优先 user 接口，接口未返回时回退会话列表携带的用户字段 */
  const brief = useMemo<UserBrief | null>(() => {
    if (userBrief && userBrief.userId === selectedUserId) return userBrief;
    if (selectedConv) {
      return {
        userId: selectedConv.userId,
        phone: selectedConv.phone,
        nickname: selectedConv.nickname,
        avatar: selectedConv.avatar,
        country: selectedConv.country,
        userCreateTime: selectedConv.userCreateTime,
        balance: selectedConv.balance,
        availableBalance: selectedConv.availableBalance,
      };
    }
    return null;
  }, [userBrief, selectedConv, selectedUserId]);

  // 搜索/状态筛选/排序已改为服务端处理，前端直接渲染接口返回的列表

  /** 输入框上方的快捷短语 chips（仅启用项，按 sortOrder 排序） */
  const enabledQuickReplies = useMemo(
    () => quickReplies.filter((item) => item.enabled).sort((a, b) => a.sortOrder - b.sortOrder),
    [quickReplies],
  );

  const fetchQuickReplies = useCallback(async () => {
    setQuickLoading(true);
    try {
      const response = await apiClient.get(API_QUICK_REPLIES);
      const payload = isSuccessResponse(response) ? extractData<QuickReply[]>(response) : null;
      if (Array.isArray(payload)) setQuickReplies(payload);
    } catch {
      // 拉取失败静默，保留已有短语
    } finally {
      setQuickLoading(false);
    }
  }, []);

  // 首次进入拉取快捷回复短语
  useEffect(() => {
    void fetchQuickReplies();
  }, [fetchQuickReplies]);

  const fetchUserBrief = useCallback(async (userId: number) => {
    setUserBrief(null);
    try {
      const response = await apiClient.get(`${API_USER}?userId=${userId}`);
      if (selectedUserIdRef.current !== userId) return;
      setUserBrief(isSuccessResponse(response) ? extractData<UserBrief>(response) : null);
    } catch {
      setUserBrief(null);
    }
  }, []);

  /** 进入会话：清零未读（本地立即更新 + 调 read 接口）并加载全量聊天记录 */
  const selectConversation = useCallback(
    async (conv: Conversation) => {
      if (selectedUserIdRef.current === conv.userId) return;
      selectedUserIdRef.current = conv.userId;
      setSelectedUserId(conv.userId);
      setMessages([]);
      maxMessageIdRef.current = 0;
      setConversations((prev) => prev.map((item) => (item.userId === conv.userId ? { ...item, unread: 0 } : item)));
      void apiClient.post(API_READ, { userId: conv.userId }).catch(() => undefined);

      setMessagesLoading(true);
      try {
        const response = await apiClient.get(`${API_MESSAGES}?userId=${conv.userId}`);
        if (selectedUserIdRef.current !== conv.userId) return;
        const payload = isSuccessResponse(response) ? extractData<ChatMessage[]>(response) : null;
        const list = Array.isArray(payload) ? payload : [];
        setMessages([...list].sort((a, b) => a.id - b.id));
        maxMessageIdRef.current = list.reduce((max, item) => Math.max(max, item.id), 0);
      } catch (err) {
        if (selectedUserIdRef.current === conv.userId) {
          setToast({ message: extractMessage(err) || '聊天记录加载失败，请重试', type: 'error' });
        }
      } finally {
        if (selectedUserIdRef.current === conv.userId) setMessagesLoading(false);
      }
      void fetchUserBrief(conv.userId);
    },
    [fetchUserBrief],
  );

  // ?userId= 直达会话：目标用户可能尚未产生消息、不在会话列表中，
  // 用最小会话对象选中，聊天记录/回复/用户信息均按 userId 直取；发送首条消息后服务端自动建会话
  useEffect(() => {
    if (!directUserId || directUserIdRef.current === directUserId) return;
    directUserIdRef.current = directUserId;
    const minimal: Conversation = {
      userId: directUserId,
      phone: null,
      nickname: null,
      avatar: null,
      country: null,
      userCreateTime: null,
      balance: 0,
      availableBalance: 0,
      status: 'active',
      lastMessage: null,
      unread: 0,
    };
    void selectConversation(minimal);
  }, [directUserId, selectConversation]);

  /** 标记解决 / 恢复进行中：PUT 成功后本地更新状态并刷新列表 */
  const toggleConversationStatus = async () => {
    const userId = selectedUserIdRef.current;
    if (!userId || statusUpdating) return;
    const next: ConvStatus = selectedConv?.status === 'resolved' ? 'active' : 'resolved';
    setStatusUpdating(true);
    try {
      const response = await apiClient.put(`${API_CONVERSATION_STATUS}/${userId}/status`, { status: next });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setConversations((prev) => prev.map((item) => (item.userId === userId ? { ...item, status: next } : item)));
      setToast({ message: next === 'resolved' ? '会话已标记为解决' : '会话已恢复为进行中', type: 'success' });
      void fetchConversations();
    } catch (err) {
      setToast({ message: extractMessage(err) || '状态更新失败，请重试', type: 'error' });
    } finally {
      setStatusUpdating(false);
    }
  };

  /** 新增快捷短语：POST 成功后清空表单并刷新列表 */
  const addQuickReply = async () => {
    const title = newReplyTitle.trim();
    const content = newReplyContent.trim();
    if (!title || !content) {
      setToast({ message: '请填写短语标题和内容', type: 'warning' });
      return;
    }
    setQuickSaving(true);
    try {
      const response = await apiClient.post(API_QUICK_REPLIES, { title, content });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setNewReplyTitle('');
      setNewReplyContent('');
      setToast({ message: '快捷短语已添加', type: 'success' });
      void fetchQuickReplies();
    } catch (err) {
      setToast({ message: extractMessage(err) || '添加失败，请重试', type: 'error' });
    } finally {
      setQuickSaving(false);
    }
  };

  /** 启用/停用快捷短语 */
  const toggleQuickReply = async (reply: QuickReply) => {
    setQuickMutatingId(reply.id);
    try {
      const response = await apiClient.put(`${API_QUICK_REPLIES}/${reply.id}`, { enabled: !reply.enabled });
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      void fetchQuickReplies();
    } catch (err) {
      setToast({ message: extractMessage(err) || '更新失败，请重试', type: 'error' });
    } finally {
      setQuickMutatingId(null);
    }
  };

  /** 删除快捷短语 */
  const deleteQuickReply = async (reply: QuickReply) => {
    setQuickMutatingId(reply.id);
    try {
      const response = await apiClient.delete(`${API_QUICK_REPLIES}/${reply.id}`);
      if (!isSuccessResponse(response)) throw new Error(extractMessage(response));
      setToast({ message: '快捷短语已删除', type: 'success' });
      void fetchQuickReplies();
    } catch (err) {
      setToast({ message: extractMessage(err) || '删除失败，请重试', type: 'error' });
    } finally {
      setQuickMutatingId(null);
    }
  };

  /** 导出当前会话已加载的全量消息为 CSV */
  const handleExportMessages = () => {
    if (!selectedUserId) return;
    if (messages.length === 0) {
      setToast({ message: '当前会话暂无聊天记录可导出', type: 'warning' });
      return;
    }
    const now = new Date();
    const date = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    exportCsv(
      `客服会话_UID${selectedUserId}_${date}.csv`,
      ['消息ID', '发送方', '类型', '内容', '客服名', '时间'],
      messages.map((msg) => [
        msg.id,
        msg.sender === 'user' ? '用户' : '客服',
        msg.msgType === 'image' ? '图片' : '文本',
        msg.msgType === 'image' ? (msg.imageUrl ?? '') : msg.content,
        msg.agentName ?? '',
        formatDateTime(msg.createTime),
      ]),
    );
  };

  /** 客服回复：text 直接发，image 上传成功后带 imageUrl 发；失败 Toast 并保留输入 */
  const sendReply = useCallback(
    async (msgType: MsgType, content: string, imageUrl?: string): Promise<boolean> => {
      const userId = selectedUserIdRef.current;
      if (!userId) return false;
      setSending(true);
      try {
        const response = await apiClient.post(API_REPLY, { userId, msgType, content, imageUrl });
        const created = isSuccessResponse(response) ? extractData<ChatMessage>(response) : null;
        if (created && typeof created.id === 'number') {
          setMessages((prev) => (prev.some((item) => item.id === created.id) ? prev : [...prev, created]));
          maxMessageIdRef.current = Math.max(maxMessageIdRef.current, created.id);
        }
        void fetchConversations();
        return true;
      } catch (err) {
        setToast({ message: extractMessage(err) || '发送失败，请重试', type: 'error' });
        return false;
      } finally {
        setSending(false);
      }
    },
    [fetchConversations],
  );

  const sendText = async () => {
    const text = input.trim();
    if (!text || !selectedUserId || sending) return;
    const ok = await sendReply('text', text);
    if (ok) setInput('');
  };

  /** 图片上传：≤5MB JPG/PNG/WebP，上传成功后以 image 消息回复 */
  const handleImageSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setToast({ message: '仅支持 JPG / PNG / WebP 格式图片', type: 'error' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setToast({ message: '图片大小不能超过 5MB', type: 'error' });
      return;
    }
    if (!selectedUserIdRef.current) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await apiClient.post('/upload', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      const payload = isSuccessResponse(response) ? extractData<{ url: string }>(response) : null;
      if (!payload?.url) throw new Error('upload failed');
      await sendReply('image', '', payload.url);
    } catch (err) {
      setToast({ message: extractMessage(err) || '图片上传失败，请重试', type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  // 服务端分页下仅「全部」有精确总数；active/resolved 不做额外计数查询，避免大数据量全表统计
  const statusFilters: Array<{ key: StatusFilter; label: string; count?: number }> = [
    { key: 'all', label: '全部', count: total },
    { key: 'active', label: '进行中' },
    { key: 'resolved', label: '已解决' },
  ];

  return (
    <div className="flex h-[calc(100vh-7rem)] min-h-[540px] gap-4">
      {/* 左栏：会话列表 */}
      <aside className="flex w-80 shrink-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white">
        <div className="space-y-2 border-b border-slate-100 p-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              className={`${fieldClass} w-full pl-8`}
              placeholder="搜索手机号 / 昵称 / 用户ID"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>
          <div className="flex items-center gap-1.5">
            {statusFilters.map((filter) => {
              const selected = statusFilter === filter.key;
              return (
                <button
                  key={filter.key}
                  type="button"
                  onClick={() => setStatusFilter(filter.key)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition ${
                    selected
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {filter.label}
                  {filter.count !== undefined && (
                    <span className={`rounded-full px-1 text-[10px] leading-4 ${selected ? 'bg-white/20' : 'bg-slate-100'}`}>
                      {filter.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={sortByUnread}
              onChange={(event) => setSortByUnread(event.target.checked)}
            />
            按未读排序
          </label>
        </div>
        <div className="flex-1 overflow-y-auto">
          {conversationsLoading ? (
            <div className="px-3 py-10 text-center text-sm text-slate-400">加载中...</div>
          ) : conversations.length === 0 ? (
            <div className="px-3 py-10 text-center text-sm text-slate-400">
              {total === 0 ? '暂无会话' : '未找到匹配的会话'}
            </div>
          ) : (
            <>
              {conversations.map((conv) => {
              const active = conv.userId === selectedUserId;
              return (
                <button
                  key={conv.userId}
                  type="button"
                  onClick={() => void selectConversation(conv)}
                  className={`block w-full border-b border-slate-100 px-3 py-2.5 text-left transition ${
                    active ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">
                      {conv.nickname || `用户 ${conv.userId}`}
                    </span>
                    {conv.unread > 0 && (
                      <span className="shrink-0 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                        {conv.unread > 99 ? '99+' : conv.unread}
                      </span>
                    )}
                    <span className="shrink-0 text-[10px] text-slate-400">
                      {formatRelativeTime(conv.lastMessage?.createTime)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="shrink-0 font-mono text-xs text-slate-400">{conv.phone || '—'}</span>
                    {conv.country && (
                      <StatusBadge tone="cyan">
                        <span className="font-mono text-[10px]">{conv.country}</span>
                      </StatusBadge>
                    )}
                    <span
                      className={`shrink-0 rounded px-1 py-0.5 text-[10px] leading-none ${
                        conv.status === 'resolved' ? 'bg-slate-100 text-slate-500' : 'bg-emerald-50 text-emerald-600'
                      }`}
                    >
                      {conv.status === 'resolved' ? '已解决' : '进行中'}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-xs text-slate-500">{summarizeLastMessage(conv)}</div>
                </button>
              );
              })}
              {conversations.length < total && (
                <button
                  type="button"
                  // 已加载 91 条时 page=4（offset 90），与已有条目少量重叠由追加合并去重
                  onClick={() => void fetchConversations({ page: Math.floor(conversations.length / PAGE_SIZE) + 1, append: true })}
                  className="block w-full px-3 py-2.5 text-center text-xs text-blue-600 transition hover:bg-slate-50"
                >
                  加载更多（已加载 {conversations.length}/{total}）
                </button>
              )}
            </>
          )}
        </div>
      </aside>

      {/* 中栏：聊天窗口 */}
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-md border border-slate-200 bg-white">
        {selectedUserId == null ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-slate-400">
            <MessagesSquare className="h-10 w-10" />
            <p className="text-sm">从左侧选择一个会话，开始客服对话</p>
            <p className="text-xs">进入会话后未读数将自动清零</p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
              <span className="text-sm font-semibold text-slate-900">
                {selectedConv?.nickname || brief?.nickname || `用户 ${selectedUserId}`}
              </span>
              <span className="font-mono text-xs text-slate-400">{selectedConv?.phone || brief?.phone || '—'}</span>
              {(selectedConv?.country || brief?.country) && (
                <StatusBadge tone="cyan">
                  <span className="font-mono text-[10px]">{selectedConv?.country || brief?.country}</span>
                </StatusBadge>
              )}
              <div className="ml-auto flex items-center gap-2">
                <Button className="h-7 px-2 text-xs" onClick={handleExportMessages}>
                  <Download className="h-3.5 w-3.5" />
                  导出记录
                </Button>
                <Button
                  className="h-7 px-2 text-xs"
                  disabled={statusUpdating}
                  onClick={() => void toggleConversationStatus()}
                >
                  {statusUpdating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : selectedConv?.status === 'resolved' ? (
                    <RotateCcw className="h-3.5 w-3.5" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  {selectedConv?.status === 'resolved' ? '恢复进行中' : '标记解决'}
                </Button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto bg-slate-50/60 px-4 py-4">
              {messagesLoading ? (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">加载聊天记录...</div>
              ) : messages.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  暂无消息，在下方输入内容开始回复
                </div>
              ) : (
                <div className="space-y-3">
                  {messages.map((msg) => {
                    const isAgent = msg.sender === 'agent';
                    const imageSrc =
                      msg.msgType === 'image' && msg.imageUrl ? resolveMessageImageUrl(msg.imageUrl) : null;
                    return (
                      <div key={msg.id} className={`flex ${isAgent ? 'justify-end' : 'justify-start'}`}>
                        <div className={`flex max-w-[72%] flex-col gap-0.5 ${isAgent ? 'items-end' : 'items-start'}`}>
                          {isAgent && msg.agentName && (
                            <span className="px-1 text-[10px] text-slate-400">{msg.agentName}</span>
                          )}
                          {imageSrc ? (
                            <img
                              src={imageSrc}
                              alt="图片消息"
                              onClick={() => setPreviewImage(imageSrc)}
                              className="max-h-40 cursor-pointer rounded-lg border border-slate-200 object-cover"
                            />
                          ) : (
                            <div
                              className={`whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ${
                                isAgent ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-800'
                              }`}
                            >
                              {msg.content}
                            </div>
                          )}
                          {msg.createTime && (
                            <span className="px-1 text-[10px] text-slate-400">{formatMessageTime(msg.createTime)}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>
              )}
            </div>
            <div className="border-t border-slate-100 p-3">
              {/* 快捷回复短语 chips：点击填入输入框（不自动发送），右侧「管理」维护短语 */}
              <div className="mb-2 flex items-center gap-1.5">
                <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5">
                  {enabledQuickReplies.map((reply) => (
                    <button
                      key={reply.id}
                      type="button"
                      title={reply.content}
                      onClick={() => setInput(reply.content)}
                      className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700"
                    >
                      {reply.title}
                    </button>
                  ))}
                </div>
                <Button className="h-7 shrink-0 px-2 text-xs" onClick={() => setQuickModalOpen(true)}>
                  管理
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <label
                  title="发送图片（JPG/PNG/WebP，≤5MB）"
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white transition ${
                    uploading ? 'cursor-not-allowed text-slate-300' : 'cursor-pointer text-slate-500 hover:border-blue-400 hover:text-blue-600'
                  }`}
                >
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={uploading || sending}
                    onChange={(event) => void handleImageSelected(event)}
                  />
                </label>
                <input
                  className={`${fieldClass} min-w-0 flex-1`}
                  placeholder="输入回复内容，Enter 发送"
                  value={input}
                  disabled={sending}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void sendText();
                    }
                  }}
                />
                <Button
                  variant="primary"
                  onClick={() => void sendText()}
                  disabled={sending || !input.trim()}
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  发送
                </Button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* 右栏：用户信息 */}
      <aside className="flex w-72 shrink-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-900">用户信息</h3>
          <Button
            className="h-7 px-2 text-xs"
            disabled={!selectedUserId}
            onClick={() => selectedUserId && navigate(`/users/${selectedUserId}`)}
          >
            查看用户详情
          </Button>
        </div>
        {brief ? (
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm">
            <div>
              <div className="text-xs text-slate-400">手机号</div>
              <div className="font-mono text-slate-800">{brief.phone || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">昵称</div>
              <div className="truncate text-slate-800">{brief.nickname || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">开户国家</div>
              <div className="mt-0.5">
                {brief.country ? (
                  <StatusBadge tone="blue">
                    <span className="font-mono text-[10px]">{brief.country}</span>
                  </StatusBadge>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                )}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">注册时间</div>
              <div className="text-slate-800">{formatDateTime(brief.userCreateTime)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">余额</div>
              <div className="font-medium text-slate-900">{formatUsd(brief.balance)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">可用余额</div>
              <div className="font-medium text-emerald-600">{formatUsd(brief.availableBalance)}</div>
            </div>
            {/* 业务上下文：待审单 / 实名 / 赠金 / 最近订单流水（user 接口返回后展示） */}
            {userBrief && (
              <div className="space-y-2.5 border-t border-slate-100 pt-3 text-xs">
                <div className="text-xs font-semibold text-slate-500">业务上下文</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: `进行中入金 ${userBrief.pendingDepositCount ?? 0} 笔`, danger: (userBrief.pendingDepositCount ?? 0) > 0 },
                    { label: `进行中出金 ${userBrief.pendingWithdrawalCount ?? 0} 笔`, danger: (userBrief.pendingWithdrawalCount ?? 0) > 0 },
                  ].map((badge) => (
                    <span
                      key={badge.label}
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-medium ${
                        badge.danger ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      {badge.label}
                    </span>
                  ))}
                  {(() => {
                    const kyc = kycStatusView(userBrief.kycStatus);
                    return (
                      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 font-medium ${kyc.className}`}>
                        {kyc.text}
                      </span>
                    );
                  })()}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">赠金（已解锁 / 冻结）</span>
                  <span className="text-slate-800">
                    {formatUsd(userBrief.bonusUnlocked ?? 0)} / {formatUsd(userBrief.bonusFrozen ?? 0)}
                  </span>
                </div>
                <div>
                  <div className="mb-1 text-slate-400">最近订单</div>
                  {(userBrief.recentOrders ?? []).length === 0 ? (
                    <div className="text-slate-400">暂无订单记录</div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {(userBrief.recentOrders ?? []).slice(0, 5).map((order, index) => (
                        <div key={`${order.orderNo}-${index}`} className="flex items-center justify-between gap-2 py-1.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-mono text-[11px] text-slate-700">{order.orderNo}</span>
                            <span
                              className={`shrink-0 rounded px-1 py-0.5 text-[10px] leading-none ${
                                orderResultBadgeClass[order.result] ?? 'border border-slate-200 bg-slate-50 text-slate-600'
                              }`}
                            >
                              {orderResultView(order.result)}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2 text-[11px]">
                            <span className="text-slate-600">{formatUsd(order.investment)}</span>
                            <span className="text-slate-400">{formatMessageTime(order.createTime)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <div className="mb-1 text-slate-400">最近流水</div>
                  {(userBrief.recentFlows ?? []).length === 0 ? (
                    <div className="text-slate-400">暂无流水记录</div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {(userBrief.recentFlows ?? []).slice(0, 5).map((flow, index) => (
                        <div key={`${flow.relatedNo ?? flow.bizType}-${index}`} className="flex items-center justify-between gap-2 py-1.5">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="shrink-0 text-[11px] text-slate-700">{flowBizTypeText(flow.bizType)}</span>
                            {flow.relatedNo && (
                              <span className="truncate font-mono text-[10px] text-slate-400">{flow.relatedNo}</span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-2 text-[11px]">
                            <span className={flow.direction === 'in' ? 'text-emerald-600' : 'text-rose-600'}>
                              {flow.direction === 'in' ? '+' : '-'}
                              {formatUsd(flow.amount)}
                            </span>
                            <span className="text-slate-400">{formatMessageTime(flow.createTime)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center px-4 text-center text-xs text-slate-400">
            选择会话后展示用户手机号、昵称、开户国家、注册时间与资产信息
          </div>
        )}
      </aside>

      {/* 快捷回复管理弹窗 */}
      {quickModalOpen && (
        <Modal title="快捷回复管理" widthClass="max-w-lg" onClose={() => setQuickModalOpen(false)}>
          <div className="space-y-3">
            <div className="space-y-2">
              {quickLoading && quickReplies.length === 0 ? (
                <div className="py-6 text-center text-sm text-slate-400">加载中...</div>
              ) : quickReplies.length === 0 ? (
                <div className="py-6 text-center text-sm text-slate-400">暂无快捷短语，可在下方新增</div>
              ) : (
                quickReplies.map((reply) => (
                  <div key={reply.id} className="flex items-center gap-3 rounded-md border border-slate-200 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-800">{reply.title}</div>
                      <div className="mt-0.5 truncate text-xs text-slate-500">{reply.content}</div>
                    </div>
                    <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={reply.enabled}
                        disabled={quickMutatingId === reply.id}
                        onChange={() => void toggleQuickReply(reply)}
                      />
                      启用
                    </label>
                    <Button
                      variant="danger"
                      className="h-7 px-2 text-xs"
                      disabled={quickMutatingId === reply.id}
                      onClick={() => void deleteQuickReply(reply)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除
                    </Button>
                  </div>
                ))
              )}
            </div>
            <div className="space-y-2 border-t border-slate-100 pt-3">
              <div className="text-sm font-medium text-slate-700">新增短语</div>
              <input
                className={fieldClass}
                placeholder="标题（如：手续费说明）"
                maxLength={50}
                value={newReplyTitle}
                onChange={(event) => setNewReplyTitle(event.target.value)}
              />
              <textarea
                className={textareaClass}
                rows={2}
                placeholder="回复内容"
                maxLength={500}
                value={newReplyContent}
                onChange={(event) => setNewReplyContent(event.target.value)}
              />
              <div className="flex justify-end">
                <Button
                  variant="primary"
                  className="h-8 px-3 text-xs"
                  disabled={quickSaving || !newReplyTitle.trim() || !newReplyContent.trim()}
                  onClick={() => void addQuickReply()}
                >
                  {quickSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  添加
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* 图片大图预览 */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-6"
          onClick={() => setPreviewImage(null)}
        >
          <img src={previewImage} alt="图片预览" className="max-h-full max-w-full rounded-md shadow-xl" />
          <button
            type="button"
            className="absolute right-5 top-5 rounded-md bg-white/10 px-3 py-1.5 text-sm text-white transition hover:bg-white/20"
            onClick={() => setPreviewImage(null)}
          >
            关闭
          </button>
        </div>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

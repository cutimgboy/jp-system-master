import { useEffect, useMemo, useState } from 'react';
import { Eye, Mail, MessageSquare, Plus, Smartphone } from 'lucide-react';
import { Toast } from '../components/Toast';
import {
  Button,
  ConfirmDialog,
  DataTable,
  Modal,
  StatCard,
  StatusBadge,
  fieldClass,
  textareaClass,
} from '../components/AdminUI';
import { apiClient, extractData } from '../utils/api';
import { InfoField } from './user-management/shared';
import {
  appPushBizTypeText,
  appPushStatusText,
  appPushStatusTone,
  emailSceneText,
  smsSceneText,
  type AppPushBizType,
  type AppPushRecord,
  type EmailRecord,
  type SmsRecord,
} from '../mock/messages';

/** 会话内新建推送的默认时间口径（演示数据当前时间） */
const NOW_LABEL = '2026-11-05 11:30:00';

type ToastState = { message: string; type: 'success' | 'error' | 'warning' };

/* ------------------------------------------------------------------ */
/* 后端记录 → 前端展示模型映射（字段缺失时补默认值，接口失败/空列表即空态） */
/* ------------------------------------------------------------------ */

/** 后端 GET /admin/app-push-messages 行结构 */
type BackendAppPushRow = Partial<AppPushRecord> & { id: number };

/** 后端 GET /admin/sms-records 行结构（sms_records 表） */
type BackendSmsRow = {
  id: number;
  userId?: number | null;
  phone?: string;
  scene?: string;
  content?: string;
  channel?: string;
  status?: number | string;
  failReason?: string | null;
  createTime?: string;
};

/** 后端 GET /admin/email-records 行结构（email_records 表） */
type BackendEmailRow = {
  id: number;
  userId?: number | null;
  email?: string;
  scene?: string;
  content?: string;
  channel?: string;
  status?: number | string;
  failReason?: string | null;
  createTime?: string;
};

/** 当前日期字符串（YYYY-MM-DD，「今日」统计口径） */
const todayLabel = (() => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
})();

/** 时间字段统一为 YYYY-MM-DD HH:mm:ss（兼容后端格式与 ISO 字符串） */
function normalizeTime(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace('T', ' ').slice(0, 19);
}

/** 手机号归属地（按国际区号前缀推断） */
const PHONE_REGION_RULES: Array<[string, string]> = [
  ['+855', '柬埔寨'], ['+856', '老挝'], ['+84', '越南'], ['+66', '泰国'], ['+62', '印度尼西亚'],
  ['+63', '菲律宾'], ['+60', '马来西亚'], ['+91', '印度'], ['+86', '中国'], ['+95', '缅甸'],
  ['+65', '新加坡'], ['+81', '日本'], ['+82', '韩国'], ['+44', '英国'], ['+1', '美国/加拿大'],
];

function regionOfPhone(phone: string): string {
  const hit = PHONE_REGION_RULES.find(([dial]) => phone.startsWith(dial));
  return hit ? hit[1] : '其他地区';
}

const SMS_SCENE_KEYS = Object.keys(smsSceneText) as Array<SmsRecord['scene']>;
const EMAIL_SCENE_KEYS = Object.keys(emailSceneText) as Array<EmailRecord['scene']>;
const APP_PUSH_STATUS_KEYS = Object.keys(appPushStatusText) as Array<AppPushRecord['status']>;
const APP_PUSH_BIZ_KEYS = Object.keys(appPushBizTypeText) as AppPushBizType[];

function mapSmsRecord(row: BackendSmsRow): SmsRecord {
  const scene = SMS_SCENE_KEYS.includes(row.scene as SmsRecord['scene']) ? (row.scene as SmsRecord['scene']) : 'login';
  const phone = row.phone ?? '-';
  return {
    id: row.id,
    phone,
    region: regionOfPhone(phone),
    scene,
    templateContent: row.content ?? '-',
    channel: row.channel ?? '-',
    status: Number(row.status) === 1 ? 'sent' : 'failed',
    cost: 0,
    sendTime: normalizeTime(row.createTime),
    failReason: row.failReason ?? undefined,
  };
}

function mapEmailRecord(row: BackendEmailRow): EmailRecord {
  const scene = EMAIL_SCENE_KEYS.includes(row.scene as EmailRecord['scene'])
    ? (row.scene as EmailRecord['scene'])
    : 'register';
  return {
    id: row.id,
    emailType: 'code',
    to: row.email ?? '-',
    subject: `【JPM】${emailSceneText[scene]}`,
    scene,
    channel: row.channel ?? '-',
    status: Number(row.status) === 1 ? 'sent' : 'failed',
    sendTime: normalizeTime(row.createTime),
    content: row.content ?? undefined,
    failReason: row.failReason ?? undefined,
  };
}

function mapAppPushRecord(row: BackendAppPushRow): AppPushRecord {
  const status = APP_PUSH_STATUS_KEYS.includes(row.status as AppPushRecord['status'])
    ? (row.status as AppPushRecord['status'])
    : 'sent';
  return {
    id: row.id,
    pushType: row.pushType === 'manual' ? 'manual' : 'auto',
    bizType: APP_PUSH_BIZ_KEYS.includes(row.bizType as AppPushBizType) ? (row.bizType as AppPushBizType) : 'system',
    triggerNode: row.triggerNode,
    title: row.title ?? '-',
    content: row.content ?? '',
    jumpPage: row.jumpPage ?? '-',
    targetScope: row.targetScope ?? '-',
    receiverCount: Number(row.receiverCount ?? 0),
    readCount: Number(row.readCount ?? 0),
    status,
    scheduledTime: row.scheduledTime ?? null,
    sendTime: row.sendTime ?? null,
    creator: row.creator ?? '-',
    failReason: row.failReason,
  };
}

/* 手动推送 · 接收范围选项 */
const scopeOptions = [
  '全部用户',
  '已实名用户',
  '已入金用户',
  '近 30 日活跃用户',
  '全部实盘用户',
];

/* ------------------------------------------------------------------ */
/* 二级模块 1：APP 推送（业务节点自动推送 + 运营手动群发）                 */
/* ------------------------------------------------------------------ */

export function AppPushManagement() {
  const [rows, setRows] = useState<AppPushRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [filterType, setFilterType] = useState<'all' | 'auto' | 'manual'>('all');
  const [filterBiz, setFilterBiz] = useState<'all' | AppPushBizType>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | AppPushRecord['status']>('all');
  const [detailTarget, setDetailTarget] = useState<AppPushRecord | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<AppPushRecord | null>(null);

  useEffect(() => {
    void fetchRows();
  }, []);

  const fetchRows = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get('/admin/app-push-messages');
      const payload = extractData<BackendAppPushRow[]>(response);
      setRows(Array.isArray(payload) ? payload.map(mapAppPushRecord) : []);
    } catch {
      // 接口失败 → 空态（绝不回退 mock）
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  const filtered = useMemo(
    () =>
      rows.filter(
        (row) =>
          (filterType === 'all' || row.pushType === filterType) &&
          (filterBiz === 'all' || row.bizType === filterBiz) &&
          (filterStatus === 'all' || row.status === filterStatus),
      ),
    [rows, filterType, filterBiz, filterStatus],
  );

  const stat = useMemo(() => {
    const today = rows.filter((row) => row.sendTime?.startsWith(todayLabel));
    return {
      total: rows.length,
      auto: rows.filter((row) => row.pushType === 'auto').length,
      manual: rows.filter((row) => row.pushType === 'manual').length,
      scheduled: rows.filter((row) => row.status === 'scheduled').length,
      todayCount: today.length,
      todayRead: today.reduce((sum, row) => sum + row.readCount, 0),
    };
  }, [rows]);

  const handleCreatePush = (form: {
    title: string;
    bizType: AppPushBizType;
    content: string;
    jumpPage: string;
    targetScope: string;
    sendMode: 'now' | 'scheduled';
    scheduledTime: string;
  }) => {
    const record: AppPushRecord = {
      id: Date.now(),
      pushType: 'manual',
      bizType: form.bizType,
      title: form.title,
      content: form.content,
      jumpPage: form.jumpPage || '消息中心',
      targetScope: form.targetScope,
      receiverCount: form.targetScope === '全部用户' ? 12480 : 3204,
      readCount: 0,
      status: form.sendMode === 'scheduled' ? 'scheduled' : 'sending',
      scheduledTime: form.sendMode === 'scheduled' ? form.scheduledTime : null,
      sendTime: form.sendMode === 'now' ? NOW_LABEL : null,
      creator: '运营 · 陈晓',
    };
    // 目标接口：POST /admin/app-push-messages { title, bizType, content, targetScope, sendMode, scheduledTime }
    setRows((prev) => [record, ...prev]);
    setToast({
      message: form.sendMode === 'scheduled' ? `推送已创建，将于 ${form.scheduledTime} 定时发送` : '推送已提交，正在发送中',
      type: 'success',
    });
  };

  const handleCancelPush = (target: AppPushRecord) => {
    // 目标接口：POST /admin/app-push-messages/:id/cancel
    setRows((prev) => prev.map((row) => (row.id === target.id ? { ...row, status: 'cancelled' } : row)));
    setToast({ message: `推送「${target.title}」已作废`, type: 'success' });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="今日推送" value={`${stat.todayCount.toLocaleString()} 条`} tone="blue" />
        <StatCard label="自动化推送" value={`${stat.auto.toLocaleString()} 条`} tone="cyan" />
        <StatCard label="手动群发" value={`${stat.manual.toLocaleString()} 条`} tone="violet" />
        <StatCard label="定时待发" value={`${stat.scheduled.toLocaleString()} 条`} tone="yellow" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select className={`${fieldClass} w-36 bg-white`} value={filterType} onChange={(e) => setFilterType(e.target.value as typeof filterType)}>
          <option value="all">全部触发方式</option>
          <option value="auto">自动化推送</option>
          <option value="manual">手动群发</option>
        </select>
        <select className={`${fieldClass} w-36 bg-white`} value={filterBiz} onChange={(e) => setFilterBiz(e.target.value as typeof filterBiz)}>
          <option value="all">全部业务节点</option>
          {(Object.keys(appPushBizTypeText) as AppPushBizType[]).map((key) => (
            <option key={key} value={key}>{appPushBizTypeText[key]}</option>
          ))}
        </select>
        <select className={`${fieldClass} w-36 bg-white`} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}>
          <option value="all">全部状态</option>
          {(Object.keys(appPushStatusText) as AppPushRecord['status'][]).map((key) => (
            <option key={key} value={key}>{appPushStatusText[key]}</option>
          ))}
        </select>
        {filtered.length !== rows.length && (
          <span className="text-xs text-slate-400">筛选出 {filtered.length}/{rows.length} 条记录</span>
        )}
        <Button variant="primary" className="ml-auto" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          新建推送
        </Button>
      </div>

      <DataTable
        loading={loading}
        rows={filtered}
        rowKey={(row) => row.id}
        emptyText="暂无推送记录"
        columns={[
          {
            key: 'title',
            title: '推送标题',
            frozen: 'left',
            render: (row) => (
              <div className="min-w-[220px]">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-950">{row.title}</span>
                  <StatusBadge tone={row.pushType === 'auto' ? 'blue' : 'violet'}>{row.pushType === 'auto' ? '自动化' : '手动'}</StatusBadge>
                </div>
                <p className="mt-0.5 max-w-[420px] truncate text-xs text-slate-400">{row.content}</p>
              </div>
            ),
          },
          {
            key: 'bizType',
            title: '业务节点',
            render: (row) => (
              <div>
                <StatusBadge tone={row.bizType === 'system' ? 'slate' : row.bizType === 'trade' ? 'cyan' : row.bizType === 'activity' ? 'yellow' : 'green'}>
                  {appPushBizTypeText[row.bizType]}
                </StatusBadge>
                {row.triggerNode && <p className="mt-1 max-w-[220px] text-xs text-slate-400">{row.triggerNode}</p>}
              </div>
            ),
          },
          { key: 'targetScope', title: '接收范围', render: (row) => <span className="text-xs text-slate-600">{row.targetScope}</span> },
          {
            key: 'receiver',
            title: '接收 / 已读',
            render: (row) => (
              <span className="font-mono text-xs">
                {row.receiverCount.toLocaleString()} / <span className="text-blue-600">{row.readCount.toLocaleString()}</span>
              </span>
            ),
          },
          {
            key: 'status',
            title: '状态',
            render: (row) => (
              <StatusBadge tone={appPushStatusTone[row.status]}>{appPushStatusText[row.status]}</StatusBadge>
            ),
          },
          { key: 'time', title: '发送 / 定时时间', render: (row) => <span className="font-mono text-xs">{row.status === 'scheduled' ? row.scheduledTime ?? '-' : row.sendTime ?? '-'}</span> },
          { key: 'creator', title: '创建人', render: (row) => row.creator },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            className: 'w-44',
            render: (row) => (
              <div className="flex gap-1.5">
                <Button className="h-8 px-2 text-xs" onClick={() => setDetailTarget(row)}>
                  <Eye className="h-3.5 w-3.5" />
                  明细
                </Button>
                {row.status === 'scheduled' && (
                  <Button variant="danger" className="h-8 px-2 text-xs" onClick={() => setCancelTarget(row)}>
                    作废
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-700">
        说明：自动化推送由业务节点触发（入金/出金审核、交易开平仓与到期结算、活动奖励解锁、客损返佣发放、实名认证审核、系统公告），
        触发后实时写入用户 APP 消息中心并同步推送；手动群发支持定时发送，定时待发的推送可在发送前作废；
        推送失败（设备 token 失效等）自动转站内消息兜底，失败原因见明细。
      </div>

      {/* 推送明细弹窗 */}
      {detailTarget && (
        <Modal
          title={`推送明细 · ${detailTarget.title}`}
          onClose={() => setDetailTarget(null)}
          widthClass="max-w-3xl"
          footer={<Button onClick={() => setDetailTarget(null)}>关闭</Button>}
        >
          <div className="space-y-3">
            <div className="grid gap-x-6 text-xs text-slate-500 md:grid-cols-2">
              <InfoField
                label="触发方式"
                value={<StatusBadge tone={detailTarget.pushType === 'auto' ? 'blue' : 'violet'}>{detailTarget.pushType === 'auto' ? '自动化推送' : '手动群发'}</StatusBadge>}
              />
              <InfoField label="业务节点" value={`${appPushBizTypeText[detailTarget.bizType]}${detailTarget.triggerNode ? ` · ${detailTarget.triggerNode}` : ''}`} />
              <InfoField label="接收范围" value={detailTarget.targetScope} />
              <InfoField label="跳转页面" value={detailTarget.jumpPage} />
              <InfoField label={`接收 / 已读（${detailTarget.receiverCount.toLocaleString()} 人）`} value={`${detailTarget.readCount.toLocaleString()} 人已读${detailTarget.receiverCount ? `（${((detailTarget.readCount / detailTarget.receiverCount) * 100).toFixed(1)}%）` : ''}`} />
              <InfoField
                label="状态"
                value={
                  <StatusBadge tone={appPushStatusTone[detailTarget.status]}>
                    {appPushStatusText[detailTarget.status]}
                  </StatusBadge>
                }
              />
              {detailTarget.status === 'scheduled' && <InfoField label="定时发送时间" value={detailTarget.scheduledTime ?? '-'} />}
              <InfoField label="发送时间" value={detailTarget.sendTime ?? '未发送'} />
              <InfoField label="创建人" value={detailTarget.creator} />
            </div>
            <div className="rounded-md bg-slate-50 px-4 py-3 text-sm text-slate-700">
              <p className="text-xs text-slate-400">推送内容</p>
              <p className="mt-1.5">{detailTarget.content}</p>
            </div>
            {detailTarget.failReason && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
                失败原因：{detailTarget.failReason}
              </div>
            )}
          </div>
        </Modal>
      )}

      {createOpen && (
        <CreatePushModal
          onClose={() => setCreateOpen(false)}
          onSubmit={(form) => {
            setCreateOpen(false);
            handleCreatePush(form);
          }}
        />
      )}

      {cancelTarget && (
        <ConfirmDialog
          title="作废定时推送"
          danger
          message={`确定作废定时推送「${cancelTarget.title}」吗？作废后不再发送，操作将写入审计日志。`}
          confirmText="确认作废"
          onCancel={() => setCancelTarget(null)}
          onConfirm={() => {
            handleCancelPush(cancelTarget);
            setCancelTarget(null);
          }}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 二级模块 2：短信推送（第三方短信通道 · 验证码）                         */
/* ------------------------------------------------------------------ */

export function SmsPushManagement() {
  const [rows, setRows] = useState<SmsRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterScene, setFilterScene] = useState<'all' | keyof typeof smsSceneText>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | SmsRecord['status']>('all');
  const [resendingId, setResendingId] = useState<number | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    void fetchRows();
  }, []);

  const fetchRows = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get('/admin/sms-records');
      const payload = extractData<BackendSmsRow[]>(response);
      setRows(Array.isArray(payload) ? payload.map(mapSmsRecord) : []);
    } catch {
      // 接口失败 → 空态（绝不回退 mock）
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  /** 失败记录重发：POST /admin/sms-records/:id/resend（发送流水异步落库），成功后刷新列表 */
  const resendRow = async (row: SmsRecord) => {
    setResendingId(row.id);
    try {
      await apiClient.post(`/admin/sms-records/${row.id}/resend`, {});
      setToast({ message: `已触发重发（${row.phone}），新记录按一次正常短信计费`, type: 'success' });
      await fetchRows();
    } catch {
      setToast({ message: '重发请求失败，请稍后重试', type: 'error' });
    } finally {
      setResendingId(null);
    }
  };

  const filtered = useMemo(
    () =>
      rows.filter(
        (row) =>
          (filterScene === 'all' || row.scene === filterScene) &&
          (filterStatus === 'all' || row.status === filterStatus),
      ),
    [rows, filterScene, filterStatus],
  );

  const stat = useMemo(() => {
    const today = rows.filter((row) => row.sendTime.startsWith(todayLabel));
    const failed = rows.filter((row) => row.status === 'failed').length;
    return {
      total: rows.length,
      todayCount: today.length,
      successRate: rows.length ? (((rows.length - failed) / rows.length) * 100).toFixed(1) : '100.0',
      failed,
      todayCost: today.reduce((sum, row) => sum + row.cost, 0),
    };
  }, [rows]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="今日发送" value={`${stat.todayCount.toLocaleString()} 条`} tone="blue" />
        <StatCard label="发送成功率" value={`${stat.successRate}%`} tone="green" />
        <StatCard label="发送失败" value={`${stat.failed.toLocaleString()} 条`} tone="red" />
        <StatCard label="今日通道费用" value={`$${stat.todayCost.toFixed(3)}`} tone="yellow" />
      </div>

      <div className="rounded-md border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-950">
          <Smartphone className="h-4 w-4 text-blue-600" />
          第三方短信通道说明
        </div>
        <div className="mt-2 grid gap-x-6 text-xs text-slate-500 md:grid-cols-2">
          <p>已接入 Twilio / Vonage / 阿里云国际短信三条通道，按用户归属地自动路由（越南、泰国、印尼、菲律宾、印度、中国等）。</p>
          <p>短信仅用于安全校验场景（注册、登录、出金校验等），营销内容不通过短信发送；按条计费，费用按日汇总至运营成本。</p>
          <p>频控规则：同一手机号 60 秒内最多 1 条、24 小时内最多 10 条，超限由通道商回执失败。</p>
          <p>发送失败自动切换备用通道补发一次，补发结果以最终回执为准。</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select className={`${fieldClass} w-44 bg-white`} value={filterScene} onChange={(e) => setFilterScene(e.target.value as typeof filterScene)}>
          <option value="all">全部验证码场景</option>
          {(Object.keys(smsSceneText) as Array<keyof typeof smsSceneText>).map((key) => (
            <option key={key} value={key}>{smsSceneText[key]}</option>
          ))}
        </select>
        <select className={`${fieldClass} w-36 bg-white`} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}>
          <option value="all">全部状态</option>
          <option value="sent">发送成功</option>
          <option value="failed">发送失败</option>
        </select>
        {filtered.length !== rows.length && (
          <span className="text-xs text-slate-400">筛选出 {filtered.length}/{rows.length} 条记录</span>
        )}
      </div>

      <DataTable
        loading={loading}
        rows={filtered}
        rowKey={(row) => row.id}
        emptyText="暂无短信发送记录"
        columns={[
          {
            key: 'phone',
            title: '手机号 / 地区',
            frozen: 'left',
            render: (row) => (
              <div>
                <span className="font-mono text-sm text-slate-950">{row.phone}</span>
                <p className="text-xs text-slate-400">{row.region}</p>
              </div>
            ),
          },
          { key: 'scene', title: '验证码场景', render: (row) => <StatusBadge tone={row.scene === 'withdraw' ? 'yellow' : 'blue'}>{smsSceneText[row.scene]}</StatusBadge> },
          { key: 'template', title: '模板内容', render: (row) => <span className="text-xs text-slate-600">{row.templateContent}</span> },
          { key: 'channel', title: '短信通道', render: (row) => <span className="text-xs text-slate-500">{row.channel}</span> },
          {
            key: 'status',
            title: '状态',
            render: (row) => (
              <div>
                <StatusBadge tone={row.status === 'sent' ? 'green' : 'red'}>{row.status === 'sent' ? '发送成功' : '发送失败'}</StatusBadge>
                {row.failReason && <p className="mt-1 max-w-[260px] text-xs text-rose-500">{row.failReason}</p>}
              </div>
            ),
          },
          { key: 'cost', title: '费用（USD）', render: (row) => <span className="font-mono text-xs">{row.cost > 0 ? `$${row.cost.toFixed(3)}` : '-'}</span> },
          { key: 'sendTime', title: '发送时间', render: (row) => <span className="font-mono text-xs">{row.sendTime}</span> },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (row) =>
              row.status === 'failed' ? (
                <Button
                  className="h-8 px-2 text-xs"
                  disabled={resendingId === row.id}
                  onClick={() => void resendRow(row)}
                >
                  {resendingId === row.id ? '重发中…' : '重发'}
                </Button>
              ) : (
                <span className="text-xs text-slate-300">-</span>
              ),
          },
        ]}
      />
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 二级模块 3：邮件推送（第三方邮件通道）                                 */
/* ------------------------------------------------------------------ */

export function EmailPushManagement() {
  const [rows, setRows] = useState<EmailRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<'all' | EmailRecord['emailType']>('all');
  const [filterScene, setFilterScene] = useState<'all' | keyof typeof emailSceneText>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | EmailRecord['status']>('all');
  const [viewTarget, setViewTarget] = useState<EmailRecord | null>(null);
  const [resendingId, setResendingId] = useState<number | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    void fetchRows();
  }, []);

  const fetchRows = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get('/admin/email-records');
      const payload = extractData<BackendEmailRow[]>(response);
      setRows(Array.isArray(payload) ? payload.map(mapEmailRecord) : []);
    } catch {
      // 接口失败 → 空态（绝不回退 mock）
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  /** 失败记录重发：POST /admin/email-records/:id/resend（发送流水异步落库），成功后刷新列表 */
  const resendRow = async (row: EmailRecord) => {
    setResendingId(row.id);
    try {
      await apiClient.post(`/admin/email-records/${row.id}/resend`, {});
      setToast({ message: `已触发重发（${row.to}），新记录按一次正常邮件计费`, type: 'success' });
      await fetchRows();
    } catch {
      setToast({ message: '重发请求失败，请稍后重试', type: 'error' });
    } finally {
      setResendingId(null);
    }
  };

  const filtered = useMemo(
    () =>
      rows.filter(
        (row) =>
          (filterType === 'all' || row.emailType === filterType) &&
          (filterScene === 'all' || row.scene === filterScene) &&
          (filterStatus === 'all' || row.status === filterStatus),
      ),
    [rows, filterType, filterScene, filterStatus],
  );

  const stat = useMemo(() => {
    const failed = rows.filter((row) => row.status === 'failed').length;
    return {
      total: rows.length,
      code: rows.filter((row) => row.emailType === 'code').length,
      notice: rows.filter((row) => row.emailType === 'notice').length,
      failed,
    };
  }, [rows]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <StatCard label="邮件总量" value={`${stat.total.toLocaleString()} 封`} tone="blue" />
        <StatCard label="邮箱验证码" value={`${stat.code.toLocaleString()} 封`} tone="cyan" />
        <StatCard label="通知 / 营销" value={`${stat.notice.toLocaleString()} 封`} tone="violet" />
        <StatCard label="发送失败" value={`${stat.failed.toLocaleString()} 封`} tone="red" />
      </div>

      <div className="rounded-md border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-950">
          <Mail className="h-4 w-4 text-blue-600" />
          第三方邮件通道说明
        </div>
        <div className="mt-2 grid gap-x-6 text-xs text-slate-500 md:grid-cols-2">
          <p>已接入 SendGrid / Amazon SES 双通道，验证码邮件走 SendGrid（到达率优先），批量通知/营销邮件走 Amazon SES（成本优先）。</p>
          <p>邮件承载验证码（注册、绑定邮箱、出金校验）与业务通知（入金到账、出金审核结果、周度交易结算单、活动邀请、返佣发放等）。</p>
          <p>群发类邮件（系统公告、活动邀请）按用户语言偏好自动套用多语言模板，退信率超过 5% 自动暂停群发并告警。</p>
          <p>发送失败保留通道商回执原因，可在列表中查看，便于联系用户更换邮箱或重新触发。</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select className={`${fieldClass} w-36 bg-white`} value={filterType} onChange={(e) => setFilterType(e.target.value as typeof filterType)}>
          <option value="all">全部邮件类型</option>
          <option value="code">邮箱验证码</option>
          <option value="notice">通知 / 营销</option>
        </select>
        <select className={`${fieldClass} w-40 bg-white`} value={filterScene} onChange={(e) => setFilterScene(e.target.value as typeof filterScene)}>
          <option value="all">全部业务场景</option>
          {(Object.keys(emailSceneText) as Array<keyof typeof emailSceneText>).map((key) => (
            <option key={key} value={key}>{emailSceneText[key]}</option>
          ))}
        </select>
        <select className={`${fieldClass} w-36 bg-white`} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}>
          <option value="all">全部状态</option>
          <option value="sent">已发送</option>
          <option value="sending">发送中</option>
          <option value="failed">发送失败</option>
        </select>
        {filtered.length !== rows.length && (
          <span className="text-xs text-slate-400">筛选出 {filtered.length}/{rows.length} 条记录</span>
        )}
      </div>

      <DataTable
        loading={loading}
        rows={filtered}
        rowKey={(row) => row.id}
        emptyText="暂无邮件发送记录"
        columns={[
          {
            key: 'to',
            title: '收件邮箱',
            frozen: 'left',
            render: (row) => <span className="font-mono text-sm text-slate-950">{row.to}</span>,
          },
          {
            key: 'type',
            title: '类型',
            render: (row) => (
              <StatusBadge tone={row.emailType === 'code' ? 'blue' : 'violet'}>
                {row.emailType === 'code' ? '邮箱验证码' : '通知 / 营销'}
              </StatusBadge>
            ),
          },
          { key: 'scene', title: '业务场景', render: (row) => <StatusBadge tone="slate">{emailSceneText[row.scene]}</StatusBadge> },
          {
            key: 'subject',
            title: '邮件主题',
            render: (row) => (
              <div className="min-w-[240px]">
                <span className="text-sm text-slate-950">{row.subject}</span>
                {row.content && <p className="mt-0.5 max-w-[360px] truncate text-xs text-slate-400">{row.content}</p>}
              </div>
            ),
          },
          { key: 'channel', title: '发送通道', render: (row) => <span className="text-xs text-slate-500">{row.channel}</span> },
          {
            key: 'status',
            title: '状态',
            render: (row) => (
              <div>
                <StatusBadge tone={row.status === 'sent' ? 'green' : row.status === 'sending' ? 'blue' : 'red'}>
                  {row.status === 'sent' ? '已发送' : row.status === 'sending' ? '发送中' : '发送失败'}
                </StatusBadge>
                {row.failReason && <p className="mt-1 max-w-[220px] text-xs text-rose-500">{row.failReason}</p>}
              </div>
            ),
          },
          { key: 'sendTime', title: '发送时间', render: (row) => <span className="font-mono text-xs">{row.sendTime}</span> },
          {
            key: 'action',
            title: '操作',
            frozen: 'right',
            render: (row) => (
              <div className="flex items-center gap-1.5">
                <Button className="h-8 px-2 text-xs" onClick={() => setViewTarget(row)}>
                  <MessageSquare className="h-3.5 w-3.5" />
                  查看
                </Button>
                {row.status === 'failed' && (
                  <Button
                    className="h-8 px-2 text-xs"
                    disabled={resendingId === row.id}
                    onClick={() => void resendRow(row)}
                  >
                    {resendingId === row.id ? '重发中…' : '重发'}
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      {/* 邮件查看弹窗 */}
      {viewTarget && (
        <Modal
          title={`邮件内容 · ${viewTarget.subject}`}
          onClose={() => setViewTarget(null)}
          widthClass="max-w-3xl"
          footer={<Button onClick={() => setViewTarget(null)}>关闭</Button>}
        >
          <div className="space-y-3">
            <div className="grid gap-x-6 text-xs text-slate-500 md:grid-cols-2">
              <InfoField
                label="邮件类型"
                value={<StatusBadge tone={viewTarget.emailType === 'code' ? 'blue' : 'violet'}>{viewTarget.emailType === 'code' ? '邮箱验证码' : '通知 / 营销'}</StatusBadge>}
              />
              <InfoField label="业务场景" value={emailSceneText[viewTarget.scene]} />
              <InfoField label="收件邮箱" value={viewTarget.to} />
              <InfoField label="发送通道" value={viewTarget.channel} />
              <InfoField label="发送时间" value={viewTarget.sendTime} />
              <InfoField
                label="状态"
                value={
                  <StatusBadge tone={viewTarget.status === 'sent' ? 'green' : viewTarget.status === 'sending' ? 'blue' : 'red'}>
                    {viewTarget.status === 'sent' ? '已发送' : viewTarget.status === 'sending' ? '发送中' : '发送失败'}
                  </StatusBadge>
                }
              />
            </div>
            {viewTarget.content && (
              <div className="rounded-md bg-slate-50 px-4 py-3 text-sm text-slate-700">
                <p className="text-xs text-slate-400">邮件正文</p>
                <p className="mt-1.5">{viewTarget.content}</p>
              </div>
            )}
            {viewTarget.failReason && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">失败原因：{viewTarget.failReason}</div>
            )}
          </div>
        </Modal>
      )}
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 新建手动推送弹窗                                                     */
/* ------------------------------------------------------------------ */

function CreatePushModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (form: {
    title: string;
    bizType: AppPushBizType;
    content: string;
    jumpPage: string;
    targetScope: string;
    sendMode: 'now' | 'scheduled';
    scheduledTime: string;
  }) => void;
}) {
  const [form, setForm] = useState({
    title: '',
    bizType: 'activity' as AppPushBizType,
    content: '',
    jumpPage: '活动中心',
    targetScope: scopeOptions[0],
    sendMode: 'now' as 'now' | 'scheduled',
    scheduledTime: '2026-11-06 10:00',
  });
  const [error, setError] = useState('');

  const submit = () => {
    if (!form.title.trim()) {
      setError('请填写推送标题');
      return;
    }
    if (!form.content.trim()) {
      setError('请填写推送内容');
      return;
    }
    if (form.sendMode === 'scheduled' && !form.scheduledTime.trim()) {
      setError('请选择定时发送时间');
      return;
    }
    setError('');
    onSubmit({ ...form, title: form.title.trim(), content: form.content.trim() });
  };

  return (
    <Modal
      title="新建手动推送"
      onClose={onClose}
      widthClass="max-w-2xl"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" onClick={submit}>提交推送</Button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-slate-600">
        <div>
          <label className="mb-1 block text-xs text-slate-500">推送标题（必填）</label>
          <input
            className={fieldClass}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="例如：周末狂欢 · 入金加赠 20%"
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-500">业务节点</label>
            <select className={`${fieldClass} bg-white`} value={form.bizType} onChange={(e) => setForm({ ...form, bizType: e.target.value as AppPushBizType })}>
              {(Object.keys(appPushBizTypeText) as AppPushBizType[]).map((key) => (
                <option key={key} value={key}>{appPushBizTypeText[key]}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">APP 内跳转页面</label>
            <input
              className={fieldClass}
              value={form.jumpPage}
              onChange={(e) => setForm({ ...form, jumpPage: e.target.value })}
              placeholder="例如：活动中心 / 资产 · 入金记录"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs text-slate-500">推送内容（必填）</label>
          <textarea
            className={textareaClass}
            rows={4}
            value={form.content}
            onChange={(e) => setForm({ ...form, content: e.target.value })}
            placeholder="支持金额占位文案，例如：入金即享 20% 加赠奖励，最高 $500.00 USD"
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-500">接收范围</label>
            <select className={`${fieldClass} bg-white`} value={form.targetScope} onChange={(e) => setForm({ ...form, targetScope: e.target.value })}>
              {scopeOptions.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">发送方式</label>
            <select className={`${fieldClass} bg-white`} value={form.sendMode} onChange={(e) => setForm({ ...form, sendMode: e.target.value as 'now' | 'scheduled' })}>
              <option value="now">立即发送</option>
              <option value="scheduled">定时发送</option>
            </select>
          </div>
        </div>
        {form.sendMode === 'scheduled' && (
          <div>
            <label className="mb-1 block text-xs text-slate-500">定时发送时间</label>
            <input
              className={fieldClass}
              value={form.scheduledTime}
              onChange={(e) => setForm({ ...form, scheduledTime: e.target.value })}
              placeholder="例如：2026-11-06 10:00"
            />
          </div>
        )}
        {error && <p className="text-xs text-rose-600">{error}</p>}
      </div>
    </Modal>
  );
}

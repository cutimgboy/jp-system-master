/**
 * 消息管理模块演示数据（APP 推送 / 短信推送 / 邮件推送）
 *
 * 对应后台接口尚未开发，页面按「接口优先、失败回退演示数据」实现。
 * 业务口径对齐平台真实节点（二元期权 / CFD 交易、Visa 收单入金 + OCT 原路退回出金、
 * 审核、活动奖励、客损返佣），数据与 mock/operations.ts、mock/userManagement.ts 中的
 * 订单 / 出入金 / 返佣记录保持勾稽一致：
 * - APP 推送 = 业务节点自动化推送（入金、出金、交易、活动、返佣、认证、系统）+ 运营手动群发
 * - 短信推送 = 第三方短信通道发送的验证码（注册、登录、出金校验等安全场景）
 * - 邮件推送 = 第三方邮件通道发送的邮箱验证码 + 通知 / 营销类邮件
 */

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/* ------------------------------------------------------------------ */
/* APP 推送                                                            */
/* ------------------------------------------------------------------ */

export type AppPushBizType = 'deposit' | 'withdraw' | 'trade' | 'activity' | 'rebate' | 'kyc' | 'system';

export interface AppPushRecord {
  id: number;
  /** 触发方式：auto=业务节点自动化触发；manual=运营手动创建 */
  pushType: 'auto' | 'manual';
  /** 业务节点 */
  bizType: AppPushBizType;
  /** 触发节点说明（auto 时有值，如「入金收单回调成功」） */
  triggerNode?: string;
  title: string;
  content: string;
  /** APP 内跳转落地页 */
  jumpPage: string;
  /** 接收范围说明 */
  targetScope: string;
  receiverCount: number;
  readCount: number;
  /** sent=已发送 sending=发送中 scheduled=定时待发 failed=发送失败 draft=草稿 cancelled=已作废 */
  status: 'sent' | 'sending' | 'scheduled' | 'failed' | 'draft' | 'cancelled';
  /** 定时发送时间（scheduled 时有值） */
  scheduledTime?: string | null;
  sendTime: string | null;
  creator: string;
  /** 失败原因（failed 时有值，如设备 token 失效） */
  failReason?: string;
}

export const appPushBizTypeText: Record<AppPushBizType, string> = {
  deposit: '入金',
  withdraw: '出金',
  trade: '交易',
  activity: '活动',
  rebate: '返佣',
  kyc: '实名认证',
  system: '系统公告',
};

export const appPushStatusText: Record<AppPushRecord['status'], string> = {
  sent: '已发送',
  sending: '发送中',
  scheduled: '定时待发',
  failed: '发送失败',
  draft: '草稿',
  cancelled: '已作废',
};

export const appPushStatusTone: Record<AppPushRecord['status'], 'green' | 'blue' | 'yellow' | 'red' | 'slate' | 'violet'> = {
  sent: 'green',
  sending: 'blue',
  scheduled: 'violet',
  failed: 'red',
  draft: 'slate',
  cancelled: 'slate',
};

export const mockAppPushRecords: AppPushRecord[] = [
  {
    id: 901,
    pushType: 'auto',
    bizType: 'deposit',
    triggerNode: '入金收单回调成功（Visa）',
    title: '入金到账通知',
    content: '您的 Visa 入金 $5,000.00 USD 已到账，首入金奖励已同步解锁，点击查看入金记录。',
    jumpPage: '资产 · 入金记录',
    targetScope: '指定用户 UID 1001（Nguyễn Văn A）',
    receiverCount: 1,
    readCount: 1,
    status: 'sent',
    sendTime: '2026-11-04 14:32:05',
    creator: '系统 · 入金节点',
  },
  {
    id: 902,
    pushType: 'auto',
    bizType: 'withdraw',
    triggerNode: '出金审核通过',
    title: '出金审核通过',
    content: '您的出金申请 $1,200.00 USD 已通过审核，预计 1 个工作日内原路退回至您的 Visa 卡（尾号 4421）。',
    jumpPage: '资产 · 出金记录',
    targetScope: '指定用户 UID 1002（Trần Thị B）',
    receiverCount: 1,
    readCount: 0,
    status: 'sent',
    sendTime: '2026-11-04 16:20:33',
    creator: '系统 · 出金审核节点',
  },
  {
    id: 903,
    pushType: 'auto',
    bizType: 'withdraw',
    triggerNode: '出金审核拒绝',
    title: '出金审核未通过',
    content: '很抱歉，您 11 月 03 日提交的出金申请未通过审核：收款账户信息与实名信息不一致。请修改后重新提交，如有疑问请联系在线客服。',
    jumpPage: '资产 · 出金记录',
    targetScope: '指定用户 UID 1004（Phạm Minh D）',
    receiverCount: 1,
    readCount: 1,
    status: 'sent',
    sendTime: '2026-11-03 11:08:40',
    creator: '系统 · 出金审核节点',
  },
  {
    id: 904,
    pushType: 'auto',
    bizType: 'trade',
    triggerNode: '二元期权到期结算（预测正确）',
    title: '订单结算通知',
    content: '您的 XAUUSD 看涨订单 T7012 已到期结算：结算价 2,657.35 ≥ 开仓价 2,651.20，预测正确，盈利 $180.00 USD 已入账。',
    jumpPage: '交易 · 订单详情',
    targetScope: '指定用户 UID 1006（Lê Hoàng C）',
    receiverCount: 1,
    readCount: 1,
    status: 'sent',
    sendTime: '2026-11-04 09:00:12',
    creator: '系统 · 交易结算节点',
  },
  {
    id: 905,
    pushType: 'auto',
    bizType: 'trade',
    triggerNode: 'CFD 强平预警（保证金率 < 30%）',
    title: '强平预警',
    content: '您的 BTCUSD 持仓保证金率已降至 28.5%，低于 30% 强平预警线，请及时追加保证金或减仓，避免触发强制平仓。',
    jumpPage: '交易 · 持仓详情',
    targetScope: '指定用户 UID 2003（Wong Wei Ming）',
    receiverCount: 1,
    readCount: 0,
    status: 'sent',
    sendTime: '2026-11-04 22:41:18',
    creator: '系统 · 风控节点',
  },
  {
    id: 906,
    pushType: 'auto',
    bizType: 'activity',
    triggerNode: '新手启航任务全部完成',
    title: '新手奖励已到账',
    content: '恭喜！您已完成新手启航全部任务，$30.00 USD 奖励已发放至交易账户，可直接用于实盘交易。',
    jumpPage: '活动 · 新手启航',
    targetScope: '指定用户 UID 1002（Trần Thị B）',
    receiverCount: 1,
    readCount: 1,
    status: 'sent',
    sendTime: '2026-11-03 18:05:00',
    creator: '系统 · 活动节点',
  },
  {
    id: 907,
    pushType: 'auto',
    bizType: 'activity',
    triggerNode: '受邀好友完成首笔入金',
    title: '邀请奖励已解锁',
    content: '您邀请的好友 138****22 已完成首笔入金 $500.00 USD，$25.00 USD 邀请奖励已解锁，前往「邀请好友」查看明细。',
    jumpPage: '活动 · 邀请好友',
    targetScope: '受邀节点触发（全部邀请人）',
    receiverCount: 328,
    readCount: 121,
    status: 'sent',
    sendTime: '2026-11-04 12:10:22',
    creator: '系统 · 活动节点',
  },
  {
    id: 908,
    pushType: 'auto',
    bizType: 'rebate',
    triggerNode: '客损返佣已发放（2026-W43）',
    title: '返佣到账通知',
    content: '您 2026-W43 的客损返佣 $78.74 USD 已发放至账户余额，返佣统计可在「返佣记录」查看。',
    jumpPage: '资产 · 返佣记录',
    targetScope: '指定用户 UID 1002（Trần Thị B）',
    receiverCount: 1,
    readCount: 0,
    status: 'sent',
    sendTime: '2026-11-03 10:00:08',
    creator: '系统 · 返佣结算节点',
  },
  {
    id: 909,
    pushType: 'auto',
    bizType: 'kyc',
    triggerNode: '身份认证（KYC L1）审核通过',
    title: '身份认证已通过',
    content: '恭喜，您的身份认证已通过审核，入金与出金额度已提升至 $50,000.00 USD/日。',
    jumpPage: '我的 · 实名认证',
    targetScope: '指定用户 UID 2001（Somchai J）',
    receiverCount: 1,
    readCount: 1,
    status: 'sent',
    sendTime: '2026-11-02 15:30:44',
    creator: '系统 · 认证审核节点',
  },
  {
    id: 910,
    pushType: 'auto',
    bizType: 'system',
    triggerNode: '运营配置维护公告（定时群发）',
    title: '系统维护通知',
    content: '平台将于 2026-11-05 02:00-04:00（GMT+7）进行行情系统升级，期间报价可能出现短暂延迟，请合理安排持仓。',
    jumpPage: '消息中心',
    targetScope: '全部用户',
    receiverCount: 12480,
    readCount: 8216,
    status: 'sent',
    sendTime: '2026-11-01 20:00:00',
    creator: '系统 · 公告节点',
  },
  {
    id: 911,
    pushType: 'manual',
    bizType: 'activity',
    title: '周末狂欢 · 入金加赠 20%',
    content: '11 月 7 日-9 日，入金即享 20% 加赠奖励，最高 $500.00 USD，活动详情请查看活动页。',
    jumpPage: '活动中心',
    targetScope: '已实名且近 30 日活跃用户',
    receiverCount: 3204,
    readCount: 0,
    status: 'scheduled',
    scheduledTime: '2026-11-06 10:00:00',
    sendTime: null,
    creator: '运营 · 陈晓',
  },
  {
    id: 912,
    pushType: 'manual',
    bizType: 'activity',
    title: '黄金行情双周赛报名开启',
    content: 'XAUUSD 双周交易挑战赛开始报名，冠军奖励 $2,000.00 USD，报名截止 11 月 10 日。',
    jumpPage: '活动中心',
    targetScope: '全部实盘用户',
    receiverCount: 5690,
    readCount: 2143,
    status: 'sent',
    sendTime: '2026-11-02 11:00:00',
    creator: '运营 · 陈晓',
  },
  {
    id: 913,
    pushType: 'auto',
    bizType: 'deposit',
    triggerNode: '入金收单回调成功（Visa）',
    title: '入金到账通知',
    content: '您的 Visa 入金 ₫120,000,000.00 VND 已到账，奖励已同步解锁，点击查看入金记录。',
    jumpPage: '资产 · 入金记录',
    targetScope: '指定用户 UID 1007（Nguyễn Thị E）',
    receiverCount: 1,
    readCount: 0,
    status: 'failed',
    sendTime: '2026-11-03 09:47:30',
    creator: '系统 · 入金节点',
    failReason: '设备推送 token 失效（用户已 30 天未打开 APP），已转站内消息兜底',
  },
  {
    id: 914,
    pushType: 'manual',
    bizType: 'system',
    title: 'APP 新版本上线提醒',
    content: 'APP v3.8.0 已上线：新增多币种资产看板与行情自选分组，建议前往应用市场更新体验。',
    jumpPage: '我的 · 关于我们',
    targetScope: '全部用户',
    receiverCount: 0,
    readCount: 0,
    status: 'draft',
    scheduledTime: null,
    sendTime: null,
    creator: '运营 · 李丹',
  },
];

/** 目标接口：GET /admin/app-push-messages */
export async function fetchAppPushMessagesMock(): Promise<AppPushRecord[]> {
  await delay(250);
  return mockAppPushRecords;
}

/* ------------------------------------------------------------------ */
/* 短信推送（第三方短信通道 · 验证码）                                   */
/* ------------------------------------------------------------------ */

export type SmsScene = 'register' | 'login' | 'withdraw' | 'bindPhone' | 'resetPwd' | 'changePwd';

export interface SmsRecord {
  id: number;
  /** 手机号（脱敏展示） */
  phone: string;
  /** 国家 / 地区（国际短信按地区路由） */
  region: string;
  /** 验证码场景 */
  scene: SmsScene;
  /** 模板内容（验证码以 *** 脱敏） */
  templateContent: string;
  /** 第三方短信通道 */
  channel: string;
  status: 'sent' | 'failed';
  /** 短信费用（USD，国际短信按条计费） */
  cost: number;
  sendTime: string;
  /** 失败原因（通道商回执） */
  failReason?: string;
}

export const smsSceneText: Record<SmsScene, string> = {
  register: '注册验证码',
  login: '登录验证码',
  withdraw: '出金校验验证码',
  bindPhone: '绑定手机验证码',
  resetPwd: '重置密码验证码',
  changePwd: '修改密码验证码',
};

export const mockSmsRecords: SmsRecord[] = [
  { id: 501, phone: '+84 91****25', region: '越南', scene: 'register', templateContent: '【JPM】注册验证码 ***，10 分钟内有效，请勿泄露给他人。', channel: 'Twilio 国际短信', status: 'sent', cost: 0.05, sendTime: '2026-11-05 10:21:08' },
  { id: 502, phone: '+84 91****25', region: '越南', scene: 'login', templateContent: '【JPM】登录验证码 ***，10 分钟内有效，请勿泄露给他人。', channel: 'Twilio 国际短信', status: 'sent', cost: 0.05, sendTime: '2026-11-05 09:58:41' },
  { id: 503, phone: '+66 82****17', region: '泰国', scene: 'withdraw', templateContent: '【JPM】您正在申请出金，校验码 ***，请勿告知任何人。', channel: 'Vonage 国际短信', status: 'sent', cost: 0.065, sendTime: '2026-11-04 16:18:55' },
  { id: 504, phone: '+62 81****09', region: '印度尼西亚', scene: 'bindPhone', templateContent: '【JPM】绑定手机验证码 ***，10 分钟内有效。', channel: '阿里云国际短信', status: 'sent', cost: 0.045, sendTime: '2026-11-04 11:36:02' },
  { id: 505, phone: '+63 95****33', region: '菲律宾', scene: 'register', templateContent: '【JPM】注册验证码 ***，10 分钟内有效，请勿泄露给他人。', channel: 'Twilio 国际短信', status: 'failed', cost: 0, sendTime: '2026-11-04 09:12:30', failReason: '通道商回执：运营商黑名单拦截，已由备用通道 Vonage 自动补发成功' },
  { id: 506, phone: '+86 138****22', region: '中国', scene: 'withdraw', templateContent: '【JPM】您正在申请出金，校验码 ***，请勿告知任何人。', channel: '阿里云国际短信', status: 'sent', cost: 0.035, sendTime: '2026-11-04 14:30:19' },
  { id: 507, phone: '+91 98****76', region: '印度', scene: 'login', templateContent: '【JPM】登录验证码 ***，10 分钟内有效，请勿泄露给他人。', channel: 'Vonage 国际短信', status: 'sent', cost: 0.04, sendTime: '2026-11-03 20:44:51' },
  { id: 508, phone: '+66 61****88', region: '泰国', scene: 'resetPwd', templateContent: '【JPM】重置密码验证码 ***，10 分钟内有效，非本人操作请忽略。', channel: 'Vonage 国际短信', status: 'sent', cost: 0.065, sendTime: '2026-11-03 08:15:12' },
  { id: 509, phone: '+84 33****41', region: '越南', scene: 'login', templateContent: '【JPM】登录验证码 ***，10 分钟内有效，请勿泄露给他人。', channel: 'Twilio 国际短信', status: 'failed', cost: 0, sendTime: '2026-11-04 17:02:44', failReason: '通道商回执：发送频次超限（同一手机号 1 分钟内超过 3 条）' },
  { id: 510, phone: '+62 87****12', region: '印度尼西亚', scene: 'register', templateContent: '【JPM】注册验证码 ***，10 分钟内有效，请勿泄露给他人。', channel: '阿里云国际短信', status: 'sent', cost: 0.045, sendTime: '2026-11-03 13:22:37' },
  { id: 511, phone: '+63 90****58', region: '菲律宾', scene: 'changePwd', templateContent: '【JPM】修改密码验证码 ***，10 分钟内有效，非本人操作请立即修改密码。', channel: 'Twilio 国际短信', status: 'sent', cost: 0.05, sendTime: '2026-11-05 08:47:09' },
  { id: 512, phone: '+84 96****77', region: '越南', scene: 'withdraw', templateContent: '【JPM】您正在申请出金，校验码 ***，请勿告知任何人。', channel: 'Twilio 国际短信', status: 'sent', cost: 0.05, sendTime: '2026-11-05 09:31:26' },
];

/** 目标接口：GET /admin/sms-records */
export async function fetchSmsRecordsMock(): Promise<SmsRecord[]> {
  await delay(250);
  return mockSmsRecords;
}

/* ------------------------------------------------------------------ */
/* 邮件推送（第三方邮件通道 · 验证码 + 通知/营销）                        */
/* ------------------------------------------------------------------ */

export type EmailScene =
  | 'register'
  | 'bindEmail'
  | 'withdrawVerify'
  | 'deposit'
  | 'withdraw'
  | 'trade'
  | 'activity'
  | 'rebate'
  | 'kyc'
  | 'system';

export interface EmailRecord {
  id: number;
  /** 邮件类型：code=邮箱验证码；notice=通知/营销 */
  emailType: 'code' | 'notice';
  /** 收件邮箱（脱敏展示） */
  to: string;
  subject: string;
  /** 业务场景 */
  scene: EmailScene;
  /** 第三方邮件通道 */
  channel: string;
  status: 'sent' | 'sending' | 'failed';
  sendTime: string;
  /** 通知/营销正文（notice 类型，查看弹窗展示） */
  content?: string;
  /** 失败原因（通道商回执） */
  failReason?: string;
}

export const emailSceneText: Record<EmailScene, string> = {
  register: '注册验证',
  bindEmail: '绑定邮箱',
  withdrawVerify: '出金校验',
  deposit: '入金通知',
  withdraw: '出金通知',
  trade: '交易结算',
  activity: '活动通知',
  rebate: '返佣通知',
  kyc: '实名认证',
  system: '系统公告',
};

export const mockEmailRecords: EmailRecord[] = [
  { id: 301, emailType: 'code', to: 'nguy***@gmail.com', subject: '【JPM】注册验证码', scene: 'register', channel: 'SendGrid', status: 'sent', sendTime: '2026-11-05 10:02:18' },
  { id: 302, emailType: 'code', to: 'tran***@gmail.com', subject: '【JPM】绑定邮箱验证码', scene: 'bindEmail', channel: 'Amazon SES', status: 'sent', sendTime: '2026-11-04 15:40:33' },
  { id: 303, emailType: 'code', to: 'pham***@outlook.com', subject: '【JPM】出金校验验证码', scene: 'withdrawVerify', channel: 'SendGrid', status: 'sent', sendTime: '2026-11-04 16:19:07' },
  { id: 304, emailType: 'code', to: 'som***@yahoo.co.th', subject: '【JPM】注册验证码', scene: 'register', channel: 'SendGrid', status: 'failed', sendTime: '2026-11-03 19:25:41', failReason: '收件方 SMTP 退信（550 mailbox not found），请用户确认邮箱后重试' },
  {
    id: 305,
    emailType: 'notice',
    to: 'nguy***@gmail.com',
    subject: '您的入金已到账 · $5,000.00 USD',
    scene: 'deposit',
    channel: 'SendGrid',
    status: 'sent',
    sendTime: '2026-11-04 14:33:02',
    content: '尊敬的用户：您通过 Visa 卡（尾号 8821）入金的 $5,000.00 USD 已到账，首入金奖励已同步解锁。入金明细可在 APP「资产 · 入金记录」查看。如非本人操作，请立即联系在线客服。',
  },
  {
    id: 306,
    emailType: 'notice',
    to: 'tran***@gmail.com',
    subject: '出金审核结果通知 · 已通过',
    scene: 'withdraw',
    channel: 'SendGrid',
    status: 'sent',
    sendTime: '2026-11-04 16:21:15',
    content: '尊敬的用户：您的出金申请 $1,200.00 USD 已通过审核，资金预计 1 个工作日内原路退回至您的 Visa 卡（尾号 4421）。出金明细可在 APP「资产 · 出金记录」查看。',
  },
  {
    id: 307,
    emailType: 'notice',
    to: 'pham***@outlook.com',
    subject: '您的周度交易结算单（10/27 - 11/02）',
    scene: 'trade',
    channel: 'Amazon SES',
    status: 'sent',
    sendTime: '2026-11-03 09:00:00',
    content: '尊敬的用户：上周您共成交 12 笔订单（盈利单 7 笔），净盈亏 -$285.40 USD。详细结算明细请登录 APP「交易 · 历史订单」查看。理性交易，注意风险。',
  },
  {
    id: 308,
    emailType: 'notice',
    to: 'som***@yahoo.co.th',
    subject: '周末狂欢 · 入金加赠 20%',
    scene: 'activity',
    channel: 'Amazon SES',
    status: 'sent',
    sendTime: '2026-11-02 10:00:00',
    content: '11 月 7 日-9 日，入金即享 20% 加赠奖励，最高 $500.00 USD。活动期间每笔入金自动参与，奖励可在活动页实时查看。活动最终解释权归平台所有。',
  },
  {
    id: 309,
    emailType: 'notice',
    to: 'wong***@qq.com',
    subject: '客损返佣发放通知（2026-W43）',
    scene: 'rebate',
    channel: 'SendGrid',
    status: 'sent',
    sendTime: '2026-11-03 10:01:22',
    content: '尊敬的用户：您 2026-W43 的客损返佣 $98.43 USD 已发放至账户余额，返佣统计与历史记录可在 APP「资产 · 返佣记录」查看。',
  },
  {
    id: 310,
    emailType: 'notice',
    to: 'nguy***@gmail.com',
    subject: '身份认证审核结果 · 已通过',
    scene: 'kyc',
    channel: 'SendGrid',
    status: 'sending',
    sendTime: '2026-11-02 15:31:40',
    content: '尊敬的用户：您的身份认证已通过审核，入金与出金额度已提升至 $50,000.00 USD/日。感谢您的配合。',
  },
  {
    id: 311,
    emailType: 'notice',
    to: '全部注册用户（群发）',
    subject: '行情系统升级维护公告',
    scene: 'system',
    channel: 'Amazon SES',
    status: 'sent',
    sendTime: '2026-11-01 20:05:00',
    content: '平台将于 2026-11-05 02:00-04:00（GMT+7）进行行情系统升级，期间报价可能出现短暂延迟，请合理安排持仓。给您带来的不便敬请谅解。',
  },
];

/** 目标接口：GET /admin/email-records */
export async function fetchEmailRecordsMock(): Promise<EmailRecord[]> {
  await delay(250);
  return mockEmailRecords;
}

import type { Country } from './countries';

/** 开户流程各步骤 */
export type AccountOpenStep =
  | 'country'
  | 'personal'
  | 'employment'
  | 'suitability'
  | 'knowledge'
  | 'identity'
  | 'address'
  | 'done';

export const ACCOUNT_OPEN_STEPS: AccountOpenStep[] = [
  'country',
  'personal',
  'employment',
  'suitability',
  'knowledge',
  'identity',
  'address',
];

export interface AccountOpenData {
  country?: Country;
  /** 国籍（国家对象），默认跟随居住国家/地区 */
  nationality?: Country;
  /** 我不是美国公民或美国税务居民 */
  acceptNotUs: boolean;
  /** 同意隐私政策 */
  acceptPrivacy: boolean;
  /** 我不是政治敏感人物 */
  acceptNotPep: boolean;
  inviteCode?: string;
  // 个人信息
  fullName?: string;
  birthDate?: string;
  // 就业信息
  employmentStatus?: string;
  industry?: string;
  jobTitle?: string;
  /** 交易来源 */
  sourceOfFunds?: string;
  companyName?: string;
  // 适用性评估（题目 id -> 选项 value）
  investAnswers?: Record<string, string>;
  // 知识评估（题目 id -> 'true' | 'false'）
  knowledgeAnswers?: Record<string, string>;
  // 身份验证
  idType?: string;
  idNumber?: string;
  idFront?: string;
  idBack?: string;
  /** 身份验证已跳过（用于步骤顺序锁定：跳过后视为该步骤已完成） */
  identitySkipped?: boolean;
  /** 身份审核状态（服务端 user_account_open.kycStatus）：-1 未提交 / 0 待审核 / 1 已通过 / 2 已拒绝 */
  kycStatus?: number;
  /** 地址审核状态（服务端 user_account_open.addressStatus）：-1 未提交 / 0 待审核 / 1 已通过 / 2 已拒绝 */
  addressStatus?: number;
  // 地址验证
  detailAddress?: string;
  city?: string;
  zipCode?: string;
  addressProof?: string;
  /** 地址验证已跳过 */
  addressSkipped?: boolean;
}

export const DRAFT_STORAGE_KEY = 'accountOpenDraft';
export const COMPLETED_STORAGE_KEY = 'accountOpenCompleted';

/** 草稿存储 key：按用户 ID 隔离（同浏览器多账号不互见，防止他人填写内容泄露）；uid 缺失时返回 null（不读写） */
export function draftStorageKeyFor(uid: number | string | null | undefined): string | null {
  return uid == null ? null : `${DRAFT_STORAGE_KEY}:${uid}`;
}

/** 从本地登录态同步读取当前用户 ID（AuthContext 异步初始化期间也可用，避免首帧丢草稿） */
export function currentDraftUid(): number | string | null {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null')?.id ?? null;
  } catch {
    return null;
  }
}

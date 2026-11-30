import { apiClient, extractData, isSuccessResponse } from '../../utils/api';
import { COUNTRIES, type Country } from './countries';
import type { AccountOpenData, AccountOpenStep } from './types';
import { getCurrentLanguage, tx } from '../../i18n/text';

/** 后端 user_account_open 记录（草稿/审核状态） */
export interface AccountOpenRecord {
  id?: number;
  userId?: number;
  country: string | null;
  nationality: string | null;
  acceptNotUs: number | boolean | null;
  acceptPrivacy: number | boolean | null;
  acceptNotPep: number | boolean | null;
  inviteCode: string | null;
  fullName: string | null;
  birthDate: string | null;
  language: string | null;
  employmentStatus: string | null;
  industry: string | null;
  jobTitle: string | null;
  sourceOfFunds: string | null;
  companyName: string | null;
  investAnswers: Record<string, string> | null;
  knowledgeAnswers: Record<string, string> | null;
  idType: string | null;
  idNumber: string | null;
  idFront: string | null;
  idBack: string | null;
  selfie: string | null;
  identitySkipped: number | null;
  detailAddress: string | null;
  city: string | null;
  zipCode: string | null;
  addressProof: string | null;
  addressSkipped: number | null;
  kycStatus: number; // -1 未提交 / 0 待审核 / 1 已通过 / 2 已拒绝
  kycRemark: string | null;
  addressStatus: number;
  addressRemark: string | null;
  currentStep: string | null;
  submitted: number | null;
  submitTime: string | null;
  updateTime: string | null;
}

/**
 * 服务端历史数据兼容：老版本/管理端写入的国家名与当前 COUNTRIES 不完全一致（如「中国大陆」vs 列表中的「中国」）。
 * 映射失败会导致 recordToData 返回 country: undefined，进而抹掉用户已选国家、把身份验证深链 clamp 回国家步骤。
 */
const COUNTRY_NAME_ALIASES: Record<string, string> = {
  '中国大陆': '中国',
  '阿联酋': '阿拉伯联合酋长国',
};

function findCountryByName(name?: string | null): Country | undefined {
  if (!name) return undefined;
  const candidates = [name, COUNTRY_NAME_ALIASES[name], name.replace(/\s+/g, '')].filter(Boolean) as string[];
  return COUNTRIES.find((country) => candidates.some((candidate) => candidate === country.zh || candidate === country.en));
}

function boolOf(value: number | boolean | null | undefined): boolean {
  return value === 1 || value === true;
}

/** 后端记录 → H5 表单数据 */
export function recordToData(record: AccountOpenRecord): Partial<AccountOpenData> {
  return {
    country: findCountryByName(record.country),
    nationality: findCountryByName(record.nationality) ?? findCountryByName(record.country),
    acceptNotUs: record.acceptNotUs == null ? true : boolOf(record.acceptNotUs),
    acceptPrivacy: record.acceptPrivacy == null ? true : boolOf(record.acceptPrivacy),
    acceptNotPep: record.acceptNotPep == null ? true : boolOf(record.acceptNotPep),
    inviteCode: record.inviteCode ?? undefined,
    fullName: record.fullName ?? undefined,
    birthDate: record.birthDate ?? undefined,
    employmentStatus: record.employmentStatus ?? undefined,
    industry: record.industry ?? undefined,
    jobTitle: record.jobTitle ?? undefined,
    sourceOfFunds: record.sourceOfFunds ?? undefined,
    companyName: record.companyName ?? undefined,
    investAnswers: record.investAnswers ?? {},
    knowledgeAnswers: record.knowledgeAnswers ?? {},
    idType: record.idType ?? undefined,
    idNumber: record.idNumber ?? undefined,
    idFront: record.idFront ?? undefined,
    idBack: record.idBack ?? undefined,
    identitySkipped: record.identitySkipped ? true : undefined,
    kycStatus: typeof record.kycStatus === 'number' ? record.kycStatus : undefined,
    addressStatus: typeof record.addressStatus === 'number' ? record.addressStatus : undefined,
    detailAddress: record.detailAddress ?? undefined,
    city: record.city ?? undefined,
    zipCode: record.zipCode ?? undefined,
    addressProof: record.addressProof ?? undefined,
    addressSkipped: record.addressSkipped ? true : undefined,
  };
}

/**
 * 同步冷却退避：后端不可用时（如本地未启动 MySQL/Redis）避免频繁失败请求刷控制台日志。
 * 首次失败后 60s 内不再尝试，期间草稿由 localStorage 兜底；后端恢复后自动继续同步。
 */
let syncCooldownUntil = 0;
const SYNC_COOLDOWN_MS = 60_000;
const inCooldown = () => Date.now() < syncCooldownUntil;

/** 读取当前用户的开户草稿/审核状态（未登录或接口异常时返回 null） */
export async function fetchAccountOpen(): Promise<AccountOpenRecord | null> {
  if (!localStorage.getItem('token') || inCooldown()) return null;
  try {
    const response = await apiClient.get('/user/account-open');
    if (!isSuccessResponse(response)) return null;
    return extractData<AccountOpenRecord>(response);
  } catch {
    syncCooldownUntil = Date.now() + SYNC_COOLDOWN_MS;
    return null;
  }
}

/** 每步自动保存草稿（静默失败，本地 localStorage 兜底） */
export async function saveAccountOpenDraft(payload: {
  step: AccountOpenStep;
  data: Record<string, unknown>;
  identitySkipped?: boolean;
  addressSkipped?: boolean;
  /** 显式提交标记：仅在用户点击"下一步/重新提交/提交"时携带，后端据此进入审核流 */
  submitIdentity?: boolean;
  submitAddress?: boolean;
}): Promise<AccountOpenRecord | null> {
  if (!localStorage.getItem('token') || inCooldown()) return null;
  try {
    const response = await apiClient.post('/user/account-open', payload);
    if (!isSuccessResponse(response)) return null;
    return extractData<AccountOpenRecord>(response);
  } catch {
    syncCooldownUntil = Date.now() + SYNC_COOLDOWN_MS;
    return null;
  }
}

/** 保存草稿前序列化 H5 表单数据 */
export function serializeDraft(
  data: AccountOpenData,
  step: AccountOpenStep,
  skipFlags?: { identitySkipped?: boolean; addressSkipped?: boolean },
  submitFlags?: { submitIdentity?: boolean; submitAddress?: boolean },
) {
  return {
    step,
    data: {
      country: data.country?.zh ?? undefined,
      nationality: data.nationality?.zh ?? data.country?.zh ?? undefined,
      acceptNotUs: data.acceptNotUs,
      acceptPrivacy: data.acceptPrivacy,
      acceptNotPep: data.acceptNotPep,
      inviteCode: data.inviteCode,
      fullName: data.fullName,
      birthDate: data.birthDate,
      language: getCurrentLanguage(),
      employmentStatus: data.employmentStatus,
      industry: data.industry,
      jobTitle: data.jobTitle,
      sourceOfFunds: data.sourceOfFunds,
      companyName: data.companyName,
      investAnswers: data.investAnswers,
      knowledgeAnswers: data.knowledgeAnswers,
      idType: data.idType,
      idNumber: data.idNumber,
      idFront: data.idFront,
      idBack: data.idBack,
      detailAddress: data.detailAddress,
      city: data.city,
      zipCode: data.zipCode,
      addressProof: data.addressProof,
    },
    ...(skipFlags ?? {}),
    ...(submitFlags ?? {}),
  };
}

/** KYC / 地址审核状态辅助 */
export const KYC_REJECTED = 2;
export const ADDRESS_REJECTED = 2;

/**
 * 按开户流程顺序推算第一个未完成节点（服务端 currentStep 只是用户停留页，
 * 用户可能直接深链跳步，入口跳转/展示必须以各节点资料与审核状态为准）：
 * country → personal → employment → suitability → knowledge → identity → address
 * 审核中(0)/已通过(1)视为该节点已完成，未提交(-1)/已拒绝(2)视为未完成
 *
 * skipCountsAsDone（默认 true）：跳过身份/地址验证是否视为该节点已完成。
 * 流程内步骤锁定/门禁用默认值（跳过即放行）；「我的」页开户入口传 false——
 * 用户跳过后若始终未提交认证材料，需要保留入口引导其后续补充认证。
 *
 * pendingCountsAsDone（默认 true）：审核中(0)是否视为该节点已完成。
 * 「我的」页开户入口传 false——只有身份/地址验证审核通过(1)才推进到下一节点；
 * 跳过、审核中、审核不通过都属于未完成，入口持续停留并引导用户处理。
 */
export function resolveFirstIncompleteStep(
  record?: Partial<AccountOpenRecord> | null,
  opts?: { skipCountsAsDone?: boolean; pendingCountsAsDone?: boolean },
): AccountOpenStep {
  const skipCountsAsDone = opts?.skipCountsAsDone ?? true;
  const pendingCountsAsDone = opts?.pendingCountsAsDone ?? true;
  if (!record) return 'country';
  if (skipCountsAsDone && record.submitted) return 'done';
  if (!record.country) return 'country';
  if (!record.fullName || !record.birthDate) return 'personal';
  if (!record.employmentStatus) return 'employment';
  if (!record.investAnswers || Object.keys(record.investAnswers).length === 0) return 'suitability';
  if (!record.knowledgeAnswers || Object.keys(record.knowledgeAnswers).length === 0) return 'knowledge';
  const identityDone =
    (skipCountsAsDone && Boolean(record.identitySkipped)) ||
    (pendingCountsAsDone && record.kycStatus === 0) ||
    record.kycStatus === 1;
  if (!identityDone) return 'identity';
  const addressDone =
    (skipCountsAsDone && Boolean(record.addressSkipped)) ||
    (pendingCountsAsDone && record.addressStatus === 0) ||
    record.addressStatus === 1;
  if (!addressDone) return 'address';
  return 'done';
}

/**
 * 「我的」页开户入口：身份/地址验证审核被拒绝时返回对应节点，
 * 用于把入口文案切换为「身份认证被拒绝/地址验证被拒绝」并展示拒绝标识。
 */
export function resolveEntryStepRejection(
  record?: Partial<AccountOpenRecord> | null,
): 'identity' | 'address' | null {
  if (!record) return null;
  if (record.kycStatus === KYC_REJECTED) return 'identity';
  if (record.addressStatus === ADDRESS_REJECTED) return 'address';
  return null;
}

/** 开户流程节点深链路径（country 第一步不带 step 参数） */
export function accountOpenStepPath(step: AccountOpenStep): string {
  return step === 'country' ? '/account-open' : `/account-open?step=${step}`;
}

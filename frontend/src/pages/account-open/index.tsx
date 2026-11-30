import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CircleAlert, X } from 'lucide-react';
import { AwardMarquee, NewbiePlanCard } from './AwardBanner';
import { CountryInfoStep } from './steps/CountryInfoStep';
import { EmploymentStep, PersonalInfoStep, type EmploymentView } from './steps/BasicSteps';
import { KnowledgeStep, SuitabilityStep, type SuitabilityView } from './steps/AssessSteps';
import { AddressStep, DoneStep, IdentityStep } from './steps/VerifySteps';
import {
  ACCOUNT_OPEN_STEPS,
  COMPLETED_STORAGE_KEY,
  DRAFT_STORAGE_KEY,
  currentDraftUid,
  draftStorageKeyFor,
  type AccountOpenData,
  type AccountOpenStep,
} from './types';
import {
  KYC_REJECTED,
  ADDRESS_REJECTED,
  fetchAccountOpen,
  recordToData,
  saveAccountOpenDraft,
  serializeDraft,
  type AccountOpenRecord,
} from './service';
import { tx } from '../../i18n/text';
import { useAuth } from '../../contexts/AuthContext';
import { Toast } from '../../components/Toast';
import { track } from '../../utils/track';

const DRAFT_VERSION = 'v1';

function loadDraft(): { step: AccountOpenStep; data: AccountOpenData } | null {
  try {
    // 旧版共享草稿 key（无用户隔离，存在跨账号泄露风险）：一次性清理，不再读取
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    const key = draftStorageKeyFor(currentDraftUid());
    if (!key) return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.version !== DRAFT_VERSION || !parsed?.data) return null;
    return { step: parsed.step, data: parsed.data };
  } catch {
    return null;
  }
}

function saveDraft(step: AccountOpenStep, data: AccountOpenData) {
  try {
    const key = draftStorageKeyFor(currentDraftUid());
    if (!key) return;
    localStorage.setItem(key, JSON.stringify({ version: DRAFT_VERSION, step, data }));
  } catch {
    // 忽略存储异常（如隐私模式）
  }
}

const DEFAULT_DATA: AccountOpenData = {
  acceptNotUs: true,
  acceptPrivacy: true,
  acceptNotPep: true,
};

/** 各步骤完成条件：前置步骤未完成（数据未保存）时，后置步骤不可进入 */
function isStepComplete(step: AccountOpenStep, data: AccountOpenData): boolean {
  switch (step) {
    case 'country':
      return Boolean(data.country);
    case 'personal':
      return Boolean(data.fullName?.trim() && data.birthDate);
    case 'employment': {
      if (!data.employmentStatus || !data.sourceOfFunds) return false;
      const employed = data.employmentStatus === 'employed' || data.employmentStatus === 'selfEmployed';
      // 在职/自营需行业与职位，其余状态只需交易来源
      return employed ? Boolean(data.industry && data.jobTitle) : true;
    }
    case 'suitability': {
      const answers = data.investAnswers ?? {};
      return Boolean(answers.goal) && ['income', 'savings', 'annualInvest'].some((key) => answers[key] !== undefined);
    }
    case 'knowledge': {
      // 与 KnowledgeStep 展示口径一致：答案默认选中"正确"，未作答按默认值判定，
      // 否则出现"界面已选中/按钮可点，点下一步却被顺序锁定弹回"的假死
      const answers = data.knowledgeAnswers ?? {};
      const answerOf = (id: 'q1' | 'q2') => answers[id] ?? 'true';
      return answerOf('q1') === 'true' && answerOf('q2') === 'true';
    }
    case 'identity':
      // 护照只有资料页：不要求上传背面（与身份验证页校验口径保持一致）
      return Boolean(data.identitySkipped || (data.idType && data.idNumber && data.idFront
        && (data.idType === 'passport' || data.idBack)));
    case 'address':
      return Boolean(data.addressSkipped || (data.detailAddress && data.city && data.addressProof));
    case 'done':
      return true;
    default:
      return false;
  }
}

/** 最早一个未完成的步骤（步骤顺序锁定的上限：不能早于它进入后置步骤） */
function firstIncompleteStep(data: AccountOpenData): AccountOpenStep {
  for (const step of ACCOUNT_OPEN_STEPS) {
    if (!isStepComplete(step, data)) return step;
  }
  return 'address';
}

/**
 * H5 开户流程
 * 注册/登录后进入：国家信息 → 个人信息 → 就业信息 → 适用性评估 → 知识评估 → 身份验证 → 地址验证
 * 支持步骤深链：/account-open?step=personal|employment|suitability|identity|address
 * （新手启航计划"开户"类任务按步骤直达；参数合法时优先于草稿进度）
 * 草稿持久化到 localStorage，完成后标记 accountOpenCompleted
 */
export default function AccountOpen() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // 登录用户：/user/info 聚合信息（含 KYC 审核状态）
  const { user } = useAuth();
  const draft = loadDraft();
  // 合并默认值后的草稿数据（用于步骤顺序锁定）
  const draftData: AccountOpenData = { ...DEFAULT_DATA, ...(draft?.data ?? {}) };
  // 步骤顺序锁定：最早一个未完成的步骤（前置未保存数据时，后置步骤不可进入）
  const maxStepIndex = ACCOUNT_OPEN_STEPS.indexOf(firstIncompleteStep(draftData));
  const clampStep = (target: AccountOpenStep): AccountOpenStep => {
    if (target === 'done') return target; // 开通成功页仅由流程内跳转/草稿恢复进入
    const index = ACCOUNT_OPEN_STEPS.indexOf(target);
    return index > maxStepIndex ? ACCOUNT_OPEN_STEPS[maxStepIndex] : target;
  };
  // 深链步骤参数：合法时作为初始步骤（覆盖草稿），否则恢复草稿或从头开始；均受顺序锁定约束
  const stepParam = searchParams.get('step');
  const requestedStep = ACCOUNT_OPEN_STEPS.includes(stepParam as AccountOpenStep)
    ? (stepParam as AccountOpenStep)
    : (draft?.step as AccountOpenStep | undefined) ?? 'country';
  const initialStep = clampStep(requestedStep);
  const [step, setStep] = useState<AccountOpenStep>(
    ACCOUNT_OPEN_STEPS.includes(initialStep) || initialStep === 'done' ? initialStep : 'country',
  );
  // 就业信息当前子页面（main/industry/position/source），供顶部返回按钮回退
  const [employmentView, setEmploymentView] = useState<EmploymentView>('main');
  // 适用性评估当前子页面（goal/assets）
  const [suitabilityView, setSuitabilityView] = useState<SuitabilityView>('goal');
  const [data, setData] = useState<AccountOpenData>(draftData);
  // 服务端开户记录（含 KYC/地址审核状态，用于拒绝后重提提示）
  const [record, setRecord] = useState<AccountOpenRecord | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);

  // 运行时兜底：服务端草稿恢复/数据变化后，当前步骤超过顺序锁定上限时回落
  useEffect(() => {
    if (step === 'done') return;
    const allowed = ACCOUNT_OPEN_STEPS.indexOf(firstIncompleteStep(data));
    const index = ACCOUNT_OPEN_STEPS.indexOf(step);
    if (index > allowed) {
      setStep(ACCOUNT_OPEN_STEPS[allowed]);
    }
  }, [step, data]);

  // 草稿同步状态：仅当用户实际操作过（update/跳转）后才向服务端保存
  const dirtyRef = useRef(false);
  const skipFlagsRef = useRef<{ identitySkipped?: boolean; addressSkipped?: boolean }>({});
  // 显式提交标记：身份/地址验证步骤点击主按钮时置位，随下一次草稿保存发送（见自动保存 effect）
  const submitFlagsRef = useRef<{ submitIdentity?: boolean; submitAddress?: boolean }>({});
  const hydratingRef = useRef(true);
  // 首次进入是否来自本地草稿续填（kyc_step_view 的 resumed_from_draft 标记，只标一次）
  const resumedFromDraftRef = useRef(Boolean(draft?.step));

  // 拉取服务端草稿（登录后）：优先恢复服务端进度与审核状态
  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      if (!localStorage.getItem('token')) {
        hydratingRef.current = false;
        return;
      }
      const remote = await fetchAccountOpen();
      if (cancelled) return;
      if (remote) {
        setRecord(remote);
        const remoteData = recordToData(remote);
        // 服务端字段缺失/映射失败时为 undefined（如历史国家名无法匹配列表），
        // 不能覆盖本地已填值，否则会抹掉用户已选国家、把身份验证深链 clamp 回国家步骤
        const remotePatch = Object.fromEntries(
          Object.entries(remoteData).filter(([, value]) => value !== undefined),
        );
        setData((previous) => ({ ...previous, ...remotePatch }));
        // 服务端数据合并后的顺序锁定上限：初始渲染时本地草稿可能过时/为空，
        // 导致合法深链（如 profile 入口 ?step=knowledge）被误 clamp 到前序步骤，这里重新评估
        const merged = { ...DEFAULT_DATA, ...(draft?.data ?? {}), ...remotePatch };
        const allowedIndex = ACCOUNT_OPEN_STEPS.indexOf(firstIncompleteStep(merged));
        const wantedIndex = stepParam ? ACCOUNT_OPEN_STEPS.indexOf(stepParam as AccountOpenStep) : -1;
        const deepLinkAllowed = wantedIndex >= 0 && wantedIndex <= allowedIndex;
        if (remote.submitted) {
          // 开户资料已提交：流程全部走完，国籍等资料不可再改动，直接显示开通成功页；
          // 例外：身份/地址验证此前点过"跳过"时，允许通过深链入口（我的页"完成身份/地址验证"）补充认证
          if (deepLinkAllowed && (stepParam === 'identity' || stepParam === 'address')) {
            setStep(stepParam as AccountOpenStep);
          } else {
            setStep('done');
          }
        } else if (!stepParam) {
          const remoteStep = ACCOUNT_OPEN_STEPS.includes(remote.currentStep as AccountOpenStep)
            ? (remote.currentStep as AccountOpenStep)
            : null;
          // 恢复服务端停留步骤，但不得越过服务端数据判定的顺序上限
          if (remoteStep && ACCOUNT_OPEN_STEPS.indexOf(remoteStep) <= allowedIndex) {
            setStep(remoteStep);
          }
        } else if (deepLinkAllowed) {
          setStep(stepParam as AccountOpenStep);
        }
      }
      // 邀请落地页（/r/:code）捕获的邀请码预填：草稿恢复后仍为空时带入
      const pendingInvite = (localStorage.getItem('jpm_pending_invite_code') || '').trim();
      if (pendingInvite) {
        setData((previous) => {
          const remoteCode = remote?.inviteCode ?? undefined;
          return previous.inviteCode || remoteCode ? previous : { ...previous, inviteCode: pendingInvite };
        });
      }
      hydratingRef.current = false;
    };
    void hydrate();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 每步自动保存草稿到服务端（600ms 防抖；静默失败由本地 localStorage 兜底）
  useEffect(() => {
    saveDraft(step, data);
    if (hydratingRef.current || !dirtyRef.current || !localStorage.getItem('token')) {
      return;
    }
    const timer = setTimeout(async () => {
      dirtyRef.current = false;
      const skipFlags = { ...skipFlagsRef.current };
      skipFlagsRef.current = {};
      // 显式提交标记：用户在身份/地址验证步骤点击主按钮时置位，随本次保存发送，
      // 后端据此把 KYC/地址审核从未提交/已拒绝推进到审核流；保存失败则保留待重试
      const submitFlags = { ...submitFlagsRef.current };
      const saved = await saveAccountOpenDraft(serializeDraft(data, step, skipFlags, submitFlags));
      if (saved) {
        submitFlagsRef.current = {};
        setRecord(saved);
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [step, data]);

  const update = (patch: Partial<AccountOpenData>) => {
    dirtyRef.current = true;
    setData((previous) => ({ ...previous, ...patch }));
  };

  // kyc_step_view：向导每步曝光（分步漏斗定位卡点）；从草稿续填时打 resumed_from_draft 标记
  useEffect(() => {
    track('kyc_step_view', {
      step,
      resumed_from_draft: resumedFromDraftRef.current,
    });
    if (resumedFromDraftRef.current) {
      resumedFromDraftRef.current = false;
    }
  }, [step]);

  const goNext = () => {
    dirtyRef.current = true;
    // kyc_step_complete：当前步骤完成（分步漏斗分子）
    track('kyc_step_complete', { step });
    const index = ACCOUNT_OPEN_STEPS.indexOf(step);
    if (index >= 0 && index < ACCOUNT_OPEN_STEPS.length - 1) {
      setStep(ACCOUNT_OPEN_STEPS[index + 1]);
      setEmploymentView('main');
      setSuitabilityView('goal');
      return;
    }
    // 最后一步（地址验证）完成 → 开通成功页
    setStep('done');
  };

  const goBack = () => {
    dirtyRef.current = true;
    // 就业信息子页面：顶部返回按钮先回退子页面
    if (step === 'employment' && employmentView !== 'main') {
      if (employmentView === 'industry') {
        setEmploymentView('main');
      } else if (employmentView === 'position') {
        setEmploymentView('industry');
      } else if (employmentView === 'source') {
        const employed = data.employmentStatus === 'employed' || data.employmentStatus === 'selfEmployed';
        setEmploymentView(employed ? 'position' : 'main');
      }
      return;
    }
    // 适用性评估子页面：资产信息回退到开户目的页
    if (step === 'suitability' && suitabilityView !== 'goal') {
      setSuitabilityView('goal');
      return;
    }
    const index = ACCOUNT_OPEN_STEPS.indexOf(step);
    if (index > 0) {
      setStep(ACCOUNT_OPEN_STEPS[index - 1]);
      setEmploymentView('main');
      setSuitabilityView('goal');
      return;
    }
    // 第一步（国籍选择）是 APP 使用的强制门槛：未选择国籍不允许退出开户流程
    if (index === 0 && !user?.country) {
      return;
    }
    navigate(-1);
  };

  /**
   * 离开开户流程（X 关闭 / 开通成功后跳转）
   * 先把当前草稿同步到服务端（下次进入自动续到对应步骤），再跳转目标页；
   * 不做门禁拦截：产品要求顶部「关闭」始终可关闭流程进入 APP，不阻碍用户
   */
  const leaveTo = async (path: string) => {
    try {
      if (localStorage.getItem('token')) {
        await saveAccountOpenDraft(serializeDraft(data, step, skipFlagsRef.current, submitFlagsRef.current));
        submitFlagsRef.current = {};
      }
    } catch {
      // 同步失败仍跳转，草稿下次进入开户流程时可再同步
    }
    localStorage.setItem(COMPLETED_STORAGE_KEY, '1');
    const draftKey = draftStorageKeyFor(currentDraftUid());
    if (draftKey) localStorage.removeItem(draftKey);
    navigate(path, { replace: true });
  };

  // X 关闭：保存草稿后直接进入 APP（不阻碍用户）
  const finish = () => {
    void leaveTo('/market');
  };

  const goDeposit = () => {
    // deposit_entry_click：开户完成页 → 入金引导入口
    track('deposit_entry_click', { entry_source: 'account_open_done' });
    void leaveTo('/deposit');
  };

  // 身份验证/地址验证跳过 → 直接进入开通成功页（记录跳过标记，供后台展示）
  const skipToDone = (kind: 'identity' | 'address') => {
    dirtyRef.current = true;
    if (kind === 'identity') skipFlagsRef.current.identitySkipped = true;
    else skipFlagsRef.current.addressSkipped = true;
    setStep('done');
  };

  /** 审核被拒绝提示条（KYC/地址）：展示原因，引导重新提交 */
  const renderRejectBanner = () => {
    if (step === 'identity' && record?.kycStatus === KYC_REJECTED) {
      return (
        <div className="relative mb-6 flex items-start gap-2 rounded-[16px] border border-[#f87171]/30 bg-[#f87171]/10 px-4 py-3">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#f87171]" />
          <div className="text-[13px] leading-5 text-[#f87171]">
            {tx('您的实名认证未通过，请更新证件信息后重新提交')}
            {record.kycRemark ? `（${tx('拒绝原因')}：${tx(record.kycRemark)}）` : ''}
          </div>
        </div>
      );
    }
    if (step === 'address' && record?.addressStatus === ADDRESS_REJECTED) {
      return (
        <div className="relative mb-6 flex items-start gap-2 rounded-[16px] border border-[#f87171]/30 bg-[#f87171]/10 px-4 py-3">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#f87171]" />
          <div className="text-[13px] leading-5 text-[#f87171]">
            {tx('您的地址验证未通过，请更新地址证明后重新提交')}
            {record.addressRemark ? `（${tx('拒绝原因')}：${tx(record.addressRemark)}）` : ''}
          </div>
        </div>
      );
    }
    return null;
  };

  const renderStep = () => {
    const stepProps = { data, update, onNext: goNext, onBack: goBack };
    switch (step) {
      case 'country':
        return <CountryInfoStep {...stepProps} />;
      case 'personal':
        return <PersonalInfoStep {...stepProps} />;
      case 'employment':
        return (
          <EmploymentStep
            {...stepProps}
            view={employmentView}
            onViewChange={setEmploymentView}
          />
        );
      case 'suitability':
        return (
          <SuitabilityStep
            {...stepProps}
            view={suitabilityView}
            onViewChange={setSuitabilityView}
          />
        );
      case 'knowledge':
        return <KnowledgeStep {...stepProps} />;
      case 'identity':
        return (
          <IdentityStep
            {...stepProps}
            onSkip={() => skipToDone('identity')}
            // 点击"下一步/重新提交"= 显式提交：随下一次草稿保存携带 submitIdentity，
            // 后端据此把 KYC 推进审核流（未提交→待审核，已拒绝→重新审核）
            onNext={() => {
              submitFlagsRef.current.submitIdentity = true;
              goNext();
            }}
          />
        );
      case 'address':
        return (
          <AddressStep
            {...stepProps}
            onSkip={() => skipToDone('address')}
            // 点击"提交"= 显式提交：随下一次草稿保存携带 submitAddress，推进地址审核流
            onNext={() => {
              submitFlagsRef.current.submitAddress = true;
              goNext();
            }}
          />
        );
      case 'done':
        return <DoneStep onDeposit={goDeposit} />;
      default:
        return <CountryInfoStep {...stepProps} />;
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-white">
      <div className="relative mx-auto min-h-screen w-full max-w-md overflow-hidden bg-[#09090b] px-5 pb-16 pt-4">
        <div className="pointer-events-none absolute start-1/2 top-0 h-56 w-56 -translate-x-1/2 rtl:translate-x-1/2 rounded-full bg-[#6c48f5]/18 blur-[90px]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-white/[0.02] to-transparent" />

        {/* 顶部导航（开通成功页返回按钮 → 市场页）
            国家信息/个人信息步骤不显示返回：国籍一旦选择即锁定，不可回退修改 */}
        <div className="relative flex items-center justify-between">
          {step === 'done' ? (
            <button
              type="button"
              onClick={() => void leaveTo('/market')}
              className="flex h-10 w-10 items-center justify-center rounded-full text-white/80 transition hover:bg-white/[0.06]"
            >
              <ArrowLeft className="rtl:rotate-180 h-5 w-5"  />
            </button>
          ) : step === 'country' || step === 'personal' ? (
            <div className="h-10 w-10" />
          ) : (
            <button
              type="button"
              onClick={goBack}
              className="flex h-10 w-10 items-center justify-center rounded-full text-white/80 transition hover:bg-white/[0.06]"
            >
              <ArrowLeft className="rtl:rotate-180 h-5 w-5"  />
            </button>
          )}
          <div className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[16px] font-semibold text-white">
            {tx('开户')}
          </div>
          {/* 开通成功页：去除关闭按钮；国家信息步骤：不可跳过（须先选国家/地区） */}
          <div className="flex items-center gap-1">
            {step !== 'done' && step !== 'country' && (
              <button
                type="button"
                onClick={finish}
                className="flex h-10 w-10 items-center justify-center rounded-full text-white/80 transition hover:bg-white/[0.06]"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>

        {/* 平台奖项横幅：开户流程每个步骤顶部均展示；新手启航计划仅在首屏展示 */}
        <div className="relative mb-6">
          <AwardMarquee />
        </div>
        {step === 'country' && (
          <div className="relative mb-8">
            <NewbiePlanCard />
          </div>
        )}
        {renderRejectBanner()}
        {renderStep()}
        {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      </div>
    </div>
  );
}

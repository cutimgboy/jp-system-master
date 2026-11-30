import { useEffect, useState } from 'react';
import { Clock, CheckCircle2 } from 'lucide-react';
import { NewbiePlanCard } from '../AwardBanner';
import { Confetti } from '../../../components/Confetti';
import { FieldLabel, StepHeader, UploadBox } from './shared';
import { OptionChips, PrimaryButton, TextField } from './CountryInfoStep';
import { StepFooter } from './BasicSteps';
import type { AccountOpenData } from '../types';
import { tx } from '../../../i18n/text';

interface StepProps {
  data: AccountOpenData;
  update: (patch: Partial<AccountOpenData>) => void;
  onNext: () => void;
  onBack: () => void;
  /** 跳过验证，直接进入开通成功页 */
  onSkip?: () => void;
}

/** 身份验证 */
export function IdentityStep({ data, update, onNext, onSkip }: StepProps) {
  const [error, setError] = useState('');
  // 审核态：待审核（0）/ 已通过（1）→ 表单只读 + 状态提示，隐藏底部"跳过"
  const pendingReview = data.kycStatus === 0;
  const approved = data.kycStatus === 1;
  // 已拒绝（2）→ 可编辑重提：按钮文案改为"重新提交"，且不允许跳过
  const rejected = data.kycStatus === 2;
  const readOnly = pendingReview || approved;
  // 进入身份验证页：证件类型默认选中「身份证」（未填写过时）
  useEffect(() => {
    if (!data.idType) update({ idType: 'idCard' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 护照只有资料页，背面不强制上传；身份证/驾驶证仍需上传正反面
  const needIdBack = data.idType !== 'passport';
  const valid = Boolean(data.idType && data.idNumber?.trim() && data.idFront && (!needIdBack || data.idBack));

  return (
    <div>
      <StepHeader title={tx('身份验证')} subtitle={tx('请上传您的身份证件照片，我们将用于实名认证')} />
      {pendingReview && (
        <div className="mt-4 flex items-center gap-2.5 rounded-[14px] border border-[#92400e]/60 bg-[#2a1f0e] px-4 py-3 text-sm text-[#fcd34d]">
          <Clock className="h-4 w-4 shrink-0" />
          {tx('身份验证材料已提交，正在审核中，请耐心等待')}
        </div>
      )}
      {approved && (
        <div className="mt-4 flex items-center gap-2.5 rounded-[14px] border border-[#166534]/60 bg-[#0f1f14] px-4 py-3 text-sm text-[#86efac]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {tx('身份验证已审核通过，无需再次提交')}
        </div>
      )}
      <div className={`mt-8 space-y-5 ${readOnly ? 'pointer-events-none opacity-60' : ''}`}>
        <div>
          <FieldLabel>{tx('证件名称')}</FieldLabel>
          <div className="rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-4">
            <div className="text-[16px] text-white">{data.fullName?.trim() || tx('请先在个人信息中填写完整名称')}</div>
          </div>
          <div className="mt-2 text-[12px] text-white/35">{tx('证件信息需与认证名称保持一致，请确保证件上的姓名与上方一致')}</div>
        </div>
        <div>
          <FieldLabel>{tx('证件类型')}</FieldLabel>
          <OptionChips
            value={data.idType}
            onChange={(v) => update({ idType: v })}
            options={[
              { value: 'idCard', label: tx('身份证') },
              { value: 'passport', label: tx('护照') },
              { value: 'driverLicense', label: tx('驾驶证') },
            ]}
          />
        </div>
        <div>
          <FieldLabel>{tx('证件号码')}</FieldLabel>
          <TextField value={data.idNumber} onChange={(v) => update({ idNumber: v })} placeholder={tx('请输入证件号码')} maxLength={30} />
        </div>
        <div>
          <FieldLabel>{tx('证件照片')}</FieldLabel>
          <div className={needIdBack ? 'grid grid-cols-2 gap-3' : ''}>
            <UploadBox value={data.idFront} onChange={(v) => update({ idFront: v })} label={tx('证件正面')} />
            {needIdBack && <UploadBox value={data.idBack} onChange={(v) => update({ idBack: v })} label={tx('证件反面')} />}
          </div>
          <div className="mt-2 text-[12px] text-white/35">{tx('请上传清晰、完整的证件照片，边角无遮挡')}</div>
        </div>
      </div>
      <StepFooter
        error={error}
        valid={valid}
        // 被拒绝后重提：按钮文案改为"重新提交"，提示用户本次提交会重新进入审核
        nextLabel={rejected ? tx('重新提交') : undefined}
        // 待审核/已通过/已拒绝态隐藏"跳过"：材料已进入审核流程、已生效或需重新提交，跳过会造成状态混乱
        onSkip={readOnly || rejected ? undefined : onSkip}
        onNext={() => {
          setError('');
          onNext();
        }}
      />
    </div>
  );
}

/** 地址验证 */
export function AddressStep({ data, update, onNext, onSkip }: StepProps) {
  const [error, setError] = useState('');
  // 审核态：待审核（0）/ 已通过（1）→ 表单只读 + 状态提示，禁止提交、隐藏底部"跳过"
  const pendingReview = data.addressStatus === 0;
  const approved = data.addressStatus === 1;
  // 已拒绝（2）→ 可编辑重提：按钮文案改为"重新提交"，且不允许跳过
  const rejected = data.addressStatus === 2;
  const readOnly = pendingReview || approved;
  const valid = Boolean(data.detailAddress?.trim() && data.city?.trim() && data.zipCode?.trim() && data.addressProof);

  return (
    <div>
      <StepHeader title={tx('地址验证')} subtitle={tx('请填写您的居住地址并上传地址证明')} />
      {pendingReview && (
        <div className="mt-4 flex items-center gap-2.5 rounded-[14px] border border-[#92400e]/60 bg-[#2a1f0e] px-4 py-3 text-sm text-[#fcd34d]">
          <Clock className="h-4 w-4 shrink-0" />
          {tx('地址验证材料已提交，正在审核中，请耐心等待')}
        </div>
      )}
      {approved && (
        <div className="mt-4 flex items-center gap-2.5 rounded-[14px] border border-[#166534]/60 bg-[#0f1f14] px-4 py-3 text-sm text-[#86efac]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {tx('地址验证已审核通过，无需再次提交')}
        </div>
      )}
      <div className={`mt-8 space-y-5 ${readOnly ? 'pointer-events-none opacity-60' : ''}`}>
        <div>
          <FieldLabel>{tx('详细地址')}</FieldLabel>
          <TextField value={data.detailAddress} onChange={(v) => update({ detailAddress: v })} placeholder={tx('街道、门牌号、公寓、单元等')} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <FieldLabel>{tx('城市')}</FieldLabel>
            <TextField value={data.city} onChange={(v) => update({ city: v })} placeholder={tx('请输入城市')} />
          </div>
          <div>
            <FieldLabel>{tx('邮政编码')}</FieldLabel>
            <TextField value={data.zipCode} onChange={(v) => update({ zipCode: v })} placeholder={tx('请输入邮政编码')} maxLength={12} />
          </div>
        </div>
        <div>
          <FieldLabel>{tx('地址证明')}</FieldLabel>
          <UploadBox value={data.addressProof} onChange={(v) => update({ addressProof: v })} label={tx('上传地址证明')} />
          <div className="mt-2 text-[12px] leading-[18px] text-white/35">
            {tx('近3个月内的水电账单、银行对账单或政府信函，需显示您的姓名与地址')}
          </div>
        </div>
      </div>
      <StepFooter
        error={error}
        // 审核态禁止提交：置灰提交按钮
        valid={readOnly ? false : valid}
        // 被拒绝后重提：按钮文案改为"重新提交"，提示用户本次提交会重新进入审核
        nextLabel={rejected ? tx('重新提交') : tx('提交')}
        // 待审核/已通过/已拒绝态隐藏"跳过"：材料已进入审核流程、已生效或需重新提交，跳过会造成状态混乱
        onSkip={readOnly || rejected ? undefined : onSkip}
        onNext={() => {
          setError('');
          onNext();
        }}
      />
    </div>
  );
}

/** 开通成功（原型：地球插画 + 恭喜文案 + 新手启航计划 + 立即入金，持续撒花庆祝） */
export function DoneStep({ onDeposit }: { onDeposit: () => void }) {
  return (
    <div className="flex min-h-[70vh] flex-col pb-6">
      {/* 撒花庆祝：与交易平仓盈利同款特效，循环播放直至离开页面 */}
      <Confetti variant="win" loop />
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <div className="h-[180px] w-[180px] overflow-hidden rounded-[32px]">
          <img
            src="/images/account-open/globe-coins.webp"
            alt="globe"
            className="h-full w-full object-contain"
          />
        </div>
        <h1 className="mt-4 bg-gradient-to-b from-white via-white to-white/65 bg-clip-text text-[30px] font-bold leading-[46px] tracking-[0.02em] text-transparent">
          {tx('恭喜您')}
          <br />
          {tx('真实账户已开通')}
        </h1>
        <p className="mt-3 bg-gradient-to-r from-[#ffe9a8] via-[#fbbf24] to-[#ffe9a8] bg-clip-text text-[18px] font-bold tracking-[0.01em] text-transparent">
          {tx('立即入金，去交易全球热门资产！')}
        </p>
      </div>
      <div className="mt-10">
        <NewbiePlanCard />
      </div>
      <div className="mt-4">
        <PrimaryButton onClick={onDeposit}>{tx('立即入金')}</PrimaryButton>
      </div>
    </div>
  );
}

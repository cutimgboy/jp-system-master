import { useState } from 'react';
import { Check, Info } from 'lucide-react';
import { BottomSheet, FieldLabel, StepHeader } from './shared';
import { PrimaryButton, TextField } from './CountryInfoStep';
import type { AccountOpenData } from '../types';
import { tx } from '../../../i18n/text';

interface StepProps {
  data: AccountOpenData;
  update: (patch: Partial<AccountOpenData>) => void;
  onNext: () => void;
  onBack: () => void;
}

/** 步骤通用：错误提示 + 下一步按钮 */
export function StepFooter({
  error,
  valid,
  onNext,
  nextLabel,
  onSkip,
}: {
  error: string;
  valid: boolean;
  onNext: () => void;
  nextLabel?: string;
  /** 可选的"跳过"操作（身份验证/地址验证可跳过） */
  onSkip?: () => void;
}) {
  return (
    <div className="mt-8">
      {error && (
        <div className="mb-4 rounded-[14px] border border-[#7f1d1d]/60 bg-[#2a1115] px-4 py-3 text-sm text-[#fca5a5]">
          {error}
        </div>
      )}
      <PrimaryButton
        disabled={!valid}
        onClick={() => {
          if (valid) onNext();
        }}
      >
        {nextLabel ?? tx('下一步')}
      </PrimaryButton>
      {onSkip && (
        <button
          type="button"
          onClick={onSkip}
          className="mt-4 w-full text-center text-[15px] text-white/45 transition active:text-white/70"
        >
          {tx('跳过')}
        </button>
      )}
    </div>
  );
}

/** 生日数字输入：8 位数字格式化为 DD/MM/YYYY */
function formatBirthDate(digits: string): string {
  const d = digits.slice(0, 2);
  const m = digits.slice(2, 4);
  const y = digits.slice(4, 8);
  return [d, m, y].filter(Boolean).join('/');
}

/** 校验出生日期：8 位数字、日期合法、年满 18 岁 */
function isValidBirthDate(value?: string): boolean {
  if (!value || value.length !== 10) return false;
  const day = Number(value.slice(0, 2));
  const month = Number(value.slice(3, 5));
  const year = Number(value.slice(6, 10));
  if (!day || !month || year < 1900) return false;
  if (month > 12 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return false;
  // 年满 18 岁
  const now = new Date();
  const birthday18 = new Date(year + 18, month - 1, day);
  return now >= birthday18;
}

/** 完善个人信息（原型：完整姓名 / 出生日期 / 我不是政治敏感人物） */
export function PersonalInfoStep({ data, update, onNext }: StepProps) {
  const [error, setError] = useState('');
  const [pepSheetOpen, setPepSheetOpen] = useState(false);
  const [pepNoticeOpen, setPepNoticeOpen] = useState(false);
  const valid = Boolean(data.fullName?.trim()) && isValidBirthDate(data.birthDate) && data.acceptNotPep;

  return (
    <div>
      <StepHeader title={tx('个人信息')} subtitle={tx('请填写您的个人身份信息，需与证件保持一致')} />
      <div className="mt-8 space-y-5">
        <div>
          <FieldLabel>{tx('完整姓名')}</FieldLabel>
          <TextField value={data.fullName} onChange={(v) => update({ fullName: v })} placeholder={tx('请输入您的完整姓名')} maxLength={50} />
        </div>
        <div>
          <FieldLabel>{tx('出生日期')}</FieldLabel>
          <input
            type="text"
            dir="ltr" inputMode="numeric"
            pattern="[0-9]*"
            value={data.birthDate ?? ''}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, '').slice(0, 8);
              update({ birthDate: formatBirthDate(digits) });
            }}
            placeholder="DD/MM/YYYY"
            className="w-full rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-4 text-[16px] text-white outline-none transition placeholder:text-white/25 focus:border-[#6c48f5]/40"
          />
          {data.birthDate && !isValidBirthDate(data.birthDate) && (
            <div className="mt-2 text-[12px] leading-[18px] text-[#f87171]">
              {tx('请输入完整且真实的出生日期，年满18岁方可开户')}
            </div>
          )}
        </div>

        {/* 我不是政治敏感人物 */}
        <button
          type="button"
          onClick={() => {
            const next = !data.acceptNotPep;
            update({ acceptNotPep: next });
            // 取消勾选时弹出合规提示
            if (!next) {
              setPepNoticeOpen(true);
            }
          }}
          className="flex w-full items-center gap-3 text-start"
        >
          <span
            className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition ${
              data.acceptNotPep ? 'border-[#6c48f5] bg-[#6c48f5]' : 'border-white/30 bg-transparent'
            }`}
          >
            {data.acceptNotPep && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
          </span>
          <span className="text-[14px] text-white/80">{tx('我不是政治敏感人物')}</span>
          <span
            onClick={(event) => {
              event.stopPropagation();
              setPepSheetOpen(true);
            }}
            className="flex h-5 w-5 items-center justify-center rounded-full text-white/35 transition active:text-white/60"
          >
            <Info className="h-4 w-4" />
          </span>
        </button>
      </div>
      <StepFooter
        error={error}
        valid={valid}
        onNext={() => {
          setError('');
          onNext();
        }}
      />

      {/* 政治敏感人物（PEP）说明弹窗 */}
      <BottomSheet
        open={pepSheetOpen}
        title={tx('政治敏感人物(PEP)')}
        onClose={() => setPepSheetOpen(false)}
        footer={
          <PrimaryButton onClick={() => setPepSheetOpen(false)}>{tx('知道了')}</PrimaryButton>
        }
      >
        <div className="space-y-4 pb-2 text-[13px] leading-[22px] text-white/75">
          <p>{tx('政治敏感人物是指在任何国家担任或曾经担任重要公共职务的人，包括该人的近亲以及已知与其有密切关系的人。')}</p>
          <div>
            <p>{tx('就本定义而言，突出的公共职能 尤其是指以下任何公共职能：')}</p>
            <ul className="mt-2 space-y-1.5">
              {[
                '国家元首、政府首脑、部长和副部长或助理部长；',
                '议会或类似立法机构的成员；',
                '政党管理机构成员；',
                '最高法院、宪法法院或其他高级司法机构的成员，其裁决不得进一步上诉，除非在特殊情况下；',
                '中央银行审计委员会和董事会成员；',
                '武装部队和安全部队中的大使、公使（代办）和高级军官；',
                '国有企业行政、管理或监督机构的成员；',
                '国际组织的主任、副主任和董事会成员或担任同等职务的人员；或者',
                '市长。',
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="mt-[10px] h-[3px] w-[3px] shrink-0 rounded-full bg-white/45" />
                  <span>{tx(item)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p>{tx('就本定义而言，政治敏感人物的近亲 包括以下人员：')}</p>
            <ul className="mt-2 space-y-1.5">
              {['配偶或被视为相当于配偶的人；', '孩子及其配偶，或被视为相当于政治敏感人物配偶的人；或者', '家长。'].map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="mt-[10px] h-[3px] w-[3px] shrink-0 rounded-full bg-white/45" />
                  <span>{tx(item)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p>{tx('就本定义而言，政治敏感人物的密切关联者是指以下人员：')}</p>
            <ul className="mt-2 space-y-1.5">
              {['已知与政治敏感人物拥有法人实体或法律安排的共同受益所有权，或任何其他密切的业务关系；或者', '谁是已知为政治敏感人物的实际利益而设立的法人实体或法律安排的唯一受益所有人。'].map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="mt-[10px] h-[3px] w-[3px] shrink-0 rounded-full bg-white/45" />
                  <span>{tx(item)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </BottomSheet>
      {/* 取消勾选 PEP 时的合规提示 */}
      <BottomSheet
        open={pepNoticeOpen}
        title={tx('温馨提示')}
        onClose={() => setPepNoticeOpen(false)}
        footer={
          <PrimaryButton onClick={() => setPepNoticeOpen(false)}>{tx('知道了')}</PrimaryButton>
        }
      >
        <div className="space-y-3 pb-2 text-[13px] leading-[22px] text-white/75">
          <p>{tx('尊敬的用户您好！如果你取消勾选，代表你是政治敏感人物；我们会在KYC时要求您提供相关的文件信息。')}</p>
          <p>{tx('如果你不是政治敏感人物请保持勾选状态，谢谢！')}</p>
        </div>
      </BottomSheet>
    </div>
  );
}

/** 就业状态下拉选项（原型顺序：受雇 / 待业 / 自雇 / 退休 / 学生） */
const EMPLOYMENT_STATUS_OPTIONS = [
  { value: 'employed', label: '受雇' },
  { value: 'unemployed', label: '待业' },
  { value: 'selfEmployed', label: '自雇' },
  { value: 'retired', label: '退休' },
  { value: 'student', label: '学生' },
];

/** 所属行业选项（原型清单） */
const INDUSTRY_OPTIONS = [
  '会计',
  '武器和美国国防',
  '艺术品及古董商',
  '行政/秘书',
  '餐饮/酒店业',
  '赌场',
  '媒体服务',
  '教育',
  '紧急服务',
  '工程',
  '金融服务',
  '医疗/健康服务',
  '人力资源',
  '互联网',
  '进出口',
  '保险',
  '法律服务',
  '法律/律师',
  '休闲旅游',
  '制造业',
  '营销服务',
  '药品',
  '物业建筑/房地产',
  '零售服务',
  '销售',
  '社会关怀服务',
  '电信',
  '交通运输/物流',
  '非营利',
  '工会和对外贸易协会',
  '贵金属/宝石',
  '其他',
];

/** 职位级别选项（原型清单） */
const POSITION_OPTIONS = ['CEO/C级高管', '高级经理', '经理', '主管', '员工'];

/** 交易来源完整清单（受雇/自雇/待业） */
const SOURCE_OPTIONS_FULL = [
  '就业/工资收入',
  '投资收益/股息',
  '养老金',
  '遗产/馈赠',
  '家庭支持',
  '财产性收入',
  '商业/财产出售收益',
  '政府支持',
];

/** 按就业状态过滤交易来源：
 * - 退休：无"就业/工资收入"
 * - 学生：无"就业/工资收入"和"养老金"
 */
function getSourceOptions(status?: string): string[] {
  if (status === 'retired') {
    return SOURCE_OPTIONS_FULL.filter((item) => item !== '就业/工资收入');
  }
  if (status === 'student') {
    return SOURCE_OPTIONS_FULL.filter((item) => item !== '就业/工资收入' && item !== '养老金');
  }
  return SOURCE_OPTIONS_FULL;
}

/** 通用整行选择项（原型：浅色整行卡片，点击即选中/进入下一步） */
export function SelectRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-4 text-start text-[15px] text-white/90 transition active:bg-[#181822]"
    >
      {label}
    </button>
  );
}

/** 就业信息子页面视图 */
export type EmploymentView = 'main' | 'industry' | 'position' | 'source';

/** 就业信息（原型：就业状况 → [行业 → 职位] → 交易来源，多段式子页面；返回由顶部导航统一处理） */
export function EmploymentStep({
  data,
  update,
  onNext,
  view,
  onViewChange,
}: StepProps & { view: EmploymentView; onViewChange: (view: EmploymentView) => void }) {
  if (view === 'industry') {
    return (
      <div>
        <StepHeader title={tx('您的所属行业是？')} />
        <div className="mt-6 space-y-3">
          {INDUSTRY_OPTIONS.map((item) => (
            <SelectRow
              key={item}
              label={tx(item)}
              onClick={() => {
                update({ industry: item });
                onViewChange('position');
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (view === 'position') {
    return (
      <div>
        <StepHeader title={tx('您所属职位是？')} />
        <div className="mt-6 space-y-3">
          {POSITION_OPTIONS.map((item) => (
            <SelectRow
              key={item}
              label={tx(item)}
              onClick={() => {
                update({ jobTitle: item });
                onViewChange('source');
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  // 交易来源页：按就业状态过滤选项
  if (view === 'source') {
    return (
      <div>
        <StepHeader title={tx('交易来源')} />
        <div className="mt-6 space-y-3">
          {getSourceOptions(data.employmentStatus).map((item) => (
            <SelectRow
              key={item}
              label={tx(item)}
              onClick={() => {
                update({ sourceOfFunds: item });
                onNext();
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <StepHeader title={tx('您目前的就业状况如何？')} />
      <div className="mt-6 space-y-3">
        {EMPLOYMENT_STATUS_OPTIONS.map(({ value, label }) => (
          <SelectRow
            key={value}
            label={tx(label)}
            onClick={() => {
              // 仅在切换到不同状态时清空已选的行业/职位/交易来源，避免重复点击丢数据
              const changed = data.employmentStatus !== value;
              update(
                changed
                  ? { employmentStatus: value, industry: undefined, jobTitle: undefined, sourceOfFunds: undefined }
                  : { employmentStatus: value },
              );
              // 受雇/自雇需继续选择行业与职位，其余直接进入交易来源
              if (value === 'employed' || value === 'selfEmployed') {
                onViewChange('industry');
              } else {
                onViewChange('source');
              }
            }}
          />
        ))}
      </div>
    </div>
  );
}

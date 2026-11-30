import { useEffect, useState } from 'react';
import { ChevronDown, CircleAlert, Check } from 'lucide-react';
import { BottomSheet, StepHeader } from './shared';
import { PrimaryButton } from './CountryInfoStep';
import { SelectRow, StepFooter } from './BasicSteps';
import type { AccountOpenData } from '../types';
import { tx } from '../../../i18n/text';

interface StepProps {
  data: AccountOpenData;
  update: (patch: Partial<AccountOpenData>) => void;
  onNext: () => void;
  onBack: () => void;
}

/** 适用性评估子页面视图 */
export type SuitabilityView = 'goal' | 'assets';

/** 开户目的选项（原型1） */
const GOAL_OPTIONS = ['短期交易', '投机', '对冲', '长期投资'];

/** 资产金额档位阈值（按国家货币切换） */
const ASSET_THRESHOLDS: Record<string, { income: number[]; savings: number[]; invest: number[] }> = {
  VND: {
    income: [10_000_000, 60_000_000, 2_200_000_000, 3_200_000_000],
    savings: [5_000_000, 50_000_000, 2_000_000_000, 9_000_000_000],
    invest: [120_000_000, 2_400_000_000, 12_200_000_000],
  },
  AUD: {
    income: [500, 3_000, 110_000, 160_000],
    savings: [250, 2_500, 100_000, 450_000],
    invest: [6_000, 120_000, 600_000],
  },
  USD: {
    income: [500, 3_000, 110_000, 160_000],
    savings: [250, 2_500, 100_000, 450_000],
    invest: [6_000, 120_000, 600_000],
  },
};

/** 根据居住国家/地区决定展示货币：越南 VND、澳大利亚 AUD，其余 USD */
function getCurrency(code?: string): string {
  if (code === 'VN') return 'VND';
  if (code === 'AU') return 'AUD';
  return 'USD';
}

const fmt = (n: number) => n.toLocaleString('en-US');

/** 生成区间标签：0-t0 / t0-t1 / ... / 末档 +；maxFirst 时首档显示"最多" */
function bandLabels(currency: string, thresholds: number[], maxFirst = false): string[] {
  const labels: string[] = [];
  if (maxFirst) {
    labels.push(`${tx('最多')} ${currency} ${fmt(thresholds[0])}`);
  } else {
    labels.push(`${currency} 0 - ${fmt(thresholds[0])}`);
  }
  for (let i = 0; i < thresholds.length - 1; i++) {
    labels.push(`${currency} ${fmt(thresholds[i])} - ${fmt(thresholds[i + 1])}`);
  }
  labels.push(`${currency} ${fmt(thresholds[thresholds.length - 1])} +`);
  return labels;
}

/** 资产信息默认选项：统一取中间档（年收入/储蓄共5档取第3档，年投资共4档取第3档） */
const ASSET_DEFAULTS: Record<string, string> = { income: '2', savings: '2', annualInvest: '2' };

/** 适用性评估（原型：开户目的 → 资产信息，两段式子页面） */
export function SuitabilityStep({
  data,
  update,
  onNext,
  view,
  onViewChange,
}: StepProps & { view: SuitabilityView; onViewChange: (view: SuitabilityView) => void }) {
  const answers = data.investAnswers ?? {};
  const [sheetKey, setSheetKey] = useState<'income' | 'savings' | 'annualInvest' | null>(null);
  const currency = getCurrency(data.country?.code);
  const thresholds = ASSET_THRESHOLDS[currency];

  // 资产信息页
  if (view === 'assets') {
    const fields = [
      { key: 'income' as const, title: tx('您的年收入是多少?'), options: bandLabels(currency, thresholds.income) },
      { key: 'savings' as const, title: tx('您的储蓄、投资及证券价值（不包括物业）是?'), options: bandLabels(currency, thresholds.savings) },
      { key: 'annualInvest' as const, title: tx('您打算每年投资多少?'), options: bandLabels(currency, thresholds.invest, true) },
    ];
    const activeField = fields.find((field) => field.key === sheetKey);

    return (
      <div>
        <StepHeader title={tx('资产信息')} />
        <div className="mt-6 space-y-5">
          {fields.map((field) => {
            const value = answers[field.key] ?? ASSET_DEFAULTS[field.key];
            return (
              <div key={field.key}>
                <div className="mb-2 text-[14px] text-white/80">{field.title}</div>
                <button
                  type="button"
                  onClick={() => setSheetKey(field.key)}
                  className="flex w-full items-center justify-between rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-4 text-start transition active:bg-[#181822]"
                >
                  <span className="text-[15px] text-white">{field.options[Number(value)] ?? field.options[0]}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-white/40" />
                </button>
              </div>
            );
          })}
        </div>
        <div className="mt-10 pb-2">
          <PrimaryButton
            onClick={() => {
              // 未修改过的字段按默认值落库
              update({ investAnswers: { ...ASSET_DEFAULTS, ...answers } });
              onNext();
            }}
          >
            {tx('下一步')}
          </PrimaryButton>
        </div>

        {/* 选项弹窗 */}
        <BottomSheet open={sheetKey !== null} title={activeField?.title ?? ''} onClose={() => setSheetKey(null)}>
          <div className="space-y-3 pb-2">
            {activeField?.options.map((option, index) => {
              const current = answers[activeField.key] ?? ASSET_DEFAULTS[activeField.key];
              const active = String(index) === current;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    update({ investAnswers: { ...answers, [activeField.key]: String(index) } });
                    setSheetKey(null);
                  }}
                  className={`w-full rounded-[20px] px-4 py-4 text-start text-[15px] transition ${
                    active ? 'bg-[#6c48f5]/15 text-[#a58dff]' : 'bg-[#1a1a24] text-white/80 active:bg-[#20202c]'
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </BottomSheet>
      </div>
    );
  }

  // 开户目的页
  return (
    <div>
      <StepHeader title={tx('您开通此交易账户的主要目的是什么?')} />
      <div className="mt-6 space-y-3">
        {GOAL_OPTIONS.map((label) => (
          <SelectRow
            key={label}
            label={tx(label)}
            onClick={() => {
              update({ investAnswers: { ...ASSET_DEFAULTS, ...answers, goal: label } });
              onViewChange('assets');
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** 知识评估（判断题，默认选中"正确"，答错给出提示且无法下一步） */
export function KnowledgeStep({ data, update, onNext }: StepProps) {
  const answers = data.knowledgeAnswers ?? {};
  const questions = [
    {
      id: 'q1',
      title: tx('二元期权的收益与亏损金额是预先固定的，与标的资产的价格涨跌幅度无关。'),
      answer: 'true',
    },
    {
      id: 'q2',
      title: tx('交易二元期权并不赋予您持有标的资产的权利，您仅拥有在到期时获得固定回报（或损失）的权利。'),
      answer: 'true',
    },
  ];
  // 作答为空时把 UI 默认选中态（"正确"）写入表单数据：否则用户不改默认答案时
  // data.knowledgeAnswers 始终为空，自动保存永远不会落库作答记录，
  // 后台"知识评估作答"显示未作答、流程节点判定也会一直卡在知识评估。
  // 用 answers 作依赖而非仅挂载执行一次：服务端草稿恢复（hydrate）是异步的，
  // 恢复完成后会用远端的空作答覆盖挂载时写入的默认值，需再次补写
  useEffect(() => {
    if (Object.keys(answers).length === 0) {
      update({ knowledgeAnswers: Object.fromEntries(questions.map((q) => [q.id, q.answer])) });
    }
  }, [answers]);
  const allCorrect = questions.every((question) => (answers[question.id] ?? 'true') === question.answer);

  return (
    <div>
      <StepHeader
        title={tx('知识评估')}
        subtitle={tx('根据监管要求，请您在开户前确认您对CFD有足够的了解，您需要答对以下问题')}
      />
      <div className="mt-6 space-y-8">
        {questions.map((question) => {
          const answer = answers[question.id] ?? 'true';
          const wrong = answer !== question.answer;
          return (
            <div key={question.id}>
              <div className="text-[17px] font-medium leading-[26px] text-white">{question.title}</div>
              <div className="mt-4 space-y-3">
                {[
                  { value: 'true', label: tx('正确') },
                  { value: 'false', label: tx('错误') },
                ].map((option) => {
                  const active = answer === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => update({ knowledgeAnswers: { ...answers, [question.id]: option.value } })}
                      className={`flex w-full items-center justify-between rounded-[20px] border px-4 py-4 text-start text-[15px] transition ${
                        active
                          ? 'border-[#6c48f5]/60 bg-[#6c48f5]/12 text-white'
                          : 'border-white/5 bg-[#14141c] text-white/80 active:bg-[#181822]'
                      }`}
                    >
                      {option.label}
                      <span
                        className={`flex h-[20px] w-[20px] items-center justify-center rounded-full border transition ${
                          active ? 'border-[#6c48f5] bg-[#6c48f5]' : 'border-white/25 bg-transparent'
                        }`}
                      >
                        {active && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
              </div>
              {wrong && (
                <div className="mt-2.5 flex items-center gap-1.5 text-[13px] text-[#f87171]">
                  <CircleAlert className="h-4 w-4" />
                  {tx('回答错误，请重新选择')}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-10 pb-2">
        <PrimaryButton disabled={!allCorrect} onClick={onNext}>
          {tx('下一步')}
        </PrimaryButton>
      </div>
    </div>
  );
}

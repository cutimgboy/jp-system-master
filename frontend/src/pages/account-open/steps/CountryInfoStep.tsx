import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CountryPickerSheet, CountrySelectField } from '../CountryPickerSheet';
import type { AccountOpenData } from '../types';
import { fetchCountryConfig, fetchSupportedCountries, type CountryConfig } from '../countryConfig';
import type { Country } from '../countries';
import { checkInviteCode } from '../../../services/invite';
import { tx } from '../../../i18n/text';

interface CountryInfoStepProps {
  data: AccountOpenData;
  update: (patch: Partial<AccountOpenData>) => void;
  onNext: () => void;
}

function CircleCheckbox({
  checked,
  onToggle,
  children,
}: {
  checked: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      role="checkbox"
      aria-checked={checked}
      tabIndex={0}
      onClick={onToggle}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onToggle();
        }
      }}
      className="flex w-full cursor-pointer select-none items-start gap-3 text-start"
    >
      <span
        className={`mt-[1px] flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition ${
          checked ? 'border-[#6c48f5] bg-[#6c48f5]' : 'border-white/30 bg-transparent'
        }`}
      >
        {checked && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
      </span>
      <span className="text-[13px] leading-[18px] text-white/70">{children}</span>
    </div>
  );
}

/**
 * 国家信息步骤（原型图 1 / 3）
 * - 选择现居住国家/地区（底部弹窗）
 * - 选择后展示：账户基础货币、你的国籍（默认跟随居住地）
 * - 两个默认勾选项；未勾选“我不是美国公民或美国税务居民”时展示红色提示
 * - 邀请码（选填，默认收起）
 */
export function CountryInfoStep({ data, update, onNext }: CountryInfoStepProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<'country' | 'nationality'>('country');
  const [inviteExpanded, setInviteExpanded] = useState(
    // 邀请落地页（/r/:code）带来的邀请码：输入区默认展开
    () => Boolean((localStorage.getItem('jpm_pending_invite_code') || '').trim()),
  );
  const [error, setError] = useState('');
  // 邀请码实时校验状态（失焦时调用 GET /user/invite/check；null 表示未校验）
  const [inviteStatus, setInviteStatus] = useState<{ valid: boolean; message: string; inviterNickname?: string | null } | null>(null);
  // 后台「开户国家配置」下发的可选国家（按 displayOrder 排序；接口异常时回退静态全量列表）
  const [configCountries, setConfigCountries] = useState<Country[]>([]);
  const [countryConfigs, setCountryConfigs] = useState<Record<string, CountryConfig>>({});

  // 拉取开户国家配置列表
  useEffect(() => {
    let cancelled = false;
    void fetchSupportedCountries().then((list) => {
      if (cancelled || !list) return;
      setConfigCountries(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** 读取国家配置详情（supported / requireNationalityMatch），缓存到组件状态 */
  const ensureCountryConfig = async (code?: string): Promise<CountryConfig | null> => {
    if (!code) return null;
    const cached = countryConfigs[code.toUpperCase()];
    if (cached) return cached;
    const detail = await fetchCountryConfig(code);
    if (detail) {
      setCountryConfigs((previous) => ({ ...previous, [code.toUpperCase()]: detail }));
    }
    return detail;
  };

  const openPicker = (target: 'country' | 'nationality') => {
    setPickerTarget(target);
    setPickerOpen(true);
  };

  /** 邀请码失焦实时校验（仅提示，不阻断流程；绑定在后端保存草稿时兜底完成） */
  const validateInviteCode = async () => {
    const code = (data.inviteCode ?? '').trim();
    if (!code) {
      setInviteStatus(null);
      return;
    }
    const result = await checkInviteCode(code);
    if (result) setInviteStatus(result);
  };

  const handleNext = async () => {
    if (!data.country) {
      setError(tx('请先选择居住国家/地区'));
      return;
    }
    // 后台国家配置校验：supported=0 暂不支持开户；requireNationalityMatch=1 国籍需与现居国一致
    const config = await ensureCountryConfig(data.country.code);
    if (config && config.supported === 0) {
      setError(tx('暂不支持该国家地区开户'));
      return;
    }
    if (
      (config?.requireNationalityMatch === 1 || countryConfigs[data.country.code]?.requireNationalityMatch === 1) &&
      data.nationality?.code !== data.country.code
    ) {
      setError(tx('该国家/地区要求国籍与现居国家/地区一致，请调整国籍后继续'));
      return;
    }
    if (!data.acceptNotUs) {
      setError(tx('根据法规的要求，我们不能接受美国公民或者美国纳税者开户'));
      return;
    }
    if (!data.acceptPrivacy) {
      setError(tx('请阅读并同意隐私政策'));
      return;
    }
    setError('');
    onNext();
  };

  return (
    <div>
      <h1 className="text-[28px] font-semibold leading-[1.2] tracking-[-0.03em] text-white">
        {tx('国家信息')}
      </h1>
      <p className="mt-4 text-[14px] leading-6 text-white/55">
        {tx('在您开通账户前，请先填写当前国家信息')}
      </p>

      <div className="mt-8">
        <div className="mb-2 text-[13px] text-white/55">{tx('现居住国家/地区')}</div>
        <CountrySelectField
          value={data.country}
          placeholder={tx('选择居住国家/地区')}
          onClick={() => openPicker('country')}
        />
      </div>

      {data.country && (
        <div className="mt-5" style={{ animation: 'fadeSlideIn 0.25s ease-out' }}>
          <style>{`@keyframes fadeSlideIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }`}</style>

          <div className="flex items-center gap-1.5 text-[13px] text-white/45">
            {tx('账户基础货币 USD')}
            <Info className="h-3.5 w-3.5 text-white/30" />
          </div>

          <div className="mt-5">
            <div className="mb-2 text-[13px] text-white/55">{tx('你的国籍')}</div>
            <CountrySelectField
              value={data.nationality}
              placeholder={tx('选择国籍')}
              onClick={() => openPicker('nationality')}
            />
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <CircleCheckbox
                checked={data.acceptNotUs}
                onToggle={() => update({ acceptNotUs: !data.acceptNotUs })}
              >
                {tx('我不是美国公民或美国税务居民')}
              </CircleCheckbox>
              {!data.acceptNotUs && (
                <div className="mt-2 ps-[30px] text-[12px] leading-[18px] text-[#f87171]">
                  {tx('根据法规的要求，我们不能接受美国公民或者美国纳税者开户')}
                </div>
              )}
            </div>

            <CircleCheckbox
              checked={data.acceptPrivacy}
              onToggle={() => update({ acceptPrivacy: !data.acceptPrivacy })}
            >
              {tx('您同意根据JPMTrading的')}
              <Link
                to="/legal/terms"
                onClick={(event) => event.stopPropagation()}
                className="font-medium text-[#a58dff] underline-offset-2 hover:underline"
              >
                {tx('隐私政策')}
              </Link>
              {tx('接收新闻、信息和其他营销讯息')}
            </CircleCheckbox>
          </div>

          {/* 邀请码（选填） */}
          <div className="mt-6">
            <button
              type="button"
              onClick={() => setInviteExpanded((value) => !value)}
              className="flex items-center gap-1 text-[13px] text-white/55"
            >
              {tx('邀请码（选填）')}
              {inviteExpanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
            {inviteExpanded && (
              <div className="mt-3 rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-4">
                <input
                  type="text"
                  value={data.inviteCode ?? ''}
                  maxLength={32}
                  onChange={(event) => {
                    update({ inviteCode: event.target.value.trim() });
                    setInviteStatus(null);
                  }}
                  onBlur={() => void validateInviteCode()}
                  placeholder={tx('请输入')}
                  className="w-full bg-transparent text-[16px] text-white outline-none placeholder:text-white/25"
                />
                {inviteStatus && (
                  <p className={`mt-2 text-[12px] ${inviteStatus.valid ? 'text-[#34d399]' : 'text-[#f87171]'}`}>
                    {inviteStatus.valid
                      ? inviteStatus.inviterNickname
                        ? `${tx('邀请码有效')} · ${tx('邀请人')}：${inviteStatus.inviterNickname}`
                        : tx(inviteStatus.message)
                      : tx(inviteStatus.message)}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="mt-5 rounded-[14px] border border-[#7f1d1d]/60 bg-[#2a1115] px-4 py-3 text-sm text-[#fca5a5]">
          {error}
        </div>
      )}

      <div className="mt-8">
        <PrimaryButton onClick={handleNext}>{tx('下一步')}</PrimaryButton>
      </div>

      <CountryPickerSheet
        open={pickerOpen}
        selected={pickerTarget === 'country' ? data.country : data.nationality}
        countries={configCountries.length ? configCountries : undefined}
        onSelect={(country) => {
          setError('');
          if (pickerTarget === 'country') {
            void (async () => {
              // 选国家即校验：未开放国家提示并阻止选中
              const config = await ensureCountryConfig(country.code);
              if (config && config.supported === 0) {
                setError(tx('暂不支持该国家地区开户'));
                setPickerOpen(false);
                return;
              }
              // 居住国家/地区变更时，国籍默认跟随；若国籍尚未设置或与原居住地一致则同步更新
              const nationalityFollows =
                !data.nationality || data.nationality.code === data.country?.code;
              update({
                country,
                nationality: nationalityFollows ? country : data.nationality,
              });
              setPickerOpen(false);
            })();
            return;
          }
          update({ nationality: country });
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
}

/** 主操作按钮（沿用登录页主按钮设计） */
export function PrimaryButton({
  children,
  onClick,
  disabled,
  form,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  form?: string;
}) {
  return (
    <button
      type="submit"
      form={form}
      onClick={onClick}
      disabled={disabled}
      className="h-14 w-full rounded-[16px] bg-[linear-gradient(135deg,#6c48f5_0%,#8b5cf6_100%)] text-[18px] font-semibold text-white shadow-[0_14px_30px_rgba(108,72,245,0.36)] transition disabled:bg-none disabled:bg-[#26262d] disabled:shadow-none disabled:text-white/30"
    >
      {children}
    </button>
  );
}

/** 通用输入字段 */
export function TextField({
  value,
  onChange,
  placeholder,
  type = 'text',
  maxLength,
}: {
  value?: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: string;
  maxLength?: number;
}) {
  return (
    <div className="rounded-[20px] border border-white/5 bg-[#14141c] px-4 py-4">
      <input
        type={type}
        value={value ?? ''}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-full bg-transparent text-[16px] text-white outline-none placeholder:text-white/25"
      />
    </div>
  );
}

/** 选项组（单选 chips，用于性别、就业状态、评估题等） */
export function OptionChips({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: string; label: string }>;
  value?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2.5">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={`rounded-full border px-4 py-2.5 text-[14px] transition ${
              active
                ? 'border-[#6c48f5] bg-[#6c48f5]/15 text-[#c4b5fd]'
                : 'border-white/10 bg-[#14141c] text-white/60'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

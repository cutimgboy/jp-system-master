import { useMemo } from 'react';
import type { LucideIcon } from 'lucide-react';

// 主流邮箱供应商域名（顺序即联想展示顺序：国际主流在前，国内常用在后）
const EMAIL_DOMAINS = [
  'gmail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'yahoo.com',
  'icloud.com',
  'proton.me',
  'aol.com',
  'yandex.com',
  'zoho.com',
  'gmx.com',
  'mail.com',
  'qq.com',
  '163.com',
  'foxmail.com',
];

interface EmailDomainFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  autoComplete?: string;
  /** 输入框卡片容器类名（联想浮层挂在该容器正下方） */
  containerClassName?: string;
  /** input 元素类名 */
  inputClassName?: string;
  /** 可选左侧图标（绑定邮箱页样式） */
  icon?: LucideIcon;
  iconClassName?: string;
  /** 点击域名联想候选补全后的回调（埋点：email_domain_selected） */
  onDomainSelect?: (domain: string) => void;
}

/**
 * 邮箱输入框 + 域名联想：
 * 输入「名称」→ 浮层展示 名称@主流邮箱域名 全量候选，点击即补全完整地址；
 * 已输入「名称@d」→ 只展示以 d 开头的域名候选。
 * 点击候选用 onMouseDown+preventDefault，避免 input 先失焦导致浮层收不到点击。
 */
export function EmailDomainField({
  value,
  onChange,
  placeholder,
  maxLength,
  autoComplete,
  containerClassName,
  inputClassName,
  icon: Icon,
  iconClassName,
  onDomainSelect,
}: EmailDomainFieldProps) {
  const suggestions = useMemo(() => {
    const raw = value.trim();
    if (!raw) return [];
    const atIndex = raw.lastIndexOf('@');
    if (atIndex >= 0) {
      const local = raw.slice(0, atIndex);
      const domainPart = raw.slice(atIndex + 1).toLowerCase();
      if (!local) return [];
      return EMAIL_DOMAINS
        .filter((domain) => domain.startsWith(domainPart))
        .map((domain) => `${local}@${domain}`)
        .filter((item) => item.toLowerCase() !== raw.toLowerCase());
    }
    return EMAIL_DOMAINS.map((domain) => `${raw}@${domain}`);
  }, [value]);

  return (
    <div className="relative">
      <div className={containerClassName}>
        {Icon && <Icon size={18} className={iconClassName || 'text-[#8a8a93]'} />}
        <input
          type="email"
          inputMode="email"
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          maxLength={maxLength}
          className={inputClassName}
        />
      </div>

      {suggestions.length > 0 && (
        <div className="absolute start-0 end-0 top-full z-30 mt-1.5 max-h-[228px] overflow-y-auto rounded-[16px] border border-white/10 bg-[#1c1c26] py-1 shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
          {suggestions.map((item) => (
            <button
              key={item}
              type="button"
              onMouseDown={(event) => {
                event.preventDefault();
                onChange(item);
                onDomainSelect?.(item.slice(item.lastIndexOf('@') + 1));
              }}
              className="block w-full truncate px-4 py-2.5 text-start text-[14px] text-white/85 transition hover:bg-white/5 active:bg-[#6c48f5]/20"
            >
              {item}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

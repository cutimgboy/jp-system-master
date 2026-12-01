import { useState, type ReactNode } from 'react';
import { Info, X } from 'lucide-react';
import { useI18n } from '../../store/language';

/** 资产 / 赠金字段说明文案（中文原文作为 i18n key，与 APP 口径一致） */
const FIELD_TIPS: Record<string, string[]> = {
  净值: [
    '净值 = 账户余额 + 已激活赠金 + 持仓浮动盈亏，代表您账户当前的资产总值。',
    '已激活赠金在账户入金后才计入净值，未激活时仅作为待解锁赠金展示。',
  ],
  可用余额: [
    '这是您当前可以用来下新订单的钱。',
    '可用余额 = 真实余额 + 已激活赠金 – 正在交易中的订单冻结资金。',
    '下单即锁定本金，订单结算后重新计算并返还；可用余额为 0 时无法建立新仓位。',
  ],
  今日盈亏: [
    '今日盈亏 = 今日已平仓订单的净利润 + 当前持仓的浮动盈亏，按您所在国家的时区统计。',
  ],
  '今日交易胜率/笔数': [
    '统计今日已平仓的订单：胜率 = 盈利订单数 ÷ 已平仓订单数，笔数包含今日已开仓与已平仓订单。',
  ],
  浮动盈亏: [
    '浮动盈亏 = 当前持仓按实时报价计算出的未实现盈亏，平仓后结算为实际盈亏。',
  ],
  可取余额: [
    '这是您账户里真正属于您的钱，可随时申请提现。',
    '可取余额 = 历史累计入金 – 累计出金 + 已平仓订单的净利润。',
    '赠金属于交易信用额度，不可直接提现，因此不计入可取余额。',
  ],
  已解锁赠金: [
    '已解锁赠金是当前可实际用于交易的赠金部分。',
    '赠金作为交易保证金使用，不能直接提现；赠金参与交易所产生的利润，可100%全额提取到银行。',
    '赠金将随您的真实入金按规则逐步解锁。',
  ],
  当前总赠金: [
    '当前总赠金 = 已解锁赠金 + 待解锁赠金，包含所有已发放和待解锁的活动奖励。',
  ],
  待解锁赠金: [
    '待解锁赠金会随您的真实入金按规则逐步解锁，解锁后可用于交易保证金，但不可直接提现。',
  ],
};

/** 字段说明按钮：传入字段中文名，自动套用对应说明文案 */
export function FieldInfo({ field, size = 11 }: { field: string; size?: number }) {
  const { t } = useI18n();
  const lines = FIELD_TIPS[field];
  if (!lines) return null;
  return (
    <InfoTip title={t(`关于${field}`)} size={size}>
      {lines.map((line) => (
        <p key={line}>{t(line)}</p>
      ))}
    </InfoTip>
  );
}

/**
 * 字段说明入口：小 info 图标 + 居中的说明弹窗
 * 与 APP 资产/赠金字段的说明弹窗保持一致（标题 + 正文 + 知道了）
 */
export function InfoTip({
  title,
  children,
  size = 11,
}: {
  title: string;
  children: ReactNode;
  size?: number;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-label={title}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        className="inline-flex shrink-0 items-center justify-center rounded-full transition-opacity hover:opacity-70"
        style={{ color: 'var(--text-tertiary)' }}
      >
        <Info size={size} />
      </button>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4"
          style={{ background: 'rgba(0,0,0,0.55)' }}
          onClick={() => setOpen(false)}
        >
          <div
            className="w-[380px] max-w-full rounded-2xl border p-5 shadow-2xl"
            style={{ background: 'var(--bg-panel)', borderColor: 'var(--border-subtle)' }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                {title}
              </h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="shrink-0 rounded-md p-0.5 transition-opacity hover:opacity-70"
                style={{ color: 'var(--text-tertiary)' }}
                aria-label={t('关闭')}
              >
                <X size={15} />
              </button>
            </div>
            <div
              className="mt-3 space-y-2 text-[12.5px] leading-6"
              style={{ color: 'var(--text-secondary)' }}
            >
              {children}
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="btn-primary mt-4 flex h-10 w-full items-center justify-center text-[12.5px]"
            >
              {t('知道了')}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

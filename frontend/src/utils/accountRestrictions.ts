import { tx } from '../i18n/text';

/**
 * 账户限制原因标识 → 中文规范文案（作为 i18n key，经 tx() 按用户语言翻译；未命中回退服务端中文文案）
 * 覆盖：账号禁用（登录拦截）/ 禁止出入金（入金拦截）/ 禁止交易（真实账户下单拦截）
 */
const RESTRICTION_REASON_KEY_TEXT: Record<string, string> = {
  // 账号禁用（既有）
  abnormal_trading: '异常交易行为',
  money_laundering_risk: '洗钱风险',
  multi_account_fraud: '多账户作弊',
  kyc_refusal: '拒绝配合身份验证',
  account_theft_risk: '账户被盗风险',
  bonus_abuse: '赠金滥用/恶意套利',
  terms_violation: '违反平台规则',
  complaint_freeze: '客诉调查冻结',
  other: '其他',
  // 禁止出入金
  payment_fraud_risk: '支付欺诈风险',
  third_party_payment: '非本人/第三方代付',
  chargeback_risk: '拒付/盗刷风险',
  abnormal_deposit: '异常入金行为',
  sanctions_compliance: '制裁与合规审查',
  // 禁止交易
  market_abuse: '市场滥用行为',
  hedging_arbitrage: '对冲套利',
  compliance_investigation: '合规调查中',
};

/** 原因标识 → 用户语言文案；未命中返回空串（调用方回退服务端 reason 文案或通用话术） */
export function banReasonText(reasonKey?: string | null): string {
  if (reasonKey && RESTRICTION_REASON_KEY_TEXT[reasonKey]) {
    return tx(RESTRICTION_REASON_KEY_TEXT[reasonKey]);
  }
  return '';
}

/** 服务端原因兜底文案（reasonKey 翻译未命中时展示后台落库的中文说明） */
export function banReasonFallback(reason?: unknown): string {
  return typeof reason === 'string' ? reason : '';
}

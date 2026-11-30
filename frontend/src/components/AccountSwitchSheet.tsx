import { useEffect, useState } from 'react';
import { devWarnOnce } from '../utils/devLog';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, X } from 'lucide-react';
import { useAccount } from '../contexts/AccountContext';
import apiClient, { extractData } from '../utils/api';
import { tx } from '../i18n/text';
import { getCurrentDisplayCurrency } from '../utils/currencies';
import { formatCurrencyFull } from '../utils/currencyDisplay';

interface AccountSwitchSheetProps {
  open: boolean;
  onClose: () => void;
  /** 外部已知的两类账户可用余额（USD 基准）；不传则弹窗打开时自行请求 */
  demoBalance?: number;
  realBalance?: number;
  /** 金额展示格式化（输入 USD 基准金额；默认按当前展示币种格式化） */
  formatAmount?: (usdAmount: number) => string;
}

// 账户切换底部弹窗（与持仓页交互一致）：通过 Portal 挂载到 body，避免被父级层叠上下文/底部导航遮挡
export function AccountSwitchSheet({
  open,
  onClose,
  demoBalance,
  realBalance,
  formatAmount
}: AccountSwitchSheetProps) {
  const navigate = useNavigate();
  const {
    accountType,
    setAccountType
  } = useAccount();
  const [fetchedDemo, setFetchedDemo] = useState(0);
  const [fetchedReal, setFetchedReal] = useState(0);

  const demo = demoBalance ?? fetchedDemo;
  const real = realBalance ?? fetchedReal;
  // 默认按当前展示币种格式化（外部传入的 formatAmount 契约为 USD 基准）
  const fmt = formatAmount ?? ((n: number) => formatCurrencyFull(n * getCurrentDisplayCurrency().rate, getCurrentDisplayCurrency()));

  // 弹窗打开时拉取最新余额（外部未提供余额时）
  useEffect(() => {
    if (!open || demoBalance !== undefined) return;
    const load = async () => {
      try {
        const [demoRes, realRes] = await Promise.all([apiClient.get('/account/balance', {
          params: {
            accountType: 'demo'
          }
        }), apiClient.get('/account/balance', {
          params: {
            accountType: 'real'
          }
        })]);
        const d = extractData(demoRes) || {};
        const r = extractData(realRes) || {};
        // 后端余额一律 USD 记账，契约输出为 USD 基准
        setFetchedDemo(Number(d.availableBalance ?? d.balance ?? 0));
        setFetchedReal(Number(r.availableBalance ?? r.balance ?? 0));
      } catch (error) {
        devWarnOnce(tx("获取账户余额失败:"), error);
      }
    };
    load();
  }, [open, demoBalance]);

  return createPortal(<AnimatePresence>
      {open && <motion.div className="fixed inset-0 z-[60]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
        <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'tween', duration: 0.28, ease: 'easeOut' }} className="absolute bottom-0 start-0 end-0 bg-[#14141c] rounded-t-[24px] border-t border-white/10 pb-8 shadow-[0_-10px_40px_rgba(0,0,0,0.6)]">
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
            <div className="text-[16px] font-bold text-white">{tx("账户切换")}</div>
            <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center hover:bg-white/10 transition-colors cursor-pointer">
              <X size={16} className="text-[#8a8a93]" />
            </button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto px-5">
            <div className="flex flex-col gap-1.5">
              {/* 模拟账户 */}
              <div onClick={() => {
              setAccountType('demo');
              onClose();
            }} className={`flex items-center gap-3 p-3 rounded-2xl cursor-pointer transition-colors ${accountType === 'demo' ? 'bg-[#6c48f5]/10 border border-[#6c48f5]/40' : 'bg-[#1a1a24] border border-white/5 hover:border-white/15'}`}>
                <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-[14px] font-bold ${accountType === 'demo' ? 'bg-[#6c48f5] text-white' : 'bg-[#2a2a36] text-white/80'}`}>
                  {tx("模")}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-white truncate">{tx("模拟账户")}</div>
                  <div className="text-[11px] text-[#8a8a93] truncate">{tx("模拟资金，用于练习演示")}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="bg-white/5 rounded-full px-2.5 py-1 text-[12px] font-mono text-[#8a8a93] whitespace-nowrap">
                    {fmt(demo)}
                  </div>
                  {accountType === 'demo' && <CheckCircle2 size={18} className="text-[#6c48f5]" />}
                </div>
              </div>
              {/* 真实账户（无资金时显示去入金按钮，与当前所在账户无关） */}
              <div onClick={() => {
              setAccountType('real');
              onClose();
            }} className={`flex items-center gap-3 p-3 rounded-2xl cursor-pointer transition-colors ${accountType === 'real' ? 'bg-[#6c48f5]/10 border border-[#6c48f5]/40' : 'bg-[#1a1a24] border border-white/5 hover:border-white/15'}`}>
                <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-[14px] font-bold ${accountType === 'real' ? 'bg-[#6c48f5] text-white' : 'bg-[#2a2a36] text-white/80'}`}>
                  {tx("真")}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-white truncate">{tx("真实账户")}</div>
                  <div className="text-[11px] text-[#8a8a93] truncate">{tx("实盘资金，真实入金与出金")}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {real > 0 ? <div className="bg-white/5 rounded-full px-2.5 py-1 text-[12px] font-mono text-[#8a8a93] whitespace-nowrap">
                      {fmt(real)}
                    </div> : <button onClick={() => {
                    onClose();
                    navigate('/deposit');
                  }} className="bg-[#6c48f5] hover:bg-[#5a3bd9] active:scale-95 transition-all text-white text-[12px] font-medium px-3 py-1.5 rounded-full whitespace-nowrap">
                      {tx("去入金")}
                    </button>}
                  {accountType === 'real' && <CheckCircle2 size={18} className="text-[#6c48f5]" />}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>}
    </AnimatePresence>, document.body);
}

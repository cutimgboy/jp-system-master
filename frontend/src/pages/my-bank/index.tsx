import { useEffect, useState } from 'react';
import { devWarnOnce } from '../../utils/devLog';
import { ChevronLeft, Plus, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Toast } from '../../components/Toast';
import { VisaCard } from '../../components/VisaCard';
import { apiClient, extractData } from '../../utils/api';
import { tx } from "../../i18n/text";
interface BankCard {
  id: number;
  bankName: string;
  accountName: string;
  accountNumber: string;
  swiftCode: string | null;
  status: number;
}
export function MyBank() {
  const navigate = useNavigate();
  const [bankCards, setBankCards] = useState<BankCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'warning';
  } | null>(null);
  const fetchBankCards = async () => {
    try {
      setLoading(true);
      const response = await apiClient.get('/bank-card/list');
      const cards = extractData<BankCard[]>(response);
      setBankCards(Array.isArray(cards) ? cards : []);
      setLoadFailed(false);
    } catch (error) {
      // 加载失败：如实展示空态并支持重试，不回退本地演示卡
      devWarnOnce(tx("获取银行卡列表失败:"), error);
      setBankCards([]);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void fetchBankCards();
  }, []);
  const handleDelete = async () => {
    if (!deleteConfirm) return;
    try {
      await apiClient.delete(`/bank-card/${deleteConfirm}`);
      setToast({
        message: tx("删除成功"),
        type: 'success'
      });
      setDeleteConfirm(null);
      void fetchBankCards();
    } catch (error) {
      // 删除失败：报错并保留原列表，等接口真正成功后再更新
      devWarnOnce(tx("删除银行卡失败:"), error);
      setDeleteConfirm(null);
      setToast({
        message: tx("删除失败，请重试"),
        type: 'error'
      });
    }
  };
  return <div className="min-h-screen bg-[#09090b] text-white">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={() => navigate(-1)} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium">{tx("我的银行")}</h1>
        <div className="w-10" />
      </div>

      <div className="px-5 pb-[120px] pt-6">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-[20px] font-bold tracking-tight">{tx("已添加的银行卡")}</h2>
          <span className="text-[13px] text-[#8a8a93]">{bankCards.length}{tx("张")}</span>
        </div>

        {loading ? <div className="py-16 text-center text-[#8a8a93]">{tx("加载中...")}</div> : bankCards.length === 0 ? <div className="flex flex-col items-center justify-center rounded-[24px] border border-dashed border-white/10 bg-[#14141c]/60 py-14">
            <span className="mb-4 text-[40px] font-black italic tracking-wider text-white/15">VISA</span>
            {loadFailed ? <>
                <p className="mb-6 text-[14px] text-[#8a8a93]">{tx("暂无绑定银行卡")}</p>
                <div className="flex gap-3">
                  <button onClick={() => navigate('/my-bank/add')} className="h-[44px] rounded-full bg-gradient-to-r from-[#6c48f5] to-[#8c6bff] px-6 text-[14px] font-medium text-white shadow-[0_4px_16px_rgba(108,72,245,0.3)] transition-all hover:opacity-90">
                    {tx("添加 Visa 信用卡")}
                  </button>
                  <button onClick={() => void fetchBankCards()} className="h-[44px] rounded-full border border-white/15 px-6 text-[14px] font-medium text-[#8a8a93] transition-all hover:bg-white/5 hover:text-white">
                    {tx("重试")}
                  </button>
                </div>
              </> : <>
                <p className="mb-6 text-[14px] text-[#8a8a93]">{tx("暂未添加 Visa 信用卡")}</p>
                <button onClick={() => navigate('/my-bank/add')} className="h-[44px] rounded-full bg-gradient-to-r from-[#6c48f5] to-[#8c6bff] px-6 text-[14px] font-medium text-white shadow-[0_4px_16px_rgba(108,72,245,0.3)] transition-all hover:opacity-90">
                  {tx("添加 Visa 信用卡")}
                </button>
              </>}
          </div> : <div className="space-y-4">
            <AnimatePresence>
              {bankCards.map(bank => <motion.div key={bank.id} layout initial={{
            opacity: 0,
            scale: 0.96
          }} animate={{
            opacity: 1,
            scale: 1
          }} exit={{
            opacity: 0,
            height: 0,
            marginTop: 0,
            marginBottom: 0,
            overflow: 'hidden'
          }}>
                  <VisaCard accountNumber={bank.accountNumber} accountName={bank.accountName} action={<button onClick={() => setDeleteConfirm(bank.id)} aria-label={tx("删除银行卡")} className="absolute end-3 top-11 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 backdrop-blur-sm transition-colors hover:bg-white/20 hover:text-[#ef4444]">
                      <Trash2 size={16} />
                    </button>} />
                </motion.div>)}
            </AnimatePresence>
          </div>}
      </div>

      <div className="fixed bottom-0 start-0 end-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/95 to-transparent p-5 pt-10">
        <button onClick={() => navigate('/my-bank/add')} className="flex h-[52px] w-full items-center justify-center gap-2 rounded-[16px] bg-gradient-to-r from-[#6c48f5] to-[#8c6bff] text-[16px] font-medium text-white shadow-[0_4px_16px_rgba(108,72,245,0.3)] transition-all hover:opacity-90">
          <Plus size={20} />{tx("添加 Visa 信用卡")}</button>
      </div>

      <AnimatePresence>
        {deleteConfirm && <motion.div initial={{
        opacity: 0
      }} animate={{
        opacity: 1
      }} exit={{
        opacity: 0
      }} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm">
            <motion.div initial={{
          scale: 0.92,
          opacity: 0
        }} animate={{
          scale: 1,
          opacity: 1
        }} exit={{
          scale: 0.92,
          opacity: 0
        }} className="w-full max-w-[320px] rounded-[24px] border border-white/10 bg-[#1a1a24] p-6 shadow-2xl">
              <h3 className="mb-2 text-center text-[18px] font-bold">{tx("删除银行卡")}</h3>
              <p className="mb-6 text-center text-[14px] leading-relaxed text-[#8a8a93]">{tx("您确定要删除这张银行卡吗？删除后将无法用于资金提取。")}</p>
              <div className="flex gap-3">
                <button onClick={() => setDeleteConfirm(null)} className="h-[48px] flex-1 rounded-[16px] bg-[#2a2a36] font-medium text-white transition-colors hover:bg-[#3a3a46]">{tx("取消")}</button>
                <button onClick={handleDelete} className="h-[48px] flex-1 rounded-[16px] bg-[#ef4444] font-medium text-white shadow-[0_4px_12px_rgba(239,68,68,0.3)] transition-colors hover:bg-[#dc2626]">{tx("确认删除")}</button>
              </div>
            </motion.div>
          </motion.div>}
      </AnimatePresence>
    </div>;
}

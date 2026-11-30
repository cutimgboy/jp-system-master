import { useEffect, useState } from 'react';
import { devWarnOnce } from '../../utils/devLog';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Plus } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import apiClient, { extractData } from '../../utils/api';
import { VisaCard } from '../../components/VisaCard';
import { CustomerServiceEntry } from '../../components/CustomerServiceEntry';
import { tx } from "../../i18n/text";
interface BankCard {
  id: number;
  bankName: string;
  accountName: string;
  accountNumber: string;
  swiftCode?: string | null;
}
export function Withdraw() {
  const navigate = useNavigate();
  const [bankCards, setBankCards] = useState<BankCard[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const fetchBankCards = async () => {
      try {
        setLoading(true);
        const response = await apiClient.get('/bank-card/list');
        const cards = extractData<BankCard[]>(response);
        setBankCards(Array.isArray(cards) ? cards : []);
      } catch (error) {
        // 加载失败：展示空态（引导添加），不回退本地演示卡
        devWarnOnce(tx("获取银行卡列表失败:"), error);
        setBankCards([]);
      } finally {
        setLoading(false);
      }
    };
    void fetchBankCards();
  }, []);
  const handleSelectBank = (bank: BankCard) => {
    navigate('/withdraw/amount', {
      state: {
        bank
      }
    });
  };
  return <div className="min-h-screen bg-[#09090b] text-white">
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={() => navigate('/profile')} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium">{tx("提取资金")}</h1>
        <CustomerServiceEntry />
      </div>

      <div className="px-5 pb-[120px] pt-6">
        <div className="mb-6">
          <h2 className="text-[20px] font-bold tracking-tight">{tx("选择出金的 Visa 信用卡")}</h2>
        </div>

        {loading ? <div className="py-16 text-center text-[#8a8a93]">{tx("加载中...")}</div> : bankCards.length === 0 ? <div className="flex flex-col items-center justify-center rounded-[24px] border border-dashed border-white/10 bg-[#14141c]/60 py-14">
            <span className="mb-4 text-[40px] font-black italic tracking-wider text-white/15">VISA</span>
            <p className="mb-6 text-[14px] text-[#8a8a93]">{tx("暂未添加 Visa 信用卡")}</p>
            <button onClick={() => navigate('/my-bank/add')} className="h-[44px] rounded-full bg-gradient-to-r from-[#6c48f5] to-[#8c6bff] px-6 text-[14px] font-medium text-white shadow-[0_4px_16px_rgba(108,72,245,0.3)] transition-all hover:opacity-90">
              {tx("添加 Visa 信用卡")}
            </button>
          </div> : <div className="space-y-4">
            <AnimatePresence>
              {bankCards.map(bank => <motion.div key={bank.id} initial={{
            opacity: 0,
            y: 10
          }} animate={{
            opacity: 1,
            y: 0
          }} exit={{
            opacity: 0,
            y: -8
          }}>
                  <VisaCard accountNumber={bank.accountNumber} accountName={bank.accountName} onClick={() => handleSelectBank(bank)} />
                </motion.div>)}
            </AnimatePresence>
          </div>}
      </div>

      <div className="fixed bottom-0 start-0 end-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/95 to-transparent p-5 pt-10">
        <button onClick={() => navigate('/my-bank/add')} className="flex h-[52px] w-full items-center justify-center gap-2 rounded-[16px] bg-gradient-to-r from-[#6c48f5] to-[#8c6bff] text-[16px] font-medium text-white shadow-[0_4px_16px_rgba(108,72,245,0.3)] transition-all hover:opacity-90">
          <Plus size={20} />{tx("添加 Visa 信用卡")}</button>
      </div>
    </div>;
}

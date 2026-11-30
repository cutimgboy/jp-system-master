import { ChevronLeft, PlusCircle } from 'lucide-react';
import { CustomerServiceEntry } from '../../components/CustomerServiceEntry';
import { devWarnOnce } from '../../utils/devLog';
import { useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { apiClient, extractData } from '../../utils/api';
import { track } from '../../utils/track';
import { VisaCard } from '../../components/VisaCard';
import { tx } from "../../i18n/text";
interface BankCard {
  id: number;
  bankName: string;
  accountName: string;
  accountNumber: string;
  swiftCode: string | null;
}
export function Deposit() {
  const navigate = useNavigate();
  const [bankCards, setBankCards] = useState<BankCard[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetchBankCards();
    // deposit_page_view：入金页曝光（first_time：是否从未入金）
    track('deposit_page_view', {
      first_time: Boolean(localStorage.getItem('deposit_first_time_done') === null),
    });
    if (localStorage.getItem('deposit_first_time_done') === null) {
      localStorage.setItem('deposit_first_time_done', '1');
    }
  }, []);
  const fetchBankCards = async () => {
    try {
      const response: any = await apiClient.get('/bank-card/list');
      let cards = extractData(response) || [];
      if (!Array.isArray(cards)) {
        cards = [];
      }
      setBankCards(cards);
    } catch (error) {
      // 加载失败：展示空态（引导添加），不回退本地演示卡
      devWarnOnce(tx("获取银行卡列表失败:"), error);
      setBankCards([]);
    } finally {
      setLoading(false);
    }
  };
  const handleBankCardClick = (card: BankCard) => {
    // deposit_entry_click：选择卡通道进入绑卡信息页
    track('deposit_entry_click', { entry_source: 'deposit_page_card' });
    navigate('/deposit/funds', {
      state: {
        userBankCard: card
      }
    });
  };
  // 返回：优先走浏览器历史；无上一条历史（如开户成功页 replace 跳入、或直达本页）时兜底回首页，避免点击无反应
  const handleBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) {
      navigate(-1);
    } else {
      navigate('/', { replace: true });
    }
  };
  return <div className="min-h-screen bg-[#09090b] text-white">
      <div className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button onClick={handleBack} className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10">
          <ChevronLeft className="rtl:rotate-180" size={24}  />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[18px] font-medium text-white">{tx("存入资金")}</h1>
        <CustomerServiceEntry />
      </div>

      <div className="px-5 pb-10 pt-8">
        <motion.div initial={{
        opacity: 0,
        y: 20
      }} animate={{
        opacity: 1,
        y: 0
      }} transition={{
        duration: 0.4,
        ease: 'easeOut'
      }}>
          <h2 className="mb-2 text-[28px] font-bold tracking-tight">{tx("存入资金")}</h2>
          <p className="mb-8 text-[14px] text-[#8a8a93]">{tx("选择入金的 Visa 信用卡")}</p>

          <div className="flex flex-col gap-4">
            {loading ? <div className="rounded-[20px] border border-white/10 bg-[#14141c]/80 p-8 text-center text-[#8a8a93]">{tx("加载中...")}</div> : bankCards.length === 0 ? <div className="rounded-[20px] border border-dashed border-white/10 bg-[#14141c]/80 px-6 py-10 text-center">
                <span className="mb-4 block text-[36px] font-black italic tracking-wider text-white/15">VISA</span>
                <p className="text-[15px] font-medium text-white">{tx("请先添加您的 Visa 信用卡")}</p>
                <button type="button" onClick={() => navigate('/my-bank/add')} className="mt-6 inline-flex h-[44px] items-center justify-center rounded-full bg-gradient-to-r from-[#6c48f5] to-[#8c6bff] px-6 text-[14px] font-medium text-white shadow-[0_4px_16px_rgba(108,72,245,0.3)] transition-all hover:opacity-90">
                  {tx("添加 Visa 信用卡")}
                </button>
              </div> : bankCards.map(card => <VisaCard key={card.id} accountNumber={card.accountNumber} accountName={card.accountName} onClick={() => handleBankCardClick(card)} />)}

            <button type="button" onClick={() => navigate('/my-bank/add')} className="mt-2 flex items-center justify-center gap-2 rounded-[20px] border-[1.5px] border-dashed border-white/20 bg-transparent p-5 text-[#8a8a93] transition-all hover:border-white/40 hover:bg-white/5 hover:text-white">
              <PlusCircle size={20} />
              <span className="text-[16px] font-medium tracking-wide">{tx("添加 Visa 信用卡")}</span>
            </button>
          </div>
        </motion.div>
      </div>
    </div>;
}

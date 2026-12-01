import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Construction } from 'lucide-react';
import { useI18n } from '../store/language';

export default function PlaceholderPage({ title, description }: { title: string; description?: string }) {
  const navigate = useNavigate();
  const { t } = useI18n();
  return (
    <div className="mx-auto flex min-h-[62vh] w-full max-w-[720px] flex-col items-center justify-center text-center">
      <div
        className="flex h-14 w-14 items-center justify-center rounded-2xl"
        style={{ background: 'var(--bg-panel-2)', color: 'var(--brand-to)' }}
      >
        <Construction size={24} />
      </div>
      <h1 className="mt-5 text-[22px] font-semibold">{title}</h1>
      <p className="mt-2 max-w-[420px] text-[13px] leading-6" style={{ color: 'var(--text-secondary)' }}>
        {description ?? t('该模块正在按《Web 交易端功能框架与界面设计》分批实现中，当前已完成 Dashboard。')}
      </p>
      <button
        type="button"
        onClick={() => navigate('/')}
        className="btn-ghost mt-6 flex h-9 items-center gap-1.5 px-4 text-[12.5px]"
      >
        <ArrowLeft size={14} /> {t('返回 Dashboard')}
      </button>
    </div>
  );
}

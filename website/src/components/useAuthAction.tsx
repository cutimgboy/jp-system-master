'use client';

import { useState, useEffect } from 'react';
import { QrCode, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

const MOBILE_TRADE_URL = `${process.env.NEXT_PUBLIC_TRADE_ORIGIN ?? 'http://localhost:5173'}/market`;
const QR_CODE_URL = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(MOBILE_TRADE_URL)}`;

export function useAuthAction() {
  const [isMobile, setIsMobile] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const trigger = () => {
    if (isMobile) {
      window.location.href = MOBILE_TRADE_URL;
    } else {
      setIsQrModalOpen(true);
    }
  };

  return { isMobile, isQrModalOpen, setIsQrModalOpen, trigger };
}

export function QrModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('nav');
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 animate-[fadeIn_0.15s_ease-in-out]"
      onClick={onClose}
    >
      <div
        className="relative bg-white rounded-2xl shadow-2xl p-6 md:p-8 max-w-[340px] w-[90%]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-primary-dark transition-colors"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="flex flex-col items-center text-center">
          <div className="w-[240px] h-[240px] rounded-xl bg-gray-50 p-3 flex items-center justify-center mb-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={QR_CODE_URL}
              alt="QR Code"
              width={216}
              height={216}
              className="rounded-lg"
            />
          </div>
          <div className="flex items-center gap-2 mb-2">
            <QrCode className="w-5 h-5 text-primary-blue" />
            <h3 className="text-lg font-bold text-primary-dark">
              {t('qrModal.title')}
            </h3>
          </div>
          <p className="text-sm text-text-secondary">{t('qrModal.subtitle')}</p>
        </div>
      </div>
    </div>
  );
}

export { MOBILE_TRADE_URL, QR_CODE_URL };

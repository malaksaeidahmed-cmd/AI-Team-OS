import React, { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#2A2A30] bg-[#141418] px-3 py-2 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#CCFF00]/60 hover:text-[#CCFF00] whitespace-nowrap shrink-0"
      >
        <Download className="h-4 w-4 text-[#CCFF00]" />
        {!compact && <span>تثبيت التطبيق</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#2A2A30] bg-[#141418] px-3 py-2 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#CCFF00]/60 hover:text-[#CCFF00] whitespace-nowrap shrink-0"
        >
          <Share className="h-4 w-4 text-[#CCFF00]" />
          {!compact && <span>تثبيت على iOS</span>}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-[#1F1F23] bg-[#0E0E10] p-6">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                  تثبيت TEAM OS على iPhone
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="إغلاق دليل التثبيت"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-zinc-300">
                <li>1. اضغط على زر المشاركة (Share) في شريط متصفح Safari.</li>
                <li>2. اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).</li>
                <li>3. اضغط «إضافة» لتشغيل TEAM OS كتطبيق مستقل.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#CCFF00] py-2.5 text-sm font-bold text-[#050505] hover:bg-[#d8ff33]"
              >
                حسناً
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#0E0E10] px-3 py-2 text-xs font-medium text-[#F59E0B] shadow-lg lg:bottom-4"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>وضع عدم الاتصال — التعديلات محفوظة محلياً</span>
    </div>
  );
};

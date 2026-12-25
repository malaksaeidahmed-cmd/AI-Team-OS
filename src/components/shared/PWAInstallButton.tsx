import React, { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

interface PWAInstallButtonProps {
  compact?: boolean;
  showGuideFallback?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  showGuideFallback = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        aria-label="تثبيت التطبيق"
        className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#2B2B3A] bg-[#181822] px-3 py-2 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FF4D94]/60 hover:text-[#FF4D94] whitespace-nowrap shrink-0 ${className}`}
      >
        <Download className="h-4 w-4 text-[#FF4D94]" />
        {!compact && <span>تثبيت التطبيق</span>}
      </button>
    );
  }

  if (isIOS || showGuideFallback) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          aria-label={isIOS ? 'تثبيت على iOS' : 'تثبيت كتطبيق (PWA)'}
          className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#2B2B3A] bg-[#181822] px-3 py-2 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FF4D94]/60 hover:text-[#FF4D94] whitespace-nowrap shrink-0 ${className}`}
        >
          {isIOS ? (
            <Share className="h-4 w-4 text-[#FF4D94]" />
          ) : (
            <Download className="h-4 w-4 text-[#FF4D94]" />
          )}
          {!compact && <span>{isIOS ? 'تثبيت على iOS' : 'تثبيت كتطبيق (PWA)'}</span>}
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-[#23232F] bg-[#121218] p-6">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                  تثبيت TEAM OS على الشاشة الرئيسية
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="إغلاق دليل التثبيت"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-zinc-300">
                {isIOS ? (
                  <>
                    <li>1. اضغط على زر المشاركة (Share) في شريط متصفح Safari.</li>
                    <li>2. اختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).</li>
                    <li>3. اضغط «إضافة» لتشغيل TEAM OS كتطبيق مستقل.</li>
                  </>
                ) : (
                  <>
                    <li>1. افتح قائمة المتصفح (⋮ في Chrome/Edge) أو أيقونة التثبيت بشريط العنوان.</li>
                    <li>2. اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</li>
                    <li>3. سيعمل TEAM OS كتطبيق مستقل بشاشة كاملة مع دعم العمل أوفلاين.</li>
                  </>
                )}
              </ol>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] py-2.5 text-sm font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00]"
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
      className="no-print fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#121218] px-3 py-2 text-xs font-medium text-[#F59E0B] shadow-lg lg:bottom-4"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>وضع عدم الاتصال — التعديلات محفوظة محلياً</span>
    </div>
  );
};

import React, { useState } from 'react';
import { ArrowLeft, ExternalLink, Eye, EyeOff, KeyRound, Lock, ShieldCheck, User as UserIcon } from 'lucide-react';
import { motion } from 'framer-motion';
import { useTeamOS } from '../../context/TeamOSContext';
import { BrandLogo } from '../shared/BrandLogo';
import { PWAInstallButton } from '../shared/PWAInstallButton';

export const LoginScreen: React.FC = () => {
  const { login, db, storageMode, isCloudHydrating } = useTeamOS();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const result = login(username, password);
    if (!result.ok) {
      setError(result.error || 'تعذر تسجيل الدخول.');
    }
  };

  const quickFill = (user: string, pass: string) => {
    setUsername(user);
    setPassword(pass);
    setError('');
  };

  return (
    <div className="flex min-h-screen flex-col justify-between overflow-x-hidden bg-[#0B0B0F] px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10">
      {/* Top minimal bar */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2.5 sm:gap-4">
        <div className="min-w-0 max-w-full rounded-xl border border-[#23232F] bg-[#121218] px-2.5 py-1.5 sm:px-3">
          <BrandLogo variant="horizontal" showExternalIcon />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="sm:hidden">
            <PWAInstallButton compact showGuideFallback />
          </div>
          <div className="hidden sm:block">
            <PWAInstallButton showGuideFallback />
          </div>
        </div>
      </header>

      {/* Main Split Grid — Login form first on mobile for immediate access */}
      <main className="mx-auto my-5 grid w-full max-w-6xl items-stretch gap-5 sm:my-8 sm:gap-8 lg:grid-cols-12">
        {/* Right side on desktop / Second on mobile (RTL editorial intro) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="order-2 flex min-w-0 flex-col justify-between rounded-2xl border border-[#23232F] bg-[#121218] p-5 sm:p-10 lg:order-1 lg:col-span-7"
        >
          <div>
            <p className="text-xs font-semibold text-[#FF4D94]">
              {db.settings.diplomaBatchName}
            </p>
            <h1 className="mt-3 max-w-xl font-display text-2xl font-extrabold leading-tight text-[#F4F4F5] sm:mt-4 sm:text-4xl [text-wrap:balance]">
              غرفة عمليات ذكية لإدارة فريق الدبلومة الأوفلاين بدقة وسرعة.
            </h1>
            <p className="mt-3 max-w-lg text-xs leading-relaxed text-zinc-400 sm:mt-4 sm:text-base">
              توزيع المهام عبر الذكاء الاصطناعي على المسارات الخمسة، مراجعة التسليمات بتقييمات واضحة، ومساعد ذكي مقفل على تخصص كل عضو في الفريق.
            </p>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-2.5 border-t border-[#23232F] pt-5 sm:mt-10 sm:gap-4 sm:pt-6">
            <div className="min-w-0">
              <p className="num-ltr text-xl font-bold text-[#FF4D94] sm:text-2xl">5</p>
              <p className="mt-1 text-[11px] font-medium text-zinc-300 sm:text-xs">مسارات تشغيل</p>
              <p className="mt-0.5 hidden text-[11px] text-zinc-500 sm:block">محتوى · تصميم · مبيعات · لوجستيات · تدريب</p>
            </div>
            <div className="min-w-0">
              <p className="num-ltr text-xl font-bold text-[#F4F4F5] sm:text-2xl">30/40/30</p>
              <p className="mt-1 text-[11px] font-medium text-zinc-300 sm:text-xs">تقييم التعيين</p>
              <p className="mt-0.5 hidden text-[11px] text-zinc-500 sm:block">التزام · جودة · مبادرة</p>
            </div>
            <div className="min-w-0">
              <p className="num-ltr text-xl font-bold text-[#F4F4F5] sm:text-2xl">AI</p>
              <p className="mt-1 text-[11px] font-medium text-zinc-300 sm:text-xs">تخطيط وتقارير</p>
              <p className="mt-0.5 hidden text-[11px] text-zinc-500 sm:block">توليد خطط العمل وتحليل الاختناقات</p>
            </div>
          </div>
        </motion.section>

        {/* Left side on desktop / First on mobile (Login Form) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.06 }}
          className="order-1 flex min-w-0 flex-col justify-between rounded-2xl border border-[#23232F] bg-[#121218] p-5 sm:p-8 lg:order-2 lg:col-span-5"
        >
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-400">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#FF4D94]" />
              <span>دخول خاص بفريق العمل فقط</span>
            </div>
            <h2 className="mt-2 font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
              تسجيل الدخول
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              استخدم بيانات الدخول المُرسلة لك من قائد الفريق. لا يوجد تسجيل عام.
            </p>
            {storageMode === 'firestore' && isCloudHydrating && (
              <p className="mt-2 text-[11px] font-medium text-[#FF4D94]">
                جاري مزامنة حسابات الفريق من السحابة...
              </p>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4 sm:mt-6">
              <div>
                <label htmlFor="login-username" className="block text-xs font-medium text-zinc-300">
                  اسم المستخدم
                </label>
                <div className="relative mt-1.5">
                  <UserIcon className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="login-username"
                    type="text"
                    dir="ltr"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="admin"
                    className="num-ltr min-h-[44px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] py-2.5 pr-10 pl-3.5 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#FF4D94] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-medium text-zinc-300">
                  كلمة المرور
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="num-ltr min-h-[44px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] py-2.5 pr-10 pl-11 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#FF4D94] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-zinc-500 hover:text-zinc-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs font-medium text-[#FCA5A5]"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:from-[#FF0080] hover:to-[#FF8C00] active:scale-[0.99]"
              >
                <span>دخول إلى مساحة العمل</span>
                <ArrowLeft className="h-4 w-4" />
              </button>
            </form>
          </div>

          {/* Demo Accounts Quick Fill */}
          <div className="mt-5 border-t border-[#23232F] pt-4 sm:mt-6 sm:pt-5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <KeyRound className="h-3.5 w-3.5 shrink-0 text-[#FF4D94]" />
              <span>حسابات التجربة السريعة (اضغط للتعبئة):</span>
            </div>
            <div className="mt-2.5 space-y-2">
              {[
                { label: 'المدير العام (Admin)', user: 'admin', pass: 'admin123' },
                { label: 'قائد عمليات (Team Lead)', user: 'lead_ops', pass: 'lead123' },
                { label: 'مصممة جرافيك (حساب مفعّل)', user: 'sara_design', pass: 'team123' },
                { label: 'مساعدة تدريب (أول دخول + QR)', user: 'mariam_ta', pass: 'team123' },
              ].map((demo) => (
                <button
                  key={demo.user}
                  type="button"
                  onClick={() => quickFill(demo.user, demo.pass)}
                  className="flex min-h-[44px] w-full flex-col items-start justify-center gap-0.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 py-2 text-right transition-colors hover:border-[#FF4D94]/50 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-3.5"
                >
                  <span className="text-xs font-semibold text-[#F4F4F5]">{demo.label}</span>
                  <span className="num-ltr text-[11px] text-zinc-400">
                    {demo.user} / {demo.pass}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </motion.section>
      </main>

      {/* Footer */}
      <footer className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-2 border-t border-[#23232F] pt-4 text-xs text-zinc-500 sm:flex-row sm:items-center">
        <span>نظام إدارة وتشغيل الفرق — دبلومة التسويق عبر السوشيال ميديا أوفلاين</span>
        <a
          href="https://islamsaeid.me"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-zinc-400 transition-colors hover:text-[#FF4D94]"
        >
          <span className="font-semibold text-zinc-300">إسلام سعيد</span>
          <span className="text-zinc-600">|</span>
          <span className="num-ltr font-bold text-[#FF4D94]">TEAM OS</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </footer>
    </div>
  );
};

import React, { useState } from 'react';
import { ArrowLeft, ExternalLink, Eye, EyeOff, KeyRound, Lock, ShieldCheck, User as UserIcon } from 'lucide-react';
import { motion } from 'framer-motion';
import { useTeamOS } from '../../context/TeamOSContext';
import { PWAInstallButton } from '../shared/PWAInstallButton';

export const LoginScreen: React.FC = () => {
  const { login, db } = useTeamOS();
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
    <div className="flex min-h-screen flex-col justify-between bg-[#050505] px-4 py-6 sm:px-6 lg:px-10">
      {/* Top minimal bar */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1F1F23] bg-[#0E0E10]">
            <span className="num-ltr text-sm font-bold text-[#CCFF00]">TO</span>
          </div>
          <span className="num-ltr font-display text-lg font-extrabold tracking-tight text-[#F4F4F5]">
            TEAM OS
          </span>
        </div>
        <div className="flex items-center gap-3">
          <PWAInstallButton />
          <a
            href="https://islamsaeid.me"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-[#CCFF00] whitespace-nowrap shrink-0"
          >
            <span className="num-ltr">islamsaeid.me</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </header>

      {/* Main Split Grid */}
      <main className="mx-auto my-8 grid w-full max-w-6xl items-stretch gap-8 lg:grid-cols-12">
        {/* Right side (RTL primary editorial intro) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="flex flex-col justify-between rounded-2xl border border-[#1F1F23] bg-[#0E0E10] p-6 sm:p-10 lg:col-span-7"
        >
          <div>
            <p className="text-xs font-semibold text-[#CCFF00]">
              {db.settings.diplomaBatchName}
            </p>
            <h1 className="mt-4 max-w-xl font-display text-3xl font-extrabold leading-tight text-[#F4F4F5] sm:text-4xl [text-wrap:balance]">
              غرفة عمليات ذكية لإدارة فريق الدبلومة الأوفلاين بدقة وسرعة.
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-zinc-400 sm:text-base">
              توزيع المهام عبر الذكاء الاصطناعي على المسارات الخمسة، مراجعة التسليمات بتقييمات واضحة، ومساعد ذكي مقفل على تخصص كل عضو في الفريق.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 border-t border-[#1F1F23] pt-6 sm:grid-cols-3">
            <div>
              <p className="num-ltr text-2xl font-bold text-[#CCFF00]">5</p>
              <p className="mt-1 text-xs font-medium text-zinc-300">مسارات تشغيل متكاملة</p>
              <p className="mt-0.5 text-[11px] text-zinc-500">محتوى · تصميم · مبيعات · لوجستيات · تدريب</p>
            </div>
            <div>
              <p className="num-ltr text-2xl font-bold text-[#F4F4F5]">30/40/30</p>
              <p className="mt-1 text-xs font-medium text-zinc-300">إطار تقييم التعيين</p>
              <p className="mt-0.5 text-[11px] text-zinc-500">التزام · جودة · مبادرة</p>
            </div>
            <div>
              <p className="num-ltr text-2xl font-bold text-[#F4F4F5]">AI</p>
              <p className="mt-1 text-xs font-medium text-zinc-300">تخطيط وتقارير تنفيذية</p>
              <p className="mt-0.5 text-[11px] text-zinc-500">توليد خطط العمل وتحليل الاختناقات</p>
            </div>
          </div>
        </motion.section>

        {/* Left side (Login Form) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.06 }}
          className="flex flex-col justify-between rounded-2xl border border-[#1F1F23] bg-[#0E0E10] p-6 sm:p-8 lg:col-span-5"
        >
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-400">
              <ShieldCheck className="h-4 w-4 text-[#CCFF00]" />
              <span>دخول خاص بفريق العمل فقط</span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-bold text-[#F4F4F5]">
              تسجيل الدخول
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              استخدم بيانات الدخول المُرسلة لك من قائد الفريق. لا يوجد تسجيل عام.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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
                    className="num-ltr min-h-[44px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] py-2.5 pr-10 pl-3.5 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#CCFF00] focus:outline-none"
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
                    className="num-ltr min-h-[44px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] py-2.5 pr-10 pl-11 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#CCFF00] focus:outline-none"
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
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#CCFF00] px-4 py-2.5 text-sm font-bold text-[#050505] transition-colors hover:bg-[#d6ff33] active:scale-[0.99]"
              >
                <span>دخول إلى مساحة العمل</span>
                <ArrowLeft className="h-4 w-4" />
              </button>
            </form>
          </div>

          {/* Demo Accounts Quick Fill */}
          <div className="mt-6 border-t border-[#1F1F23] pt-5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <KeyRound className="h-3.5 w-3.5 text-[#CCFF00]" />
              <span>حسابات التجربة السريعة (اضغط للتعبئة):</span>
            </div>
            <div className="mt-2.5 space-y-2">
              <button
                type="button"
                onClick={() => quickFill('admin', 'admin123')}
                className="flex min-h-[42px] w-full items-center justify-between gap-3 rounded-lg border border-[#1F1F23] bg-[#050505] px-3.5 py-2 text-right transition-colors hover:border-[#CCFF00]/50"
              >
                <span className="text-xs font-semibold text-[#F4F4F5] whitespace-nowrap">
                  المدير (Admin)
                </span>
                <span className="num-ltr text-[11px] text-zinc-400 whitespace-nowrap">
                  admin / admin123
                </span>
              </button>
              <button
                type="button"
                onClick={() => quickFill('sara_design', 'team123')}
                className="flex min-h-[42px] w-full items-center justify-between gap-3 rounded-lg border border-[#1F1F23] bg-[#050505] px-3.5 py-2 text-right transition-colors hover:border-[#CCFF00]/50"
              >
                <span className="text-xs font-semibold text-[#F4F4F5] whitespace-nowrap">
                  مصممة جرافيك (حساب مفعّل)
                </span>
                <span className="num-ltr text-[11px] text-zinc-400 whitespace-nowrap">
                  sara_design / team123
                </span>
              </button>
              <button
                type="button"
                onClick={() => quickFill('mariam_ta', 'team123')}
                className="flex min-h-[42px] w-full items-center justify-between gap-3 rounded-lg border border-[#1F1F23] bg-[#050505] px-3.5 py-2 text-right transition-colors hover:border-[#CCFF00]/50"
              >
                <span className="text-xs font-semibold text-[#F4F4F5] whitespace-nowrap">
                  مساعدة تدريب (أول دخول Onboarding)
                </span>
                <span className="num-ltr text-[11px] text-zinc-400 whitespace-nowrap">
                  mariam_ta / team123
                </span>
              </button>
            </div>
          </div>
        </motion.section>
      </main>

      {/* Footer */}
      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-[#1F1F23] pt-4 text-xs text-zinc-500">
        <span>نظام إدارة وتشغيل الفرق — دبلومة التسويق عبر السوشيال ميديا أوفلاين</span>
        <a
          href="https://islamsaeid.me"
          target="_blank"
          rel="noopener noreferrer"
          dir="ltr"
          className="inline-flex items-center gap-1 text-zinc-400 transition-colors hover:text-[#CCFF00]"
        >
          <span>Powered by</span>
          <span className="num-ltr font-semibold">islamsaeid.me</span>
        </a>
      </footer>
    </div>
  );
};

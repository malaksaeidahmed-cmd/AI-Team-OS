import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Lock, LogOut, ShieldAlert, UserCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { useTeamOS } from '../../context/TeamOSContext';
import { DEPARTMENTS } from '../../types/team';
import { validateOnboardingStep, type OnboardingInput } from '../../utils/taskLogic';

export const OnboardingStepper: React.FC = () => {
  const { currentUser, completeOnboarding, logout } = useTeamOS();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState<OnboardingInput>({
    fullName: currentUser?.fullName || '',
    phone: '',
    email: '',
    portfolioUrl: '',
    universityAvailability: '',
    emergencyContact: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (!currentUser) return null;
  const deptName = currentUser.department ? DEPARTMENTS[currentUser.department].nameAr : 'الفريق';

  const updateField = (key: keyof OnboardingInput, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleNext = () => {
    const check = validateOnboardingStep(step, form);
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    setErrors({});
    if (step === 1) setStep(2);
    else if (step === 2) setStep(3);
  };

  const handleFinish = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateOnboardingStep(3, form);
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    completeOnboarding(form);
  };

  const stepsMeta = [
    { id: 1, title: 'البيانات الشخصية والتواصل' },
    { id: 2, title: 'الجامعة والتفرغ والطوارئ' },
    { id: 3, title: 'تعيين كلمة المرور الخاصة' },
  ] as const;

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#050505] px-4 py-6 sm:px-6">
      <header className="mx-auto flex w-full max-w-2xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#1F1F23] bg-[#0E0E10]">
            <span className="num-ltr text-xs font-bold text-[#CCFF00]">TO</span>
          </div>
          <span className="num-ltr font-display text-base font-bold text-[#F4F4F5]">TEAM OS</span>
        </div>
        <button
          type="button"
          onClick={logout}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1F1F23] px-3 text-xs font-medium text-zinc-400 hover:border-zinc-700 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>تسجيل الخروج</span>
        </button>
      </header>

      <main className="mx-auto my-8 w-full max-w-2xl">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-[#1F1F23] bg-[#0E0E10] p-6 sm:p-8"
        >
          <div className="flex items-start justify-between gap-4 border-b border-[#1F1F23] pb-5">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#CCFF00]">
                <UserCheck className="h-4 w-4" />
                <span>إعداد الحساب الإلزامي لأول مرة</span>
              </div>
              <h1 className="mt-2 font-display text-2xl font-bold text-[#F4F4F5]">
                أهلاً بك في فريق الدبلومة
              </h1>
              <p className="mt-1 text-xs text-zinc-400">
                المسار: <span className="text-zinc-200">{deptName}</span> · المسمى:{' '}
                <span className="text-zinc-200">{currentUser.roleTitle}</span> · الحساب:{' '}
                <span className="num-ltr text-zinc-300">@{currentUser.username}</span>
              </p>
            </div>
            <span className="num-ltr text-xs font-semibold text-zinc-400">{step} / 3</span>
          </div>

          {/* Stepper Indicator */}
          <div className="mt-6 grid grid-cols-3 gap-2">
            {stepsMeta.map((s) => {
              const active = step === s.id;
              const done = step > s.id;
              return (
                <div key={s.id} className="space-y-1.5">
                  <div
                    className={`h-1.5 w-full rounded-full transition-colors ${
                      done || active ? 'bg-[#CCFF00]' : 'bg-[#1F1F23]'
                    }`}
                  />
                  <p
                    className={`text-[11px] font-medium ${
                      active ? 'text-[#F4F4F5]' : done ? 'text-[#CCFF00]' : 'text-zinc-500'
                    }`}
                  >
                    <span className="num-ltr ml-1">{s.id}.</span>
                    {s.title}
                  </p>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleFinish} className="mt-7 space-y-5">
            {step === 1 && (
              <div className="space-y-4">
                <div>
                  <label htmlFor="ob-fullname" className="block text-xs font-medium text-zinc-300">
                    الاسم الكامل (ثلاثي) *
                  </label>
                  <input
                    id="ob-fullname"
                    type="text"
                    value={form.fullName}
                    onChange={(e) => updateField('fullName', e.target.value)}
                    placeholder="مثال: مريم أشرف محمود"
                    className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3.5 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#CCFF00] focus:outline-none"
                  />
                  {errors.fullName && <p className="mt-1 text-xs text-[#EF4444]">{errors.fullName}</p>}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="ob-phone" className="block text-xs font-medium text-zinc-300">
                      رقم الموبايل / واتساب *
                    </label>
                    <input
                      id="ob-phone"
                      type="tel"
                      dir="ltr"
                      value={form.phone}
                      onChange={(e) => updateField('phone', e.target.value)}
                      placeholder="+201012345678"
                      className="num-ltr mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3.5 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#CCFF00] focus:outline-none"
                    />
                    {errors.phone && <p className="mt-1 text-xs text-[#EF4444]">{errors.phone}</p>}
                  </div>
                  <div>
                    <label htmlFor="ob-email" className="block text-xs font-medium text-zinc-300">
                      البريد الإلكتروني *
                    </label>
                    <input
                      id="ob-email"
                      type="email"
                      dir="ltr"
                      value={form.email}
                      onChange={(e) => updateField('email', e.target.value)}
                      placeholder="name@domain.com"
                      className="num-ltr mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3.5 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#CCFF00] focus:outline-none"
                    />
                    {errors.email && <p className="mt-1 text-xs text-[#EF4444]">{errors.email}</p>}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div>
                  <label htmlFor="ob-portfolio" className="block text-xs font-medium text-zinc-300">
                    رابط البورتفوليو أو LinkedIn (اختياري)
                  </label>
                  <input
                    id="ob-portfolio"
                    type="url"
                    dir="ltr"
                    value={form.portfolioUrl}
                    onChange={(e) => updateField('portfolioUrl', e.target.value)}
                    placeholder="https://behance.net/username"
                    className="num-ltr mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3.5 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#CCFF00] focus:outline-none"
                  />
                  {errors.portfolioUrl && (
                    <p className="mt-1 text-xs text-[#EF4444]">{errors.portfolioUrl}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="ob-availability" className="block text-xs font-medium text-zinc-300">
                    الجامعة / جدول التفرغ الأسبوعي *
                  </label>
                  <textarea
                    id="ob-availability"
                    rows={3}
                    value={form.universityAvailability}
                    onChange={(e) => updateField('universityAvailability', e.target.value)}
                    placeholder="مثال: كلية التجارة — متاح يومياً بعد الساعة 3 عصراً والجمعة والسبت بالكامل"
                    className="mt-1.5 w-full rounded-lg border border-[#1F1F23] bg-[#050505] p-3.5 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#CCFF00] focus:outline-none"
                  />
                  {errors.universityAvailability && (
                    <p className="mt-1 text-xs text-[#EF4444]">{errors.universityAvailability}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="ob-emergency" className="block text-xs font-medium text-zinc-300">
                    جهة اتصال للطوارئ (الاسم + الرقم) *
                  </label>
                  <input
                    id="ob-emergency"
                    type="text"
                    value={form.emergencyContact}
                    onChange={(e) => updateField('emergencyContact', e.target.value)}
                    placeholder="مثال: أحمد علي (الأخ) 01001234567"
                    className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3.5 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#CCFF00] focus:outline-none"
                  />
                  {errors.emergencyContact && (
                    <p className="mt-1 text-xs text-[#EF4444]">{errors.emergencyContact}</p>
                  )}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-lg border border-[#1F1F23] bg-[#050505] p-3.5 text-xs text-zinc-300">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#CCFF00]" />
                  <span>
                    استبدل كلمة المرور المؤقتة بكلمة مرور شخصية جديدة. سيتم فتح لوحة مهامك فور الحفظ ولن يُطلب منك هذا النموذج مجدداً.
                  </span>
                </div>

                <div>
                  <label htmlFor="ob-pass" className="block text-xs font-medium text-zinc-300">
                    كلمة المرور الشخصية الجديدة *
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      id="ob-pass"
                      type="password"
                      dir="ltr"
                      value={form.newPassword}
                      onChange={(e) => updateField('newPassword', e.target.value)}
                      placeholder="6 أحرف على الأقل"
                      className="num-ltr min-h-[44px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] py-2.5 pr-10 pl-3.5 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#CCFF00] focus:outline-none"
                    />
                  </div>
                  {errors.newPassword && (
                    <p className="mt-1 text-xs text-[#EF4444]">{errors.newPassword}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="ob-pass-confirm" className="block text-xs font-medium text-zinc-300">
                    تأكيد كلمة المرور الجديدة *
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      id="ob-pass-confirm"
                      type="password"
                      dir="ltr"
                      value={form.confirmPassword}
                      onChange={(e) => updateField('confirmPassword', e.target.value)}
                      placeholder="أعد كتابة كلمة المرور"
                      className="num-ltr min-h-[44px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] py-2.5 pr-10 pl-3.5 text-sm text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#CCFF00] focus:outline-none"
                    />
                  </div>
                  {errors.confirmPassword && (
                    <p className="mt-1 text-xs text-[#EF4444]">{errors.confirmPassword}</p>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 border-t border-[#1F1F23] pt-5">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#1F1F23] px-4 text-sm font-medium text-zinc-300 hover:border-zinc-700 hover:text-white"
                >
                  <ArrowRight className="h-4 w-4" />
                  <span>السابق</span>
                </button>
              ) : (
                <div />
              )}

              {step < 3 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#CCFF00] px-5 text-sm font-bold text-[#050505] hover:bg-[#d6ff33]"
                >
                  <span>الخطوة التالية</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#CCFF00] px-6 text-sm font-bold text-[#050505] hover:bg-[#d6ff33]"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>حفظ الملف ودخول مساحة العمل</span>
                </button>
              )}
            </div>
          </form>
        </motion.div>
      </main>

      <footer className="mx-auto w-full max-w-2xl text-center text-xs text-zinc-500">
        Powered by{' '}
        <a
          href="https://islamsaeid.me"
          target="_blank"
          rel="noopener noreferrer"
          className="num-ltr font-semibold text-zinc-400 hover:text-[#CCFF00]"
        >
          islamsaeid.me
        </a>
      </footer>
    </div>
  );
};

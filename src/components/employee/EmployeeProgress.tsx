import React, { useMemo } from 'react';
import { Award, CheckCircle2, Clock, Star, TrendingUp } from 'lucide-react';
import { useTeamOS } from '../../context/TeamOSContext';
import { computeMemberEvaluation } from '../../utils/analytics';

export const EmployeeProgress: React.FC = () => {
  const { db, currentUser } = useTeamOS();
  if (!currentUser) return null;

  const evaluation = useMemo(
    () => computeMemberEvaluation(currentUser, db.tasks, db.checkIns),
    [currentUser, db.tasks, db.checkIns]
  );

  const reviewedTasks = useMemo(
    () =>
      db.tasks
        .filter((t) => t.assigneeId === currentUser.id && t.review)
        .sort(
          (a, b) =>
            new Date(b.review!.reviewedAt).getTime() - new Date(a.review!.reviewedAt).getTime()
        ),
    [db.tasks, currentUser.id]
  );

  const pillars = [
    {
      label: 'الالتزام بالمواعيد والمتابعة (30%)',
      score: evaluation.commitmentScore,
      detail: `نسبة التسليم بالموعد ${evaluation.onTimeRate}% · ${evaluation.checkInCount} متابعة يومية`,
    },
    {
      label: 'جودة المخرجات والتقييم (40%)',
      score: evaluation.qualityScore,
      detail: `متوسط تقييم المدير ${evaluation.avgRating} من 5 نجوم`,
    },
    {
      label: 'المبادرة وسرعة الإنجاز (30%)',
      score: evaluation.initiativeScore,
      detail: `إنجاز ${evaluation.completedCount} من ${evaluation.totalAssigned} مهام مُسندة`,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
          بطاقة الأداء الشخصي ومؤشر التعيين
        </h2>
        <p className="mt-1 text-xs text-zinc-400">
          اعرف موقعك الحقيقي بشفافية كاملة وفق معيار التقييم المعتمد بعد فترة الـ 3 أشهر (30% التزام · 40% جودة · 30% مبادرة).
        </p>
      </div>

      {/* Main Scorecard Summary */}
      <section className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-6 lg:col-span-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#CCFF00]">
              <Award className="h-4 w-4" />
              <span>التقييم التراكمي الحالي</span>
            </div>
            <div className="mt-4 flex items-baseline gap-2">
              <span className="num-ltr text-5xl font-extrabold text-[#CCFF00]">
                {evaluation.overallScore}
              </span>
              <span className="num-ltr text-base text-zinc-500">/ 100</span>
            </div>
            <p className="mt-2 text-sm font-bold text-[#F4F4F5]">{evaluation.hiringReadiness}</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              {evaluation.overallScore >= 85
                ? 'أداؤك استثنائي ومتسق في الجودة والالتزام — استمر بهذا المستوى لتثبيت ترشيحك للتعيين.'
                : evaluation.overallScore >= 70
                ? 'مستوى قوي جداً! ركّز على تقليل التعديلات والالتزام بالمتابعة اليومية لرفع تقييمك فوق 85.'
                : 'بداية جيدة — احرص على تسليم المهام قبل الموعد واستخدام المساعد الذكي لمراجعة الجودة قبل التسليم.'}
            </p>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-2 border-t border-[#1F1F23] pt-4">
            <div>
              <span className="text-[11px] text-zinc-500">مهام مكتملة</span>
              <p className="num-ltr mt-0.5 text-lg font-bold text-[#F4F4F5]">
                {evaluation.completedCount}
              </p>
            </div>
            <div>
              <span className="text-[11px] text-zinc-500">الالتزام</span>
              <p className="num-ltr mt-0.5 text-lg font-bold text-[#22C55E]">
                {evaluation.onTimeRate}%
              </p>
            </div>
            <div>
              <span className="text-[11px] text-zinc-500">تقييم المدير</span>
              <p className="num-ltr mt-0.5 text-lg font-bold text-[#CCFF00]">
                {evaluation.avgRating}/5
              </p>
            </div>
          </div>
        </div>

        {/* 30 / 40 / 30 Breakdown Bars */}
        <div className="flex flex-col justify-between rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-6 lg:col-span-7">
          <div className="flex items-center gap-2 text-sm font-bold text-[#F4F4F5]">
            <TrendingUp className="h-4 w-4 text-[#CCFF00]" />
            <span>تفصيل محاور التقييم الموزونة</span>
          </div>

          <div className="mt-5 space-y-5">
            {pillars.map((p) => (
              <div key={p.label}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#F4F4F5]">{p.label}</span>
                  <span className="num-ltr font-bold text-[#CCFF00]">{p.score}%</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#1F1F23]">
                  <div
                    className="h-full rounded-full bg-[#CCFF00] transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(4, p.score))}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-zinc-400">{p.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Admin Feedback History */}
      <section className="rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-5">
        <h3 className="font-display text-base font-bold text-[#F4F4F5]">
          سجل التقييمات وملاحظات قائد الفريق
        </h3>

        {reviewedTasks.length === 0 ? (
          <div className="py-12 text-center text-xs text-zinc-500">
            <Clock className="mx-auto h-7 w-7 text-zinc-600" />
            <p className="mt-2">ستظهر هنا جميع التقييمات والملاحظات بمجرد مراجعة تسليماتك.</p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-[#1F1F23]">
            {reviewedTasks.map((t) => (
              <div key={t.id} className="py-4 first:pt-1 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#F4F4F5]">{t.title}</p>
                  <div className="flex items-center gap-3 text-xs">
                    <span
                      className={
                        t.review!.decision === 'approved'
                          ? 'inline-flex items-center gap-1 font-semibold text-[#22C55E]'
                          : 'font-semibold text-[#EF4444]'
                      }
                    >
                      {t.review!.decision === 'approved' ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>معتمدة</span>
                        </>
                      ) : (
                        'طلب تعديل'
                      )}
                    </span>
                    <span className="num-ltr inline-flex items-center gap-1 font-bold text-[#CCFF00]">
                      <Star className="h-3.5 w-3.5 fill-[#CCFF00]" />
                      {t.review!.rating}/5
                    </span>
                  </div>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                  {t.review!.feedback || 'لا توجد ملاحظات إضافية.'}
                </p>
                <p className="num-ltr mt-1 text-[11px] text-zinc-500">
                  {new Date(t.review!.reviewedAt).toLocaleDateString('en-GB')}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Shield,
  Star,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { useTeamOS } from '../../context/TeamOSContext';
import type { BadgeAward } from '../../types/team';
import { computeMemberEvaluation } from '../../utils/analytics';
import { DigitalIDCard } from '../shared/DigitalIDCard';

function renderBadgeIcon(key: BadgeAward['iconKey'], earned: boolean) {
  const cls = `h-4 w-4 ${earned ? 'text-[#FF4D94]' : 'text-zinc-600'}`;
  switch (key) {
    case 'zap':
      return <Zap className={cls} />;
    case 'star':
      return <Star className={cls} />;
    case 'flame':
      return <Flame className={cls} />;
    case 'shield':
      return <Shield className={cls} />;
    case 'award':
    default:
      return <Award className={cls} />;
  }
}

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

  const earnedBadgesCount = evaluation.badges.filter((b) => b.earned).length;
  const xpPercent = Math.min(
    100,
    Math.round((evaluation.xpPoints / Math.max(1, evaluation.nextLevelXp)) * 100)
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
      detail: `متوسط تقييم المدير ${evaluation.avgRating} من 5 نجوم · إجمالي التعديلات: ${evaluation.totalRevisions}`,
    },
    {
      label: 'المبادرة والتسليم المبكر (30%)',
      score: evaluation.initiativeScore,
      detail: `إنجاز ${evaluation.completedCount} من ${evaluation.totalAssigned} مهام · تسليمات مبكرة: ${evaluation.earlyDeliveryCount}`,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
          بطاقة الأداء، النقاط، والهوية الرقمية
        </h2>
        <p className="mt-1 text-xs text-zinc-400">
          تابع مؤشر جاهزيتك للتعيين (30% التزام · 40% جودة · 30% مبادرة)، شاراتك المكتسبة، وبطاقة QR للحضور الأوفلاين.
        </p>
      </div>

      {/* Coaching Notice if 2+ Revisions Detected */}
      {evaluation.needsCoaching && (
        <div className="flex items-start gap-3 rounded-xl border border-[#F59E0B]/40 bg-[#1A140A] p-4 text-xs">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
          <div>
            <p className="font-bold text-[#FCD34D]">فرصة للتطوير والتوجيه (Coaching Tip)</p>
            <p className="mt-1 leading-relaxed text-zinc-300">
              {evaluation.coachingReasonAr} ننصحك باستخدام زر «الفحص الذكي قبل التسليم» داخل نافذة التسليم لمطابقة عملك مع معيار الإنجاز قبل إرساله.
            </p>
          </div>
        </div>
      )}

      {/* Main Scorecard Summary + 30/40/30 Pillars */}
      <section className="grid gap-4 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-6 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#FF4D94]">
              <span className="inline-flex items-center gap-1.5">
                <Award className="h-4 w-4" />
                <span>مؤشر الجاهزية للتعيين</span>
              </span>
              <span className="num-ltr text-zinc-300">
                LVL {evaluation.level} · {evaluation.levelTitleAr}
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-2">
              <span className="num-ltr text-5xl font-extrabold text-[#FF4D94]">
                {evaluation.overallScore}
              </span>
              <span className="num-ltr text-base text-zinc-500">/ 100</span>
            </div>
            <p className="mt-2 text-sm font-bold text-[#F4F4F5]">{evaluation.hiringReadiness}</p>

            {/* XP Progress Strip */}
            <div className="mt-4 rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-300">نقاط الخبرة (XP)</span>
                <span className="num-ltr font-bold text-[#FF4D94]">
                  {evaluation.xpPoints} / {evaluation.nextLevelXp} XP
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#23232F]">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-[#E11D84] to-[#FF6B00] transition-all duration-300"
                  style={{ width: `${Math.max(5, xpPercent)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2 border-t border-[#23232F] pt-4">
            <div>
              <span className="block text-[11px] text-zinc-500">مهام مكتملة</span>
              <span className="num-ltr mt-0.5 inline-block text-lg font-bold text-[#F4F4F5]">
                {evaluation.completedCount}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-zinc-500">الالتزام</span>
              <span className="num-ltr mt-0.5 inline-block text-lg font-bold text-[#22C55E]">
                {evaluation.onTimeRate}%
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-zinc-500">تقييم المدير</span>
              <span className="num-ltr mt-0.5 inline-block text-lg font-bold text-[#FF4D94]">
                {evaluation.avgRating}/5
              </span>
            </div>
          </div>
        </div>

        {/* 30 / 40 / 30 Breakdown Bars */}
        <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-6 lg:col-span-7">
          <div className="flex items-center gap-2 text-sm font-bold text-[#F4F4F5]">
            <TrendingUp className="h-4 w-4 text-[#FF4D94]" />
            <span>تفصيل محاور التقييم الموزونة</span>
          </div>

          <div className="mt-5 space-y-5">
            {pillars.map((p) => (
              <div key={p.label}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#F4F4F5]">{p.label}</span>
                  <span className="num-ltr font-bold text-[#FF4D94]">{p.score}%</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#23232F]">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-[#E11D84] to-[#FF6B00] transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(4, p.score))}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-zinc-400">{p.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Earned Badges + Digital QR ID Card */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Gamification Badges Grid */}
        <div className="min-w-0 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
            <h3 className="font-display text-base font-bold text-[#F4F4F5]">
              شارات الإنجاز (Badges)
            </h3>
            <span className="num-ltr text-xs font-bold text-[#FF4D94]">
              {earnedBadgesCount} / {evaluation.badges.length}
            </span>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {evaluation.badges.map((badge) => (
              <div
                key={badge.id}
                className={`rounded-xl border p-3.5 transition-colors ${
                  badge.earned
                    ? 'border-[#FF4D94]/40 bg-[#0B0B0F]'
                    : 'border-[#23232F] bg-[#0B0B0F]/50 opacity-55'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {renderBadgeIcon(badge.iconKey, badge.earned)}
                    <span className="text-xs font-bold text-[#F4F4F5]">{badge.labelAr}</span>
                  </div>
                  <span
                    className={`text-[10px] font-semibold ${
                      badge.earned ? 'text-[#22C55E]' : 'text-zinc-600'
                    }`}
                  >
                    {badge.earned ? 'مكتسبة' : 'مغلقة'}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                  {badge.descriptionAr}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Digital Intern ID Card with Scannable QR */}
        <div className="min-w-0 lg:col-span-6">
          <DigitalIDCard user={currentUser} batchName={db.settings.diplomaBatchName} />
        </div>
      </section>

      {/* Admin Feedback History */}
      <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5">
        <h3 className="font-display text-base font-bold text-[#F4F4F5]">
          سجل التقييمات وملاحظات قائد الفريق
        </h3>

        {reviewedTasks.length === 0 ? (
          <div className="py-12 text-center text-xs text-zinc-500">
            <Clock className="mx-auto h-7 w-7 text-zinc-600" />
            <p className="mt-2">ستظهر هنا جميع التقييمات والملاحظات بمجرد مراجعة تسليماتك.</p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-[#23232F]">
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
                    <span className="num-ltr inline-flex items-center gap-1 font-bold text-[#FF4D94]">
                      <Star className="h-3.5 w-3.5 fill-[#FF4D94]" />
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

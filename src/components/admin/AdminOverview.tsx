import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowUpLeft,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Flame,
  KeyRound,
  Megaphone,
  MessageCircle,
  MessageSquareText,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Trophy,
  Users,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import { QuickBroadcastModal } from './QuickBroadcastModal';
import { aiService, isApiKeyConfigError } from '../../services/aiService';
import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  type DepartmentId,
  type TaskStatus,
} from '../../types/team';
import {
  computeMemberEvaluation,
  computeTeamKPIs,
  computeWorkloadHeatmap,
} from '../../utils/analytics';
import {
  buildWhatsAppEscalationUrl,
  filterTasks,
  formatDeadlineCountdown,
  isTaskOverdue,
} from '../../utils/taskLogic';

export const AdminOverview: React.FC = () => {
  const { db, currentUser, blockedTasks, resolveTaskBlocker, saveMorningBrief } = useTeamOS();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<DepartmentId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'all'>('all');
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState('');
  const [briefNeedsApiKey, setBriefNeedsApiKey] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);

  const kpis = useMemo(
    () => computeTeamKPIs(db.tasks, db.users, db.checkIns),
    [db.tasks, db.users, db.checkIns]
  );

  const leaderboard = useMemo(() => {
    const employees = db.users.filter((u) => u.role === 'employee');
    return employees
      .map((emp) => computeMemberEvaluation(emp, db.tasks, db.checkIns))
      .sort((a, b) => b.overallScore - a.overallScore || b.xpPoints - a.xpPoints);
  }, [db.users, db.tasks, db.checkIns]);

  const heatmap = useMemo(
    () => computeWorkloadHeatmap(db.users, db.tasks),
    [db.users, db.tasks]
  );

  const filteredTasks = useMemo(
    () =>
      filterTasks(db.tasks, {
        search,
        department: deptFilter,
        status: statusFilter,
      }),
    [db.tasks, search, deptFilter, statusFilter]
  );

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayCheckIns = useMemo(
    () => db.checkIns.filter((c) => c.date === todayStr).slice(0, 5),
    [db.checkIns, todayStr]
  );

  const getUser = (id: string | null) =>
    id ? db.users.find((u) => u.id === id) || null : null;

  const getUserName = (id: string | null) => getUser(id)?.fullName || 'غير مُسند';

  const handleGenerateMorningBrief = async () => {
    setBriefError('');
    setBriefNeedsApiKey(false);
    setBriefLoading(true);
    try {
      const snapshot = {
        date: todayStr,
        batchName: db.settings.diplomaBatchName,
        kpis,
        recentlyCompleted: db.tasks
          .filter((t) => t.status === 'completed')
          .slice(0, 4)
          .map((t) => ({ title: t.title, assignee: getUserName(t.assigneeId), rating: t.review?.rating })),
        inReviewTasks: db.tasks
          .filter((t) => t.status === 'in_review')
          .map((t) => ({ title: t.title, assignee: getUserName(t.assigneeId) })),
        blockedTasks: blockedTasks.map((t) => ({
          title: t.title,
          assignee: getUserName(t.assigneeId),
          reason: t.blockerReason,
        })),
        overdueTasks: db.tasks
          .filter((t) => isTaskOverdue(t))
          .map((t) => ({ title: t.title, deadline: t.deadline, assignee: getUserName(t.assigneeId) })),
        coachingFlags: leaderboard
          .filter((m) => m.needsCoaching)
          .map((m) => ({ name: m.fullName, reason: m.coachingReasonAr })),
        overloadedMembers: heatmap.rows
          .filter((r) => r.loadLevel === 'overloaded' || r.loadLevel === 'busy')
          .map((r) => ({ name: r.fullName, hours: r.estimatedWeeklyHours })),
      };
      const brief = await aiService.generateMorningBrief(snapshot);
      saveMorningBrief(brief);
    } catch (err) {
      setBriefNeedsApiKey(isApiKeyConfigError(err));
      setBriefError(
        err instanceof Error ? err.message : 'تعذر توليد الملخص الصباحي حالياً.'
      );
    } finally {
      setBriefLoading(false);
    }
  };

  // Fallback live deterministic summary before user triggers AI refresh
  const morningBrief = db.morningBrief;

  const kpiCards = [
    {
      label: 'إجمالي المهام',
      value: String(kpis.totalTasks),
      sub: `${kpis.inReviewTasks} بانتظار المراجعة`,
      accent: false,
    },
    {
      label: 'نسبة الإنجاز',
      value: `${kpis.completedPercent}%`,
      sub: `${kpis.completedTasks} من ${kpis.totalTasks} مكتملة`,
      accent: true,
    },
    {
      label: 'مهام متأخرة / محظورة',
      value: `${kpis.overdueTasks} / ${kpis.blockedTasks}`,
      sub:
        kpis.overdueTasks > 0 || kpis.blockedTasks > 0
          ? 'تحتاج تدخلاً سريعاً'
          : 'الجدول منتظم بالكامل',
      danger: kpis.overdueTasks > 0 || kpis.blockedTasks > 0,
    },
    {
      label: 'أعضاء الفريق النشطون',
      value: String(kpis.activeMembers),
      sub: 'عبر 5 مسارات تشغيل',
      accent: false,
    },
    {
      label: 'متوسط جاهزية التعيين',
      value: `${kpis.avgPerformanceScore}%`,
      sub: `متوسط الجودة ${kpis.avgStarRating} / 5`,
      accent: false,
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. HIGH-PRIORITY RED BLOCKER ESCALATION BANNER */}
      {blockedTasks.length > 0 && (
        <motion.section
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          role="alert"
          aria-label="تنبيه مهام محظورة عاجلة"
          className="rounded-xl border border-[#EF4444]/60 bg-[#1B0D10] p-4 shadow-lg"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EF4444]/25 pb-3">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#FCA5A5]">
              <AlertOctagon className="h-4 w-4 shrink-0 text-[#EF4444]" />
              <span>
                تنبيه عوائق عالية الأولوية (Blocked Escalation):{' '}
                <span className="num-ltr text-white">{blockedTasks.length}</span> مهمة متوقفة وتنتظر تدخلك
              </span>
            </div>
            <Link
              to="/admin/event-day"
              className="text-[11px] font-bold text-[#FF4D94] hover:underline whitespace-nowrap"
            >
              فتح غرفة يوم الإيفنت
            </Link>
          </div>

          <div className="mt-3 space-y-2.5">
            {blockedTasks.map((task) => {
              const assignee = getUser(task.assigneeId);
              const waUrl = buildWhatsAppEscalationUrl(
                assignee?.profile?.phone,
                `متابعة عاجلة لعائق المهمة "${task.title}" في TEAM OS: ${task.blockerReason || ''}`
              );
              return (
                <div
                  key={task.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-[#EF4444]/30 bg-[#0B0B0F]/80 px-3.5 py-2.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-bold text-[#F4F4F5]">
                      {task.title}{' '}
                      <span className="font-normal text-zinc-400">
                        — {assignee?.fullName || 'غير مُسند'} ({DEPARTMENTS[task.department].shortAr})
                      </span>
                    </p>
                    <p className="mt-1 text-[#FCA5A5]">السبب: {task.blockerReason}</p>
                  </div>
                  <div className="grid w-full shrink-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#22C55E] px-3 text-[11px] font-extrabold text-[#0B0B0F] hover:bg-[#16a34a] whitespace-nowrap"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>واتساب فوري</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => resolveTaskBlocker(task.id)}
                      className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[#23232F] bg-[#121218] px-3 text-[11px] font-semibold text-zinc-200 hover:border-[#22C55E] hover:text-[#22C55E] whitespace-nowrap"
                    >
                      تم حل العائق
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </motion.section>
      )}

      {/* 2. Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-zinc-400">{db.settings.diplomaBatchName}</p>
          <h2 className="mt-1 font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            مركز القيادة والتشغيل اليومي
          </h2>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2.5">
          <Link
            to="/admin/event-day"
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FF4D94]/50 whitespace-nowrap sm:px-3.5"
          >
            <CalendarCheck2 className="h-4 w-4 shrink-0 text-[#FF4D94]" />
            <span>يوم الإيفنت</span>
          </Link>
          <Link
            to="/admin/board"
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-zinc-700 whitespace-nowrap sm:px-3.5"
          >
            <span>المراجعات ({kpis.inReviewTasks})</span>
            <ArrowUpLeft className="h-3.5 w-3.5 shrink-0" />
          </Link>
          <button
            type="button"
            onClick={() => setBroadcastOpen(true)}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#FF4D94]/45 bg-[#1A121C] px-3 text-xs font-bold text-[#FF4D94] transition-colors hover:bg-[#E11D84]/20 whitespace-nowrap sm:px-3.5"
          >
            <Megaphone className="h-4 w-4 shrink-0" />
            <span>تنبيه عاجل</span>
          </button>
          <Link
            to="/admin/architect"
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3 text-xs font-bold text-white transition-colors hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap sm:px-4"
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span className="sm:hidden">مهندس AI</span>
            <span className="hidden sm:inline">تخطيط حملة بالذكاء الاصطناعي</span>
          </Link>
        </div>
      </div>

      <QuickBroadcastModal open={broadcastOpen} onClose={() => setBroadcastOpen(false)} />

      {/* 3. EXECUTIVE MORNING BRIEF (AI CARD) */}
      <section
        aria-label="الملخص الصباحي التنفيذي بالذكاء الاصطناعي"
        className="relative overflow-hidden rounded-2xl border border-[#2B2B3A] bg-[#121218] p-5"
      >
        <div
          aria-hidden="true"
          className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-l from-[#6D00E8] via-[#FF0080] to-[#FF8C00]"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#FF4D94]/30 bg-[#1A121C] text-[#FF4D94]">
              <Sun className="h-4 w-4" />
            </span>
            <div>
              <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                الملخص الصباحي التنفيذي (Executive Morning Brief)
              </h3>
              <p className="text-[11px] text-zinc-400">
                {morningBrief
                  ? morningBrief.headlineAr
                  : 'نظرة فورية في 3 نقاط حادة على الإنجاز، الاعتمادات العاجلة، ومخاطر المواعيد'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={briefLoading}
            onClick={handleGenerateMorningBrief}
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#FF4D94]/45 bg-[#0B0B0F] px-3.5 text-xs font-semibold text-[#FF4D94] transition-colors hover:bg-[#E11D84]/15 disabled:opacity-60 whitespace-nowrap sm:min-h-[36px] sm:w-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${briefLoading ? 'animate-spin' : ''}`} />
            <span>{briefLoading ? 'جاري التحليل...' : morningBrief ? 'تحديث الملخص AI' : 'توليد الملخص بالذكاء الاصطناعي'}</span>
          </button>
        </div>

        {briefError && (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#FCA5A5]"
          >
            <span>{briefError}</span>
            {briefNeedsApiKey && currentUser?.role === 'admin' && (
              <Link
                to="/admin/settings"
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3 text-[11px] font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>إدخال المفتاح في الإعدادات</span>
              </Link>
            )}
          </div>
        )}

        {briefLoading ? (
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-xl border border-[#23232F] bg-[#181822]"
              />
            ))}
          </div>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs">
              <span className="font-bold text-[#22C55E]">1. تم إنجازه مؤخراً</span>
              <p className="mt-1.5 leading-relaxed text-zinc-200">
                {morningBrief?.completedBullet ||
                  `أُنجزت ${kpis.completedTasks} مهام بنسبة إغلاق ${kpis.completedPercent}% بمتوسط تقييم جودة ${kpis.avgStarRating}/5.`}
              </p>
            </div>
            <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs">
              <span className="font-bold text-[#FF4D94]">2. يحتاج قرارك اليوم</span>
              <p className="mt-1.5 leading-relaxed text-zinc-200">
                {morningBrief?.urgentActionBullet ||
                  `يوجد ${kpis.inReviewTasks} تسليمات بانتظار المراجعة و${kpis.blockedTasks} مهمة محظورة تتطلب اعتماداً أو تدخلاً فورياً.`}
              </p>
            </div>
            <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs">
              <span className="font-bold text-[#F59E0B]">3. تنبؤ مخاطر التأخير</span>
              <p className="mt-1.5 leading-relaxed text-zinc-200">
                {morningBrief?.riskPredictionBullet ||
                  (heatmap.bottlenecks.length > 0
                    ? heatmap.bottlenecks[0].messageAr
                    : 'توزيع الأحمال مستقر حالياً ولا توجد اختناقات حرجة بين المسارات.')}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 4. Live KPIs Grid */}
      <section aria-label="مؤشرات الأداء الرئيسية" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {kpiCards.map((kpi, idx) => (
          <div
            key={kpi.label}
            className={`flex min-w-0 flex-col justify-between rounded-xl border border-[#23232F] bg-[#121218] p-3.5 sm:p-4 ${
              idx === kpiCards.length - 1 ? 'col-span-2 sm:col-span-1' : ''
            }`}
          >
            <span className="text-xs font-medium text-zinc-400">{kpi.label}</span>
            <p
              className={`num-ltr mt-2.5 text-2xl font-extrabold sm:mt-3 sm:text-3xl ${
                kpi.accent
                  ? 'text-[#FF4D94]'
                  : kpi.danger
                  ? 'text-[#EF4444]'
                  : 'text-[#F4F4F5]'
              }`}
            >
              {kpi.value}
            </p>
            <p className="mt-1.5 text-[11px] text-zinc-500 sm:mt-2">{kpi.sub}</p>
          </div>
        ))}
      </section>

      {/* 5. PHASE 2 INTELLIGENCE ROW: ADMIN LEADERBOARD + WORKLOAD HEATMAP */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Admin Hiring Readiness & XP Leaderboard (6 cols) */}
        <section className="min-w-0 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5 xl:col-span-6">
          <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[#FF4D94]" />
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                لوحة الصدارة وجاهزية التعيين (Leaderboard)
              </h3>
            </div>
            <Link to="/admin/analytics" className="text-[11px] font-semibold text-[#FF4D94] hover:underline">
              تفاصيل 30/40/30
            </Link>
          </div>

          <div className="mt-3 divide-y divide-[#23232F]">
            {leaderboard.map((ev, index) => {
              const earnedBadges = ev.badges.filter((b) => b.earned).length;
              return (
                <div
                  key={ev.userId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`num-ltr flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${
                        index === 0
                          ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                          : 'border border-[#23232F] bg-[#0B0B0F] text-zinc-400'
                      }`}
                    >
                      #{index + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-xs font-bold text-[#F4F4F5]">{ev.fullName}</p>
                        {ev.needsCoaching && (
                          <span className="text-[11px] font-bold text-[#EF4444]">
                            · يحتاج توجيه (تعديلات 2+)
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        {DEPARTMENTS[ev.department].shortAr} ·{' '}
                        <span className="num-ltr text-[#FF4D94]">{ev.xpPoints} XP</span> ·{' '}
                        <span className="num-ltr">{earnedBadges}</span> شارات
                      </p>
                    </div>
                  </div>

                  <div className="text-left">
                    <p className="num-ltr text-sm font-extrabold text-[#F4F4F5]">
                      {ev.overallScore}%
                    </p>
                    <p
                      className={`text-[10px] font-semibold ${
                        ev.hiringReadiness === 'ممتاز للتعيين'
                          ? 'text-[#22C55E]'
                          : ev.hiringReadiness === 'مرشح قوي'
                          ? 'text-[#3B82F6]'
                          : 'text-[#F59E0B]'
                      }`}
                    >
                      {ev.hiringReadiness}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Workload Heatmap & Bottleneck Auto-Detector (6 cols) */}
        <section className="min-w-0 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5 xl:col-span-6">
          <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-[#FF6B00]" />
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                خريطة ضغط العمل الأسبوعي (Workload Heatmap)
              </h3>
            </div>
            <span className="num-ltr text-[11px] text-zinc-500">السعة: 12h / أسبوع</span>
          </div>

          <div className="mt-3 space-y-3">
            {heatmap.rows.map((row) => {
              const barColor =
                row.loadLevel === 'overloaded'
                  ? 'bg-[#EF4444]'
                  : row.loadLevel === 'busy'
                  ? 'bg-[#F59E0B]'
                  : row.loadLevel === 'balanced'
                  ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00]'
                  : 'bg-[#22C55E]';
              const loadLabel =
                row.loadLevel === 'overloaded'
                  ? 'ضغط مرتفع'
                  : row.loadLevel === 'busy'
                  ? 'مضغوط'
                  : row.loadLevel === 'balanced'
                  ? 'متوازن'
                  : 'متاح';

              return (
                <div key={row.userId} className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 truncate">
                      <span className="truncate font-semibold text-[#F4F4F5]">{row.fullName}</span>
                      <span className="text-[11px] text-zinc-500">({row.departmentShortAr})</span>
                      {row.blockedCount > 0 && (
                        <span className="text-[10px] font-bold text-[#EF4444]">· محظور</span>
                      )}
                      {row.overdueCount > 0 && (
                        <span className="text-[10px] font-bold text-[#F59E0B]">
                          · متأخر ({row.overdueCount})
                        </span>
                      )}
                    </div>
                    <span className="num-ltr shrink-0 text-[11px] font-bold text-zinc-300">
                      {row.estimatedWeeklyHours}h · {loadLabel}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#23232F]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${Math.max(8, row.capacityPercent)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Auto-detected Bottleneck Dependencies */}
          {heatmap.bottlenecks.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-[#23232F] pt-3.5">
              <p className="text-[11px] font-bold text-[#F59E0B]">
                اختناقات واعتماديات مرصودة تلقائياً ({heatmap.bottlenecks.length}):
              </p>
              {heatmap.bottlenecks.slice(0, 2).map((bn) => (
                <div
                  key={bn.id}
                  className="flex items-start gap-2 rounded-lg border border-[#23232F] bg-[#0B0B0F] p-2.5 text-[11px] text-zinc-300"
                >
                  <AlertTriangle
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      bn.severity === 'critical' ? 'text-[#EF4444]' : 'text-[#F59E0B]'
                    }`}
                  />
                  <span className="leading-relaxed">{bn.messageAr}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 6. Main 2-Column Operations Area */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Tasks Table & Quick Filters (8 cols) */}
        <section className="min-w-0 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5 xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232F] pb-4">
            <h3 className="font-display text-base font-bold text-[#F4F4F5]">
              سجل المهام السريع
              <span className="num-ltr mr-2 text-xs font-medium text-zinc-400">
                ({filteredTasks.length})
              </span>
            </h3>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث في المهام..."
                aria-label="بحث في المهام"
                className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] py-2 pr-9 pl-3 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#FF4D94] focus:outline-none"
              />
            </div>
          </div>

          {/* Interactive Department Filter Bar */}
          <div className="no-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
            <button
              type="button"
              onClick={() => setDeptFilter('all')}
              className={`min-h-[34px] shrink-0 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                deptFilter === 'all'
                  ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-bold text-white'
                  : 'bg-[#181822] text-zinc-400 hover:text-white'
              }`}
            >
              كل المسارات
            </button>
            {DEPARTMENT_LIST.map((dept) => (
              <button
                key={dept.id}
                type="button"
                onClick={() => setDeptFilter(dept.id)}
                className={`min-h-[34px] shrink-0 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  deptFilter === dept.id
                    ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-bold text-white'
                    : 'bg-[#181822] text-zinc-400 hover:text-white'
                }`}
              >
                {dept.shortAr}
              </button>
            ))}
          </div>

          {/* Interactive Status Filter Bar */}
          <div className="no-scrollbar mt-2 flex items-center gap-1.5 overflow-x-auto border-b border-[#23232F] pb-3 sm:flex-wrap sm:overflow-visible">
            {(['all', 'todo', 'in_progress', 'in_review', 'needs_revision', 'completed'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`min-h-[32px] shrink-0 rounded-md px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-zinc-800 text-[#F4F4F5]'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {st === 'all' ? 'جميع الحالات' : TASK_STATUS_META[st].labelAr}
                </button>
              )
            )}
          </div>

          {/* Task Rows */}
          <div className="mt-2 divide-y divide-[#23232F]">
            {filteredTasks.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm font-medium text-zinc-300">لا توجد مهام مطابقة للفلاتر الحالية</p>
                <p className="mt-1 text-xs text-zinc-500">جرّب تغيير القسم أو الحالة أو إنشاء خطة جديدة.</p>
              </div>
            ) : (
              filteredTasks.slice(0, 8).map((task) => {
                const statusMeta = TASK_STATUS_META[task.status];
                const priorityMeta = TASK_PRIORITY_META[task.priority];
                const countdown = formatDeadlineCountdown(task.deadline, task.status);
                const assignee = getUser(task.assigneeId);
                return (
                  <div
                    key={task.id}
                    className="flex flex-col justify-between gap-2 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-[#F4F4F5]">{task.title}</p>
                        {task.blocked && task.status !== 'completed' && (
                          <span className="text-[11px] font-bold text-[#EF4444]">· محظورة</span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                        <span>{DEPARTMENTS[task.department].shortAr}</span>
                        <span aria-hidden="true">·</span>
                        <span>{assignee?.fullName || 'غير مُسند'}</span>
                        <span aria-hidden="true">·</span>
                        <span className={priorityMeta.textClass}>أولوية {priorityMeta.labelAr}</span>
                        {(task.revisionCount || 0) >= 2 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#EF4444]">
                              تعديلات {task.revisionCount} (توجيه)
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <div className="text-right sm:text-left">
                        <p className={`text-xs font-semibold ${statusMeta.textClass}`}>
                          {statusMeta.labelAr}
                        </p>
                        <p
                          className={`mt-0.5 text-[11px] ${
                            countdown.isLate ? 'font-semibold text-[#EF4444]' : 'text-zinc-500'
                          }`}
                        >
                          {countdown.text}
                        </p>
                      </div>
                      {countdown.isLate && (
                        <a
                          href={buildWhatsAppEscalationUrl(
                            assignee?.profile?.phone,
                            `تذكير عاجل من TEAM OS: المهمة "${task.title}" متجاوزة للموعد (${task.deadline}). يرجى إرسال تحديثك الآن.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="تصعيد فوري على واتساب"
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 text-[#86EFAC] hover:bg-[#22C55E]/20"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      )}
                      <Link
                        to="/admin/board"
                        className="inline-flex min-h-[36px] items-center rounded-lg border border-[#23232F] px-3 text-xs font-medium text-zinc-300 hover:border-[#FF4D94]/50 hover:text-[#FF4D94] whitespace-nowrap"
                      >
                        فتح
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Secondary Column: Activity Feed & Daily Check-ins (4 cols) */}
        <div className="min-w-0 space-y-6 xl:col-span-4">
          {/* Activity Feed */}
          <section className="rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5">
            <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#FF4D94]" />
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">آخر تحديثات الفريق</h3>
              </div>
              <span className="num-ltr text-[11px] text-zinc-500">{db.activities.length} نشاط</span>
            </div>

            <div className="mt-3 divide-y divide-[#23232F]">
              {db.activities.slice(0, 6).map((act) => (
                <div key={act.id} className="py-3 first:pt-1 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs font-semibold text-[#F4F4F5]">{act.actorName}</p>
                    <span className="num-ltr text-[10px] text-zinc-500">
                      {new Date(act.timestamp).toLocaleTimeString('en-GB', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#FF4D94]">{act.action}</p>
                  <p className="mt-0.5 line-clamp-1 text-xs text-zinc-400">{act.detail}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Daily Standups Summary */}
          <section className="rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5">
            <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
              <div className="flex items-center gap-2">
                <MessageSquareText className="h-4 w-4 text-[#3B82F6]" />
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">متابعات اليوم (Check-ins)</h3>
              </div>
              <span className="num-ltr text-[11px] text-zinc-500">{todayCheckIns.length} اليوم</span>
            </div>

            {todayCheckIns.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                لم يسجل أي عضو متابعته اليومية بعد.
              </div>
            ) : (
              <div className="mt-3 divide-y divide-[#23232F]">
                {todayCheckIns.map((chk) => (
                  <div key={chk.id} className="py-3 first:pt-1 last:pb-0">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-[#F4F4F5]">{getUserName(chk.userId)}</p>
                      <span className="num-ltr text-[10px] text-zinc-500">{chk.date}</span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-300">
                      <span className="text-[#22C55E]">أُنجز:</span> {chk.doneToday}
                    </p>
                    {chk.blockers && chk.blockers !== 'لا يوجد.' && chk.blockers !== 'لا يوجد عوائق.' && (
                      <p className="mt-1 flex items-start gap-1 text-xs text-[#F59E0B]">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>عائق: {chk.blockers}</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Quick Operations Jump */}
          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/admin/team"
              className="flex min-h-[64px] flex-col justify-center rounded-xl border border-[#23232F] bg-[#121218] px-4 py-3 transition-colors hover:border-[#FF4D94]/50"
            >
              <Users className="h-4 w-4 text-[#FF4D94]" />
              <span className="mt-1.5 text-xs font-semibold text-[#F4F4F5]">إدارة الفريق</span>
            </Link>
            <Link
              to="/admin/analytics"
              className="flex min-h-[64px] flex-col justify-center rounded-xl border border-[#23232F] bg-[#121218] px-4 py-3 transition-colors hover:border-[#FF4D94]/50"
            >
              <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />
              <span className="mt-1.5 text-xs font-semibold text-[#F4F4F5]">التقرير التنفيذي</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Subtle overdue alert footer if any */}
      {kpis.overdueTasks > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EF4444]/30 bg-[#180C0D] px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-[#FCA5A5]">
            <Clock className="h-4 w-4 shrink-0 text-[#EF4444]" />
            <span>
              يوجد حالياً <strong className="num-ltr text-white">{kpis.overdueTasks}</strong> مهمة متجاوزة للموعد النهائي وتحتاج إعادة جدولة أو مراجعة.
            </span>
          </div>
          <Link
            to="/admin/board"
            className="font-semibold text-[#FF4D94] hover:underline whitespace-nowrap"
          >
            الانتقال للوحة المهام
          </Link>
        </div>
      )}
    </div>
  );
};

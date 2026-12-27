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
  FolderKanban,
  KeyRound,
  Loader2,
  Megaphone,
  MessageCircle,
  MessageSquareText,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
  Trophy,
  Users,
  Video,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import { QuickBroadcastModal } from './QuickBroadcastModal';
import { aiService, isApiKeyConfigError } from '../../services/aiService';
import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  EVALUATION_STATE_META,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  type BriefingChatMessage,
  type DepartmentId,
  type TaskStatus,
} from '../../types/team';
import {
  computeExecutiveSnapshot,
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

const BRIEFING_QUICK_QUESTIONS = [
  'ما أخطر مهمة قد تعطّل مسار الافتتاح الآن؟',
  'من أكثر عضو عليه ضغط ساعات هذا الأسبوع؟',
  'ما القرارات التي تحتاج اعتمادي اليوم بالترتيب؟',
];

export const AdminOverview: React.FC = () => {
  const { db, currentUser, blockedTasks, resolveTaskBlocker, saveMorningBrief } = useTeamOS();
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<DepartmentId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'all'>('all');
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState('');
  const [briefNeedsApiKey, setBriefNeedsApiKey] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);

  // Interactive Daily Briefing Follow-Up Q&A
  const [briefQuestion, setBriefQuestion] = useState('');
  const [briefChat, setBriefChat] = useState<BriefingChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [chatNeedsApiKey, setChatNeedsApiKey] = useState(false);

  const kpis = useMemo(
    () => computeTeamKPIs(db.tasks, db.users, db.checkIns),
    [db.tasks, db.users, db.checkIns]
  );

  const execSnapshot = useMemo(() => computeExecutiveSnapshot(db), [db]);

  const leaderboard = useMemo(() => {
    const employees = db.users.filter((u) => u.role === 'employee');
    return employees
      .map((emp) => computeMemberEvaluation(emp, db.tasks, db.checkIns))
      .sort((a, b) => (b.overallScore ?? -1) - (a.overallScore ?? -1) || b.xpPoints - a.xpPoints);
  }, [db.users, db.tasks, db.checkIns]);

  const heatmap = useMemo(
    () => computeWorkloadHeatmap(db.users, db.tasks),
    [db.users, db.tasks]
  );

  const liveMeeting = useMemo(
    () => (db.meetings || []).find((m) => m.status === 'live') || null,
    [db.meetings]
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

  const buildLiveSnapshotPayload = () => ({
    date: todayStr,
    batchName: db.settings.diplomaBatchName,
    kpis,
    activeProjects: execSnapshot.projectsSummary.map((p) => ({
      title: p.project.title,
      status: p.project.status,
      completionPercent: p.weightedCompletionPercent,
      overdueTasks: p.overdueTasks,
      blockedTasks: p.blockedTasks,
    })),
    decisionsNeededToday: execSnapshot.decisionsNeededToday.map((d) => ({
      category: d.categoryLabelAr,
      title: d.title,
      detail: d.detailAr,
    })),
    topRisks: execSnapshot.topRisks.map((r) => ({
      kind: r.kindLabelAr,
      title: r.title,
      impact: r.impactAr,
    })),
    recentlyCompleted: db.tasks
      .filter((t) => t.status === 'completed')
      .slice(0, 4)
      .map((t) => ({
        title: t.title,
        assignee: getUserName(t.assigneeId),
        rating: t.review?.rating,
      })),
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
      .map((t) => ({
        title: t.title,
        deadline: t.deadline,
        assignee: getUserName(t.assigneeId),
      })),
    teamWorkload: heatmap.rows.map((r) => ({
      name: r.fullName,
      department: r.departmentShortAr,
      hours: r.estimatedWeeklyHours,
      capacityHours: r.weeklyCapacityHours,
      loadLevel: r.loadLevel,
    })),
  });

  const handleGenerateMorningBrief = async () => {
    setBriefError('');
    setBriefNeedsApiKey(false);
    setBriefLoading(true);
    try {
      const brief = await aiService.generateMorningBrief(buildLiveSnapshotPayload());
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

  const handleAskBriefing = async (questionOverride?: string) => {
    const q = (questionOverride ?? briefQuestion).trim();
    if (!q || chatLoading) return;
    setChatError('');
    setChatNeedsApiKey(false);
    const userMsg: BriefingChatMessage = {
      id: `bc-u-${Date.now()}`,
      role: 'user',
      text: q,
      createdAt: new Date().toISOString(),
    };
    setBriefChat((prev) => [...prev, userMsg]);
    if (!questionOverride) setBriefQuestion('');
    setChatLoading(true);

    try {
      const answer = await aiService.askBriefingFollowUp({
        question: q,
        liveSnapshot: buildLiveSnapshotPayload(),
        history: briefChat.map((m) => ({ role: m.role, text: m.text })),
      });
      setBriefChat((prev) => [
        ...prev,
        {
          id: `bc-a-${Date.now()}`,
          role: 'assistant',
          text: answer,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setChatNeedsApiKey(isApiKeyConfigError(err));
      setChatError(err instanceof Error ? err.message : 'تعذر الإجابة عن السؤال حالياً.');
    } finally {
      setChatLoading(false);
    }
  };

  const morningBrief = db.morningBrief;
  const firstName = (currentUser?.fullName || 'إسلام').split(' ')[0];

  const kpiCards = [
    {
      label: 'المشاريع النشطة والإنجاز',
      value: `${execSnapshot.overallWeightedCompletionPercent}%`,
      sub: `${execSnapshot.projectsSummary.length} مشاريع نشطة · إنجاز موزون`,
      accent: true,
    },
    {
      label: 'متأخرة / محظورة',
      value: `${execSnapshot.overdueCount} / ${execSnapshot.blockedCount}`,
      sub:
        execSnapshot.overdueCount > 0 || execSnapshot.blockedCount > 0
          ? 'تحتاج تدخلاً تنفيذياً'
          : 'الجدول منتظم بالكامل',
      danger: execSnapshot.overdueCount > 0 || execSnapshot.blockedCount > 0,
    },
    {
      label: 'حرجة خلال 24 ساعة',
      value: String(execSnapshot.criticalDue24hCount),
      sub: 'مهام عاجلة أو عالية الأثر',
      warning: execSnapshot.criticalDue24hCount > 0,
    },
    {
      label: 'قرارات مطلوبة اليوم',
      value: String(execSnapshot.decisionsNeededToday.length),
      sub: `${kpis.inReviewTasks} تسليمات بانتظار المراجعة`,
      accent: false,
    },
    {
      label: 'متوسط الأداء المُقيّم',
      value: kpis.avgPerformanceScore !== null ? `${kpis.avgPerformanceScore}%` : 'قيد التجميع',
      sub:
        kpis.avgStarRating !== null
          ? `متوسط الجودة ${kpis.avgStarRating} / 5`
          : 'لا توجد مراجعات كافية بعد',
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
            مركز القيادة التنفيذي
          </h2>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2.5">
          <Link
            to={liveMeeting ? `/meet/${liveMeeting.id}` : '/admin/meet'}
            className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors whitespace-nowrap sm:px-3.5 ${
              liveMeeting
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                : 'border-[#23232F] bg-[#121218] text-[#F4F4F5] hover:border-[#FF4D94]/50'
            }`}
          >
            <Video className="h-4 w-4 shrink-0" />
            <span>{liveMeeting ? 'اجتماع مباشر الآن' : 'بوابة الاجتماعات'}</span>
          </Link>
          <Link
            to="/admin/event-day"
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FF4D94]/50 whitespace-nowrap sm:px-3.5"
          >
            <CalendarCheck2 className="h-4 w-4 shrink-0 text-[#FF4D94]" />
            <span>يوم الإيفنت</span>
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
            <span className="sm:hidden">مدير العمليات AI</span>
            <span className="hidden sm:inline">مدير العمليات بالذكاء الاصطناعي</span>
          </Link>
        </div>
      </div>

      <QuickBroadcastModal open={broadcastOpen} onClose={() => setBroadcastOpen(false)} />

      {/* 3. INTERACTIVE DAILY EXECUTIVE BRIEFING (AI + INLINE Q&A) */}
      <section
        aria-label="الملخص الصباحي التنفيذي بالذكاء الاصطناعي"
        className="relative overflow-hidden rounded-2xl border border-[#2B2B3A] bg-[#121218] p-4 sm:p-5"
      >
        <div
          aria-hidden="true"
          className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-l from-[#6D00E8] via-[#FF0080] to-[#FF8C00]"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FF4D94]/30 bg-[#1A121C] text-[#FF4D94]">
              <Sun className="h-4 w-4" />
            </span>
            <div>
              <h3 className="font-display text-sm font-bold text-[#F4F4F5] sm:text-base">
                صباح الخير {firstName}، دي أهم مستجدات التشغيل اليوم
              </h3>
              <p className="text-[11px] text-zinc-400">
                {morningBrief
                  ? morningBrief.headlineAr
                  : `نسبة الإنجاز الموزونة ${execSnapshot.overallWeightedCompletionPercent}% · ${execSnapshot.decisionsNeededToday.length} قرارات مطلوبة اليوم · ${execSnapshot.topRisks.length} مخاطر تشغيلية مرصودة`}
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
            <span>
              {briefLoading
                ? 'جاري التحليل...'
                : morningBrief
                ? 'تحديث الملخص AI'
                : 'توليد ملخص AI ذكي'}
            </span>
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
                  `أُنجزت ${kpis.completedTasks} مهام بنسبة إنجاز موزونة ${execSnapshot.overallWeightedCompletionPercent}% عبر ${execSnapshot.projectsSummary.length} مشاريع نشطة.`}
              </p>
            </div>
            <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs">
              <span className="font-bold text-[#FF4D94]">2. قرارات تحتاج اعتمادك اليوم</span>
              <p className="mt-1.5 leading-relaxed text-zinc-200">
                {morningBrief?.urgentActionBullet ||
                  `يوجد ${execSnapshot.decisionsNeededToday.length} قرارات مفتوحة تشمل ${kpis.inReviewTasks} تسليمات للمراجعة و${execSnapshot.blockedCount} عوائق قاعة/ميزانية.`}
              </p>
            </div>
            <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs">
              <span className="font-bold text-[#F59E0B]">3. أبرز خطر تشغيلي متوقع</span>
              <p className="mt-1.5 leading-relaxed text-zinc-200">
                {morningBrief?.riskPredictionBullet ||
                  (execSnapshot.topRisks[0]
                    ? `${execSnapshot.topRisks[0].title}: ${execSnapshot.topRisks[0].impactAr}`
                    : 'توزيع الأحمال مستقر حالياً ولا توجد اختناقات حرجة بين المسارات.')}
              </p>
            </div>
          </div>
        )}

        {/* Inline "Ask about this briefing" Quick Follow-up Q&A */}
        <div className="mt-4 border-t border-[#23232F] pt-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-300">
              <Sparkles className="h-3.5 w-3.5 text-[#FF4D94]" />
              <span>اسأل عن هذا الملخص (مرتبط ببيانات Firestore الحية)</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {BRIEFING_QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={chatLoading}
                  onClick={() => void handleAskBriefing(q)}
                  className="rounded-md border border-[#23232F] bg-[#0B0B0F] px-2.5 py-1 text-[11px] text-zinc-300 transition-colors hover:border-[#FF4D94]/50 hover:text-white disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {briefChat.length > 0 && (
            <div className="mt-3 max-h-56 space-y-2 overflow-y-auto rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3">
              {briefChat.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'mr-auto max-w-[88%] bg-[#1E1424] text-[#F4F4F5] border border-[#FF4D94]/25'
                      : 'ml-auto max-w-[92%] bg-[#121218] text-zinc-200 border border-[#23232F] whitespace-pre-line'
                  }`}
                >
                  <span className="mb-0.5 block text-[10px] font-bold text-zinc-400">
                    {msg.role === 'user' ? firstName : 'رئيس العمليات AI'}
                  </span>
                  {msg.text}
                </div>
              ))}
              {chatLoading && (
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF4D94]" />
                  <span>جاري تحليل بيانات التشغيل الحية...</span>
                </div>
              )}
            </div>
          )}

          {chatError && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]">
              <span>{chatError}</span>
              {chatNeedsApiKey && currentUser?.role === 'admin' && (
                <Link
                  to="/admin/settings"
                  className="font-bold text-[#FF4D94] underline whitespace-nowrap"
                >
                  إعداد مفتاح Gemini API
                </Link>
              )}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAskBriefing();
            }}
            className="mt-2.5 flex min-w-0 items-center gap-2"
          >
            <input
              type="text"
              value={briefQuestion}
              onChange={(e) => setBriefQuestion(e.target.value)}
              placeholder="اسأل مثلاً: هل سيتأخر موعد طباعة البادجات بسبب عائق القاعة؟"
              aria-label="اسأل عن الملخص التنفيذي"
              className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#FF4D94] focus:outline-none sm:px-3.5"
            />
            <button
              type="submit"
              disabled={chatLoading || !briefQuestion.trim()}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3.5 text-xs font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] disabled:opacity-50 whitespace-nowrap sm:px-4"
            >
              <Send className="h-3.5 w-3.5" />
              <span>اسأل</span>
            </button>
          </form>
        </div>
      </section>

      {/* 4. Live Executive KPI Strip */}
      <section aria-label="مؤشرات الأداء الرئيسية" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {kpiCards.map((kpi, idx) => {
          const isNumericVal = /^[\d\s/%.,+-]+$/.test(kpi.value);
          return (
            <div
              key={kpi.label}
              className={`flex min-w-0 flex-col justify-between rounded-xl border border-[#23232F] bg-[#121218] p-3.5 sm:p-4 ${
                idx === kpiCards.length - 1 ? 'col-span-2 sm:col-span-1' : ''
              }`}
            >
              <span className="text-xs font-medium text-zinc-400">{kpi.label}</span>
              <p
                className={`mt-2.5 font-extrabold sm:mt-3 ${
                  isNumericVal
                    ? 'num-ltr text-right text-2xl sm:text-3xl'
                    : 'font-display text-lg sm:text-xl'
                } ${
                  kpi.accent
                    ? 'text-[#FF4D94]'
                    : kpi.danger
                    ? 'text-[#EF4444]'
                    : kpi.warning
                    ? 'text-[#F59E0B]'
                    : 'text-[#F4F4F5]'
                }`}
              >
                {kpi.value}
              </p>
              <p className="mt-1.5 text-[11px] text-zinc-500 sm:mt-2">{kpi.sub}</p>
            </div>
          );
        })}
      </section>

      {/* 5. DECISIONS NEEDED TODAY + TOP 5 OPERATIONAL RISKS */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Decisions Needed Today (6 cols) */}
        <section className="min-w-0 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5 xl:col-span-6">
          <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#FF4D94]" />
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                قرارات مطلوبة اليوم ({execSnapshot.decisionsNeededToday.length})
              </h3>
            </div>
            <Link to="/admin/board" className="text-[11px] font-semibold text-[#FF4D94] hover:underline">
              لوحة المراجعات
            </Link>
          </div>

          {execSnapshot.decisionsNeededToday.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              لا توجد قرارات معلّقة أو اعتمادات عاجلة الآن.
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {execSnapshot.decisionsNeededToday.map((dec) => (
                <div
                  key={dec.id}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          dec.urgency === 'critical'
                            ? 'bg-rose-500/15 text-rose-300'
                            : dec.urgency === 'high'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-blue-500/15 text-blue-300'
                        }`}
                      >
                        {dec.categoryLabelAr}
                      </span>
                      <p className="truncate text-xs font-bold text-[#F4F4F5]">{dec.title}</p>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{dec.detailAr}</p>
                  </div>
                  <Link
                    to={dec.route}
                    className="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1 rounded-lg border border-[#23232F] bg-[#121218] px-3 text-[11px] font-bold text-[#FF4D94] hover:border-[#FF4D94]/50 whitespace-nowrap"
                  >
                    <span>{dec.actionLabelAr}</span>
                    <ArrowUpLeft className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Top 5 Operational Risks (6 cols) */}
        <section className="min-w-0 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5 xl:col-span-6">
          <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                أهم 5 مخاطر تشغيلية (Top 5 Risks)
              </h3>
            </div>
            <Link to="/admin/architect" className="text-[11px] font-semibold text-[#FF4D94] hover:underline">
              موازنة الأحمال AI
            </Link>
          </div>

          {execSnapshot.topRisks.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              التشغيل يسير بانضباط كامل بدون مخاطر تأخير أو اختناقات حالياً.
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {execSnapshot.topRisks.map((risk, idx) => (
                <div
                  key={risk.id}
                  className="flex items-start gap-3 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3"
                >
                  <span
                    className={`num-ltr flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-extrabold ${
                      risk.severity === 'critical'
                        ? 'bg-[#EF4444]/20 text-[#FCA5A5]'
                        : 'bg-[#F59E0B]/20 text-[#FCD34D]'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-bold text-[#FF4D94]">
                        {risk.kindLabelAr}
                      </span>
                      <p className="truncate text-xs font-bold text-[#F4F4F5]">{risk.title}</p>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">{risk.impactAr}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 6. ACTIVE PROJECTS PROGRESS STRIP */}
      {execSnapshot.projectsSummary.length > 0 && (
        <section className="rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5">
          <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
            <div className="flex items-center gap-2">
              <FolderKanban className="h-4 w-4 text-[#FF4D94]" />
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                المشاريع النشطة ونسبة الإنجاز الفعلية
              </h3>
            </div>
            <Link to="/admin/board" className="text-[11px] font-semibold text-[#FF4D94] hover:underline">
              عرض محفظة المشاريع (Portfolio)
            </Link>
          </div>
          <div className="mt-4 grid gap-3.5 md:grid-cols-3">
            {execSnapshot.projectsSummary.map((item) => (
              <div
                key={item.project.id}
                className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="num-ltr text-[11px] font-bold text-zinc-400">
                    {item.project.code}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                      item.blockedTasks > 0 || item.overdueTasks > 0
                        ? 'bg-rose-500/15 text-rose-300'
                        : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {item.blockedTasks > 0
                      ? `محظور (${item.blockedTasks})`
                      : item.overdueTasks > 0
                      ? `متأخر (${item.overdueTasks})`
                      : 'على المسار'}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-bold text-[#F4F4F5]">{item.project.title}</p>
                <p className="mt-1 text-[11px] text-zinc-400">
                  المسؤول: {item.ownerName} · الهدف: <span className="num-ltr">{item.project.targetDate}</span>
                </p>
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">
                      <span className="num-ltr">{item.completedTasks}</span> /{' '}
                      <span className="num-ltr">{item.totalTasks}</span> مهام
                    </span>
                    <span className="num-ltr font-extrabold text-[#FF4D94]">
                      {item.weightedCompletionPercent}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#23232F]">
                    <div
                      className="h-full rounded-full bg-gradient-to-l from-[#E11D84] to-[#FF6B00] transition-all"
                      style={{ width: `${Math.max(5, item.weightedCompletionPercent)}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7. LEADERBOARD (No Data ≠ Zero) + WORKLOAD BALANCE */}
      <div className="grid gap-6 xl:grid-cols-12">
        <section className="min-w-0 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5 xl:col-span-6">
          <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[#FF4D94]" />
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                ذكاء أداء الفريق (No Data ≠ Zero)
              </h3>
            </div>
            <Link to="/admin/analytics" className="text-[11px] font-semibold text-[#FF4D94] hover:underline">
              المؤشرات الـ 7 والتوجيه
            </Link>
          </div>

          <div className="mt-3 divide-y divide-[#23232F]">
            {leaderboard.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400">
                <p>لم يتم إضافة أعضاء فريق بعد.</p>
                <Link
                  to="/admin/team"
                  className="mt-2 inline-block font-bold text-[#FF4D94] hover:underline"
                >
                  إضافة أول عضو من إدارة الفريق
                </Link>
              </div>
            ) : (
              leaderboard.map((ev, index) => {
                const earnedBadges = ev.badges.filter((b) => b.earned).length;
                const stateMeta = EVALUATION_STATE_META[ev.evaluationState];
                return (
                  <div
                    key={ev.userId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`num-ltr flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold ${
                          index === 0 && ev.overallScore !== null
                            ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                            : 'border border-[#23232F] bg-[#0B0B0F] text-zinc-400'
                        }`}
                      >
                        #{index + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-xs font-bold text-[#F4F4F5]">{ev.fullName}</p>
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${stateMeta.badgeClass}`}>
                            {ev.evaluationStateLabelAr}
                          </span>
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
                        {ev.overallScore !== null ? `${ev.overallScore}%` : '—'}
                      </p>
                      <p
                        className={`text-[10px] font-semibold ${
                          ev.hiringReadiness === 'ممتاز للتعيين'
                            ? 'text-[#22C55E]'
                            : ev.hiringReadiness === 'مرشح قوي'
                            ? 'text-[#3B82F6]'
                            : ev.hiringReadiness === 'بيانات غير كافية'
                            ? 'text-zinc-400'
                            : 'text-[#F59E0B]'
                        }`}
                      >
                        {ev.hiringReadiness}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Workload Balance (Hours vs Weekly Capacity) */}
        <section className="min-w-0 rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5 xl:col-span-6">
          <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-[#FF6B00]" />
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                توازن أحمال الفريق (الساعات مقابل السعة)
              </h3>
            </div>
            <span className="num-ltr text-[11px] text-zinc-500">السعة: 12h / أسبوع</span>
          </div>

          <div className="mt-3 space-y-3">
            {heatmap.rows.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400">
                لا توجد ساعات عمل أو أعضاء مسجلون لحساب الأحمال بعد.
              </div>
            ) : (
              heatmap.rows.map((row) => {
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
                        {row.estimatedWeeklyHours}h / {row.weeklyCapacityHours}h · {loadLabel}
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
              })
            )}
          </div>
        </section>
      </div>

      {/* 8. Main 2-Column Operations Area */}
      <div className="grid gap-6 xl:grid-cols-12">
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

        {/* Secondary Column: Activity Feed & Daily Check-ins */}
        <div className="min-w-0 space-y-6 xl:col-span-4">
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
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/admin/team"
              className="flex min-h-[64px] flex-col justify-center rounded-xl border border-[#23232F] bg-[#121218] px-4 py-3 transition-colors hover:border-[#FF4D94]/50"
            >
              <Users className="h-4 w-4 text-[#FF4D94]" />
              <span className="mt-1.5 text-xs font-semibold text-[#F4F4F5]">إدارة الفريق</span>
            </Link>
            <Link
              to="/admin/knowledge"
              className="flex min-h-[64px] flex-col justify-center rounded-xl border border-[#23232F] bg-[#121218] px-4 py-3 transition-colors hover:border-[#FF4D94]/50"
            >
              <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />
              <span className="mt-1.5 text-xs font-semibold text-[#F4F4F5]">مركز المعرفة و SOP</span>
            </Link>
          </div>
        </div>
      </div>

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

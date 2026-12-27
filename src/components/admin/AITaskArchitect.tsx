import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ClipboardList,
  GitBranch,
  KeyRound,
  Loader2,
  Plus,
  Scale,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import { aiService, isApiKeyConfigError } from '../../services/aiService';
import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  TASK_IMPACT_META,
  type DepartmentId,
  type DraftTask,
  type TaskImpact,
  type TaskPriority,
} from '../../types/team';
import {
  assessTaskDelayRisk,
  autoLinkDraftDependencies,
  computeTaskImpactMap,
  detectScheduleConflicts,
  suggestWorkloadRebalances,
} from '../../utils/operationsLogic';

type OperationsTab = 'orchestrator' | 'meeting_assistant' | 'risk_rebalancer';

const COMMAND_EXAMPLES = [
  'جهزلي خطة تشغيل المحاضرة القادمة، ووزع المهام على الفريق، وحدد المهام الحرجة، واعرض أي تعارض في المواعيد',
  'أطلق حملة عرض الحجز المبكر لمدة 5 أيام مع ربط مهام المحتوى والتصميم والمبيعات واللوجستيات',
  'نظّم ورشة عملية مجانية يوم السبت القادم لتحويل الحضور لحجوزات في الدفعة الجديدة مع توزيع متوازن للساعات',
];

const MEETING_NOTES_EXAMPLE = `اجتماع التحضير لمحاضرة الافتتاح:
- تم اعتماد خصم 15% للتسجيل المبكر حتى الخميس القادم.
- مسؤول المحتوى سيكتب 2 بوست عد تنازلي + رسالة تذكير واتساب للمتدربين قبل يوم الخميس.
- مصمم الجرافيك سيجهز شرائح العرض التقديمي للمدرب وتحديث الشريحة الأخيرة في الكاروسيل.
- منسق المبيعات سيتواصل مع المتدربين الذين لم يكملوا تأكيد الحجز قبل الجمعة.
- مسؤول اللوجستيات سيؤكد جاهزية القاعة والضيافة والمايك اللاسلكي صباح يوم المحاضرة.`;

export const AITaskArchitect: React.FC = () => {
  const { db, currentUser, dispatchDraftTasks, reassignTask } = useTeamOS();
  const [activeTab, setActiveTab] = useState<OperationsTab>('orchestrator');

  // Tab 1: Natural Language Orchestrator
  const [command, setCommand] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [needsApiKey, setNeedsApiKey] = useState(false);
  const [planSummary, setPlanSummary] = useState('');
  const [criticalHighlights, setCriticalHighlights] = useState<string[]>([]);
  const [scheduleConflicts, setScheduleConflicts] = useState<string[]>([]);
  const [workloadNotes, setWorkloadNotes] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<DraftTask[]>([]);
  const [dispatchedCount, setDispatchedCount] = useState<number | null>(null);

  // Tab 2: AI Meeting Assistant
  const [meetingTitle, setMeetingTitle] = useState('اجتماع التشغيل الأسبوعي');
  const [meetingNotes, setMeetingNotes] = useState('');
  const [meetingDecisions, setMeetingDecisions] = useState<string[]>([]);

  // Tab 3: Workload Rebalancer feedback
  const [appliedRebalanceIds, setAppliedRebalanceIds] = useState<Record<string, boolean>>({});

  const activeEmployees = useMemo(
    () => db.users.filter((u) => (u.role === 'employee' || u.role === 'team_lead') && u.status === 'active'),
    [db.users]
  );

  const teamSummary = useMemo(
    () =>
      activeEmployees.map((emp) => ({
        id: emp.id,
        fullName: emp.fullName,
        department: emp.department,
        roleTitle: emp.roleTitle,
        openHours: Number(
          db.tasks
            .filter((t) => t.assigneeId === emp.id && t.status !== 'completed')
            .reduce((s, t) => s + (t.estimatedHours || 0), 0)
            .toFixed(1)
        ),
      })),
    [activeEmployees, db.tasks]
  );

  // Real-time Risk & Dependency Impact & Rebalance analysis
  const impactMap = useMemo(() => computeTaskImpactMap(db.tasks), [db.tasks]);
  const liveConflicts = useMemo(() => detectScheduleConflicts(db.tasks, db.users), [db.tasks, db.users]);
  const rebalanceSuggestions = useMemo(
    () => suggestWorkloadRebalances(db.users, db.tasks),
    [db.users, db.tasks]
  );
  const highRiskTasks = useMemo(
    () =>
      db.tasks
        .filter((t) => t.status !== 'completed')
        .map((t) => ({
          task: t,
          risk: assessTaskDelayRisk(t, db.tasks, db.users),
          impactNode: impactMap[t.id],
        }))
        .filter((item) => item.risk.level === 'high' || item.risk.level === 'medium')
        .sort((a, b) => b.risk.score - a.risk.score),
    [db.tasks, db.users, impactMap]
  );

  const handleRunOrchestrator = async () => {
    if (command.trim().length < 6) {
      setError('يرجى كتابة أمر تشغيلي واضح بالعربية (6 أحرف على الأقل).');
      setNeedsApiKey(false);
      return;
    }
    setError('');
    setNeedsApiKey(false);
    setDispatchedCount(null);
    setMeetingDecisions([]);
    setLoading(true);
    try {
      const result = await aiService.orchestrateOperationsPlan({
        command,
        teamSummary,
        existingTasksSummary: db.tasks
          .filter((t) => t.status !== 'completed')
          .map((t) => ({
            id: t.id,
            title: t.title,
            department: t.department,
            deadline: t.deadline,
            status: t.status,
          })),
      });

      const linkedDrafts = autoLinkDraftDependencies(
        result.tasks.map((d) => {
          const fallbackMember = activeEmployees.find((e) => e.department === d.department);
          return {
            ...d,
            assigneeId: d.assigneeId || fallbackMember?.id || null,
          };
        })
      );

      setPlanSummary(result.planSummary);
      setCriticalHighlights(result.criticalHighlights);
      setScheduleConflicts(result.scheduleConflicts);
      setWorkloadNotes(result.workloadNotes);
      setDrafts(linkedDrafts);
    } catch (err) {
      setNeedsApiKey(isApiKeyConfigError(err));
      setError(
        err instanceof Error ? err.message : 'تعذر تحليل الأمر التشغيلي حالياً.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleExtractMeetingNotes = async () => {
    if (meetingNotes.trim().length < 10) {
      setError('يرجى لصق ملاحظات أو محضر الاجتماع أولاً (10 أحرف على الأقل).');
      setNeedsApiKey(false);
      return;
    }
    setError('');
    setNeedsApiKey(false);
    setDispatchedCount(null);
    setCriticalHighlights([]);
    setScheduleConflicts([]);
    setWorkloadNotes([]);
    setLoading(true);
    try {
      const result = await aiService.extractTasksFromMeetingNotes({
        meetingTitle,
        notes: meetingNotes,
        teamMembers: activeEmployees.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          department: u.department,
          roleTitle: u.roleTitle,
        })),
      });

      const linked = autoLinkDraftDependencies(
        result.tasks.map((d) => ({
          ...d,
          assigneeId:
            d.assigneeId || activeEmployees.find((e) => e.department === d.department)?.id || null,
        }))
      );

      setPlanSummary(result.executiveSummary);
      setMeetingDecisions(result.decisions);
      setDrafts(linked);
    } catch (err) {
      setNeedsApiKey(isApiKeyConfigError(err));
      setError(err instanceof Error ? err.message : 'تعذر تحليل محضر الاجتماع حالياً.');
    } finally {
      setLoading(false);
    }
  };

  const updateDraft = <K extends keyof DraftTask>(id: string, key: K, value: DraftTask[K]) => {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const updated = { ...d, [key]: value };
        if (key === 'department') {
          const deptMember = activeEmployees.find((e) => e.department === value);
          updated.assigneeId = deptMember?.id || null;
        }
        return updated;
      })
    );
  };

  const removeDraft = (id: string) => {
    setDrafts((prev) => prev.filter((d) => d.id !== id));
  };

  const addManualDraft = () => {
    const today = new Date().toISOString().slice(0, 10);
    setDrafts((prev) => [
      ...prev,
      {
        id: `draft-manual-${Date.now()}`,
        title: 'مهمة إضافية جديدة',
        description: '',
        department: 'content',
        assigneeId: activeEmployees.find((e) => e.department === 'content')?.id || null,
        priority: 'medium',
        impact: 'medium',
        deadline: today,
        estimatedHours: 2,
        definitionOfDone: 'تسليم المخرج النهائي ومراجعته.',
      },
    ]);
  };

  const handleApproveAndDispatch = () => {
    const validDrafts = drafts.filter((d) => d.title.trim().length > 0);
    if (validDrafts.length === 0) {
      setError('أضف مهمة واحدة صالحة على الأقل قبل الاعتماد والتوزيع.');
      return;
    }
    const count = dispatchDraftTasks(validDrafts);
    setDispatchedCount(count);
    setDrafts([]);
    setPlanSummary('');
    setCriticalHighlights([]);
    setScheduleConflicts([]);
    setWorkloadNotes([]);
    setMeetingDecisions([]);
  };

  const handleApproveRebalance = (
    id: string,
    taskId: string,
    toUserId: string,
    reasonAr: string
  ) => {
    reassignTask(taskId, toUserId, reasonAr);
    setAppliedRebalanceIds((prev) => ({ ...prev, [id]: true }));
  };

  return (
    <div className="space-y-6">
      {/* Header & Mode Switcher */}
      <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FF4D94]">
              <Sparkles className="h-4 w-4" />
              <span>مدير العمليات بالذكاء الاصطناعي (AI Operations Manager)</span>
            </div>
            <h2 className="mt-1.5 font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
              تنسيق الخطط، استخراج مهام الاجتماعات، وموازنة أحمال الفريق
            </h2>
            <p className="mt-1 text-xs text-zinc-400 sm:text-sm">
              كل المخرجات والاقتراحات تُعرض كمسودة للمراجعة والاعتماد — لا يتم توزيع أي مهمة أو إعادة إسناد بدون موافقتك المباشرة.
            </p>
          </div>
        </div>

        {/* 3 Mode Tabs */}
        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => {
              setActiveTab('orchestrator');
              setError('');
            }}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
              activeTab === 'orchestrator'
                ? 'border-[#FF4D94]/60 bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                : 'border-[#23232F] bg-[#0B0B0F] text-zinc-300 hover:border-zinc-700'
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>أوامر التشغيل الذكية</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('meeting_assistant');
              setError('');
            }}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
              activeTab === 'meeting_assistant'
                ? 'border-[#FF4D94]/60 bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                : 'border-[#23232F] bg-[#0B0B0F] text-zinc-300 hover:border-zinc-700'
            }`}
          >
            <ClipboardList className="h-4 w-4 shrink-0" />
            <span>مساعد الاجتماعات AI</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('risk_rebalancer');
              setError('');
            }}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
              activeTab === 'risk_rebalancer'
                ? 'border-[#FF4D94]/60 bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                : 'border-[#23232F] bg-[#0B0B0F] text-zinc-300 hover:border-zinc-700'
            }`}
          >
            <Scale className="h-4 w-4 shrink-0" />
            <span>المخاطر وموازنة الأحمال ({highRiskTasks.length + rebalanceSuggestions.length})</span>
          </button>
        </div>

        {/* TAB 1: NATURAL LANGUAGE ORCHESTRATOR */}
        {activeTab === 'orchestrator' && (
          <div className="mt-5">
            <label htmlFor="ops-command" className="block text-xs font-medium text-zinc-300">
              اكتب أمر التشغيل باللغة العربية الطبيعية
            </label>
            <textarea
              id="ops-command"
              rows={4}
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="مثال: جهزلي خطة تشغيل المحاضرة القادمة، ووزع المهام على الفريق، وحدد المهام الحرجة، واعرض أي تعارض في المواعيد"
              className="mt-2 w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4 text-sm leading-relaxed text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#FF4D94] focus:outline-none"
            />
            <div className="mt-3 space-y-1.5">
              <span className="block text-[11px] text-zinc-500">أوامر تنفيذية جاهزة:</span>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {COMMAND_EXAMPLES.map((ex, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setCommand(ex);
                      setError('');
                    }}
                    className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 py-2 text-right text-xs leading-relaxed text-zinc-300 transition-colors hover:border-[#FF4D94]/50 hover:text-white sm:w-auto sm:max-w-sm"
                  >
                    <span className="line-clamp-2">{ex}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs text-zinc-500">
                يربط الاعتماديات تلقائياً (المحتوى ← التصميم ← المبيعات ← اللوجستيات) ويفحص تعارض المواعيد.
              </span>
              <button
                type="button"
                disabled={loading}
                onClick={handleRunOrchestrator}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-sm font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] disabled:opacity-60 whitespace-nowrap sm:w-auto"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جاري إعداد خطة التشغيل...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>توليد خطة التشغيل للمراجعة</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: AI MEETING ASSISTANT */}
        {activeTab === 'meeting_assistant' && (
          <div className="mt-5 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-zinc-300">عنوان الاجتماع</label>
                <input
                  type="text"
                  value={meetingTitle}
                  onChange={(e) => setMeetingTitle(e.target.value)}
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] px-3.5 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => setMeetingNotes(MEETING_NOTES_EXAMPLE)}
                  className="min-h-[42px] w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] px-3.5 text-xs font-semibold text-zinc-300 hover:border-[#FF4D94]/50 hover:text-white"
                >
                  تعبئة مثال محضر اجتماع جاهز
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                الصق ملاحظات الاجتماع أو النص المفرغ (Transcript)
              </label>
              <textarea
                rows={5}
                value={meetingNotes}
                onChange={(e) => setMeetingNotes(e.target.value)}
                placeholder="الصق ملخص النقاش والقرارات هنا ليقوم الذكاء الاصطناعي بتحويلها إلى مهام بمسؤولين ومواعيد تسليم..."
                className="mt-1.5 w-full rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4 text-sm leading-relaxed text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#FF4D94] focus:outline-none"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={loading}
                onClick={handleExtractMeetingNotes}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-sm font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] disabled:opacity-60 whitespace-nowrap sm:w-auto"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جاري استخراج القرارات والمهام...</span>
                  </>
                ) : (
                  <>
                    <ClipboardList className="h-4 w-4" />
                    <span>استخراج القرارات والمهام بالذكاء الاصطناعي</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Error & Success Feedback */}
        {error && (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3.5 text-xs text-[#FCA5A5]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
              <p>{error}</p>
            </div>
            {needsApiKey && currentUser?.role === 'admin' && (
              <Link
                to="/admin/settings"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3.5 text-xs font-bold text-white whitespace-nowrap"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>إدخال المفتاح في الإعدادات</span>
              </Link>
            )}
          </div>
        )}

        {dispatchedCount !== null && (
          <div
            role="status"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 p-3.5 text-xs text-[#86EFAC]"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
              <span>
                تم اعتماد وتوزيع <strong className="num-ltr text-white">{dispatchedCount}</strong> مهام بنجاح مع ربط الاعتماديات وإشعار الأعضاء.
              </span>
            </div>
            <Link to="/admin/board" className="font-bold text-[#FF4D94] hover:underline whitespace-nowrap">
              عرض لوحة المهام
            </Link>
          </div>
        )}
      </section>

      {/* TAB 3: LIVE RISK PREDICTION, DEPENDENCY IMPACT & WORKLOAD REBALANCER */}
      {activeTab === 'risk_rebalancer' && (
        <div className="space-y-5">
          {/* Schedule Conflicts */}
          {liveConflicts.length > 0 && (
            <section className="rounded-xl border border-rose-500/40 bg-[#1B0D10] p-4 sm:p-5">
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-rose-300">
                <AlertTriangle className="h-4 w-4" />
                <span>تعارضات المواعيد والاعتماديات الحالية ({liveConflicts.length})</span>
              </h3>
              <div className="mt-3 space-y-2">
                {liveConflicts.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg border border-rose-500/25 bg-[#0B0B0F] px-3.5 py-2.5 text-xs text-zinc-200"
                  >
                    {c.messageAr}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Approval-Gated Workload Rebalancing Recommendations */}
          <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#23232F] pb-3.5">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="h-4 w-4 text-[#FF4D94]" />
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                  اقتراحات موازنة الأحمال (تتطلب اعتماد المدير)
                </h3>
              </div>
              <span className="text-[11px] text-zinc-400">
                لا يتم نقل أي مهمة تلقائياً بدون الضغط على «اعتماد النقل»
              </span>
            </div>

            {rebalanceSuggestions.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400">
                أحمال الفريق متوازنة حالياً ولا توجد توصيات نقل عاجلة.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {rebalanceSuggestions.map((sug) => {
                  const applied = Boolean(appliedRebalanceIds[sug.id]);
                  return (
                    <div
                      key={sug.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-[#E11D84]/15 px-2 py-0.5 text-[10px] font-bold text-[#FF4D94]">
                            {DEPARTMENTS[sug.department].shortAr}
                          </span>
                          <p className="text-xs font-bold text-[#F4F4F5]">{sug.taskTitle}</p>
                        </div>
                        <p className="mt-1.5 text-xs text-zinc-300">{sug.reasonAr}</p>
                        <p className="mt-1 text-[11px] text-zinc-500">
                          من: <strong className="text-rose-300">{sug.fromUserName}</strong> (
                          <span className="num-ltr">{sug.fromHours}h</span>) ← إلى:{' '}
                          <strong className="text-emerald-300">{sug.toUserName}</strong> (
                          <span className="num-ltr">{sug.toHours}h</span>) · حجم المهمة:{' '}
                          <span className="num-ltr">{sug.taskHours}h</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={applied}
                        onClick={() =>
                          handleApproveRebalance(sug.id, sug.taskId, sug.toUserId, sug.reasonAr)
                        }
                        className={`inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-bold whitespace-nowrap ${
                          applied
                            ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white hover:from-[#FF0080] hover:to-[#FF8C00]'
                        }`}
                      >
                        {applied ? (
                          <>
                            <CheckCircle2 className="h-4 w-4" />
                            <span>تم اعتماد النقل</span>
                          </>
                        ) : (
                          <>
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                            <span>اعتماد النقل الآن</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Deadline Delay Risk & Dependency Impact Table */}
          <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5">
            <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
              <div className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-[#F59E0B]" />
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                  تنبؤ مخاطر التأخير وأثر الاعتماديات ({highRiskTasks.length})
                </h3>
              </div>
            </div>
            <div className="mt-4 space-y-2.5">
              {highRiskTasks.map(({ task, risk, impactNode }) => {
                const assignee = db.users.find((u) => u.id === task.assigneeId);
                return (
                  <div
                    key={task.id}
                    className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                            risk.level === 'high'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          خطر {risk.level === 'high' ? 'مرتفع' : 'متوسط'} ({risk.score}%)
                        </span>
                        <span className="font-bold text-[#F4F4F5]">{task.title}</span>
                      </div>
                      <span className="num-ltr text-[11px] text-zinc-400">
                        {assignee?.fullName || 'غير مُسند'} · {task.deadline}
                      </span>
                    </div>
                    <p className="mt-1.5 text-zinc-400">{risk.reasonsAr.join(' • ')}</p>
                    {impactNode?.cascadeWarningAr && (
                      <p className="mt-1.5 flex items-center gap-1.5 font-semibold text-[#F59E0B]">
                        <GitBranch className="h-3.5 w-3.5 shrink-0" />
                        <span>{impactNode.cascadeWarningAr}</span>
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* AI PLAN / MEETING REVIEW & APPROVAL SECTION */}
      {!loading && drafts.length > 0 && activeTab !== 'risk_rebalancer' && (
        <section className="space-y-4">
          <div className="rounded-xl border border-[#FF4D94]/30 bg-[#1A121C] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-2xl">
                <p className="text-xs font-bold text-[#FF4D94]">
                  وضع المراجعة والاعتماد الإداري ({drafts.length} مهام مقترحة)
                </p>
                {planSummary && (
                  <p className="mt-1 text-sm leading-relaxed text-[#F4F4F5]">{planSummary}</p>
                )}
              </div>
              <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:items-center sm:gap-2.5">
                <button
                  type="button"
                  onClick={addManualDraft}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#23232F] bg-[#121218] px-3.5 text-xs font-semibold text-zinc-200 hover:border-zinc-600"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة مهمة</span>
                </button>
                <button
                  type="button"
                  onClick={handleApproveAndDispatch}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-xs font-extrabold text-white hover:from-[#FF0080] hover:to-[#FF8C00]"
                >
                  <Send className="h-4 w-4" />
                  <span>اعتماد وتوزيع على الفريق</span>
                </button>
              </div>
            </div>

            {/* Extracted Insights: Critical / Conflicts / Workload / Decisions */}
            {(criticalHighlights.length > 0 ||
              scheduleConflicts.length > 0 ||
              workloadNotes.length > 0 ||
              meetingDecisions.length > 0) && (
              <div className="mt-4 grid gap-3 md:grid-cols-3">
                {criticalHighlights.length > 0 && (
                  <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3 text-xs">
                    <p className="font-bold text-[#FF4D94]">المهام الحرجة المرصودة</p>
                    <ul className="mt-1.5 space-y-1 text-zinc-300">
                      {criticalHighlights.map((item, idx) => (
                        <li key={idx}>• {item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {scheduleConflicts.length > 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-[#0B0B0F] p-3 text-xs">
                    <p className="font-bold text-amber-300">تعارضات مواعيد محتملة</p>
                    <ul className="mt-1.5 space-y-1 text-zinc-300">
                      {scheduleConflicts.map((item, idx) => (
                        <li key={idx}>• {item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {workloadNotes.length > 0 && (
                  <div className="rounded-xl border border-blue-500/30 bg-[#0B0B0F] p-3 text-xs">
                    <p className="font-bold text-blue-300">ملاحظات توازن الأحمال</p>
                    <ul className="mt-1.5 space-y-1 text-zinc-300">
                      {workloadNotes.map((item, idx) => (
                        <li key={idx}>• {item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {meetingDecisions.length > 0 && (
                  <div className="rounded-xl border border-emerald-500/30 bg-[#0B0B0F] p-3 text-xs md:col-span-3">
                    <p className="font-bold text-emerald-300">القرارات المستخرجة من الاجتماع</p>
                    <ul className="mt-1.5 space-y-1 text-zinc-200">
                      {meetingDecisions.map((item, idx) => (
                        <li key={idx}>✓ {item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {drafts.map((draft, idx) => (
              <article
                key={draft.id}
                className="rounded-xl border border-[#23232F] bg-[#121218] p-4 sm:p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="num-ltr text-xs font-bold text-[#FF4D94]">#{idx + 1}</span>
                    {draft.dependsOnIndices && draft.dependsOnIndices.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-300">
                        <GitBranch className="h-3 w-3" />
                        تعتمد على #{draft.dependsOnIndices.map((i) => i + 1).join('، #')}
                      </span>
                    )}
                    {draft.riskLevel === 'high' && (
                      <span className="rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                        خطر تأخير عالٍ
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeDraft(draft.id)}
                    aria-label={`حذف المهمة المقترحة ${draft.title}`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-[#1A1A1F] hover:text-[#EF4444]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-2 space-y-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400">عنوان المهمة</label>
                    <input
                      type="text"
                      value={draft.title}
                      onChange={(e) => updateDraft(draft.id, 'title', e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-sm font-semibold text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400">الوصف التنفيذي</label>
                    <textarea
                      rows={2}
                      value={draft.description}
                      onChange={(e) => updateDraft(draft.id, 'description', e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-2.5 text-xs leading-relaxed text-zinc-200 focus:border-[#FF4D94] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] text-zinc-400">القسم / المسار</label>
                      <select
                        value={draft.department}
                        onChange={(e) =>
                          updateDraft(draft.id, 'department', e.target.value as DepartmentId)
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      >
                        {DEPARTMENT_LIST.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.nameAr}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-zinc-400">تعيين للعضو</label>
                      <select
                        value={draft.assigneeId || ''}
                        onChange={(e) =>
                          updateDraft(draft.id, 'assigneeId', e.target.value || null)
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      >
                        <option value="">غير مُسند</option>
                        {activeEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.fullName} ({emp.username})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div>
                      <label className="block text-[11px] text-zinc-400">الأولوية</label>
                      <select
                        value={draft.priority}
                        onChange={(e) =>
                          updateDraft(draft.id, 'priority', e.target.value as TaskPriority)
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      >
                        <option value="low">منخفضة</option>
                        <option value="medium">متوسطة</option>
                        <option value="high">عالية</option>
                        <option value="urgent">عاجلة</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400">وزن الأثر</label>
                      <select
                        value={draft.impact || 'medium'}
                        onChange={(e) =>
                          updateDraft(draft.id, 'impact', e.target.value as TaskImpact)
                        }
                        className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      >
                        {(Object.keys(TASK_IMPACT_META) as TaskImpact[]).map((imp) => (
                          <option key={imp} value={imp}>
                            {TASK_IMPACT_META[imp].labelAr}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400">الساعات</label>
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        dir="ltr"
                        value={draft.estimatedHours}
                        onChange={(e) =>
                          updateDraft(draft.id, 'estimatedHours', Number(e.target.value) || 1)
                        }
                        className="num-ltr mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400">الموعد النهائي</label>
                      <input
                        type="date"
                        dir="ltr"
                        value={draft.deadline}
                        onChange={(e) => updateDraft(draft.id, 'deadline', e.target.value)}
                        className="num-ltr mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400">
                      معيار الإنجاز (Definition of Done)
                    </label>
                    <input
                      type="text"
                      value={draft.definitionOfDone}
                      onChange={(e) => updateDraft(draft.id, 'definitionOfDone', e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-zinc-200 focus:border-[#FF4D94] focus:outline-none"
                    />
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

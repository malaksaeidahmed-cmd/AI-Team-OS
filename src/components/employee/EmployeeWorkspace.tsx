import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  ExternalLink,
  Loader2,
  MessageSquarePlus,
  Play,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Star,
  X,
} from 'lucide-react';
import { useTeamOS } from '../../context/TeamOSContext';
import { aiService, isApiKeyConfigError } from '../../services/aiService';
import {
  DEPARTMENTS,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  type PreSubmitCheckResult,
  type Task,
  type TaskStatus,
} from '../../types/team';
import { formatDeadlineCountdown } from '../../utils/taskLogic';
import { RoleLockedAssistantDrawer } from './RoleLockedAssistantDrawer';

export const EmployeeWorkspace: React.FC = () => {
  const {
    db,
    currentUser,
    updateTaskStatus,
    flagTaskBlocker,
    resolveTaskBlocker,
    toggleChecklistItem,
    applySOPToTask,
    submitTaskWork,
    addDailyCheckIn,
  } = useTeamOS();

  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'all'>('all');
  const [search, setSearch] = useState('');

  // Active modals/drawers
  const [aiTaskId, setAiTaskId] = useState<string | null>(null);
  const [submitTask, setSubmitTask] = useState<Task | null>(null);
  const [blockerModalTask, setBlockerModalTask] = useState<Task | null>(null);
  const [blockerReasonInput, setBlockerReasonInput] = useState('');

  // Submission Form State + AI Pre-Submit Check
  const [deliverableUrl, setDeliverableUrl] = useState('');
  const [summary, setSummary] = useState('');
  const [blockers, setBlockers] = useState('');
  const [hoursSpent, setHoursSpent] = useState(2);
  const [submitError, setSubmitError] = useState('');
  const [checkingAi, setCheckingAi] = useState(false);
  const [aiCheckResult, setAiCheckResult] = useState<PreSubmitCheckResult | null>(null);
  const [aiCheckError, setAiCheckError] = useState('');

  // Daily Check-in Form State
  const [doneToday, setDoneToday] = useState('');
  const [workingOn, setWorkingOn] = useState('');
  const [checkInBlockers, setCheckInBlockers] = useState('');
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [checkInSavedMsg, setCheckInSavedMsg] = useState('');

  if (!currentUser) return null;

  const myTasks = useMemo(
    () => db.tasks.filter((t) => t.assigneeId === currentUser.id),
    [db.tasks, currentUser.id]
  );

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myTasks.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (q && !`${t.title} ${t.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [myTasks, statusFilter, search]);

  const activeAiTask = useMemo(
    () => myTasks.find((t) => t.id === aiTaskId) || null,
    [myTasks, aiTaskId]
  );

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayCheckIn = useMemo(
    () => db.checkIns.find((c) => c.userId === currentUser.id && c.date === todayStr),
    [db.checkIns, currentUser.id, todayStr]
  );

  const relevantSOPs = useMemo(
    () =>
      db.sopTemplates.filter(
        (s) => s.department === 'all' || s.department === currentUser.department
      ),
    [db.sopTemplates, currentUser.department]
  );

  const deptLabel = currentUser.department
    ? DEPARTMENTS[currentUser.department].nameAr
    : 'الفريق';

  const openSubmitModal = (task: Task) => {
    setSubmitTask(task);
    setDeliverableUrl(task.submission?.deliverableUrl || '');
    setSummary(task.submission?.summary || '');
    setBlockers(task.submission?.blockers || '');
    setHoursSpent(task.submission?.hoursSpent || task.estimatedHours || 2);
    setSubmitError('');
    setAiCheckResult(null);
    setAiCheckError('');
  };

  const handleRunPreSubmitCheck = async () => {
    if (!submitTask) return;
    if (summary.trim().length < 5) {
      setAiCheckError('اكتب ملخص ما أنجزته أولاً (5 أحرف على الأقل) ليقوم الذكاء الاصطناعي بفحصه.');
      return;
    }
    setAiCheckError('');
    setCheckingAi(true);
    try {
      const result = await aiService.preSubmitCheck({
        task: submitTask,
        deliverableUrl,
        submissionSummary: summary,
        blockers,
      });
      setAiCheckResult(result);
    } catch (err) {
      if (isApiKeyConfigError(err)) {
        setAiCheckError(
          'مفتاح Gemini API غير مُعد بعد في إعدادات المدير. يمكنك التسليم مباشرة الآن أو إبلاغ المدير لإضافة المفتاح.'
        );
      } else {
        setAiCheckError(
          err instanceof Error
            ? err.message
            : 'تعذر إجراء الفحص الذكي حالياً. يمكنك التسليم مباشرة.'
        );
      }
    } finally {
      setCheckingAi(false);
    }
  };

  const handleWorkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitTask) return;
    if (!deliverableUrl.trim() || !/^https?:\/\/.+/.test(deliverableUrl.trim())) {
      setSubmitError('أدخل رابط تسليم صحيح (Google Drive / Figma / Canva / Docs) يبدأ بـ https://');
      return;
    }
    if (summary.trim().length < 5) {
      setSubmitError('اكتب ملخصاً قصيراً لما تم إنجازه (5 أحرف على الأقل).');
      return;
    }
    submitTaskWork(submitTask.id, {
      deliverableUrl,
      summary,
      blockers,
      hoursSpent,
    });
    setSubmitTask(null);
  };

  const handleFlagBlockerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockerModalTask || !blockerReasonInput.trim()) return;
    flagTaskBlocker(blockerModalTask.id, blockerReasonInput);
    setBlockerReasonInput('');
    setBlockerModalTask(null);
  };

  const handleCheckInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!doneToday.trim() || !workingOn.trim()) return;
    addDailyCheckIn({
      doneToday,
      workingOn,
      blockers: checkInBlockers,
    });
    setDoneToday('');
    setWorkingOn('');
    setCheckInBlockers('');
    setCheckInOpen(false);
    setCheckInSavedMsg('تم تسجيل متابعتك اليومية بنجاح وإشعار قائد الفريق.');
  };

  const pendingCount = myTasks.filter(
    (t) => t.status === 'todo' || t.status === 'in_progress' || t.status === 'needs_revision'
  ).length;

  return (
    <div className="space-y-6">
      {/* Greeting & Daily Check-in Banner */}
      <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#FF4D94]">{deptLabel}</p>
            <h2 className="mt-1 font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
              أهلاً، {currentUser.fullName}
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              لديك <span className="num-ltr font-bold text-[#F4F4F5]">{pendingCount}</span> مهام نشطة تتطلب تنفيذ أو تعديل الآن.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setCheckInOpen((prev) => !prev)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap sm:min-h-[42px] sm:w-auto"
          >
            <MessageSquarePlus className="h-4 w-4" />
            <span>{todayCheckIn ? 'تحديث المتابعة اليومية' : 'تسجيل المتابعة اليومية (Check-in)'}</span>
          </button>
        </div>

        {todayCheckIn && !checkInOpen && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#23232F] pt-3.5 text-xs text-zinc-300">
            <div>
              <span className="font-semibold text-[#22C55E]">متابعة اليوم مسجلة: </span>
              <span>{todayCheckIn.doneToday}</span>
            </div>
            <span className="num-ltr text-[11px] text-zinc-500">{todayCheckIn.date}</span>
          </div>
        )}

        {checkInSavedMsg && (
          <p className="mt-3 text-xs font-semibold text-[#22C55E]">{checkInSavedMsg}</p>
        )}

        {/* Daily Standup Expandable Form */}
        {checkInOpen && (
          <form
            onSubmit={handleCheckInSubmit}
            className="mt-4 space-y-3 border-t border-[#23232F] pt-4 text-xs"
          >
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label htmlFor="chk-done" className="block text-zinc-300">
                  إيه اللي خلصته النهارده؟ *
                </label>
                <input
                  id="chk-done"
                  type="text"
                  required
                  value={doneToday}
                  onChange={(e) => setDoneToday(e.target.value)}
                  placeholder="مثال: خلصت 4 شرائح من كاروسيل الدبلومة"
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="chk-working" className="block text-zinc-300">
                  شغال على إيه دلوقتي؟ *
                </label>
                <input
                  id="chk-working"
                  type="text"
                  required
                  value={workingOn}
                  onChange={(e) => setWorkingOn(e.target.value)}
                  placeholder="مثال: مونتاج ريل كواليس الورشة"
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="chk-blockers" className="block text-zinc-300">
                  فيه أي عائق محتاج مساعدة فيه؟
                </label>
                <input
                  id="chk-blockers"
                  type="text"
                  value={checkInBlockers}
                  onChange={(e) => setCheckInBlockers(e.target.value)}
                  placeholder="لا يوجد / محتاج تأكيد..."
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCheckInOpen(false)}
                className="min-h-[38px] rounded-lg border border-[#23232F] px-4 text-zinc-400"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="min-h-[38px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 font-bold text-white"
              >
                حفظ المتابعة اليومية
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Filter Tabs + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {(['all', 'todo', 'in_progress', 'needs_revision', 'in_review', 'completed'] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[36px] shrink-0 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-bold text-white'
                    : 'bg-[#121218] text-zinc-400 hover:text-white'
                }`}
              >
                {st === 'all' ? `الكل (${myTasks.length})` : TASK_STATUS_META[st].labelAr}
              </button>
            )
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث في مهامك..."
            aria-label="بحث في مهامي"
            className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#121218] py-2 pr-9 pl-3 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#FF4D94] focus:outline-none"
          />
        </div>
      </div>

      {/* Tasks Cards */}
      {filteredTasks.length === 0 ? (
        <div className="rounded-xl border border-[#23232F] bg-[#121218] py-16 text-center">
          <ClipboardCheck className="mx-auto h-8 w-8 text-zinc-600" />
          <p className="mt-3 text-sm font-semibold text-zinc-200">لا توجد مهام في هذا القسم حالياً</p>
          <p className="mt-1 text-xs text-zinc-500">ستصلك إشعارات فورية فور توزيع مهام جديدة عليك.</p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filteredTasks.map((task) => {
            const stMeta = TASK_STATUS_META[task.status];
            const prioMeta = TASK_PRIORITY_META[task.priority];
            const countdown = formatDeadlineCountdown(task.deadline, task.status);
            const checkedCount = task.checklist.filter((c) => c.checked).length;

            return (
              <article
                key={task.id}
                className={`flex min-w-0 flex-col justify-between rounded-xl border bg-[#121218] p-4 sm:p-5 ${
                  task.blocked ? 'border-[#EF4444]/60' : 'border-[#23232F]'
                }`}
              >
                <div>
                  {/* Clean unboxed top metadata line */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={`font-bold ${stMeta.textClass}`}>{stMeta.labelAr}</span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span className={prioMeta.textClass}>أولوية {prioMeta.labelAr}</span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span className="num-ltr text-zinc-400">{task.estimatedHours}h</span>
                    </div>
                    <span
                      className={`text-xs ${
                        countdown.isLate ? 'font-bold text-[#EF4444]' : 'text-zinc-400'
                      }`}
                    >
                      {countdown.text}
                    </span>
                  </div>

                  {/* Active Blocker Alert Banner */}
                  {task.blocked && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EF4444]/40 bg-[#180C0D] px-3 py-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <span className="inline-flex items-center gap-1 font-bold text-[#FCA5A5]">
                          <AlertOctagon className="h-3.5 w-3.5 text-[#EF4444]" />
                          عائق مُبلّغ عنه للإدارة:
                        </span>
                        <p className="mt-0.5 text-[11px] text-zinc-200">{task.blockerReason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => resolveTaskBlocker(task.id)}
                        className="min-h-[30px] rounded-md border border-[#23232F] bg-[#0B0B0F] px-2.5 text-[11px] font-semibold text-zinc-200 hover:border-[#22C55E] hover:text-[#22C55E] whitespace-nowrap"
                      >
                        تم حل العائق
                      </button>
                    </div>
                  )}

                  <h3 className="mt-2.5 font-display text-base font-bold leading-snug text-[#F4F4F5]">
                    {task.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-300">{task.description}</p>

                  {/* Definition of Done */}
                  <div className="mt-3.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3 text-xs">
                    <span className="font-semibold text-zinc-400">معيار الإنجاز المطلوب (DoD):</span>
                    <p className="mt-1 leading-relaxed text-zinc-200">{task.definitionOfDone}</p>
                  </div>

                  {/* Revision / Approval Feedback Highlight */}
                  {task.review && (
                    <div
                      className={`mt-3 rounded-lg border p-3 text-xs ${
                        task.review.decision === 'approved'
                          ? 'border-[#22C55E]/30 bg-[#0B170F] text-[#86EFAC]'
                          : 'border-[#EF4444]/40 bg-[#180C0D] text-[#FCA5A5]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <strong className="font-semibold">
                          {task.review.decision === 'approved'
                            ? 'تم اعتماد العمل'
                            : `ملاحظات تعديل من قائد الفريق${(task.revisionCount || 0) >= 2 ? ` (مراجعة #${task.revisionCount})` : ''}`}
                        </strong>
                        <span className="num-ltr inline-flex items-center gap-1 font-bold text-[#FF4D94]">
                          <Star className="h-3.5 w-3.5 fill-[#FF4D94]" />
                          {task.review.rating}/5
                        </span>
                      </div>
                      {task.review.feedback && (
                        <p className="mt-1 leading-relaxed text-zinc-200">{task.review.feedback}</p>
                      )}
                    </div>
                  )}

                  {/* Checklist + SOP Quick Insert */}
                  <div className="mt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-zinc-400">
                        خطوات التحقق ({checkedCount}/{task.checklist.length})
                      </span>
                      {relevantSOPs.length > 0 && task.status !== 'completed' && (
                        <select
                          aria-label={`إدراج قالب SOP لمهمة ${task.title}`}
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) {
                              applySOPToTask(task.id, e.target.value);
                              e.target.value = '';
                            }
                          }}
                          className="min-h-[30px] rounded-md border border-[#23232F] bg-[#0B0B0F] px-2 text-[11px] text-zinc-300"
                        >
                          <option value="">+ إدراج قالب SOP</option>
                          {relevantSOPs.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.title}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {task.checklist.length > 0 && (
                      <ul className="mt-2 space-y-1.5">
                        {task.checklist.map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => toggleChecklistItem(task.id, item.id)}
                              className="flex min-h-[34px] w-full items-center gap-2 rounded-md px-1.5 text-right text-xs transition-colors hover:bg-[#181822]"
                            >
                              {item.checked ? (
                                <CheckSquare className="h-4 w-4 shrink-0 text-[#22C55E]" />
                              ) : (
                                <Square className="h-4 w-4 shrink-0 text-zinc-500" />
                              )}
                              <span
                                className={
                                  item.checked ? 'text-zinc-500 line-through' : 'text-zinc-200'
                                }
                              >
                                {item.label}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {/* Action Footer */}
                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#23232F] pt-4">
                  {task.status === 'todo' && (
                    <button
                      type="button"
                      onClick={() => updateTaskStatus(task.id, 'in_progress')}
                      className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>بدء المهمة</span>
                    </button>
                  )}

                  {(task.status === 'in_progress' || task.status === 'needs_revision') && (
                    <button
                      type="button"
                      onClick={() => openSubmitModal(task)}
                      className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        {task.status === 'needs_revision'
                          ? 'إعادة التسليم بعد التعديل'
                          : 'تسليم للمراجعة'}
                      </span>
                    </button>
                  )}

                  {task.status === 'in_review' && task.submission && (
                    <a
                      href={task.submission.deliverableUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/10 px-4 text-xs font-semibold text-[#93C5FD] whitespace-nowrap"
                    >
                      <span>بانتظار المراجعة — عرض الرابط</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}

                  {task.status === 'completed' && (
                    <div className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/10 px-4 text-xs font-semibold text-[#86EFAC] whitespace-nowrap">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>مهمة مكتملة ومعتمدة</span>
                    </div>
                  )}

                  {/* Instant Blocker Flag Button */}
                  {task.status !== 'completed' && !task.blocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setBlockerModalTask(task);
                        setBlockerReasonInput('');
                      }}
                      title="تبليغ عن عائق عاجل للمدير"
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#EF4444]/40 bg-[#180C0D] px-3 text-xs font-semibold text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/20 whitespace-nowrap"
                    >
                      <AlertOctagon className="h-3.5 w-3.5 text-[#EF4444]" />
                      <span>عائق</span>
                    </button>
                  )}

                  {/* Role-Locked AI Assistant Trigger */}
                  <button
                    type="button"
                    onClick={() => setAiTaskId(task.id)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3.5 text-xs font-semibold text-[#F4F4F5] transition-colors hover:border-[#FF4D94] hover:text-[#FF4D94] whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#FF4D94]" />
                    <span>المساعد الذكي</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Blocker Escalation Modal */}
      {blockerModalTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#EF4444]/50 bg-[#121218] p-6">
            <div className="flex items-start justify-between gap-3 border-b border-[#23232F] pb-3.5">
              <div>
                <h3 className="flex items-center gap-1.5 font-display text-base font-bold text-[#FCA5A5]">
                  <AlertOctagon className="h-4 w-4 text-[#EF4444]" />
                  <span>تبليغ عن عائق عاجل (Blocked)</span>
                </h3>
                <p className="mt-1 text-xs text-zinc-400">{blockerModalTask.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setBlockerModalTask(null)}
                aria-label="إغلاق"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleFlagBlockerSubmit} className="mt-4 space-y-4 text-xs">
              <div>
                <label htmlFor="blocker-reason-text" className="block text-zinc-300">
                  اشرح العائق بوضوح ليتم إشعار قائد الفريق فوراً *
                </label>
                <textarea
                  id="blocker-reason-text"
                  rows={3}
                  required
                  value={blockerReasonInput}
                  onChange={(e) => setBlockerReasonInput(e.target.value)}
                  placeholder="مثال: بانتظار اعتماد التسعيرة أو ملفات التصميم من القسم السابق..."
                  className="mt-1.5 w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3 text-xs text-[#F4F4F5] focus:border-[#EF4444] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBlockerModalTask(null)}
                  className="min-h-[40px] rounded-lg border border-[#23232F] px-4 text-zinc-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-lg bg-[#EF4444] px-5 font-bold text-white hover:bg-[#dc2626]"
                >
                  تصعيد العائق الآن
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Submission Modal with AI Pre-Submit Quick Check */}
      {submitTask && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-[#23232F] bg-[#121218] p-4 pb-6 sm:rounded-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-[#23232F] pb-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                  تسليم المهمة للمراجعة
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">{submitTask.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setSubmitTask(null)}
                aria-label="إغلاق نافذة التسليم"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Reference Definition of Done */}
            <div className="mt-4 rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3 text-xs">
              <span className="font-semibold text-[#FF4D94]">معيار الإنجاز المطلوب (DoD):</span>
              <p className="mt-1 leading-relaxed text-zinc-300">{submitTask.definitionOfDone}</p>
            </div>

            <form onSubmit={handleWorkSubmit} className="mt-4 space-y-4 text-xs">
              <div>
                <label htmlFor="sub-url" className="block text-zinc-300">
                  رابط المخرج النهائي (Drive / Figma / Canva / Docs) *
                </label>
                <input
                  id="sub-url"
                  type="url"
                  dir="ltr"
                  value={deliverableUrl}
                  onChange={(e) => setDeliverableUrl(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="num-ltr mt-1.5 min-h-[44px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3.5 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="sub-summary" className="block text-zinc-300">
                  ملخص سريع لما تم إنجازه *
                </label>
                <textarea
                  id="sub-summary"
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="اذكر أبرز النقاط المنجزة وما الذي يجب على المدير مراجعته..."
                  className="mt-1.5 w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="sub-blockers" className="block text-zinc-300">
                    هل واجهتك أي عوائق؟
                  </label>
                  <input
                    id="sub-blockers"
                    type="text"
                    value={blockers}
                    onChange={(e) => setBlockers(e.target.value)}
                    placeholder="لا يوجد عوائق"
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  />
                </div>
                <div>
                  <label htmlFor="sub-hours" className="block text-zinc-300">
                    الوقت الفعلي (ساعة)
                  </label>
                  <input
                    id="sub-hours"
                    type="number"
                    min={0.5}
                    step={0.5}
                    dir="ltr"
                    value={hoursSpent}
                    onChange={(e) => setHoursSpent(Number(e.target.value) || 1)}
                    className="num-ltr mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  />
                </div>
              </div>

              {/* AI Pre-Submit Quick Check Card */}
              <div className="rounded-xl border border-[#2B2B3A] bg-[#0B0B0F] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-[#F4F4F5]">
                    <Sparkles className="h-3.5 w-3.5 text-[#FF4D94]" />
                    <span>فحص ذكي قبل التسليم (AI Quick Check)</span>
                  </div>
                  <button
                    type="button"
                    disabled={checkingAi}
                    onClick={handleRunPreSubmitCheck}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#FF4D94]/40 bg-[#181822] px-3 text-[11px] font-bold text-[#FF4D94] hover:border-[#FF4D94] disabled:opacity-60 whitespace-nowrap"
                  >
                    {checkingAi ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>جاري الفحص...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>فحص مطابقة المعيار (DoD)</span>
                      </>
                    )}
                  </button>
                </div>

                {checkingAi && (
                  <div className="mt-3 space-y-2 animate-pulse">
                    <div className="h-3 w-3/4 rounded bg-[#181822]" />
                    <div className="h-3 w-1/2 rounded bg-[#181822]" />
                  </div>
                )}

                {aiCheckError && (
                  <p className="mt-2 text-[11px] text-[#FCA5A5]">{aiCheckError}</p>
                )}

                {!checkingAi && aiCheckResult && (
                  <div className="mt-3 space-y-2.5 border-t border-[#23232F] pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-bold ${
                          aiCheckResult.status === 'ready'
                            ? 'text-[#22C55E]'
                            : aiCheckResult.status === 'needs_polish'
                            ? 'text-[#F59E0B]'
                            : 'text-[#EF4444]'
                        }`}
                      >
                        {aiCheckResult.verdictAr}
                      </span>
                      <span className="num-ltr text-sm font-extrabold text-[#FF4D94]">
                        {aiCheckResult.readinessScore}%
                      </span>
                    </div>

                    {aiCheckResult.metCriteria.length > 0 && (
                      <ul className="space-y-1 text-[11px] text-[#86EFAC]">
                        {aiCheckResult.metCriteria.map((item, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {aiCheckResult.missingGaps.length > 0 && (
                      <ul className="space-y-1 text-[11px] text-[#FCD34D]">
                        {aiCheckResult.missingGaps.map((gap, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{gap}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#FCA5A5]"
                >
                  {submitError}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#23232F] pt-4">
                <button
                  type="button"
                  onClick={() => setSubmitTask(null)}
                  className="min-h-[42px] rounded-lg border border-[#23232F] px-4 text-zinc-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00]"
                >
                  إرسال للمراجعة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Role-Locked AI Assistant Drawer */}
      <RoleLockedAssistantDrawer task={activeAiTask} onClose={() => setAiTaskId(null)} />
    </div>
  );
};

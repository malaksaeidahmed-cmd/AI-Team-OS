import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertOctagon,
  ArrowLeft,
  Calendar,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Kanban,
  List,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useTeamOS } from '../../context/TeamOSContext';
import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  type DepartmentId,
  type Task,
  type TaskPriority,
  type TaskStatus,
} from '../../types/team';
import {
  buildWhatsAppEscalationUrl,
  filterTasks,
  formatDeadlineCountdown,
  isTaskOverdue,
} from '../../utils/taskLogic';

const BOARD_COLUMNS: TaskStatus[] = [
  'todo',
  'in_progress',
  'in_review',
  'needs_revision',
  'completed',
];

const PIPELINE_ORDER: DepartmentId[] = [
  'content',
  'design_video',
  'sales_community',
  'logistics_events',
  'training_assistant',
];

export const TaskReviewBoard: React.FC = () => {
  const {
    db,
    currentUser,
    createTask,
    updateTaskStatus,
    updateTaskDeadline,
    resolveTaskBlocker,
    escalateTaskToAdmin,
    reviewTaskSubmission,
    deleteTask,
  } = useTeamOS();

  const isAdmin = currentUser?.role === 'admin';
  const isTeamLead = currentUser?.role === 'team_lead';

  const [viewMode, setViewMode] = useState<'kanban' | 'list' | 'timeline'>('kanban');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<DepartmentId | 'all'>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string | 'all'>('all');

  // Review Drawer State
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState('');
  const [escalationNote, setEscalationNote] = useState('');
  const [escalationSent, setEscalationSent] = useState(false);

  // Create Task Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newDept, setNewDept] = useState<DepartmentId>('content');
  const [newAssignee, setNewAssignee] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriority>('medium');
  const [newDeadline, setNewDeadline] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });
  const [newHours, setNewHours] = useState(3);
  const [newDoD, setNewDoD] = useState('');
  const [selectedSopId, setSelectedSopId] = useState('');
  const [createError, setCreateError] = useState('');

  const employees = useMemo(
    () => db.users.filter((u) => u.role === 'employee' && u.status === 'active'),
    [db.users]
  );

  const filteredTasks = useMemo(
    () =>
      filterTasks(db.tasks, {
        search,
        department: deptFilter,
        assigneeId: assigneeFilter,
      }),
    [db.tasks, search, deptFilter, assigneeFilter]
  );

  const selectedTask: Task | null = useMemo(
    () => db.tasks.find((t) => t.id === selectedTaskId) || null,
    [db.tasks, selectedTaskId]
  );

  // Build 10-day timeline window centered around active task deadlines
  const timelineDays = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days: Array<{ iso: string; dayNum: string; weekdayAr: string; isToday: boolean }> = [];
    for (let offset = -3; offset <= 7; offset++) {
      const d = new Date(today);
      d.setDate(today.getDate() + offset);
      days.push({
        iso: d.toISOString().slice(0, 10),
        dayNum: d.toISOString().slice(5, 10),
        weekdayAr: d.toLocaleDateString('ar-EG', { weekday: 'short' }),
        isToday: offset === 0,
      });
    }
    return days;
  }, []);

  const getUserById = (id: string | null) => {
    if (!id) return null;
    return db.users.find((u) => u.id === id) || null;
  };

  const getUserName = (id: string | null) => {
    return getUserById(id)?.fullName || 'غير مُسند';
  };

  const openTaskDrawer = (task: Task) => {
    setSelectedTaskId(task.id);
    setRating(task.review?.rating || 5);
    setFeedback(task.review?.feedback || '');
    setEscalationNote('');
    setEscalationSent(false);
  };

  const handleReviewDecision = (decision: 'approved' | 'needs_revision') => {
    if (!selectedTask) return;
    reviewTaskSubmission(selectedTask.id, {
      rating,
      feedback,
      decision,
    });
    setSelectedTaskId(null);
  };

  const handleEscalate = () => {
    if (!selectedTask) return;
    escalateTaskToAdmin(selectedTask.id, escalationNote);
    setEscalationNote('');
    setEscalationSent(true);
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      setCreateError('عنوان المهمة مطلوب.');
      return;
    }
    const sop = db.sopTemplates.find((s) => s.id === selectedSopId);
    createTask({
      title: newTitle,
      description: newDesc,
      department: newDept,
      assigneeId: newAssignee || null,
      priority: newPriority,
      deadline: newDeadline,
      estimatedHours: newHours,
      definitionOfDone: newDoD || 'تسليم المخرج النهائي وفق معايير القسم.',
      checklist: sop ? sop.items : [],
    });
    setNewTitle('');
    setNewDesc('');
    setNewDoD('');
    setSelectedSopId('');
    setCreateError('');
    setShowCreateModal(false);
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            لوحة المهام ومراجعة التسليمات
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            تابع تقدم المهام عبر جميع المسارات بنظام كانبان أو قائمة أو الجدول الزمني، واعتمد التسليمات بالتقييم والملاحظات.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          {/* Kanban / List / Timeline Segmented Toggle */}
          <div className="grid w-full grid-cols-3 items-center rounded-lg border border-[#23232F] bg-[#121218] p-1 sm:flex sm:w-auto">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap sm:min-h-[34px] sm:px-3 ${
                viewMode === 'kanban'
                  ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Kanban className="h-3.5 w-3.5 shrink-0" />
              <span>كانبان</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap sm:min-h-[34px] sm:px-3 ${
                viewMode === 'list'
                  ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5 shrink-0" />
              <span>قائمة</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap sm:min-h-[34px] sm:px-3 ${
                viewMode === 'timeline'
                  ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <CalendarRange className="h-3.5 w-3.5 shrink-0" />
              <span>الجدول</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap sm:min-h-[42px] sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            <span>مهمة جديدة</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-[#23232F] bg-[#121218] p-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3 sm:p-3.5">
        <div className="relative w-full sm:min-w-[200px] sm:flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بعنوان المهمة أو الوصف..."
            aria-label="بحث في لوحة المهام"
            className="min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] py-2 pr-9 pl-3 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#FF4D94] focus:outline-none sm:min-h-[40px]"
          />
        </div>

        <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto">
          <select
            aria-label="تصفية حسب القسم"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value as DepartmentId | 'all')}
            className="min-h-[42px] w-full min-w-0 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none sm:min-h-[40px] sm:w-auto sm:px-3"
          >
            <option value="all">جميع الأقسام</option>
            {DEPARTMENT_LIST.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nameAr}
              </option>
            ))}
          </select>

          <select
            aria-label="تصفية حسب العضو"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="min-h-[42px] w-full min-w-0 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none sm:min-h-[40px] sm:w-auto sm:px-3"
          >
            <option value="all">جميع الأعضاء</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.fullName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Kanban View (Horizontal snap-scroll on mobile, 5-column grid on desktop) */}
      {viewMode === 'kanban' && (
        <div className="space-y-2">
          <p className="text-[11px] text-zinc-500 lg:hidden">
            اسحب أفقياً للتنقل بين أعمدة الحالة ←
          </p>
          <div className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 lg:grid lg:grid-cols-5 lg:gap-4 lg:overflow-visible">
            {BOARD_COLUMNS.map((colStatus) => {
              const colTasks = filteredTasks.filter((t) => t.status === colStatus);
              const meta = TASK_STATUS_META[colStatus];
              return (
                <div
                  key={colStatus}
                  className="flex w-[84vw] max-w-[310px] shrink-0 snap-center flex-col rounded-xl border border-[#23232F] bg-[#121218] p-3 lg:w-auto lg:max-w-none lg:min-w-0"
                >
                <div className="flex items-center justify-between border-b border-[#23232F] pb-3">
                  <span className={`text-xs font-bold ${meta.textClass}`}>{meta.labelAr}</span>
                  <span className="num-ltr text-xs font-semibold text-zinc-400">
                    {colTasks.length}
                  </span>
                </div>

                <div className="mt-3 space-y-2.5">
                  {colTasks.length === 0 ? (
                    <p className="py-8 text-center text-[11px] text-zinc-600">لا توجد مهام</p>
                  ) : (
                    colTasks.map((task) => {
                      const countdown = formatDeadlineCountdown(task.deadline, task.status);
                      const prio = TASK_PRIORITY_META[task.priority];
                      const revCount = task.revisionCount || 0;
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => openTaskDrawer(task)}
                          className={`block w-full rounded-lg border bg-[#0B0B0F] p-3.5 text-right transition-colors hover:border-[#FF4D94]/50 ${
                            task.blocked ? 'border-[#EF4444]/60' : 'border-[#23232F]'
                          }`}
                        >
                          {task.blocked && (
                            <p className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-[#EF4444]">
                              <AlertOctagon className="h-3.5 w-3.5 shrink-0" />
                              <span>عائق عاجل (Blocked)</span>
                            </p>
                          )}
                          <p className="line-clamp-2 text-xs font-bold leading-relaxed text-[#F4F4F5]">
                            {task.title}
                          </p>
                          <p className="mt-1.5 text-[11px] text-zinc-400">
                            {DEPARTMENTS[task.department].shortAr} · {getUserName(task.assigneeId)}
                          </p>
                          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#23232F] pt-2 text-[11px]">
                            <span className={prio.textClass}>{prio.labelAr}</span>
                            <span
                              className={
                                countdown.isLate ? 'font-semibold text-[#EF4444]' : 'text-zinc-500'
                              }
                            >
                              {countdown.text}
                            </span>
                          </div>
                          {revCount >= 2 && (
                            <p className="mt-1.5 text-[11px] font-semibold text-[#F59E0B]">
                              تعديلات متكررة (<span className="num-ltr">{revCount}</span>) — يحتاج توجيه
                            </p>
                          )}
                          {task.submission && task.status === 'in_review' && (
                            <p className="mt-1.5 text-[11px] font-semibold text-[#3B82F6]">
                              تسليم جاهز للفحص والتقييم
                            </p>
                          )}
                          {task.review && (
                            <p className="num-ltr mt-1.5 text-[11px] font-semibold text-[#FF4D94]">
                              ★ {task.review.rating}/5
                            </p>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {/* List View */}
      {viewMode === 'list' && (
        <div className="overflow-x-auto rounded-xl border border-[#23232F] bg-[#121218]">
          <table className="w-full min-w-[820px] text-right text-xs">
            <thead>
              <tr className="border-b border-[#23232F] text-zinc-400">
                <th className="px-4 py-3 font-semibold">المهمة</th>
                <th className="px-4 py-3 font-semibold">المسار / العضو</th>
                <th className="px-4 py-3 font-semibold">الحالة</th>
                <th className="px-4 py-3 font-semibold">التعديلات</th>
                <th className="px-4 py-3 font-semibold">الموعد النهائي</th>
                <th className="px-4 py-3 font-semibold">التقييم</th>
                <th className="px-4 py-3 font-semibold">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#23232F]">
              {filteredTasks.map((task) => {
                const stMeta = TASK_STATUS_META[task.status];
                const countdown = formatDeadlineCountdown(task.deadline, task.status);
                const revCount = task.revisionCount || 0;
                const assignee = getUserById(task.assigneeId);
                const needsEscalation = task.blocked || isTaskOverdue(task);
                return (
                  <tr key={task.id} className="hover:bg-[#181822]">
                    <td className="max-w-xs px-4 py-3.5 font-semibold text-[#F4F4F5]">
                      <div className="flex items-center gap-1.5">
                        {task.blocked && (
                          <AlertOctagon
                            className="h-3.5 w-3.5 shrink-0 text-[#EF4444]"
                            aria-label="محظورة"
                          />
                        )}
                        <p className="truncate">{task.title}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-zinc-300">
                      {DEPARTMENTS[task.department].shortAr} · {assignee?.fullName || 'غير مُسند'}
                    </td>
                    <td className={`px-4 py-3.5 font-semibold ${stMeta.textClass}`}>
                      {task.blocked ? 'محظورة (Blocked)' : stMeta.labelAr}
                    </td>
                    <td className="px-4 py-3.5">
                      {revCount >= 2 ? (
                        <span className="font-semibold text-[#F59E0B]">
                          <span className="num-ltr">{revCount}</span> · يحتاج توجيه
                        </span>
                      ) : (
                        <span className="num-ltr text-zinc-500">{revCount}</span>
                      )}
                    </td>
                    <td
                      className={`px-4 py-3.5 ${
                        countdown.isLate ? 'font-semibold text-[#EF4444]' : 'text-zinc-400'
                      }`}
                    >
                      <span className="num-ltr">{task.deadline}</span>
                    </td>
                    <td className="num-ltr px-4 py-3.5 text-[#FF4D94]">
                      {task.review ? `${task.review.rating}/5` : '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openTaskDrawer(task)}
                          className="min-h-[34px] rounded-lg border border-[#23232F] px-3 text-xs font-semibold text-zinc-200 hover:border-[#FF4D94] hover:text-[#FF4D94] whitespace-nowrap"
                        >
                          فحص ومراجعة
                        </button>
                        {needsEscalation && (
                          <a
                            href={buildWhatsAppEscalationUrl(
                              assignee?.profile?.phone,
                              `متابعة عاجلة لمهمة "${task.title}" (الموعد ${task.deadline}) — TEAM OS`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`تصعيد واتساب لمهمة ${task.title}`}
                            title="تصعيد عبر واتساب"
                            className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 text-[#22C55E] hover:bg-[#22C55E]/20"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Weekly Timeline / Cross-Department Roadmap View */}
      {viewMode === 'timeline' && (
        <section className="space-y-4 rounded-xl border border-[#23232F] bg-[#121218] p-5">
          {/* Pipeline Dependency Flow Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232F] pb-4">
            <div>
              <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                خريطة التدفق الأسبوعي واعتمادية المسارات (Weekly Roadmap)
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                يوضح تسلسل تسليم المخرجات عبر مسارات الدبلومة الأوفلاين لاكتشاف أي تأخير يؤثر على المسار التالي.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              {PIPELINE_ORDER.map((deptId, idx) => (
                <React.Fragment key={deptId}>
                  <span className="text-zinc-200">{DEPARTMENTS[deptId].shortAr}</span>
                  {idx < PIPELINE_ORDER.length - 1 && (
                    <ArrowLeft className="h-3.5 w-3.5 text-[#FF4D94]" />
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="min-w-[820px]">
              {/* Calendar Day Header */}
              <div className="grid grid-cols-[170px_1fr] border-b border-[#23232F] pb-2 text-[11px]">
                <span className="font-semibold text-zinc-400">المسار التشغيلي</span>
                <div className="grid grid-cols-11 gap-1 text-center">
                  {timelineDays.map((day) => (
                    <div
                      key={day.iso}
                      className={`rounded-md py-1 ${
                        day.isToday
                          ? 'bg-gradient-to-l from-[#E11D84]/25 to-[#FF6B00]/25 font-bold text-[#FF4D94]'
                          : 'text-zinc-500'
                      }`}
                    >
                      <span className="block">{day.weekdayAr}</span>
                      <span className="num-ltr text-[10px]">{day.dayNum}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Department Swimlanes */}
              <div className="divide-y divide-[#23232F]">
                {PIPELINE_ORDER.map((deptId, laneIdx) => {
                  const laneTasks = filteredTasks
                    .filter((t) => t.department === deptId)
                    .sort((a, b) => a.deadline.localeCompare(b.deadline));
                  const hasRisk = laneTasks.some((t) => t.blocked || isTaskOverdue(t));

                  return (
                    <div
                      key={deptId}
                      className="grid grid-cols-[170px_1fr] items-start gap-2 py-3.5"
                    >
                      {/* Department Column */}
                      <div className="pl-2">
                        <div className="flex items-center gap-1.5">
                          <span className="num-ltr text-[10px] font-bold text-[#FF4D94]">
                            0{laneIdx + 1}
                          </span>
                          <p className="text-xs font-bold text-[#F4F4F5]">
                            {DEPARTMENTS[deptId].shortAr}
                          </p>
                        </div>
                        <p className="mt-0.5 text-[11px] text-zinc-500">
                          <span className="num-ltr">{laneTasks.length}</span> مهام
                          {hasRisk && (
                            <span className="mr-1.5 font-semibold text-[#EF4444]">· تنبيه تأخر</span>
                          )}
                        </p>
                      </div>

                      {/* Timeline Grid Track */}
                      <div className="space-y-2">
                        {laneTasks.length === 0 ? (
                          <p className="py-2 text-[11px] text-zinc-600">
                            لا توجد مهام مجدولة في هذا المسار
                          </p>
                        ) : (
                          laneTasks.map((task) => {
                            const firstIso = timelineDays[0].iso;
                            const lastIso = timelineDays[timelineDays.length - 1].iso;
                            const endIdxRaw = timelineDays.findIndex((d) => d.iso === task.deadline);
                            const endCol =
                              endIdxRaw >= 0
                                ? endIdxRaw
                                : task.deadline < firstIso
                                ? 0
                                : task.deadline > lastIso
                                ? timelineDays.length - 1
                                : 3;
                            const spanCols = Math.min(
                              4,
                              Math.max(2, Math.ceil((task.estimatedHours || 2) / 2))
                            );
                            const startCol = Math.max(0, endCol - spanCols + 1);
                            const leftPct = (startCol / timelineDays.length) * 100;
                            const widthPct =
                              ((endCol - startCol + 1) / timelineDays.length) * 100;

                            const barBg = task.blocked
                              ? 'border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5]'
                              : task.status === 'completed'
                              ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#86EFAC]'
                              : isTaskOverdue(task)
                              ? 'border-[#EF4444]/60 bg-[#EF4444]/15 text-[#FCA5A5]'
                              : task.status === 'in_review'
                              ? 'border-[#3B82F6]/50 bg-[#3B82F6]/15 text-[#93C5FD]'
                              : 'border-[#FF4D94]/40 bg-[#181822] text-[#F4F4F5]';

                            return (
                              <div key={task.id} className="relative h-10 w-full rounded-md bg-[#0B0B0F]/70">
                                <button
                                  type="button"
                                  onClick={() => openTaskDrawer(task)}
                                  style={{
                                    right: `${leftPct}%`,
                                    width: `${Math.max(18, widthPct)}%`,
                                  }}
                                  className={`absolute top-1 bottom-1 flex items-center justify-between gap-2 overflow-hidden rounded-md border px-2.5 text-right text-[11px] font-semibold transition-colors hover:brightness-125 ${barBg}`}
                                >
                                  <span className="truncate">
                                    {task.blocked ? '⛔ ' : ''}
                                    {task.title}
                                  </span>
                                  <span className="num-ltr shrink-0 text-[10px] opacity-80">
                                    {task.deadline.slice(5)}
                                  </span>
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Task Inspection & Review Slide-Over Drawer */}
      <AnimatePresence>
        {selectedTask && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
          >
            <button
              type="button"
              aria-label="إغلاق نافذة المراجعة"
              onClick={() => setSelectedTaskId(null)}
              className="flex-1 cursor-default"
            />
            <motion.aside
              initial={{ x: -30, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -30, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-r border-[#23232F] bg-[#121218] p-4 pb-8 sm:p-6"
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#23232F] pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#FF4D94]">
                    {DEPARTMENTS[selectedTask.department].nameAr}
                  </p>
                  <h3 className="mt-1 font-display text-lg font-bold text-[#F4F4F5]">
                    {selectedTask.title}
                  </h3>
                  <p className="mt-1 text-xs text-zinc-400">
                    المسؤول: {getUserName(selectedTask.assigneeId)} · التقدير:{' '}
                    <span className="num-ltr">{selectedTask.estimatedHours}h</span>
                    {(selectedTask.revisionCount || 0) > 0 && (
                      <>
                        {' · '}
                        <span
                          className={
                            (selectedTask.revisionCount || 0) >= 2
                              ? 'font-bold text-[#F59E0B]'
                              : 'text-zinc-400'
                          }
                        >
                          تعديلات: <span className="num-ltr">{selectedTask.revisionCount}</span>
                        </span>
                      </>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTaskId(null)}
                  aria-label="إغلاق"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Blocker Alert Banner inside Drawer */}
              {selectedTask.blocked && (
                <div className="mt-4 rounded-xl border border-[#EF4444]/50 bg-[#180C0D] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#FCA5A5]">
                      <AlertOctagon className="h-4 w-4 text-[#EF4444]" />
                      مهمة محظورة بعائق عاجل (Blocked)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <a
                        href={buildWhatsAppEscalationUrl(
                          getUserById(selectedTask.assigneeId)?.profile?.phone,
                          `بخصوص العائق في مهمة "${selectedTask.title}": ${selectedTask.blockerReason || ''}`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[#22C55E]/40 bg-[#22C55E]/10 px-2.5 text-[11px] font-bold text-[#86EFAC]"
                      >
                        <MessageCircle className="h-3 w-3" />
                        <span>واتساب</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => resolveTaskBlocker(selectedTask.id)}
                        className="min-h-[30px] rounded-md border border-[#23232F] bg-[#0B0B0F] px-2.5 text-[11px] font-semibold text-zinc-200 hover:border-[#22C55E] hover:text-[#22C55E]"
                      >
                        إزالة العائق
                      </button>
                    </div>
                  </div>
                  <p className="mt-1.5 leading-relaxed text-zinc-200">
                    {selectedTask.blockerReason || 'بانتظار تدخل المدير العام.'}
                  </p>
                </div>
              )}

              {/* Description & DoD */}
              <div className="mt-5 space-y-4 text-xs">
                <div>
                  <h4 className="font-semibold text-zinc-400">الوصف التنفيذي</h4>
                  <p className="mt-1 leading-relaxed text-zinc-200">{selectedTask.description}</p>
                </div>

                <div>
                  <h4 className="font-semibold text-zinc-400">معيار الإنجاز (Definition of Done)</h4>
                  <p className="mt-1 leading-relaxed text-zinc-200">
                    {selectedTask.definitionOfDone}
                  </p>
                </div>

                {/* Manual Status Override + Audited Deadline Editor */}
                <div className="grid gap-3 border-y border-[#23232F] py-3.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="admin-status-select"
                      className="block font-semibold text-zinc-400"
                    >
                      تغيير الحالة مباشرة:
                    </label>
                    <select
                      id="admin-status-select"
                      value={selectedTask.status}
                      onChange={(e) =>
                        updateTaskStatus(selectedTask.id, e.target.value as TaskStatus)
                      }
                      className="mt-1.5 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                    >
                      {BOARD_COLUMNS.map((st) => (
                        <option key={st} value={st}>
                          {TASK_STATUS_META[st].labelAr}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="admin-deadline-input"
                      className="flex items-center gap-1 font-semibold text-zinc-400"
                    >
                      <Calendar className="h-3.5 w-3.5 text-[#FF4D94]" />
                      <span>تعديل الموعد النهائي (مسجل بالتدقيق):</span>
                    </label>
                    <input
                      id="admin-deadline-input"
                      type="date"
                      dir="ltr"
                      value={selectedTask.deadline}
                      onChange={(e) => updateTaskDeadline(selectedTask.id, e.target.value)}
                      className="num-ltr mt-1.5 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Checklist progress if any */}
                {selectedTask.checklist.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-zinc-400">
                      قائمة التحقق ({selectedTask.checklist.filter((c) => c.checked).length}/
                      {selectedTask.checklist.length})
                    </h4>
                    <ul className="mt-2 space-y-1.5">
                      {selectedTask.checklist.map((item) => (
                        <li
                          key={item.id}
                          className={`flex items-center gap-2 ${
                            item.checked ? 'text-[#22C55E] line-through' : 'text-zinc-300'
                          }`}
                        >
                          <ClipboardList className="h-3.5 w-3.5 shrink-0" />
                          <span>{item.label}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Employee Submission Details */}
                <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                  <h4 className="text-xs font-bold text-[#F4F4F5]">بيانات تسليم العضو</h4>
                  {!selectedTask.submission ? (
                    <p className="mt-2 text-xs text-zinc-500">
                      لم يقم العضو برفع رابط تسليم أو ملخص عمل لهذه المهمة بعد.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2.5">
                      <a
                        href={selectedTask.submission.deliverableUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-semibold text-[#FF4D94] hover:underline"
                      >
                        <span>فتح رابط المخرج النهائي</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <p className="leading-relaxed text-zinc-200">
                        <strong className="text-zinc-400">ملخص الإنجاز: </strong>
                        {selectedTask.submission.summary}
                      </p>
                      <p className="leading-relaxed text-zinc-300">
                        <strong className="text-zinc-400">العوائق: </strong>
                        {selectedTask.submission.blockers}
                      </p>
                      <p className="text-zinc-500">
                        الوقت المستغرق:{' '}
                        <span className="num-ltr text-zinc-300">
                          {selectedTask.submission.hoursSpent} ساعة
                        </span>
                      </p>
                    </div>
                  )}
                </div>

                {/* Admin / Team Lead Star Rating & Decision Form */}
                <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                  <h4 className="text-xs font-bold text-[#F4F4F5]">التقييم والقرار الإداري</h4>

                  <div className="mt-3">
                    <span className="block text-[11px] text-zinc-400">
                      تقييم جودة المخرج (1 إلى 5 نجوم):
                    </span>
                    <div className="mt-2 flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((starVal) => (
                        <button
                          key={starVal}
                          type="button"
                          onClick={() => setRating(starVal)}
                          aria-label={`تقييم ${starVal} من 5`}
                          className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#23232F] bg-[#121218] transition-colors hover:border-[#FF4D94]"
                        >
                          <Star
                            className={`h-5 w-5 ${
                              starVal <= rating
                                ? 'fill-[#FF4D94] text-[#FF4D94]'
                                : 'text-zinc-600'
                            }`}
                          />
                        </button>
                      ))}
                      <span className="num-ltr mr-2 text-sm font-bold text-[#FF4D94]">
                        {rating}/5
                      </span>
                    </div>
                  </div>

                  <div className="mt-3">
                    <label htmlFor="review-feedback" className="block text-[11px] text-zinc-400">
                      ملاحظات التقييم أو التعديلات المطلوبة
                    </label>
                    <textarea
                      id="review-feedback"
                      rows={3}
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      placeholder="اكتب ملاحظة واضحة تساعد المتدرب على تحسين جودة عمله..."
                      className="mt-1.5 w-full rounded-lg border border-[#23232F] bg-[#121218] p-3 text-xs text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#FF4D94] focus:outline-none"
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => handleReviewDecision('approved')}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#22C55E] px-4 text-xs font-bold text-[#0B0B0F] hover:bg-[#16a34a]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>اعتماد وإغلاق المهمة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReviewDecision('needs_revision')}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#EF4444]/50 bg-[#EF4444]/10 px-4 text-xs font-bold text-[#FCA5A5] hover:bg-[#EF4444]/20"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>طلب تعديل وإعادة</span>
                    </button>
                  </div>
                </div>

                {/* Team Lead Escalation Card (RBAC) */}
                {isTeamLead && (
                  <div className="rounded-xl border border-[#F59E0B]/40 bg-[#1A140A] p-4">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#F59E0B]">
                      <ShieldAlert className="h-4 w-4" />
                      <span>تصعيد المهمة للمدير العام (Escalate to Admin)</span>
                    </div>
                    <p className="mt-1 text-[11px] text-zinc-400">
                      يرفع التصعيد أولوية المهمة إلى «عاجلة» ويظهر تنبيهاً أحمراً مباشراً للمدير العام.
                    </p>
                    <div className="mt-2.5 flex gap-2">
                      <input
                        type="text"
                        value={escalationNote}
                        onChange={(e) => setEscalationNote(e.target.value)}
                        placeholder="سبب التصعيد للمدير..."
                        className="min-h-[38px] flex-1 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                      />
                      <button
                        type="button"
                        onClick={handleEscalate}
                        className="min-h-[38px] rounded-lg bg-[#F59E0B] px-3.5 text-xs font-bold text-[#0B0B0F] hover:bg-[#d97706] whitespace-nowrap"
                      >
                        تصعيد الآن
                      </button>
                    </div>
                    {escalationSent && (
                      <p className="mt-2 text-[11px] font-semibold text-[#22C55E]">
                        تم تصعيد المهمة وتسجيلها في سجل التدقيق وإشعارات المدير العام.
                      </p>
                    )}
                  </div>
                )}

                {/* Delete Task (Admin Only — RBAC) */}
                {isAdmin && (
                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        deleteTask(selectedTask.id);
                        setSelectedTaskId(null);
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-zinc-500 hover:bg-[#180C0D] hover:text-[#EF4444]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>حذف المهمة نهائياً</span>
                    </button>
                  </div>
                )}
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create Manual Task Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#23232F] bg-[#121218] p-6">
            <div className="flex items-center justify-between border-b border-[#23232F] pb-4">
              <h3 className="font-display text-lg font-bold text-[#F4F4F5]">إضافة مهمة جديدة</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="إغلاق"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="mt-4 space-y-4 text-xs">
              <div>
                <label htmlFor="nt-title" className="block text-zinc-300">
                  عنوان المهمة *
                </label>
                <input
                  id="nt-title"
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="مثال: تصميم بوست العد التنازلي قبل الإغلاق"
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="nt-desc" className="block text-zinc-300">
                  التفاصيل والتعليمات
                </label>
                <textarea
                  id="nt-desc"
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="nt-dept" className="block text-zinc-300">
                    القسم
                  </label>
                  <select
                    id="nt-dept"
                    value={newDept}
                    onChange={(e) => setNewDept(e.target.value as DepartmentId)}
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  >
                    {DEPARTMENT_LIST.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nameAr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="nt-assignee" className="block text-zinc-300">
                    تعيين إلى
                  </label>
                  <select
                    id="nt-assignee"
                    value={newAssignee}
                    onChange={(e) => setNewAssignee(e.target.value)}
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  >
                    <option value="">غير مُسند</option>
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="nt-prio" className="block text-zinc-300">
                    الأولوية
                  </label>
                  <select
                    id="nt-prio"
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                    className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5]"
                  >
                    <option value="low">منخفضة</option>
                    <option value="medium">متوسطة</option>
                    <option value="high">عالية</option>
                    <option value="urgent">عاجلة</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="nt-deadline" className="block text-zinc-300">
                    الموعد النهائي
                  </label>
                  <input
                    id="nt-deadline"
                    type="date"
                    dir="ltr"
                    value={newDeadline}
                    onChange={(e) => setNewDeadline(e.target.value)}
                    className="num-ltr mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5]"
                  />
                </div>
                <div>
                  <label htmlFor="nt-hours" className="block text-zinc-300">
                    الساعات
                  </label>
                  <input
                    id="nt-hours"
                    type="number"
                    min={0.5}
                    step={0.5}
                    dir="ltr"
                    value={newHours}
                    onChange={(e) => setNewHours(Number(e.target.value) || 1)}
                    className="num-ltr mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="nt-dod" className="block text-zinc-300">
                  معيار الإنجاز (Definition of Done)
                </label>
                <input
                  id="nt-dod"
                  type="text"
                  value={newDoD}
                  onChange={(e) => setNewDoD(e.target.value)}
                  placeholder="مثال: رفع ملفات PNG + لينك Figma النهائي"
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                />
              </div>

              <div>
                <label htmlFor="nt-sop" className="block text-zinc-300">
                  إرفاق قائمة تحقق SOP جاهزة (اختياري)
                </label>
                <select
                  id="nt-sop"
                  value={selectedSopId}
                  onChange={(e) => setSelectedSopId(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                >
                  <option value="">بدون قالب</option>
                  {db.sopTemplates.map((sop) => (
                    <option key={sop.id} value={sop.id}>
                      {sop.title} ({sop.items.length} خطوات)
                    </option>
                  ))}
                </select>
              </div>

              {createError && <p className="text-xs text-[#EF4444]">{createError}</p>}

              <div className="flex justify-end gap-2 border-t border-[#23232F] pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-[40px] rounded-lg border border-[#23232F] px-4 text-zinc-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 font-bold text-white"
                >
                  حفظ ونشر المهمة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

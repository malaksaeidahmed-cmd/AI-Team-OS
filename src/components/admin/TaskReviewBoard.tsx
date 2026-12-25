import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Kanban,
  List,
  Plus,
  RotateCcw,
  Search,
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
import { filterTasks, formatDeadlineCountdown } from '../../utils/taskLogic';

const BOARD_COLUMNS: TaskStatus[] = [
  'todo',
  'in_progress',
  'in_review',
  'needs_revision',
  'completed',
];

export const TaskReviewBoard: React.FC = () => {
  const { db, createTask, updateTaskStatus, reviewTaskSubmission, deleteTask } = useTeamOS();
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<DepartmentId | 'all'>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string | 'all'>('all');

  // Review Drawer State
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState('');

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

  const getUserName = (id: string | null) => {
    if (!id) return 'غير مُسند';
    return db.users.find((u) => u.id === id)?.fullName || 'عضو';
  };

  const openTaskDrawer = (task: Task) => {
    setSelectedTaskId(task.id);
    setRating(task.review?.rating || 5);
    setFeedback(task.review?.feedback || '');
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
            تابع تقدم المهام عبر جميع المسارات، افحص روابط التسليم، واعتمد الأعمال بالتقييم والملاحظات.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Kanban / List Segmented Toggle */}
          <div className="flex items-center rounded-lg border border-[#1F1F23] bg-[#0E0E10] p-1">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'kanban'
                  ? 'bg-[#CCFF00] text-[#050505]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              <span>كانبان</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-[#CCFF00] text-[#050505]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>قائمة</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#CCFF00] px-4 text-xs font-bold text-[#050505] hover:bg-[#d6ff33] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>مهمة جديدة</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-3.5">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بعنوان المهمة أو الوصف..."
            aria-label="بحث في لوحة المهام"
            className="min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] py-2 pr-9 pl-3 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#CCFF00] focus:outline-none"
          />
        </div>

        <select
          aria-label="تصفية حسب القسم"
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value as DepartmentId | 'all')}
          className="min-h-[40px] rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5] focus:border-[#CCFF00] focus:outline-none"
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
          className="min-h-[40px] rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5] focus:border-[#CCFF00] focus:outline-none"
        >
          <option value="all">جميع الأعضاء</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.fullName}
            </option>
          ))}
        </select>
      </div>

      {/* Kanban View */}
      {viewMode === 'kanban' ? (
        <div className="grid gap-4 overflow-x-auto pb-2 lg:grid-cols-5">
          {BOARD_COLUMNS.map((colStatus) => {
            const colTasks = filteredTasks.filter((t) => t.status === colStatus);
            const meta = TASK_STATUS_META[colStatus];
            return (
              <div
                key={colStatus}
                className="flex min-w-[260px] flex-col rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-3 lg:min-w-0"
              >
                <div className="flex items-center justify-between border-b border-[#1F1F23] pb-3">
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
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => openTaskDrawer(task)}
                          className="block w-full rounded-lg border border-[#1F1F23] bg-[#050505] p-3.5 text-right transition-colors hover:border-[#CCFF00]/50"
                        >
                          <p className="line-clamp-2 text-xs font-bold leading-relaxed text-[#F4F4F5]">
                            {task.title}
                          </p>
                          <p className="mt-1.5 text-[11px] text-zinc-400">
                            {DEPARTMENTS[task.department].shortAr} · {getUserName(task.assigneeId)}
                          </p>
                          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#1F1F23] pt-2 text-[11px]">
                            <span className={prio.textClass}>{prio.labelAr}</span>
                            <span
                              className={
                                countdown.isLate ? 'font-semibold text-[#EF4444]' : 'text-zinc-500'
                              }
                            >
                              {countdown.text}
                            </span>
                          </div>
                          {task.submission && task.status === 'in_review' && (
                            <p className="mt-2 text-[11px] font-semibold text-[#3B82F6]">
                              تسليم جاهز للفحص والتقييم
                            </p>
                          )}
                          {task.review && (
                            <p className="num-ltr mt-1.5 text-[11px] font-semibold text-[#CCFF00]">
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
      ) : (
        /* List View */
        <div className="overflow-x-auto rounded-xl border border-[#1F1F23] bg-[#0E0E10]">
          <table className="w-full min-w-[760px] text-right text-xs">
            <thead>
              <tr className="border-b border-[#1F1F23] text-zinc-400">
                <th className="px-4 py-3 font-semibold">المهمة</th>
                <th className="px-4 py-3 font-semibold">المسار / العضو</th>
                <th className="px-4 py-3 font-semibold">الحالة</th>
                <th className="px-4 py-3 font-semibold">الأولوية</th>
                <th className="px-4 py-3 font-semibold">الموعد النهائي</th>
                <th className="px-4 py-3 font-semibold">التقييم</th>
                <th className="px-4 py-3 font-semibold">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F1F23]">
              {filteredTasks.map((task) => {
                const stMeta = TASK_STATUS_META[task.status];
                const prio = TASK_PRIORITY_META[task.priority];
                const countdown = formatDeadlineCountdown(task.deadline, task.status);
                return (
                  <tr key={task.id} className="hover:bg-[#141418]">
                    <td className="max-w-xs px-4 py-3.5 font-semibold text-[#F4F4F5]">
                      <p className="truncate">{task.title}</p>
                    </td>
                    <td className="px-4 py-3.5 text-zinc-300">
                      {DEPARTMENTS[task.department].shortAr} · {getUserName(task.assigneeId)}
                    </td>
                    <td className={`px-4 py-3.5 font-semibold ${stMeta.textClass}`}>
                      {stMeta.labelAr}
                    </td>
                    <td className={`px-4 py-3.5 ${prio.textClass}`}>{prio.labelAr}</td>
                    <td
                      className={`px-4 py-3.5 ${
                        countdown.isLate ? 'font-semibold text-[#EF4444]' : 'text-zinc-400'
                      }`}
                    >
                      <span className="num-ltr">{task.deadline}</span>
                    </td>
                    <td className="num-ltr px-4 py-3.5 text-[#CCFF00]">
                      {task.review ? `${task.review.rating}/5` : '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => openTaskDrawer(task)}
                        className="min-h-[34px] rounded-lg border border-[#1F1F23] px-3 text-xs font-semibold text-zinc-200 hover:border-[#CCFF00] hover:text-[#CCFF00]"
                      >
                        فحص ومراجعة
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Task Inspection & Review Slide-Over Drawer */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs">
          <button
            type="button"
            aria-label="إغلاق نافذة المراجعة"
            onClick={() => setSelectedTaskId(null)}
            className="flex-1 cursor-default"
          />
          <aside className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-r border-[#1F1F23] bg-[#0E0E10] p-6">
            <div className="flex items-start justify-between gap-4 border-b border-[#1F1F23] pb-4">
              <div>
                <p className="text-xs font-semibold text-[#CCFF00]">
                  {DEPARTMENTS[selectedTask.department].nameAr}
                </p>
                <h3 className="mt-1 font-display text-lg font-bold text-[#F4F4F5]">
                  {selectedTask.title}
                </h3>
                <p className="mt-1 text-xs text-zinc-400">
                  المسؤول: {getUserName(selectedTask.assigneeId)} · الموعد:{' '}
                  <span className="num-ltr">{selectedTask.deadline}</span> · التقدير:{' '}
                  <span className="num-ltr">{selectedTask.estimatedHours}h</span>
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

              {/* Manual Status Override */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[#1F1F23] py-3">
                <label htmlFor="admin-status-select" className="font-semibold text-zinc-400">
                  تغيير الحالة مباشرة:
                </label>
                <select
                  id="admin-status-select"
                  value={selectedTask.status}
                  onChange={(e) =>
                    updateTaskStatus(selectedTask.id, e.target.value as TaskStatus)
                  }
                  className="min-h-[38px] rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5] focus:border-[#CCFF00] focus:outline-none"
                >
                  {BOARD_COLUMNS.map((st) => (
                    <option key={st} value={st}>
                      {TASK_STATUS_META[st].labelAr}
                    </option>
                  ))}
                </select>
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
              <div className="rounded-xl border border-[#1F1F23] bg-[#050505] p-4">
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
                      className="inline-flex items-center gap-1.5 font-semibold text-[#CCFF00] hover:underline"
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

              {/* Admin Star Rating & Decision Form */}
              <div className="rounded-xl border border-[#1F1F23] bg-[#050505] p-4">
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
                        className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#1F1F23] bg-[#0E0E10] transition-colors hover:border-[#CCFF00]"
                      >
                        <Star
                          className={`h-5 w-5 ${
                            starVal <= rating
                              ? 'fill-[#CCFF00] text-[#CCFF00]'
                              : 'text-zinc-600'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="num-ltr mr-2 text-sm font-bold text-[#CCFF00]">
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
                    className="mt-1.5 w-full rounded-lg border border-[#1F1F23] bg-[#0E0E10] p-3 text-xs text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#CCFF00] focus:outline-none"
                  />
                </div>

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => handleReviewDecision('approved')}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#22C55E] px-4 text-xs font-bold text-[#050505] hover:bg-[#16a34a]"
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
            </div>
          </aside>
        </div>
      )}

      {/* Create Manual Task Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#1F1F23] bg-[#0E0E10] p-6">
            <div className="flex items-center justify-between border-b border-[#1F1F23] pb-4">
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
                  className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-sm text-[#F4F4F5] focus:border-[#CCFF00] focus:outline-none"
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
                  className="mt-1.5 w-full rounded-lg border border-[#1F1F23] bg-[#050505] p-3 text-xs text-[#F4F4F5] focus:border-[#CCFF00] focus:outline-none"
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
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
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
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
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
                    className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-2.5 text-xs text-[#F4F4F5]"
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
                    className="num-ltr mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-2.5 text-xs text-[#F4F4F5]"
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
                    className="num-ltr mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-2.5 text-xs text-[#F4F4F5]"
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
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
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
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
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

              <div className="flex justify-end gap-2 border-t border-[#1F1F23] pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-[40px] rounded-lg border border-[#1F1F23] px-4 text-zinc-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-lg bg-[#CCFF00] px-5 font-bold text-[#050505]"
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

import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertOctagon,
  ArrowLeft,
  Calendar,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  FolderKanban,
  GitBranch,
  GripVertical,
  Kanban,
  Link2,
  List,
  MessageCircle,
  MessageSquare,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useTeamOS } from '../../context/TeamOSContext';
import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  TASK_IMPACT_META,
  TASK_PRIORITY_META,
  TASK_STATUS_META,
  type DepartmentId,
  type ProjectTrack,
  type Task,
  type TaskImpact,
  type TaskPriority,
  type TaskStatus,
} from '../../types/team';
import { computeWorkloadHeatmap } from '../../utils/analytics';
import { computeTaskImpactMap } from '../../utils/operationsLogic';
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

type BoardViewMode = 'kanban' | 'list' | 'timeline' | 'workload' | 'portfolio';

export const TaskReviewBoard: React.FC = () => {
  const {
    db,
    currentUser,
    createTask,
    updateTaskStatus,
    updateTaskDeadline,
    updateTaskDetails,
    reassignTask,
    toggleChecklistItem,
    addTaskSubtask,
    addTaskComment,
    addTaskAttachment,
    createProject,
    updateProjectStatus,
    resolveTaskBlocker,
    escalateTaskToAdmin,
    reviewTaskSubmission,
    deleteTask,
  } = useTeamOS();

  const isAdmin = currentUser?.role === 'admin';
  const isTeamLead = currentUser?.role === 'team_lead';

  const [viewMode, setViewMode] = useState<BoardViewMode>('kanban');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<DepartmentId | 'all'>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string | 'all'>('all');
  const [projectFilter, setProjectFilter] = useState<string | 'all'>('all');

  // Kanban 2.0 HTML5 Drag & Drop state
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);

  // Review & Enriched Task Drawer State
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState('');
  const [escalationNote, setEscalationNote] = useState('');
  const [escalationSent, setEscalationSent] = useState(false);

  // Enriched Drawer Inline Inputs
  const [newSubtaskLabel, setNewSubtaskLabel] = useState('');
  const [newCommentBody, setNewCommentBody] = useState('');
  const [newAttLabel, setNewAttLabel] = useState('');
  const [newAttUrl, setNewAttUrl] = useState('');
  const [newAttType, setNewAttType] = useState<'link' | 'file' | 'image'>('link');

  // Create Task Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newDept, setNewDept] = useState<DepartmentId>('content');
  const [newAssignee, setNewAssignee] = useState('');
  const [newProjectId, setNewProjectId] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriority>('medium');
  const [newImpact, setNewImpact] = useState<TaskImpact>('medium');
  const [newDeadline, setNewDeadline] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });
  const [newHours, setNewHours] = useState(3);
  const [newDoD, setNewDoD] = useState('');
  const [selectedSopId, setSelectedSopId] = useState('');
  const [createError, setCreateError] = useState('');

  // Create Project Modal State
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [projName, setProjName] = useState('');
  const [projGoal, setProjGoal] = useState('');
  const [projTargetDate, setProjTargetDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [projOwnerId, setProjOwnerId] = useState('');

  const employees = useMemo(
    () => db.users.filter((u) => u.role === 'employee' && u.status === 'active'),
    [db.users]
  );

  const projects = db.projects || [];

  const filteredTasks = useMemo(() => {
    const base = filterTasks(db.tasks, {
      search,
      department: deptFilter,
      assigneeId: assigneeFilter,
    });
    if (projectFilter === 'all') return base;
    return base.filter((t) => t.projectId === projectFilter);
  }, [db.tasks, search, deptFilter, assigneeFilter, projectFilter]);

  const impactMap = useMemo(() => computeTaskImpactMap(db.tasks), [db.tasks]);
  const workload = useMemo(
    () => computeWorkloadHeatmap(db.users, db.tasks),
    [db.users, db.tasks]
  );

  const selectedTask: Task | null = useMemo(
    () => db.tasks.find((t) => t.id === selectedTaskId) || null,
    [db.tasks, selectedTaskId]
  );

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

  const getUserName = (id: string | null) => getUserById(id)?.fullName || 'غير مُسند';

  const getProjectName = (projectId?: string) => {
    if (!projectId) return null;
    return projects.find((p) => p.id === projectId)?.title || null;
  };

  const openTaskDrawer = (task: Task) => {
    setSelectedTaskId(task.id);
    setRating(task.review?.rating || 5);
    setFeedback(task.review?.feedback || '');
    setEscalationNote('');
    setEscalationSent(false);
    setNewSubtaskLabel('');
    setNewCommentBody('');
    setNewAttLabel('');
    setNewAttUrl('');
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
      projectId: newProjectId || undefined,
      priority: newPriority,
      impact: newImpact,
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

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) return;
    createProject({
      title: projName,
      description: projGoal || 'مسار تشغيلي رئيسي',
      startDate: new Date().toISOString().slice(0, 10),
      targetDate: projTargetDate,
      ownerId: projOwnerId || currentUser?.id || 'user-admin',
    });
    setProjName('');
    setProjGoal('');
    setShowProjectModal(false);
  };

  const handleDropOnColumn = (targetStatus: TaskStatus) => {
    if (draggedTaskId) {
      const task = db.tasks.find((t) => t.id === draggedTaskId);
      if (task && task.status !== targetStatus) {
        updateTaskStatus(draggedTaskId, targetStatus);
      }
    }
    setDraggedTaskId(null);
    setDragOverStatus(null);
  };

  const toggleDependency = (task: Task, depId: string) => {
    const existing = task.dependsOnTaskIds || [];
    const next = existing.includes(depId)
      ? existing.filter((id) => id !== depId)
      : [...existing, depId];
    updateTaskDetails(task.id, { dependsOnTaskIds: next });
  };

  const handleAddSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !newSubtaskLabel.trim()) return;
    addTaskSubtask(selectedTask.id, newSubtaskLabel);
    setNewSubtaskLabel('');
  };

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !newCommentBody.trim()) return;
    addTaskComment(selectedTask.id, newCommentBody);
    setNewCommentBody('');
  };

  const handleAddAttachment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !newAttLabel.trim() || !newAttUrl.trim()) return;
    addTaskAttachment(selectedTask.id, {
      label: newAttLabel,
      url: newAttUrl,
      kind: newAttType,
    });
    setNewAttLabel('');
    setNewAttUrl('');
  };

  const selectedImpact = selectedTask ? impactMap[selectedTask.id] : null;

  return (
    <div className="space-y-5">
      {/* Header & 5-View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            إدارة المشاريع ولوحة المهام 2.0
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            كانبان تفاعلي بالسحب والإفلات، جدول جانت بالاعتماديات، تخطيط الأحمال، ومحفظة المشاريع.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <div className="no-scrollbar flex w-full items-center gap-1 overflow-x-auto rounded-lg border border-[#23232F] bg-[#121218] p-1 sm:w-auto">
            {(
              [
                { id: 'kanban', label: 'كانبان', icon: Kanban },
                { id: 'list', label: 'قائمة', icon: List },
                { id: 'timeline', label: 'جانت / الجدول', icon: CalendarRange },
                { id: 'workload', label: 'الأحمال', icon: Users },
                { id: 'portfolio', label: 'المحفظة', icon: FolderKanban },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    viewMode === tab.id
                      ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap sm:w-auto"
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
            className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] py-2 pr-9 pl-3 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#FF4D94] focus:outline-none"
          />
        </div>

        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <select
            aria-label="تصفية حسب المشروع"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none sm:w-auto"
          >
            <option value="all">جميع المشاريع ({projects.length})</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>

          <select
            aria-label="تصفية حسب القسم"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value as DepartmentId | 'all')}
            className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none sm:w-auto"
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
            className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none sm:w-auto"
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

      {/* VIEW 1: Kanban 2.0 with Drag & Drop + Dependency & Impact Badges */}
      {viewMode === 'kanban' && (
        <div className="space-y-2">
          <p className="text-[11px] text-zinc-500">
            اسحب بطاقة المهمة وأفلتها في أي عمود لتحديث حالتها فوراً، أو اضغط عليها لفتح التفاصيل والمرفقات والمناقشة.
          </p>
          <div className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 lg:grid lg:grid-cols-5 lg:gap-4 lg:overflow-visible">
            {BOARD_COLUMNS.map((colStatus) => {
              const colTasks = filteredTasks.filter((t) => t.status === colStatus);
              const meta = TASK_STATUS_META[colStatus];
              const isDropTarget = dragOverStatus === colStatus;
              return (
                <div
                  key={colStatus}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverStatus(colStatus);
                  }}
                  onDragLeave={() => setDragOverStatus(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDropOnColumn(colStatus);
                  }}
                  className={`flex w-[84vw] max-w-[310px] shrink-0 snap-center flex-col rounded-xl border p-3 transition-colors lg:w-auto lg:max-w-none lg:min-w-0 ${
                    isDropTarget
                      ? 'border-[#FF4D94] bg-[#1A1320]'
                      : 'border-[#23232F] bg-[#121218]'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-[#23232F] pb-3">
                    <span className={`text-xs font-bold ${meta.textClass}`}>{meta.labelAr}</span>
                    <span className="num-ltr text-xs font-semibold text-zinc-400">
                      {colTasks.length}
                    </span>
                  </div>

                  <div className="mt-3 min-h-[120px] space-y-2.5">
                    {colTasks.length === 0 ? (
                      <p className="py-8 text-center text-[11px] text-zinc-600">
                        {isDropTarget ? 'أفلت المهمة هنا' : 'لا توجد مهام'}
                      </p>
                    ) : (
                      colTasks.map((task) => {
                        const countdown = formatDeadlineCountdown(task.deadline, task.status);
                        const prio = TASK_PRIORITY_META[task.priority];
                        const impact = TASK_IMPACT_META[task.impact || 'medium'];
                        const revCount = task.revisionCount || 0;
                        const depNode = impactMap[task.id];
                        const projName = getProjectName(task.projectId);
                        const commentsCount = task.comments?.length || 0;
                        const attachmentsCount = task.attachments?.length || 0;
                        return (
                          <div
                            key={task.id}
                            draggable
                            onDragStart={() => setDraggedTaskId(task.id)}
                            onDragEnd={() => {
                              setDraggedTaskId(null);
                              setDragOverStatus(null);
                            }}
                            onClick={() => openTaskDrawer(task)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openTaskDrawer(task);
                              }
                            }}
                            className={`group block w-full cursor-pointer rounded-lg border bg-[#0B0B0F] p-3.5 text-right transition-colors hover:border-[#FF4D94]/50 ${
                              task.blocked ? 'border-[#EF4444]/60' : 'border-[#23232F]'
                            } ${draggedTaskId === task.id ? 'opacity-50' : ''}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                {task.blocked && (
                                  <p className="mb-1 flex items-center gap-1 text-[10px] font-bold text-[#EF4444]">
                                    <AlertOctagon className="h-3 w-3 shrink-0" />
                                    <span>عائق عاجل</span>
                                  </p>
                                )}
                                {projName && (
                                  <p className="mb-1 truncate text-[10px] font-medium text-zinc-500">
                                    {projName}
                                  </p>
                                )}
                                <p className="line-clamp-2 text-xs font-bold leading-relaxed text-[#F4F4F5]">
                                  {task.title}
                                </p>
                              </div>
                              <GripVertical className="h-3.5 w-3.5 shrink-0 text-zinc-600 group-hover:text-zinc-400" />
                            </div>

                            <p className="mt-1.5 text-[11px] text-zinc-400">
                              {DEPARTMENTS[task.department].shortAr} · {getUserName(task.assigneeId)}
                            </p>

                            {/* Meta strip */}
                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-[#23232F] pt-2 text-[10px]">
                              <div className="flex items-center gap-1.5">
                                <span className={prio.textClass}>{prio.labelAr}</span>
                                <span className={`rounded border px-1.5 py-0.5 font-semibold ${impact.badgeClass}`}>
                                  {impact.labelAr}
                                </span>
                              </div>
                              <span
                                className={
                                  countdown.isLate ? 'font-semibold text-[#EF4444]' : 'text-zinc-500'
                                }
                              >
                                {countdown.text}
                              </span>
                            </div>

                            {/* Secondary indicators: dependencies, comments, attachments */}
                            {(depNode?.impacts.length || commentsCount > 0 || attachmentsCount > 0) ? (
                              <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                                {depNode && depNode.impacts.length > 0 && (
                                  <span
                                    className={`inline-flex items-center gap-1 font-semibold ${
                                      depNode.cascadeRiskLevel !== 'none'
                                        ? 'text-[#EF4444]'
                                        : 'text-zinc-400'
                                    }`}
                                  >
                                    <GitBranch className="h-3 w-3" />
                                    تؤثر على {depNode.impacts.length}
                                  </span>
                                )}
                                {commentsCount > 0 && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <MessageSquare className="h-3 w-3" />
                                    <span className="num-ltr">{commentsCount}</span>
                                  </span>
                                )}
                                {attachmentsCount > 0 && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <Paperclip className="h-3 w-3" />
                                    <span className="num-ltr">{attachmentsCount}</span>
                                  </span>
                                )}
                              </div>
                            ) : null}

                            {revCount >= 2 && (
                              <p className="mt-1.5 text-[10px] font-semibold text-[#F59E0B]">
                                تعديلات متكررة (<span className="num-ltr">{revCount}</span>)
                              </p>
                            )}
                            {task.review && (
                              <p className="num-ltr mt-1.5 text-[10px] font-semibold text-[#FF4D94]">
                                ★ {task.review.rating}/5
                              </p>
                            )}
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
      )}

      {/* VIEW 2: List View */}
      {viewMode === 'list' && (
        <div className="overflow-x-auto rounded-xl border border-[#23232F] bg-[#121218]">
          <table className="w-full min-w-[900px] text-right text-xs">
            <thead>
              <tr className="border-b border-[#23232F] text-zinc-400">
                <th className="px-4 py-3 font-semibold">المهمة / المشروع</th>
                <th className="px-4 py-3 font-semibold">المسار / العضو</th>
                <th className="px-4 py-3 font-semibold">الحالة</th>
                <th className="px-4 py-3 font-semibold">الأثر / الساعات</th>
                <th className="px-4 py-3 font-semibold">الموعد النهائي</th>
                <th className="px-4 py-3 font-semibold">التقييم</th>
                <th className="px-4 py-3 font-semibold">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#23232F]">
              {filteredTasks.map((task) => {
                const stMeta = TASK_STATUS_META[task.status];
                const countdown = formatDeadlineCountdown(task.deadline, task.status);
                const impact = TASK_IMPACT_META[task.impact || 'medium'];
                const assignee = getUserById(task.assigneeId);
                const needsEscalation = task.blocked || isTaskOverdue(task);
                return (
                  <tr key={task.id} className="hover:bg-[#181822]">
                    <td className="max-w-xs px-4 py-3.5 font-semibold text-[#F4F4F5]">
                      <div className="flex items-center gap-1.5">
                        {task.blocked && (
                          <AlertOctagon className="h-3.5 w-3.5 shrink-0 text-[#EF4444]" />
                        )}
                        <p className="truncate">{task.title}</p>
                      </div>
                      {getProjectName(task.projectId) && (
                        <span className="mt-0.5 block text-[10px] font-normal text-zinc-500">
                          {getProjectName(task.projectId)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-zinc-300">
                      {DEPARTMENTS[task.department].shortAr} · {assignee?.fullName || 'غير مُسند'}
                    </td>
                    <td className={`px-4 py-3.5 font-semibold ${stMeta.textClass}`}>
                      {task.blocked ? 'محظورة (Blocked)' : stMeta.labelAr}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${impact.badgeClass}`}>
                        {impact.labelAr}
                      </span>
                      <span className="num-ltr block text-[10px] text-zinc-500">
                        تقدير {task.estimatedHours}h
                        {task.actualHours !== undefined ? ` / فعلي ${task.actualHours}h` : ''}
                      </span>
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
                          التفاصيل والمراجعة
                        </button>
                        {needsEscalation && assignee?.profile?.phone && (
                          <a
                            href={buildWhatsAppEscalationUrl(
                              assignee.profile.phone,
                              `متابعة عاجلة لمهمة "${task.title}" (الموعد ${task.deadline}) — TEAM OS`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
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

      {/* VIEW 3: Gantt / Weekly Timeline with Dependencies */}
      {viewMode === 'timeline' && (
        <section className="space-y-4 rounded-xl border border-[#23232F] bg-[#121218] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232F] pb-4">
            <div>
              <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                جدول جانت واعتمادية المسارات (Gantt & Dependencies)
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                يعرض توقيتات المهام والروابط بين الأقسام مع تحذيرات فورية لأي تأخير يضغط على مهام لاحقة.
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
                            const widthPct = ((endCol - startCol + 1) / timelineDays.length) * 100;
                            const depNode = impactMap[task.id];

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
                              <div key={task.id} className="space-y-1">
                                <div className="relative h-10 w-full rounded-md bg-[#0B0B0F]/70">
                                  <button
                                    type="button"
                                    onClick={() => openTaskDrawer(task)}
                                    style={{
                                      right: `${leftPct}%`,
                                      width: `${Math.max(20, widthPct)}%`,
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
                                {depNode && (depNode.dependsOn.length > 0 || depNode.impacts.length > 0) && (
                                  <p className="flex items-center gap-2 text-[10px] text-zinc-400">
                                    <GitBranch className="h-3 w-3 text-[#FF4D94]" />
                                    {depNode.dependsOn.length > 0 && (
                                      <span>تعتمد على {depNode.dependsOn.length} مهمة سابقة</span>
                                    )}
                                    {depNode.impacts.length > 0 && (
                                      <span
                                        className={
                                          depNode.cascadeRiskLevel !== 'none'
                                            ? 'font-bold text-[#EF4444]'
                                            : ''
                                        }
                                      >
                                        • تؤثر على {depNode.impacts.length} مهام لاحقة
                                      </span>
                                    )}
                                  </p>
                                )}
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

      {/* VIEW 4: Workload Capacity Planner */}
      {viewMode === 'workload' && (
        <section className="space-y-4 rounded-xl border border-[#23232F] bg-[#121218] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#23232F] pb-3.5">
            <div>
              <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                تخطيط أحمال الفريق والسعة الأسبوعية (Workload Planner)
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                قارن الساعات المقدّرة المفتوحة بالسعة الأسبوعية لكل عضو وأعد إسناد المهام بنقرة واحدة عند الحاجة.
              </p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {workload.rows.map((row) => {
              const memberOpenTasks = db.tasks.filter(
                (t) => t.assigneeId === row.userId && t.status !== 'completed'
              );
              const barColor =
                row.loadLevel === 'overloaded'
                  ? 'bg-[#EF4444]'
                  : row.loadLevel === 'busy'
                  ? 'bg-[#F59E0B]'
                  : 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00]';

              return (
                <div
                  key={row.userId}
                  className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#F4F4F5]">{row.fullName}</p>
                      <p className="text-[11px] text-zinc-400">{row.departmentShortAr}</p>
                    </div>
                    <div className="text-left">
                      <span className="num-ltr text-xs font-extrabold text-[#FF4D94]">
                        {row.estimatedWeeklyHours}h / {row.weeklyCapacityHours}h
                      </span>
                      <span className="block text-[10px] text-zinc-500">
                        إشغال <span className="num-ltr">{row.capacityPercent}%</span>
                      </span>
                    </div>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#23232F]">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${Math.min(100, Math.max(6, row.capacityPercent))}%` }}
                    />
                  </div>

                  <div className="space-y-1.5 pt-1">
                    {memberOpenTasks.length === 0 ? (
                      <p className="text-[11px] text-zinc-500">متاح لاستلام مهام جديدة.</p>
                    ) : (
                      memberOpenTasks.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#23232F] bg-[#121218] px-3 py-2 text-[11px]"
                        >
                          <button
                            type="button"
                            onClick={() => openTaskDrawer(t)}
                            className="min-w-0 flex-1 truncate text-right font-semibold text-zinc-200 hover:text-[#FF4D94]"
                          >
                            {t.title}
                          </button>
                          <span className="num-ltr shrink-0 text-zinc-400">{t.estimatedHours}h</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* VIEW 5: Portfolio / Active Projects View */}
      {viewMode === 'portfolio' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#23232F] bg-[#121218] p-4">
            <div>
              <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                محفظة المشاريع والمسارات النشطة (Project Portfolio)
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                اجمع المهام المترابطة تحت مشروع واحد وتابع نسبة إنجازه الحقيقية وتواريخ الإطلاق.
              </p>
            </div>
            {(isAdmin || isTeamLead) && (
              <button
                type="button"
                onClick={() => setShowProjectModal(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3.5 text-xs font-bold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>مشروع جديد</span>
              </button>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {projects.map((proj) => {
              const projTasks = db.tasks.filter((t) => t.projectId === proj.id);
              const done = projTasks.filter((t) => t.status === 'completed').length;
              const blocked = projTasks.filter((t) => t.blocked).length;
              const pct = projTasks.length > 0 ? Math.round((done / projTasks.length) * 100) : 0;
              const owner = getUserName(proj.ownerId);

              return (
                <div
                  key={proj.id}
                  className="flex flex-col justify-between rounded-xl border border-[#23232F] bg-[#121218] p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-display text-sm font-bold text-[#F4F4F5]">{proj.title}</h4>
                      <select
                        aria-label={`حالة مشروع ${proj.title}`}
                        value={proj.status}
                        onChange={(e) =>
                          updateProjectStatus(proj.id, e.target.value as ProjectTrack['status'])
                        }
                        className="rounded-md border border-[#23232F] bg-[#0B0B0F] px-2 py-1 text-[10px] font-semibold text-zinc-200"
                      >
                        <option value="active">نشط</option>
                        <option value="at_risk">في خطر</option>
                        <option value="completed">مكتمل</option>
                        <option value="planned">مخطط</option>
                      </select>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{proj.description}</p>

                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-400">
                          الإنجاز (<span className="num-ltr">{done}/{projTasks.length}</span>)
                        </span>
                        <span className="num-ltr font-extrabold text-[#FF4D94]">{pct}%</span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#23232F]">
                        <div
                          className="h-full rounded-full bg-gradient-to-l from-[#E11D84] to-[#FF6B00]"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#23232F] pt-3 text-[11px] text-zinc-400">
                    <div>
                      <span>المالك: {owner}</span>
                      <span className="num-ltr block text-[10px] text-zinc-500">
                        الهدف: {proj.targetDate} {blocked > 0 ? `· ⛔ ${blocked} عائق` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setProjectFilter(proj.id);
                        setViewMode('kanban');
                      }}
                      className="rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 py-1.5 text-[11px] font-semibold text-[#FF4D94] hover:border-[#FF4D94]"
                    >
                      عرض المهام
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ENRICHED Task Inspection & Review Slide-Over Drawer */}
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
              className="flex h-full w-full max-w-2xl flex-col overflow-y-auto border-r border-[#23232F] bg-[#121218] p-4 pb-10 sm:p-6"
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#23232F] pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#FF4D94]">
                    {DEPARTMENTS[selectedTask.department].nameAr}
                    {getProjectName(selectedTask.projectId)
                      ? ` · ${getProjectName(selectedTask.projectId)}`
                      : ''}
                  </p>
                  <h3 className="mt-1 font-display text-lg font-bold text-[#F4F4F5]">
                    {selectedTask.title}
                  </h3>
                  <p className="mt-1 text-xs text-zinc-400">
                    المسؤول: {getUserName(selectedTask.assigneeId)} · التقدير:{' '}
                    <span className="num-ltr">{selectedTask.estimatedHours}h</span>
                    {selectedTask.actualHours !== undefined && (
                      <>
                        {' · الفعلي: '}
                        <span className="num-ltr text-zinc-200">{selectedTask.actualHours}h</span>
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

              {/* Cascade Dependency Warning Banner */}
              {selectedImpact && selectedImpact.cascadeWarningAr && (
                <div className="mt-4 rounded-xl border border-[#F59E0B]/50 bg-[#1A140A] p-3 text-xs text-[#FCD34D]">
                  <p className="flex items-center gap-1.5 font-bold">
                    <GitBranch className="h-4 w-4 shrink-0" />
                    <span>تنبيه تأثير الاعتماديات (Cascade Impact)</span>
                  </p>
                  <p className="mt-1 text-zinc-200">{selectedImpact.cascadeWarningAr}</p>
                </div>
              )}

              {/* Blocker Alert Banner */}
              {selectedTask.blocked && (
                <div className="mt-4 rounded-xl border border-[#EF4444]/50 bg-[#180C0D] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#FCA5A5]">
                      <AlertOctagon className="h-4 w-4 text-[#EF4444]" />
                      مهمة محظورة بعائق عاجل (Blocked)
                    </span>
                    <div className="flex items-center gap-1.5">
                      {getUserById(selectedTask.assigneeId)?.profile?.phone && (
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
                      )}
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

              <div className="mt-5 space-y-5 text-xs">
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

                {/* Operational Controls Grid: Status, Deadline, Assignee, Impact, Actual Hours, Delay Reason */}
                <div className="grid gap-3 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4 sm:grid-cols-2">
                  <div>
                    <label className="block font-semibold text-zinc-400">الحالة</label>
                    <select
                      value={selectedTask.status}
                      onChange={(e) =>
                        updateTaskStatus(selectedTask.id, e.target.value as TaskStatus)
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs text-[#F4F4F5]"
                    >
                      {BOARD_COLUMNS.map((st) => (
                        <option key={st} value={st}>
                          {TASK_STATUS_META[st].labelAr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="flex items-center gap-1 font-semibold text-zinc-400">
                      <Calendar className="h-3.5 w-3.5 text-[#FF4D94]" />
                      <span>الموعد النهائي</span>
                    </label>
                    <input
                      type="date"
                      dir="ltr"
                      value={selectedTask.deadline}
                      onChange={(e) => updateTaskDeadline(selectedTask.id, e.target.value)}
                      className="num-ltr mt-1 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs text-[#F4F4F5]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-zinc-400">إعادة الإسناد</label>
                    <select
                      value={selectedTask.assigneeId || ''}
                      onChange={(e) => reassignTask(selectedTask.id, e.target.value || null)}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs text-[#F4F4F5]"
                    >
                      <option value="">غير مُسند</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.fullName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-zinc-400">وزن التعقيد والأثر</label>
                    <select
                      value={selectedTask.impact || 'medium'}
                      onChange={(e) =>
                        updateTaskDetails(selectedTask.id, {
                          impact: e.target.value as TaskImpact,
                        })
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs text-[#F4F4F5]"
                    >
                      <option value="small">صغيرة (وزن 1)</option>
                      <option value="medium">متوسطة (وزن 2)</option>
                      <option value="high">عالية الأثر (وزن 3)</option>
                    </select>
                  </div>

                  <div>
                    <label className="flex items-center gap-1 font-semibold text-zinc-400">
                      <Clock className="h-3.5 w-3.5 text-[#FF4D94]" />
                      <span>الساعات الفعلية (مقابل {selectedTask.estimatedHours}h)</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      dir="ltr"
                      value={selectedTask.actualHours ?? ''}
                      placeholder={String(selectedTask.estimatedHours)}
                      onChange={(e) =>
                        updateTaskDetails(selectedTask.id, {
                          actualHours: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                      className="num-ltr mt-1 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs text-[#F4F4F5]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-zinc-400">سبب التأخير (إن وجد)</label>
                    <input
                      type="text"
                      value={selectedTask.delayReason || ''}
                      onChange={(e) =>
                        updateTaskDetails(selectedTask.id, { delayReason: e.target.value })
                      }
                      placeholder="مثال: بانتظار اعتماد ملفات القاعة..."
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs text-[#F4F4F5]"
                    />
                  </div>

                  <label className="sm:col-span-2 flex items-center gap-2 pt-1 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedTask.isFinancialOrVenueDecision)}
                      onChange={(e) =>
                        updateTaskDetails(selectedTask.id, {
                          isFinancialOrVenueDecision: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-[#E11D84]"
                    />
                    <span>قرار مالي أو قاعة يحتاج اعتماد المدير اليوم (يظهر في مركز القيادة)</span>
                  </label>
                </div>

                {/* Dependencies Selector */}
                <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                  <h4 className="flex items-center gap-1.5 font-bold text-[#F4F4F5]">
                    <GitBranch className="h-3.5 w-3.5 text-[#FF4D94]" />
                    <span>الاعتماديات (تعتمد هذه المهمة على:)</span>
                  </h4>
                  <div className="mt-2.5 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                    {db.tasks
                      .filter((t) => t.id !== selectedTask.id)
                      .map((other) => {
                        const active = (selectedTask.dependsOnTaskIds || []).includes(other.id);
                        return (
                          <button
                            key={other.id}
                            type="button"
                            onClick={() => toggleDependency(selectedTask, other.id)}
                            className={`rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors ${
                              active
                                ? 'border-[#FF4D94] bg-[#FF4D94]/15 text-[#FF4D94]'
                                : 'border-[#23232F] bg-[#121218] text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {active ? '✓ ' : '+ '}
                            {other.title.slice(0, 34)}
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Subtasks / Checklist with Inline Add */}
                <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                  <h4 className="flex items-center justify-between font-bold text-[#F4F4F5]">
                    <span className="inline-flex items-center gap-1.5">
                      <ClipboardList className="h-3.5 w-3.5 text-[#FF4D94]" />
                      <span>المهام الفرعية وقائمة التحقق</span>
                    </span>
                    <span className="num-ltr text-[11px] text-zinc-400">
                      {selectedTask.checklist.filter((c) => c.checked).length}/
                      {selectedTask.checklist.length}
                    </span>
                  </h4>
                  <ul className="mt-2.5 space-y-1.5">
                    {selectedTask.checklist.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => toggleChecklistItem(selectedTask.id, item.id)}
                          className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-right hover:bg-[#121218] ${
                            item.checked ? 'text-[#22C55E] line-through' : 'text-zinc-300'
                          }`}
                        >
                          <CheckCircle2
                            className={`h-3.5 w-3.5 shrink-0 ${
                              item.checked ? 'text-[#22C55E]' : 'text-zinc-600'
                            }`}
                          />
                          <span>{item.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <form onSubmit={handleAddSubtask} className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={newSubtaskLabel}
                      onChange={(e) => setNewSubtaskLabel(e.target.value)}
                      placeholder="أضف مهمة فرعية جديدة..."
                      className="min-h-[36px] flex-1 rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs text-[#F4F4F5]"
                    />
                    <button
                      type="submit"
                      className="min-h-[36px] rounded-lg border border-[#23232F] bg-[#121218] px-3 font-semibold text-[#FF4D94] hover:border-[#FF4D94]"
                    >
                      إضافة
                    </button>
                  </form>
                </div>

                {/* Attachments & Proof of Work */}
                <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                  <h4 className="flex items-center gap-1.5 font-bold text-[#F4F4F5]">
                    <Paperclip className="h-3.5 w-3.5 text-[#FF4D94]" />
                    <span>المرفقات وإثبات الإنجاز (Proof of Work)</span>
                  </h4>
                  {(selectedTask.attachments || []).length > 0 && (
                    <ul className="mt-2.5 space-y-1.5">
                      {(selectedTask.attachments || []).map((att) => (
                        <li
                          key={att.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#23232F] bg-[#121218] px-3 py-2"
                        >
                          <a
                            href={att.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-[#FF4D94] hover:underline"
                          >
                            <Link2 className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{att.label}</span>
                          </a>
                          <span className="shrink-0 text-[10px] text-zinc-500">
                            {att.addedBy}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <form onSubmit={handleAddAttachment} className="mt-3 grid gap-2 sm:grid-cols-12">
                    <input
                      type="text"
                      value={newAttLabel}
                      onChange={(e) => setNewAttLabel(e.target.value)}
                      placeholder="اسم المرفق (مثال: ملف Figma)"
                      className="min-h-[36px] rounded-lg border border-[#23232F] bg-[#121218] px-2.5 text-xs text-[#F4F4F5] sm:col-span-4"
                    />
                    <input
                      type="url"
                      dir="ltr"
                      value={newAttUrl}
                      onChange={(e) => setNewAttUrl(e.target.value)}
                      placeholder="https://..."
                      className="min-h-[36px] rounded-lg border border-[#23232F] bg-[#121218] px-2.5 text-xs text-[#F4F4F5] sm:col-span-4"
                    />
                    <select
                      value={newAttType}
                      onChange={(e) =>
                        setNewAttType(e.target.value as 'link' | 'file' | 'image')
                      }
                      className="min-h-[36px] rounded-lg border border-[#23232F] bg-[#121218] px-2 text-xs text-[#F4F4F5] sm:col-span-2"
                    >
                      <option value="link">رابط</option>
                      <option value="file">ملف</option>
                      <option value="image">صورة</option>
                    </select>
                    <button
                      type="submit"
                      className="min-h-[36px] rounded-lg border border-[#23232F] bg-[#121218] px-2 font-semibold text-[#FF4D94] hover:border-[#FF4D94] sm:col-span-2"
                    >
                      إرفاق
                    </button>
                  </form>
                </div>

                {/* Live Task Discussion / Comments */}
                <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                  <h4 className="flex items-center gap-1.5 font-bold text-[#F4F4F5]">
                    <MessageSquare className="h-3.5 w-3.5 text-[#FF4D94]" />
                    <span>المناقشة والتعليقات ({selectedTask.comments?.length || 0})</span>
                  </h4>
                  <div className="mt-2.5 max-h-44 space-y-2 overflow-y-auto">
                    {(selectedTask.comments || []).length === 0 ? (
                      <p className="text-[11px] text-zinc-500">لا توجد تعليقات بعد.</p>
                    ) : (
                      (selectedTask.comments || []).map((c) => (
                        <div
                          key={c.id}
                          className="rounded-lg border border-[#23232F] bg-[#121218] p-2.5"
                        >
                          <div className="flex items-center justify-between text-[10px] text-zinc-400">
                            <strong className="text-zinc-200">{c.authorName}</strong>
                            <span className="num-ltr">
                              {new Date(c.createdAt).toLocaleString('en-GB', {
                                month: '2-digit',
                                day: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="mt-1 leading-relaxed text-zinc-200">{c.text}</p>
                        </div>
                      ))
                    )}
                  </div>
                  <form onSubmit={handleAddComment} className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={newCommentBody}
                      onChange={(e) => setNewCommentBody(e.target.value)}
                      placeholder="اكتب تعليقاً أو توجيهاً سريعاً للفريق..."
                      className="min-h-[36px] flex-1 rounded-lg border border-[#23232F] bg-[#121218] px-3 text-xs text-[#F4F4F5]"
                    />
                    <button
                      type="submit"
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3 font-bold text-white"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>إرسال</span>
                    </button>
                  </form>
                </div>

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

                {/* Team Lead Escalation Card */}
                {isTeamLead && (
                  <div className="rounded-xl border border-[#F59E0B]/40 bg-[#1A140A] p-4">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#F59E0B]">
                      <ShieldAlert className="h-4 w-4" />
                      <span>تصعيد المهمة للمدير العام (Escalate to Admin)</span>
                    </div>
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
                    className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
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
                    className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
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

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="nt-project" className="block text-zinc-300">
                    المشروع المرتبط
                  </label>
                  <select
                    id="nt-project"
                    value={newProjectId}
                    onChange={(e) => setNewProjectId(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  >
                    <option value="">بدون مشروع محدد</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="nt-impact" className="block text-zinc-300">
                    وزن الأثر والتعقيد
                  </label>
                  <select
                    id="nt-impact"
                    value={newImpact}
                    onChange={(e) => setNewImpact(e.target.value as TaskImpact)}
                    className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  >
                    <option value="small">صغيرة (وزن 1)</option>
                    <option value="medium">متوسطة (وزن 2)</option>
                    <option value="high">عالية الأثر (وزن 3)</option>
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

      {/* Create New Project Modal */}
      {showProjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#23232F] bg-[#121218] p-6">
            <div className="flex items-center justify-between border-b border-[#23232F] pb-3.5">
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                إضافة مسار مشروع جديد
              </h3>
              <button
                type="button"
                onClick={() => setShowProjectModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateProject} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block text-zinc-300">اسم المشروع *</label>
                <input
                  type="text"
                  required
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="مثال: حملة دفعة الخريف 2026"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                />
              </div>
              <div>
                <label className="block text-zinc-300">الهدف التشغيلي</label>
                <textarea
                  rows={2}
                  value={projGoal}
                  onChange={(e) => setProjGoal(e.target.value)}
                  placeholder="وصف مختصر لأهداف المشروع ومخرجاته..."
                  className="mt-1 w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-2.5 text-xs text-[#F4F4F5]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-300">التاريخ المستهدف</label>
                  <input
                    type="date"
                    dir="ltr"
                    value={projTargetDate}
                    onChange={(e) => setProjTargetDate(e.target.value)}
                    className="num-ltr mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5]"
                  />
                </div>
                <div>
                  <label className="block text-zinc-300">مالك المشروع</label>
                  <select
                    value={projOwnerId}
                    onChange={(e) => setProjOwnerId(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5]"
                  >
                    <option value="">المدير العام</option>
                    {db.users
                      .filter((u) => u.status === 'active')
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#23232F]">
                <button
                  type="button"
                  onClick={() => setShowProjectModal(false)}
                  className="min-h-[38px] rounded-lg border border-[#23232F] px-4 text-zinc-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[38px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 font-bold text-white"
                >
                  إنشاء المشروع
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

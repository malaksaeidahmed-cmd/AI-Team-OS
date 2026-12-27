import type {
  AppNotification,
  AuditLogEntry,
  DepartmentId,
  Task,
  TaskStatus,
  TeamOSDatabase,
  User,
  UserRole,
} from '../types/team';

export interface TaskFilterCriteria {
  search?: string;
  department?: DepartmentId | 'all';
  status?: TaskStatus | 'all';
  assigneeId?: string | 'all';
}

export interface OnboardingInput {
  fullName: string;
  phone: string;
  email: string;
  portfolioUrl: string;
  universityAvailability: string;
  emergencyContact: string;
  newPassword: string;
  confirmPassword: string;
}

export function isTaskOverdue(task: Task, referenceDate: Date = new Date()): boolean {
  if (task.status === 'completed') return false;
  if (!task.deadline) return false;
  const deadlineEnd = new Date(`${task.deadline}T23:59:59`);
  return deadlineEnd.getTime() < referenceDate.getTime();
}

export function isTaskDeliveredOnTime(task: Task): boolean | null {
  if (task.status !== 'completed') return null;
  const finishedAt = task.completedAt || task.submission?.submittedAt || task.updatedAt;
  if (!finishedAt || !task.deadline) return true;
  const deadlineEnd = new Date(`${task.deadline}T23:59:59`);
  return new Date(finishedAt).getTime() <= deadlineEnd.getTime();
}

/**
 * Returns true if the completed task was submitted/completed at least 1 calendar day
 * BEFORE the deadline day (counts toward Early Delivery Initiative bonus & Early Bird badge).
 */
export function isTaskDeliveredEarly(task: Task): boolean {
  if (task.status !== 'completed' || !task.deadline) return false;
  const finishedAt = task.submission?.submittedAt || task.completedAt || task.updatedAt;
  if (!finishedAt) return false;
  const deadlineStart = new Date(`${task.deadline}T00:00:00`);
  return new Date(finishedAt).getTime() < deadlineStart.getTime();
}

/**
 * Builds a clean wa.me escalation URL with normalized international phone digits
 * and a URL-encoded Arabic message.
 */
export function buildWhatsAppEscalationUrl(
  phone: string | undefined,
  message: string
): string {
  const digitsOnly = (phone || '').replace(/\D/g, '');
  let normalized = digitsOnly;
  if (normalized.startsWith('01') && normalized.length === 11) {
    normalized = `2${normalized}`; // Egyptian mobile shorthand -> +20
  }
  const encodedMsg = encodeURIComponent(message.trim());
  if (normalized.length >= 10) {
    return `https://wa.me/${normalized}?text=${encodedMsg}`;
  }
  return `https://wa.me/?text=${encodedMsg}`;
}

export function generateInternCode(existingCount: number): string {
  const num = String(existingCount + 1).padStart(2, '0');
  return `IS-OS-26${num}`;
}

export function getDaysRemaining(deadline: string, referenceDate: Date = new Date()): number {
  const startOfToday = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const target = new Date(`${deadline}T00:00:00`);
  const diffMs = target.getTime() - startOfToday.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function formatDeadlineCountdown(
  deadline: string,
  status: TaskStatus,
  referenceDate: Date = new Date()
): { text: string; isLate: boolean; isUrgent: boolean } {
  if (status === 'completed') {
    return { text: `مكتملة · ${deadline}`, isLate: false, isUrgent: false };
  }
  const days = getDaysRemaining(deadline, referenceDate);
  if (days < 0) {
    return { text: `متأخرة ${Math.abs(days)} يوم`, isLate: true, isUrgent: true };
  }
  if (days === 0) {
    return { text: 'التسليم اليوم', isLate: false, isUrgent: true };
  }
  if (days === 1) {
    return { text: 'متبقي يوم واحد', isLate: false, isUrgent: true };
  }
  return { text: `متبقي ${days} أيام`, isLate: false, isUrgent: false };
}

export function filterTasks(tasks: Task[], criteria: TaskFilterCriteria): Task[] {
  const query = (criteria.search || '').trim().toLowerCase();
  return tasks.filter((task) => {
    if (criteria.department && criteria.department !== 'all' && task.department !== criteria.department) {
      return false;
    }
    if (criteria.status && criteria.status !== 'all' && task.status !== criteria.status) {
      return false;
    }
    if (criteria.assigneeId && criteria.assigneeId !== 'all' && task.assigneeId !== criteria.assigneeId) {
      return false;
    }
    if (query) {
      const haystack = `${task.title} ${task.description} ${task.definitionOfDone}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

export function validateOnboardingStep(
  step: 1 | 2 | 3,
  data: OnboardingInput
): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  if (step === 1) {
    if (!data.fullName.trim() || data.fullName.trim().length < 3) {
      errors.fullName = 'يرجى كتابة الاسم الكامل (3 أحرف على الأقل).';
    }
    const cleanPhone = data.phone.replace(/[\s\-()]/g, '');
    if (!cleanPhone || !/^\+?\d{10,15}$/.test(cleanPhone)) {
      errors.phone = 'أدخل رقم موبايل أو واتساب صحيح (10 إلى 15 رقم).';
    }
    const email = data.email.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = 'أدخل بريد إلكتروني صحيح.';
    }
  }

  if (step === 2) {
    if (!data.universityAvailability.trim() || data.universityAvailability.trim().length < 5) {
      errors.universityAvailability = 'اذكر جامعتك أو أوقات التفرغ الأسبوعية بوضوح.';
    }
    if (!data.emergencyContact.trim() || data.emergencyContact.trim().length < 6) {
      errors.emergencyContact = 'أدخل اسم ورقم جهة اتصال للطوارئ.';
    }
    if (data.portfolioUrl.trim()) {
      const url = data.portfolioUrl.trim();
      if (!/^https?:\/\/.+\..+/.test(url)) {
        errors.portfolioUrl = 'الرابط يجب أن يبدأ بـ https:// أو http://';
      }
    }
  }

  if (step === 3) {
    if (!data.newPassword || data.newPassword.length < 6) {
      errors.newPassword = 'كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف.';
    }
    if (data.newPassword !== data.confirmPassword) {
      errors.confirmPassword = 'كلمتا المرور غير متطابقتين.';
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function parseDatabaseBackup(
  rawJson: string
): { ok: true; data: TeamOSDatabase } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson) as Partial<TeamOSDatabase>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'الملف لا يحتوي على كائن JSON صالح.' };
    }
    if (!Array.isArray(parsed.users) || !Array.isArray(parsed.tasks)) {
      return { ok: false, error: 'بنية قاعدة البيانات ناقصة: users أو tasks غير موجودة.' };
    }
    const hasAdmin = parsed.users.some((u) => u && u.role === 'admin');
    if (!hasAdmin) {
      return { ok: false, error: 'ملف النسخة الاحتياطية يجب أن يحتوي على حساب مدير واحد على الأقل.' };
    }
    return {
      ok: true,
      data: {
        version: typeof parsed.version === 'number' ? parsed.version : 2,
        users: parsed.users.map((u, idx) => ({
          ...u,
          internCode: u.internCode || generateInternCode(idx),
        })),
        tasks: parsed.tasks.map((t) => ({
          ...t,
          revisionCount: typeof t.revisionCount === 'number' ? t.revisionCount : t.status === 'needs_revision' ? 1 : 0,
        })),
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        meetings: Array.isArray(parsed.meetings) ? parsed.meetings : [],
        events: Array.isArray(parsed.events) ? parsed.events : [],
        activeEventId: parsed.activeEventId ?? (Array.isArray(parsed.events) && parsed.events[0] ? parsed.events[0].id : null),
        tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
        checkIns: Array.isArray(parsed.checkIns) ? parsed.checkIns : [],
        sopTemplates: Array.isArray(parsed.sopTemplates) ? parsed.sopTemplates : [],
        eventChecklist: Array.isArray(parsed.eventChecklist) ? parsed.eventChecklist : [],
        eventOps: parsed.eventOps || {
          eventId: '',
          eventTitle: '',
          eventDate: new Date().toISOString().slice(0, 10),
          venueName: '',
          runOfShow: [],
          attendanceLogs: [],
          zones: [],
          hospitality: [],
          incidents: [],
        },
        escalationLogs: Array.isArray(parsed.escalationLogs) ? parsed.escalationLogs : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        morningBrief: parsed.morningBrief,
        announcement: parsed.announcement || {
          id: 'ann-1',
          message: '',
          linkUrl: '',
          linkLabel: '',
          isActive: false,
          updatedAt: new Date().toISOString(),
        },
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        activities: Array.isArray(parsed.activities) ? parsed.activities : [],
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        settings: parsed.settings || {
          webhookUrl: '',
          diplomaBatchName: 'TEAM OS — غرفة عمليات إسلام سعيد',
        },
      },
    };
  } catch {
    return { ok: false, error: 'تعذّر قراءة ملف JSON. تأكد من سلامة التنسيق.' };
  }
}

export interface DeleteMemberOptions {
  targetUserId: string;
  actorUserId: string;
  actorName: string;
  actorRole: UserRole;
  taskHandling: 'reassign' | 'delete_incomplete';
  reassignToUserId: string | null;
  now?: string;
}

export type DeleteMemberResult =
  | {
      ok: true;
      nextDb: TeamOSDatabase;
      deletedUser: User;
      affectedIncompleteCount: number;
      completedPreservedCount: number;
      reassignTargetName: string | null;
    }
  | { ok: false; error: string };

/**
 * Pure, deterministic state transition for permanently deleting a team member.
 * - Blocks non-admins, self-deletion, and deleting any admin account.
 * - Preserves completed task history intact.
 * - Either reassigns incomplete tasks (to another user or unassigned) or deletes them.
 * - Appends an immutable audit log entry and cleans orphan notifications/check-ins.
 */
export function applyMemberDeletion(
  db: TeamOSDatabase,
  options: DeleteMemberOptions
): DeleteMemberResult {
  if (options.actorRole !== 'admin') {
    return { ok: false, error: 'صلاحية حذف الأعضاء متاحة للمدير العام فقط.' };
  }

  const targetUser = db.users.find((u) => u.id === options.targetUserId);
  if (!targetUser) {
    return { ok: false, error: 'لم يتم العثور على العضو المطلوب حذفه.' };
  }

  if (targetUser.id === options.actorUserId || targetUser.role === 'admin') {
    return { ok: false, error: 'لا يمكن حذف حساب المدير العام النشط.' };
  }

  const now = options.now || new Date().toISOString();
  const memberTasks = db.tasks.filter((t) => t.assigneeId === targetUser.id);
  const incompleteTasks = memberTasks.filter((t) => t.status !== 'completed');
  const completedPreservedCount = memberTasks.length - incompleteTasks.length;
  const affectedIncompleteCount = incompleteTasks.length;

  const validReassignTarget =
    options.taskHandling === 'reassign' &&
    options.reassignToUserId &&
    options.reassignToUserId !== targetUser.id
      ? db.users.find((u) => u.id === options.reassignToUserId) || null
      : null;

  let nextTasks: Task[];
  if (options.taskHandling === 'delete_incomplete') {
    nextTasks = db.tasks.filter(
      (t) => !(t.assigneeId === targetUser.id && t.status !== 'completed')
    );
  } else {
    nextTasks = db.tasks.map((t) =>
      t.assigneeId === targetUser.id && t.status !== 'completed'
        ? {
            ...t,
            assigneeId: validReassignTarget ? validReassignTarget.id : null,
            updatedAt: now,
          }
        : t
    );
  }

  const taskSummaryDetails =
    options.taskHandling === 'delete_incomplete'
      ? `تم حذف ${affectedIncompleteCount} مهام غير مكتملة والإبقاء على ${completedPreservedCount} مهام مكتملة (deleted user ${targetUser.fullName} (@${targetUser.username}) — incomplete tasks deleted).`
      : validReassignTarget
      ? `تم تحويل ${affectedIncompleteCount} مهام نشطة إلى ${validReassignTarget.fullName} والإبقاء على ${completedPreservedCount} مهام مكتملة (deleted user ${targetUser.fullName} (@${targetUser.username}) — tasks reassigned to ${validReassignTarget.fullName}).`
      : `تم تحويل ${affectedIncompleteCount} مهام نشطة إلى غير مسندة والإبقاء على ${completedPreservedCount} مهام مكتملة (deleted user ${targetUser.fullName} (@${targetUser.username}) — tasks unassigned).`;

  const auditEntry: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    actorId: options.actorUserId,
    actorName: options.actorName,
    actorRole: options.actorRole,
    actionType: 'account_deleted',
    targetLabel: `${targetUser.fullName} (@${targetUser.username})`,
    details: taskSummaryDetails,
  };

  const nextNotifications: AppNotification[] = db.notifications.filter(
    (n) => n.recipientId !== targetUser.id
  );
  if (validReassignTarget && affectedIncompleteCount > 0) {
    nextNotifications.unshift({
      id: `notif-reass-${Date.now()}`,
      recipientId: validReassignTarget.id,
      title: 'مهام محوّلة إليك من الإدارة',
      message: `تم تحويل ${affectedIncompleteCount} مهام نشطة إليك بعد إزالة حساب ${targetUser.fullName}.`,
      type: 'task_assigned',
      read: false,
      createdAt: now,
    });
  }

  const nextDb: TeamOSDatabase = {
    ...db,
    users: db.users.filter((u) => u.id !== targetUser.id),
    tasks: nextTasks,
    checkIns: db.checkIns.filter((c) => c.userId !== targetUser.id),
    notifications: nextNotifications,
    auditLogs: [auditEntry, ...db.auditLogs].slice(0, 150),
    activities: [
      {
        id: `act-del-${Date.now()}`,
        actorName: options.actorName,
        action: 'حذف عضو من الفريق',
        detail: `${targetUser.fullName} (@${targetUser.username})`,
        timestamp: now,
        department: targetUser.department,
      },
      ...db.activities,
    ].slice(0, 40),
  };

  return {
    ok: true,
    nextDb,
    deletedUser: targetUser,
    affectedIncompleteCount,
    completedPreservedCount,
    reassignTargetName: validReassignTarget ? validReassignTarget.fullName : null,
  };
}

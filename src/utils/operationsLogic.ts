import {
  DEPARTMENTS,
  type AppNotification,
  type DepartmentId,
  type DraftTask,
  type EscalationDeliveryLog,
  type EscalationTier,
  type EventAttendanceLog,
  type SOPTemplate,
  type Task,
  type User,
} from '../types/team';
import { buildWhatsAppEscalationUrl, getDaysRemaining, isTaskOverdue } from './taskLogic';

export interface TaskImpactNode {
  taskId: string;
  dependsOn: Task[];
  impacts: Task[];
  hasBlockedUpstream: boolean;
  cascadeRiskLevel: 'none' | 'medium' | 'high';
  cascadeWarningAr?: string;
}

export interface ScheduleConflictWarning {
  id: string;
  severity: 'warning' | 'critical';
  taskId: string;
  taskTitle: string;
  dependencyTaskId?: string;
  dependencyTitle?: string;
  messageAr: string;
}

export interface WorkloadRebalanceSuggestion {
  id: string;
  taskId: string;
  taskTitle: string;
  department: DepartmentId;
  fromUserId: string;
  fromUserName: string;
  fromHours: number;
  toUserId: string;
  toUserName: string;
  toHours: number;
  taskHours: number;
  reasonAr: string;
}

export interface QrCheckInResult {
  ok: boolean;
  duplicate?: boolean;
  error?: string;
  entry?: EventAttendanceLog;
}

export interface SOPRetrievalHit {
  doc: SOPTemplate;
  score: number;
  matchedTerms: string[];
}

export const WEEKLY_MEMBER_CAPACITY_HOURS = 12;

/**
 * Computes direct upstream dependencies and downstream impacted tasks
 * across all tasks, highlighting cascade delay risk.
 */
export function computeTaskImpactMap(
  tasks: Task[],
  referenceDate: Date = new Date()
): Record<string, TaskImpactNode> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const downstreamMap = new Map<string, Task[]>();

  for (const task of tasks) {
    for (const depId of task.dependsOnTaskIds || []) {
      const list = downstreamMap.get(depId) || [];
      list.push(task);
      downstreamMap.set(depId, list);
    }
  }

  const result: Record<string, TaskImpactNode> = {};
  for (const task of tasks) {
    const dependsOn = (task.dependsOnTaskIds || [])
      .map((id) => byId.get(id))
      .filter((t): t is Task => Boolean(t));
    const impacts = downstreamMap.get(task.id) || [];

    const hasBlockedUpstream = dependsOn.some(
      (dep) => dep.status !== 'completed' && (Boolean(dep.blocked) || isTaskOverdue(dep, referenceDate))
    );

    const openImpacts = impacts.filter((t) => t.status !== 'completed');
    const isSelfDelayed = task.status !== 'completed' && (Boolean(task.blocked) || isTaskOverdue(task, referenceDate));

    let cascadeRiskLevel: TaskImpactNode['cascadeRiskLevel'] = 'none';
    let cascadeWarningAr: string | undefined;

    if (isSelfDelayed && openImpacts.length > 0) {
      cascadeRiskLevel = 'high';
      cascadeWarningAr = `تأخر هذه المهمة يؤثر مباشرة على ${openImpacts.length} مهام لاحقة (${openImpacts
        .map((t) => t.title)
        .slice(0, 2)
        .join('، ')}).`;
    } else if (hasBlockedUpstream && task.status !== 'completed') {
      cascadeRiskLevel = 'medium';
      const firstDep = dependsOn.find(
        (d) => d.status !== 'completed' && (Boolean(d.blocked) || isTaskOverdue(d, referenceDate))
      );
      cascadeWarningAr = `تعتمد على مهمة متأخرة أو محظورة: «${firstDep?.title || ''}».`;
    }

    result[task.id] = {
      taskId: task.id,
      dependsOn,
      impacts,
      hasBlockedUpstream,
      cascadeRiskLevel,
      cascadeWarningAr,
    };
  }

  return result;
}

/**
 * Detects deadline inversion conflicts (downstream due before upstream) and same-day overload conflicts.
 */
export function detectScheduleConflicts(
  tasks: Array<Pick<Task, 'id' | 'title' | 'deadline' | 'assigneeId' | 'status' | 'dependsOnTaskIds'>>,
  users: User[] = []
): ScheduleConflictWarning[] {
  const warnings: ScheduleConflictWarning[] = [];
  const byId = new Map(tasks.map((t) => [t.id, t]));

  for (const task of tasks) {
    if (task.status === 'completed') continue;
    for (const depId of task.dependsOnTaskIds || []) {
      const dep = byId.get(depId);
      if (!dep || dep.status === 'completed') continue;
      if (dep.deadline && task.deadline && dep.deadline > task.deadline) {
        warnings.push({
          id: `conf-dep-${task.id}-${dep.id}`,
          severity: 'critical',
          taskId: task.id,
          taskTitle: task.title,
          dependencyTaskId: dep.id,
          dependencyTitle: dep.title,
          messageAr: `تعارض مواعيد: «${task.title}» موعدها (${task.deadline}) قبل المهمة السابقة «${dep.title}» (${dep.deadline}).`,
        });
      }
    }
  }

  // Same-day assignee overload (2+ urgent/open tasks due on the exact same day)
  const byAssigneeDate = new Map<string, Array<Pick<Task, 'id' | 'title' | 'deadline' | 'assigneeId'>>>();
  for (const task of tasks) {
    if (task.status === 'completed' || !task.assigneeId || !task.deadline) continue;
    const key = `${task.assigneeId}:${task.deadline}`;
    const list = byAssigneeDate.get(key) || [];
    list.push(task);
    byAssigneeDate.set(key, list);
  }

  for (const [key, group] of byAssigneeDate.entries()) {
    if (group.length >= 2) {
      const [userId, date] = key.split(':');
      const user = users.find((u) => u.id === userId);
      warnings.push({
        id: `conf-load-${key}`,
        severity: 'warning',
        taskId: group[0].id,
        taskTitle: group[0].title,
        messageAr: `تكدّس مواعيد لـ ${user?.fullName || 'عضو الفريق'}: ${group.length} مهام مفتوحة تستحق في نفس اليوم (${date}).`,
      });
    }
  }

  return warnings;
}

/**
 * Produces approval-gated workload reassignment suggestions from overloaded members
 * to lighter-loaded active team members (never auto-executes).
 */
export function suggestWorkloadRebalances(
  users: User[],
  tasks: Task[],
  referenceDate: Date = new Date()
): WorkloadRebalanceSuggestion[] {
  const activeMembers = users.filter(
    (u) => (u.role === 'employee' || u.role === 'team_lead') && u.status === 'active'
  );
  if (activeMembers.length < 2) return [];

  const hoursByUser = new Map<string, number>();
  const openTasksByUser = new Map<string, Task[]>();

  for (const member of activeMembers) {
    const open = tasks.filter((t) => t.assigneeId === member.id && t.status !== 'completed');
    const hrs = Number(open.reduce((s, t) => s + (t.estimatedHours || 0), 0).toFixed(1));
    hoursByUser.set(member.id, hrs);
    openTasksByUser.set(member.id, open);
  }

  const overloaded = activeMembers.filter((m) => {
    const hrs = hoursByUser.get(m.id) || 0;
    const open = openTasksByUser.get(m.id) || [];
    const hasRisk = open.some((t) => isTaskOverdue(t, referenceDate) || Boolean(t.blocked));
    return hrs >= 9 || (hrs >= 6 && hasRisk);
  });

  const suggestions: WorkloadRebalanceSuggestion[] = [];

  for (const heavy of overloaded) {
    const heavyHours = hoursByUser.get(heavy.id) || 0;
    const movableTasks = (openTasksByUser.get(heavy.id) || [])
      .filter((t) => t.status === 'todo' || t.status === 'in_progress')
      .sort((a, b) => (b.estimatedHours || 0) - (a.estimatedHours || 0));

    if (movableTasks.length === 0) continue;

    // Pick lightest available teammate (prefer same department, fallback any light active employee)
    const candidates = activeMembers
      .filter((m) => m.id !== heavy.id)
      .map((m) => ({
        user: m,
        hours: hoursByUser.get(m.id) || 0,
        sameDept: m.department === heavy.department,
      }))
      .filter((c) => c.hours <= WEEKLY_MEMBER_CAPACITY_HOURS - 3)
      .sort((a, b) => {
        if (a.sameDept !== b.sameDept) return a.sameDept ? -1 : 1;
        return a.hours - b.hours;
      });

    const target = candidates[0];
    if (!target) continue;

    const candidateTask = movableTasks[0];
    if (target.hours + (candidateTask.estimatedHours || 0) >= heavyHours) continue;

    suggestions.push({
      id: `rebal-${candidateTask.id}-${target.user.id}`,
      taskId: candidateTask.id,
      taskTitle: candidateTask.title,
      department: candidateTask.department,
      fromUserId: heavy.id,
      fromUserName: heavy.fullName,
      fromHours: heavyHours,
      toUserId: target.user.id,
      toUserName: target.user.fullName,
      toHours: target.hours,
      taskHours: candidateTask.estimatedHours || 2,
      reasonAr: `${heavy.fullName} محمّل بـ ${heavyHours} ساعة مفتوحة مقابل ${target.hours} ساعة فقط لدى ${target.user.fullName} — نقل المهمة يقلل خطر التأخير.`,
    });
  }

  return suggestions.slice(0, 5);
}

/**
 * Predicts deadline delay risk for open tasks based on remaining days, blocked state,
 * upstream dependency risk, and assignee workload.
 */
export function assessTaskDelayRisk(
  task: Task,
  allTasks: Task[],
  users: User[],
  referenceDate: Date = new Date()
): { level: 'low' | 'medium' | 'high'; score: number; reasonsAr: string[] } {
  if (task.status === 'completed') {
    return { level: 'low', score: 0, reasonsAr: [] };
  }

  let score = 0;
  const reasonsAr: string[] = [];
  const days = getDaysRemaining(task.deadline, referenceDate);

  if (days < 0) {
    score += 55;
    reasonsAr.push(`متأخرة بالفعل بـ ${Math.abs(days)} يوم`);
  } else if (days === 0) {
    score += 35;
    reasonsAr.push('موعد التسليم اليوم');
  } else if (days === 1 && task.status === 'todo') {
    score += 30;
    reasonsAr.push('تستحق غداً ولم يبدأ التنفيذ بعد');
  }

  if (task.blocked) {
    score += 40;
    reasonsAr.push('مبلّغ عنها كعائق (Blocked)');
  }

  if ((task.revisionCount || 0) >= 2) {
    score += 20;
    reasonsAr.push(`تكرر طلب التعديل (${task.revisionCount} مرات)`);
  }

  const impactMap = computeTaskImpactMap(allTasks, referenceDate);
  if (impactMap[task.id]?.hasBlockedUpstream) {
    score += 25;
    reasonsAr.push('تعتمد على مهمة سابقة متأخرة أو محظورة');
  }

  if (task.assigneeId) {
    const assigneeOpenHours = allTasks
      .filter((t) => t.assigneeId === task.assigneeId && t.status !== 'completed')
      .reduce((s, t) => s + (t.estimatedHours || 0), 0);
    if (assigneeOpenHours >= WEEKLY_MEMBER_CAPACITY_HOURS) {
      score += 20;
      const member = users.find((u) => u.id === task.assigneeId);
      reasonsAr.push(`ضغط ساعات مرتفع على ${member?.fullName || 'المكلّف'} (${assigneeOpenHours}س)`);
    }
  }

  const clamped = Math.min(100, score);
  const level: 'low' | 'medium' | 'high' =
    clamped >= 55 ? 'high' : clamped >= 30 ? 'medium' : 'low';
  return { level, score: clamped, reasonsAr };
}

/**
 * Pure QR Attendance check-in handler that strictly prevents duplicate check-ins
 * for the same QR code in the same event and records exact timestamps + offline flag.
 */
export function recordQrAttendanceCheckIn(
  existingLogs: EventAttendanceLog[],
  payload: {
    eventId: string;
    qrCode: string;
    attendeeName: string;
    attendeeRole: 'staff' | 'trainee';
    checkedInBy: string;
    isOnline: boolean;
    nowIso?: string;
  }
): QrCheckInResult {
  const cleanCode = payload.qrCode.trim().toUpperCase();
  if (!cleanCode || cleanCode.length < 3) {
    return { ok: false, error: 'يرجى إدخال أو مسح كود QR صحيح (3 أحرف على الأقل).' };
  }

  const cleanName = payload.attendeeName.trim();
  if (!cleanName) {
    return { ok: false, error: 'يرجى إدخال اسم الحاضر قبل تأكيد التسجيل.' };
  }

  const duplicate = existingLogs.find(
    (log) =>
      log.eventId === payload.eventId &&
      log.qrCode.trim().toUpperCase() === cleanCode
  );
  if (duplicate) {
    return {
      ok: false,
      duplicate: true,
      error: `تم تسجيل حضور الكود (${cleanCode}) مسبقاً باسم ${duplicate.attendeeName} في ${new Date(
        duplicate.checkedInAt
      ).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}.`,
    };
  }

  const now = payload.nowIso || new Date().toISOString();
  const entry: EventAttendanceLog = {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    eventId: payload.eventId,
    qrCode: cleanCode,
    attendeeName: cleanName,
    attendeeRole: payload.attendeeRole,
    checkedInAt: now,
    recordedOffline: !payload.isOnline,
    syncedAt: payload.isOnline ? now : undefined,
    checkedInBy: payload.checkedInBy,
  };

  return { ok: true, entry };
}

export const ESCALATION_TIER_META: Record<
  EscalationTier,
  { labelAr: string; badgeClass: string; order: number }
> = {
  pre_deadline: {
    labelAr: 'تذكير قبل الموعد',
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    order: 1,
  },
  at_deadline: {
    labelAr: 'تنبيه الموعد النهائي للمسؤول',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    order: 2,
  },
  team_lead_30m: {
    labelAr: 'تصعيد لقائد الفريق (+30 دقيقة تأخير)',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
    order: 3,
  },
  admin_critical: {
    labelAr: 'تصعيد إداري عاجل (محظور / حرج)',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    order: 4,
  },
};

/**
 * Evaluates tiered multi-level escalations across open tasks with strict deduplication
 * (never emits duplicate escalation for the same task + tier + day) and verifies WhatsApp
 * wa.me links strictly from the saved `user.profile.phone`.
 */
export function evaluateTieredEscalations(params: {
  tasks: Task[];
  users: User[];
  existingLogs: EscalationDeliveryLog[];
  webhookConfigured: boolean;
  referenceDate?: Date;
}): {
  newLogs: EscalationDeliveryLog[];
  newNotifications: AppNotification[];
} {
  const now = params.referenceDate || new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const nowIso = now.toISOString();

  const existingKeys = new Set(params.existingLogs.map((l) => l.dedupeKey));
  const adminUser = params.users.find((u) => u.role === 'admin' && u.status === 'active');
  const teamLeadUser = params.users.find((u) => u.role === 'team_lead' && u.status === 'active');

  const newLogs: EscalationDeliveryLog[] = [];
  const newNotifications: AppNotification[] = [];

  const openTasks = params.tasks.filter((t) => t.status !== 'completed');

  for (const task of openTasks) {
    const owner = params.users.find((u) => u.id === task.assigneeId);
    const days = getDaysRemaining(task.deadline, now);
    const overdue = isTaskOverdue(task, now);
    const blocked = Boolean(task.blocked);

    const tiersToEmit: Array<{
      tier: EscalationTier;
      recipient: User | undefined;
      recipientIdFallback: string;
      recipientNameFallback: string;
      reasonAr: string;
      urgent: boolean;
    }> = [];

    // Tier 1: Reminder 1 day before deadline -> Owner
    if (days === 1 && !overdue && !blocked && owner) {
      tiersToEmit.push({
        tier: 'pre_deadline',
        recipient: owner,
        recipientIdFallback: owner.id,
        recipientNameFallback: owner.fullName,
        reasonAr: `تذكير استباقي: موعد تسليم «${task.title}» غداً (${task.deadline}).`,
        urgent: false,
      });
    }

    // Tier 2: At deadline day -> Owner
    if (days === 0 && !overdue && owner) {
      tiersToEmit.push({
        tier: 'at_deadline',
        recipient: owner,
        recipientIdFallback: owner.id,
        recipientNameFallback: owner.fullName,
        reasonAr: `تنبيه الموعد النهائي اليوم لمهمة «${task.title}» — يرجى رفع التسليم قبل نهاية اليوم.`,
        urgent: true,
      });
    }

    // Tier 3: Overdue past deadline (>30 mins late) -> Team Lead
    if (overdue && teamLeadUser) {
      const deadlineEndMs = new Date(`${task.deadline}T23:59:59`).getTime();
      const minutesLate = Math.max(0, Math.round((now.getTime() - deadlineEndMs) / 60000));
      if (minutesLate >= 30) {
        tiersToEmit.push({
          tier: 'team_lead_30m',
          recipient: teamLeadUser,
          recipientIdFallback: teamLeadUser.id,
          recipientNameFallback: teamLeadUser.fullName,
          reasonAr: `تجاوزت مهمة «${task.title}» (${owner?.fullName || 'غير مُسند'}) الموعد النهائي بـ ${Math.max(1, Math.abs(days))} يوم وتحتاج متابعة قائد الفريق.`,
          urgent: true,
        });
      }
    }

    // Tier 4: Blocked or Urgent Overdue -> Admin
    if ((blocked || (overdue && task.priority === 'urgent')) && adminUser) {
      tiersToEmit.push({
        tier: 'admin_critical',
        recipient: adminUser,
        recipientIdFallback: 'admin',
        recipientNameFallback: adminUser.fullName,
        reasonAr: blocked
          ? `تصعيد إداري عاجل: مهمة محظورة «${task.title}» — السبب: ${task.blockerReason || 'تحتاج قرار فوري'}.`
          : `تصعيد إداري عاجل: مهمة عاجلة متأخرة «${task.title}» (موعدها ${task.deadline}).`,
        urgent: true,
      });
    }

    for (const item of tiersToEmit) {
      const dedupeKey = `esc:${task.id}:${item.tier}:${todayIso}`;
      if (existingKeys.has(dedupeKey)) continue;
      existingKeys.add(dedupeKey);

      // Strictly use saved user.profile.phone (never fabricate numbers)
      const savedPhone = item.recipient?.profile?.phone?.trim() || '';
      const hasValidPhone = savedPhone.replace(/\D/g, '').length >= 10;
      const whatsappMessage = `مرحباً ${item.recipient?.fullName || item.recipientNameFallback}، تنبيه تصعيد من TEAM OS بخصوص "${task.title}": ${item.reasonAr}`;
      const whatsappUrl = hasValidPhone
        ? buildWhatsAppEscalationUrl(savedPhone, whatsappMessage)
        : undefined;

      const log: EscalationDeliveryLog = {
        id: `esclog-${Date.now()}-${newLogs.length}-${Math.random().toString(36).slice(2, 5)}`,
        taskId: task.id,
        taskTitle: task.title,
        tier: item.tier,
        dedupeKey,
        recipientId: item.recipient?.id || item.recipientIdFallback,
        recipientName: item.recipient?.fullName || item.recipientNameFallback,
        recipientRole: item.recipient?.role || 'admin',
        channels: {
          inApp: 'sent',
          whatsapp: hasValidPhone ? 'ready' : 'missing_phone',
          emailWebhook: params.webhookConfigured ? 'sent' : 'stubbed',
        },
        whatsappUrl,
        verifiedPhone: hasValidPhone ? savedPhone : undefined,
        reasonAr: item.reasonAr,
        createdAt: nowIso,
      };
      newLogs.push(log);

      newNotifications.push({
        id: `notif-esce-${Date.now()}-${newNotifications.length}-${Math.random().toString(36).slice(2, 5)}`,
        recipientId: item.tier === 'admin_critical' ? 'admin' : log.recipientId,
        title: ESCALATION_TIER_META[item.tier].labelAr,
        message: item.reasonAr,
        type: item.tier === 'pre_deadline' || item.tier === 'at_deadline' ? 'deadline' : 'escalation',
        priority: item.urgent ? 'urgent' : 'normal',
        taskId: task.id,
        route: item.recipient?.role === 'employee' ? '/workspace' : '/admin/board',
        senderName: 'محرك التصعيد الذكي',
        dedupeKey,
        read: false,
        createdAt: nowIso,
      });
    }
  }

  return { newLogs, newNotifications };
}

function normalizeArabicText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[ًٌٍَُِّْ]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ARABIC_STOP_WORDS = new Set([
  'في', 'من', 'علي', 'إلى', 'الى', 'عن', 'مع', 'او', 'أو', 'ما', 'هو', 'هي',
  'كيف', 'ازاي', 'إزاي', 'ايه', 'إيه', 'لو', 'هل', 'هذا', 'هذه', 'التي', 'الذي',
  'بنعمل', 'بنجهز', 'نعمل', 'قبل', 'بعد', 'كل', 'عند', 'عشان', 'علشان',
]);

/**
 * Deterministic Arabic/English keyword retriever for Knowledge Center RAG.
 * Scores stored SOPs, templates, and policies strictly from the workspace database
 * so AI responses are grounded only in real stored documents.
 */
export function retrieveRelevantSOPs(
  query: string,
  docs: SOPTemplate[],
  maxResults = 4
): SOPRetrievalHit[] {
  const normQuery = normalizeArabicText(query);
  if (!normQuery) return [];

  const tokens = normQuery
    .split(' ')
    .filter((t) => t.length >= 2 && !ARABIC_STOP_WORDS.has(t));

  if (tokens.length === 0) {
    return docs.slice(0, maxResults).map((doc) => ({ doc, score: 1, matchedTerms: [] }));
  }

  const hits: SOPRetrievalHit[] = [];

  for (const doc of docs) {
    const deptName = doc.department === 'all' ? 'عام لكل الأقسام' : DEPARTMENTS[doc.department].nameAr;
    const titleNorm = normalizeArabicText(doc.title);
    const bodyNorm = normalizeArabicText(
      `${doc.summary || ''} ${deptName} ${(doc.tags || []).join(' ')} ${doc.items.join(' ')}`
    );

    let score = 0;
    const matchedTerms: string[] = [];

    for (const token of tokens) {
      const root = token.startsWith('ال') && token.length > 4 ? token.slice(2) : token;
      if (titleNorm.includes(token) || (root.length >= 3 && titleNorm.includes(root))) {
        score += 4;
        matchedTerms.push(token);
      } else if (bodyNorm.includes(token) || (root.length >= 3 && bodyNorm.includes(root))) {
        score += 2;
        matchedTerms.push(token);
      }
    }

    if (score > 0) {
      hits.push({ doc, score, matchedTerms: Array.from(new Set(matchedTerms)) });
    }
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, maxResults);
}

/**
 * Auto-detects cross-department pipeline dependencies between newly generated DraftTasks
 * (Content -> Design -> Sales -> Logistics -> Training Assistant).
 */
export function autoLinkDraftDependencies(drafts: DraftTask[]): DraftTask[] {
  const deptOrder: Record<DepartmentId, number> = {
    content: 1,
    design_video: 2,
    sales_community: 3,
    logistics_events: 4,
    training_assistant: 5,
  };

  return drafts.map((draft, idx) => {
    if (draft.dependsOnIndices && draft.dependsOnIndices.length > 0) {
      return draft;
    }
    const order = deptOrder[draft.department];
    if (order <= 1) return draft;
    const upstreamIdx = drafts.findIndex(
      (other, otherIdx) => otherIdx !== idx && deptOrder[other.department] === order - 1
    );
    if (upstreamIdx >= 0) {
      return {
        ...draft,
        dependsOnIndices: [upstreamIdx],
      };
    }
    return draft;
  });
}

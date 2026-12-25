import type {
  AppNotification,
  BroadcastInput,
  NotificationPreferences,
  NotificationType,
  Task,
  User,
  UserRole,
} from '../types/team';

export type NotificationFilterTab = 'all' | 'unread' | 'tasks' | 'urgent';

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  inAppPopups: true,
  osNotifications: true,
  soundEnabled: true,
  vibrationEnabled: true,
  quietHoursEnabled: false,
  quietStart: '23:00',
  quietEnd: '08:00',
  allowUrgentInQuietHours: true,
  categories: {
    tasks: true,
    reviews: true,
    blockers: true,
    deadlines: true,
    broadcasts: true,
  },
};

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * Checks if `now` falls inside the configured quiet hours window.
 * Supports both overnight windows (e.g. 23:00 -> 08:00) and same-day windows (e.g. 13:00 -> 15:00).
 */
export function isWithinQuietHours(now: Date, prefs: NotificationPreferences): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const start = parseTimeToMinutes(prefs.quietStart);
  const end = parseTimeToMinutes(prefs.quietEnd);
  if (start === null || end === null || start === end) return false;

  const current = now.getHours() * 60 + now.getMinutes();
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight range (e.g. 23:00 to 08:00)
  return current >= start || current < end;
}

export function isUrgentNotification(notification: AppNotification): boolean {
  return (
    notification.priority === 'urgent' ||
    notification.type === 'blocked' ||
    notification.type === 'escalation'
  );
}

export function getNotificationCategory(
  type: NotificationType
): keyof NotificationPreferences['categories'] {
  switch (type) {
    case 'task_assigned':
    case 'submission':
      return 'tasks';
    case 'approved':
    case 'revision':
      return 'reviews';
    case 'blocked':
    case 'escalation':
      return 'blockers';
    case 'deadline':
      return 'deadlines';
    case 'broadcast':
    case 'system':
    default:
      return 'broadcasts';
  }
}

export interface AlertDeliveryDecision {
  showInAppPopup: boolean;
  showOsNotification: boolean;
  playSound: boolean;
  vibrate: boolean;
  suppressedByQuietHours: boolean;
}

/**
 * Determines which delivery channels should fire for a new incoming notification.
 */
export function evaluateAlertDelivery(
  notification: AppNotification,
  prefs: NotificationPreferences,
  now: Date = new Date()
): AlertDeliveryDecision {
  const category = getNotificationCategory(notification.type);
  const categoryAllowed = prefs.categories[category] !== false;
  if (!categoryAllowed) {
    return {
      showInAppPopup: false,
      showOsNotification: false,
      playSound: false,
      vibrate: false,
      suppressedByQuietHours: false,
    };
  }

  const urgent = isUrgentNotification(notification);
  const inQuiet = isWithinQuietHours(now, prefs);
  const blockedByQuiet = inQuiet && !(urgent && prefs.allowUrgentInQuietHours);

  return {
    showInAppPopup: prefs.inAppPopups && !blockedByQuiet,
    showOsNotification: prefs.osNotifications && !blockedByQuiet,
    playSound: prefs.soundEnabled && !blockedByQuiet,
    vibrate: prefs.vibrationEnabled && !blockedByQuiet,
    suppressedByQuietHours: blockedByQuiet,
  };
}

/**
 * Resolves the deep-link route inside the app for any notification based on recipient role.
 */
export function resolveNotificationRoute(
  notification: AppNotification,
  role: UserRole
): string {
  if (notification.route && notification.route.startsWith('/')) {
    // Protect employee from jumping into admin-only routes
    if (role === 'employee' && notification.route.startsWith('/admin')) {
      return notification.route.includes('event-day') ? '/workspace/event-day' : '/workspace';
    }
    return notification.route;
  }

  const isManager = role === 'admin' || role === 'team_lead';
  switch (notification.type) {
    case 'blocked':
    case 'escalation':
      return isManager ? '/admin' : '/workspace';
    case 'submission':
    case 'task_assigned':
    case 'approved':
    case 'revision':
    case 'deadline':
      return isManager ? '/admin/board' : '/workspace';
    case 'broadcast':
    case 'system':
    default:
      return isManager ? '/admin' : '/workspace';
  }
}

/**
 * Filters user notifications by the selected Notification Center tab.
 */
export function filterNotificationsByTab(
  notifications: AppNotification[],
  tab: NotificationFilterTab
): AppNotification[] {
  switch (tab) {
    case 'unread':
      return notifications.filter((n) => !n.read);
    case 'tasks':
      return notifications.filter((n) =>
        ['task_assigned', 'submission', 'approved', 'revision', 'deadline'].includes(n.type)
      );
    case 'urgent':
      return notifications.filter((n) => isUrgentNotification(n) || n.type === 'deadline');
    case 'all':
    default:
      return notifications;
  }
}

/**
 * Resolves unique recipient IDs for an Admin / Team Lead Quick Broadcast.
 */
export function getBroadcastRecipientIds(
  users: User[],
  input: Pick<BroadcastInput, 'scope' | 'department' | 'targetUserId'>,
  senderId?: string
): string[] {
  const activeUsers = users.filter((u) => u.status === 'active');

  if (input.scope === 'user') {
    if (!input.targetUserId) return [];
    const target = activeUsers.find((u) => u.id === input.targetUserId);
    return target ? [target.id] : [];
  }

  if (input.scope === 'department') {
    if (!input.department) return [];
    return activeUsers
      .filter((u) => u.department === input.department && u.id !== senderId)
      .map((u) => u.id);
  }

  // scope === 'all'
  return activeUsers
    .filter((u) => u.role !== 'admin' && u.id !== senderId)
    .map((u) => u.id);
}

/**
 * Computes deduplicated smart deadline & overdue alerts for the logged-in user for today.
 * Never duplicates an alert that already exists for the same task + date.
 */
export function computeSmartDeadlineNotifications(
  tasks: Task[],
  currentUser: User,
  existingNotifications: AppNotification[],
  todayIso: string // YYYY-MM-DD
): AppNotification[] {
  const existingKeys = new Set(
    existingNotifications.map((n) => n.dedupeKey).filter((k): k is string => Boolean(k))
  );

  const todayMs = new Date(`${todayIso}T00:00:00Z`).getTime();
  if (Number.isNaN(todayMs)) return [];

  const isManager = currentUser.role === 'admin' || currentUser.role === 'team_lead';
  const relevantTasks = tasks.filter((t) => {
    if (t.status === 'completed') return false;
    if (isManager) return true;
    return t.assigneeId === currentUser.id;
  });

  const recipientId = currentUser.role === 'admin' ? 'admin' : currentUser.id;
  const generated: AppNotification[] = [];
  const nowIso = new Date().toISOString();

  for (const task of relevantTasks) {
    if (!task.deadline) continue;
    const dueMs = new Date(`${task.deadline}T00:00:00Z`).getTime();
    if (Number.isNaN(dueMs)) continue;

    const diffDays = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
    if (diffDays > 1) continue; // Only overdue, due today, or due tomorrow

    const kind = diffDays < 0 ? 'overdue' : diffDays === 0 ? 'due_today' : 'due_tomorrow';
    const dedupeKey = `deadline:${recipientId}:${task.id}:${todayIso}:${kind}`;
    if (existingKeys.has(dedupeKey)) continue;

    let title = '';
    let message = '';
    let priority: 'normal' | 'urgent' = 'normal';

    if (diffDays < 0) {
      const overdueDays = Math.abs(diffDays);
      title = 'تنبيه موعد متأخر';
      message = `المهمة «${task.title}» متأخرة منذ ${overdueDays === 1 ? 'يوم واحد' : `${overdueDays} أيام`} (${task.deadline}).`;
      priority = 'urgent';
    } else if (diffDays === 0) {
      title = 'موعد التسليم اليوم';
      message = `المهمة «${task.title}» مستحقة التسليم اليوم (${task.deadline}).`;
      priority = 'urgent';
    } else {
      title = 'تذكير موعد قريب (غداً)';
      message = `المهمة «${task.title}» موعد تسليمها غداً (${task.deadline}).`;
      priority = 'normal';
    }

    generated.push({
      id: `notif-dl-${task.id}-${todayIso}-${kind}`,
      recipientId,
      title,
      message,
      type: 'deadline',
      priority,
      taskId: task.id,
      route: isManager ? '/admin/board' : '/workspace',
      dedupeKey,
      read: false,
      createdAt: nowIso,
    });
    existingKeys.add(dedupeKey);
  }

  return generated.slice(0, 4); // Cap daily auto-reminders to avoid flooding
}

/**
 * Formats an ISO timestamp into a crisp Arabic relative string.
 */
export function formatNotificationRelativeTimeAr(isoDate: string, now: Date = new Date()): string {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.floor((now.getTime() - ts) / 1000);
  if (diffSec < 45) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    if (diffMin === 1) return 'منذ دقيقة';
    if (diffMin === 2) return 'منذ دقيقتين';
    return diffMin <= 10 ? `منذ ${diffMin} دقائق` : `منذ ${diffMin} دقيقة`;
  }
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) {
    if (diffHrs === 1) return 'منذ ساعة';
    if (diffHrs === 2) return 'منذ ساعتين';
    return diffHrs <= 10 ? `منذ ${diffHrs} ساعات` : `منذ ${diffHrs} ساعة`;
  }
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return 'أمس';
  if (diffDays === 2) return 'منذ يومين';
  if (diffDays <= 7) return `منذ ${diffDays} أيام`;

  return new Date(isoDate).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
  });
}

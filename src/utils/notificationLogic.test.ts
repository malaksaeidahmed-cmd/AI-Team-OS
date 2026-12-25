import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSmartDeadlineNotifications,
  DEFAULT_NOTIFICATION_PREFERENCES,
  evaluateAlertDelivery,
  filterNotificationsByTab,
  formatNotificationRelativeTimeAr,
  getBroadcastRecipientIds,
  isWithinQuietHours,
  resolveNotificationRoute,
} from './notificationLogic';
import type { AppNotification, Task, User } from '../types/team';

const baseUser: User = {
  id: 'emp-1',
  username: 'sara',
  password: '123',
  fullName: 'سارة عبد الرحمن',
  role: 'employee',
  department: 'design_video',
  roleTitle: 'مصممة جرافيك',
  isFirstLogin: false,
  status: 'active',
  createdAt: '2026-12-01T00:00:00Z',
};

const adminUser: User = {
  ...baseUser,
  id: 'user-admin',
  username: 'admin',
  fullName: 'إسلام سعيد',
  role: 'admin',
  department: undefined,
};

test('isWithinQuietHours handles overnight and daytime windows accurately', () => {
  const overnightPrefs = {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    quietHoursEnabled: true,
    quietStart: '23:00',
    quietEnd: '08:00',
  };
  assert.equal(isWithinQuietHours(new Date('2026-12-25T23:30:00'), overnightPrefs), true);
  assert.equal(isWithinQuietHours(new Date('2026-12-25T07:45:00'), overnightPrefs), true);
  assert.equal(isWithinQuietHours(new Date('2026-12-25T08:05:00'), overnightPrefs), false);
  assert.equal(isWithinQuietHours(new Date('2026-12-25T14:00:00'), overnightPrefs), false);

  const daytimePrefs = {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    quietHoursEnabled: true,
    quietStart: '13:00',
    quietEnd: '15:00',
  };
  assert.equal(isWithinQuietHours(new Date('2026-12-25T13:30:00'), daytimePrefs), true);
  assert.equal(isWithinQuietHours(new Date('2026-12-25T15:05:00'), daytimePrefs), false);
});

test('evaluateAlertDelivery respects quiet hours while letting urgent/blocked alerts override', () => {
  const prefs = {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
    quietHoursEnabled: true,
    quietStart: '22:00',
    quietEnd: '08:00',
    allowUrgentInQuietHours: true,
  };
  const quietTime = new Date('2026-12-25T23:15:00');

  const normalNotif: AppNotification = {
    id: 'n1',
    recipientId: 'emp-1',
    title: 'مهمة جديدة',
    message: 'تم إسناد مهمة',
    type: 'task_assigned',
    priority: 'normal',
    read: false,
    createdAt: quietTime.toISOString(),
  };

  const blockedNotif: AppNotification = {
    ...normalNotif,
    id: 'n2',
    type: 'blocked',
    priority: 'urgent',
  };

  const normalDecision = evaluateAlertDelivery(normalNotif, prefs, quietTime);
  assert.equal(normalDecision.showInAppPopup, false);
  assert.equal(normalDecision.showOsNotification, false);
  assert.equal(normalDecision.suppressedByQuietHours, true);

  const urgentDecision = evaluateAlertDelivery(blockedNotif, prefs, quietTime);
  assert.equal(urgentDecision.showInAppPopup, true);
  assert.equal(urgentDecision.showOsNotification, true);
  assert.equal(urgentDecision.playSound, true);
  assert.equal(urgentDecision.suppressedByQuietHours, false);
});

test('resolveNotificationRoute prevents employee from routing to admin paths', () => {
  const notif: AppNotification = {
    id: 'n1',
    recipientId: 'emp-1',
    title: 'تنبيه',
    message: 'راجع',
    type: 'broadcast',
    route: '/admin/event-day',
    read: false,
    createdAt: '2026-12-25T10:00:00Z',
  };

  assert.equal(resolveNotificationRoute(notif, 'admin'), '/admin/event-day');
  assert.equal(resolveNotificationRoute(notif, 'employee'), '/workspace/event-day');
});

test('getBroadcastRecipientIds filters by all, department, and user cleanly', () => {
  const users: User[] = [
    adminUser,
    baseUser,
    { ...baseUser, id: 'emp-2', department: 'content', status: 'active' },
    { ...baseUser, id: 'emp-3', department: 'design_video', status: 'suspended' },
  ];

  assert.deepEqual(
    getBroadcastRecipientIds(users, { scope: 'all' }, 'user-admin'),
    ['emp-1', 'emp-2']
  );
  assert.deepEqual(
    getBroadcastRecipientIds(users, { scope: 'department', department: 'design_video' }, 'user-admin'),
    ['emp-1']
  );
  assert.deepEqual(
    getBroadcastRecipientIds(users, { scope: 'user', targetUserId: 'emp-2' }, 'user-admin'),
    ['emp-2']
  );
});

test('computeSmartDeadlineNotifications creates deduplicated overdue and due-today alerts', () => {
  const tasks: Task[] = [
    {
      id: 't1',
      title: 'تصميم إعلان الدفعة',
      description: '',
      department: 'design_video',
      assigneeId: 'emp-1',
      priority: 'high',
      status: 'in_progress',
      deadline: '2026-12-24', // overdue
      estimatedHours: 3,
      definitionOfDone: '',
      checklist: [],
      createdAt: '2026-12-20T00:00:00Z',
      updatedAt: '2026-12-20T00:00:00Z',
    },
    {
      id: 't2',
      title: 'تجهيز البانر',
      description: '',
      department: 'design_video',
      assigneeId: 'emp-1',
      priority: 'medium',
      status: 'todo',
      deadline: '2026-12-25', // due today
      estimatedHours: 2,
      definitionOfDone: '',
      checklist: [],
      createdAt: '2026-12-20T00:00:00Z',
      updatedAt: '2026-12-20T00:00:00Z',
    },
    {
      id: 't3',
      title: 'مهمة مكتملة',
      description: '',
      department: 'design_video',
      assigneeId: 'emp-1',
      priority: 'low',
      status: 'completed',
      deadline: '2026-12-24',
      estimatedHours: 1,
      definitionOfDone: '',
      checklist: [],
      createdAt: '2026-12-20T00:00:00Z',
      updatedAt: '2026-12-20T00:00:00Z',
    },
  ];

  const firstRun = computeSmartDeadlineNotifications(tasks, baseUser, [], '2026-12-25');
  assert.equal(firstRun.length, 2);
  assert.equal(firstRun[0].priority, 'urgent');
  assert.equal(firstRun[0].type, 'deadline');

  // Running again with existing notifications must yield 0 duplicates
  const secondRun = computeSmartDeadlineNotifications(tasks, baseUser, firstRun, '2026-12-25');
  assert.equal(secondRun.length, 0);
});

test('filterNotificationsByTab and formatNotificationRelativeTimeAr behave correctly', () => {
  const list: AppNotification[] = [
    {
      id: '1',
      recipientId: 'admin',
      title: 'عائق',
      message: 'مشكلة',
      type: 'blocked',
      priority: 'urgent',
      read: false,
      createdAt: '2026-12-25T10:00:00Z',
    },
    {
      id: '2',
      recipientId: 'admin',
      title: 'اعتماد',
      message: 'تم',
      type: 'approved',
      read: true,
      createdAt: '2026-12-25T08:00:00Z',
    },
  ];

  assert.equal(filterNotificationsByTab(list, 'unread').length, 1);
  assert.equal(filterNotificationsByTab(list, 'urgent').length, 1);
  assert.equal(filterNotificationsByTab(list, 'tasks').length, 1);

  const now = new Date('2026-12-25T10:05:00Z');
  assert.equal(formatNotificationRelativeTimeAr('2026-12-25T10:04:40Z', now), 'الآن');
  assert.equal(formatNotificationRelativeTimeAr('2026-12-25T10:00:00Z', now), 'منذ 5 دقائق');
  assert.equal(formatNotificationRelativeTimeAr('2026-12-25T08:05:00Z', now), 'منذ ساعتين');
});

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Announcement,
  AppNotification,
  AppSettings,
  AuditActionType,
  AuditLogEntry,
  BroadcastInput,
  ChecklistItem,
  DailyCheckIn,
  DepartmentId,
  DraftTask,
  EventChecklistItem,
  EventPhase,
  ExecutiveReportRecord,
  MorningBriefRecord,
  NotificationPreferences,
  SOPTemplate,
  Task,
  TaskChatMessage,
  TaskPriority,
  TaskStatus,
  TeamOSDatabase,
  User,
  UserRole,
} from '../types/team';
import {
  dispatchOSNotification,
  loadNotificationPreferences,
  playNotificationChime,
  saveNotificationPreferences,
  syncAppBadgeAndTitle,
  triggerNotificationVibration,
} from '../services/notificationService';
import { createSeedDatabase } from '../services/seedData';
import { storageService, type WebhookEventType } from '../services/storageService';
import {
  computeSmartDeadlineNotifications,
  evaluateAlertDelivery,
  getBroadcastRecipientIds,
  isUrgentNotification,
  resolveNotificationRoute,
} from '../utils/notificationLogic';
import { applyMemberDeletion, generateInternCode, type OnboardingInput } from '../utils/taskLogic';

interface TeamOSContextValue {
  db: TeamOSDatabase;
  currentUser: User | null;
  storageMode: 'firestore' | 'local';
  isCloudHydrating: boolean;
  syncError: string | null;
  unreadNotificationsCount: number;
  userNotifications: AppNotification[];
  livePopups: AppNotification[];
  notificationPrefs: NotificationPreferences;
  blockedTasks: Task[];
  login: (username: string, password: string) => { ok: boolean; error?: string };
  logout: () => void;
  completeOnboarding: (input: OnboardingInput) => void;
  createEmployee: (payload: {
    fullName: string;
    username: string;
    password: string;
    department: DepartmentId;
    roleTitle: string;
    role?: 'employee' | 'team_lead';
  }) => { ok: boolean; error?: string };
  resetEmployeePassword: (userId: string, newPassword: string) => void;
  toggleEmployeeStatus: (userId: string) => void;
  deleteMember: (payload: {
    userId: string;
    taskHandling: 'reassign' | 'delete_incomplete';
    reassignToUserId: string | null;
  }) => {
    ok: boolean;
    error?: string;
    affectedIncompleteCount?: number;
    completedPreservedCount?: number;
    reassignTargetName?: string | null;
  };
  updateAdminCredentials: (
    username: string,
    newPassword: string,
    fullName: string
  ) => { ok: boolean; error?: string };
  createTask: (payload: {
    title: string;
    description: string;
    department: DepartmentId;
    assigneeId: string | null;
    priority: TaskPriority;
    deadline: string;
    estimatedHours: number;
    definitionOfDone: string;
    checklist?: string[];
  }) => void;
  dispatchDraftTasks: (drafts: DraftTask[]) => number;
  updateTaskStatus: (taskId: string, status: TaskStatus) => void;
  updateTaskDeadline: (taskId: string, deadline: string) => void;
  flagTaskBlocker: (taskId: string, reason: string) => void;
  resolveTaskBlocker: (taskId: string) => void;
  escalateTaskToAdmin: (taskId: string, note: string) => void;
  toggleChecklistItem: (taskId: string, itemId: string) => void;
  applySOPToTask: (taskId: string, templateId: string) => void;
  submitTaskWork: (
    taskId: string,
    payload: {
      deliverableUrl: string;
      summary: string;
      blockers: string;
      hoursSpent: number;
    }
  ) => void;
  reviewTaskSubmission: (
    taskId: string,
    payload: {
      rating: number;
      feedback: string;
      decision: 'approved' | 'needs_revision';
    }
  ) => void;
  appendTaskChat: (taskId: string, messages: TaskChatMessage[]) => void;
  deleteTask: (taskId: string) => void;
  addDailyCheckIn: (payload: { doneToday: string; workingOn: string; blockers: string }) => void;
  toggleEventChecklistItem: (itemId: string) => void;
  addEventChecklistItem: (payload: {
    title: string;
    phase: EventPhase;
    department: DepartmentId;
    ownerName: string;
    ownerPhone?: string;
    isCritical?: boolean;
  }) => void;
  resetEventChecklist: () => void;
  saveSOPTemplate: (payload: { title: string; department: DepartmentId | 'all'; items: string[] }) => void;
  deleteSOPTemplate: (templateId: string) => void;
  updateAnnouncement: (announcement: Omit<Announcement, 'id' | 'updatedAt'>) => void;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  clearReadNotifications: () => void;
  dismissLivePopup: (notificationId: string) => void;
  updateNotificationPrefs: (
    updater:
      | Partial<NotificationPreferences>
      | ((prev: NotificationPreferences) => NotificationPreferences)
  ) => void;
  sendBroadcastNotification: (input: BroadcastInput) => {
    ok: boolean;
    count: number;
    error?: string;
  };
  triggerTestNotification: () => Promise<{ osDelivered: boolean }>;
  saveExecutiveReport: (report: ExecutiveReportRecord) => void;
  saveMorningBrief: (brief: MorningBriefRecord) => void;
  updateSettings: (partial: Partial<AppSettings>) => void;
  importBackup: (rawJson: string) => { ok: boolean; error?: string };
  resetDatabase: () => void;
}

const TeamOSContext = createContext<TeamOSContextValue | null>(null);

function makeAuditEntry(
  actor: { id: string; name: string; role: UserRole },
  actionType: AuditActionType,
  targetLabel: string,
  details: string,
  timestamp: string
): AuditLogEntry {
  return {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    actionType,
    targetLabel,
    details,
  };
}

export const TeamOSProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDbState] = useState<TeamOSDatabase>(() => storageService.loadDatabase());
  const dbRef = useRef<TeamOSDatabase>(db);
  const storageMode: 'firestore' | 'local' = storageService.isCloudSyncEnabled()
    ? 'firestore'
    : 'local';
  const [isCloudHydrating, setIsCloudHydrating] = useState<boolean>(
    () => storageService.isCloudSyncEnabled()
  );
  const [syncError, setSyncError] = useState<string | null>(null);

  const [sessionUserId, setSessionUserId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart');
    if (autostart === '1' || autostart === 'admin') return 'user-admin';
    if (autostart === 'lead') return 'user-lead';
    if (autostart === 'employee') return 'emp-design';
    return storageService.getSessionUserId();
  });

  const webhookUrlRef = useRef(db.settings.webhookUrl);
  const batchNameRef = useRef(db.settings.diplomaBatchName);

  /**
   * Local mutation commit wrapper: updates state optimistically, writes localStorage cache,
   * and pushes minimal per-document diffs to Firestore when cloud sync is enabled.
   */
  const setDb = useCallback(
    (updater: TeamOSDatabase | ((prev: TeamOSDatabase) => TeamOSDatabase)) => {
      const prev = dbRef.current;
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (next === prev) return;
      dbRef.current = next;
      setDbState(next);
      storageService.saveDatabase(next);

      if (storageService.isCloudSyncEnabled()) {
        void storageService.syncDatabaseDiffToFirestore(prev, next).catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          setSyncError(
            msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')
              ? 'تعذر حفظ التغييرات في Firestore بسبب صلاحيات القواعد (Firestore Rules).'
              : 'تعذر حفظ آخر تعديل في السحابة — تم الاحتفاظ بنسخة محلية مؤقتة.'
          );
        });
      }
    },
    []
  );

  /**
   * Applies incoming real-time Firestore snapshots without re-triggering Firestore writes.
   */
  const applyRemotePatch = useCallback(
    (patcher: (prev: TeamOSDatabase) => TeamOSDatabase) => {
      const prev = dbRef.current;
      const next = patcher(prev);
      if (next === prev) return;
      dbRef.current = next;
      setDbState(next);
      storageService.saveDatabase(next);
    },
    []
  );

  useEffect(() => {
    webhookUrlRef.current = db.settings.webhookUrl;
    batchNameRef.current = db.settings.diplomaBatchName;
  }, [db]);

  // Real-time Firebase Firestore bootstrap & subscriptions
  useEffect(() => {
    if (!storageService.isCloudSyncEnabled()) {
      setIsCloudHydrating(false);
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    const initFirestore = async () => {
      setIsCloudHydrating(true);
      const conn = await storageService.checkCloudConnection();
      if (cancelled) return;
      if (!conn.ok && conn.error) {
        setSyncError(conn.error);
      } else {
        setSyncError(null);
      }

      try {
        await storageService.seedFirestoreIfEmpty(createSeedDatabase());
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : String(err);
          setSyncError(
            msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')
              ? 'قواعد Firestore تمنع القراءة أو الكتابة. راجع Firestore Rules في لوحة Firebase.'
              : 'تعذر تهيئة البيانات السحابية في Firebase Firestore.'
          );
        }
      }

      if (cancelled) return;

      unsubscribe = storageService.subscribeToFirestoreCollections({
        onUsers: (users) => {
          setSyncError(null);
          setIsCloudHydrating(false);
          applyRemotePatch((prev) => ({ ...prev, users }));
        },
        onTasks: (tasks) => {
          applyRemotePatch((prev) => ({ ...prev, tasks }));
        },
        onNotifications: (notifications) => {
          applyRemotePatch((prev) => ({ ...prev, notifications }));
        },
        onAuditLogs: (auditLogs) => {
          applyRemotePatch((prev) => ({ ...prev, auditLogs }));
        },
        onAnnouncement: (announcement) => {
          applyRemotePatch((prev) => ({ ...prev, announcement }));
        },
        onMeta: (meta) => {
          applyRemotePatch((prev) => ({
            ...prev,
            checkIns: meta.checkIns ?? prev.checkIns,
            sopTemplates: meta.sopTemplates ?? prev.sopTemplates,
            eventChecklist: meta.eventChecklist ?? prev.eventChecklist,
            reports: meta.reports ?? prev.reports,
            settings: meta.settings ? { ...prev.settings, ...meta.settings } : prev.settings,
            notifications: meta.notifications ?? prev.notifications,
            activities: meta.activities ?? prev.activities,
            morningBrief: meta.morningBrief ?? prev.morningBrief,
          }));
        },
        onError: (message) => {
          setIsCloudHydrating(false);
          setSyncError(message);
        },
      });

      window.setTimeout(() => {
        if (!cancelled) setIsCloudHydrating(false);
      }, 2500);
    };

    void initFirestore();

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [applyRemotePatch]);

  useEffect(() => {
    storageService.setSessionUserId(sessionUserId);
  }, [sessionUserId]);

  // Automatic background Google Sheets Webhook POST when URL is configured
  const triggerAutoWebhook = useCallback(
    (eventType: WebhookEventType, eventLabelAr: string, data: unknown) => {
      const url = webhookUrlRef.current?.trim();
      if (!url) return;
      void storageService
        .postWebhookEvent(url, eventType, {
          batchName: batchNameRef.current,
          data,
        })
        .then((res) => {
          if (res.ok) {
            setDb((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                lastWebhookSyncAt: new Date().toISOString(),
                lastWebhookEvent: eventLabelAr,
              },
            }));
          }
        });
    },
    []
  );

  const currentUser = useMemo(() => {
    if (!sessionUserId) return null;
    const found = db.users.find((u) => u.id === sessionUserId);
    if (!found || found.status === 'suspended') return null;
    return found;
  }, [db.users, sessionUserId]);

  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferences>(() =>
    loadNotificationPreferences()
  );
  const [livePopups, setLivePopups] = useState<AppNotification[]>([]);
  const seenNotificationIdsRef = useRef<Set<string> | null>(null);
  const seenUserIdRef = useRef<string | null>(null);
  const deadlineCheckedKeyRef = useRef<string | null>(null);

  const updateNotificationPrefs = useCallback(
    (
      updater:
        | Partial<NotificationPreferences>
        | ((prev: NotificationPreferences) => NotificationPreferences)
    ) => {
      setNotificationPrefs((prev) => {
        const next =
          typeof updater === 'function'
            ? updater(prev)
            : {
                ...prev,
                ...updater,
                categories: updater.categories
                  ? { ...prev.categories, ...updater.categories }
                  : prev.categories,
              };
        saveNotificationPreferences(next);
        return next;
      });
    },
    []
  );

  const dismissLivePopup = useCallback((notificationId: string) => {
    setLivePopups((prev) => prev.filter((item) => item.id !== notificationId));
  }, []);

  const pushLivePopup = useCallback((notif: AppNotification) => {
    setLivePopups((prev) => {
      const filtered = prev.filter((item) => item.id !== notif.id);
      return [notif, ...filtered].slice(0, 3);
    });
  }, []);

  const userNotifications = useMemo(() => {
    if (!currentUser) return [];
    const recipientKeys =
      currentUser.role === 'admin'
        ? ['admin', currentUser.id]
        : currentUser.role === 'team_lead'
        ? ['admin', currentUser.id]
        : [currentUser.id];
    return db.notifications
      .filter((n) => recipientKeys.includes(n.recipientId))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [currentUser, db.notifications]);

  const unreadNotificationsCount = useMemo(
    () => userNotifications.filter((n) => !n.read).length,
    [userNotifications]
  );

  // Sync App Icon Badge & dynamic tab title with unread count
  useEffect(() => {
    syncAppBadgeAndTitle(currentUser ? unreadNotificationsCount : 0);
  }, [currentUser, unreadNotificationsCount]);

  // Real-time multi-layer alert dispatcher for newly arriving notifications
  useEffect(() => {
    if (!currentUser) {
      seenNotificationIdsRef.current = null;
      seenUserIdRef.current = null;
      setLivePopups([]);
      return;
    }

    // Wait for initial cloud hydration before arming live alerts so historical notifications do not blast on login
    if (isCloudHydrating) return;

    if (seenUserIdRef.current !== currentUser.id || seenNotificationIdsRef.current === null) {
      seenUserIdRef.current = currentUser.id;
      seenNotificationIdsRef.current = new Set(userNotifications.map((n) => n.id));
      return;
    }

    const seen = seenNotificationIdsRef.current;
    const newlyArrived: AppNotification[] = [];
    for (const notif of userNotifications) {
      if (!seen.has(notif.id)) {
        seen.add(notif.id);
        if (!notif.read) {
          newlyArrived.push(notif);
        }
      }
    }

    if (newlyArrived.length === 0) return;

    // Deliver up to 3 most recent new notifications cleanly
    const toDeliver = newlyArrived.slice(0, 3);
    let playedSound = false;
    let vibrated = false;

    for (const notif of toDeliver) {
      const decision = evaluateAlertDelivery(notif, notificationPrefs);
      const urgent = isUrgentNotification(notif);
      const route = resolveNotificationRoute(notif, currentUser.role);

      if (decision.showInAppPopup) {
        pushLivePopup(notif);
      }

      if (decision.showOsNotification) {
        void dispatchOSNotification({
          title: notif.title,
          body: notif.message,
          route,
          taskId: notif.taskId,
          notificationId: notif.id,
          tag: notif.id,
          urgent,
        });
      }

      if (decision.playSound && !playedSound) {
        playedSound = true;
        playNotificationChime(
          urgent ? 'urgent' : notif.type === 'approved' ? 'success' : 'standard'
        );
      }

      if (decision.vibrate && !vibrated) {
        vibrated = true;
        triggerNotificationVibration(urgent);
      }
    }
  }, [currentUser, isCloudHydrating, notificationPrefs, pushLivePopup, userNotifications]);

  // Proactive smart deadline & overdue notification generator (once per user per day, deduplicated)
  useEffect(() => {
    if (!currentUser || isCloudHydrating) return;
    const todayIso = new Date().toISOString().slice(0, 10);
    const checkKey = `${currentUser.id}:${todayIso}`;
    if (deadlineCheckedKeyRef.current === checkKey) return;
    deadlineCheckedKeyRef.current = checkKey;

    const timer = window.setTimeout(() => {
      const currentDb = dbRef.current;
      const reminders = computeSmartDeadlineNotifications(
        currentDb.tasks,
        currentUser,
        currentDb.notifications,
        todayIso
      );
      if (reminders.length > 0) {
        // Pre-mark extra reminders as seen so login shows at most 1 smart deadline pop-up while all reminders appear in the bell
        if (seenNotificationIdsRef.current && reminders.length > 1) {
          reminders.slice(1).forEach((r) => seenNotificationIdsRef.current?.add(r.id));
        }
        setDb((prev) => ({
          ...prev,
          notifications: [...reminders, ...prev.notifications].slice(0, 150),
        }));
      }
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [currentUser, isCloudHydrating, setDb]);

  const blockedTasks = useMemo(
    () => db.tasks.filter((t) => Boolean(t.blocked) && t.status !== 'completed'),
    [db.tasks]
  );

  const login = useCallback(
    (username: string, password: string): { ok: boolean; error?: string } => {
      const cleanUser = username.trim().toLowerCase();
      if (!cleanUser || !password) {
        return { ok: false, error: 'يرجى إدخال اسم المستخدم وكلمة المرور.' };
      }
      const match = db.users.find(
        (u) => u.username.toLowerCase() === cleanUser && u.password === password
      );
      if (!match) {
        return { ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' };
      }
      if (match.status === 'suspended') {
        return { ok: false, error: 'هذا الحساب موقوف مؤقتاً. تواصل مع قائد الفريق.' };
      }
      const now = new Date().toISOString();
      setSessionUserId(match.id);
      setDb((prev) => ({
        ...prev,
        auditLogs: [
          makeAuditEntry(
            { id: match.id, name: match.fullName, role: match.role },
            'login',
            `@${match.username}`,
            `تسجيل دخول ناجح بصلاحية (${match.role === 'admin' ? 'مدير' : match.role === 'team_lead' ? 'قائد فريق' : 'عضو فريق'}).`,
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));
      return { ok: true };
    },
    [db.users]
  );

  const logout = useCallback(() => {
    setSessionUserId(null);
  }, []);

  const completeOnboarding = useCallback(
    (input: OnboardingInput) => {
      if (!currentUser) return;
      const now = new Date().toISOString();
      setDb((prev) => {
        const assignedCode =
          currentUser.internCode || generateInternCode(prev.users.length);
        return {
          ...prev,
          users: prev.users.map((u) =>
            u.id === currentUser.id
              ? {
                  ...u,
                  fullName: input.fullName.trim(),
                  password: input.newPassword,
                  internCode: u.internCode || assignedCode,
                  isFirstLogin: false,
                  profile: {
                    phone: input.phone.trim(),
                    email: input.email.trim(),
                    portfolioUrl: input.portfolioUrl.trim(),
                    universityAvailability: input.universityAvailability.trim(),
                    emergencyContact: input.emergencyContact.trim(),
                    completedAt: now,
                  },
                }
              : u
          ),
          auditLogs: [
            makeAuditEntry(
              { id: currentUser.id, name: input.fullName.trim(), role: currentUser.role },
              'onboarding_completed',
              `${input.fullName.trim()} (${assignedCode})`,
              `إكمال التسجيل الأولي وتوليد البطاقة الرقمية بكود ${assignedCode}.`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
          activities: [
            {
              id: `act-${Date.now()}`,
              actorName: input.fullName.trim(),
              action: 'أكمل إعداد ملفه الشخصي',
              detail: `انضم بنجاح لفريق ${currentUser.roleTitle}`,
              timestamp: now,
              department: currentUser.department,
            },
            ...prev.activities,
          ].slice(0, 40),
          notifications: [
            {
              id: `notif-${Date.now()}`,
              recipientId: 'admin',
              title: 'اكتمال تفعيل حساب عضو جديد',
              message: `أكمل ${input.fullName.trim()} بيانات التسجيل الأولي وتم إصدار بطاقته الرقمية (${assignedCode}).`,
              type: 'system',
              read: false,
              createdAt: now,
            },
            ...prev.notifications,
          ],
        };
      });
    },
    [currentUser]
  );

  const createEmployee = useCallback(
    (payload: {
      fullName: string;
      username: string;
      password: string;
      department: DepartmentId;
      roleTitle: string;
      role?: 'employee' | 'team_lead';
    }): { ok: boolean; error?: string } => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'صلاحية إنشاء الحسابات متاحة للمدير العام فقط.' };
      }
      const cleanUsername = payload.username.trim().toLowerCase();
      if (!cleanUsername || !/^[a-z0-9_.-]{3,30}$/.test(cleanUsername)) {
        return {
          ok: false,
          error: 'اسم المستخدم يجب أن يكون بالإنجليزية (3-30 حرفاً، أرقام أو _ بدون مسافات).',
        };
      }
      if (!payload.password || payload.password.length < 4) {
        return { ok: false, error: 'كلمة المرور المؤقتة يجب ألا تقل عن 4 أحرف.' };
      }
      if (!payload.roleTitle.trim()) {
        return { ok: false, error: 'يرجى تحديد المسمى الوظيفي.' };
      }
      if (db.users.some((u) => u.username.toLowerCase() === cleanUsername)) {
        return { ok: false, error: 'اسم المستخدم مسجل بالفعل. اختر اسماً آخر.' };
      }

      const now = new Date().toISOString();
      const targetRole: UserRole = payload.role === 'team_lead' ? 'team_lead' : 'employee';
      const code = generateInternCode(db.users.length);
      const newUser: User = {
        id: `${targetRole === 'team_lead' ? 'lead' : 'emp'}-${Date.now()}`,
        username: cleanUsername,
        password: payload.password,
        fullName: payload.fullName.trim() || cleanUsername,
        role: targetRole,
        department: payload.department,
        roleTitle: payload.roleTitle.trim(),
        internCode: code,
        isFirstLogin: targetRole === 'employee',
        status: 'active',
        createdAt: now,
      };

      setDb((prev) => ({
        ...prev,
        users: [...prev.users, newUser],
        auditLogs: [
          makeAuditEntry(
            {
              id: currentUser?.id || 'user-admin',
              name: currentUser?.fullName || 'المدير',
              role: currentUser?.role || 'admin',
            },
            'account_created',
            `@${newUser.username} (${code})`,
            `إنشاء حساب ${targetRole === 'team_lead' ? 'قائد فريق (Team Lead)' : 'عضو/متدرب'} — ${newUser.roleTitle}.`,
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
        activities: [
          {
            id: `act-${Date.now()}`,
            actorName: currentUser?.fullName || 'المدير',
            action: 'أنشأ حساب عضو جديد',
            detail: `${newUser.fullName} (@${newUser.username}) — ${newUser.roleTitle}`,
            timestamp: now,
            department: newUser.department,
          },
          ...prev.activities,
        ].slice(0, 40),
      }));
      return { ok: true };
    },
    [currentUser, db.users]
  );

  const resetEmployeePassword = useCallback(
    (userId: string, newPassword: string) => {
      if (currentUser?.role !== 'admin' || !newPassword.trim()) return;
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = prev.users.find((u) => u.id === userId);
        return {
          ...prev,
          users: prev.users.map((u) =>
            u.id === userId ? { ...u, password: newPassword.trim() } : u
          ),
          auditLogs: target
            ? [
                makeAuditEntry(
                  { id: currentUser.id, name: currentUser.fullName, role: currentUser.role },
                  'settings_updated',
                  `@${target.username}`,
                  'إعادة تعيين كلمة مرور الحساب.',
                  now
                ),
                ...prev.auditLogs,
              ].slice(0, 150)
            : prev.auditLogs,
        };
      });
    },
    [currentUser]
  );

  const toggleEmployeeStatus = useCallback(
    (userId: string) => {
      if (currentUser?.role !== 'admin') return;
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = prev.users.find((u) => u.id === userId);
        const nextStatus = target?.status === 'active' ? 'suspended' : 'active';
        return {
          ...prev,
          users: prev.users.map((u) =>
            u.id === userId ? { ...u, status: nextStatus } : u
          ),
          auditLogs: target
            ? [
                makeAuditEntry(
                  { id: currentUser.id, name: currentUser.fullName, role: currentUser.role },
                  'settings_updated',
                  `@${target.username}`,
                  nextStatus === 'suspended' ? 'إيقاف الحساب مؤقتاً.' : 'إعادة تفعيل الحساب.',
                  now
                ),
                ...prev.auditLogs,
              ].slice(0, 150)
            : prev.auditLogs,
        };
      });
    },
    [currentUser]
  );

  const deleteMember = useCallback(
    (payload: {
      userId: string;
      taskHandling: 'reassign' | 'delete_incomplete';
      reassignToUserId: string | null;
    }): {
      ok: boolean;
      error?: string;
      affectedIncompleteCount?: number;
      completedPreservedCount?: number;
      reassignTargetName?: string | null;
    } => {
      if (!currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'صلاحية حذف الأعضاء متاحة للمدير العام فقط.' };
      }

      const result = applyMemberDeletion(db, {
        targetUserId: payload.userId,
        actorUserId: currentUser.id,
        actorName: currentUser.fullName,
        actorRole: currentUser.role,
        taskHandling: payload.taskHandling,
        reassignToUserId: payload.reassignToUserId,
      });

      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      setDb(result.nextDb);

      return {
        ok: true,
        affectedIncompleteCount: result.affectedIncompleteCount,
        completedPreservedCount: result.completedPreservedCount,
        reassignTargetName: result.reassignTargetName,
      };
    },
    [currentUser, db]
  );

  const updateAdminCredentials = useCallback(
    (username: string, newPassword: string, fullName: string) => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'صلاحية تعديل بيانات النظام للمدير فقط.' };
      }
      const cleanUser = username.trim().toLowerCase();
      if (!cleanUser || cleanUser.length < 3) {
        return { ok: false, error: 'اسم المستخدم يجب ألا يقل عن 3 أحرف.' };
      }
      if (newPassword && newPassword.length < 6) {
        return { ok: false, error: 'كلمة المرور يجب ألا تقل عن 6 أحرف.' };
      }
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.role === 'admin'
            ? {
                ...u,
                username: cleanUser,
                fullName: fullName.trim() || u.fullName,
                password: newPassword ? newPassword : u.password,
              }
            : u
        ),
        auditLogs: [
          makeAuditEntry(
            { id: currentUser.id, name: fullName.trim() || currentUser.fullName, role: 'admin' },
            'settings_updated',
            `@${cleanUser}`,
            'تحديث بيانات حساب المدير العام.',
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));
      return { ok: true };
    },
    [currentUser]
  );

  const createTask = useCallback(
    (payload: {
      title: string;
      description: string;
      department: DepartmentId;
      assigneeId: string | null;
      priority: TaskPriority;
      deadline: string;
      estimatedHours: number;
      definitionOfDone: string;
      checklist?: string[];
    }) => {
      const now = new Date().toISOString();
      const taskId = `task-${Date.now()}`;
      const checklistItems: ChecklistItem[] = (payload.checklist || []).map((label, i) => ({
        id: `chk-${Date.now()}-${i}`,
        label,
        checked: false,
      }));
      const newTask: Task = {
        id: taskId,
        title: payload.title.trim(),
        description: payload.description.trim(),
        department: payload.department,
        assigneeId: payload.assigneeId,
        priority: payload.priority,
        status: 'todo',
        deadline: payload.deadline,
        estimatedHours: payload.estimatedHours,
        definitionOfDone: payload.definitionOfDone.trim(),
        checklist: checklistItems,
        revisionCount: 0,
        createdAt: now,
        updatedAt: now,
      };

      setDb((prev) => {
        const notifications = [...prev.notifications];
        if (payload.assigneeId) {
          notifications.unshift({
            id: `notif-${Date.now()}`,
            recipientId: payload.assigneeId,
            title: 'مهمة جديدة مُسندة إليك',
            message: `تم إسناد مهمة "${newTask.title}" بموعد تسليم ${newTask.deadline}.`,
            type: 'task_assigned',
            taskId,
            read: false,
            createdAt: now,
          });
        }
        return {
          ...prev,
          tasks: [newTask, ...prev.tasks],
          notifications,
          auditLogs: [
            makeAuditEntry(
              {
                id: currentUser?.id || 'user-admin',
                name: currentUser?.fullName || 'المدير',
                role: currentUser?.role || 'admin',
              },
              'task_created',
              newTask.title,
              `إنشاء مهمة جديدة في مسار ${newTask.department} بموعد نهائي ${newTask.deadline}.`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
          activities: [
            {
              id: `act-${Date.now()}`,
              actorName: currentUser?.fullName || 'المدير',
              action: 'أضاف مهمة جديدة',
              detail: newTask.title,
              timestamp: now,
              department: newTask.department,
            },
            ...prev.activities,
          ].slice(0, 40),
        };
      });

      triggerAutoWebhook('task_created', `إنشاء مهمة: ${newTask.title}`, newTask);
    },
    [currentUser, triggerAutoWebhook]
  );

  const dispatchDraftTasks = useCallback(
    (drafts: DraftTask[]): number => {
      if (drafts.length === 0) return 0;
      const now = new Date().toISOString();
      const createdTasks: Task[] = [];

      setDb((prev) => {
        const activeEmployees = prev.users.filter(
          (u) => u.role === 'employee' && u.status === 'active'
        );
        const newTasks: Task[] = [];
        const newNotifs: AppNotification[] = [];

        drafts.forEach((d, idx) => {
          const fallbackAssignee =
            d.assigneeId ||
            activeEmployees.find((e) => e.department === d.department)?.id ||
            null;
          const taskId = `task-ai-${Date.now()}-${idx}`;
          const built: Task = {
            id: taskId,
            title: d.title.trim(),
            description: d.description.trim(),
            department: d.department,
            assigneeId: fallbackAssignee,
            priority: d.priority,
            status: 'todo',
            deadline: d.deadline,
            estimatedHours: d.estimatedHours,
            definitionOfDone: d.definitionOfDone.trim(),
            checklist: [],
            revisionCount: 0,
            createdAt: now,
            updatedAt: now,
          };
          newTasks.push(built);
          createdTasks.push(built);

          if (fallbackAssignee) {
            newNotifs.push({
              id: `notif-ai-${Date.now()}-${idx}`,
              recipientId: fallbackAssignee,
              title: 'مهمة جديدة من خطة الذكاء الاصطناعي',
              message: `تم توزيع مهمة "${d.title.trim()}" عليك (الموعد النهائي ${d.deadline}).`,
              type: 'task_assigned',
              taskId,
              read: false,
              createdAt: now,
            });
          }
        });

        return {
          ...prev,
          tasks: [...newTasks, ...prev.tasks],
          notifications: [...newNotifs, ...prev.notifications],
          auditLogs: [
            makeAuditEntry(
              {
                id: currentUser?.id || 'user-admin',
                name: currentUser?.fullName || 'المدير',
                role: currentUser?.role || 'admin',
              },
              'task_dispatched',
              `توزيع خطة AI (${newTasks.length} مهام)`,
              `تم توزيع ${newTasks.length} مهام تلقائياً على أقسام الفريق.`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
          activities: [
            {
              id: `act-ai-${Date.now()}`,
              actorName: currentUser?.fullName || 'المدير',
              action: `وزّع ${newTasks.length} مهام بالذكاء الاصطناعي`,
              detail: newTasks[0]?.title || 'خطة عمل جديدة',
              timestamp: now,
            },
            ...prev.activities,
          ].slice(0, 40),
        };
      });

      triggerAutoWebhook(
        'task_batch_created',
        `توزيع ${drafts.length} مهام AI`,
        { count: drafts.length, drafts }
      );

      return drafts.length;
    },
    [currentUser, triggerAutoWebhook]
  );

  const updateTaskStatus = useCallback(
    (taskId: string, status: TaskStatus) => {
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status,
                  blocked: status === 'completed' ? false : t.blocked,
                  updatedAt: now,
                  completedAt: status === 'completed' ? now : t.completedAt,
                }
              : t
          ),
          activities: target
            ? [
                {
                  id: `act-${Date.now()}`,
                  actorName: currentUser?.fullName || 'عضو الفريق',
                  action: status === 'in_progress' ? 'بدأ تنفيذ مهمة' : 'حدّث حالة مهمة',
                  detail: target.title,
                  timestamp: now,
                  department: target.department,
                },
                ...prev.activities,
              ].slice(0, 40)
            : prev.activities,
        };
      });
    },
    [currentUser]
  );

  const updateTaskDeadline = useCallback(
    (taskId: string, deadline: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return;
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        if (!target || target.deadline === deadline) return prev;
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId ? { ...t, deadline, updatedAt: now } : t
          ),
          auditLogs: [
            makeAuditEntry(
              {
                id: currentUser?.id || 'user-admin',
                name: currentUser?.fullName || 'المدير',
                role: currentUser?.role || 'admin',
              },
              'deadline_changed',
              target.title,
              `تعديل الموعد النهائي من ${target.deadline} إلى ${deadline}.`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
        };
      });
    },
    [currentUser]
  );

  const flagTaskBlocker = useCallback(
    (taskId: string, reason: string) => {
      const cleanReason = reason.trim();
      if (!cleanReason) return;
      const now = new Date().toISOString();
      let blockedTitle = '';
      setDb((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        blockedTitle = target?.title || taskId;
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  blocked: true,
                  blockerReason: cleanReason,
                  blockedAt: now,
                  blockedByUserId: currentUser?.id,
                  updatedAt: now,
                }
              : t
          ),
          notifications: [
            {
              id: `notif-blk-${Date.now()}`,
              recipientId: 'admin',
              title: 'عائق عاجل (Blocked Task Alert)',
              message: `بلّغ ${currentUser?.fullName || 'عضو الفريق'} عن عائق في "${target?.title || ''}": ${cleanReason}`,
              type: 'blocked' as const,
              priority: 'urgent' as const,
              taskId,
              route: '/admin',
              senderName: currentUser?.fullName || 'عضو الفريق',
              read: false,
              createdAt: now,
            },
            ...prev.notifications,
          ].slice(0, 150),
          auditLogs: [
            makeAuditEntry(
              {
                id: currentUser?.id || 'unknown',
                name: currentUser?.fullName || 'عضو الفريق',
                role: currentUser?.role || 'employee',
              },
              'task_blocked',
              target?.title || taskId,
              `تبليغ عن عائق: ${cleanReason}`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
          activities: [
            {
              id: `act-blk-${Date.now()}`,
              actorName: currentUser?.fullName || 'عضو الفريق',
              action: 'بلّغ عن عائق (Blocked)',
              detail: `${target?.title || ''} — ${cleanReason}`,
              timestamp: now,
              department: target?.department,
            },
            ...prev.activities,
          ].slice(0, 40),
        };
      });

      triggerAutoWebhook('task_blocked', `عائق عاجل: ${blockedTitle}`, {
        taskId,
        title: blockedTitle,
        actor: currentUser?.fullName,
        reason: cleanReason,
      });
    },
    [currentUser, triggerAutoWebhook]
  );

  const resolveTaskBlocker = useCallback(
    (taskId: string) => {
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  blocked: false,
                  blockerReason: undefined,
                  blockedAt: undefined,
                  blockedByUserId: undefined,
                  updatedAt: now,
                }
              : t
          ),
          activities: target
            ? [
                {
                  id: `act-unblk-${Date.now()}`,
                  actorName: currentUser?.fullName || 'المدير',
                  action: 'أزال حالة العائق (Unblocked)',
                  detail: target.title,
                  timestamp: now,
                  department: target.department,
                },
                ...prev.activities,
              ].slice(0, 40)
            : prev.activities,
        };
      });
    },
    [currentUser]
  );

  const escalateTaskToAdmin = useCallback(
    (taskId: string, note: string) => {
      const now = new Date().toISOString();
      const cleanNote = note.trim() || 'مهمة تحتاج قراراً مباشراً من المدير العام.';
      setDb((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  priority: 'urgent',
                  blocked: true,
                  blockerReason: `تصعيد من ${currentUser?.fullName || 'قائد الفريق'}: ${cleanNote}`,
                  blockedAt: now,
                  blockedByUserId: currentUser?.id,
                  updatedAt: now,
                }
              : t
          ),
          notifications: [
            {
              id: `notif-esc-${Date.now()}`,
              recipientId: 'admin',
              title: 'تصعيد عاجل من قائد الفريق (Team Lead)',
              message: `صعّد ${currentUser?.fullName || 'Team Lead'} مهمة "${target?.title || ''}": ${cleanNote}`,
              type: 'escalation' as const,
              priority: 'urgent' as const,
              taskId,
              route: '/admin',
              senderName: currentUser?.fullName || 'قائد الفريق',
              read: false,
              createdAt: now,
            },
            ...prev.notifications,
          ].slice(0, 150),
          auditLogs: [
            makeAuditEntry(
              {
                id: currentUser?.id || 'user-lead',
                name: currentUser?.fullName || 'Team Lead',
                role: currentUser?.role || 'team_lead',
              },
              'escalated',
              target?.title || taskId,
              `تصعيد للمدير العام: ${cleanNote}`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
        };
      });
    },
    [currentUser]
  );

  const toggleChecklistItem = useCallback((taskId: string, itemId: string) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              checklist: t.checklist.map((item) =>
                item.id === itemId ? { ...item, checked: !item.checked } : item
              ),
              updatedAt: new Date().toISOString(),
            }
          : t
      ),
    }));
  }, []);

  const applySOPToTask = useCallback((taskId: string, templateId: string) => {
    setDb((prev) => {
      const tpl = prev.sopTemplates.find((s) => s.id === templateId);
      if (!tpl) return prev;
      const newItems: ChecklistItem[] = tpl.items.map((label, idx) => ({
        id: `sop-item-${Date.now()}-${idx}`,
        label,
        checked: false,
      }));
      return {
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                checklist: [...t.checklist, ...newItems],
                updatedAt: new Date().toISOString(),
              }
            : t
        ),
      };
    });
  }, []);

  const submitTaskWork = useCallback(
    (
      taskId: string,
      payload: {
        deliverableUrl: string;
        summary: string;
        blockers: string;
        hoursSpent: number;
      }
    ) => {
      const now = new Date().toISOString();
      let submittedTitle = '';
      setDb((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        submittedTitle = target?.title || taskId;
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: 'in_review',
                  blocked: false,
                  blockerReason: undefined,
                  submission: {
                    deliverableUrl: payload.deliverableUrl.trim(),
                    summary: payload.summary.trim(),
                    blockers: payload.blockers.trim() || 'لا يوجد عوائق.',
                    hoursSpent: payload.hoursSpent,
                    submittedAt: now,
                  },
                  updatedAt: now,
                }
              : t
          ),
          notifications: [
            {
              id: `notif-sub-${Date.now()}`,
              recipientId: 'admin',
              title: 'تسليم جديد بانتظار المراجعة',
              message: `سلّم ${currentUser?.fullName || 'أحد الأعضاء'} مهمة "${target?.title || ''}".`,
              type: 'submission',
              taskId,
              read: false,
              createdAt: now,
            },
            ...prev.notifications,
          ],
          auditLogs: [
            makeAuditEntry(
              {
                id: currentUser?.id || 'emp',
                name: currentUser?.fullName || 'عضو الفريق',
                role: currentUser?.role || 'employee',
              },
              'task_submitted',
              target?.title || taskId,
              `رفع تسليم للمراجعة (${payload.hoursSpent} ساعة فعلية) — ${payload.deliverableUrl.trim()}`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
          activities: [
            {
              id: `act-sub-${Date.now()}`,
              actorName: currentUser?.fullName || 'عضو الفريق',
              action: 'سلّم مهمة للمراجعة',
              detail: target?.title || '',
              timestamp: now,
              department: target?.department,
            },
            ...prev.activities,
          ].slice(0, 40),
        };
      });

      triggerAutoWebhook('task_submitted', `تسليم مهمة: ${submittedTitle}`, {
        taskId,
        title: submittedTitle,
        actor: currentUser?.fullName,
        ...payload,
      });
    },
    [currentUser, triggerAutoWebhook]
  );

  const reviewTaskSubmission = useCallback(
    (
      taskId: string,
      payload: {
        rating: number;
        feedback: string;
        decision: 'approved' | 'needs_revision';
      }
    ) => {
      const now = new Date().toISOString();
      const nextStatus: TaskStatus =
        payload.decision === 'approved' ? 'completed' : 'needs_revision';

      setDb((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        const nextRevisionCount =
          payload.decision === 'needs_revision'
            ? (target?.revisionCount || 0) + 1
            : target?.revisionCount || 0;

        const newNotifs = [...prev.notifications];
        if (target?.assigneeId) {
          newNotifs.unshift({
            id: `notif-rev-${Date.now()}`,
            recipientId: target.assigneeId,
            title:
              payload.decision === 'approved'
                ? `تم اعتماد مهمتك بتقييم ${payload.rating}/5`
                : `مطلوب تعديل #${nextRevisionCount} على تسليمك`,
            message:
              payload.feedback.trim() ||
              (payload.decision === 'approved'
                ? `تم اعتماد مهمة "${target.title}".`
                : `يرجى مراجعة ملاحظات مهمة "${target.title}".`),
            type: payload.decision === 'approved' ? 'approved' : 'revision',
            taskId,
            read: false,
            createdAt: now,
          });
        }
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: nextStatus,
                  blocked: payload.decision === 'approved' ? false : t.blocked,
                  revisionCount: nextRevisionCount,
                  review: {
                    rating: payload.rating,
                    feedback: payload.feedback.trim(),
                    reviewedAt: now,
                    decision: payload.decision,
                  },
                  completedAt: payload.decision === 'approved' ? now : t.completedAt,
                  updatedAt: now,
                }
              : t
          ),
          notifications: newNotifs,
          auditLogs: [
            makeAuditEntry(
              {
                id: currentUser?.id || 'user-admin',
                name: currentUser?.fullName || 'المدير',
                role: currentUser?.role || 'admin',
              },
              payload.decision === 'approved' ? 'task_approved' : 'task_revision',
              target?.title || taskId,
              payload.decision === 'approved'
                ? `اعتماد المهمة بتقييم ${payload.rating}/5.`
                : `طلب تعديل #${nextRevisionCount} بتقييم ${payload.rating}/5${nextRevisionCount >= 2 ? ' (تنبيه حاجة لتوجيه/Coaching)' : ''}.`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
          activities: [
            {
              id: `act-rev-${Date.now()}`,
              actorName: currentUser?.fullName || 'المدير',
              action:
                payload.decision === 'approved'
                  ? `اعتمد مهمة بتقييم ${payload.rating}/5`
                  : `طلب تعديلاً (#${nextRevisionCount}) على مهمة`,
              detail: target?.title || '',
              timestamp: now,
              department: target?.department,
            },
            ...prev.activities,
          ].slice(0, 40),
        };
      });
    },
    [currentUser]
  );

  const appendTaskChat = useCallback((taskId: string, messages: TaskChatMessage[]) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              aiHistory: [...(t.aiHistory || []), ...messages],
            }
          : t
      ),
    }));
  }, []);

  const deleteTask = useCallback(
    (taskId: string) => {
      if (currentUser?.role !== 'admin') return;
      setDb((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== taskId),
      }));
    },
    [currentUser]
  );

  const addDailyCheckIn = useCallback(
    (payload: { doneToday: string; workingOn: string; blockers: string }) => {
      if (!currentUser) return;
      const now = new Date().toISOString();
      const today = now.slice(0, 10);
      const entry: DailyCheckIn = {
        id: `chk-${Date.now()}`,
        userId: currentUser.id,
        date: today,
        doneToday: payload.doneToday.trim(),
        workingOn: payload.workingOn.trim(),
        blockers: payload.blockers.trim() || 'لا يوجد عوائق.',
        createdAt: now,
      };
      setDb((prev) => ({
        ...prev,
        checkIns: [entry, ...prev.checkIns],
        activities: [
          {
            id: `act-chk-${Date.now()}`,
            actorName: currentUser.fullName,
            action: 'سجّل المتابعة اليومية (Check-in)',
            detail: payload.doneToday.trim(),
            timestamp: now,
            department: currentUser.department,
          },
          ...prev.activities,
        ].slice(0, 40),
      }));
    },
    [currentUser]
  );

  const toggleEventChecklistItem = useCallback(
    (itemId: string) => {
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        eventChecklist: prev.eventChecklist.map((item) =>
          item.id === itemId
            ? {
                ...item,
                checked: !item.checked,
                checkedAt: !item.checked ? now : undefined,
                checkedBy: !item.checked ? currentUser?.fullName || 'الفريق' : undefined,
              }
            : item
        ),
      }));
    },
    [currentUser]
  );

  const addEventChecklistItem = useCallback(
    (payload: {
      title: string;
      phase: EventPhase;
      department: DepartmentId;
      ownerName: string;
      ownerPhone?: string;
      isCritical?: boolean;
    }) => {
      if (!payload.title.trim()) return;
      const newItem: EventChecklistItem = {
        id: `ev-${Date.now()}`,
        title: payload.title.trim(),
        phase: payload.phase,
        department: payload.department,
        ownerName: payload.ownerName.trim() || currentUser?.fullName || 'منسق اليوم',
        ownerPhone: payload.ownerPhone?.trim(),
        checked: false,
        isCritical: payload.isCritical,
      };
      setDb((prev) => ({
        ...prev,
        eventChecklist: [...prev.eventChecklist, newItem],
      }));
    },
    [currentUser]
  );

  const resetEventChecklist = useCallback(() => {
    setDb((prev) => ({
      ...prev,
      eventChecklist: prev.eventChecklist.map((item) => ({
        ...item,
        checked: false,
        checkedAt: undefined,
        checkedBy: undefined,
      })),
    }));
  }, []);

  const saveSOPTemplate = useCallback(
    (payload: { title: string; department: DepartmentId | 'all'; items: string[] }) => {
      const tpl: SOPTemplate = {
        id: `sop-${Date.now()}`,
        title: payload.title.trim(),
        department: payload.department,
        items: payload.items.map((i) => i.trim()).filter(Boolean),
        createdAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        sopTemplates: [tpl, ...prev.sopTemplates],
      }));
    },
    []
  );

  const deleteSOPTemplate = useCallback((templateId: string) => {
    setDb((prev) => ({
      ...prev,
      sopTemplates: prev.sopTemplates.filter((s) => s.id !== templateId),
    }));
  }, []);

  const updateAnnouncement = useCallback(
    (announcement: Omit<Announcement, 'id' | 'updatedAt'>) => {
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        announcement: {
          ...prev.announcement,
          ...announcement,
          updatedAt: now,
        },
        auditLogs: [
          makeAuditEntry(
            {
              id: currentUser?.id || 'user-admin',
              name: currentUser?.fullName || 'المدير',
              role: currentUser?.role || 'admin',
            },
            'settings_updated',
            'شريط الإعلانات المثبت',
            announcement.isActive ? `تفعيل إعلان: ${announcement.message.slice(0, 60)}` : 'إيقاف شريط الإعلانات.',
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));
    },
    [currentUser]
  );

  const markNotificationRead = useCallback((notificationId: string) => {
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === notificationId ? { ...n, read: true } : n
      ),
    }));
    setLivePopups((prev) => prev.filter((item) => item.id !== notificationId));
  }, [setDb]);

  const markAllNotificationsRead = useCallback(() => {
    if (!currentUser) return;
    const recipientKeys =
      currentUser.role === 'admin' || currentUser.role === 'team_lead'
        ? ['admin', currentUser.id]
        : [currentUser.id];
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        recipientKeys.includes(n.recipientId) ? { ...n, read: true } : n
      ),
    }));
    setLivePopups([]);
  }, [currentUser, setDb]);

  const clearReadNotifications = useCallback(() => {
    if (!currentUser) return;
    const recipientKeys =
      currentUser.role === 'admin' || currentUser.role === 'team_lead'
        ? ['admin', currentUser.id]
        : [currentUser.id];
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.filter(
        (n) => !(recipientKeys.includes(n.recipientId) && n.read)
      ),
    }));
  }, [currentUser, setDb]);

  const sendBroadcastNotification = useCallback(
    (input: BroadcastInput): { ok: boolean; count: number; error?: string } => {
      if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
        return { ok: false, count: 0, error: 'هذه الميزة متاحة للمدير العام أو قائد الفريق فقط.' };
      }
      const cleanTitle = input.title.trim();
      const cleanMessage = input.message.trim();
      if (!cleanTitle || !cleanMessage) {
        return { ok: false, count: 0, error: 'يرجى كتابة عنوان ونص التنبيه أولاً.' };
      }

      const recipientIds = getBroadcastRecipientIds(dbRef.current.users, input, currentUser.id);
      if (recipientIds.length === 0) {
        return { ok: false, count: 0, error: 'لا يوجد أعضاء نشطون مطابقون للنطاق المحدد.' };
      }

      const now = new Date().toISOString();
      const baseTs = Date.now();
      const created: AppNotification[] = recipientIds.map((recipientId, idx) => ({
        id: `notif-bc-${baseTs}-${idx}`,
        recipientId,
        title: cleanTitle,
        message: cleanMessage,
        type: 'broadcast',
        priority: input.priority,
        route: input.route || undefined,
        senderName: currentUser.fullName,
        read: false,
        createdAt: now,
      }));

      // Also save a read confirmation copy in sender's log & audit log
      setDb((prev) => ({
        ...prev,
        notifications: [...created, ...prev.notifications].slice(0, 150),
        auditLogs: [
          makeAuditEntry(
            { id: currentUser.id, name: currentUser.fullName, role: currentUser.role },
            'broadcast_sent',
            `${cleanTitle} (${recipientIds.length} مستلم)`,
            `${input.priority === 'urgent' ? '[عاجل] ' : ''}${cleanMessage}`,
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));

      // Show instant local feedback toast to sender
      pushLivePopup({
        id: `local-bc-confirm-${baseTs}`,
        recipientId: currentUser.id,
        title: `تم إرسال التنبيه إلى ${recipientIds.length} عضو`,
        message: `${cleanTitle} — وصل التنبيه فوراً إلى أجهزتهم.`,
        type: 'approved',
        priority: 'normal',
        read: true,
        createdAt: now,
      });
      if (notificationPrefs.soundEnabled) {
        playNotificationChime('success');
      }

      return { ok: true, count: recipientIds.length };
    },
    [currentUser, notificationPrefs.soundEnabled, pushLivePopup, setDb]
  );

  const triggerTestNotification = useCallback(async (): Promise<{ osDelivered: boolean }> => {
    const now = new Date().toISOString();
    const testNotif: AppNotification = {
      id: `test-notif-${Date.now()}`,
      recipientId: currentUser?.id || 'admin',
      title: 'اختبار نظام تنبيهات TEAM OS',
      message: 'ممتاز! التنبيهات المنبثقة وشريط إشعارات الجهاز تعمل بنجاح على جهازك الآن.',
      type: 'broadcast',
      priority: 'urgent',
      route: currentUser?.role === 'employee' ? '/workspace' : '/admin',
      senderName: 'TEAM OS',
      read: true,
      createdAt: now,
    };

    pushLivePopup(testNotif);
    if (notificationPrefs.soundEnabled) {
      playNotificationChime('standard');
    }
    if (notificationPrefs.vibrationEnabled) {
      triggerNotificationVibration(false);
    }

    const osDelivered = await dispatchOSNotification({
      title: testNotif.title,
      body: testNotif.message,
      route: testNotif.route,
      notificationId: testNotif.id,
      tag: 'teamos-test',
      urgent: false,
    });

    return { osDelivered };
  }, [currentUser, notificationPrefs.soundEnabled, notificationPrefs.vibrationEnabled, pushLivePopup]);

  const saveExecutiveReport = useCallback(
    (report: ExecutiveReportRecord) => {
      setDb((prev) => ({
        ...prev,
        reports: [report, ...prev.reports].slice(0, 10),
      }));
      triggerAutoWebhook('executive_report', 'تقرير تنفيذي بالذكاء الاصطناعي', report);
    },
    [triggerAutoWebhook, setDb]
  );

  const saveMorningBrief = useCallback((brief: MorningBriefRecord) => {
    setDb((prev) => ({
      ...prev,
      morningBrief: brief,
    }));
  }, [setDb]);

  const updateSettings = useCallback((partial: Partial<AppSettings>) => {
    setDb((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...partial },
    }));
  }, [setDb]);

  const importBackup = useCallback((rawJson: string) => {
    const res = storageService.importDatabaseJson(rawJson);
    if (res.ok) {
      setDb(res.data);
      return { ok: true };
    }
    return { ok: false, error: res.error };
  }, [setDb]);

  const resetDatabase = useCallback(() => {
    const fresh = storageService.resetToSeed();
    setDb(fresh);
  }, [setDb]);

  const value: TeamOSContextValue = {
    db,
    currentUser,
    storageMode,
    isCloudHydrating,
    syncError,
    unreadNotificationsCount,
    userNotifications,
    livePopups,
    notificationPrefs,
    blockedTasks,
    login,
    logout,
    completeOnboarding,
    createEmployee,
    resetEmployeePassword,
    toggleEmployeeStatus,
    deleteMember,
    updateAdminCredentials,
    createTask,
    dispatchDraftTasks,
    updateTaskStatus,
    updateTaskDeadline,
    flagTaskBlocker,
    resolveTaskBlocker,
    escalateTaskToAdmin,
    toggleChecklistItem,
    applySOPToTask,
    submitTaskWork,
    reviewTaskSubmission,
    appendTaskChat,
    deleteTask,
    addDailyCheckIn,
    toggleEventChecklistItem,
    addEventChecklistItem,
    resetEventChecklist,
    saveSOPTemplate,
    deleteSOPTemplate,
    updateAnnouncement,
    markNotificationRead,
    markAllNotificationsRead,
    clearReadNotifications,
    dismissLivePopup,
    updateNotificationPrefs,
    sendBroadcastNotification,
    triggerTestNotification,
    saveExecutiveReport,
    saveMorningBrief,
    updateSettings,
    importBackup,
    resetDatabase,
  };

  return <TeamOSContext.Provider value={value}>{children}</TeamOSContext.Provider>;
};

export function useTeamOS(): TeamOSContextValue {
  const ctx = useContext(TeamOSContext);
  if (!ctx) throw new Error('useTeamOS must be used within TeamOSProvider');
  return ctx;
}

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
  EscalationDeliveryLog,
  EventChecklistItem,
  EventHospitalityItem,
  EventIncidentLog,
  EventPhase,
  EventPostSummaryReport,
  EventRunOfShowItem,
  EventZoneAssignment,
  ExecutiveReportRecord,
  KnowledgeCategory,
  MeetingAISummary,
  MeetingRecord,
  MorningBriefRecord,
  NotificationPreferences,
  ProjectTrack,
  SOPTemplate,
  Task,
  TaskAttachment,
  TaskChatMessage,
  TaskComment,
  TaskImpact,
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
  buildMeetingRoomName,
  recordMeetingJoinAttendance,
} from '../utils/meetingLogic';
import {
  computeSmartDeadlineNotifications,
  evaluateAlertDelivery,
  getBroadcastRecipientIds,
  isUrgentNotification,
  resolveNotificationRoute,
} from '../utils/notificationLogic';
import {
  evaluateTieredEscalations,
  recordQrAttendanceCheckIn,
  type QrCheckInResult,
} from '../utils/operationsLogic';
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
    projectId?: string;
    assigneeId: string | null;
    priority: TaskPriority;
    impact?: TaskImpact;
    deadline: string;
    estimatedHours: number;
    definitionOfDone: string;
    checklist?: string[];
    dependsOnTaskIds?: string[];
    isFinancialOrVenueDecision?: boolean;
  }) => void;
  dispatchDraftTasks: (drafts: DraftTask[]) => number;
  updateTaskStatus: (taskId: string, status: TaskStatus) => void;
  updateTaskDeadline: (taskId: string, deadline: string) => void;
  updateTaskDetails: (
    taskId: string,
    patch: Partial<
      Pick<
        Task,
        | 'assigneeId'
        | 'projectId'
        | 'impact'
        | 'priority'
        | 'deadline'
        | 'actualHours'
        | 'delayReason'
        | 'dependsOnTaskIds'
        | 'isFinancialOrVenueDecision'
      >
    >
  ) => void;
  reassignTask: (taskId: string, toUserId: string | null, reasonAr?: string) => void;
  addTaskComment: (taskId: string, text: string) => void;
  addTaskAttachment: (
    taskId: string,
    payload: { label: string; url: string; kind: TaskAttachment['kind'] }
  ) => void;
  addTaskSubtask: (taskId: string, label: string) => void;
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
  createProject: (payload: {
    title: string;
    description: string;
    ownerId: string | null;
    startDate: string;
    targetDate: string;
    accentColor?: string;
  }) => void;
  updateProjectStatus: (projectId: string, status: ProjectTrack['status']) => void;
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
  updateRunOfShowStatus: (itemId: string, status: EventRunOfShowItem['status']) => void;
  addRunOfShowItem: (payload: Omit<EventRunOfShowItem, 'id' | 'status'>) => void;
  checkInQrAttendance: (payload: {
    qrCode: string;
    attendeeName: string;
    attendeeRole: 'staff' | 'trainee';
    isOnline?: boolean;
  }) => QrCheckInResult;
  updateZoneStatus: (
    zoneId: string,
    equipmentStatus: EventZoneAssignment['equipmentStatus'],
    equipmentNotes?: string
  ) => void;
  addHospitalityItem: (payload: Omit<EventHospitalityItem, 'id'>) => void;
  updateHospitalityStatus: (
    itemId: string,
    status: EventHospitalityItem['status'],
    actualCost?: number
  ) => void;
  logEventIncident: (payload: {
    title: string;
    severity: EventIncidentLog['severity'];
    zone: string;
    actionTaken?: string;
    isOnline?: boolean;
  }) => void;
  resolveEventIncident: (incidentId: string, actionTaken: string) => void;
  saveEventPostSummary: (report: EventPostSummaryReport) => void;
  syncOfflineEventLogs: () => number;
  saveSOPTemplate: (payload: {
    title: string;
    department: DepartmentId | 'all';
    category?: KnowledgeCategory;
    summary?: string;
    tags?: string[];
    version?: string;
    items: string[];
  }) => void;
  deleteSOPTemplate: (templateId: string) => void;
  createMeeting: (payload: {
    title: string;
    scheduledAt: string;
    department?: DepartmentId | 'all';
    projectId?: string;
    agenda: string[];
    invitedUserIds: string[];
    linkedTaskIds?: string[];
    isInstant?: boolean;
  }) => MeetingRecord | null;
  startInstantMeeting: (payload?: {
    title?: string;
    department?: DepartmentId | 'all';
    projectId?: string;
    agenda?: string[];
  }) => MeetingRecord | null;
  joinMeetingAttendance: (meetingId: string) => void;
  updateMeetingNotes: (meetingId: string, liveNotes: string) => void;
  toggleMeetingLinkedTask: (meetingId: string, taskId: string) => void;
  endMeeting: (meetingId: string) => void;
  saveMeetingAISummary: (meetingId: string, summary: MeetingAISummary) => void;
  markMeetingSummaryDispatched: (meetingId: string) => void;
  deleteMeeting: (meetingId: string) => void;
  runEscalationEngine: () => { createdCount: number; logs: EscalationDeliveryLog[] };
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
        onMeetings: (meetings) => {
          applyRemotePatch((prev) => ({ ...prev, meetings }));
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
            projects: meta.projects && meta.projects.length > 0 ? meta.projects : prev.projects,
            meetings: meta.meetings && meta.meetings.length > 0 ? meta.meetings : prev.meetings,
            checkIns: meta.checkIns ?? prev.checkIns,
            sopTemplates: meta.sopTemplates ?? prev.sopTemplates,
            eventChecklist: meta.eventChecklist ?? prev.eventChecklist,
            eventOps: meta.eventOps ?? prev.eventOps,
            escalationLogs: meta.escalationLogs ?? prev.escalationLogs,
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
      projectId?: string;
      assigneeId: string | null;
      priority: TaskPriority;
      impact?: TaskImpact;
      deadline: string;
      estimatedHours: number;
      definitionOfDone: string;
      checklist?: string[];
      dependsOnTaskIds?: string[];
      isFinancialOrVenueDecision?: boolean;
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
        projectId: payload.projectId,
        assigneeId: payload.assigneeId,
        priority: payload.priority,
        impact: payload.impact || 'medium',
        status: 'todo',
        deadline: payload.deadline,
        estimatedHours: payload.estimatedHours,
        definitionOfDone: payload.definitionOfDone.trim(),
        checklist: checklistItems,
        dependsOnTaskIds: payload.dependsOnTaskIds || [],
        isFinancialOrVenueDecision: payload.isFinancialOrVenueDecision,
        attachments: [],
        comments: [],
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
    [currentUser, setDb, triggerAutoWebhook]
  );

  const dispatchDraftTasks = useCallback(
    (drafts: DraftTask[]): number => {
      if (drafts.length === 0) return 0;
      const now = new Date().toISOString();
      const baseTs = Date.now();
      const assignedIds = drafts.map((_, idx) => `task-ai-${baseTs}-${idx}`);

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
          const taskId = assignedIds[idx];
          const mappedDeps = [
            ...(d.dependsOnTaskIds || []),
            ...(d.dependsOnIndices || [])
              .map((depIdx) => assignedIds[depIdx])
              .filter((id): id is string => Boolean(id) && id !== taskId),
          ];

          const built: Task = {
            id: taskId,
            title: d.title.trim(),
            description: d.description.trim(),
            department: d.department,
            projectId: d.projectId || prev.projects[0]?.id,
            assigneeId: fallbackAssignee,
            priority: d.priority,
            impact: d.impact || (d.priority === 'urgent' || d.priority === 'high' ? 'high' : 'medium'),
            status: 'todo',
            deadline: d.deadline,
            estimatedHours: d.estimatedHours,
            definitionOfDone: d.definitionOfDone.trim(),
            dependsOnTaskIds: Array.from(new Set(mappedDeps)),
            checklist: [],
            attachments: [],
            comments: [],
            revisionCount: 0,
            createdAt: now,
            updatedAt: now,
          };
          newTasks.push(built);

          if (fallbackAssignee) {
            newNotifs.push({
              id: `notif-ai-${baseTs}-${idx}`,
              recipientId: fallbackAssignee,
              title: 'مهمة جديدة من خطة مدير العمليات الذكي',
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
              `تم اعتماد وتوزيع ${newTasks.length} مهام تلقائياً على أقسام الفريق مع ربط الاعتماديات.`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
          activities: [
            {
              id: `act-ai-${baseTs}`,
              actorName: currentUser?.fullName || 'المدير',
              action: `اعتمد ووزّع ${newTasks.length} مهام بمدير العمليات AI`,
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
    [currentUser, setDb, triggerAutoWebhook]
  );

  const updateTaskDetails = useCallback(
    (
      taskId: string,
      patch: Partial<
        Pick<
          Task,
          | 'assigneeId'
          | 'projectId'
          | 'impact'
          | 'priority'
          | 'deadline'
          | 'actualHours'
          | 'delayReason'
          | 'dependsOnTaskIds'
          | 'isFinancialOrVenueDecision'
        >
      >
    ) => {
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId ? { ...t, ...patch, updatedAt: now } : t
        ),
      }));
    },
    [setDb]
  );

  const reassignTask = useCallback(
    (taskId: string, toUserId: string | null, reasonAr?: string) => {
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        if (!target) return prev;
        const toUser = prev.users.find((u) => u.id === toUserId);
        const notifs = [...prev.notifications];
        if (toUserId) {
          notifs.unshift({
            id: `notif-reass-${Date.now()}`,
            recipientId: toUserId,
            title: 'إعادة إسناد مهمة لموازنة الأحمال',
            message: `تم إسناد مهمة "${target.title}" إليك (${reasonAr || 'توجيه من الإدارة'}).`,
            type: 'task_assigned' as const,
            priority: 'normal' as const,
            taskId,
            route: '/workspace',
            senderName: currentUser?.fullName || 'المدير',
            read: false,
            createdAt: now,
          });
        }
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId ? { ...t, assigneeId: toUserId, updatedAt: now } : t
          ),
          notifications: notifs.slice(0, 150),
          auditLogs: [
            makeAuditEntry(
              {
                id: currentUser?.id || 'user-admin',
                name: currentUser?.fullName || 'المدير',
                role: currentUser?.role || 'admin',
              },
              'task_reassigned',
              target.title,
              `إعادة إسناد المهمة إلى ${toUser?.fullName || 'غير مسندة'}${reasonAr ? ` — ${reasonAr}` : ''}.`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
        };
      });
    },
    [currentUser, setDb]
  );

  const addTaskComment = useCallback(
    (taskId: string, text: string) => {
      const clean = text.trim();
      if (!clean || !currentUser) return;
      const now = new Date().toISOString();
      const comment: TaskComment = {
        id: `cm-${Date.now()}`,
        authorId: currentUser.id,
        authorName: currentUser.fullName,
        authorRole: currentUser.role,
        text: clean,
        createdAt: now,
      };
      setDb((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? { ...t, comments: [...(t.comments || []), comment], updatedAt: now }
            : t
        ),
      }));
    },
    [currentUser, setDb]
  );

  const addTaskAttachment = useCallback(
    (taskId: string, payload: { label: string; url: string; kind: TaskAttachment['kind'] }) => {
      const cleanUrl = payload.url.trim();
      if (!cleanUrl) return;
      const now = new Date().toISOString();
      const attachment: TaskAttachment = {
        id: `att-${Date.now()}`,
        label: payload.label.trim() || 'مرفق / إثبات عمل',
        url: cleanUrl,
        kind: payload.kind,
        addedBy: currentUser?.fullName || 'الفريق',
        createdAt: now,
      };
      setDb((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? { ...t, attachments: [...(t.attachments || []), attachment], updatedAt: now }
            : t
        ),
      }));
    },
    [currentUser, setDb]
  );

  const addTaskSubtask = useCallback(
    (taskId: string, label: string) => {
      const clean = label.trim();
      if (!clean) return;
      const now = new Date().toISOString();
      const item: ChecklistItem = {
        id: `sub-${Date.now()}`,
        label: clean,
        checked: false,
      };
      setDb((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? { ...t, checklist: [...t.checklist, item], updatedAt: now }
            : t
        ),
      }));
    },
    [setDb]
  );

  const createProject = useCallback(
    (payload: {
      title: string;
      description: string;
      ownerId: string | null;
      startDate: string;
      targetDate: string;
      accentColor?: string;
    }) => {
      if (!payload.title.trim()) return;
      const now = new Date().toISOString();
      setDb((prev) => {
        const nextNum = String((prev.projects?.length || 0) + 1).padStart(2, '0');
        const newProj: ProjectTrack = {
          id: `proj-${Date.now()}`,
          code: `PRJ-${nextNum}`,
          title: payload.title.trim(),
          description: payload.description.trim(),
          ownerId: payload.ownerId,
          status: 'active',
          startDate: payload.startDate,
          targetDate: payload.targetDate,
          accentColor: payload.accentColor || '#E11D84',
        };
        return {
          ...prev,
          projects: [newProj, ...(prev.projects || [])],
          auditLogs: [
            makeAuditEntry(
              {
                id: currentUser?.id || 'user-admin',
                name: currentUser?.fullName || 'المدير',
                role: currentUser?.role || 'admin',
              },
              'project_updated',
              newProj.title,
              `إنشاء مسار مشروع جديد (${newProj.code}) حتى ${newProj.targetDate}.`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
        };
      });
    },
    [currentUser, setDb]
  );

  const updateProjectStatus = useCallback(
    (projectId: string, status: ProjectTrack['status']) => {
      setDb((prev) => ({
        ...prev,
        projects: (prev.projects || []).map((p) =>
          p.id === projectId ? { ...p, status } : p
        ),
      }));
    },
    [setDb]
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

  const updateRunOfShowStatus = useCallback(
    (itemId: string, status: EventRunOfShowItem['status']) => {
      setDb((prev) => ({
        ...prev,
        eventOps: {
          ...prev.eventOps,
          runOfShow: prev.eventOps.runOfShow.map((item) =>
            item.id === itemId ? { ...item, status } : item
          ),
        },
      }));
    },
    [setDb]
  );

  const addRunOfShowItem = useCallback(
    (payload: Omit<EventRunOfShowItem, 'id' | 'status'>) => {
      if (!payload.title.trim()) return;
      const item: EventRunOfShowItem = {
        ...payload,
        id: `ros-${Date.now()}`,
        title: payload.title.trim(),
        status: 'upcoming',
      };
      setDb((prev) => ({
        ...prev,
        eventOps: {
          ...prev.eventOps,
          runOfShow: [...prev.eventOps.runOfShow, item].sort((a, b) =>
            a.startTime.localeCompare(b.startTime)
          ),
        },
      }));
    },
    [setDb]
  );

  const checkInQrAttendance = useCallback(
    (payload: {
      qrCode: string;
      attendeeName: string;
      attendeeRole: 'staff' | 'trainee';
      isOnline?: boolean;
    }): QrCheckInResult => {
      const online = typeof payload.isOnline === 'boolean' ? payload.isOnline : navigator.onLine;
      const currentEventOps = dbRef.current.eventOps;
      const res = recordQrAttendanceCheckIn(currentEventOps.attendanceLogs, {
        eventId: currentEventOps.eventId,
        qrCode: payload.qrCode,
        attendeeName: payload.attendeeName,
        attendeeRole: payload.attendeeRole,
        checkedInBy: currentUser?.fullName || 'فريق الاستقبال',
        isOnline: online,
      });

      if (!res.ok || !res.entry) return res;
      const entry = res.entry;
      setDb((prev) => ({
        ...prev,
        eventOps: {
          ...prev.eventOps,
          attendanceLogs: [entry, ...prev.eventOps.attendanceLogs],
          lastSyncedAt: online ? entry.checkedInAt : prev.eventOps.lastSyncedAt,
        },
        auditLogs: [
          makeAuditEntry(
            {
              id: currentUser?.id || 'staff',
              name: currentUser?.fullName || 'الاستقبال',
              role: currentUser?.role || 'employee',
            },
            'attendance_checkin',
            `${entry.attendeeName} (${entry.qrCode})`,
            `تسجيل حضور QR (${entry.attendeeRole === 'staff' ? 'فريق' : 'متدرب'})${entry.recordedOffline ? ' — تم الحفظ أوفلاين' : ' — متزامن لحظياً'}.`,
            entry.checkedInAt
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));
      return res;
    },
    [currentUser, setDb]
  );

  const updateZoneStatus = useCallback(
    (
      zoneId: string,
      equipmentStatus: EventZoneAssignment['equipmentStatus'],
      equipmentNotes?: string
    ) => {
      setDb((prev) => ({
        ...prev,
        eventOps: {
          ...prev.eventOps,
          zones: prev.eventOps.zones.map((z) =>
            z.id === zoneId
              ? {
                  ...z,
                  equipmentStatus,
                  equipmentNotes: equipmentNotes !== undefined ? equipmentNotes : z.equipmentNotes,
                }
              : z
          ),
        },
      }));
    },
    [setDb]
  );

  const addHospitalityItem = useCallback(
    (payload: Omit<EventHospitalityItem, 'id'>) => {
      if (!payload.item.trim()) return;
      const item: EventHospitalityItem = {
        ...payload,
        id: `hosp-${Date.now()}`,
        item: payload.item.trim(),
      };
      setDb((prev) => ({
        ...prev,
        eventOps: {
          ...prev.eventOps,
          hospitality: [item, ...prev.eventOps.hospitality],
        },
      }));
    },
    [setDb]
  );

  const updateHospitalityStatus = useCallback(
    (itemId: string, status: EventHospitalityItem['status'], actualCost?: number) => {
      setDb((prev) => ({
        ...prev,
        eventOps: {
          ...prev.eventOps,
          hospitality: prev.eventOps.hospitality.map((h) =>
            h.id === itemId
              ? {
                  ...h,
                  status,
                  actualCost: typeof actualCost === 'number' ? actualCost : h.actualCost,
                }
              : h
          ),
        },
      }));
    },
    [setDb]
  );

  const logEventIncident = useCallback(
    (payload: {
      title: string;
      severity: EventIncidentLog['severity'];
      zone: string;
      actionTaken?: string;
      isOnline?: boolean;
    }) => {
      if (!payload.title.trim()) return;
      const now = new Date().toISOString();
      const online = typeof payload.isOnline === 'boolean' ? payload.isOnline : navigator.onLine;
      const incident: EventIncidentLog = {
        id: `inc-${Date.now()}`,
        title: payload.title.trim(),
        severity: payload.severity,
        zone: payload.zone.trim() || 'القاعة الرئيسية',
        reportedBy: currentUser?.fullName || 'عضو الفريق',
        status: payload.severity === 'critical' ? 'escalated' : 'open',
        actionTaken: payload.actionTaken?.trim(),
        createdAt: now,
        recordedOffline: !online,
      };
      setDb((prev) => {
        const nextNotifs = [...prev.notifications];
        if (payload.severity === 'critical' || payload.severity === 'medium') {
          nextNotifs.unshift({
            id: `notif-inc-${Date.now()}`,
            recipientId: 'admin',
            title:
              payload.severity === 'critical'
                ? 'طارئ حرج في يوم الإيفنت!'
                : 'بلاغ تشغيلي في القاعة',
            message: `${incident.title} — (${incident.zone}) بواسطة ${incident.reportedBy}.`,
            type: 'escalation' as const,
            priority: payload.severity === 'critical' ? ('urgent' as const) : ('normal' as const),
            route: '/admin/event-day',
            senderName: incident.reportedBy,
            read: false,
            createdAt: now,
          });
        }
        return {
          ...prev,
          eventOps: {
            ...prev.eventOps,
            incidents: [incident, ...prev.eventOps.incidents],
          },
          notifications: nextNotifs.slice(0, 150),
          auditLogs: [
            makeAuditEntry(
              {
                id: currentUser?.id || 'staff',
                name: currentUser?.fullName || 'الفريق',
                role: currentUser?.role || 'employee',
              },
              'incident_logged',
              incident.title,
              `بلاغ طارئ (${incident.severity}) في ${incident.zone}.`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
        };
      });
    },
    [currentUser, setDb]
  );

  const resolveEventIncident = useCallback(
    (incidentId: string, actionTaken: string) => {
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        eventOps: {
          ...prev.eventOps,
          incidents: prev.eventOps.incidents.map((inc) =>
            inc.id === incidentId
              ? {
                  ...inc,
                  status: 'resolved',
                  actionTaken: actionTaken.trim() || inc.actionTaken || 'تمت المعالجة الميدانية.',
                  resolvedAt: now,
                }
              : inc
          ),
        },
      }));
    },
    [setDb]
  );

  const saveEventPostSummary = useCallback(
    (report: EventPostSummaryReport) => {
      setDb((prev) => ({
        ...prev,
        eventOps: {
          ...prev.eventOps,
          postSummary: report,
        },
      }));
    },
    [setDb]
  );

  const syncOfflineEventLogs = useCallback((): number => {
    const now = new Date().toISOString();
    const offlineCount =
      dbRef.current.eventOps.attendanceLogs.filter((a) => a.recordedOffline && !a.syncedAt).length +
      dbRef.current.eventOps.incidents.filter((i) => i.recordedOffline).length;

    setDb((prev) => ({
      ...prev,
      eventOps: {
        ...prev.eventOps,
        lastSyncedAt: now,
        attendanceLogs: prev.eventOps.attendanceLogs.map((a) =>
          a.recordedOffline && !a.syncedAt ? { ...a, syncedAt: now } : a
        ),
        incidents: prev.eventOps.incidents.map((i) =>
          i.recordedOffline ? { ...i, recordedOffline: false } : i
        ),
      },
    }));
    return offlineCount;
  }, [setDb]);

  const saveSOPTemplate = useCallback(
    (payload: {
      title: string;
      department: DepartmentId | 'all';
      category?: KnowledgeCategory;
      summary?: string;
      tags?: string[];
      version?: string;
      items: string[];
    }) => {
      const now = new Date().toISOString();
      const tpl: SOPTemplate = {
        id: `sop-${Date.now()}`,
        title: payload.title.trim(),
        department: payload.department,
        category: payload.category || 'sop',
        summary: payload.summary?.trim() || '',
        approvedBy: currentUser?.fullName || 'إسلام سعيد',
        version: payload.version?.trim() || 'v1.0',
        tags: payload.tags?.filter(Boolean) || [],
        items: payload.items.map((i) => i.trim()).filter(Boolean),
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        sopTemplates: [tpl, ...prev.sopTemplates],
        auditLogs: [
          makeAuditEntry(
            {
              id: currentUser?.id || 'user-admin',
              name: currentUser?.fullName || 'المدير',
              role: currentUser?.role || 'admin',
            },
            'sop_updated',
            tpl.title,
            `إضافة مستند معرفة جديد (${tpl.category}) في مركز المعرفة والتشغيل.`,
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));
    },
    [currentUser, setDb]
  );

  const deleteSOPTemplate = useCallback(
    (templateId: string) => {
      setDb((prev) => ({
        ...prev,
        sopTemplates: prev.sopTemplates.filter((s) => s.id !== templateId),
      }));
    },
    [setDb]
  );

  const createMeeting = useCallback(
    (payload: {
      title: string;
      scheduledAt: string;
      department?: DepartmentId | 'all';
      projectId?: string;
      agenda: string[];
      invitedUserIds: string[];
      linkedTaskIds?: string[];
      isInstant?: boolean;
    }): MeetingRecord | null => {
      if (!currentUser || !payload.title.trim()) return null;
      const now = new Date().toISOString();
      const id = `meet-${Date.now()}`;
      const roomName = buildMeetingRoomName(id);
      const isInstant = Boolean(payload.isInstant);
      const cleanAgenda = payload.agenda.map((a) => a.trim()).filter(Boolean);

      const newMeeting: MeetingRecord = {
        id,
        roomName,
        title: payload.title.trim(),
        status: isInstant ? 'live' : 'scheduled',
        isInstant,
        scheduledAt: payload.scheduledAt || now,
        startedAt: isInstant ? now : undefined,
        createdByUserId: currentUser.id,
        createdByName: currentUser.fullName,
        department: payload.department || 'all',
        projectId: payload.projectId || undefined,
        agenda: cleanAgenda,
        invitedUserIds: payload.invitedUserIds || [],
        linkedTaskIds: payload.linkedTaskIds || [],
        liveNotes: '',
        attendees: isInstant
          ? [
              {
                userId: currentUser.id,
                fullName: currentUser.fullName,
                role: currentUser.role,
                department: currentUser.department,
                joinedAt: now,
              },
            ]
          : [],
        createdAt: now,
        updatedAt: now,
      };

      setDb((prev) => {
        const recipients = prev.users.filter((u) => {
          if (u.status !== 'active' || u.id === currentUser.id) return false;
          if (payload.invitedUserIds && payload.invitedUserIds.length > 0) {
            return payload.invitedUserIds.includes(u.id);
          }
          if (!payload.department || payload.department === 'all') return true;
          return u.department === payload.department || u.role === 'team_lead' || u.role === 'admin';
        });

        const baseTs = Date.now();
        const notifs: AppNotification[] = recipients.map((u, idx) => ({
          id: `notif-meet-${baseTs}-${idx}`,
          recipientId: u.id,
          title: isInstant ? 'اجتماع فوري مباشر الآن — TEAM OS Meet' : 'دعوة لاجتماع فريق مجدول',
          message: isInstant
            ? `بدأ ${currentUser.fullName} اجتماعاً فورياً: "${newMeeting.title}" — اضغط للانضمام الآن.`
            : `تم جدولة اجتماع "${newMeeting.title}" بواسطة ${currentUser.fullName}.`,
          type: 'broadcast' as const,
          priority: isInstant ? ('urgent' as const) : ('normal' as const),
          route: `/meet/${newMeeting.id}`,
          senderName: currentUser.fullName,
          read: false,
          createdAt: now,
        }));

        const nextAnnouncement = isInstant
          ? {
              ...prev.announcement,
              message: `اجتماع فوري مباشر الآن: ${newMeeting.title} — انضم فوراً عبر بوابة الاجتماعات TEAM OS Meet.`,
              linkUrl: `/meet/${newMeeting.id}`,
              linkLabel: 'انضمام للاجتماع الآن',
              isActive: true,
              updatedAt: now,
            }
          : prev.announcement;

        return {
          ...prev,
          meetings: [newMeeting, ...(prev.meetings || [])].slice(0, 60),
          announcement: nextAnnouncement,
          notifications: [...notifs, ...prev.notifications].slice(0, 150),
          auditLogs: [
            makeAuditEntry(
              { id: currentUser.id, name: currentUser.fullName, role: currentUser.role },
              'meeting_created',
              newMeeting.title,
              isInstant
                ? `إطلاق اجتماع فوري مباشر (${roomName}) وإشعار ${recipients.length} عضو.`
                : `جدولة اجتماع جديد (${roomName}) لعدد ${recipients.length} عضو.`,
              now
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
          activities: [
            {
              id: `act-meet-${baseTs}`,
              actorName: currentUser.fullName,
              action: isInstant ? 'أطلق اجتماعاً فورياً الآن' : 'جدول اجتماع فريق جديد',
              detail: newMeeting.title,
              timestamp: now,
            },
            ...prev.activities,
          ].slice(0, 40),
        };
      });

      return newMeeting;
    },
    [currentUser, setDb]
  );

  const startInstantMeeting = useCallback(
    (payload?: {
      title?: string;
      department?: DepartmentId | 'all';
      projectId?: string;
      agenda?: string[];
    }): MeetingRecord | null => {
      const now = new Date().toISOString();
      const defaultTitle =
        payload?.title?.trim() ||
        `اجتماع تشغيل فوري — ${new Date().toLocaleTimeString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit',
        })}`;
      return createMeeting({
        title: defaultTitle,
        scheduledAt: now,
        department: payload?.department || 'all',
        projectId: payload?.projectId,
        agenda: payload?.agenda?.length
          ? payload.agenda
          : ['مراجعة المستجدات الفورية', 'إزالة أي عوائق مفتوحة', 'تأكيد أولويات اليوم'],
        invitedUserIds: [],
        linkedTaskIds: dbRef.current.tasks
          .filter((t) => t.status !== 'completed' && (t.blocked || t.priority === 'urgent'))
          .slice(0, 5)
          .map((t) => t.id),
        isInstant: true,
      });
    },
    [createMeeting]
  );

  const joinMeetingAttendance = useCallback(
    (meetingId: string) => {
      if (!currentUser) return;
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        meetings: (prev.meetings || []).map((m) => {
          if (m.id !== meetingId) return m;
          const nextAttendees = recordMeetingJoinAttendance(m.attendees || [], currentUser, now);
          const nextStatus = m.status === 'scheduled' ? 'live' : m.status;
          return {
            ...m,
            status: nextStatus,
            startedAt: m.startedAt || now,
            attendees: nextAttendees,
            updatedAt: now,
          };
        }),
      }));
    },
    [currentUser, setDb]
  );

  const updateMeetingNotes = useCallback(
    (meetingId: string, liveNotes: string) => {
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        meetings: (prev.meetings || []).map((m) =>
          m.id === meetingId ? { ...m, liveNotes, updatedAt: now } : m
        ),
      }));
    },
    [setDb]
  );

  const toggleMeetingLinkedTask = useCallback(
    (meetingId: string, taskId: string) => {
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        meetings: (prev.meetings || []).map((m) => {
          if (m.id !== meetingId) return m;
          const current = m.linkedTaskIds || [];
          const next = current.includes(taskId)
            ? current.filter((id) => id !== taskId)
            : [...current, taskId];
          return { ...m, linkedTaskIds: next, updatedAt: now };
        }),
      }));
    },
    [setDb]
  );

  const endMeeting = useCallback(
    (meetingId: string) => {
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = (prev.meetings || []).find((m) => m.id === meetingId);
        return {
          ...prev,
          meetings: (prev.meetings || []).map((m) =>
            m.id === meetingId
              ? { ...m, status: 'ended', endedAt: now, updatedAt: now }
              : m
          ),
          auditLogs: target
            ? [
                makeAuditEntry(
                  {
                    id: currentUser?.id || 'user-admin',
                    name: currentUser?.fullName || 'المدير',
                    role: currentUser?.role || 'admin',
                  },
                  'meeting_ended',
                  target.title,
                  `إنهاء الاجتماع وأرشفته بحضور ${(target.attendees || []).length} مشاركين.`,
                  now
                ),
                ...prev.auditLogs,
              ].slice(0, 150)
            : prev.auditLogs,
        };
      });
    },
    [currentUser, setDb]
  );

  const saveMeetingAISummary = useCallback(
    (meetingId: string, summary: MeetingAISummary) => {
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        meetings: (prev.meetings || []).map((m) =>
          m.id === meetingId ? { ...m, aiSummary: summary, updatedAt: now } : m
        ),
      }));
    },
    [setDb]
  );

  const markMeetingSummaryDispatched = useCallback(
    (meetingId: string) => {
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        meetings: (prev.meetings || []).map((m) =>
          m.id === meetingId && m.aiSummary
            ? {
                ...m,
                aiSummary: { ...m.aiSummary, dispatchedToTasks: true },
                updatedAt: now,
              }
            : m
        ),
      }));
    },
    [setDb]
  );

  const deleteMeeting = useCallback(
    (meetingId: string) => {
      if (currentUser?.role !== 'admin') return;
      setDb((prev) => ({
        ...prev,
        meetings: (prev.meetings || []).filter((m) => m.id !== meetingId),
      }));
    },
    [currentUser, setDb]
  );

  const runEscalationEngine = useCallback((): {
    createdCount: number;
    logs: EscalationDeliveryLog[];
  } => {
    const currentDb = dbRef.current;
    const { newLogs, newNotifications } = evaluateTieredEscalations({
      tasks: currentDb.tasks,
      users: currentDb.users,
      existingLogs: currentDb.escalationLogs || [],
      webhookConfigured: Boolean(currentDb.settings.webhookUrl?.trim()),
    });

    if (newLogs.length > 0) {
      setDb((prev) => ({
        ...prev,
        escalationLogs: [...newLogs, ...(prev.escalationLogs || [])].slice(0, 120),
        notifications: [...newNotifications, ...prev.notifications].slice(0, 150),
      }));
    }

    return { createdCount: newLogs.length, logs: newLogs };
  }, [setDb]);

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
    updateTaskDetails,
    reassignTask,
    addTaskComment,
    addTaskAttachment,
    addTaskSubtask,
    flagTaskBlocker,
    resolveTaskBlocker,
    escalateTaskToAdmin,
    toggleChecklistItem,
    applySOPToTask,
    submitTaskWork,
    reviewTaskSubmission,
    appendTaskChat,
    deleteTask,
    createProject,
    updateProjectStatus,
    addDailyCheckIn,
    toggleEventChecklistItem,
    addEventChecklistItem,
    resetEventChecklist,
    updateRunOfShowStatus,
    addRunOfShowItem,
    checkInQrAttendance,
    updateZoneStatus,
    addHospitalityItem,
    updateHospitalityStatus,
    logEventIncident,
    resolveEventIncident,
    saveEventPostSummary,
    syncOfflineEventLogs,
    saveSOPTemplate,
    deleteSOPTemplate,
    createMeeting,
    startInstantMeeting,
    joinMeetingAttendance,
    updateMeetingNotes,
    toggleMeetingLinkedTask,
    endMeeting,
    saveMeetingAISummary,
    markMeetingSummaryDispatched,
    deleteMeeting,
    runEscalationEngine,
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

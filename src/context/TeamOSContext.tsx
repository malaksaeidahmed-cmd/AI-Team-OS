import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Announcement,
  AppNotification,
  AppSettings,
  AttendeeTicket,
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
  EventRecord,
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
import { createCleanProductionDatabase, createEmptyEventOps } from '../services/seedData';
import { storageService, type WebhookEventType } from '../services/storageService';
import {
  applyProjectDeletion,
  confirmTicketCheckIn,
  generateNextProjectCode,
  generateUniqueTicketSerial,
  toggleTeamEventAttendance,
  validateAdminCredentialsUpdate,
  type BulkAttendeeRow,
} from '../utils/eventTicketLogic';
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
    fullName: string,
    confirmPassword?: string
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
    code?: string;
    description: string;
    ownerId: string | null;
    department?: DepartmentId | 'all';
    priority?: TaskPriority;
    startDate: string;
    targetDate: string;
    accentColor?: string;
  }) => ProjectTrack | null;
  updateProject: (
    projectId: string,
    patch: Partial<
      Pick<
        ProjectTrack,
        'title' | 'code' | 'description' | 'ownerId' | 'department' | 'priority' | 'status' | 'startDate' | 'targetDate' | 'accentColor'
      >
    >
  ) => void;
  updateProjectStatus: (projectId: string, status: ProjectTrack['status']) => void;
  deleteProject: (
    projectId: string,
    deleteTasks: boolean
  ) => { ok: boolean; affectedTasksCount: number; error?: string };
  addDailyCheckIn: (payload: { doneToday: string; workingOn: string; blockers: string }) => void;
  createEvent: (payload: {
    title: string;
    eventDate: string;
    venueName: string;
    expectedAttendees: number;
    brief: string;
    runOfShow?: EventRunOfShowItem[];
    checklist?: EventChecklistItem[];
    zones?: EventZoneAssignment[];
  }) => EventRecord | null;
  setActiveEvent: (eventId: string | null) => void;
  updateEvent: (
    eventId: string,
    patch: Partial<Pick<EventRecord, 'title' | 'eventDate' | 'venueName' | 'expectedAttendees' | 'brief' | 'status'>>
  ) => void;
  deleteEvent: (eventId: string) => void;
  toggleTeamEventAttendanceAction: (
    eventId: string,
    userId: string,
    mode?: 'check_in' | 'check_out' | 'auto'
  ) => { ok: boolean; action?: 'checked_in' | 'checked_out'; error?: string };
  issueAttendeeTicket: (
    eventId: string,
    payload: {
      fullName: string;
      phone: string;
      email: string;
      category: string;
      notes?: string;
    }
  ) => { ok: boolean; ticket?: AttendeeTicket; error?: string };
  issueBulkAttendeeTickets: (
    eventId: string,
    rows: BulkAttendeeRow[]
  ) => { ok: boolean; createdCount: number; tickets: AttendeeTicket[]; error?: string };
  deleteAttendeeTicket: (ticketId: string) => void;
  confirmAttendeeTicketCheckIn: (
    ticketId: string
  ) => { ok: boolean; ticket?: AttendeeTicket; error?: string };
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
  updateMeeting: (
    meetingId: string,
    patch: Partial<Pick<MeetingRecord, 'title' | 'scheduledAt' | 'department' | 'agenda' | 'projectId'>>
  ) => void;
  pinMeetingToBanner: (meetingId: string) => void;
  unpinAnnouncement: () => void;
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
  cleanProductionReset: () => Promise<{ ok: boolean; error?: string }>;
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
        await storageService.seedFirestoreIfEmpty(createCleanProductionDatabase());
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
        onEvents: (events) => {
          applyRemotePatch((prev) => ({
            ...prev,
            events,
            activeEventId:
              prev.activeEventId && events.some((e) => e.id === prev.activeEventId)
                ? prev.activeEventId
                : events[0]?.id ?? null,
          }));
        },
        onTickets: (tickets) => {
          applyRemotePatch((prev) => ({ ...prev, tickets }));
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
            projects: meta.projects !== undefined ? meta.projects : prev.projects,
            meetings: meta.meetings !== undefined ? meta.meetings : prev.meetings,
            events: meta.events !== undefined ? meta.events : prev.events,
            activeEventId:
              meta.activeEventId !== undefined
                ? meta.activeEventId
                : prev.activeEventId,
            tickets: meta.tickets !== undefined ? meta.tickets : prev.tickets,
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
    (username: string, newPassword: string, fullName: string, confirmPassword?: string) => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'صلاحية تعديل بيانات النظام للمدير فقط.' };
      }
      const validation = validateAdminCredentialsUpdate({
        username,
        fullName,
        newPassword,
        confirmPassword: confirmPassword !== undefined ? confirmPassword : newPassword,
        existingUsernames: dbRef.current.users.map((u) => u.username),
        currentUsername: currentUser.username,
      });
      if (!validation.ok) {
        return validation;
      }
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id
            ? {
                ...u,
                username: validation.cleanUsername,
                fullName: validation.cleanFullName,
                password: newPassword ? newPassword : u.password,
              }
            : u
        ),
        auditLogs: [
          makeAuditEntry(
            { id: currentUser.id, name: validation.cleanFullName, role: 'admin' },
            'settings_updated',
            `@${validation.cleanUsername}`,
            newPassword
              ? 'تحديث بيانات وكلمة مرور حساب المدير العام.'
              : 'تحديث الاسم واسم المستخدم لحساب المدير العام.',
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));
      return { ok: true };
    },
    [currentUser, setDb]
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
      code?: string;
      description: string;
      ownerId: string | null;
      department?: DepartmentId | 'all';
      priority?: TaskPriority;
      startDate: string;
      targetDate: string;
      accentColor?: string;
    }): ProjectTrack | null => {
      if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
        return null;
      }
      if (!payload.title.trim()) return null;
      const now = new Date().toISOString();
      const autoCode = generateNextProjectCode(dbRef.current.projects || []);
      const cleanCode = (payload.code || autoCode).trim().toUpperCase() || autoCode;
      const newProj: ProjectTrack = {
        id: `proj-${Date.now()}`,
        code: cleanCode,
        title: payload.title.trim(),
        description: payload.description.trim(),
        ownerId: payload.ownerId,
        department: payload.department || 'all',
        priority: payload.priority || 'high',
        status: 'active',
        startDate: payload.startDate,
        targetDate: payload.targetDate,
        accentColor: payload.accentColor || '#E11D84',
      };
      setDb((prev) => ({
        ...prev,
        projects: [newProj, ...(prev.projects || [])],
        auditLogs: [
          makeAuditEntry(
            {
              id: currentUser.id,
              name: currentUser.fullName,
              role: currentUser.role,
            },
            'project_updated',
            newProj.title,
            `إنشاء مشروع جديد (${newProj.code}) حتى ${newProj.targetDate}.`,
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));
      return newProj;
    },
    [currentUser, setDb]
  );

  const updateProject = useCallback(
    (
      projectId: string,
      patch: Partial<
        Pick<
          ProjectTrack,
          'title' | 'code' | 'description' | 'ownerId' | 'department' | 'priority' | 'status' | 'startDate' | 'targetDate' | 'accentColor'
        >
      >
    ) => {
      if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
        return;
      }
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = (prev.projects || []).find((p) => p.id === projectId);
        if (!target) return prev;
        return {
          ...prev,
          projects: (prev.projects || []).map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  ...patch,
                  title: patch.title !== undefined ? patch.title.trim() || p.title : p.title,
                  code: patch.code !== undefined ? patch.code.trim().toUpperCase() || p.code : p.code,
                }
              : p
          ),
          auditLogs: [
            makeAuditEntry(
              { id: currentUser.id, name: currentUser.fullName, role: currentUser.role },
              'project_updated',
              patch.title?.trim() || target.title,
              `تعديل بيانات المشروع (${patch.code || target.code}).`,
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

  const deleteProject = useCallback(
    (
      projectId: string,
      deleteTasks: boolean
    ): { ok: boolean; affectedTasksCount: number; error?: string } => {
      if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
        return { ok: false, affectedTasksCount: 0, error: 'صلاحية حذف المشاريع للإدارة وقادة الفريق فقط.' };
      }
      const target = (dbRef.current.projects || []).find((p) => p.id === projectId);
      if (!target) {
        return { ok: false, affectedTasksCount: 0, error: 'المشروع غير موجود.' };
      }
      const now = new Date().toISOString();
      const { nextProjects, nextTasks, affectedTasksCount } = applyProjectDeletion(
        dbRef.current.projects || [],
        dbRef.current.tasks || [],
        projectId,
        deleteTasks,
        now
      );
      setDb((prev) => ({
        ...prev,
        projects: nextProjects,
        tasks: nextTasks,
        auditLogs: [
          makeAuditEntry(
            { id: currentUser.id, name: currentUser.fullName, role: currentUser.role },
            'project_deleted',
            `${target.title} (${target.code})`,
            deleteTasks
              ? `حذف المشروع نهائياً مع حذف ${affectedTasksCount} مهمة مرتبطة.`
              : `حذف المشروع مع فك ارتباط ${affectedTasksCount} مهمة والإبقاء عليها.`,
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));
      return { ok: true, affectedTasksCount };
    },
    [currentUser, setDb]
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

  const createEvent = useCallback(
    (payload: {
      title: string;
      eventDate: string;
      venueName: string;
      expectedAttendees: number;
      brief: string;
      runOfShow?: EventRunOfShowItem[];
      checklist?: EventChecklistItem[];
      zones?: EventZoneAssignment[];
    }): EventRecord | null => {
      if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
        return null;
      }
      if (!payload.title.trim()) return null;
      const now = new Date().toISOString();
      const newEvent: EventRecord = {
        id: `evt-${Date.now()}`,
        title: payload.title.trim(),
        eventDate: payload.eventDate || now.slice(0, 10),
        venueName: payload.venueName.trim() || 'القاعة الرئيسية',
        expectedAttendees: Math.max(1, Number(payload.expectedAttendees) || 50),
        brief: payload.brief.trim(),
        status: 'upcoming',
        checklist: payload.checklist || [],
        runOfShow: payload.runOfShow || [],
        zones: payload.zones || [],
        hospitality: [],
        incidents: [],
        teamAttendance: [],
        attendanceLogs: [],
        createdBy: currentUser.fullName,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        events: [newEvent, ...(prev.events || [])],
        activeEventId: newEvent.id,
        eventChecklist: newEvent.checklist,
        eventOps: {
          eventId: newEvent.id,
          eventTitle: newEvent.title,
          eventDate: newEvent.eventDate,
          venueName: newEvent.venueName,
          runOfShow: newEvent.runOfShow,
          attendanceLogs: [],
          zones: newEvent.zones,
          hospitality: [],
          incidents: [],
          lastSyncedAt: now,
        },
        auditLogs: [
          makeAuditEntry(
            { id: currentUser.id, name: currentUser.fullName, role: currentUser.role },
            'event_created',
            newEvent.title,
            `إنشاء إيفنت جديد بتاريخ ${newEvent.eventDate} في ${newEvent.venueName}.`,
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));
      return newEvent;
    },
    [currentUser, setDb]
  );

  const setActiveEvent = useCallback(
    (eventId: string | null) => {
      setDb((prev) => {
        const target = (prev.events || []).find((e) => e.id === eventId) || null;
        return {
          ...prev,
          activeEventId: target ? target.id : null,
          eventChecklist: target ? target.checklist : [],
          eventOps: target
            ? {
                eventId: target.id,
                eventTitle: target.title,
                eventDate: target.eventDate,
                venueName: target.venueName,
                runOfShow: target.runOfShow,
                attendanceLogs: target.attendanceLogs,
                zones: target.zones,
                hospitality: target.hospitality,
                incidents: target.incidents,
                postSummary: target.postSummary,
                lastSyncedAt: target.updatedAt,
              }
            : createEmptyEventOps(),
        };
      });
    },
    [setDb]
  );

  const updateEvent = useCallback(
    (
      eventId: string,
      patch: Partial<
        Pick<EventRecord, 'title' | 'eventDate' | 'venueName' | 'expectedAttendees' | 'brief' | 'status'>
      >
    ) => {
      if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
        return;
      }
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        events: (prev.events || []).map((e) =>
          e.id === eventId ? { ...e, ...patch, updatedAt: now } : e
        ),
      }));
    },
    [currentUser, setDb]
  );

  const deleteEvent = useCallback(
    (eventId: string) => {
      if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
        return;
      }
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = (prev.events || []).find((e) => e.id === eventId);
        const remaining = (prev.events || []).filter((e) => e.id !== eventId);
        const nextActive =
          prev.activeEventId === eventId ? remaining[0] || null : remaining.find((e) => e.id === prev.activeEventId) || remaining[0] || null;
        return {
          ...prev,
          events: remaining,
          activeEventId: nextActive ? nextActive.id : null,
          tickets: (prev.tickets || []).filter((t) => t.eventId !== eventId),
          eventChecklist: nextActive ? nextActive.checklist : [],
          eventOps: nextActive
            ? {
                eventId: nextActive.id,
                eventTitle: nextActive.title,
                eventDate: nextActive.eventDate,
                venueName: nextActive.venueName,
                runOfShow: nextActive.runOfShow,
                attendanceLogs: nextActive.attendanceLogs,
                zones: nextActive.zones,
                hospitality: nextActive.hospitality,
                incidents: nextActive.incidents,
                postSummary: nextActive.postSummary,
              }
            : createEmptyEventOps(),
          auditLogs: target
            ? [
                makeAuditEntry(
                  { id: currentUser.id, name: currentUser.fullName, role: currentUser.role },
                  'event_deleted',
                  target.title,
                  `حذف الإيفنت وتذاكره المرتبطة نهائياً.`,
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

  const toggleTeamEventAttendanceAction = useCallback(
    (
      eventId: string,
      userId: string,
      mode: 'check_in' | 'check_out' | 'auto' = 'auto'
    ): { ok: boolean; action?: 'checked_in' | 'checked_out'; error?: string } => {
      const targetEvent = (dbRef.current.events || []).find((e) => e.id === eventId);
      const targetUser = dbRef.current.users.find((u) => u.id === userId);
      if (!targetEvent || !targetUser) {
        return { ok: false, error: 'تعذر العثور على الإيفنت أو العضو المطلوب.' };
      }
      const now = new Date().toISOString();
      const res = toggleTeamEventAttendance(targetEvent.teamAttendance || [], {
        eventId,
        user: targetUser,
        verifiedBy: currentUser?.fullName || 'الإدارة',
        mode,
        nowIso: now,
      });

      setDb((prev) => ({
        ...prev,
        events: (prev.events || []).map((e) =>
          e.id === eventId ? { ...e, teamAttendance: res.nextRecords, updatedAt: now } : e
        ),
        auditLogs: [
          makeAuditEntry(
            {
              id: currentUser?.id || 'staff',
              name: currentUser?.fullName || 'الإدارة',
              role: currentUser?.role || 'admin',
            },
            'attendance_checkin',
            `${targetUser.fullName} (${targetEvent.title})`,
            res.action === 'checked_in'
              ? 'تسجيل دخول عضو فريق في يوم الإيفنت.'
              : 'تسجيل انصراف عضو فريق من يوم الإيفنت.',
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));

      return { ok: true, action: res.action };
    },
    [currentUser, setDb]
  );

  const issueAttendeeTicket = useCallback(
    (
      eventId: string,
      payload: {
        fullName: string;
        phone: string;
        email: string;
        category: string;
        notes?: string;
      }
    ): { ok: boolean; ticket?: AttendeeTicket; error?: string } => {
      const targetEvent = (dbRef.current.events || []).find((e) => e.id === eventId);
      if (!targetEvent) {
        return { ok: false, error: 'يرجى إنشاء أو اختيار إيفنت أولاً قبل إصدار التذاكر.' };
      }
      const cleanName = payload.fullName.trim();
      if (!cleanName) {
        return { ok: false, error: 'يرجى إدخال الاسم الكامل للمتدرب / الضيف.' };
      }
      const now = new Date().toISOString();
      const existingSerials = (dbRef.current.tickets || []).map((t) => t.serialNumber);
      const serialNumber = generateUniqueTicketSerial(existingSerials);
      const ticket: AttendeeTicket = {
        id: `tkt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        eventId: targetEvent.id,
        eventTitle: targetEvent.title,
        serialNumber,
        fullName: cleanName,
        phone: payload.phone.trim(),
        email: payload.email.trim(),
        category: payload.category.trim() || 'متدرب',
        notes: payload.notes?.trim() || '',
        status: 'issued',
        createdAt: now,
      };
      setDb((prev) => ({
        ...prev,
        tickets: [ticket, ...(prev.tickets || [])],
        auditLogs: [
          makeAuditEntry(
            {
              id: currentUser?.id || 'user-admin',
              name: currentUser?.fullName || 'الإدارة',
              role: currentUser?.role || 'admin',
            },
            'ticket_issued',
            `${ticket.fullName} (${ticket.serialNumber})`,
            `إصدار تذكرة حضور جديدة لـ "${targetEvent.title}" — فئة: ${ticket.category}.`,
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));
      return { ok: true, ticket };
    },
    [currentUser, setDb]
  );

  const issueBulkAttendeeTickets = useCallback(
    (
      eventId: string,
      rows: BulkAttendeeRow[]
    ): { ok: boolean; createdCount: number; tickets: AttendeeTicket[]; error?: string } => {
      const targetEvent = (dbRef.current.events || []).find((e) => e.id === eventId);
      if (!targetEvent) {
        return { ok: false, createdCount: 0, tickets: [], error: 'يرجى اختيار إيفنت أولاً.' };
      }
      if (!rows.length) {
        return { ok: false, createdCount: 0, tickets: [], error: 'لا توجد أسماء صالحة للاستيراد.' };
      }
      const now = new Date().toISOString();
      const serialPool = (dbRef.current.tickets || []).map((t) => t.serialNumber);
      const created: AttendeeTicket[] = [];
      const baseTs = Date.now();

      rows.forEach((row, idx) => {
        const serialNumber = generateUniqueTicketSerial(serialPool);
        serialPool.push(serialNumber);
        created.push({
          id: `tkt-bulk-${baseTs}-${idx}`,
          eventId: targetEvent.id,
          eventTitle: targetEvent.title,
          serialNumber,
          fullName: row.fullName.trim(),
          phone: row.phone.trim(),
          email: row.email.trim(),
          category: row.category.trim() || 'متدرب',
          notes: row.notes.trim(),
          status: 'issued',
          createdAt: now,
        });
      });

      setDb((prev) => ({
        ...prev,
        tickets: [...created, ...(prev.tickets || [])],
        auditLogs: [
          makeAuditEntry(
            {
              id: currentUser?.id || 'user-admin',
              name: currentUser?.fullName || 'الإدارة',
              role: currentUser?.role || 'admin',
            },
            'ticket_issued',
            `إصدار جماعي (${created.length} تذكرة)`,
            `إصدار ${created.length} تذكرة حضور لـ "${targetEvent.title}".`,
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));

      return { ok: true, createdCount: created.length, tickets: created };
    },
    [currentUser, setDb]
  );

  const deleteAttendeeTicket = useCallback(
    (ticketId: string) => {
      if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
        return;
      }
      setDb((prev) => ({
        ...prev,
        tickets: (prev.tickets || []).filter((t) => t.id !== ticketId),
      }));
    },
    [currentUser, setDb]
  );

  const confirmAttendeeTicketCheckIn = useCallback(
    (ticketId: string): { ok: boolean; ticket?: AttendeeTicket; error?: string } => {
      const now = new Date().toISOString();
      const verifierName = currentUser?.fullName || 'فريق الاستقبال';
      const result = confirmTicketCheckIn(
        dbRef.current.tickets || [],
        ticketId,
        verifierName,
        now
      );
      if (!result.ok) {
        return { ok: false, error: result.error, ticket: result.ticket };
      }
      setDb((prev) => ({
        ...prev,
        tickets: result.nextTickets,
        auditLogs: [
          makeAuditEntry(
            {
              id: currentUser?.id || 'staff',
              name: verifierName,
              role: currentUser?.role || 'employee',
            },
            'ticket_checked_in',
            `${result.ticket.fullName} (${result.ticket.serialNumber})`,
            `تأكيد حضور المتدرب/الضيف رسمياً في "${result.ticket.eventTitle}".`,
            now
          ),
          ...prev.auditLogs,
        ].slice(0, 150),
      }));
      return { ok: true, ticket: result.ticket };
    },
    [currentUser, setDb]
  );

  const mutateActiveEvent = useCallback(
    (
      updater: (ev: EventRecord) => EventRecord,
      legacyUpdater?: (prev: TeamOSDatabase) => Partial<TeamOSDatabase>
    ) => {
      const now = new Date().toISOString();
      setDb((prev) => {
        const activeId = prev.activeEventId || prev.events?.[0]?.id;
        if (!activeId) {
          return legacyUpdater ? { ...prev, ...legacyUpdater(prev) } : prev;
        }
        let updatedEvent: EventRecord | null = null;
        const nextEvents = (prev.events || []).map((e) => {
          if (e.id !== activeId) return e;
          updatedEvent = { ...updater(e), updatedAt: now };
          return updatedEvent;
        });
        if (!updatedEvent) return prev;
        const ev = updatedEvent as EventRecord;
        return {
          ...prev,
          events: nextEvents,
          eventChecklist: ev.checklist,
          eventOps: {
            eventId: ev.id,
            eventTitle: ev.title,
            eventDate: ev.eventDate,
            venueName: ev.venueName,
            runOfShow: ev.runOfShow,
            attendanceLogs: ev.attendanceLogs,
            zones: ev.zones,
            hospitality: ev.hospitality,
            incidents: ev.incidents,
            postSummary: ev.postSummary,
            lastSyncedAt: now,
          },
          ...(legacyUpdater ? legacyUpdater(prev) : {}),
        };
      });
    },
    [setDb]
  );

  const toggleEventChecklistItem = useCallback(
    (itemId: string) => {
      const now = new Date().toISOString();
      const toggleList = (list: EventChecklistItem[]) =>
        list.map((item) =>
          item.id === itemId
            ? {
                ...item,
                checked: !item.checked,
                checkedAt: !item.checked ? now : undefined,
                checkedBy: !item.checked ? currentUser?.fullName || 'الفريق' : undefined,
              }
            : item
        );
      mutateActiveEvent((ev) => ({ ...ev, checklist: toggleList(ev.checklist) }));
    },
    [currentUser, mutateActiveEvent]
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
      mutateActiveEvent((ev) => ({ ...ev, checklist: [...ev.checklist, newItem] }));
    },
    [currentUser, mutateActiveEvent]
  );

  const resetEventChecklist = useCallback(() => {
    mutateActiveEvent((ev) => ({
      ...ev,
      checklist: ev.checklist.map((item) => ({
        ...item,
        checked: false,
        checkedAt: undefined,
        checkedBy: undefined,
      })),
    }));
  }, [mutateActiveEvent]);

  const updateRunOfShowStatus = useCallback(
    (itemId: string, status: EventRunOfShowItem['status']) => {
      mutateActiveEvent((ev) => ({
        ...ev,
        runOfShow: ev.runOfShow.map((item) => (item.id === itemId ? { ...item, status } : item)),
      }));
    },
    [mutateActiveEvent]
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
      mutateActiveEvent((ev) => ({
        ...ev,
        runOfShow: [...ev.runOfShow, item].sort((a, b) => a.startTime.localeCompare(b.startTime)),
      }));
    },
    [mutateActiveEvent]
  );

  const checkInQrAttendance = useCallback(
    (payload: {
      qrCode: string;
      attendeeName: string;
      attendeeRole: 'staff' | 'trainee';
      isOnline?: boolean;
    }): QrCheckInResult => {
      const online = typeof payload.isOnline === 'boolean' ? payload.isOnline : navigator.onLine;
      const activeEvent =
        (dbRef.current.events || []).find((e) => e.id === dbRef.current.activeEventId) ||
        dbRef.current.events?.[0];
      const existingLogs = activeEvent ? activeEvent.attendanceLogs : dbRef.current.eventOps.attendanceLogs;
      const eventId = activeEvent ? activeEvent.id : dbRef.current.eventOps.eventId;
      const res = recordQrAttendanceCheckIn(existingLogs, {
        eventId,
        qrCode: payload.qrCode,
        attendeeName: payload.attendeeName,
        attendeeRole: payload.attendeeRole,
        checkedInBy: currentUser?.fullName || 'فريق الاستقبال',
        isOnline: online,
      });

      if (!res.ok || !res.entry) return res;
      const entry = res.entry;
      mutateActiveEvent(
        (ev) => ({ ...ev, attendanceLogs: [entry, ...ev.attendanceLogs] }),
        (prev) => ({
          auditLogs: [
            makeAuditEntry(
              {
                id: currentUser?.id || 'staff',
                name: currentUser?.fullName || 'الاستقبال',
                role: currentUser?.role || 'employee',
              },
              'attendance_checkin',
              `${entry.attendeeName} (${entry.qrCode})`,
              `تسجيل حضور QR (${entry.attendeeRole === 'staff' ? 'فريق' : 'متدرب'}).`,
              entry.checkedInAt
            ),
            ...prev.auditLogs,
          ].slice(0, 150),
        })
      );
      return res;
    },
    [currentUser, mutateActiveEvent]
  );

  const updateZoneStatus = useCallback(
    (
      zoneId: string,
      equipmentStatus: EventZoneAssignment['equipmentStatus'],
      equipmentNotes?: string
    ) => {
      mutateActiveEvent((ev) => ({
        ...ev,
        zones: ev.zones.map((z) =>
          z.id === zoneId
            ? {
                ...z,
                equipmentStatus,
                equipmentNotes: equipmentNotes !== undefined ? equipmentNotes : z.equipmentNotes,
              }
            : z
        ),
      }));
    },
    [mutateActiveEvent]
  );

  const addHospitalityItem = useCallback(
    (payload: Omit<EventHospitalityItem, 'id'>) => {
      if (!payload.item.trim()) return;
      const item: EventHospitalityItem = {
        ...payload,
        id: `hosp-${Date.now()}`,
        item: payload.item.trim(),
      };
      mutateActiveEvent((ev) => ({ ...ev, hospitality: [item, ...ev.hospitality] }));
    },
    [mutateActiveEvent]
  );

  const updateHospitalityStatus = useCallback(
    (itemId: string, status: EventHospitalityItem['status'], actualCost?: number) => {
      mutateActiveEvent((ev) => ({
        ...ev,
        hospitality: ev.hospitality.map((h) =>
          h.id === itemId
            ? {
                ...h,
                status,
                actualCost: typeof actualCost === 'number' ? actualCost : h.actualCost,
              }
            : h
        ),
      }));
    },
    [mutateActiveEvent]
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
      mutateActiveEvent(
        (ev) => ({ ...ev, incidents: [incident, ...ev.incidents] }),
        (prev) => {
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
        }
      );
    },
    [currentUser, mutateActiveEvent]
  );

  const resolveEventIncident = useCallback(
    (incidentId: string, actionTaken: string) => {
      const now = new Date().toISOString();
      mutateActiveEvent((ev) => ({
        ...ev,
        incidents: ev.incidents.map((inc) =>
          inc.id === incidentId
            ? {
                ...inc,
                status: 'resolved',
                actionTaken: actionTaken.trim() || inc.actionTaken || 'تمت المعالجة الميدانية.',
                resolvedAt: now,
              }
            : inc
        ),
      }));
    },
    [mutateActiveEvent]
  );

  const saveEventPostSummary = useCallback(
    (report: EventPostSummaryReport) => {
      mutateActiveEvent((ev) => ({ ...ev, postSummary: report }));
    },
    [mutateActiveEvent]
  );

  const syncOfflineEventLogs = useCallback((): number => {
    const now = new Date().toISOString();
    const activeEvent =
      (dbRef.current.events || []).find((e) => e.id === dbRef.current.activeEventId) ||
      dbRef.current.events?.[0];
    const offlineCount = activeEvent
      ? activeEvent.attendanceLogs.filter((a) => a.recordedOffline && !a.syncedAt).length +
        activeEvent.incidents.filter((i) => i.recordedOffline).length
      : 0;

    mutateActiveEvent((ev) => ({
      ...ev,
      attendanceLogs: ev.attendanceLogs.map((a) =>
        a.recordedOffline && !a.syncedAt ? { ...a, syncedAt: now } : a
      ),
      incidents: ev.incidents.map((i) =>
        i.recordedOffline ? { ...i, recordedOffline: false } : i
      ),
    }));
    return offlineCount;
  }, [mutateActiveEvent]);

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
      if (
        !currentUser ||
        (currentUser.role !== 'admin' && currentUser.role !== 'team_lead') ||
        !payload.title.trim()
      ) {
        return null;
      }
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

  const updateMeeting = useCallback(
    (
      meetingId: string,
      patch: Partial<Pick<MeetingRecord, 'title' | 'scheduledAt' | 'department' | 'agenda' | 'projectId'>>
    ) => {
      if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
        return;
      }
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        meetings: (prev.meetings || []).map((m) =>
          m.id === meetingId
            ? {
                ...m,
                ...patch,
                title: patch.title !== undefined ? patch.title.trim() || m.title : m.title,
                updatedAt: now,
              }
            : m
        ),
      }));
    },
    [currentUser, setDb]
  );

  const pinMeetingToBanner = useCallback(
    (meetingId: string) => {
      if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
        return;
      }
      const target = (dbRef.current.meetings || []).find((m) => m.id === meetingId);
      if (!target) return;
      const now = new Date().toISOString();
      const timeLabel = new Date(target.scheduledAt).toLocaleString('ar-EG', {
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
      setDb((prev) => ({
        ...prev,
        announcement: {
          ...prev.announcement,
          message:
            target.status === 'live'
              ? `اجتماع مباشر الآن: ${target.title} — انضم عبر TEAM OS Meet.`
              : `اجتماع مجدول: ${target.title} (${timeLabel}) — اضغط للانضمام.`,
          linkUrl: `/meet/${target.id}`,
          linkLabel: target.status === 'live' ? 'انضمام الآن' : 'فتح غرفة الاجتماع',
          isActive: true,
          updatedAt: now,
        },
      }));
    },
    [currentUser, setDb]
  );

  const unpinAnnouncement = useCallback(() => {
    if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
      return;
    }
    const now = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      announcement: {
        ...prev.announcement,
        message: '',
        linkUrl: '',
        linkLabel: '',
        isActive: false,
        updatedAt: now,
      },
    }));
  }, [currentUser, setDb]);

  const endMeeting = useCallback(
    (meetingId: string) => {
      if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
        return;
      }
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = (prev.meetings || []).find((m) => m.id === meetingId);
        const shouldUnpin = prev.announcement.linkUrl === `/meet/${meetingId}`;
        return {
          ...prev,
          meetings: (prev.meetings || []).map((m) =>
            m.id === meetingId
              ? { ...m, status: 'ended', endedAt: now, updatedAt: now }
              : m
          ),
          announcement: shouldUnpin
            ? { ...prev.announcement, isActive: false, message: '', linkUrl: '', linkLabel: '', updatedAt: now }
            : prev.announcement,
          auditLogs: target
            ? [
                makeAuditEntry(
                  {
                    id: currentUser.id,
                    name: currentUser.fullName,
                    role: currentUser.role,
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
      if (!currentUser || (currentUser.role !== 'admin' && currentUser.role !== 'team_lead')) {
        return;
      }
      setDb((prev) => {
        const shouldUnpin = prev.announcement.linkUrl === `/meet/${meetingId}`;
        return {
          ...prev,
          meetings: (prev.meetings || []).filter((m) => m.id !== meetingId),
          announcement: shouldUnpin
            ? { ...prev.announcement, isActive: false, message: '', linkUrl: '', linkLabel: '' }
            : prev.announcement,
        };
      });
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

  const cleanProductionReset = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!currentUser || currentUser.role !== 'admin') {
      return { ok: false, error: 'هذه العملية متاحة للمدير العام فقط.' };
    }
    const cleanDb = createCleanProductionDatabase(currentUser);
    try {
      dbRef.current = cleanDb;
      setDbState(cleanDb);
      setLivePopups([]);
      seenNotificationIdsRef.current = new Set();
      await storageService.cleanProductionResetFirestore(cleanDb);
      setSessionUserId(currentUser.id);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'حدث خطأ أثناء مسح البيانات السحابية. تم تنظيف النسخة المحلية بنجاح.',
      };
    }
  }, [currentUser]);

  const resetDatabase = useCallback(() => {
    void cleanProductionReset();
  }, [cleanProductionReset]);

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
    updateProject,
    updateProjectStatus,
    deleteProject,
    addDailyCheckIn,
    createEvent,
    setActiveEvent,
    updateEvent,
    deleteEvent,
    toggleTeamEventAttendanceAction,
    issueAttendeeTicket,
    issueBulkAttendeeTickets,
    deleteAttendeeTicket,
    confirmAttendeeTicketCheckIn,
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
    updateMeeting,
    pinMeetingToBanner,
    unpinAnnouncement,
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
    cleanProductionReset,
    resetDatabase,
  };

  return <TeamOSContext.Provider value={value}>{children}</TeamOSContext.Provider>;
};

export function useTeamOS(): TeamOSContextValue {
  const ctx = useContext(TeamOSContext);
  if (!ctx) throw new Error('useTeamOS must be used within TeamOSProvider');
  return ctx;
}

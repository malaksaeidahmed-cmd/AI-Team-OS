import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  firestoreDb,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';
import type {
  Announcement,
  AppNotification,
  AppSettings,
  AuditLogEntry,
  DailyCheckIn,
  EscalationDeliveryLog,
  EventChecklistItem,
  EventOpsState,
  ExecutiveReportRecord,
  MeetingRecord,
  MorningBriefRecord,
  ProjectTrack,
  SOPTemplate,
  Task,
  TeamOSDatabase,
  User,
} from '../types/team';
import {
  chunkOperations,
  computeCollectionDiff,
  sanitizeForFirestore,
} from '../utils/firestoreSync';
import { parseDatabaseBackup } from '../utils/taskLogic';
import { createSeedDatabase } from './seedData';

const DB_STORAGE_KEY = 'teamos_db_v2';
const SESSION_STORAGE_KEY = 'teamos_session_user_id';

export type WebhookEventType =
  | 'task_created'
  | 'task_batch_created'
  | 'task_submitted'
  | 'task_blocked'
  | 'executive_report'
  | 'manual_full_sync';

export interface WorkspaceMetaDoc {
  projects: ProjectTrack[];
  meetings: MeetingRecord[];
  checkIns: DailyCheckIn[];
  sopTemplates: SOPTemplate[];
  eventChecklist: EventChecklistItem[];
  eventOps: EventOpsState;
  escalationLogs: EscalationDeliveryLog[];
  reports: ExecutiveReportRecord[];
  settings: AppSettings;
  notifications: AppNotification[];
  activities: TeamOSDatabase['activities'];
  morningBrief?: MorningBriefRecord;
}

export interface FirestoreSyncCallbacks {
  onUsers: (users: User[]) => void;
  onTasks: (tasks: Task[]) => void;
  onMeetings: (meetings: MeetingRecord[]) => void;
  onNotifications: (notifications: AppNotification[]) => void;
  onAuditLogs: (logs: AuditLogEntry[]) => void;
  onAnnouncement: (announcement: Announcement) => void;
  onMeta: (meta: Partial<WorkspaceMetaDoc>) => void;
  onError: (message: string) => void;
}

interface BatchOp {
  type: 'set' | 'delete';
  collectionName: string;
  docId: string;
  data?: Record<string, unknown>;
}

let notificationsCollectionAllowed = true;
let meetingsCollectionAllowed = true;

function extractWorkspaceMeta(db: TeamOSDatabase): WorkspaceMetaDoc {
  return sanitizeForFirestore({
    projects: db.projects || [],
    meetings: (db.meetings || []).slice(0, 60),
    checkIns: db.checkIns,
    sopTemplates: db.sopTemplates,
    eventChecklist: db.eventChecklist,
    eventOps: db.eventOps,
    escalationLogs: (db.escalationLogs || []).slice(0, 120),
    reports: db.reports,
    settings: db.settings,
    notifications: db.notifications.slice(0, 100),
    activities: db.activities,
    ...(db.morningBrief ? { morningBrief: db.morningBrief } : {}),
  });
}

async function commitBatchOps(ops: BatchOp[]): Promise<void> {
  if (!firestoreDb || ops.length === 0) return;
  const chunks = chunkOperations(ops, 400);
  for (const chunk of chunks) {
    const batch = writeBatch(firestoreDb);
    for (const op of chunk) {
      const ref = doc(firestoreDb, op.collectionName, op.docId);
      if (op.type === 'delete') {
        batch.delete(ref);
      } else if (op.data) {
        batch.set(ref, op.data);
      }
    }
    await batch.commit();
  }
}

function sortUsersStable(users: User[]): User[] {
  return [...users].sort((a, b) => {
    if (a.role === 'admin' && b.role !== 'admin') return -1;
    if (b.role === 'admin' && a.role !== 'admin') return 1;
    return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
  });
}

function sortTasksStable(tasks: Task[]): Task[] {
  return [...tasks].sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
}

function sortAuditLogsStable(logs: AuditLogEntry[]): AuditLogEntry[] {
  return [...logs]
    .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
    .slice(0, 150);
}

function sortNotificationsStable(notifications: AppNotification[]): AppNotification[] {
  return [...notifications]
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, 150);
}

function sortMeetingsStable(meetings: MeetingRecord[]): MeetingRecord[] {
  const rank = (s: MeetingRecord['status']) => (s === 'live' ? 0 : s === 'scheduled' ? 1 : 2);
  return [...meetings]
    .sort((a, b) => {
      const rDiff = rank(a.status) - rank(b.status);
      if (rDiff !== 0) return rDiff;
      return new Date(b.scheduledAt || b.createdAt).getTime() - new Date(a.scheduledAt || a.createdAt).getTime();
    })
    .slice(0, 60);
}

export const storageService = {
  isCloudSyncEnabled(): boolean {
    return isFirebaseConfigured && Boolean(firestoreDb);
  },

  async checkCloudConnection(): Promise<{ ok: boolean; error?: string }> {
    if (!this.isCloudSyncEnabled()) {
      return { ok: false, error: 'النظام يعمل في الوضع المحلي فقط' };
    }
    return testFirestoreConnection();
  },

  /**
   * Seeds Firestore once ONLY if the `users` collection is completely empty.
   * Prevents Incognito / employee devices from overwriting live Admin accounts.
   */
  async seedFirestoreIfEmpty(seedDb: TeamOSDatabase): Promise<boolean> {
    if (!firestoreDb) return false;
    try {
      const snap = await getDocs(query(collection(firestoreDb, 'users'), limit(1)));
      if (!snap.empty) {
        return false;
      }

      const ops: BatchOp[] = [
        ...seedDb.users.map((u) => ({
          type: 'set' as const,
          collectionName: 'users',
          docId: u.id,
          data: sanitizeForFirestore(u) as unknown as Record<string, unknown>,
        })),
        ...seedDb.tasks.map((t) => ({
          type: 'set' as const,
          collectionName: 'tasks',
          docId: t.id,
          data: sanitizeForFirestore(t) as unknown as Record<string, unknown>,
        })),
        ...seedDb.auditLogs.map((a) => ({
          type: 'set' as const,
          collectionName: 'auditLogs',
          docId: a.id,
          data: sanitizeForFirestore(a) as unknown as Record<string, unknown>,
        })),
        {
          type: 'set',
          collectionName: 'announcements',
          docId: 'pinned',
          data: sanitizeForFirestore(seedDb.announcement) as unknown as Record<string, unknown>,
        },
        {
          type: 'set',
          collectionName: 'appMeta',
          docId: 'workspace',
          data: extractWorkspaceMeta(seedDb) as unknown as Record<string, unknown>,
        },
      ];

      await commitBatchOps(ops);

      if (notificationsCollectionAllowed && seedDb.notifications.length > 0) {
        const notifOps: BatchOp[] = seedDb.notifications.map((n) => ({
          type: 'set' as const,
          collectionName: 'notifications',
          docId: n.id,
          data: sanitizeForFirestore(n) as unknown as Record<string, unknown>,
        }));
        try {
          await commitBatchOps(notifOps);
        } catch {
          notificationsCollectionAllowed = false;
        }
      }

      if (meetingsCollectionAllowed && seedDb.meetings.length > 0) {
        const meetOps: BatchOp[] = seedDb.meetings.map((m) => ({
          type: 'set' as const,
          collectionName: 'meetings',
          docId: m.id,
          data: sanitizeForFirestore(m) as unknown as Record<string, unknown>,
        }));
        try {
          await commitBatchOps(meetOps);
        } catch {
          meetingsCollectionAllowed = false;
        }
      }
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'users');
      throw error;
    }
  },

  /**
   * Attaches real-time bounded Firestore listeners for `users`, `tasks`,
   * `auditLogs`, `announcements`, and auxiliary `appMeta/workspace`.
   */
  subscribeToFirestoreCollections(callbacks: FirestoreSyncCallbacks): Unsubscribe {
    if (!firestoreDb) {
      return () => undefined;
    }

    const unsubscribers: Unsubscribe[] = [];

    const handleListenerError = (path: string) => (error: unknown) => {
      const info = handleFirestoreError(error, OperationType.LIST, path);
      const isPerm =
        info.error.includes('permission-denied') ||
        info.error.includes('Missing or insufficient permissions');
      callbacks.onError(
        isPerm
          ? `صلاحيات قواعد Firestore تمنع الوصول إلى (${path}). راجع Firestore Rules في لوحة Firebase.`
          : `تعذرت المزامنة اللحظية مع Firestore (${path}).`
      );
    };

    // 1. Real-time `users` collection
    unsubscribers.push(
      onSnapshot(
        query(collection(firestoreDb, 'users'), limit(100)),
        (snapshot) => {
          if (snapshot.empty) return;
          const users = snapshot.docs.map((d) => ({
            ...(d.data() as User),
            id: d.id,
          }));
          callbacks.onUsers(sortUsersStable(users));
        },
        handleListenerError('users')
      )
    );

    // 2. Real-time `tasks` collection
    unsubscribers.push(
      onSnapshot(
        query(collection(firestoreDb, 'tasks'), limit(200)),
        (snapshot) => {
          const tasks = snapshot.docs.map((d) => ({
            ...(d.data() as Task),
            id: d.id,
          }));
          callbacks.onTasks(sortTasksStable(tasks));
        },
        handleListenerError('tasks')
      )
    );

    // 3. Real-time dedicated `notifications` collection (gracefully falls back to appMeta/workspace if rules disallow)
    unsubscribers.push(
      onSnapshot(
        query(collection(firestoreDb, 'notifications'), orderBy('createdAt', 'desc'), limit(150)),
        (snapshot) => {
          notificationsCollectionAllowed = true;
          if (snapshot.empty) return;
          const notifications = snapshot.docs.map((d) => ({
            ...(d.data() as AppNotification),
            id: d.id,
          }));
          callbacks.onNotifications(sortNotificationsStable(notifications));
        },
        (error) => {
          const msg = error instanceof Error ? error.message : String(error);
          if (
            msg.includes('permission-denied') ||
            msg.includes('Missing or insufficient permissions')
          ) {
            // Silently use appMeta/workspace.notifications fallback until Firestore rules add /notifications
            notificationsCollectionAllowed = false;
            return;
          }
          handleListenerError('notifications')(error);
        }
      )
    );

    // 3b. Real-time dedicated `meetings` collection (gracefully falls back to appMeta/workspace.meetings if rules disallow)
    unsubscribers.push(
      onSnapshot(
        query(collection(firestoreDb, 'meetings'), limit(60)),
        (snapshot) => {
          meetingsCollectionAllowed = true;
          if (snapshot.empty) return;
          const meetings = snapshot.docs.map((d) => ({
            ...(d.data() as MeetingRecord),
            id: d.id,
          }));
          callbacks.onMeetings(sortMeetingsStable(meetings));
        },
        (error) => {
          const msg = error instanceof Error ? error.message : String(error);
          if (
            msg.includes('permission-denied') ||
            msg.includes('Missing or insufficient permissions')
          ) {
            meetingsCollectionAllowed = false;
            return;
          }
          handleListenerError('meetings')(error);
        }
      )
    );

    // 4. Real-time `auditLogs` collection
    unsubscribers.push(
      onSnapshot(
        query(collection(firestoreDb, 'auditLogs'), orderBy('timestamp', 'desc'), limit(150)),
        (snapshot) => {
          const logs = snapshot.docs.map((d) => ({
            ...(d.data() as AuditLogEntry),
            id: d.id,
          }));
          callbacks.onAuditLogs(sortAuditLogsStable(logs));
        },
        handleListenerError('auditLogs')
      )
    );

    // 4. Real-time `announcements/pinned` document
    unsubscribers.push(
      onSnapshot(
        doc(firestoreDb, 'announcements', 'pinned'),
        (snapshot) => {
          if (snapshot.exists()) {
            callbacks.onAnnouncement(snapshot.data() as Announcement);
          }
        },
        handleListenerError('announcements/pinned')
      )
    );

    // 5. Real-time `appMeta/workspace` auxiliary state
    unsubscribers.push(
      onSnapshot(
        doc(firestoreDb, 'appMeta', 'workspace'),
        (snapshot) => {
          if (snapshot.exists()) {
            callbacks.onMeta(snapshot.data() as Partial<WorkspaceMetaDoc>);
          }
        },
        handleListenerError('appMeta/workspace')
      )
    );

    return () => {
      unsubscribers.forEach((unsub) => unsub());
    };
  },

  /**
   * Computes minimal per-document diffs between previous and next state and
   * commits only changed/deleted docs to Firestore.
   */
  async syncDatabaseDiffToFirestore(
    prevDb: TeamOSDatabase,
    nextDb: TeamOSDatabase
  ): Promise<void> {
    if (!firestoreDb) return;

    const ops: BatchOp[] = [];

    const userDiff = computeCollectionDiff(prevDb.users, nextDb.users);
    userDiff.upserts.forEach((u) =>
      ops.push({
        type: 'set',
        collectionName: 'users',
        docId: u.id,
        data: u as unknown as Record<string, unknown>,
      })
    );
    userDiff.deletes.forEach((id) =>
      ops.push({ type: 'delete', collectionName: 'users', docId: id })
    );

    const taskDiff = computeCollectionDiff(prevDb.tasks, nextDb.tasks);
    taskDiff.upserts.forEach((t) =>
      ops.push({
        type: 'set',
        collectionName: 'tasks',
        docId: t.id,
        data: t as unknown as Record<string, unknown>,
      })
    );
    taskDiff.deletes.forEach((id) =>
      ops.push({ type: 'delete', collectionName: 'tasks', docId: id })
    );

    const notifOps: BatchOp[] = [];
    if (notificationsCollectionAllowed) {
      const notifDiff = computeCollectionDiff(prevDb.notifications, nextDb.notifications);
      notifDiff.upserts.forEach((n) =>
        notifOps.push({
          type: 'set',
          collectionName: 'notifications',
          docId: n.id,
          data: n as unknown as Record<string, unknown>,
        })
      );
      notifDiff.deletes.forEach((id) =>
        notifOps.push({ type: 'delete', collectionName: 'notifications', docId: id })
      );
    }

    const auditDiff = computeCollectionDiff(prevDb.auditLogs, nextDb.auditLogs);
    auditDiff.upserts.forEach((a) =>
      ops.push({
        type: 'set',
        collectionName: 'auditLogs',
        docId: a.id,
        data: a as unknown as Record<string, unknown>,
      })
    );
    auditDiff.deletes.forEach((id) =>
      ops.push({ type: 'delete', collectionName: 'auditLogs', docId: id })
    );

    const prevAnn = JSON.stringify(sanitizeForFirestore(prevDb.announcement));
    const nextAnnSanitized = sanitizeForFirestore(nextDb.announcement);
    if (prevAnn !== JSON.stringify(nextAnnSanitized)) {
      ops.push({
        type: 'set',
        collectionName: 'announcements',
        docId: 'pinned',
        data: nextAnnSanitized as unknown as Record<string, unknown>,
      });
    }

    const prevMeta = extractWorkspaceMeta(prevDb);
    const nextMeta = extractWorkspaceMeta(nextDb);
    if (JSON.stringify(prevMeta) !== JSON.stringify(nextMeta)) {
      ops.push({
        type: 'set',
        collectionName: 'appMeta',
        docId: 'workspace',
        data: nextMeta as unknown as Record<string, unknown>,
      });
    }

    const meetOps: BatchOp[] = [];
    if (meetingsCollectionAllowed) {
      const meetDiff = computeCollectionDiff(prevDb.meetings || [], nextDb.meetings || []);
      meetDiff.upserts.forEach((m) =>
        meetOps.push({
          type: 'set',
          collectionName: 'meetings',
          docId: m.id,
          data: m as unknown as Record<string, unknown>,
        })
      );
      meetDiff.deletes.forEach((id) =>
        meetOps.push({ type: 'delete', collectionName: 'meetings', docId: id })
      );
    }

    if (ops.length > 0) {
      try {
        await commitBatchOps(ops);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'batch-sync');
        throw error;
      }
    }

    if (notificationsCollectionAllowed && notifOps.length > 0) {
      try {
        await commitBatchOps(notifOps);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (
          msg.includes('permission-denied') ||
          msg.includes('Missing or insufficient permissions')
        ) {
          notificationsCollectionAllowed = false;
        }
      }
    }

    if (meetingsCollectionAllowed && meetOps.length > 0) {
      try {
        await commitBatchOps(meetOps);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (
          msg.includes('permission-denied') ||
          msg.includes('Missing or insufficient permissions')
        ) {
          meetingsCollectionAllowed = false;
        }
      }
    }
  },

  /**
   * Full cloud replace used on JSON backup import or Admin reset-to-seed.
   */
  async overwriteFirestoreDatabase(
    prevDb: TeamOSDatabase,
    nextDb: TeamOSDatabase
  ): Promise<void> {
    if (!firestoreDb) return;
    await this.syncDatabaseDiffToFirestore(prevDb, nextDb);
  },

  loadDatabase(): TeamOSDatabase {
    try {
      const raw = window.localStorage.getItem(DB_STORAGE_KEY);
      if (!raw) {
        const seeded = createSeedDatabase();
        this.saveDatabase(seeded);
        return seeded;
      }
      const parsed = parseDatabaseBackup(raw);
      if (parsed.ok) {
        const seeded = createSeedDatabase();
        const migratedAnnouncement =
          parsed.data.announcement?.linkUrl === 'https://meet.google.com'
            ? { ...parsed.data.announcement, linkUrl: seeded.announcement.linkUrl }
            : parsed.data.announcement;
        return {
          ...parsed.data,
          announcement: migratedAnnouncement,
          projects:
            parsed.data.projects && parsed.data.projects.length > 0
              ? parsed.data.projects
              : seeded.projects,
          meetings:
            parsed.data.meetings && parsed.data.meetings.length > 0
              ? parsed.data.meetings
              : seeded.meetings,
          eventChecklist:
            parsed.data.eventChecklist.length > 0
              ? parsed.data.eventChecklist
              : seeded.eventChecklist,
          eventOps:
            parsed.data.eventOps && parsed.data.eventOps.runOfShow.length > 0
              ? parsed.data.eventOps
              : seeded.eventOps,
          escalationLogs:
            parsed.data.escalationLogs && parsed.data.escalationLogs.length > 0
              ? parsed.data.escalationLogs
              : seeded.escalationLogs,
          auditLogs:
            parsed.data.auditLogs.length > 0 ? parsed.data.auditLogs : seeded.auditLogs,
        };
      }
      const fallback = createSeedDatabase();
      this.saveDatabase(fallback);
      return fallback;
    } catch {
      return createSeedDatabase();
    }
  },

  saveDatabase(db: TeamOSDatabase): void {
    try {
      window.localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Ignore quota errors cleanly
    }
  },

  resetToSeed(): TeamOSDatabase {
    const seeded = createSeedDatabase();
    this.saveDatabase(seeded);
    return seeded;
  },

  exportDatabaseJson(db: TeamOSDatabase): string {
    return JSON.stringify(db, null, 2);
  },

  importDatabaseJson(
    rawJson: string
  ): { ok: true; data: TeamOSDatabase } | { ok: false; error: string } {
    const result = parseDatabaseBackup(rawJson);
    if (result.ok) {
      this.saveDatabase(result.data);
    }
    return result;
  },

  getSessionUserId(): string | null {
    try {
      return window.localStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      return null;
    }
  },

  setSessionUserId(userId: string | null): void {
    try {
      if (userId) {
        window.localStorage.setItem(SESSION_STORAGE_KEY, userId);
      } else {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore storage error
    }
  },

  async postWebhookEvent(
    webhookUrl: string,
    eventType: WebhookEventType,
    payload: unknown
  ): Promise<{ ok: boolean; message: string }> {
    const trimmed = webhookUrl.trim();
    if (!trimmed || !/^https?:\/\/.+/.test(trimmed)) {
      return {
        ok: false,
        message: 'يرجى إدخال رابط Google Apps Script Webhook صحيح يبدأ بـ https://',
      };
    }
    try {
      const res = await fetch(trimmed, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'TEAM_OS',
          eventType,
          syncedAt: new Date().toISOString(),
          payload,
        }),
      });
      if (res.type === 'opaque' || res.ok) {
        return {
          ok: true,
          message: 'تم إرسال البيانات إلى Google Sheets بنجاح.',
        };
      }
      return { ok: false, message: `تعذر الإرسال (رمز الاستجابة ${res.status}).` };
    } catch {
      return {
        ok: false,
        message: 'فشل الاتصال برابط الـ Webhook. تأكد من صلاحيات النشر في Google Apps Script.',
      };
    }
  },

  async syncToWebhook(
    webhookUrl: string,
    payload: unknown
  ): Promise<{ ok: boolean; message: string }> {
    return this.postWebhookEvent(webhookUrl, 'manual_full_sync', payload);
  },
};

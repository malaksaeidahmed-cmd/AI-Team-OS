import type { TeamOSDatabase } from '../types/team';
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

export const storageService = {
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
        return {
          ...parsed.data,
          eventChecklist:
            parsed.data.eventChecklist.length > 0
              ? parsed.data.eventChecklist
              : seeded.eventChecklist,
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

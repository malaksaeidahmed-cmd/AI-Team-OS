import { doc, setDoc } from 'firebase/firestore';
import { firebaseApp, firestoreDb, isFirebaseConfigured } from '../lib/firebase';
import type { NotificationPreferences } from '../types/team';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '../utils/notificationLogic';

const PREFS_STORAGE_KEY = 'teamos_notification_prefs_v1';
const BANNER_DISMISSED_KEY = 'teamos_notif_prompt_dismissed_v1';
const VAPID_STORAGE_KEY = 'teamos_fcm_vapid_key';
const BASE_DOCUMENT_TITLE = 'إسلام سعيد | TEAM OS — نظام إدارة وتشغيل الفريق';

export type OSNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export interface NotificationEnvironment {
  isSupported: boolean;
  permission: OSNotificationPermission;
  isIOS: boolean;
  isStandalone: boolean;
  needsIOSInstall: boolean;
  hasServiceWorker: boolean;
  hasBadgeSupport: boolean;
  hasVibrateSupport: boolean;
}

export interface OSNotificationPayload {
  title: string;
  body: string;
  route?: string;
  taskId?: string;
  notificationId?: string;
  tag?: string;
  urgent?: boolean;
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => undefined);
  }
  return sharedAudioCtx;
}

export function loadNotificationPreferences(): NotificationPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    return {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      ...parsed,
      categories: {
        ...DEFAULT_NOTIFICATION_PREFERENCES.categories,
        ...(parsed.categories || {}),
      },
    };
  } catch {
    return DEFAULT_NOTIFICATION_PREFERENCES;
  }
}

export function saveNotificationPreferences(prefs: NotificationPreferences): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function isPermissionPromptDismissed(): boolean {
  try {
    return window.localStorage.getItem(BANNER_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissPermissionPrompt(): void {
  try {
    window.localStorage.setItem(BANNER_DISMISSED_KEY, '1');
  } catch {
    // Ignore
  }
}

export function getNotificationEnvironment(): NotificationEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isSupported: false,
      permission: 'unsupported',
      isIOS: false,
      isStandalone: false,
      needsIOSInstall: false,
      hasServiceWorker: false,
      hasBadgeSupport: false,
      hasVibrateSupport: false,
    };
  }

  const ua = navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  const isSupported = 'Notification' in window;
  const permission: OSNotificationPermission = isSupported
    ? (window.Notification.permission as OSNotificationPermission)
    : 'unsupported';

  return {
    isSupported,
    permission,
    isIOS,
    isStandalone,
    needsIOSInstall: isIOS && !isStandalone,
    hasServiceWorker: 'serviceWorker' in navigator,
    hasBadgeSupport: 'setAppBadge' in navigator,
    hasVibrateSupport: typeof navigator.vibrate === 'function',
  };
}

export async function requestOSNotificationPermission(): Promise<OSNotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await window.Notification.requestPermission();
    return result as OSNotificationPermission;
  } catch {
    return window.Notification.permission as OSNotificationPermission;
  }
}

/**
 * Plays a subtle, crisp synthesized chime via Web Audio API (no external MP3 dependencies).
 */
export function playNotificationChime(kind: 'standard' | 'success' | 'urgent' = 'standard'): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const tones =
      kind === 'urgent'
        ? [
            { freq: 880, start: 0, dur: 0.11, gain: 0.12 },
            { freq: 660, start: 0.13, dur: 0.11, gain: 0.12 },
            { freq: 880, start: 0.27, dur: 0.16, gain: 0.14 },
          ]
        : kind === 'success'
        ? [
            { freq: 587.33, start: 0, dur: 0.1, gain: 0.09 },
            { freq: 783.99, start: 0.09, dur: 0.11, gain: 0.1 },
            { freq: 1046.5, start: 0.18, dur: 0.18, gain: 0.1 },
          ]
        : [
            { freq: 783.99, start: 0, dur: 0.11, gain: 0.09 },
            { freq: 1046.5, start: 0.1, dur: 0.16, gain: 0.09 },
          ];

    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = kind === 'urgent' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(tone.freq, now + tone.start);

      gainNode.gain.setValueAtTime(0.0001, now + tone.start);
      gainNode.gain.exponentialRampToValueAtTime(tone.gain, now + tone.start + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + tone.start + tone.dur);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(now + tone.start);
      osc.stop(now + tone.start + tone.dur + 0.02);
    }
  } catch {
    // Browser autoplay policy may block sound before first user interaction
  }
}

export function triggerNotificationVibration(urgent: boolean): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(urgent ? [160, 60, 160, 60, 160] : [90, 45, 90]);
  } catch {
    // Ignore on unsupported devices
  }
}

/**
 * Updates the PWA App Icon Badge (Android / Desktop / iOS PWA) and browser tab title.
 */
export function syncAppBadgeAndTitle(unreadCount: number): void {
  if (typeof document !== 'undefined') {
    document.title =
      unreadCount > 0 ? `(${unreadCount}) ${BASE_DOCUMENT_TITLE}` : BASE_DOCUMENT_TITLE;
  }

  if (typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & {
      setAppBadge?: (count?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    try {
      if (unreadCount > 0 && typeof nav.setAppBadge === 'function') {
        void nav.setAppBadge(unreadCount).catch(() => undefined);
      } else if (unreadCount === 0 && typeof nav.clearAppBadge === 'function') {
        void nav.clearAppBadge().catch(() => undefined);
      }
    } catch {
      // Ignore badge API errors
    }
  }
}

/**
 * Dispatches a native OS notification bar alert (Android shade, iOS PWA, Windows/macOS center).
 * Prefers ServiceWorkerRegistration.showNotification() for maximum mobile reliability,
 * with automatic fallback to window.Notification.
 */
export async function dispatchOSNotification(payload: OSNotificationPayload): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (window.Notification.permission !== 'granted') return false;

  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: payload.body,
    icon: './pwa-192x192.png',
    badge: './pwa-192x192.png',
    dir: 'rtl',
    lang: 'ar',
    tag: payload.tag || `teamos-${payload.notificationId || Date.now()}`,
    renotify: true,
    requireInteraction: Boolean(payload.urgent),
    vibrate: payload.urgent ? [180, 70, 180, 70, 180] : [100, 50, 100],
    data: {
      route: payload.route || '/',
      taskId: payload.taskId || '',
      notificationId: payload.notificationId || '',
    },
  };

  if ('serviceWorker' in navigator) {
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1500)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title, options);
        return true;
      }
    } catch {
      // Fallback below
    }
  }

  try {
    const notif = new window.Notification(payload.title, options);
    notif.onclick = () => {
      window.focus();
      if (payload.route && payload.route.startsWith('/')) {
        window.location.hash = `#${payload.route}`;
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export function getStoredFcmVapidKey(): string {
  try {
    const fromLocal = window.localStorage.getItem(VAPID_STORAGE_KEY)?.trim();
    if (fromLocal) return fromLocal;
  } catch {
    // Ignore
  }
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return (env?.VITE_FIREBASE_VAPID_KEY || '').trim();
}

export function saveFcmVapidKey(vapidKey: string): void {
  try {
    const trimmed = vapidKey.trim();
    if (trimmed) {
      window.localStorage.setItem(VAPID_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(VAPID_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

/**
 * Optional FCM Web Push registration for closed-app background notifications.
 * Only runs when Firebase is configured AND a VAPID key is provided.
 */
export async function registerFcmPushToken(
  userId: string
): Promise<{ ok: boolean; token?: string; message: string }> {
  const vapidKey = getStoredFcmVapidKey();
  if (!isFirebaseConfigured || !firebaseApp || !firestoreDb) {
    return { ok: false, message: 'مفاتيح Firebase غير مفعّلة بعد.' };
  }
  if (!vapidKey) {
    return {
      ok: false,
      message: 'أدخل مفتاح Web Push (VAPID Key) من لوحة Firebase أولاً لتفعيل إشعارات الخلفية المغلقة.',
    };
  }
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return { ok: false, message: 'هذا المتصفح لا يدعم إشعارات Web Push.' };
  }

  try {
    const perm = await requestOSNotificationPermission();
    if (perm !== 'granted') {
      return { ok: false, message: 'يرجى السماح بصلاحية الإشعارات من المتصفح أولاً.' };
    }

    const messagingMod = await import('firebase/messaging');
    const supported = await messagingMod.isSupported();
    if (!supported) {
      return { ok: false, message: 'Firebase Messaging غير مدعوم في هذا المتصفح (ثبّت التطبيق كـ PWA على iOS).' };
    }

    const messaging = messagingMod.getMessaging(firebaseApp);
    const swRegistration = await navigator.serviceWorker.ready;
    const token = await messagingMod.getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: swRegistration,
    });

    if (!token) {
      return { ok: false, message: 'تعذر إصدار رمز Push لهذا الجهاز.' };
    }

    await setDoc(
      doc(firestoreDb, 'pushTokens', `${userId}_${token.slice(0, 16)}`),
      {
        userId,
        token,
        platform: navigator.userAgent.slice(0, 120),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    return { ok: true, token, message: 'تم ربط هذا الجهاز بنجاح لاستقبال إشعارات الخلفية (FCM Push).' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `تعذر تفعيل FCM Push: ${msg}` };
  }
}

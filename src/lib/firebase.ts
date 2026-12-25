import { initializeApp, getApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';

export interface FirebaseEnvConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

function readEnv(key: string): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return (env?.[key] || '').trim();
}

export const firebaseConfig: FirebaseEnvConfig = {
  apiKey: readEnv('VITE_FIREBASE_API_KEY'),
  authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN'),
  projectId: readEnv('VITE_FIREBASE_PROJECT_ID'),
  storageBucket: readEnv('VITE_FIREBASE_STORAGE_BUCKET'),
  messagingSenderId: readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID'),
  appId: readEnv('VITE_FIREBASE_APP_ID'),
};

export const isFirebaseConfigured: boolean = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

let firebaseAppInstance: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  try {
    firebaseAppInstance =
      getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    firestoreInstance = getFirestore(firebaseAppInstance);
  } catch (err) {
    console.error('[TEAM OS] Failed to initialize Firebase:', err);
    firebaseAppInstance = null;
    firestoreInstance = null;
  }
}

export const firebaseApp: FirebaseApp | null = firebaseAppInstance;
export const firestoreDb: Firestore | null = firestoreInstance;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  projectId: string | null;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const message = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: message,
    operationType,
    path,
    projectId: firebaseConfig.projectId || null,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

/**
 * Validates connectivity to Firestore at startup without blocking or crashing the app.
 */
export async function testFirestoreConnection(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!firestoreDb) {
    return { ok: false, error: 'Firebase غير مُهيأ' };
  }
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    // Permission denied on /test/connection still proves Firestore server is reachable
    if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
      return { ok: true };
    }
    if (msg.includes('the client is offline')) {
      const errMsg = 'تعذر الاتصال بـ Firebase Firestore (العميل غير متصل). تأكد من إعدادات المشروع والإنترنت.';
      console.error('[TEAM OS] Please check your Firebase configuration:', msg);
      return { ok: false, error: errMsg };
    }
    handleFirestoreError(error, OperationType.GET, 'test/connection');
    return { ok: false, error: `تعذر التحقق من اتصال Firestore: ${msg}` };
  }
}

import {
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type AppOptions,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage, type Storage } from 'firebase-admin/storage';

function parseServiceAccountFromEnv(): (ServiceAccount & { project_id?: string }) | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    const jsonText = rawJson.startsWith('{')
      ? rawJson
      : Buffer.from(rawJson, 'base64').toString('utf8');
    const parsed = JSON.parse(jsonText) as ServiceAccount & {
      project_id?: string;
      private_key?: string;
      client_email?: string;
    };
    if (typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return parsed;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();
  if (projectId && clientEmail && privateKey) {
    return {
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
    };
  }

  return null;
}

/**
 * Ensures the Firebase Admin SDK is initialized lazily and at most once.
 * Supports:
 * - Local Firebase Emulators / Google Cloud ADC (`initializeApp()`)
 * - External hosts (e.g. Render Free) via `FIREBASE_SERVICE_ACCOUNT_JSON`
 *   or `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`.
 */
export function getFirebaseAdmin(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  const serviceAccount = parseServiceAccountFromEnv();
  const options: AppOptions = {};

  if (serviceAccount) {
    options.credential = cert(serviceAccount);
    const saProjectId = serviceAccount.projectId ?? serviceAccount.project_id;
    if (saProjectId) {
      options.projectId = saProjectId;
    }
  } else if (process.env.FIREBASE_PROJECT_ID?.trim()) {
    options.projectId = process.env.FIREBASE_PROJECT_ID.trim();
  }

  const bucket =
    process.env.FIREBASE_STORAGE_BUCKET?.trim() ||
    (options.projectId ? `${options.projectId}.firebasestorage.app` : undefined);
  if (bucket) {
    options.storageBucket = bucket;
  }

  return initializeApp(options);
}

function createLazyProxy<T extends object>(factory: () => T): T {
  let instance: T | null = null;
  const resolve = (): T => {
    if (!instance) {
      instance = factory();
    }
    return instance;
  };

  return new Proxy({} as T, {
    get(_target, prop, receiver) {
      const targetObj = resolve();
      const value = Reflect.get(targetObj, prop, receiver);
      return typeof value === 'function' ? value.bind(targetObj) : value;
    },
  });
}

let cachedFirestore: Firestore | null = null;
let cachedAuth: Auth | null = null;
let cachedStorage: Storage | null = null;

export const adminApp: App = createLazyProxy(() => getFirebaseAdmin());
export const db: Firestore = createLazyProxy(() => {
  if (!cachedFirestore) cachedFirestore = getFirestore(getFirebaseAdmin());
  return cachedFirestore;
});
export const auth: Auth = createLazyProxy(() => {
  if (!cachedAuth) cachedAuth = getAuth(getFirebaseAdmin());
  return cachedAuth;
});
export const storage: Storage = createLazyProxy(() => {
  if (!cachedStorage) cachedStorage = getStorage(getFirebaseAdmin());
  return cachedStorage;
});

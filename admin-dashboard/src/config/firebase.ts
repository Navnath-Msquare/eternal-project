import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions';
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage';

export interface AdminFirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
  functions: Functions;
  usingEmulator: boolean;
  apiBaseUrl: string;
}

function readFirebaseConfig(): FirebaseOptions {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || undefined,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || undefined,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || undefined,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
    appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || undefined,
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID?.trim() || undefined,
  };
}

function parseHostPort(hostValue: string | undefined, defaultHost: string, defaultPort: number): [string, number] {
  const raw = hostValue?.trim();
  if (!raw) {
    return [defaultHost, defaultPort];
  }
  const [host, portStr] = raw.split(':');
  const parsedPort = Number(portStr);
  return [host || defaultHost, Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : defaultPort];
}

export function isUsingFirebaseEmulator(): boolean {
  return import.meta.env.VITE_USE_FIREBASE_EMULATOR?.trim().toLowerCase() === 'true';
}

export function getApiBaseUrl(): string {
  return import.meta.env.VITE_API_BASE_URL?.trim() || '';
}

/**
 * Returns true only when all mandatory Firebase Web SDK environment variables are present.
 */
export function isFirebaseConfigured(): boolean {
  const config = readFirebaseConfig();
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}

let cachedServices: AdminFirebaseServices | null = null;
let emulatorsConnected = false;

/**
 * Lazily initializes Firebase App, Auth, Firestore, Storage, and Functions without duplicate initialization.
 * Automatically connects to local Firebase Emulators when VITE_USE_FIREBASE_EMULATOR=true.
 * Returns null if Firebase environment configuration is missing.
 */
export function getFirebaseServices(): AdminFirebaseServices | null {
  if (!isFirebaseConfigured()) {
    return null;
  }

  if (cachedServices) {
    return cachedServices;
  }

  try {
    const config = readFirebaseConfig();
    const isNewApp = getApps().length === 0;
    const app = isNewApp ? initializeApp(config) : getApp();
    const auth = getAuth(app);
    const db = getFirestore(app);
    const storage = getStorage(app);
    const usingEmulator = isUsingFirebaseEmulator();
    const apiBaseUrl = getApiBaseUrl();
    const useCustomFunctionsDomain =
      !usingEmulator &&
      /^https?:\/\//i.test(apiBaseUrl) &&
      !apiBaseUrl.includes('your-live-project-id');
    const functions = getFunctions(
      app,
      useCustomFunctionsDomain ? apiBaseUrl.replace(/\/+$/, '') : undefined
    );

    if (usingEmulator && !emulatorsConnected) {
      const authUrl = import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL?.trim() || 'http://127.0.0.1:9099';
      const [fsHost, fsPort] = parseHostPort(import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_HOST, '127.0.0.1', 8080);
      const [stHost, stPort] = parseHostPort(import.meta.env.VITE_FIREBASE_STORAGE_EMULATOR_HOST, '127.0.0.1', 9199);
      const [fnHost, fnPort] = parseHostPort(import.meta.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_HOST, '127.0.0.1', 5001);

      connectAuthEmulator(auth, authUrl, { disableWarnings: true });
      connectFirestoreEmulator(db, fsHost, fsPort);
      connectStorageEmulator(storage, stHost, stPort);
      connectFunctionsEmulator(functions, fnHost, fnPort);
      emulatorsConnected = true;
    }

    cachedServices = {
      app,
      auth,
      db,
      storage,
      functions,
      usingEmulator,
      apiBaseUrl: getApiBaseUrl(),
    };
    return cachedServices;
  } catch (error) {
    console.error('[Firebase] Failed to initialize admin Firebase services:', error);
    return null;
  }
}

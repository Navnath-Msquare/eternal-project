import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import {
  connectAuthEmulator,
  getAuth,
  initializeAuth,
  type Auth,
  type Persistence,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions';
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage';
import { NativeModules, Platform } from 'react-native';

export interface MobileFirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
  functions: Functions;
  usingEmulator: boolean;
  apiBaseUrl: string;
  functionsBaseUrl: string;
}

function readMobileFirebaseConfig(): FirebaseOptions {
  return {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY?.trim() || undefined,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || undefined,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID?.trim() || undefined,
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID?.trim() || undefined,
  };
}

/**
 * Resolves the emulator host IP automatically:
 * On physical devices via Expo Go, extracts the PC's LAN IP from Expo's hostUri
 * so 127.0.0.1 in .env maps seamlessly to the dev machine.
 */
function resolveEmulatorHost(configuredHost: string | undefined, fallbackHost = '127.0.0.1'): string {
  const host = configuredHost?.trim() || fallbackHost;
  if (Platform.OS !== 'web' && (host === '127.0.0.1' || host === 'localhost')) {
    const scriptUrl = (NativeModules as { SourceCode?: { scriptURL?: string } })?.SourceCode
      ?.scriptURL;
    if (typeof scriptUrl === 'string' && /^https?:\/\//i.test(scriptUrl)) {
      const match = /^https?:\/\/([^/:]+)(?::\d+)?/i.exec(scriptUrl);
      const scriptHost = match?.[1];
      if (
        scriptHost &&
        scriptHost !== '127.0.0.1' &&
        scriptHost !== 'localhost' &&
        !scriptHost.endsWith('.exp.direct')
      ) {
        return scriptHost;
      }
    }

    const manifest2Host = (
      Constants.manifest2 as { extra?: { expoGo?: { debuggerHost?: string } } } | null
    )?.extra?.expoGo?.debuggerHost;
    const expoHostUri =
      Constants.expoConfig?.hostUri ||
      Constants.expoGoConfig?.debuggerHost ||
      manifest2Host;
    if (expoHostUri) {
      const lanHost = expoHostUri.split(':')[0];
      if (lanHost && lanHost !== '127.0.0.1' && lanHost !== 'localhost' && !lanHost.endsWith('.exp.direct')) {
        return lanHost;
      }
    }

    const envDevHost = process.env.EXPO_PUBLIC_DEV_HOST_IP?.trim();
    if (envDevHost) {
      return envDevHost;
    }
  }
  return host;
}

function parseHostPort(hostValue: string | undefined, defaultHost: string, defaultPort: number): [string, number] {
  const raw = hostValue?.trim();
  if (!raw) {
    return [resolveEmulatorHost(defaultHost), defaultPort];
  }
  const [host, portStr] = raw.split(':');
  const parsedPort = Number(portStr);
  return [
    resolveEmulatorHost(host || defaultHost),
    Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : defaultPort,
  ];
}

function initMobileAuth(app: FirebaseApp): Auth {
  if (Platform.OS === 'web') {
    return getAuth(app);
  }

  const getReactNativePersistence = (
    FirebaseAuth as unknown as {
      getReactNativePersistence?: (storage: typeof AsyncStorage) => Persistence;
    }
  ).getReactNativePersistence;

  if (typeof getReactNativePersistence === 'function') {
    try {
      return initializeAuth(app, {
        persistence: getReactNativePersistence(AsyncStorage),
      });
    } catch {
      return getAuth(app);
    }
  }

  return getAuth(app);
}

export function isMobileUsingEmulator(): boolean {
  return process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR?.trim().toLowerCase() === 'true';
}

export function getMobileApiBaseUrl(): string {
  return process.env.EXPO_PUBLIC_API_BASE_URL?.trim() || '';
}

/**
 * Returns true when all mandatory public Firebase client variables are configured.
 */
export function isMobileFirebaseConfigured(): boolean {
  const config = readMobileFirebaseConfig();
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}

const globalCache = globalThis as typeof globalThis & {
  __ETERNAL_MOBILE_FIREBASE__?: MobileFirebaseServices;
  __ETERNAL_MOBILE_EMULATORS_CONNECTED__?: boolean;
};

let cachedMobileServices: MobileFirebaseServices | null =
  globalCache.__ETERNAL_MOBILE_FIREBASE__ ?? null;

/**
 * Lazily initializes Firebase App, Auth (with AsyncStorage persistence on native),
 * Firestore, Storage, and Functions for the mobile app without duplicate initialization.
 */
export function getMobileFirebaseServices(): MobileFirebaseServices | null {
  if (!isMobileFirebaseConfigured()) {
    return null;
  }

  if (cachedMobileServices) {
    return cachedMobileServices;
  }

  try {
    const config = readMobileFirebaseConfig();
    const isNewApp = getApps().length === 0;
    const app = isNewApp ? initializeApp(config) : getApp();
    const auth = initMobileAuth(app);
    let db: Firestore;
    if (Platform.OS === 'web') {
      db = getFirestore(app);
    } else {
      try {
        db = initializeFirestore(app, {
          experimentalForceLongPolling: true,
          experimentalLongPollingOptions: { timeoutSeconds: 15 },
        });
      } catch {
        db = getFirestore(app);
      }
    }
    const storage = getStorage(app);
    const usingEmulator = isMobileUsingEmulator();
    let functionsBaseUrl = getMobileApiBaseUrl();
    const useCustomFunctionsDomain =
      !usingEmulator &&
      /^https?:\/\//i.test(functionsBaseUrl) &&
      !functionsBaseUrl.includes('your-live-project-id');
    const functions = getFunctions(
      app,
      useCustomFunctionsDomain ? functionsBaseUrl.replace(/\/+$/, '') : undefined
    );

    if (usingEmulator && !globalCache.__ETERNAL_MOBILE_EMULATORS_CONNECTED__) {
      const lanHost = resolveEmulatorHost('127.0.0.1');
      const rawAuthUrl =
        process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL?.trim() || 'http://127.0.0.1:9099';
      const authUrl = rawAuthUrl
        .replace('127.0.0.1', lanHost)
        .replace('localhost', lanHost);

      const [fsHost, fsPort] = parseHostPort(
        process.env.EXPO_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST,
        '127.0.0.1',
        8080
      );
      const [stHost, stPort] = parseHostPort(
        process.env.EXPO_PUBLIC_FIREBASE_STORAGE_EMULATOR_HOST,
        '127.0.0.1',
        9199
      );
      const [fnHost, fnPort] = parseHostPort(
        process.env.EXPO_PUBLIC_FIREBASE_FUNCTIONS_EMULATOR_HOST,
        '127.0.0.1',
        5001
      );
      if (config.projectId) {
        functionsBaseUrl = `http://${fnHost}:${fnPort}/${config.projectId}/us-central1`;
      }

      try {
        connectAuthEmulator(auth, authUrl, { disableWarnings: true });
      } catch {
        // Already connected on Fast Refresh
      }
      try {
        connectFirestoreEmulator(db, fsHost, fsPort);
      } catch {
        // Already connected on Fast Refresh
      }
      try {
        connectStorageEmulator(storage, stHost, stPort);
      } catch {
        // Already connected on Fast Refresh
      }
      try {
        connectFunctionsEmulator(functions, fnHost, fnPort);
      } catch {
        // Already connected on Fast Refresh
      }
      globalCache.__ETERNAL_MOBILE_EMULATORS_CONNECTED__ = true;
    } else if (usingEmulator && config.projectId) {
      const [fnHost, fnPort] = parseHostPort(
        process.env.EXPO_PUBLIC_FIREBASE_FUNCTIONS_EMULATOR_HOST,
        '127.0.0.1',
        5001
      );
      functionsBaseUrl = `http://${fnHost}:${fnPort}/${config.projectId}/us-central1`;
    }

    cachedMobileServices = {
      app,
      auth,
      db,
      storage,
      functions,
      usingEmulator,
      apiBaseUrl: getMobileApiBaseUrl(),
      functionsBaseUrl,
    };
    globalCache.__ETERNAL_MOBILE_FIREBASE__ = cachedMobileServices;
    return cachedMobileServices;
  } catch (error) {
    console.error('[Firebase] Mobile initialization failed:', error);
    return null;
  }
}

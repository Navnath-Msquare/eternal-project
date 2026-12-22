import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage, type Storage } from 'firebase-admin/storage';

/**
 * Ensures the Firebase Admin SDK is initialized lazily and at most once.
 */
export function getFirebaseAdmin(): App {
  if (getApps().length > 0) {
    return getApp();
  }
  return initializeApp();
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

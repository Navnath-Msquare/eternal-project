import type { User } from 'firebase/auth';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getApiBaseUrl,
  getFirebaseServices,
  isFirebaseConfigured,
  isUsingFirebaseEmulator,
} from '../config/firebase';
import {
  DEV_ADMIN_CREDENTIALS,
  signInAdmin,
  validateLoginForm,
  verifyAuthorizedAdmin,
} from '../services/adminAuth';

const mockSignOut = vi.fn().mockResolvedValue(undefined);
const mockSignInWithEmailAndPassword = vi.fn();
const mockSetPersistence = vi.fn().mockResolvedValue(undefined);
const mockGetDoc = vi.fn();
const mockHttpsCallable = vi.fn();

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  return {
    ...actual,
    signOut: (...args: Parameters<typeof actual.signOut>) => mockSignOut(...args),
    setPersistence: (...args: Parameters<typeof actual.setPersistence>) => mockSetPersistence(...args),
    signInWithEmailAndPassword: (
      ...args: Parameters<typeof actual.signInWithEmailAndPassword>
    ) => mockSignInWithEmailAndPassword(...args),
  };
});

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    doc: (_db: unknown, collectionName: string, id: string) => ({ path: `${collectionName}/${id}` }),
    getDoc: (...args: Parameters<typeof actual.getDoc>) => mockGetDoc(...args),
  };
});

vi.mock('firebase/functions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/functions')>();
  return {
    ...actual,
    httpsCallable: (...args: Parameters<typeof actual.httpsCallable>) => mockHttpsCallable(...args),
  };
});

describe('adminAuth & Firebase configuration', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('uses active Firebase config from .env and resolves emulator/live modes', () => {
    expect(isFirebaseConfigured()).toBe(true);
    expect(getApiBaseUrl()).toMatch(/^https?:\/\//);

    vi.stubEnv('VITE_USE_FIREBASE_EMULATOR', 'true');
    expect(isUsingFirebaseEmulator()).toBe(true);

    vi.stubEnv('VITE_USE_FIREBASE_EMULATOR', 'false');
    expect(isUsingFirebaseEmulator()).toBe(false);
  });

  it('detects when Firebase env configuration is missing and avoids initializing', () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', '');
    vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', '');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', '');
    vi.stubEnv('VITE_FIREBASE_APP_ID', '');

    expect(isFirebaseConfigured()).toBe(false);
    expect(getFirebaseServices()).toBeNull();
  });

  it('refuses to sign in when Firebase configuration is unavailable', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', '');

    await expect(
      signInAdmin({
        email: 'admin@eternal.app',
        password: 'Password123!',
        rememberMe: true,
      })
    ).rejects.toThrow(/Firebase configuration is not set/i);
  });

  it('rejects normal users without admin custom claim and signs them out', async () => {
    const normalUser = {
      uid: 'regular-user-1',
      email: 'user@eternal.app',
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: { admin: false } }),
    } as unknown as User;

    await expect(verifyAuthorizedAdmin(normalUser)).rejects.toThrow(
      /does not have administrator privileges/i
    );
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it('rejects inactive adminUsers records and accepts active authorized admins', async () => {
    mockHttpsCallable.mockReturnValue(
      vi.fn().mockRejectedValue(new Error('functions emulator offline'))
    );

    const inactiveAdmin = {
      uid: 'admin-inactive',
      email: 'inactive@eternal.app',
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: { admin: true } }),
    } as unknown as User;

    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ isActive: false, role: 'moderator' }),
    });

    await expect(verifyAuthorizedAdmin(inactiveAdmin)).rejects.toThrow(/inactive/i);
    expect(mockSignOut).toHaveBeenCalledTimes(1);

    const activeAdmin = {
      uid: 'admin-1',
      email: 'ops@eternal.app',
      displayName: 'Operations Lead',
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: { admin: true } }),
    } as unknown as User;

    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ isActive: true, role: 'super_admin' }),
    });

    const verified = await verifyAuthorizedAdmin(activeAdmin);
    expect(verified.role).toBe('super_admin');
    expect(verified.isActive).toBe(true);
  });

  it('rejects invalid email and empty password during form validation', () => {
    expect(validateLoginForm({ email: '', password: '' })).toEqual({
      email: 'Email address is required.',
      password: 'Password is required.',
    });
    expect(validateLoginForm({ email: 'not-an-email', password: 'abc' })).toEqual({
      email: 'Please enter a valid email address.',
    });
    expect(validateLoginForm({ email: 'ops@eternal.app', password: 'abc' })).toEqual({});
  });

  it('clears stale auth/invalid-refresh-token automatically and logs in hardcoded emulator admin', async () => {
    vi.stubEnv('VITE_USE_FIREBASE_EMULATOR', 'true');
    const adminProfile = {
      uid: 'dev-adm-1',
      email: DEV_ADMIN_CREDENTIALS.email,
      displayName: 'Super Admin',
      role: 'super_admin',
      isActive: true,
    };

    const ensureFn = vi.fn().mockResolvedValue({ data: { provisioned: true } });
    const verifySessionFn = vi.fn().mockResolvedValue({ data: adminProfile });
    mockHttpsCallable.mockImplementation((_fns: unknown, name: string) => {
      if (name === 'devEnsureLocalAdmin') return ensureFn;
      return verifySessionFn;
    });

    const userObj = {
      uid: 'dev-adm-1',
      email: DEV_ADMIN_CREDENTIALS.email,
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: { admin: true } }),
    } as unknown as User;

    mockSignInWithEmailAndPassword
      .mockRejectedValueOnce({ code: 'auth/invalid-refresh-token' })
      .mockResolvedValueOnce({ user: userObj });

    const loggedIn = await signInAdmin({
      email: DEV_ADMIN_CREDENTIALS.email,
      password: DEV_ADMIN_CREDENTIALS.password,
      rememberMe: true,
    });

    expect(ensureFn).toHaveBeenCalled();
    expect(mockSignOut).toHaveBeenCalled();
    expect(loggedIn.role).toBe('super_admin');
  });
});

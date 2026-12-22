import {
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getFirebaseServices, isFirebaseConfigured, isUsingFirebaseEmulator } from '../config/firebase';
import type { AdminRole, AdminUserProfile, LoginFormValues, LoginValidationErrors } from '../types/admin';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const DEV_ADMIN_CREDENTIALS = {
  email: 'admin@eternal.local',
  password: 'Admin@12345',
} as const;

function getFirebaseErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code: unknown }).code);
  }
  if (error instanceof Error && error.message) {
    const match = /\((auth\/[a-z0-9-]+)\)/i.exec(error.message);
    if (match) return match[1];
  }
  return '';
}

function isStaleAuthTokenError(error: unknown): boolean {
  const code = getFirebaseErrorCode(error);
  return (
    code === 'auth/invalid-refresh-token' ||
    code === 'auth/user-token-expired' ||
    code === 'auth/user-not-found'
  );
}

export function validateLoginForm(values: Pick<LoginFormValues, 'email' | 'password'>): LoginValidationErrors {
  const errors: LoginValidationErrors = {};
  const trimmedEmail = values.email.trim();

  if (!trimmedEmail) {
    errors.email = 'Email address is required.';
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = 'Please enter a valid email address.';
  }

  if (!values.password) {
    errors.password = 'Password is required.';
  }

  return errors;
}

function mapFirebaseAuthError(error: unknown): string {
  const code = getFirebaseErrorCode(error);
  if (code) {
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Invalid email or password.';
      case 'auth/invalid-refresh-token':
      case 'auth/user-token-expired':
        return 'Previous session expired. Please click Sign in again.';
      case 'auth/too-many-requests':
        return 'Too many failed sign-in attempts. Please wait and try again.';
      case 'auth/network-request-failed':
        return 'Network error while connecting to authentication service.';
      case 'auth/user-disabled':
        return 'This account has been disabled.';
      case 'functions/permission-denied':
      case 'permission-denied':
        return 'Access denied. Your account does not have administrator privileges.';
      default:
        return 'Unable to sign in. Please verify your credentials and try again.';
    }
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return 'An unexpected error occurred during sign-in.';
}

export async function verifyAuthorizedAdmin(firebaseUser: User): Promise<AdminUserProfile> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const tokenResult = await firebaseUser.getIdTokenResult(true);
  if (tokenResult.claims.admin !== true) {
    await signOut(services.auth);
    throw new Error('Access denied. Your account does not have administrator privileges.');
  }

  // Prefer trusted server-controlled verification via Cloud Functions (with fast timeout)
  try {
    const verifySession = httpsCallable<undefined, AdminUserProfile>(
      services.functions,
      'verifyAdminSession',
      { timeout: 4000 }
    );
    const response = await verifySession();
    if (response.data?.isActive) {
      return response.data;
    }
  } catch (callableError) {
    const code =
      typeof callableError === 'object' && callableError !== null && 'code' in callableError
        ? String((callableError as { code: unknown }).code)
        : '';
    if (code === 'functions/permission-denied' || code === 'permission-denied') {
      await signOut(services.auth);
      throw new Error('Access denied. Your account does not have administrator privileges.');
    }
    // Fallback to direct Firestore adminUsers lookup when Functions emulator/endpoint is offline
  }

  const adminSnapshot = await getDoc(doc(services.db, 'adminUsers', firebaseUser.uid));
  if (!adminSnapshot.exists()) {
    await signOut(services.auth);
    throw new Error('Access denied. Administrator record not found.');
  }

  const data = adminSnapshot.data();
  if (data.isActive !== true) {
    await signOut(services.auth);
    throw new Error('Access denied. Your administrator account is inactive.');
  }

  const role = (typeof data.role === 'string' ? data.role : 'moderator') as AdminRole;

  return {
    uid: firebaseUser.uid,
    email: firebaseUser.email ?? String(data.email ?? ''),
    displayName: firebaseUser.displayName ?? String(data.displayName ?? 'Administrator'),
    role,
    isActive: true,
  };
}

export async function signInAdmin(values: LoginFormValues): Promise<AdminUserProfile> {
  if (!isFirebaseConfigured()) {
    throw new Error(
      'Firebase configuration is not set. Add your VITE_FIREBASE_* variables to .env before signing in.'
    );
  }

  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Unable to initialize Firebase services.');
  }

  const performSignIn = async (): Promise<AdminUserProfile> => {
    const trimmedEmail = values.email.trim();
    if (
      isUsingFirebaseEmulator() &&
      trimmedEmail.toLowerCase() === DEV_ADMIN_CREDENTIALS.email &&
      values.password === DEV_ADMIN_CREDENTIALS.password
    ) {
      try {
        const ensureAdmin = httpsCallable<
          { email: string; password: string },
          { provisioned: boolean }
        >(services.functions, 'devEnsureLocalAdmin', { timeout: 4000 });
        await ensureAdmin({ email: trimmedEmail, password: values.password });
      } catch {
        // Proceed with normal auth if emulator helper is unavailable
      }
    }

    await setPersistence(
      services.auth,
      values.rememberMe ? browserLocalPersistence : browserSessionPersistence
    );
    const credential = await signInWithEmailAndPassword(
      services.auth,
      trimmedEmail,
      values.password
    );
    return verifyAuthorizedAdmin(credential.user);
  };

  try {
    return await performSignIn();
  } catch (error) {
    if (isStaleAuthTokenError(error)) {
      try {
        await signOut(services.auth);
        return await performSignIn();
      } catch (retryError) {
        throw new Error(mapFirebaseAuthError(retryError));
      }
    }
    throw new Error(mapFirebaseAuthError(error));
  }
}

export async function signOutAdmin(): Promise<void> {
  const services = getFirebaseServices();
  if (!services) {
    return;
  }
  await signOut(services.auth);
}

export function subscribeToAdminAuth(
  onResolved: (user: AdminUserProfile | null, errorMessage?: string) => void
): () => void {
  const services = getFirebaseServices();
  if (!services) {
    onResolved(null);
    return () => {};
  }

  return onAuthStateChanged(services.auth, async (firebaseUser) => {
    if (!firebaseUser) {
      onResolved(null);
      return;
    }

    try {
      const adminProfile = await verifyAuthorizedAdmin(firebaseUser);
      onResolved(adminProfile);
    } catch (error) {
      if (isStaleAuthTokenError(error)) {
        await signOut(services.auth).catch(() => undefined);
        onResolved(null);
        return;
      }
      onResolved(null, error instanceof Error ? error.message : 'Administrator verification failed.');
    }
  });
}

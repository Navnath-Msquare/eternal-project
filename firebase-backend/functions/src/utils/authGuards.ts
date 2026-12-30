import { HttpsError } from 'firebase-functions/v2/https';
import { db } from '../config/firebaseAdmin';

export const ADMIN_ROLES = ['super_admin', 'moderator', 'support', 'analyst'] as const;
export type AdminRoleType = (typeof ADMIN_ROLES)[number];

export interface ActiveUserContext {
  uid: string;
  data: Record<string, unknown>;
  subscriptionStatus: 'free' | 'lite' | 'plus' | 'gold';
}

export interface ActiveAdminContext {
  uid: string;
  role: AdminRoleType;
  email: string;
  displayName: string;
  permissions: string[];
}

/**
 * Verifies the caller is authenticated and their account is active (not suspended, banned, or deleted).
 */
export async function assertActiveAuthenticatedUser(
  uid: string | undefined
): Promise<ActiveUserContext> {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const snap = await db.collection('users').doc(uid).get();
  if (!snap.exists) {
    throw new HttpsError('failed-precondition', 'Complete user registration first.');
  }

  const data = snap.data() ?? {};
  const accountStatus = String(data.accountStatus ?? 'active');
  if (accountStatus === 'suspended') {
    throw new HttpsError(
      'permission-denied',
      'Your account is currently suspended. Contact support for assistance.'
    );
  }
  if (accountStatus === 'banned') {
    throw new HttpsError(
      'permission-denied',
      'Your account has been permanently banned for violating community guidelines.'
    );
  }
  if (accountStatus === 'deleted') {
    throw new HttpsError('permission-denied', 'This account is no longer active.');
  }
  if (accountStatus !== 'active') {
    throw new HttpsError('permission-denied', 'Account is restricted.');
  }

  const subRaw = String(data.subscriptionStatus ?? 'free');
  const expiresAtMs =
    typeof (data.subscriptionExpiresAt as { toMillis?: () => number } | undefined)?.toMillis ===
    'function'
      ? (data.subscriptionExpiresAt as { toMillis: () => number }).toMillis()
      : null;
  const isExpired = typeof expiresAtMs === 'number' && expiresAtMs <= Date.now();
  const subscriptionStatus =
    !isExpired && (subRaw === 'lite' || subRaw === 'plus' || subRaw === 'gold')
      ? subRaw
      : 'free';

  return { uid, data, subscriptionStatus };
}

/**
 * Server-side RBAC check enforcing Firebase custom claim `admin === true`,
 * active `adminUsers/{uid}` record, and permitted role membership.
 */
export async function assertAdminRole(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  allowedRoles: readonly AdminRoleType[] = ADMIN_ROLES
): Promise<ActiveAdminContext> {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  if (claims?.admin !== true) {
    throw new HttpsError('permission-denied', 'Administrator privileges are required.');
  }

  const snap = await db.collection('adminUsers').doc(uid).get();
  const data = snap.data();
  if (!snap.exists || data?.isActive !== true) {
    throw new HttpsError('permission-denied', 'Active administrator record is required.');
  }

  const role = String(data.role ?? 'support') as AdminRoleType;
  if (!allowedRoles.includes(role)) {
    throw new HttpsError(
      'permission-denied',
      `Role "${role}" is not authorized for this action.`
    );
  }

  return {
    uid,
    role,
    email: typeof data.email === 'string' ? data.email : '',
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Administrator',
    permissions: Array.isArray(data.permissions) ? data.permissions : [],
  };
}

/**
 * Returns true if either user has blocked the other.
 */
export async function isPairBlocked(uidA: string, uidB: string): Promise<boolean> {
  const [ab, ba] = await Promise.all([
    db.collection('blocks').doc(`${uidA}_${uidB}`).get(),
    db.collection('blocks').doc(`${uidB}_${uidA}`).get(),
  ]);
  return ab.exists || ba.exists;
}

/**
 * Returns UTC date key YYYY-MM-DD for consistent daily quota boundaries.
 */
export function getUtcDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Produces deterministic match ID for any two distinct user IDs.
 */
export function buildMatchId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

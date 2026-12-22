import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { auth, db } from '../config/firebaseAdmin';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';
const VALID_ADMIN_ROLES = ['super_admin', 'moderator', 'support', 'analyst'] as const;
type AdminRole = (typeof VALID_ADMIN_ROLES)[number];
export const DEV_ADMIN_EMAIL = 'admin@eternal.local';
export const DEV_ADMIN_PASSWORD = 'Admin@12345';

/**
 * Server-controlled admin session verification.
 * Requires both a verified `admin === true` custom claim and an active adminUsers record.
 */
export async function handleVerifyAdminSession(
  uid: string | undefined,
  tokenClaims: Record<string, unknown> | undefined
) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  if (tokenClaims?.admin !== true) {
    throw new HttpsError(
      'permission-denied',
      'Access denied. Administrator privileges are required.'
    );
  }

  const adminRef = db.collection('adminUsers').doc(uid);
  const snapshot = await adminRef.get();

  if (!snapshot.exists) {
    throw new HttpsError(
      'permission-denied',
      'Access denied. Administrator record not found.'
    );
  }

  const data = snapshot.data() ?? {};
  if (data.isActive !== true) {
    throw new HttpsError(
      'permission-denied',
      'Access denied. Administrator account is inactive.'
    );
  }

  await adminRef.update({
    lastLoginAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  const role = VALID_ADMIN_ROLES.includes(data.role as AdminRole)
    ? (data.role as AdminRole)
    : 'moderator';

  return {
    uid,
    email: typeof data.email === 'string' ? data.email : '',
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Administrator',
    role,
    permissions: Array.isArray(data.permissions) ? data.permissions : [],
    isActive: true,
  };
}

export const verifyAdminSession = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    return handleVerifyAdminSession(request.auth?.uid, request.auth?.token);
  }
);

/**
 * Server-controlled admin role assignment.
 * Only an existing active super_admin can grant or update admin roles.
 */
export async function handleAssignAdminRole(
  callerUid: string | undefined,
  callerClaims: Record<string, unknown> | undefined,
  data: unknown
) {
  if (!callerUid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  if (callerClaims?.admin !== true) {
    throw new HttpsError('permission-denied', 'Only authorized super admins can assign roles.');
  }

  const callerSnap = await db.collection('adminUsers').doc(callerUid).get();
  const callerData = callerSnap.data();
  if (!callerSnap.exists || callerData?.isActive !== true || callerData?.role !== 'super_admin') {
    throw new HttpsError(
      'permission-denied',
      'Only an active super_admin can assign administrator roles.'
    );
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Role assignment payload must be an object.');
  }

  const payload = data as Record<string, unknown>;
  const targetUid = typeof payload.targetUid === 'string' ? payload.targetUid.trim() : '';
  const role = typeof payload.role === 'string' ? payload.role.trim() : '';
  const isActive = typeof payload.isActive === 'boolean' ? payload.isActive : true;

  if (!targetUid) {
    throw new HttpsError('invalid-argument', 'targetUid is required.');
  }
  if (!VALID_ADMIN_ROLES.includes(role as AdminRole)) {
    throw new HttpsError(
      'invalid-argument',
      `role must be one of: ${VALID_ADMIN_ROLES.join(', ')}.`
    );
  }

  const targetUser = await auth.getUser(targetUid);
  const existingClaims = targetUser.customClaims ?? {};
  await auth.setCustomUserClaims(targetUid, {
    ...existingClaims,
    admin: isActive,
    adminRole: isActive ? role : null,
  });

  const now = FieldValue.serverTimestamp();
  await db.collection('adminUsers').doc(targetUid).set(
    {
      uid: targetUid,
      email: targetUser.email ?? '',
      displayName: targetUser.displayName ?? 'Administrator',
      role,
      isActive,
      updatedAt: now,
      createdAt: now,
    },
    { merge: true }
  );

  await db.collection('adminLogs').add({
    adminId: callerUid,
    action: 'admin.role_assigned',
    targetCollection: 'adminUsers',
    targetId: targetUid,
    metadata: { role, isActive },
    createdAt: now,
  });

  return { uid: targetUid, role, isActive };
}

export const assignAdminRole = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    return handleAssignAdminRole(request.auth?.uid, request.auth?.token, request.data);
  }
);

/**
 * Local Firebase Emulator helper that ensures the hardcoded Super Admin account
 * (`admin@eternal.local` / `Admin@12345`) exists with valid password, custom claims,
 * and active `adminUsers` record so admin login works even after an emulator restart.
 */
export async function handleDevEnsureLocalAdmin(data: unknown) {
  const isEmulator =
    process.env.FUNCTIONS_EMULATOR === 'true' ||
    Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  if (!isEmulator) {
    throw new HttpsError(
      'failed-precondition',
      'Development admin provisioning is only enabled in local Firebase Emulator mode.'
    );
  }

  const payload =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as { email?: unknown; password?: unknown })
      : {};
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const password = typeof payload.password === 'string' ? payload.password : '';

  if (email !== DEV_ADMIN_EMAIL || password !== DEV_ADMIN_PASSWORD) {
    throw new HttpsError('permission-denied', 'Invalid development administrator credentials.');
  }

  let userRecord;
  try {
    userRecord = await auth.getUserByEmail(DEV_ADMIN_EMAIL);
    userRecord = await auth.updateUser(userRecord.uid, {
      password: DEV_ADMIN_PASSWORD,
      displayName: 'Super Admin',
      emailVerified: true,
    });
  } catch {
    userRecord = await auth.createUser({
      email: DEV_ADMIN_EMAIL,
      password: DEV_ADMIN_PASSWORD,
      displayName: 'Super Admin',
      emailVerified: true,
    });
  }

  await auth.setCustomUserClaims(userRecord.uid, {
    admin: true,
    adminRole: 'super_admin',
  });

  const now = FieldValue.serverTimestamp();
  await db.collection('adminUsers').doc(userRecord.uid).set(
    {
      uid: userRecord.uid,
      email: DEV_ADMIN_EMAIL,
      displayName: 'Super Admin',
      role: 'super_admin',
      permissions: ['*'],
      isActive: true,
      updatedAt: now,
      createdAt: now,
    },
    { merge: true }
  );

  return { provisioned: true, uid: userRecord.uid, email: DEV_ADMIN_EMAIL };
}

export const devEnsureLocalAdmin = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleDevEnsureLocalAdmin(request.data)
);

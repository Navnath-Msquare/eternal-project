import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from '../config/firebaseAdmin';
import {
  generateUserCode,
  syncAdminLogToMongo,
  syncUserFieldsToMongo,
  syncVerificationToMongo,
} from '../db/mongoRepository';
import {
  maskExpiredSelfieVideo,
  triggerExpiredSelfieVideoSweepInBackground,
} from '../users/verification';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';
const MODERATION_ROLES = new Set(['super_admin', 'moderator']);

async function assertAuthorizedAdminReader(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined
): Promise<{ uid: string; role: string }> {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  if (claims?.admin !== true) {
    throw new HttpsError('permission-denied', 'Administrator privileges required.');
  }
  const adminSnap = await db.collection('adminUsers').doc(uid).get();
  const adminData = adminSnap.data();
  if (!adminSnap.exists || adminData?.isActive !== true) {
    throw new HttpsError('permission-denied', 'Active administrator record required.');
  }
  return {
    uid,
    role: typeof adminData.role === 'string' ? adminData.role : 'support',
  };
}

/**
 * Lists user profiles for the Admin Dashboard (Week 3 initial profile inspection).
 */
export async function handleListAdminUserProfiles(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined
) {
  await assertAuthorizedAdminReader(uid, claims);
  triggerExpiredSelfieVideoSweepInBackground();

  const snapshot = await db.collection('users').orderBy('createdAt', 'desc').limit(50).get();
  const users = snapshot.docs.map((docSnap) => {
    const data = docSnap.data();
    return {
      uid: docSnap.id,
      userCode:
        typeof data.userCode === 'string' && data.userCode
          ? data.userCode
          : generateUserCode(docSnap.id),
      fullName:
        typeof data.fullName === 'string'
          ? data.fullName
          : typeof data.displayName === 'string'
            ? data.displayName
            : '',
      displayName: typeof data.displayName === 'string' ? data.displayName : '',
      firstName: typeof data.firstName === 'string' ? data.firstName : '',
      dobIso: typeof data.dobIso === 'string' ? data.dobIso : null,
      gender: typeof data.gender === 'string' ? data.gender : '',
      age: typeof data.age === 'number' ? data.age : null,
      bio: typeof data.bio === 'string' ? data.bio : '',
      interests: Array.isArray(data.interests) ? data.interests : [],
      hobbies: Array.isArray(data.hobbies) ? data.hobbies : [],
      lifestyle: data.lifestyle ?? {},
      location: data.location ?? { city: '', country: '' },
      photos: Array.isArray(data.photos) ? data.photos : [],
      profileCompletion: typeof data.profileCompletion === 'number' ? data.profileCompletion : 0,
      isVerified: data.isVerified === true,
      verificationStatus:
        typeof data.verificationStatus === 'string' ? data.verificationStatus : 'unsubmitted',
      selfieVerification: maskExpiredSelfieVideo(
        data.selfieVerification as Record<string, unknown> | null | undefined
      ),
      accountStatus: typeof data.accountStatus === 'string' ? data.accountStatus : 'active',
      subscriptionStatus:
        typeof data.subscriptionStatus === 'string' ? data.subscriptionStatus : 'free',
      latestOrderId: typeof data.latestOrderId === 'string' ? data.latestOrderId : null,
      orderIds: Array.isArray(data.orderIds) ? (data.orderIds as string[]) : [],
    };
  });

  return { users };
}

export const listAdminUserProfiles = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleListAdminUserProfiles(request.auth?.uid, request.auth?.token)
);

/**
 * Lists verification submissions for authorized moderation roles (super_admin, moderator).
 */
export async function handleListVerifications(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  const admin = await assertAuthorizedAdminReader(uid, claims);
  if (!MODERATION_ROLES.has(admin.role)) {
    throw new HttpsError(
      'permission-denied',
      'Only moderators and super admins can access verification queues.'
    );
  }
  triggerExpiredSelfieVideoSweepInBackground();

  const statusFilter =
    data && typeof data === 'object' && typeof (data as { status?: unknown }).status === 'string'
      ? (data as { status: string }).status
      : 'pending';

  const query =
    statusFilter === 'all'
      ? db.collection('verifications').orderBy('submittedAt', 'desc').limit(50)
      : db
          .collection('verifications')
          .where('status', '==', statusFilter)
          .orderBy('submittedAt', 'desc')
          .limit(50);

  const snapshot = await query.get();
  const verifications = snapshot.docs.map((docSnap) => {
    const rawItem = docSnap.data();
    const item = maskExpiredSelfieVideo(rawItem) ?? rawItem;
    return {
      verificationId: docSnap.id,
      userId: String(item.userId ?? ''),
      userDisplayName: String(item.userDisplayName ?? ''),
      type: String(item.type ?? 'selfie_pose'),
      mediaKind: typeof item.mediaKind === 'string' ? item.mediaKind : 'image',
      contentType: typeof item.contentType === 'string' ? item.contentType : 'image/jpeg',
      durationSeconds: typeof item.durationSeconds === 'number' ? item.durationSeconds : null,
      url: typeof item.url === 'string' ? item.url : null,
      thumbnailUrl: typeof item.thumbnailUrl === 'string' ? item.thumbnailUrl : null,
      storagePath: String(item.storagePath ?? ''),
      status: String(item.status ?? 'pending'),
      reviewedBy: item.reviewedBy ?? null,
      rejectionReason: item.rejectionReason ?? null,
      submittedAt: item.submittedAt?.toDate?.()?.toISOString?.() ?? null,
      reviewedAt: item.reviewedAt?.toDate?.()?.toISOString?.() ?? null,
    };
  });

  return { verifications };
}

export const listVerifications = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleListVerifications(request.auth?.uid, request.auth?.token, request.data)
);

/**
 * Approves or rejects a verification request.
 * Strictly restricted to active moderators and super_admins.
 */
export async function handleReviewVerification(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  const admin = await assertAuthorizedAdminReader(uid, claims);
  if (!MODERATION_ROLES.has(admin.role)) {
    throw new HttpsError(
      'permission-denied',
      'Only authorized moderators and super admins can approve or reject verifications.'
    );
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Verification review payload must be an object.');
  }

  const payload = data as {
    verificationId?: unknown;
    decision?: unknown;
    rejectionReason?: unknown;
  };
  const verificationId =
    typeof payload.verificationId === 'string' ? payload.verificationId.trim() : '';
  const decision = payload.decision;
  const rejectionReason =
    typeof payload.rejectionReason === 'string' ? payload.rejectionReason.trim() : '';

  if (!verificationId) {
    throw new HttpsError('invalid-argument', 'verificationId is required.');
  }
  if (decision !== 'approved' && decision !== 'rejected') {
    throw new HttpsError('invalid-argument', 'Decision must be "approved" or "rejected".');
  }
  if (decision === 'rejected' && rejectionReason.length < 5) {
    throw new HttpsError(
      'invalid-argument',
      'A rejection reason (at least 5 characters) is required when rejecting.'
    );
  }

  const verificationRef = db.collection('verifications').doc(verificationId);
  const auditRef = db.collection('adminLogs').doc();

  const result = await db.runTransaction(async (tx) => {
    const verSnap = await tx.get(verificationRef);
    if (!verSnap.exists) {
      throw new HttpsError('not-found', 'Verification request not found.');
    }

    const verData = verSnap.data() ?? {};
    if (verData.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'Only pending verifications can be reviewed.');
    }

    const targetUserId = String(verData.userId ?? '');
    if (!targetUserId) {
      throw new HttpsError('internal', 'Verification record is missing userId.');
    }

    const userRef = db.collection('users').doc(targetUserId);
    const now = FieldValue.serverTimestamp();
    const resolvedReason = decision === 'rejected' ? rejectionReason : null;

    tx.update(verificationRef, {
      status: decision,
      reviewedBy: admin.uid,
      reviewedAt: now,
      rejectionReason: resolvedReason,
    });

    tx.update(userRef, {
      isVerified: decision === 'approved',
      verificationStatus: decision,
      verificationRejectionReason: resolvedReason,
      'selfieVerification.status': decision,
      updatedAt: now,
    });

    tx.set(auditRef, {
      logId: auditRef.id,
      adminId: admin.uid,
      action: `verification.${decision}`,
      targetCollection: 'verifications',
      targetId: verificationId,
      metadata: {
        targetUserId,
        decision,
        rejectionReason: resolvedReason,
      },
      createdAt: now,
    });

    return {
      verificationId,
      status: decision,
      targetUserId,
      verData,
      resolvedReason,
      logId: auditRef.id,
    };
  });

  await Promise.all([
    syncUserFieldsToMongo(result.targetUserId, {
      isVerified: result.status === 'approved',
      verificationStatus: result.status,
      verificationRejectionReason: result.resolvedReason,
      'selfieVerification.status': result.status,
    }),
    syncVerificationToMongo({
      verificationId: result.verificationId,
      uid: result.targetUserId,
      userDisplayName: String(result.verData.userDisplayName ?? ''),
      type: String(result.verData.type ?? 'selfie_pose'),
      mediaKind: typeof result.verData.mediaKind === 'string' ? result.verData.mediaKind : 'image',
      durationSeconds:
        typeof result.verData.durationSeconds === 'number'
          ? result.verData.durationSeconds
          : null,
      storagePath: String(result.verData.storagePath ?? ''),
      url: typeof result.verData.url === 'string' ? result.verData.url : null,
      videoUrl: typeof result.verData.videoUrl === 'string' ? result.verData.videoUrl : null,
      thumbnailUrl:
        typeof result.verData.thumbnailUrl === 'string' ? result.verData.thumbnailUrl : null,
      contentType: String(result.verData.contentType ?? 'image/jpeg'),
      sizeBytes: Number(result.verData.sizeBytes ?? 0),
      status: result.status,
      reviewedBy: admin.uid,
      rejectionReason: result.resolvedReason,
    }),
    syncAdminLogToMongo({
      logId: result.logId,
      adminId: admin.uid,
      action: `verification.${result.status}`,
      targetCollection: 'verifications',
      targetId: result.verificationId,
      metadata: {
        targetUserId: result.targetUserId,
        decision: result.status,
        rejectionReason: result.resolvedReason,
      },
    }),
  ]);

  return {
    verificationId: result.verificationId,
    status: result.status,
    targetUserId: result.targetUserId,
  };
}

export const reviewVerification = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleReviewVerification(request.auth?.uid, request.auth?.token, request.data)
);

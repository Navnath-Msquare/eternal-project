import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from '../config/firebaseAdmin';
import {
  syncBanAppealToMongo,
  syncBlockToMongo,
  syncReportToMongo,
  syncUserFieldsToMongo,
} from '../db/mongoRepository';
import { assertActiveAuthenticatedUser, buildMatchId } from '../utils/authGuards';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

export const REPORT_CATEGORIES = [
  'fake_profile',
  'inappropriate_photos',
  'harassment',
  'spam_scam',
  'underage',
  'other',
] as const;

export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

/**
 * Blocks a user, preventing discovery visibility, matching, and chat messaging.
 */
export async function handleBlockUser(uid: string | undefined, data: unknown) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  const payload =
    data && typeof data === 'object' ? (data as { targetUserId?: unknown; reason?: unknown }) : {};
  const targetUserId =
    typeof payload.targetUserId === 'string' ? payload.targetUserId.trim() : '';
  const reason = typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 200) : null;

  if (!targetUserId) {
    throw new HttpsError('invalid-argument', 'targetUserId is required.');
  }
  if (targetUserId === userCtx.uid) {
    throw new HttpsError('invalid-argument', 'You cannot block yourself.');
  }

  const blockRef = db.collection('blocks').doc(`${userCtx.uid}_${targetUserId}`);
  const matchRef = db.collection('matches').doc(buildMatchId(userCtx.uid, targetUserId));
  const now = FieldValue.serverTimestamp();

  await db.runTransaction(async (tx) => {
    const matchSnap = await tx.get(matchRef);
    tx.set(blockRef, {
      blockId: blockRef.id,
      blockerId: userCtx.uid,
      blockedUserId: targetUserId,
      reason,
      createdAt: now,
    });

    if (matchSnap.exists) {
      tx.update(matchRef, {
        status: 'blocked',
        blockedBy: userCtx.uid,
        updatedAt: now,
      });
    }
  });

  await syncBlockToMongo({
    blockId: blockRef.id,
    blockerId: userCtx.uid,
    blockedUserId: targetUserId,
    reason: reason ?? undefined,
  });

  return { blocked: true, targetUserId };
}

export const blockUser = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleBlockUser(request.auth?.uid, request.data)
);

/**
 * Removes a user block initiated by the authenticated user.
 */
export async function handleUnblockUser(uid: string | undefined, data: unknown) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  const targetUserId =
    data && typeof data === 'object' && typeof (data as { targetUserId?: unknown }).targetUserId === 'string'
      ? (data as { targetUserId: string }).targetUserId.trim()
      : '';
  if (!targetUserId) {
    throw new HttpsError('invalid-argument', 'targetUserId is required.');
  }

  const blockRef = db.collection('blocks').doc(`${userCtx.uid}_${targetUserId}`);
  const reverseBlockRef = db.collection('blocks').doc(`${targetUserId}_${userCtx.uid}`);
  const matchRef = db.collection('matches').doc(buildMatchId(userCtx.uid, targetUserId));

  await db.runTransaction(async (tx) => {
    const [reverseSnap, matchSnap] = await Promise.all([
      tx.get(reverseBlockRef),
      tx.get(matchRef),
    ]);

    tx.delete(blockRef);
    if (matchSnap.exists && matchSnap.data()?.status === 'blocked' && !reverseSnap.exists) {
      tx.update(matchRef, {
        status: 'active',
        blockedBy: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  });

  await syncBlockToMongo({
    blockId: blockRef.id,
    blockerId: userCtx.uid,
    blockedUserId: targetUserId,
    removed: true,
  });

  return { unblocked: true, targetUserId };
}

export const unblockUser = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleUnblockUser(request.auth?.uid, request.data)
);

/**
 * Lists users blocked by the authenticated user.
 */
export async function handleGetBlockedUsers(uid: string | undefined) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  const snap = await db.collection('blocks').where('blockerId', '==', userCtx.uid).get();

  const blockedUsers = [];
  for (const docSnap of snap.docs) {
    const b = docSnap.data();
    const targetId = String(b.blockedUserId ?? '');
    const userSnap = targetId ? await db.collection('users').doc(targetId).get() : null;
    blockedUsers.push({
      blockId: docSnap.id,
      blockedUserId: targetId,
      displayName: String(
        userSnap?.data()?.displayName ?? userSnap?.data()?.firstName ?? 'Former Member'
      ),
      createdAt: b.createdAt?.toDate?.()?.toISOString?.() ?? null,
    });
  }

  return { blockedUsers };
}

export const getBlockedUsers = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleGetBlockedUsers(request.auth?.uid)
);

/**
 * Submits a safety report with category validation and duplicate-report rate limiting.
 */
export async function handleSubmitReport(uid: string | undefined, data: unknown) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Report payload must be an object.');
  }

  const payload = data as {
    reportedUserId?: unknown;
    category?: unknown;
    details?: unknown;
    matchId?: unknown;
    photoId?: unknown;
  };
  const reportedUserId =
    typeof payload.reportedUserId === 'string' ? payload.reportedUserId.trim() : '';
  const category = payload.category as ReportCategory;
  const details = typeof payload.details === 'string' ? payload.details.trim().slice(0, 1000) : '';
  const matchId = typeof payload.matchId === 'string' ? payload.matchId.trim() : null;
  const photoId = typeof payload.photoId === 'string' ? payload.photoId.trim() : null;

  if (!reportedUserId) {
    throw new HttpsError('invalid-argument', 'reportedUserId is required.');
  }
  if (reportedUserId === userCtx.uid) {
    throw new HttpsError('invalid-argument', 'You cannot report yourself.');
  }
  if (!REPORT_CATEGORIES.includes(category)) {
    throw new HttpsError(
      'invalid-argument',
      `Invalid report category. Allowed: ${REPORT_CATEGORIES.join(', ')}.`
    );
  }

  // Prevent duplicate pending reports by the same reporter for the same target
  const existingSnap = await db
    .collection('reports')
    .where('reporterId', '==', userCtx.uid)
    .where('reportedUserId', '==', reportedUserId)
    .where('status', 'in', ['pending', 'reviewing'])
    .limit(1)
    .get();

  if (!existingSnap.empty) {
    throw new HttpsError(
      'already-exists',
      'You already have an open report for this user under review.'
    );
  }

  const reportRef = db.collection('reports').doc();
  const now = FieldValue.serverTimestamp();
  await reportRef.set({
    reportId: reportRef.id,
    reporterId: userCtx.uid,
    reportedUserId,
    category,
    details,
    matchId,
    photoId,
    status: 'pending',
    reviewedBy: null,
    moderatorNotes: null,
    resolutionAction: null,
    createdAt: now,
    updatedAt: now,
  });

  await syncReportToMongo({
    reportId: reportRef.id,
    reporterId: userCtx.uid,
    reportedUserId,
    category,
    details,
    matchId,
    status: 'pending',
  });

  // Safety screening escalation: automatically quarantine profiles with underage reports
  // or multiple reports from discovery recommendations until an admin reviews them.
  try {
    const targetReportsSnap = await db
      .collection('reports')
      .where('reportedUserId', '==', reportedUserId)
      .limit(5)
      .get();
    const shouldFlag = category === 'underage' || targetReportsSnap.size >= 2;
    if (shouldFlag) {
      await db.collection('users').doc(reportedUserId).update({
        safetyScreeningStatus: 'flagged',
        safetyRiskLevel: category === 'underage' ? 'high' : 'elevated',
        updatedAt: now,
      });
    }
  } catch {
    // Do not fail report creation if target doc does not exist
  }

  return { reportId: reportRef.id, status: 'pending' as const };
}

export const submitReport = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleSubmitReport(request.auth?.uid, request.data)
);

const E164_CONTACT_REGEX = /^\+[1-9]\d{6,14}$/;

/**
 * Adds phone numbers (family, colleagues, exes) to the user's privacy pre-block list
 * so neither side appears in each other's Discovery feed.
 */
export async function handleBlockContactNumbers(uid: string | undefined, data: unknown) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  const rawList =
    data && typeof data === 'object' && Array.isArray((data as { phoneNumbers?: unknown }).phoneNumbers)
      ? (data as { phoneNumbers: unknown[] }).phoneNumbers
      : [];

  const normalized = Array.from(
    new Set(
      rawList
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.replace(/[\s()-]/g, '').trim())
        .filter((item) => E164_CONTACT_REGEX.test(item))
    )
  ).slice(0, 50);

  if (normalized.length === 0) {
    throw new HttpsError(
      'invalid-argument',
      'Provide at least one valid phone number in international format (e.g. +919876543210).'
    );
  }

  const existing = Array.isArray(userCtx.data.blockedPhoneNumbers)
    ? (userCtx.data.blockedPhoneNumbers as string[])
    : [];
  const nextList = Array.from(new Set([...existing, ...normalized])).slice(0, 200);

  await db.collection('users').doc(userCtx.uid).update({
    blockedPhoneNumbers: nextList,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await syncUserFieldsToMongo(userCtx.uid, { blockedPhoneNumbers: nextList });

  return { blockedPhoneNumbers: nextList };
}

export const blockContactNumbers = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleBlockContactNumbers(request.auth?.uid, request.data)
);

export async function handleUnblockContactNumber(uid: string | undefined, data: unknown) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  const rawPhone =
    data && typeof data === 'object' && typeof (data as { phoneNumber?: unknown }).phoneNumber === 'string'
      ? (data as { phoneNumber: string }).phoneNumber.replace(/[\s()-]/g, '').trim()
      : '';

  if (!rawPhone) {
    throw new HttpsError('invalid-argument', 'phoneNumber is required.');
  }

  const existing = Array.isArray(userCtx.data.blockedPhoneNumbers)
    ? (userCtx.data.blockedPhoneNumbers as string[])
    : [];
  const nextList = existing.filter((p) => p !== rawPhone);

  await db.collection('users').doc(userCtx.uid).update({
    blockedPhoneNumbers: nextList,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await syncUserFieldsToMongo(userCtx.uid, { blockedPhoneNumbers: nextList });

  return { blockedPhoneNumbers: nextList };
}

export const unblockContactNumber = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleUnblockContactNumber(request.auth?.uid, request.data)
);

export async function handleGetBlockedContacts(uid: string | undefined) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  const blockedPhoneNumbers = Array.isArray(userCtx.data.blockedPhoneNumbers)
    ? (userCtx.data.blockedPhoneNumbers as string[])
    : [];
  return { blockedPhoneNumbers };
}

export const getBlockedContacts = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleGetBlockedContacts(request.auth?.uid)
);

/**
 * Returns transparent account status, moderation explanation, waitlist state, and latest appeal
 * even when an account is suspended or banned.
 */
export async function handleGetMyModerationStatus(uid: string | undefined) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) {
    return {
      accountStatus: 'unregistered',
      moderationReason: null,
      waitlistStatus: 'active',
      latestAppeal: null,
    };
  }

  const userData = userSnap.data() ?? {};
  let latestAppeal: Record<string, unknown> | null = null;
  try {
    const appealSnap = await db
      .collection('banAppeals')
      .where('userId', '==', uid)
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();
    if (!appealSnap.empty) {
      const a = appealSnap.docs[0].data();
      latestAppeal = {
        appealId: appealSnap.docs[0].id,
        status: String(a.status ?? 'pending'),
        appealReason: String(a.appealReason ?? ''),
        requestRefund: a.requestRefund === true,
        moderatorNotes: typeof a.moderatorNotes === 'string' ? a.moderatorNotes : null,
        createdAt: a.createdAt?.toDate?.()?.toISOString?.() ?? null,
      };
    }
  } catch {
    latestAppeal = null;
  }

  return {
    accountStatus: String(userData.accountStatus ?? 'active'),
    moderationReason:
      typeof userData.moderationReason === 'string' ? userData.moderationReason : null,
    waitlistStatus: String(userData.waitlistStatus ?? 'active'),
    latestAppeal,
  };
}

export const getMyModerationStatus = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleGetMyModerationStatus(request.auth?.uid)
);

/**
 * Allows a suspended or banned user to submit a fair appeal and optional subscription refund request.
 */
export async function handleSubmitBanAppeal(uid: string | undefined, data: unknown) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'User account not found.');
  }

  const userData = userSnap.data() ?? {};
  const accountStatus = String(userData.accountStatus ?? 'active');
  if (accountStatus !== 'suspended' && accountStatus !== 'banned') {
    throw new HttpsError(
      'failed-precondition',
      'Appeals are only available for suspended or banned accounts.'
    );
  }

  const payload =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as { appealReason?: unknown; requestRefund?: unknown })
      : {};
  const appealReason =
    typeof payload.appealReason === 'string' ? payload.appealReason.trim().slice(0, 1000) : '';
  const requestRefund = payload.requestRefund === true;

  if (appealReason.length < 10) {
    throw new HttpsError(
      'invalid-argument',
      'Please provide a clear appeal explanation (at least 10 characters).'
    );
  }

  const pendingSnap = await db
    .collection('banAppeals')
    .where('userId', '==', uid)
    .where('status', '==', 'pending')
    .limit(1)
    .get();
  if (!pendingSnap.empty) {
    throw new HttpsError('already-exists', 'You already have an appeal under review.');
  }

  const appealRef = db.collection('banAppeals').doc();
  const now = FieldValue.serverTimestamp();
  await appealRef.set({
    appealId: appealRef.id,
    userId: uid,
    accountStatusAtAppeal: accountStatus,
    originalModerationReason:
      typeof userData.moderationReason === 'string' ? userData.moderationReason : null,
    appealReason,
    requestRefund,
    status: 'pending',
    reviewedBy: null,
    moderatorNotes: null,
    createdAt: now,
    updatedAt: now,
  });

  await syncBanAppealToMongo({
    appealId: appealRef.id,
    uid,
    accountStatusAtAppeal: accountStatus,
    appealReason,
    requestRefund,
    status: 'pending',
  });

  return { appealId: appealRef.id, status: 'pending' as const };
}

export const submitBanAppeal = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleSubmitBanAppeal(request.auth?.uid, request.data)
);

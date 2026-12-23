import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db, storage } from '../config/firebaseAdmin';
import {
  syncAdminLogToMongo,
  syncBanAppealToMongo,
  syncReportToMongo,
  syncUserFieldsToMongo,
} from '../db/mongoRepository';
import { assertAdminRole } from '../utils/authGuards';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

/**
 * Lists safety reports for Moderators and Super Admins (Week 9).
 */
export async function handleAdminListReports(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  await assertAdminRole(uid, claims, ['super_admin', 'moderator']);
  const statusFilter =
    data && typeof data === 'object' && typeof (data as { status?: unknown }).status === 'string'
      ? (data as { status: string }).status
      : 'pending';

  const query =
    statusFilter === 'all'
      ? db.collection('reports').orderBy('createdAt', 'desc').limit(100)
      : db
          .collection('reports')
          .where('status', '==', statusFilter)
          .orderBy('createdAt', 'desc')
          .limit(100);

  const snap = await query.get();
  return {
    reports: snap.docs.map((d) => {
      const r = d.data();
      return {
        reportId: d.id,
        category: String(r.category ?? r.reason ?? 'other'),
        reporterId: String(r.reporterId ?? ''),
        reportedUserId: String(r.reportedUserId ?? ''),
        details: String(r.details ?? ''),
        matchId: r.matchId ?? null,
        photoId: r.photoId ?? null,
        status: String(r.status ?? 'pending'),
        reviewedBy: r.reviewedBy ?? null,
        moderatorNotes: r.moderatorNotes ?? null,
        resolutionAction: r.resolutionAction ?? null,
        createdAt: r.createdAt?.toDate?.()?.toISOString?.() ?? null,
      };
    }),
  };
}

export const adminListReports = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminListReports(request.auth?.uid, request.auth?.token, request.data)
);

/**
 * Transitions a safety report and optionally applies warn/suspend/ban moderation action.
 */
export async function handleAdminModerateReport(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  const admin = await assertAdminRole(uid, claims, ['super_admin', 'moderator']);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Moderation payload must be an object.');
  }

  const payload = data as {
    reportId?: unknown;
    action?: unknown;
    moderatorNotes?: unknown;
  };
  const reportId = typeof payload.reportId === 'string' ? payload.reportId.trim() : '';
  const action = String(payload.action ?? '');
  const moderatorNotes =
    typeof payload.moderatorNotes === 'string' ? payload.moderatorNotes.trim().slice(0, 1000) : '';

  if (!reportId) {
    throw new HttpsError('invalid-argument', 'reportId is required.');
  }
  if (!['reviewing', 'warn', 'suspend', 'ban', 'resolve'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Invalid report moderation action.');
  }

  const reportRef = db.collection('reports').doc(reportId);
  const logRef = db.collection('adminLogs').doc();

  const txOut = await db.runTransaction(async (tx) => {
    const reportSnap = await tx.get(reportRef);
    if (!reportSnap.exists) {
      throw new HttpsError('not-found', 'Report not found.');
    }

    const rData = reportSnap.data() ?? {};
    const targetUid = String(rData.reportedUserId ?? '');
    const nextReportStatus = action === 'reviewing' ? 'reviewing' : 'resolved';
    const now = FieldValue.serverTimestamp();

    tx.update(reportRef, {
      status: nextReportStatus,
      reviewedBy: admin.uid,
      moderatorNotes: moderatorNotes || rData.moderatorNotes || null,
      resolutionAction: action,
      updatedAt: now,
    });

    if (targetUid && (action === 'suspend' || action === 'ban')) {
      tx.update(db.collection('users').doc(targetUid), {
        accountStatus: action === 'suspend' ? 'suspended' : 'banned',
        moderationReason: moderatorNotes || `Action from report ${reportId}`,
        updatedAt: now,
      });
    }

    tx.set(logRef, {
      logId: logRef.id,
      adminId: admin.uid,
      action: `report.${action}`,
      targetCollection: 'reports',
      targetId: reportId,
      metadata: { targetUid, nextReportStatus, moderatorNotes },
      createdAt: now,
    });

    return {
      reportId,
      status: nextReportStatus,
      action,
      targetUid,
      rData,
    };
  });

  await Promise.all([
    syncReportToMongo({
      reportId: txOut.reportId,
      reporterId: String(txOut.rData.reporterId ?? ''),
      reportedUserId: txOut.targetUid,
      category: String(txOut.rData.category ?? txOut.rData.reason ?? 'other'),
      details: String(txOut.rData.details ?? ''),
      matchId: typeof txOut.rData.matchId === 'string' ? txOut.rData.matchId : null,
      status: txOut.status,
      resolutionAction: txOut.action,
      reviewedBy: admin.uid,
    }),
    ...(txOut.targetUid && (action === 'suspend' || action === 'ban')
      ? [
          syncUserFieldsToMongo(txOut.targetUid, {
            accountStatus: action === 'suspend' ? 'suspended' : 'banned',
            moderationReason: moderatorNotes || `Action from report ${reportId}`,
          }),
        ]
      : []),
    syncAdminLogToMongo({
      logId: logRef.id,
      adminId: admin.uid,
      action: `report.${action}`,
      targetCollection: 'reports',
      targetId: reportId,
      metadata: { targetUid: txOut.targetUid, nextReportStatus: txOut.status, moderatorNotes },
    }),
  ]);

  return { reportId: txOut.reportId, status: txOut.status, action: txOut.action };
}

export const adminModerateReport = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminModerateReport(request.auth?.uid, request.auth?.token, request.data)
);

/**
 * Removes or flags a reported profile photo (Moderator / Super Admin only).
 */
export async function handleAdminModeratePhoto(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  const admin = await assertAdminRole(uid, claims, ['super_admin', 'moderator']);
  const payload =
    data && typeof data === 'object'
      ? (data as { targetUid?: unknown; photoId?: unknown; action?: unknown; reason?: unknown })
      : {};
  const targetUid = typeof payload.targetUid === 'string' ? payload.targetUid.trim() : '';
  const photoId = typeof payload.photoId === 'string' ? payload.photoId.trim() : '';
  const action = payload.action === 'remove' ? 'remove' : payload.action === 'approve' ? 'approve' : null;
  const reason = typeof payload.reason === 'string' ? payload.reason.trim() : '';

  if (!targetUid || !photoId || !action) {
    throw new HttpsError('invalid-argument', 'targetUid, photoId, and valid action are required.');
  }

  const userRef = db.collection('users').doc(targetUid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'User not found.');
  }

  const currentPhotos = Array.isArray(userSnap.data()?.photos)
    ? (userSnap.data()!.photos as Array<Record<string, unknown>>)
    : [];
  const targetPhoto = currentPhotos.find((p) => p.id === photoId);
  if (!targetPhoto) {
    throw new HttpsError('not-found', 'Photo not found on user profile.');
  }

  const nextPhotos =
    action === 'remove'
      ? currentPhotos.filter((p) => p.id !== photoId).map((p, idx) => ({ ...p, order: idx }))
      : currentPhotos.map((p) => (p.id === photoId ? { ...p, moderationStatus: 'approved' } : p));

  const now = FieldValue.serverTimestamp();
  await userRef.update({
    photos: nextPhotos,
    photoModerationNotice:
      action === 'remove'
        ? reason || 'A profile photo was removed for violating community guidelines.'
        : null,
    updatedAt: now,
  });

  if (action === 'remove' && typeof targetPhoto.storagePath === 'string') {
    const { deleteMediaFile } = await import('../media/mediaStore');
    await deleteMediaFile(targetPhoto.storagePath);
    try {
      await storage.bucket().file(targetPhoto.storagePath).delete({ ignoreNotFound: true });
    } catch (err) {
      console.warn('[PhotoModeration] Storage delete warning:', err);
    }
  }

  await db.collection('adminLogs').add({
    adminId: admin.uid,
    action: `photo.${action}`,
    targetCollection: 'users',
    targetId: targetUid,
    metadata: { photoId, reason },
    createdAt: now,
  });

  await syncUserFieldsToMongo(targetUid, {
    photos: nextPhotos,
    photoModerationNotice:
      action === 'remove'
        ? reason || 'A profile photo was removed for violating community guidelines.'
        : null,
  });

  return { targetUid, photoId, action };
}

export const adminModeratePhoto = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminModeratePhoto(request.auth?.uid, request.auth?.token, request.data)
);

/**
 * Lists match records for Admin Matches Management (never exposes private messages).
 */
export async function handleAdminListMatches(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  await assertAdminRole(uid, claims, ['super_admin', 'moderator', 'support']);
  const queryText =
    data && typeof data === 'object' && typeof (data as { query?: unknown }).query === 'string'
      ? (data as { query: string }).query.trim().toLowerCase()
      : '';

  const snap = await db.collection('matches').orderBy('createdAt', 'desc').limit(100).get();
  const matches = snap.docs
    .map((d) => {
      const m = d.data();
      return {
        matchId: d.id,
        participantIds: Array.isArray(m.participantIds) ? (m.participantIds as string[]) : [],
        status: String(m.status ?? 'active'),
        createdAt: m.createdAt?.toDate?.()?.toISOString?.() ?? null,
      };
    })
    .filter((m) => {
      if (!queryText) return true;
      return (
        m.matchId.toLowerCase().includes(queryText) ||
        m.participantIds.some((id) => id.toLowerCase().includes(queryText))
      );
    });

  return { matches };
}

export const adminListMatches = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminListMatches(request.auth?.uid, request.auth?.token, request.data)
);

/**
 * Allows moderators/super_admin to inspect messages ONLY for a reported conversation (Week 6/9).
 */
export async function handleAdminGetReportedConversation(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  await assertAdminRole(uid, claims, ['super_admin', 'moderator']);
  const reportId =
    data && typeof data === 'object' && typeof (data as { reportId?: unknown }).reportId === 'string'
      ? (data as { reportId: string }).reportId.trim()
      : '';
  if (!reportId) {
    throw new HttpsError('invalid-argument', 'reportId is required.');
  }

  const reportSnap = await db.collection('reports').doc(reportId).get();
  if (!reportSnap.exists) {
    throw new HttpsError('not-found', 'Report not found.');
  }

  const matchId = reportSnap.data()?.matchId;
  if (typeof matchId !== 'string' || !matchId) {
    return { reportId, matchId: null, messages: [] };
  }

  const msgSnap = await db
    .collection('messages')
    .where('matchId', '==', matchId)
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get();

  return {
    reportId,
    matchId,
    messages: msgSnap.docs.map((d) => {
      const msg = d.data();
      return {
        messageId: d.id,
        senderId: String(msg.senderId ?? ''),
        body: String(msg.body ?? ''),
        createdAt: msg.createdAt?.toDate?.()?.toISOString?.() ?? null,
      };
    }),
  };
}

export const adminGetReportedConversation = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminGetReportedConversation(request.auth?.uid, request.auth?.token, request.data)
);

/**
 * Reads & updates Discovery filter limits & daily like settings (Super Admin write only — Week 4/8).
 */
export async function handleAdminUpdateDiscoverySettings(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  const admin = await assertAdminRole(uid, claims, ['super_admin']);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Settings payload must be an object.');
  }

  const payload = data as Record<string, unknown>;
  const freeDailyLikeLimit = Number(payload.freeDailyLikeLimit ?? 20);
  const premiumDailyLikeLimit = Number(payload.premiumDailyLikeLimit ?? 200);
  const minAllowedAge = Number(payload.minAllowedAge ?? 18);
  const maxAllowedAge = Number(payload.maxAllowedAge ?? 100);
  const maxDistanceKm = Number(payload.maxDistanceKm ?? 500);
  const requireFaceVerification = payload.requireFaceVerification === true;
  const waitlistEnabled = payload.waitlistEnabled === true;

  if (freeDailyLikeLimit < 1 || premiumDailyLikeLimit < freeDailyLikeLimit) {
    throw new HttpsError('invalid-argument', 'Invalid daily like limits.');
  }
  if (minAllowedAge < 18 || maxAllowedAge < minAllowedAge || maxDistanceKm < 1) {
    throw new HttpsError('invalid-argument', 'Invalid discovery filter bounds.');
  }

  const now = FieldValue.serverTimestamp();
  await db.collection('appSettings').doc('discovery').set(
    {
      freeDailyLikeLimit,
      premiumDailyLikeLimit,
      minAllowedAge,
      maxAllowedAge,
      maxDistanceKm,
      requireFaceVerification,
      waitlistEnabled,
      updatedBy: admin.uid,
      updatedAt: now,
    },
    { merge: true }
  );

  await db.collection('adminLogs').add({
    adminId: admin.uid,
    action: 'settings.discovery_updated',
    targetCollection: 'appSettings',
    targetId: 'discovery',
    metadata: {
      freeDailyLikeLimit,
      premiumDailyLikeLimit,
      minAllowedAge,
      maxAllowedAge,
      maxDistanceKm,
      requireFaceVerification,
      waitlistEnabled,
    },
    createdAt: now,
  });

  return { updated: true };
}

export const adminUpdateDiscoverySettings = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminUpdateDiscoverySettings(request.auth?.uid, request.auth?.token, request.data)
);

/**
 * Reads & updates CMS content (interests, prompts, onboarding, terms, privacy, support) with versioning (Week 10).
 */
export async function handleAdminUpdateAppContent(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  const admin = await assertAdminRole(uid, claims, ['super_admin']);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Content payload must be an object.');
  }

  const payload = data as Record<string, unknown>;
  const now = FieldValue.serverTimestamp();
  const publicRef = db.collection('appSettings').doc('public');

  const updateFields: Record<string, unknown> = {
    updatedBy: admin.uid,
    updatedAt: now,
    version: FieldValue.increment(1),
  };

  for (const key of [
    'interestCategories',
    'profilePrompts',
    'genderOptions',
    'onboardingSlides',
    'termsAndConditions',
    'privacyPolicy',
    'supportInfo',
    'headlineTagline',
    'maintenanceMode',
  ]) {
    if (key in payload) {
      updateFields[key] = payload[key];
    }
  }

  await publicRef.set(updateFields, { merge: true });

  await db.collection('adminLogs').add({
    adminId: admin.uid,
    action: 'content.updated',
    targetCollection: 'appSettings',
    targetId: 'public',
    metadata: { keys: Object.keys(payload) },
    createdAt: now,
  });

  return { updated: true };
}

export const adminUpdateAppContent = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminUpdateAppContent(request.auth?.uid, request.auth?.token, request.data)
);

/**
 * Lists user ban/suspension appeals for Moderators & Super Admins.
 */
export async function handleAdminListAppeals(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  await assertAdminRole(uid, claims, ['super_admin', 'moderator']);
  const statusFilter =
    data && typeof data === 'object' && typeof (data as { status?: unknown }).status === 'string'
      ? (data as { status: string }).status
      : 'pending';

  const query =
    statusFilter === 'all'
      ? db.collection('banAppeals').orderBy('createdAt', 'desc').limit(100)
      : db
          .collection('banAppeals')
          .where('status', '==', statusFilter)
          .orderBy('createdAt', 'desc')
          .limit(100);

  const snap = await query.get();
  return {
    appeals: snap.docs.map((d) => {
      const a = d.data();
      return {
        appealId: d.id,
        userId: String(a.userId ?? ''),
        accountStatusAtAppeal: String(a.accountStatusAtAppeal ?? 'suspended'),
        originalModerationReason: a.originalModerationReason ?? null,
        appealReason: String(a.appealReason ?? ''),
        requestRefund: a.requestRefund === true,
        status: String(a.status ?? 'pending'),
        reviewedBy: a.reviewedBy ?? null,
        moderatorNotes: a.moderatorNotes ?? null,
        createdAt: a.createdAt?.toDate?.()?.toISOString?.() ?? null,
      };
    }),
  };
}

export const adminListAppeals = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminListAppeals(request.auth?.uid, request.auth?.token, request.data)
);

/**
 * Resolves a ban/suspension appeal with transparent written moderator notes.
 * Approving restores the user's account to active; rejecting retains restriction with notes.
 */
export async function handleAdminReviewBanAppeal(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  const admin = await assertAdminRole(uid, claims, ['super_admin', 'moderator']);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Appeal review payload must be an object.');
  }

  const payload = data as {
    appealId?: unknown;
    decision?: unknown;
    moderatorNotes?: unknown;
  };
  const appealId = typeof payload.appealId === 'string' ? payload.appealId.trim() : '';
  const decision = String(payload.decision ?? '');
  const moderatorNotes =
    typeof payload.moderatorNotes === 'string' ? payload.moderatorNotes.trim().slice(0, 1000) : '';

  if (!appealId) {
    throw new HttpsError('invalid-argument', 'appealId is required.');
  }
  if (decision !== 'approve' && decision !== 'reject') {
    throw new HttpsError('invalid-argument', 'decision must be approve or reject.');
  }
  if (moderatorNotes.length < 3) {
    throw new HttpsError(
      'invalid-argument',
      'Written moderatorNotes are required so the user receives a clear explanation.'
    );
  }

  const appealRef = db.collection('banAppeals').doc(appealId);
  const logRef = db.collection('adminLogs').doc();
  const notifRef = db.collection('notifications').doc();

  const txOut = await db.runTransaction(async (tx) => {
    const appealSnap = await tx.get(appealRef);
    if (!appealSnap.exists) {
      throw new HttpsError('not-found', 'Appeal not found.');
    }

    const aData = appealSnap.data() ?? {};
    const targetUid = String(aData.userId ?? '');
    const nextStatus = decision === 'approve' ? 'approved' : 'rejected';
    const now = FieldValue.serverTimestamp();

    tx.update(appealRef, {
      status: nextStatus,
      reviewedBy: admin.uid,
      moderatorNotes,
      updatedAt: now,
    });

    if (targetUid && decision === 'approve') {
      tx.update(db.collection('users').doc(targetUid), {
        accountStatus: 'active',
        moderationReason: null,
        safetyScreeningStatus: 'cleared',
        safetyRiskLevel: 'normal',
        updatedAt: now,
      });
    }

    if (targetUid) {
      tx.set(notifRef, {
        notificationId: notifRef.id,
        userId: targetUid,
        type: 'system',
        title: decision === 'approve' ? 'Account Appeal Approved' : 'Account Appeal Decision',
        body: moderatorNotes,
        data: { appealId, decision },
        isRead: false,
        readAt: null,
        createdAt: now,
      });
    }

    tx.set(logRef, {
      logId: logRef.id,
      adminId: admin.uid,
      action: `appeal.${decision}`,
      targetCollection: 'banAppeals',
      targetId: appealId,
      metadata: { targetUid, decision, moderatorNotes },
      createdAt: now,
    });

    return { appealId, status: nextStatus, decision, targetUid, aData };
  });

  await Promise.all([
    syncBanAppealToMongo({
      appealId: txOut.appealId,
      uid: txOut.targetUid,
      accountStatusAtAppeal: String(txOut.aData.accountStatusAtAppeal ?? 'suspended'),
      appealReason: String(txOut.aData.appealReason ?? ''),
      requestRefund: txOut.aData.requestRefund === true,
      status: txOut.status,
      moderatorNotes,
      reviewedBy: admin.uid,
    }),
    ...(txOut.targetUid && decision === 'approve'
      ? [
          syncUserFieldsToMongo(txOut.targetUid, {
            accountStatus: 'active',
            moderationReason: null,
            safetyScreeningStatus: 'cleared',
            safetyRiskLevel: 'normal',
          }),
        ]
      : []),
    syncAdminLogToMongo({
      logId: logRef.id,
      adminId: admin.uid,
      action: `appeal.${decision}`,
      targetCollection: 'banAppeals',
      targetId: appealId,
      metadata: { targetUid: txOut.targetUid, decision, moderatorNotes },
    }),
  ]);

  return { appealId: txOut.appealId, status: txOut.status, decision: txOut.decision };
}

export const adminReviewBanAppeal = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminReviewBanAppeal(request.auth?.uid, request.auth?.token, request.data)
);

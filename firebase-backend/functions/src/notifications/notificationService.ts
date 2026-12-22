import { FieldValue } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { adminApp, db } from '../config/firebaseAdmin';
import {
  syncAdminLogToMongo,
  syncNotificationCampaignToMongo,
} from '../db/mongoRepository';
import { assertActiveAuthenticatedUser, assertAdminRole } from '../utils/authGuards';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

/**
 * Registers or refreshes an FCM device token privately for the authenticated user.
 */
export async function handleRegisterDeviceToken(uid: string | undefined, data: unknown) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  const payload =
    data && typeof data === 'object' ? (data as { token?: unknown; platform?: unknown }) : {};
  const token = typeof payload.token === 'string' ? payload.token.trim() : '';
  const platform = typeof payload.platform === 'string' ? payload.platform.trim() : 'unknown';

  if (token.length < 10) {
    throw new HttpsError('invalid-argument', 'A valid device push token is required.');
  }

  await db
    .collection('userDevices')
    .doc(userCtx.uid)
    .set(
      {
        uid: userCtx.uid,
        tokens: FieldValue.arrayUnion(token),
        platform,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  return { registered: true };
}

export const registerDeviceToken = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleRegisterDeviceToken(request.auth?.uid, request.data)
);

/**
 * Removes an FCM token (e.g. on logout or token invalidation).
 */
export async function handleRemoveDeviceToken(uid: string | undefined, data: unknown) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const token =
    data && typeof data === 'object' && typeof (data as { token?: unknown }).token === 'string'
      ? (data as { token: string }).token.trim()
      : '';
  if (!token) {
    return { removed: false };
  }

  await db
    .collection('userDevices')
    .doc(uid)
    .set(
      {
        tokens: FieldValue.arrayRemove(token),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  return { removed: true };
}

export const removeDeviceToken = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleRemoveDeviceToken(request.auth?.uid, request.data)
);

/**
 * Dispatches an in-app notification + optional FCM push respecting user notification preferences
 * and cleaning up invalid/unregistered tokens automatically.
 */
export async function dispatchUserNotification(params: {
  userId: string;
  type: 'new_match' | 'new_message' | 'verification_update' | 'system';
  title: string;
  body: string;
  data?: Record<string, string>;
  skipInAppRecord?: boolean;
}): Promise<{ pushed: number }> {
  const [prefSnap, deviceSnap] = await Promise.all([
    db.collection('userPreferences').doc(params.userId).get(),
    db.collection('userDevices').doc(params.userId).get(),
  ]);

  if (!params.skipInAppRecord) {
    const notifRef = db.collection('notifications').doc();
    await notifRef.set({
      notificationId: notifRef.id,
      userId: params.userId,
      type: params.type,
      title: params.title,
      body: params.body,
      data: params.data ?? {},
      isRead: false,
      readAt: null,
      createdAt: FieldValue.serverTimestamp(),
    });
  }

  const pushEnabled = prefSnap.data()?.pushNotificationsEnabled !== false;
  const tokens = Array.isArray(deviceSnap.data()?.tokens)
    ? (deviceSnap.data()!.tokens as string[]).filter(Boolean)
    : [];

  if (!pushEnabled || tokens.length === 0) {
    return { pushed: 0 };
  }

  try {
    const messaging = getMessaging(adminApp);
    const response = await messaging.sendEachForMulticast({
      tokens,
      notification: { title: params.title, body: params.body },
      data: params.data ?? {},
    });

    const invalidTokens: string[] = [];
    response.responses.forEach((res, idx) => {
      if (
        !res.success &&
        (res.error?.code === 'messaging/registration-token-not-registered' ||
          res.error?.code === 'messaging/invalid-registration-token')
      ) {
        invalidTokens.push(tokens[idx]);
      }
    });

    if (invalidTokens.length > 0) {
      await db
        .collection('userDevices')
        .doc(params.userId)
        .update({
          tokens: FieldValue.arrayRemove(...invalidTokens),
          updatedAt: FieldValue.serverTimestamp(),
        });
    }

    return { pushed: response.successCount };
  } catch (err) {
    console.warn('[Notifications] FCM multicast skipped/failed:', err);
    return { pushed: 0 };
  }
}

/**
 * Admin broadcast or targeted notification campaign (Week 10).
 */
export async function handleSendAdminNotification(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  const admin = await assertAdminRole(uid, claims, ['super_admin', 'moderator']);

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Notification payload must be an object.');
  }

  const payload = data as {
    targetType?: unknown;
    targetUserId?: unknown;
    title?: unknown;
    body?: unknown;
  };
  const targetType = payload.targetType === 'user' ? 'user' : payload.targetType === 'all' ? 'all' : null;
  const targetUserId =
    typeof payload.targetUserId === 'string' ? payload.targetUserId.trim() : '';
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  const body = typeof payload.body === 'string' ? payload.body.trim() : '';

  if (!targetType) {
    throw new HttpsError('invalid-argument', 'targetType must be "all" or "user".');
  }
  if (title.length < 2 || title.length > 120) {
    throw new HttpsError('invalid-argument', 'Title must be between 2 and 120 characters.');
  }
  if (body.length < 2 || body.length > 500) {
    throw new HttpsError('invalid-argument', 'Message body must be between 2 and 500 characters.');
  }
  if (targetType === 'user' && !targetUserId) {
    throw new HttpsError('invalid-argument', 'targetUserId is required for single-user targeting.');
  }

  let recipientIds: string[] = [];
  if (targetType === 'user') {
    const userSnap = await db.collection('users').doc(targetUserId).get();
    if (!userSnap.exists) {
      throw new HttpsError('not-found', 'Target user not found.');
    }
    recipientIds = [targetUserId];
  } else {
    const usersSnap = await db
      .collection('users')
      .where('accountStatus', '==', 'active')
      .limit(500)
      .get();
    recipientIds = usersSnap.docs.map((d) => d.id);
  }

  let totalPushed = 0;
  for (const recipientId of recipientIds) {
    const res = await dispatchUserNotification({
      userId: recipientId,
      type: 'system',
      title,
      body,
      data: { campaignType: targetType },
    });
    totalPushed += res.pushed;
  }

  const campaignRef = db.collection('notificationCampaigns').doc();
  const now = FieldValue.serverTimestamp();
  await campaignRef.set({
    campaignId: campaignRef.id,
    sentBy: admin.uid,
    targetType,
    targetUserId: targetType === 'user' ? targetUserId : null,
    title,
    body,
    recipientCount: recipientIds.length,
    pushDeliveredCount: totalPushed,
    status: 'sent',
    createdAt: now,
  });

  const logRef = db.collection('adminLogs').doc();
  await logRef.set({
    logId: logRef.id,
    adminId: admin.uid,
    action: 'notification.sent',
    targetCollection: 'notificationCampaigns',
    targetId: campaignRef.id,
    metadata: { targetType, recipientCount: recipientIds.length },
    createdAt: now,
  });

  await Promise.all([
    syncNotificationCampaignToMongo({
      campaignId: campaignRef.id,
      sentBy: admin.uid,
      targetType,
      targetUserId: targetType === 'user' ? targetUserId : null,
      title,
      body,
      recipientCount: recipientIds.length,
      pushDeliveredCount: totalPushed,
      status: 'sent',
    }),
    syncAdminLogToMongo({
      logId: logRef.id,
      adminId: admin.uid,
      action: 'notification.sent',
      targetCollection: 'notificationCampaigns',
      targetId: campaignRef.id,
      metadata: { targetType, recipientCount: recipientIds.length },
    }),
  ]);

  return {
    campaignId: campaignRef.id,
    recipientCount: recipientIds.length,
    pushDeliveredCount: totalPushed,
    status: 'sent',
  };
}

export const sendAdminNotification = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleSendAdminNotification(request.auth?.uid, request.auth?.token, request.data)
);

export async function handleListNotificationCampaigns(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined
) {
  await assertAdminRole(uid, claims, ['super_admin', 'moderator', 'support']);
  const snap = await db
    .collection('notificationCampaigns')
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get();

  return {
    campaigns: snap.docs.map((d) => {
      const c = d.data();
      return {
        campaignId: d.id,
        sentBy: String(c.sentBy ?? ''),
        targetType: String(c.targetType ?? 'all'),
        targetUserId: c.targetUserId ?? null,
        title: String(c.title ?? ''),
        body: String(c.body ?? ''),
        recipientCount: Number(c.recipientCount ?? 0),
        pushDeliveredCount: Number(c.pushDeliveredCount ?? 0),
        status: String(c.status ?? 'sent'),
        createdAt: c.createdAt?.toDate?.()?.toISOString?.() ?? null,
      };
    }),
  };
}

export const listNotificationCampaigns = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleListNotificationCampaigns(request.auth?.uid, request.auth?.token)
);

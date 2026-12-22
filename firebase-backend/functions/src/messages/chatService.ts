import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from '../config/firebaseAdmin';
import { syncMessageToMongo } from '../db/mongoRepository';
import { dispatchUserNotification } from '../notifications/notificationService';
import { assertActiveAuthenticatedUser, isPairBlocked } from '../utils/authGuards';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

/**
 * Sends a real-time chat message between two actively matched, unblocked users.
 */
export async function handleSendMessage(uid: string | undefined, data: unknown) {
  const userCtx = await assertActiveAuthenticatedUser(uid);

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Message payload must be an object.');
  }

  const payload = data as { matchId?: unknown; body?: unknown; type?: unknown };
  const matchId = typeof payload.matchId === 'string' ? payload.matchId.trim() : '';
  const body = typeof payload.body === 'string' ? payload.body.trim() : '';
  const type = payload.type === 'icebreaker' ? 'icebreaker' : 'text';

  if (!matchId) {
    throw new HttpsError('invalid-argument', 'matchId is required.');
  }
  if (!body || body.length > 2000) {
    throw new HttpsError('invalid-argument', 'Message body must be 1 to 2000 characters.');
  }

  const matchRef = db.collection('matches').doc(matchId);
  const matchSnap = await matchRef.get();
  if (!matchSnap.exists) {
    throw new HttpsError('not-found', 'Match conversation not found.');
  }

  const matchData = matchSnap.data() ?? {};
  const participants = Array.isArray(matchData.participantIds)
    ? (matchData.participantIds as string[])
    : [];
  if (!participants.includes(userCtx.uid)) {
    throw new HttpsError('permission-denied', 'You are not a participant in this conversation.');
  }
  if (matchData.status !== 'active') {
    throw new HttpsError('permission-denied', 'This conversation is no longer active.');
  }

  const recipientId = participants.find((p) => p !== userCtx.uid);
  if (!recipientId) {
    throw new HttpsError('internal', 'Match recipient is missing.');
  }

  if (await isPairBlocked(userCtx.uid, recipientId)) {
    throw new HttpsError('permission-denied', 'Cannot message a blocked user.');
  }

  const messageRef = db.collection('messages').doc();
  const now = FieldValue.serverTimestamp();
  const batch = db.batch();

  batch.set(messageRef, {
    messageId: messageRef.id,
    matchId,
    participantIds: participants,
    senderId: userCtx.uid,
    type,
    body,
    mediaUrl: null,
    readBy: [userCtx.uid],
    createdAt: now,
  });

  batch.update(matchRef, {
    lastMessageText: body.slice(0, 140),
    lastMessageAt: now,
    updatedAt: now,
    [`unreadCounts.${recipientId}`]: FieldValue.increment(1),
  });

  await batch.commit();

  await syncMessageToMongo({
    messageId: messageRef.id,
    matchId,
    participantIds: participants,
    senderId: userCtx.uid,
    type,
    body,
  });

  const senderName = String(userCtx.data.displayName ?? userCtx.data.firstName ?? 'New message');
  await dispatchUserNotification({
    userId: recipientId,
    type: 'new_message',
    title: senderName,
    body: body.slice(0, 100),
    data: { matchId, messageId: messageRef.id },
  });

  return {
    messageId: messageRef.id,
    matchId,
    sent: true,
  };
}

export const sendMessage = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleSendMessage(request.auth?.uid, request.data)
);

/**
 * Marks messages in a match as read for the authenticated participant.
 */
export async function handleMarkMessagesRead(uid: string | undefined, data: unknown) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  const matchId =
    data && typeof data === 'object' && typeof (data as { matchId?: unknown }).matchId === 'string'
      ? (data as { matchId: string }).matchId.trim()
      : '';
  if (!matchId) {
    throw new HttpsError('invalid-argument', 'matchId is required.');
  }

  const matchRef = db.collection('matches').doc(matchId);
  const matchSnap = await matchRef.get();
  if (!matchSnap.exists) {
    throw new HttpsError('not-found', 'Match not found.');
  }

  const participants = Array.isArray(matchSnap.data()?.participantIds)
    ? (matchSnap.data()!.participantIds as string[])
    : [];
  if (!participants.includes(userCtx.uid)) {
    throw new HttpsError('permission-denied', 'Unauthorized match access.');
  }

  await matchRef.update({
    [`unreadCounts.${userCtx.uid}`]: 0,
  });

  return { matchId, unreadCount: 0 };
}

export const markMessagesRead = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleMarkMessagesRead(request.auth?.uid, request.data)
);

/**
 * Updates ephemeral typing indicator with 10-second expiration.
 */
export async function handleSetTypingStatus(uid: string | undefined, data: unknown) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  const payload =
    data && typeof data === 'object' ? (data as { matchId?: unknown; isTyping?: unknown }) : {};
  const matchId = typeof payload.matchId === 'string' ? payload.matchId.trim() : '';
  const isTyping = payload.isTyping === true;
  if (!matchId) {
    throw new HttpsError('invalid-argument', 'matchId is required.');
  }

  const matchSnap = await db.collection('matches').doc(matchId).get();
  const participants = Array.isArray(matchSnap.data()?.participantIds)
    ? (matchSnap.data()!.participantIds as string[])
    : [];
  if (!matchSnap.exists || !participants.includes(userCtx.uid)) {
    throw new HttpsError('permission-denied', 'Unauthorized match access.');
  }

  const expiresAt = Timestamp.fromDate(new Date(Date.now() + 10_000));
  await db
    .collection('typingIndicators')
    .doc(`${matchId}_${userCtx.uid}`)
    .set({
      matchId,
      participantIds: participants,
      userId: userCtx.uid,
      isTyping,
      expiresAt,
      updatedAt: FieldValue.serverTimestamp(),
    });

  return { ok: true };
}

export const setTypingStatus = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleSetTypingStatus(request.auth?.uid, request.data)
);

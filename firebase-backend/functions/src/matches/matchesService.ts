import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from '../config/firebaseAdmin';
import { assertActiveAuthenticatedUser, isPairBlocked } from '../utils/authGuards';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

/**
 * Lists active, non-expiring matches for the authenticated user with pagination.
 */
export async function handleGetMyMatches(uid: string | undefined, data: unknown) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  const payload =
    data && typeof data === 'object' ? (data as { limit?: unknown }) : {};
  const limit =
    typeof payload.limit === 'number' && payload.limit > 0 && payload.limit <= 50
      ? payload.limit
      : 25;

  const snap = await db
    .collection('matches')
    .where('participantIds', 'array-contains', userCtx.uid)
    .where('status', '==', 'active')
    .orderBy('updatedAt', 'desc')
    .limit(limit)
    .get();

  const matches = [];
  for (const docSnap of snap.docs) {
    const m = docSnap.data();
    const participants = Array.isArray(m.participantIds) ? (m.participantIds as string[]) : [];
    const otherUserId = participants.find((p) => p !== userCtx.uid) ?? '';
    if (!otherUserId || (await isPairBlocked(userCtx.uid, otherUserId))) {
      continue;
    }

    const otherSnap = await db.collection('users').doc(otherUserId).get();
    const other = otherSnap.data() ?? {};
    if (other.accountStatus && other.accountStatus !== 'active') {
      continue;
    }

    const photos = Array.isArray(other.photos) ? other.photos : [];
    const unreadMap =
      m.unreadCounts && typeof m.unreadCounts === 'object'
        ? (m.unreadCounts as Record<string, number>)
        : {};

    matches.push({
      matchId: docSnap.id,
      status: String(m.status ?? 'active'),
      expiresAt: null,
      lastMessageText: typeof m.lastMessageText === 'string' ? m.lastMessageText : null,
      lastMessageAt: m.lastMessageAt?.toDate?.()?.toISOString?.() ?? null,
      unreadCount: typeof unreadMap[userCtx.uid] === 'number' ? unreadMap[userCtx.uid] : 0,
      createdAt: m.createdAt?.toDate?.()?.toISOString?.() ?? null,
      otherUser: {
        uid: otherUserId,
        displayName: String(other.displayName ?? other.firstName ?? 'Member'),
        age: typeof other.age === 'number' ? other.age : null,
        city: String(other.location?.city ?? ''),
        photoUrl: photos[0]?.url ? String(photos[0].url) : null,
        isVerified: other.isVerified === true,
      },
    });
  }

  return { matches };
}

export const getMyMatches = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleGetMyMatches(request.auth?.uid, request.data)
);

/**
 * Returns incoming likes ("Likes You") respecting subscription entitlement:
 * - Free users receive total count and redacted placeholders.
 * - Verified Premium subscribers receive full profile previews.
 */
export async function handleGetLikesYou(uid: string | undefined) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  const canRevealProfiles = userCtx.subscriptionStatus !== 'free';

  const [incomingSnap, outgoingSnap] = await Promise.all([
    db
      .collection('swipes')
      .where('targetUserId', '==', userCtx.uid)
      .where('action', 'in', ['like', 'super_like'])
      .limit(50)
      .get(),
    db.collection('swipes').where('swiperId', '==', userCtx.uid).get(),
  ]);

  const alreadySwipedBack = new Set<string>(
    outgoingSnap.docs
      .map((d) => d.data().targetUserId)
      .filter((id): id is string => typeof id === 'string')
  );

  const likes = [];
  for (const docSnap of incomingSnap.docs) {
    const swipe = docSnap.data();
    const likerId = String(swipe.swiperId ?? '');
    if (!likerId || alreadySwipedBack.has(likerId)) {
      continue;
    }
    if (await isPairBlocked(userCtx.uid, likerId)) {
      continue;
    }

    const userSnap = await db.collection('users').doc(likerId).get();
    const u = userSnap.data() ?? {};
    if (!userSnap.exists || u.accountStatus !== 'active') {
      continue;
    }

    const photos = Array.isArray(u.photos) ? u.photos : [];
    if (canRevealProfiles) {
      likes.push({
        uid: likerId,
        action: String(swipe.action),
        revealed: true,
        displayName: String(u.displayName ?? u.firstName ?? 'Member'),
        age: typeof u.age === 'number' ? u.age : null,
        city: String(u.location?.city ?? ''),
        photoUrl: photos[0]?.url ? String(photos[0].url) : null,
        isVerified: u.isVerified === true,
      });
    } else {
      likes.push({
        uid: null,
        action: String(swipe.action),
        revealed: false,
        displayName: 'Someone liked you',
        age: null,
        city: '',
        photoUrl: null,
        isVerified: false,
      });
    }
  }

  return {
    totalCount: likes.length,
    canRevealProfiles,
    likes,
  };
}

export const getLikesYou = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleGetLikesYou(request.auth?.uid)
);

export function assertValidMatchParticipant(
  uid: string,
  participantIds: unknown
): asserts participantIds is string[] {
  if (!Array.isArray(participantIds) || !participantIds.includes(uid)) {
    throw new HttpsError('permission-denied', 'You are not a participant of this match.');
  }
}

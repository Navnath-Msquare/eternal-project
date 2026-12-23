import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { auth, db, storage } from '../config/firebaseAdmin';
import { syncAccountDeletionToMongo } from '../db/mongoRepository';
import { assertAdminRole } from '../utils/authGuards';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

async function collectQueryDocRefs(
  collectionName: string,
  field: string,
  op: FirebaseFirestore.WhereFilterOp,
  value: string
): Promise<FirebaseFirestore.DocumentReference[]> {
  const col = db.collection(collectionName);
  if (!col || typeof col.where !== 'function') {
    return [];
  }
  const snap = await col.where(field, op, value).get();
  if (!snap || !Array.isArray(snap.docs)) {
    return [];
  }
  return snap.docs.map((d) => d.ref).filter(Boolean);
}

async function deleteRelatedUserDocs(targetUid: string): Promise<void> {
  const col = db.collection('matches');
  const matchRefs: FirebaseFirestore.DocumentReference[] = [];
  if (col && typeof col.where === 'function') {
    const matchSnap = await col.where('participantIds', 'array-contains', targetUid).get();
    if (matchSnap && Array.isArray(matchSnap.docs)) {
      for (const mDoc of matchSnap.docs) {
        if (mDoc.ref && typeof mDoc.ref.collection === 'function') {
          const msgsCol = mDoc.ref.collection('messages');
          if (msgsCol && typeof msgsCol.get === 'function') {
            const msgSnap = await msgsCol.get();
            if (msgSnap && Array.isArray(msgSnap.docs)) {
              matchRefs.push(...msgSnap.docs.map((msg) => msg.ref).filter(Boolean));
            }
          }
        }
        if (mDoc.ref) {
          matchRefs.push(mDoc.ref);
        }
      }
    }
  }

  const relatedLists = await Promise.all([
    collectQueryDocRefs('verifications', 'userId', '==', targetUid),
    collectQueryDocRefs('swipes', 'swiperId', '==', targetUid),
    collectQueryDocRefs('swipes', 'targetUserId', '==', targetUid),
    collectQueryDocRefs('blocks', 'blockerId', '==', targetUid),
    collectQueryDocRefs('blocks', 'blockedUserId', '==', targetUid),
    collectQueryDocRefs('notifications', 'userId', '==', targetUid),
    collectQueryDocRefs('banAppeals', 'userId', '==', targetUid),
  ]);

  const seenPaths = new Set<string>();
  const refsToDelete: FirebaseFirestore.DocumentReference[] = [];
  for (const ref of [...matchRefs, ...relatedLists.flat()]) {
    if (ref && ref.path && !seenPaths.has(ref.path)) {
      seenPaths.add(ref.path);
      refsToDelete.push(ref);
    }
  }

  for (let i = 0; i < refsToDelete.length; i += 400) {
    const chunk = refsToDelete.slice(i, i + 400);
    const cleanupBatch = db.batch();
    for (const ref of chunk) {
      cleanupBatch.delete(ref);
    }
    await cleanupBatch.commit();
  }
}

/**
 * Performs trusted server-side account deletion and cleanup across Firestore, Storage, and Firebase Auth,
 * retaining only minimal anonymized compliance audit metadata.
 */
export async function executeServerAccountDeletion(
  targetUid: string,
  initiatedBy: string,
  reason: string
) {
  const userRef = db.collection('users').doc(targetUid);
  const userSnap = await userRef.get();
  const phoneNumber =
    typeof userSnap.data()?.phoneNumber === 'string' ? userSnap.data()!.phoneNumber : null;

  const batch = db.batch();
  batch.delete(userRef);
  batch.delete(db.collection('userPreferences').doc(targetUid));
  batch.delete(db.collection('userLocations').doc(targetUid));
  batch.delete(db.collection('userDevices').doc(targetUid));
  if (phoneNumber) {
    batch.delete(db.collection('phoneRegistrations').doc(encodeURIComponent(phoneNumber)));
  }

  const deletionReqRef = db.collection('deletionRequests').doc(targetUid);
  batch.set(
    deletionReqRef,
    {
      uid: targetUid,
      status: 'completed',
      initiatedBy,
      reason,
      completedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  const auditRef = db.collection('adminLogs').doc();
  batch.set(auditRef, {
    logId: auditRef.id,
    adminId: initiatedBy,
    action: 'account.deleted',
    targetCollection: 'users',
    targetId: targetUid,
    metadata: { reason },
    createdAt: FieldValue.serverTimestamp(),
  });

  await batch.commit();

  await deleteRelatedUserDocs(targetUid);

  await syncAccountDeletionToMongo({
    uid: targetUid,
    initiatedBy,
    reason,
    logId: auditRef.id,
  });

  // Clean up user profile & verification files in MongoDB MediaStore & Firebase Storage
  try {
    const { deleteUserMediaFiles } = await import('../media/mediaStore');
    await deleteUserMediaFiles(targetUid);
  } catch (err) {
    console.warn('[AccountDeletion] MediaStore cleanup warning:', err);
  }

  try {
    const bucket = storage.bucket();
    await Promise.all([
      bucket.deleteFiles({ prefix: `users/${targetUid}/` }),
      bucket.deleteFiles({ prefix: `verifications/${targetUid}/` }),
    ]);
  } catch (err) {
    console.warn('[AccountDeletion] Storage cleanup warning:', err);
  }

  // Delete Firebase Auth account
  try {
    await auth.deleteUser(targetUid);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    if (code !== 'auth/user-not-found') {
      console.warn('[AccountDeletion] Auth deleteUser warning:', err);
    }
  }

  return { deleted: true, uid: targetUid };
}

/**
 * Allows an authenticated user to delete their own account through the server-side workflow.
 */
export async function handleRequestAccountDeletion(
  uid: string | undefined,
  data: unknown
) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const payload =
    data && typeof data === 'object'
      ? (data as { confirmText?: unknown; reason?: unknown })
      : {};
  const confirmText =
    typeof payload.confirmText === 'string' ? payload.confirmText.trim() : '';
  const reason =
    typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 300) : 'user_requested';

  if (confirmText !== 'DELETE') {
    throw new HttpsError('invalid-argument', 'Type DELETE to confirm account deletion.');
  }

  return executeServerAccountDeletion(uid, uid, reason || 'user_requested');
}

export const requestAccountDeletion = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleRequestAccountDeletion(request.auth?.uid, request.data)
);

/**
 * Allows a Super Admin to execute an account deletion request from the Admin Dashboard.
 */
export async function handleAdminDeleteUser(
  callerUid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  const admin = await assertAdminRole(callerUid, claims, ['super_admin']);
  const payload =
    data && typeof data === 'object' ? (data as { targetUid?: unknown; reason?: unknown }) : {};
  const targetUid = typeof payload.targetUid === 'string' ? payload.targetUid.trim() : '';
  const reason =
    typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 300) : 'admin_deleted';

  if (!targetUid) {
    throw new HttpsError('invalid-argument', 'targetUid is required.');
  }

  return executeServerAccountDeletion(targetUid, admin.uid, reason);
}

export const adminDeleteUser = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminDeleteUser(request.auth?.uid, request.auth?.token, request.data)
);

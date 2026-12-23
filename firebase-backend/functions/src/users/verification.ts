import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, storage } from '../config/firebaseAdmin';
import { syncUserFieldsToMongo, syncVerificationToMongo } from '../db/mongoRepository';
import { analyzeHumanSelfieBase64, type SelfieFaceAnalysisResult } from './faceVerification';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_VIDEO_MIME_TYPES,
  MAX_PHOTO_SIZE_BYTES,
  MAX_VERIFICATION_VIDEO_BYTES,
} from './profileValidation';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';
export const SELFIE_VIDEO_TTL_MS = 24 * 60 * 60 * 1000;
let lastVideoSweepMs = 0;

/**
 * Submits a private selfie verification request.
 * Always initializes status as 'pending' and never accepts client-supplied approval.
 */
export async function handleSubmitVerification(uid: string | undefined, data: unknown) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Verification payload must be an object.');
  }

  const payload = data as Record<string, unknown>;
  if ('status' in payload || 'isVerified' in payload || 'reviewedBy' in payload) {
    throw new HttpsError(
      'permission-denied',
      'Client cannot supply verification approval or reviewer metadata.'
    );
  }

  const storagePath = typeof payload.storagePath === 'string' ? payload.storagePath.trim() : '';
  const url = typeof payload.url === 'string' ? payload.url.trim() : null;
  const thumbnailUrl = typeof payload.thumbnailUrl === 'string' ? payload.thumbnailUrl.trim() : null;
  const thumbnailStoragePath =
    typeof payload.thumbnailStoragePath === 'string' ? payload.thumbnailStoragePath.trim() : null;
  const type =
    payload.type === 'government_id'
      ? 'government_id'
      : payload.type === 'selfie_video'
        ? 'selfie_video'
        : 'selfie_pose';
  const contentType = typeof payload.contentType === 'string' ? payload.contentType.trim().toLowerCase() : '';
  const sizeBytes = Number(payload.sizeBytes);
  const durationSeconds =
    typeof payload.durationSeconds === 'number' && Number.isFinite(payload.durationSeconds)
      ? Math.max(1, Math.min(30, Math.round(payload.durationSeconds)))
      : type === 'selfie_video'
        ? 5
        : null;
  const imageBase64 = typeof payload.imageBase64 === 'string' ? payload.imageBase64 : '';

  if (!storagePath.startsWith(`verifications/${uid}/`)) {
    throw new HttpsError('invalid-argument', 'Verification media must reside in your private verification folder.');
  }

  const isVideoMime = ALLOWED_VIDEO_MIME_TYPES.includes(
    contentType as (typeof ALLOWED_VIDEO_MIME_TYPES)[number]
  );
  const isImageMime = ALLOWED_IMAGE_MIME_TYPES.includes(
    contentType as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
  );

  if (!isVideoMime && !isImageMime) {
    throw new HttpsError(
      'invalid-argument',
      'Invalid verification media type. Use JPEG, PNG, WebP, MP4, MOV, or WebM.'
    );
  }

  const maxAllowedBytes = isVideoMime ? MAX_VERIFICATION_VIDEO_BYTES : MAX_PHOTO_SIZE_BYTES;
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxAllowedBytes) {
    throw new HttpsError(
      'invalid-argument',
      isVideoMime
        ? 'Verification video size must be under 30 MB.'
        : 'Verification image size must be under 10 MB.'
    );
  }
  const mediaKind: 'video' | 'image' = isVideoMime || type === 'selfie_video' ? 'video' : 'image';

  let serverFaceAnalysis: SelfieFaceAnalysisResult | null = null;
  let serverVerifiedRealHuman = false;
  if (imageBase64) {
    serverFaceAnalysis = await analyzeHumanSelfieBase64(imageBase64);
    if (!serverFaceAnalysis.isRealHuman) {
      throw new HttpsError('failed-precondition', serverFaceAnalysis.message);
    }
    serverVerifiedRealHuman =
      type !== 'government_id' &&
      serverFaceAnalysis.faceDetected &&
      serverFaceAnalysis.isRealHuman &&
      (serverFaceAnalysis.detectedGender === 'man' ||
        serverFaceAnalysis.detectedGender === 'woman' ||
        serverFaceAnalysis.detectedGender === 'person');
  } else if (
    payload.faceAnalysis &&
    typeof payload.faceAnalysis === 'object' &&
    !Array.isArray(payload.faceAnalysis)
  ) {
    const raw = payload.faceAnalysis as Record<string, unknown>;
    serverFaceAnalysis = {
      faceDetected: raw.faceDetected === true,
      isRealHuman: raw.isRealHuman === true,
      detectedGender:
        raw.detectedGender === 'man' || raw.detectedGender === 'woman' || raw.detectedGender === 'person'
          ? raw.detectedGender
          : null,
      genderScore: Number(raw.genderScore ?? 0) || 0,
      confidence: Number(raw.confidence ?? 0) || 0,
      realScore: Number(raw.realScore ?? 0) || 0,
      liveScore: Number(raw.liveScore ?? 0) || 0,
      faceBoxRatio: Number(raw.faceBoxRatio ?? 0) || 0,
      detectorEngine:
        typeof raw.detectorEngine === 'string' ? raw.detectorEngine : 'client_live_scan',
      reasonCode: raw.isRealHuman === true ? 'ok' : 'no_face',
      message: typeof raw.message === 'string' ? raw.message : '',
    };
  }

  const finalStatus: 'pending' | 'approved' = serverVerifiedRealHuman ? 'approved' : 'pending';
  const finalIsVerified = serverVerifiedRealHuman;
  const finalReviewedBy = serverVerifiedRealHuman ? 'auto_human_face_verifier' : null;

  const userRef = db.collection('users').doc(uid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    throw new HttpsError('failed-precondition', 'Complete registration before submitting verification.');
  }

  const userData = userSnap.data() ?? {};
  const userDisplayName =
    typeof userData.fullName === 'string' && userData.fullName
      ? userData.fullName
      : typeof userData.displayName === 'string'
        ? userData.displayName
        : '';
  const verificationRef = db.collection('verifications').doc();
  const now = FieldValue.serverTimestamp();
  const capturedAtIso = new Date().toISOString();

  const resolvedThumbnailUrl = thumbnailUrl || (mediaKind === 'image' ? url : null);
  const resolvedThumbnailStoragePath =
    thumbnailStoragePath || (mediaKind === 'image' ? storagePath : null);
  const videoExpiresAtMs = mediaKind === 'video' ? Date.now() + SELFIE_VIDEO_TTL_MS : null;
  const videoExpiresAt = videoExpiresAtMs ? new Date(videoExpiresAtMs).toISOString() : null;
  const videoStoragePath = mediaKind === 'video' ? storagePath : null;

  const selfieVerificationRecord = {
    verificationId: verificationRef.id,
    storagePath,
    videoStoragePath,
    url,
    videoUrl: mediaKind === 'video' ? url : null,
    thumbnailUrl: resolvedThumbnailUrl,
    thumbnailStoragePath: resolvedThumbnailStoragePath,
    mediaKind,
    contentType,
    durationSeconds,
    videoExpiresAt,
    videoExpiresAtMs,
    videoDeletedAt: null,
    status: finalStatus,
    faceDetected: serverFaceAnalysis?.faceDetected ?? false,
    detectedGender: serverFaceAnalysis?.detectedGender ?? null,
    confidence: serverFaceAnalysis?.confidence ?? 0,
    realScore: serverFaceAnalysis?.realScore ?? 0,
    liveScore: serverFaceAnalysis?.liveScore ?? 0,
    livenessPassed: serverFaceAnalysis?.isRealHuman ?? false,
    detectorEngine: serverFaceAnalysis?.detectorEngine ?? 'selfie_upload',
    capturedAt: capturedAtIso,
  };

  const batch = db.batch();
  batch.set(verificationRef, {
    verificationId: verificationRef.id,
    userId: uid,
    userDisplayName,
    type,
    mediaKind,
    durationSeconds,
    storagePath,
    videoStoragePath,
    url,
    videoUrl: mediaKind === 'video' ? url : null,
    thumbnailUrl: resolvedThumbnailUrl,
    thumbnailStoragePath: resolvedThumbnailStoragePath,
    videoExpiresAt,
    videoExpiresAtMs,
    videoDeletedAt: null,
    contentType,
    sizeBytes,
    faceDetected: selfieVerificationRecord.faceDetected,
    detectedGender: selfieVerificationRecord.detectedGender,
    confidence: selfieVerificationRecord.confidence,
    realScore: selfieVerificationRecord.realScore,
    liveScore: selfieVerificationRecord.liveScore,
    livenessPassed: selfieVerificationRecord.livenessPassed,
    detectorEngine: selfieVerificationRecord.detectorEngine,
    status: finalStatus,
    reviewedBy: finalReviewedBy,
    rejectionReason: null,
    submittedAt: now,
    reviewedAt: serverVerifiedRealHuman ? now : null,
  });

  batch.update(userRef, {
    isVerified: finalIsVerified,
    verificationStatus: finalStatus,
    verificationRejectionReason: null,
    selfieVerification: selfieVerificationRecord,
    onboardingCompleted: true,
    updatedAt: now,
  });

  await batch.commit();

  await Promise.all([
    syncVerificationToMongo({
      verificationId: verificationRef.id,
      uid,
      userDisplayName,
      type,
      mediaKind,
      durationSeconds,
      storagePath,
      videoStoragePath,
      url,
      videoUrl: mediaKind === 'video' ? url : null,
      thumbnailUrl: resolvedThumbnailUrl,
      thumbnailStoragePath: resolvedThumbnailStoragePath,
      videoExpiresAt,
      videoExpiresAtMs,
      videoDeletedAt: null,
      contentType,
      sizeBytes,
      faceDetected: selfieVerificationRecord.faceDetected,
      detectedGender: selfieVerificationRecord.detectedGender,
      confidence: selfieVerificationRecord.confidence,
      realScore: selfieVerificationRecord.realScore,
      liveScore: selfieVerificationRecord.liveScore,
      livenessPassed: selfieVerificationRecord.livenessPassed,
      detectorEngine: selfieVerificationRecord.detectorEngine,
      status: finalStatus,
      reviewedBy: finalReviewedBy,
      rejectionReason: null,
    }),
    syncUserFieldsToMongo(uid, {
      isVerified: finalIsVerified,
      verificationStatus: finalStatus,
      verificationRejectionReason: null,
      selfieVerification: selfieVerificationRecord,
      onboardingCompleted: true,
    }),
  ]);

  return {
    verificationId: verificationRef.id,
    status: finalStatus,
    isVerified: finalIsVerified,
    selfieVerification: selfieVerificationRecord,
  };
}

export const submitVerification = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleSubmitVerification(request.auth?.uid, request.data)
);

/**
 * Deletes 5-second selfie videos older than 24 hours while permanently preserving the selfie photo.
 */
export async function purgeExpiredSelfieVideos(nowMs = Date.now()): Promise<number> {
  const col = db.collection('verifications');
  if (!col || typeof col.where !== 'function') {
    return 0;
  }

  const snap = await col.where('videoExpiresAtMs', '<=', nowMs).limit(50).get();
  if (!snap || !Array.isArray(snap.docs) || snap.docs.length === 0) {
    return 0;
  }

  let cleanedCount = 0;
  const nowIso = new Date(nowMs).toISOString();

  for (const docSnap of snap.docs) {
    const v = docSnap.data();
    if (!v || v.videoDeletedAt) {
      continue;
    }

    const videoPath =
      typeof v.videoStoragePath === 'string' && v.videoStoragePath
        ? v.videoStoragePath
        : typeof v.storagePath === 'string' && v.mediaKind === 'video'
          ? v.storagePath
          : null;
    const permPhotoUrl =
      typeof v.thumbnailUrl === 'string' && v.thumbnailUrl ? v.thumbnailUrl : null;
    const permPhotoPath =
      typeof v.thumbnailStoragePath === 'string' && v.thumbnailStoragePath
        ? v.thumbnailStoragePath
        : null;

    if (videoPath) {
      const { deleteMediaFile } = await import('../media/mediaStore');
      await deleteMediaFile(videoPath);
      try {
        await storage.bucket().file(videoPath).delete({ ignoreNotFound: true });
      } catch (err) {
        console.warn('[VerificationCleanup] Failed to delete expired 5s video:', err);
      }
    }

    const batch = db.batch();
    const verRef = col.doc(docSnap.id);
    const verUpdates: Record<string, unknown> = {
      videoUrl: null,
      videoStoragePath: null,
      videoDeletedAt: nowIso,
      mediaKind: 'image',
      url: permPhotoUrl,
      storagePath: permPhotoPath ?? String(v.storagePath ?? ''),
      contentType: permPhotoUrl ? 'image/jpeg' : String(v.contentType ?? 'image/jpeg'),
      updatedAt: FieldValue.serverTimestamp(),
    };
    batch.update(verRef, verUpdates);

    const targetUid = typeof v.userId === 'string' ? v.userId : '';
    let updatedSelfieRecord: Record<string, unknown> | null = null;
    if (targetUid) {
      const userRef = db.collection('users').doc(targetUid);
      const userSnap = await userRef.get();
      if (userSnap.exists) {
        const userSelfie = userSnap.data()?.selfieVerification;
        if (
          userSelfie &&
          typeof userSelfie === 'object' &&
          (!userSelfie.verificationId || userSelfie.verificationId === docSnap.id)
        ) {
          updatedSelfieRecord = {
            ...userSelfie,
            videoUrl: null,
            videoStoragePath: null,
            videoDeletedAt: nowIso,
            mediaKind: 'image',
            url: permPhotoUrl ?? userSelfie.thumbnailUrl ?? null,
            thumbnailUrl: permPhotoUrl ?? userSelfie.thumbnailUrl ?? null,
            storagePath:
              permPhotoPath ?? userSelfie.thumbnailStoragePath ?? userSelfie.storagePath ?? '',
            contentType: permPhotoUrl ? 'image/jpeg' : userSelfie.contentType ?? 'image/jpeg',
          };
          batch.update(userRef, {
            selfieVerification: updatedSelfieRecord,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    }

    await batch.commit();

    await Promise.all([
      syncVerificationToMongo({
        verificationId: docSnap.id,
        uid: targetUid,
        userDisplayName: String(v.userDisplayName ?? ''),
        type: String(v.type ?? 'selfie_video'),
        mediaKind: 'image',
        durationSeconds: typeof v.durationSeconds === 'number' ? v.durationSeconds : null,
        storagePath: String(permPhotoPath ?? v.storagePath ?? ''),
        videoStoragePath: null,
        url: permPhotoUrl,
        videoUrl: null,
        thumbnailUrl: permPhotoUrl,
        thumbnailStoragePath: permPhotoPath,
        videoExpiresAt: typeof v.videoExpiresAt === 'string' ? v.videoExpiresAt : null,
        videoExpiresAtMs: typeof v.videoExpiresAtMs === 'number' ? v.videoExpiresAtMs : null,
        videoDeletedAt: nowIso,
        contentType: permPhotoUrl ? 'image/jpeg' : String(v.contentType ?? 'image/jpeg'),
        sizeBytes: typeof v.sizeBytes === 'number' ? v.sizeBytes : 0,
        faceDetected: v.faceDetected === true,
        detectedGender: typeof v.detectedGender === 'string' ? v.detectedGender : null,
        confidence: typeof v.confidence === 'number' ? v.confidence : 0,
        realScore: typeof v.realScore === 'number' ? v.realScore : 0,
        liveScore: typeof v.liveScore === 'number' ? v.liveScore : 0,
        livenessPassed: v.livenessPassed === true,
        detectorEngine: typeof v.detectorEngine === 'string' ? v.detectorEngine : 'selfie_upload',
        status: String(v.status ?? 'approved'),
        reviewedBy: typeof v.reviewedBy === 'string' ? v.reviewedBy : null,
        rejectionReason: typeof v.rejectionReason === 'string' ? v.rejectionReason : null,
      }),
      ...(targetUid && updatedSelfieRecord
        ? [syncUserFieldsToMongo(targetUid, { selfieVerification: updatedSelfieRecord })]
        : []),
    ]);

    cleanedCount += 1;
  }

  return cleanedCount;
}

export function maskExpiredSelfieVideo<T extends Record<string, unknown>>(
  record: T | null | undefined,
  nowMs = Date.now()
): T | null {
  if (!record || typeof record !== 'object') {
    return record ?? null;
  }
  const expiresAtMs =
    typeof record.videoExpiresAtMs === 'number' ? record.videoExpiresAtMs : null;
  if (!record.videoDeletedAt && (!expiresAtMs || expiresAtMs > nowMs)) {
    return record;
  }
  const permThumb =
    typeof record.thumbnailUrl === 'string' && record.thumbnailUrl
      ? record.thumbnailUrl
      : null;
  const permThumbPath =
    typeof record.thumbnailStoragePath === 'string' && record.thumbnailStoragePath
      ? record.thumbnailStoragePath
      : record.storagePath;
  return {
    ...record,
    videoUrl: null,
    mediaKind: 'image',
    url: permThumb,
    storagePath: permThumbPath,
  };
}

export function triggerExpiredSelfieVideoSweepInBackground(): void {
  const now = Date.now();
  if (now - lastVideoSweepMs < 60_000) {
    return;
  }
  lastVideoSweepMs = now;
  void purgeExpiredSelfieVideos(now).catch((err) => {
    console.warn('[VerificationCleanup] Background sweep warning:', err);
  });
}

export const cleanupExpiredSelfieVideos = onSchedule('every 60 minutes', async () => {
  await purgeExpiredSelfieVideos();
});

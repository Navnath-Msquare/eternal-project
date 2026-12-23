import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db, storage } from '../config/firebaseAdmin';
import { syncUserFieldsToMongo } from '../db/mongoRepository';
import {
  computeProfileCompletion,
  validatePhotosPayload,
  validatePreferencesPayload,
  validateProfileUpdatePayload,
} from './profileValidation';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

/**
 * Updates user profile details while storing exact coordinates in private userLocations/{uid}
 * and keeping only coarse city/country on users/{uid}.
 */
export async function handleUpdateUserProfile(uid: string | undefined, data: unknown) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const validated = validateProfileUpdatePayload(data);
  const userRef = db.collection('users').doc(uid);
  const prefRef = db.collection('userPreferences').doc(uid);
  const locationRef = db.collection('userLocations').doc(uid);

  const [userSnap, prefSnap] = await Promise.all([userRef.get(), prefRef.get()]);
  if (!userSnap.exists) {
    throw new HttpsError('failed-precondition', 'Complete registration before editing your profile.');
  }

  const existingUser = userSnap.data() ?? {};
  const completion = computeProfileCompletion({
    displayName: validated.displayName,
    bio: validated.bio,
    interests: validated.interests,
    photos: Array.isArray(existingUser.photos) ? existingUser.photos : [],
    location: { city: validated.location.city },
    lifestyle: validated.lifestyle,
    preferencesConfigured: prefSnap.exists,
  });

  const now = FieldValue.serverTimestamp();
  const batch = db.batch();

  batch.update(userRef, {
    displayName: validated.displayName,
    gender: validated.gender,
    bio: validated.bio,
    jobTitle: validated.jobTitle,
    education: validated.education,
    heightCm: validated.heightCm,
    interests: validated.interests,
    hobbies: validated.hobbies,
    lifestyle: validated.lifestyle,
    location: {
      city: validated.location.city,
      country: validated.location.country,
    },
    profileCompletion: completion,
    onboardingCompleted: completion >= 60,
    updatedAt: now,
  });

  if (
    validated.location.exactLat !== undefined &&
    validated.location.exactLng !== undefined
  ) {
    batch.set(
      locationRef,
      {
        uid,
        lat: validated.location.exactLat,
        lng: validated.location.exactLng,
        city: validated.location.city,
        country: validated.location.country,
        updatedAt: now,
      },
      { merge: true }
    );
  }

  await batch.commit();

  await syncUserFieldsToMongo(uid, {
    displayName: validated.displayName,
    gender: validated.gender,
    bio: validated.bio,
    jobTitle: validated.jobTitle,
    education: validated.education,
    heightCm: validated.heightCm,
    interests: validated.interests,
    hobbies: validated.hobbies,
    lifestyle: validated.lifestyle,
    location: {
      city: validated.location.city,
      country: validated.location.country,
      ...(validated.location.exactLat !== undefined ? { exactLat: validated.location.exactLat } : {}),
      ...(validated.location.exactLng !== undefined ? { exactLng: validated.location.exactLng } : {}),
    },
    profileCompletion: completion,
    onboardingCompleted: completion >= 60,
  });

  return {
    updated: true,
    profileCompletion: completion,
  };
}

export const updateUserProfile = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleUpdateUserProfile(request.auth?.uid, request.data)
);

/**
 * Updates discovery & dating preferences in userPreferences/{uid}.
 */
export async function handleUpdateUserPreferences(uid: string | undefined, data: unknown) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const validated = validatePreferencesPayload(data);
  const userRef = db.collection('users').doc(uid);
  const prefRef = db.collection('userPreferences').doc(uid);

  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    throw new HttpsError('failed-precondition', 'User registration is required first.');
  }

  const existingUser = userSnap.data() ?? {};
  const completion = computeProfileCompletion({
    displayName: typeof existingUser.displayName === 'string' ? existingUser.displayName : '',
    bio: typeof existingUser.bio === 'string' ? existingUser.bio : '',
    interests: Array.isArray(existingUser.interests) ? existingUser.interests : [],
    photos: Array.isArray(existingUser.photos) ? existingUser.photos : [],
    location:
      existingUser.location && typeof existingUser.location === 'object'
        ? (existingUser.location as { city?: string })
        : undefined,
    lifestyle:
      existingUser.lifestyle && typeof existingUser.lifestyle === 'object'
        ? (existingUser.lifestyle as Record<string, unknown>)
        : undefined,
    preferencesConfigured: true,
  });

  const now = FieldValue.serverTimestamp();
  const batch = db.batch();

  batch.set(
    prefRef,
    {
      userId: uid,
      ...validated,
      updatedAt: now,
    },
    { merge: true }
  );

  batch.update(userRef, {
    profileCompletion: completion,
    updatedAt: now,
  });

  await batch.commit();

  await syncUserFieldsToMongo(uid, {
    preferences: validated,
    profileCompletion: completion,
  });

  return { updated: true, preferences: validated, profileCompletion: completion };
}

export const updateUserPreferences = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleUpdateUserPreferences(request.auth?.uid, request.data)
);

/**
 * Persists validated ordered profile photos metadata and optionally deletes removed Storage files.
 */
export async function handleSaveProfilePhotos(uid: string | undefined, data: unknown) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Photos payload must be an object.');
  }

  const payload = data as { photos?: unknown; deletedStoragePaths?: unknown };
  const photos = validatePhotosPayload(uid, payload.photos);

  const userRef = db.collection('users').doc(uid);
  const prefRef = db.collection('userPreferences').doc(uid);
  const [userSnap, prefSnap] = await Promise.all([userRef.get(), prefRef.get()]);
  if (!userSnap.exists) {
    throw new HttpsError('failed-precondition', 'User registration is required first.');
  }

  const existingUser = userSnap.data() ?? {};
  const completion = computeProfileCompletion({
    displayName: typeof existingUser.displayName === 'string' ? existingUser.displayName : '',
    bio: typeof existingUser.bio === 'string' ? existingUser.bio : '',
    interests: Array.isArray(existingUser.interests) ? existingUser.interests : [],
    photos,
    location:
      existingUser.location && typeof existingUser.location === 'object'
        ? (existingUser.location as { city?: string })
        : undefined,
    lifestyle:
      existingUser.lifestyle && typeof existingUser.lifestyle === 'object'
        ? (existingUser.lifestyle as Record<string, unknown>)
        : undefined,
    preferencesConfigured: prefSnap.exists,
  });

  await userRef.update({
    photos,
    profileCompletion: completion,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await syncUserFieldsToMongo(uid, {
    photos,
    profileCompletion: completion,
  });

  if (Array.isArray(payload.deletedStoragePaths)) {
    const { deleteMediaFile } = await import('../media/mediaStore');
    const bucket = storage.bucket();
    const expectedPrefix = `users/${uid}/photos/`;
    await Promise.all(
      payload.deletedStoragePaths
        .filter((p): p is string => typeof p === 'string' && p.startsWith(expectedPrefix))
        .map(async (filePath) => {
          await deleteMediaFile(filePath);
          try {
            await bucket.file(filePath).delete({ ignoreNotFound: true });
          } catch (err) {
            console.warn('[Storage] Failed to delete removed photo:', filePath, err);
          }
        })
    );
  }

  return { updated: true, photos, profileCompletion: completion };
}

export const saveProfilePhotos = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleSaveProfilePhotos(request.auth?.uid, request.data)
);

/**
 * Syncs live GPS city/country and exact coordinates into Firestore and MongoDB.
 */
export async function handleSyncUserLocation(uid: string | undefined, data: unknown) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const payload =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as { city?: unknown; country?: unknown; exactLat?: unknown; exactLng?: unknown })
      : {};
  const city = typeof payload.city === 'string' ? payload.city.trim().slice(0, 80) : '';
  const country = typeof payload.country === 'string' ? payload.country.trim().slice(0, 80) : '';
  const lat = Number(payload.exactLat);
  const lng = Number(payload.exactLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new HttpsError('invalid-argument', 'Valid GPS coordinates are required.');
  }

  const now = FieldValue.serverTimestamp();
  const batch = db.batch();
  batch.set(
    db.collection('userLocations').doc(uid),
    { uid, lat, lng, city, country, updatedAt: now },
    { merge: true }
  );
  if (city || country) {
    batch.set(
      db.collection('users').doc(uid),
      { location: { city, country }, updatedAt: now },
      { merge: true }
    );
  }
  await batch.commit();

  await syncUserFieldsToMongo(uid, {
    location: { city, country, exactLat: lat, exactLng: lng },
  });

  return { synced: true, city, country };
}

export const syncUserLocation = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleSyncUserLocation(request.auth?.uid, request.data)
);

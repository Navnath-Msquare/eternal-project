import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { getMobileFirebaseServices } from '../config/firebase';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_PHOTO_SIZE_BYTES,
  MAX_PROFILE_PHOTOS,
} from '../constants/profile';
import { calculateAge, type GenderOption } from './phoneAuth';

export interface ProfilePhotoItem {
  id: string;
  url: string;
  storagePath: string;
  order: number;
  contentType: string;
  sizeBytes: number;
  contentHash?: string;
}

export interface LifestyleDetails {
  smoking?: string;
  drinking?: string;
  exercise?: string;
  relationshipGoal?: string;
}

export interface SelfieVerificationRecord {
  verificationId: string;
  storagePath: string;
  url: string | null;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
  mediaKind?: 'video' | 'image' | string;
  contentType?: string;
  durationSeconds?: number | null;
  status: 'unsubmitted' | 'pending' | 'approved' | 'rejected' | string;
  faceDetected: boolean;
  detectedGender: 'man' | 'woman' | 'person' | null;
  confidence: number;
  realScore: number;
  liveScore: number;
  livenessPassed: boolean;
  detectorEngine: string;
  capturedAt: string | null;
}

export interface SelfieFaceAnalysisResult {
  faceDetected: boolean;
  isRealHuman: boolean;
  detectedGender: 'man' | 'woman' | 'person' | null;
  genderScore: number;
  confidence: number;
  realScore: number;
  liveScore: number;
  faceBoxRatio: number;
  detectorEngine: string;
  reasonCode: 'ok' | 'no_face' | 'too_far' | 'off_center' | 'spoof_or_object' | 'poor_lighting';
  message: string;
}

export interface UserProfileDetails {
  uid: string;
  fullName: string;
  displayName: string;
  firstName: string;
  dobIso: string;
  age: number | null;
  gender: GenderOption;
  bio: string;
  jobTitle: string;
  education: string;
  heightCm: number | null;
  interests: string[];
  hobbies: string[];
  lifestyle: LifestyleDetails;
  location: {
    city: string;
    country: string;
    exactLat?: number;
    exactLng?: number;
  };
  photos: ProfilePhotoItem[];
  profileCompletion: number;
  isVerified: boolean;
  verificationStatus: 'unsubmitted' | 'pending' | 'approved' | 'rejected';
  verificationRejectionReason: string | null;
  selfieVerification: SelfieVerificationRecord | null;
}

export interface UserPreferencesDetails {
  interestedIn: GenderOption[];
  minAge: number;
  maxAge: number;
  maxDistanceKm: number;
  showMeInDiscovery: boolean;
}

export interface ImageAssetInput {
  uri: string;
  mimeType?: string | null;
  fileSize?: number | null;
  assetId?: string | null;
  fileName?: string | null;
}

export function computeClientProfileCompletion(params: {
  displayName: string;
  bio: string;
  interests: string[];
  photos: ProfilePhotoItem[];
  city: string;
  lifestyle: LifestyleDetails;
  preferencesConfigured: boolean;
}): number {
  let score = 0;
  if (params.displayName.trim().length >= 2) score += 15;
  if (params.bio.trim().length >= 20) score += 20;
  if (params.interests.length >= 3) score += 15;
  if (params.photos.length >= 1) score += 25;
  if (params.city.trim().length >= 2) score += 10;
  if (Object.values(params.lifestyle).some(Boolean)) score += 10;
  if (params.preferencesConfigured) score += 5;
  return Math.min(100, score);
}

export function validateLocalImageAsset(asset: ImageAssetInput): string | null {
  const mimeType = (asset.mimeType ?? 'image/jpeg').toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(mimeType as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return 'Unsupported image format. Please choose a JPEG, PNG, or WebP photo.';
  }
  if (typeof asset.fileSize === 'number' && asset.fileSize > MAX_PHOTO_SIZE_BYTES) {
    return 'Image exceeds the 10 MB size limit. Please choose a smaller photo.';
  }
  return null;
}

export function reorderPhotosList(
  photos: ProfilePhotoItem[],
  fromIndex: number,
  toIndex: number
): ProfilePhotoItem[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= photos.length ||
    toIndex >= photos.length ||
    fromIndex === toIndex
  ) {
    return photos;
  }
  const copy = [...photos];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy.map((photo, index) => ({ ...photo, order: index }));
}

export async function loadUserProfileAndPreferences(uid: string): Promise<{
  profile: UserProfileDetails;
  preferences: UserPreferencesDetails;
}> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const [userSnap, prefSnap] = await Promise.all([
    getDoc(doc(services.db, 'users', uid)),
    getDoc(doc(services.db, 'userPreferences', uid)),
  ]);

  const userData = userSnap.data() ?? {};
  const prefData = prefSnap.data() ?? {};

  const dobIso = typeof userData.dobIso === 'string' ? userData.dobIso : '';
  const computedAge = dobIso ? calculateAge(dobIso) : null;

  const profile: UserProfileDetails = {
    uid,
    fullName:
      typeof userData.fullName === 'string'
        ? userData.fullName
        : typeof userData.displayName === 'string'
          ? userData.displayName
          : typeof userData.firstName === 'string'
            ? userData.firstName
            : '',
    displayName:
      typeof userData.displayName === 'string'
        ? userData.displayName
        : typeof userData.fullName === 'string'
          ? userData.fullName
          : typeof userData.firstName === 'string'
            ? userData.firstName
            : '',
    firstName: typeof userData.firstName === 'string' ? userData.firstName : '',
    dobIso,
    age: typeof userData.age === 'number' ? userData.age : computedAge,
    gender: (typeof userData.gender === 'string' ? userData.gender : 'other') as GenderOption,
    bio: typeof userData.bio === 'string' ? userData.bio : '',
    jobTitle: typeof userData.jobTitle === 'string' ? userData.jobTitle : '',
    education: typeof userData.education === 'string' ? userData.education : '',
    heightCm: typeof userData.heightCm === 'number' ? userData.heightCm : null,
    interests: Array.isArray(userData.interests) ? userData.interests : [],
    hobbies: Array.isArray(userData.hobbies) ? userData.hobbies : [],
    lifestyle: (userData.lifestyle as LifestyleDetails) ?? {},
    location: {
      city: typeof userData.location?.city === 'string' ? userData.location.city : '',
      country: typeof userData.location?.country === 'string' ? userData.location.country : '',
    },
    photos: Array.isArray(userData.photos) ? userData.photos : [],
    profileCompletion:
      typeof userData.profileCompletion === 'number' ? userData.profileCompletion : 0,
    isVerified: userData.isVerified === true,
    verificationStatus: (typeof userData.verificationStatus === 'string'
      ? userData.verificationStatus
      : 'unsubmitted') as UserProfileDetails['verificationStatus'],
    verificationRejectionReason:
      typeof userData.verificationRejectionReason === 'string'
        ? userData.verificationRejectionReason
        : null,
    selfieVerification:
      userData.selfieVerification && typeof userData.selfieVerification === 'object'
        ? (userData.selfieVerification as SelfieVerificationRecord)
        : null,
  };

  const preferences: UserPreferencesDetails = {
    interestedIn: Array.isArray(prefData.interestedIn)
      ? (prefData.interestedIn as GenderOption[])
      : ['woman', 'man'],
    minAge: typeof prefData.minAge === 'number' ? prefData.minAge : 18,
    maxAge: typeof prefData.maxAge === 'number' ? prefData.maxAge : 35,
    maxDistanceKm: typeof prefData.maxDistanceKm === 'number' ? prefData.maxDistanceKm : 50,
    showMeInDiscovery:
      typeof prefData.showMeInDiscovery === 'boolean' ? prefData.showMeInDiscovery : true,
  };

  return { profile, preferences };
}

export async function saveUserProfile(payload: {
  displayName: string;
  gender: GenderOption;
  bio: string;
  jobTitle: string;
  education: string;
  heightCm: number | null;
  interests: string[];
  hobbies: string[];
  lifestyle: LifestyleDetails;
  location: { city: string; country: string; exactLat?: number; exactLng?: number };
}): Promise<{ profileCompletion: number }> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const callable = httpsCallable<typeof payload, { updated: boolean; profileCompletion: number }>(
    services.functions,
    'updateUserProfile'
  );
  const res = await callable(payload);
  return { profileCompletion: res.data.profileCompletion };
}

export async function saveUserPreferences(
  payload: UserPreferencesDetails
): Promise<{ profileCompletion: number }> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const callable = httpsCallable<
    UserPreferencesDetails,
    { updated: boolean; profileCompletion: number }
  >(services.functions, 'updateUserPreferences');
  const res = await callable(payload);
  return { profileCompletion: res.data.profileCompletion };
}

async function blobToUint8Array(blob: Blob): Promise<Uint8Array | null> {
  try {
    if (typeof blob.arrayBuffer === 'function') {
      const buf = await blob.arrayBuffer();
      return new Uint8Array(buf);
    }
    if (typeof FileReader !== 'undefined') {
      return await new Promise<Uint8Array | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          if (reader.result instanceof ArrayBuffer) {
            resolve(new Uint8Array(reader.result));
          } else {
            resolve(null);
          }
        };
        reader.onerror = () => resolve(null);
        reader.readAsArrayBuffer(blob);
      });
    }
  } catch {
    return null;
  }
  return null;
}

export async function computeImageContentHash(blob: Blob): Promise<string | undefined> {
  const bytes = await blobToUint8Array(blob);
  if (!bytes || bytes.length === 0) {
    return undefined;
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const step = bytes.length > 250_000 ? Math.floor(bytes.length / 250_000) : 1;
  for (let i = 0; i < bytes.length; i += step) {
    const b = bytes[i];
    h1 ^= b;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= b ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `fnv_${bytes.length}_${h1.toString(16)}_${h2.toString(16)}`;
}

export async function uploadProfilePhotoAsset(
  uid: string,
  asset: ImageAssetInput,
  currentCount: number,
  existingPhotos: ProfilePhotoItem[] = []
): Promise<ProfilePhotoItem> {
  if (currentCount >= MAX_PROFILE_PHOTOS) {
    throw new Error(`You can upload up to ${MAX_PROFILE_PHOTOS} profile photos.`);
  }

  const validationError = validateLocalImageAsset(asset);
  if (validationError) {
    throw new Error(validationError);
  }

  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const contentType = (asset.mimeType ?? 'image/jpeg').toLowerCase();
  const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
  const photoId = `photo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `users/${uid}/photos/${photoId}.${ext}`;

  const response = await fetch(asset.uri);
  const blob = await response.blob();
  const sizeBytes = asset.fileSize ?? blob.size;
  if (sizeBytes > MAX_PHOTO_SIZE_BYTES) {
    throw new Error('Image exceeds the 10 MB size limit.');
  }

  const contentHash = await computeImageContentHash(blob);
  if (
    contentHash &&
    existingPhotos.some((p) => p.contentHash && p.contentHash === contentHash)
  ) {
    throw new Error('Duplicate photo detected. Please choose a different photo.');
  }

  const url = await uploadMediaAsset({
    services,
    storagePath,
    payload: blob,
    contentType,
  });

  return {
    id: photoId,
    url,
    storagePath,
    order: currentCount,
    contentType,
    sizeBytes,
    ...(contentHash ? { contentHash } : {}),
  };
}

export async function persistProfilePhotos(
  photos: ProfilePhotoItem[],
  deletedStoragePaths: string[] = []
): Promise<{ profileCompletion: number }> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const callable = httpsCallable<
    { photos: ProfilePhotoItem[]; deletedStoragePaths: string[] },
    { updated: boolean; profileCompletion: number }
  >(services.functions, 'saveProfilePhotos');
  const res = await callable({ photos, deletedStoragePaths });
  return { profileCompletion: res.data.profileCompletion };
}

async function loadExpoLocationModule(): Promise<typeof import('expo-location') | null> {
  try {
    return await import('expo-location');
  } catch {
    return null;
  }
}

export async function requestCurrentLocation(): Promise<{
  granted: boolean;
  canAskAgain?: boolean;
  servicesDisabled?: boolean;
  city?: string;
  country?: string;
  exactLat?: number;
  exactLng?: number;
  message?: string;
}> {
  try {
    const Location = await loadExpoLocationModule();
    if (!Location) {
      return {
        granted: false,
        canAskAgain: false,
        message: 'Location module is unavailable in this build. Search your city above instead.',
      };
    }

    const existingPerm = await Location.getForegroundPermissionsAsync();
    let finalPerm = existingPerm;
    if (existingPerm.status !== 'granted') {
      if (existingPerm.canAskAgain === false) {
        return {
          granted: false,
          canAskAgain: false,
          message: 'Location is currently not allowed. Open Settings to allow location or search your city.',
        };
      }
      finalPerm = await Location.requestForegroundPermissionsAsync();
    }

    if (finalPerm.status !== 'granted') {
      return {
        granted: false,
        canAskAgain: finalPerm.canAskAgain,
        message:
          finalPerm.canAskAgain === false
            ? 'Location is blocked in device settings. Tap Open Settings to allow or search your city.'
            : 'Location access was not allowed. Tap Allow Location or search your city.',
      };
    }

    const servicesEnabled =
      typeof Location.hasServicesEnabledAsync === 'function'
        ? await Location.hasServicesEnabledAsync().catch(() => true)
        : true;
    if (!servicesEnabled) {
      return {
        granted: false,
        canAskAgain: true,
        servicesDisabled: true,
        message: 'Device GPS / Location Services are turned off. Turn on Location or search your city.',
      };
    }

    const lastKnown =
      typeof Location.getLastKnownPositionAsync === 'function'
        ? await Location.getLastKnownPositionAsync().catch(() => null)
        : null;
    const livePos = await withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      }).catch(() => null),
      5500,
      null
    );
    const position = livePos ?? lastKnown;
    if (!position) {
      return {
        granted: false,
        canAskAgain: true,
        message: 'Unable to get a GPS fix right now. Try again or enter your city above.',
      };
    }

    const geocoded = await withTimeout(
      Location.reverseGeocodeAsync({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      }).catch(() => []),
      2000,
      []
    );
    const [place] = geocoded;

    return {
      granted: true,
      canAskAgain: true,
      city: place?.city || place?.subregion || place?.region || '',
      country: place?.country || '',
      exactLat: position.coords.latitude,
      exactLng: position.coords.longitude,
    };
  } catch {
    return {
      granted: false,
      canAskAgain: true,
      message: 'Unable to read location right now. Allow Location or enter your city above.',
    };
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

export async function getSilentCurrentLocationIfPermitted(): Promise<{
  granted: boolean;
  city?: string;
  country?: string;
  exactLat?: number;
  exactLng?: number;
}> {
  try {
    const Location = await loadExpoLocationModule();
    if (!Location) {
      return { granted: false };
    }
    const permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== 'granted') {
      return { granted: false };
    }
    // Prefer cached OS position first so Home/Discovery never stalls on a cold GPS fix.
    const lastKnown = await Location.getLastKnownPositionAsync().catch(() => null);
    const position =
      lastKnown ??
      (await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(
          () => null
        ),
        2500,
        null
      ));
    if (!position) {
      return { granted: false };
    }
    const geocoded = await withTimeout(
      Location.reverseGeocodeAsync({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      }).catch(() => []),
      1500,
      []
    );
    const [place] = geocoded;
    return {
      granted: true,
      city: place?.city || place?.subregion || place?.region || '',
      country: place?.country || '',
      exactLat: position.coords.latitude,
      exactLng: position.coords.longitude,
    };
  } catch {
    return { granted: false };
  }
}

export async function persistSilentLocationToProfile(
  uid: string,
  loc: { city?: string; country?: string; exactLat: number; exactLng: number }
): Promise<void> {
  const services = getMobileFirebaseServices();
  if (!services) return;

  await setDoc(
    doc(services.db, 'userLocations', uid),
    {
      uid,
      lat: loc.exactLat,
      lng: loc.exactLng,
      city: loc.city ?? '',
      country: loc.country ?? '',
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  ).catch(() => undefined);

  const syncLocFn = httpsCallable<
    { city: string; country: string; exactLat: number; exactLng: number },
    { synced: boolean }
  >(services.functions, 'syncUserLocation');
  void syncLocFn({
    city: loc.city ?? '',
    country: loc.country ?? '',
    exactLat: loc.exactLat,
    exactLng: loc.exactLng,
  }).catch(() => undefined);
}

export async function syncCurrentLocationToProfile(uid: string): Promise<{
  granted: boolean;
  canAskAgain?: boolean;
  servicesDisabled?: boolean;
  city?: string;
  country?: string;
  exactLat?: number;
  exactLng?: number;
  message?: string;
}> {
  const loc = await requestCurrentLocation();
  if (!loc.granted || loc.exactLat === undefined || loc.exactLng === undefined) {
    return loc;
  }

  if (uid) {
    await persistSilentLocationToProfile(uid, {
      city: loc.city,
      country: loc.country,
      exactLat: loc.exactLat,
      exactLng: loc.exactLng,
    });
  }

  return loc;
}

export function warmSelfieScannerWorker(): void {
  const services = getMobileFirebaseServices();
  if (!services) return;
  const callable = httpsCallable<{ warmup: boolean }, SelfieFaceAnalysisResult>(
    services.functions,
    'analyzeSelfieFrame',
    { timeout: 60000 }
  );
  void callable({ warmup: true }).catch(() => undefined);
}

export async function analyzeLiveSelfieFrame(
  imageBase64: string
): Promise<SelfieFaceAnalysisResult> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const callable = httpsCallable<{ imageBase64: string }, SelfieFaceAnalysisResult>(
    services.functions,
    'analyzeSelfieFrame',
    { timeout: 45000 }
  );

  let lastErr: unknown;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const res = await callable({ imageBase64 });
      return res.data;
    } catch (err) {
      lastErr = err;
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code).toLowerCase()
          : '';
      if (
        attempt === 1 &&
        (code === 'functions/internal' ||
          code === 'internal' ||
          code === 'functions/unavailable' ||
          code === 'unavailable' ||
          code === 'functions/deadline-exceeded' ||
          code === 'deadline-exceeded')
      ) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function base64ToUint8Array(rawBase64: string): Uint8Array {
  const cleaned = rawBase64.replace(/^data:[^;]+;base64,/i, '').trim();
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function payloadToBase64(payload: Blob | Uint8Array): Promise<string> {
  if (payload instanceof Uint8Array) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < payload.length; i += chunkSize) {
      binary += String.fromCharCode(...payload.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(reader.error ?? new Error('Failed to read media file.'));
      reader.readAsDataURL(payload);
    });
  }
  const ab = await payload.arrayBuffer();
  return payloadToBase64(new Uint8Array(ab));
}

async function uploadMediaAsset(params: {
  services: NonNullable<ReturnType<typeof getMobileFirebaseServices>>;
  storagePath: string;
  payload: Blob | Uint8Array;
  contentType: string;
}): Promise<string> {
  const { services, storagePath, payload, contentType } = params;
  const baseUrl = services.functionsBaseUrl.replace(/\/+$/, '');
  const useBackendMedia =
    !services.usingEmulator &&
    /^https?:\/\//i.test(baseUrl) &&
    !baseUrl.includes('cloudfunctions.net') &&
    !baseUrl.includes('your-live-project-id');

  if (!useBackendMedia) {
    const storageRef = ref(services.storage, storagePath);
    await uploadBytes(storageRef, payload, { contentType });
    return getDownloadURL(storageRef);
  }

  const currentUser = services.auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required before uploading media.');
  }
  const idToken = await currentUser.getIdToken();
  const dataBase64 = await payloadToBase64(payload);
  const resp = await fetch(`${baseUrl}/uploadMedia`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      storagePath,
      contentType,
      dataBase64,
    }),
  });
  const json = (await resp.json().catch(() => null)) as
    | { url?: string; error?: string }
    | null;
  if (!resp.ok || !json?.url) {
    throw new Error(json?.error || `Media upload failed (${resp.status}).`);
  }
  return json.url;
}

async function uriOrBase64ToBytes(uri: string, fallbackBase64?: string): Promise<Blob | Uint8Array> {
  try {
    const resp = await fetch(uri);
    return await resp.blob();
  } catch (err) {
    if (fallbackBase64) {
      return base64ToUint8Array(fallbackBase64);
    }
    throw err;
  }
}

export async function submitSelfieVideoVerification(
  uid: string,
  videoUri: string,
  options: {
    mimeType?: string;
    thumbnailUri?: string;
    imageBase64: string;
    faceAnalysis: SelfieFaceAnalysisResult;
    durationSeconds?: number;
  }
): Promise<{
  verificationId: string;
  status: 'pending' | 'approved';
  isVerified?: boolean;
  url: string;
  thumbnailUrl: string | null;
  selfieVerification?: SelfieVerificationRecord;
}> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const lowerUri = videoUri.toLowerCase();
  const contentType =
    options.mimeType?.toLowerCase() ||
    (lowerUri.endsWith('.mov')
      ? 'video/quicktime'
      : lowerUri.endsWith('.webm')
        ? 'video/webm'
        : 'video/mp4');
  const ext =
    contentType === 'video/quicktime'
      ? 'mov'
      : contentType === 'video/webm'
        ? 'webm'
        : 'mp4';

  const fileId = `selfie_video_${Date.now()}`;
  const storagePath = `verifications/${uid}/${fileId}.${ext}`;

  const videoResponse = await fetch(videoUri);
  const videoBlob = await videoResponse.blob();
  const sizeBytes = videoBlob.size;
  if (sizeBytes <= 0 || sizeBytes > 30 * 1024 * 1024) {
    throw new Error('Verification video size must be between 1 byte and 30 MB.');
  }

  const videoUrl = await uploadMediaAsset({
    services,
    storagePath,
    payload: videoBlob,
    contentType,
  });

  let thumbnailUrl: string | null = null;
  let thumbnailStoragePath: string | null = null;
  if (options.thumbnailUri || options.imageBase64) {
    try {
      const thumbPath = `verifications/${uid}/selfie_thumb_${Date.now()}.jpg`;
      const thumbPayload = options.thumbnailUri
        ? await uriOrBase64ToBytes(options.thumbnailUri, options.imageBase64)
        : base64ToUint8Array(options.imageBase64);
      thumbnailUrl = await uploadMediaAsset({
        services,
        storagePath: thumbPath,
        payload: thumbPayload,
        contentType: 'image/jpeg',
      });
      thumbnailStoragePath = thumbPath;
    } catch {
      thumbnailUrl = null;
      thumbnailStoragePath = null;
    }
  }

  const callable = httpsCallable<
    {
      storagePath: string;
      url: string;
      thumbnailUrl?: string | null;
      thumbnailStoragePath?: string | null;
      type: 'selfie_video';
      contentType: string;
      sizeBytes: number;
      durationSeconds: number;
      imageBase64: string;
      faceAnalysis: SelfieFaceAnalysisResult;
    },
    {
      verificationId: string;
      status: 'pending' | 'approved';
      isVerified?: boolean;
      selfieVerification?: SelfieVerificationRecord;
    }
  >(services.functions, 'submitVerification', { timeout: 60000 });

  const res = await callable({
    storagePath,
    url: videoUrl,
    thumbnailUrl,
    thumbnailStoragePath,
    type: 'selfie_video',
    contentType,
    sizeBytes,
    durationSeconds: options.durationSeconds ?? 5,
    imageBase64: options.imageBase64,
    faceAnalysis: options.faceAnalysis,
  });

  return {
    verificationId: res.data.verificationId,
    status: res.data.status,
    isVerified: res.data.isVerified,
    url: videoUrl,
    thumbnailUrl,
    selfieVerification: res.data.selfieVerification,
  };
}

export async function submitSelfieVerification(
  uid: string,
  asset: ImageAssetInput,
  options?: {
    imageBase64?: string;
    faceAnalysis?: SelfieFaceAnalysisResult | null;
  }
): Promise<{
  verificationId: string;
  status: 'pending' | 'approved';
  isVerified?: boolean;
  url: string;
  selfieVerification?: SelfieVerificationRecord;
}> {
  const validationError = validateLocalImageAsset(asset);
  if (validationError) {
    throw new Error(validationError);
  }

  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const contentType = (asset.mimeType ?? 'image/jpeg').toLowerCase();
  const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
  const fileId = `selfie_${Date.now()}`;
  const storagePath = `verifications/${uid}/${fileId}.${ext}`;

  const payload = await uriOrBase64ToBytes(asset.uri, options?.imageBase64);
  const byteSize = payload instanceof Uint8Array ? payload.byteLength : payload.size;
  const sizeBytes = asset.fileSize ?? byteSize;
  if (sizeBytes > MAX_PHOTO_SIZE_BYTES) {
    throw new Error('Verification photo exceeds the 10 MB limit.');
  }

  const url = await uploadMediaAsset({
    services,
    storagePath,
    payload,
    contentType,
  });

  const callable = httpsCallable<
    {
      storagePath: string;
      url: string;
      type: 'selfie_pose';
      contentType: string;
      sizeBytes: number;
      imageBase64?: string;
      faceAnalysis?: SelfieFaceAnalysisResult | null;
    },
    {
      verificationId: string;
      status: 'pending' | 'approved';
      isVerified?: boolean;
      selfieVerification?: SelfieVerificationRecord;
    }
  >(services.functions, 'submitVerification', { timeout: 60000 });

  const res = await callable({
    storagePath,
    url,
    type: 'selfie_pose',
    contentType,
    sizeBytes,
    ...(options?.imageBase64 ? { imageBase64: options.imageBase64 } : {}),
    ...(options?.faceAnalysis ? { faceAnalysis: options.faceAnalysis } : {}),
  });

  return {
    verificationId: res.data.verificationId,
    status: res.data.status,
    isVerified: res.data.isVerified,
    url,
    selfieVerification: res.data.selfieVerification,
  };
}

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

export async function uploadProfilePhotoAsset(
  uid: string,
  asset: ImageAssetInput,
  currentCount: number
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
  const storageRef = ref(services.storage, storagePath);

  const response = await fetch(asset.uri);
  const blob = await response.blob();
  const sizeBytes = asset.fileSize ?? blob.size;
  if (sizeBytes > MAX_PHOTO_SIZE_BYTES) {
    throw new Error('Image exceeds the 10 MB size limit.');
  }

  await uploadBytes(storageRef, blob, { contentType });
  const url = await getDownloadURL(storageRef);

  return {
    id: photoId,
    url,
    storagePath,
    order: currentCount,
    contentType,
    sizeBytes,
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
        message: 'Location module is unavailable in this app build. Enter your city manually below.',
      };
    }
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') {
      return {
        granted: false,
        message: 'Location permission denied. You can enter your city manually below.',
      };
    }

    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const geocoded = await Location.reverseGeocodeAsync({
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    }).catch(() => []);
    const [place] = geocoded;

    return {
      granted: true,
      city: place?.city || place?.subregion || place?.region || '',
      country: place?.country || '',
      exactLat: position.coords.latitude,
      exactLng: position.coords.longitude,
    };
  } catch {
    return {
      granted: false,
      message: 'Unable to detect location automatically. Enter your city manually.',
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

  await persistSilentLocationToProfile(uid, {
    city: loc.city,
    country: loc.country,
    exactLat: loc.exactLat,
    exactLng: loc.exactLng,
  });

  return loc;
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
    'analyzeSelfieFrame'
  );
  const res = await callable({ imageBase64 });
  return res.data;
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
  const storageRef = ref(services.storage, storagePath);

  const videoResponse = await fetch(videoUri);
  const videoBlob = await videoResponse.blob();
  const sizeBytes = videoBlob.size;
  if (sizeBytes <= 0 || sizeBytes > 30 * 1024 * 1024) {
    throw new Error('Verification video size must be between 1 byte and 30 MB.');
  }

  await uploadBytes(storageRef, videoBlob, { contentType });
  const videoUrl = await getDownloadURL(storageRef);

  let thumbnailUrl: string | null = null;
  let thumbnailStoragePath: string | null = null;
  if (options.thumbnailUri || options.imageBase64) {
    try {
      const thumbPath = `verifications/${uid}/selfie_thumb_${Date.now()}.jpg`;
      const thumbRef = ref(services.storage, thumbPath);
      const thumbPayload = options.thumbnailUri
        ? await uriOrBase64ToBytes(options.thumbnailUri, options.imageBase64)
        : base64ToUint8Array(options.imageBase64);
      await uploadBytes(thumbRef, thumbPayload, { contentType: 'image/jpeg' });
      thumbnailUrl = await getDownloadURL(thumbRef);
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
  >(services.functions, 'submitVerification', { timeout: 30000 });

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
  const storageRef = ref(services.storage, storagePath);

  const payload = await uriOrBase64ToBytes(asset.uri, options?.imageBase64);
  const byteSize = payload instanceof Uint8Array ? payload.byteLength : payload.size;
  const sizeBytes = asset.fileSize ?? byteSize;
  if (sizeBytes > MAX_PHOTO_SIZE_BYTES) {
    throw new Error('Verification photo exceeds the 10 MB limit.');
  }

  await uploadBytes(storageRef, payload, { contentType });
  const url = await getDownloadURL(storageRef);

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
  >(services.functions, 'submitVerification');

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

import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from '../config/firebaseAdmin';
import { assertActiveAuthenticatedUser, getUtcDateKey } from '../utils/authGuards';
import { calculateDistanceKm } from '../utils/geo';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';
export const FREE_DAILY_LIKE_LIMIT = 20;
export const DEFAULT_PREMIUM_DAILY_LIKE_LIMIT = 200;

export interface DiscoveryCardProfile {
  uid: string;
  displayName: string;
  age: number | null;
  gender: string;
  bio: string;
  jobTitle: string;
  education: string;
  heightCm: number | null;
  interests: string[];
  hobbies: string[];
  lifestyle: Record<string, unknown>;
  city: string;
  country: string;
  distanceKm: number | null;
  photos: Array<{ id: string; url: string; order: number }>;
  isVerified: boolean;
}

export async function getConfiguredLikeLimits(): Promise<{
  freeDailyLikeLimit: number;
  premiumDailyLikeLimit: number;
  requireFaceVerification: boolean;
}> {
  const snap = await db.collection('appSettings').doc('discovery').get();
  const data = snap.data() ?? {};
  const freeDailyLikeLimit =
    typeof data.freeDailyLikeLimit === 'number' && data.freeDailyLikeLimit > 0
      ? data.freeDailyLikeLimit
      : FREE_DAILY_LIKE_LIMIT;
  const premiumDailyLikeLimit =
    typeof data.premiumDailyLikeLimit === 'number' && data.premiumDailyLikeLimit > 0
      ? data.premiumDailyLikeLimit
      : DEFAULT_PREMIUM_DAILY_LIKE_LIMIT;
  return {
    freeDailyLikeLimit,
    premiumDailyLikeLimit,
    requireFaceVerification: data.requireFaceVerification === true,
  };
}

/**
 * Returns filtered Bumble-style discovery cards excluding self, blocked users,
 * and already-swiped users, while keeping exact coordinates private.
 */
export async function handleGetDiscoveryFeed(
  uid: string | undefined,
  data: unknown
) {
  const userCtx = await assertActiveAuthenticatedUser(uid);
  const payload =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};

  const [prefSnap, myLocSnap, swipesSnap, blocksOutSnap, blocksInSnap, limits, usageSnap] =
    await Promise.all([
      db.collection('userPreferences').doc(userCtx.uid).get(),
      db.collection('userLocations').doc(userCtx.uid).get(),
      db.collection('swipes').where('swiperId', '==', userCtx.uid).get(),
      db.collection('blocks').where('blockerId', '==', userCtx.uid).get(),
      db.collection('blocks').where('blockedUserId', '==', userCtx.uid).get(),
      getConfiguredLikeLimits(),
      db.collection('dailyLikeUsage').doc(`${userCtx.uid}_${getUtcDateKey()}`).get(),
    ]);

  const prefData = prefSnap.data() ?? {};
  const interestedIn = Array.isArray(payload.interestedIn)
    ? payload.interestedIn.filter((v): v is string => typeof v === 'string')
    : Array.isArray(prefData.interestedIn)
      ? (prefData.interestedIn as string[])
      : [];
  const minAge =
    typeof payload.minAge === 'number'
      ? Math.max(18, payload.minAge)
      : typeof prefData.minAge === 'number'
        ? prefData.minAge
        : 18;
  const maxAge =
    typeof payload.maxAge === 'number'
      ? Math.min(100, payload.maxAge)
      : typeof prefData.maxAge === 'number'
        ? prefData.maxAge
        : 99;
  const maxDistanceKm =
    typeof payload.maxDistanceKm === 'number'
      ? Math.max(1, Math.min(500, payload.maxDistanceKm))
      : typeof prefData.maxDistanceKm === 'number'
        ? prefData.maxDistanceKm
        : payload.nearMeOnly === true
          ? 15
          : 50;
  const filterInterests = Array.isArray(payload.interests)
    ? payload.interests.filter((v): v is string => typeof v === 'string')
    : [];
  const hasPaidFilterTier =
    userCtx.subscriptionStatus === 'lite' ||
    userCtx.subscriptionStatus === 'plus' ||
    userCtx.subscriptionStatus === 'gold';
  const verifiedOnly = hasPaidFilterTier && payload.verifiedOnly === true;
  const lifestyleFilter =
    hasPaidFilterTier && typeof payload.lifestyleFilter === 'string'
      ? payload.lifestyleFilter.trim().toLowerCase()
      : '';
  const customCity =
    typeof payload.customCity === 'string'
      ? payload.customCity.trim().toLowerCase()
      : '';
  const customCenterLat =
    hasPaidFilterTier && typeof payload.customCenterLat === 'number'
      ? payload.customCenterLat
      : null;
  const customCenterLng =
    hasPaidFilterTier && typeof payload.customCenterLng === 'number'
      ? payload.customCenterLng
      : null;
  const deviceOriginLat =
    typeof payload.originLat === 'number' &&
    Number.isFinite(payload.originLat) &&
    payload.originLat >= -90 &&
    payload.originLat <= 90
      ? payload.originLat
      : null;
  const deviceOriginLng =
    typeof payload.originLng === 'number' &&
    Number.isFinite(payload.originLng) &&
    payload.originLng <= 180 &&
    payload.originLng >= -180
      ? payload.originLng
      : null;
  const nearMeOnly = payload.nearMeOnly === true;

  if (maxAge < minAge) {
    throw new HttpsError('invalid-argument', 'maxAge cannot be less than minAge.');
  }

  if (limits.requireFaceVerification && userCtx.data.isVerified !== true) {
    return {
      profiles: [],
      dailyLikeLimit:
        userCtx.subscriptionStatus === 'free'
          ? limits.freeDailyLikeLimit
          : limits.premiumDailyLikeLimit,
      likesUsedToday:
        typeof usageSnap.data()?.likesUsed === 'number' ? usageSnap.data()!.likesUsed : 0,
      likesRemainingToday: 0,
      subscriptionStatus: userCtx.subscriptionStatus,
      faceVerificationRequired: true,
    };
  }

  const myPhone = typeof userCtx.data.phoneNumber === 'string' ? userCtx.data.phoneNumber.trim() : '';
  const myBlockedPhones = new Set<string>(
    Array.isArray(userCtx.data.blockedPhoneNumbers)
      ? (userCtx.data.blockedPhoneNumbers as string[])
      : []
  );

  const excludedIds = new Set<string>([userCtx.uid]);
  swipesSnap.docs.forEach((d) => {
    const target = d.data().targetUserId;
    if (typeof target === 'string') excludedIds.add(target);
  });
  blocksOutSnap.docs.forEach((d) => {
    const blocked = d.data().blockedUserId;
    if (typeof blocked === 'string') excludedIds.add(blocked);
  });
  blocksInSnap.docs.forEach((d) => {
    const blocker = d.data().blockerId;
    if (typeof blocker === 'string') excludedIds.add(blocker);
  });

  const myLoc = myLocSnap.exists ? myLocSnap.data() : undefined;
  const userLocationObj =
    userCtx.data.location && typeof userCtx.data.location === 'object'
      ? (userCtx.data.location as { city?: unknown; lat?: unknown; lng?: unknown })
      : undefined;
  const myCity = String(myLoc?.city ?? userLocationObj?.city ?? '')
    .trim()
    .toLowerCase();
  const originLat =
    customCenterLat ??
    deviceOriginLat ??
    (typeof myLoc?.lat === 'number'
      ? myLoc.lat
      : typeof userLocationObj?.lat === 'number'
        ? userLocationObj.lat
        : null);
  const originLng =
    customCenterLng ??
    deviceOriginLng ??
    (typeof myLoc?.lng === 'number'
      ? myLoc.lng
      : typeof userLocationObj?.lng === 'number'
        ? userLocationObj.lng
        : null);

  const candidatesSnap = await db
    .collection('users')
    .where('accountStatus', '==', 'active')
    .limit(100)
    .get();

  const filteredCandidates: Array<{
    uid: string;
    candidate: Record<string, unknown>;
    candCityLower: string;
    age: number | null;
    gender: string;
    candidateInterests: string[];
  }> = [];

  for (const docSnap of candidatesSnap.docs) {
    if (excludedIds.has(docSnap.id)) {
      continue;
    }
    const candidate = docSnap.data();

    // Only show members who completed registration AND created their dating profile
    if (candidate.registrationCompleted !== true) {
      continue;
    }
    const rawPhotosForCheck = Array.isArray(candidate.photos) ? candidate.photos : [];
    const hasPhoto = rawPhotosForCheck.some((p) => Boolean(p && p.url));
    const hasBio = typeof candidate.bio === 'string' && candidate.bio.trim().length > 0;
    const hasCityAndInterests =
      typeof candidate.location?.city === 'string' &&
      candidate.location.city.trim().length > 0 &&
      Array.isArray(candidate.interests) &&
      candidate.interests.length > 0;
    const hasCreatedProfile =
      (typeof candidate.profileCompletion === 'number' && candidate.profileCompletion > 0) ||
      candidate.onboardingCompleted === true ||
      hasPhoto ||
      hasBio ||
      hasCityAndInterests;
    if (!hasCreatedProfile) {
      continue;
    }

    // Safety screening: exclude flagged repeat offenders or high-risk profiles
    if (
      candidate.safetyScreeningStatus === 'flagged' ||
      candidate.safetyRiskLevel === 'high'
    ) {
      continue;
    }

    // India Privacy Push: mutual exclusion for pre-blocked phone contacts (family/colleagues/exes)
    const candidatePhone =
      typeof candidate.phoneNumber === 'string' ? candidate.phoneNumber.trim() : '';
    const candidateBlockedPhones = Array.isArray(candidate.blockedPhoneNumbers)
      ? (candidate.blockedPhoneNumbers as string[])
      : [];
    if (
      (candidatePhone && myBlockedPhones.has(candidatePhone)) ||
      (myPhone && candidateBlockedPhones.includes(myPhone))
    ) {
      continue;
    }

    if (verifiedOnly && candidate.isVerified !== true) {
      continue;
    }

    const age = typeof candidate.age === 'number' ? candidate.age : null;
    if (age !== null && (age < minAge || age > maxAge)) {
      continue;
    }
    const gender = typeof candidate.gender === 'string' ? candidate.gender : '';
    if (interestedIn.length > 0 && !interestedIn.includes(gender)) {
      continue;
    }

    if (lifestyleFilter) {
      const lifestyleStr = JSON.stringify(candidate.lifestyle ?? {}).toLowerCase();
      if (!lifestyleStr.includes(lifestyleFilter)) {
        continue;
      }
    }

    const candCityLower = String(candidate.location?.city ?? '').trim().toLowerCase();

    const candidateInterests = Array.isArray(candidate.interests)
      ? (candidate.interests as string[])
      : [];
    if (
      filterInterests.length > 0 &&
      !filterInterests.some((item) => candidateInterests.includes(item))
    ) {
      continue;
    }

    filteredCandidates.push({
      uid: docSnap.id,
      candidate,
      candCityLower,
      age,
      gender,
      candidateInterests,
    });
  }

  // Fetch location coordinates/cities for passing candidates when needed for distance or city filtering.
  const locationByUid = new Map<string, Record<string, unknown> | undefined>();
  if (
    ((originLat !== null && originLng !== null) || customCity.length > 0 || nearMeOnly) &&
    filteredCandidates.length > 0
  ) {
    const locSnaps = await Promise.all(
      filteredCandidates.map((item) => db.collection('userLocations').doc(item.uid).get())
    );
    locSnaps.forEach((snap, idx) => {
      locationByUid.set(filteredCandidates[idx].uid, snap.data());
    });
  }

  const cards: DiscoveryCardProfile[] = [];

  for (const {
    uid: candidateUid,
    candidate,
    candCityLower,
    age,
    gender,
    candidateInterests,
  } of filteredCandidates) {
    const candLoc = locationByUid.get(candidateUid);
    const candLocCityLower = String(candLoc?.city ?? '').trim().toLowerCase();
    const resolvedCityLower = candCityLower || candLocCityLower;

    if (customCity) {
      const matchesCity =
        candCityLower.includes(customCity) || candLocCityLower.includes(customCity);
      if (!matchesCity) {
        continue;
      }
    }

    const candidateLoc =
      candidate.location && typeof candidate.location === 'object'
        ? (candidate.location as { city?: unknown; country?: unknown; lat?: unknown; lng?: unknown })
        : undefined;
    const candLat =
      typeof candLoc?.lat === 'number'
        ? candLoc.lat
        : typeof candidateLoc?.lat === 'number'
          ? candidateLoc.lat
          : null;
    const candLng =
      typeof candLoc?.lng === 'number'
        ? candLoc.lng
        : typeof candidateLoc?.lng === 'number'
          ? candidateLoc.lng
          : null;

    let distanceKm: number | null = null;
    if (originLat !== null && originLng !== null) {
      if (candLat !== null && candLng !== null) {
        distanceKm = calculateDistanceKm(originLat, originLng, candLat, candLng);
        if (!customCity && distanceKm > maxDistanceKm) {
          continue;
        }
      } else if (!customCity && nearMeOnly && (!myCity || resolvedCityLower !== myCity)) {
        continue;
      }
    } else if (!customCity && nearMeOnly && myCity && resolvedCityLower !== myCity) {
      continue;
    }

    const rawPhotos = Array.isArray(candidate.photos) ? candidate.photos : [];
    const safePhotos = rawPhotos
      .filter((p): p is { id: string; url: string; order?: number } => Boolean(p && p.url))
      .map((p, idx) => ({
        id: String(p.id ?? idx),
        url: String(p.url),
        order: typeof p.order === 'number' ? p.order : idx,
      }));

    cards.push({
      uid: candidateUid,
      displayName: String(candidate.displayName ?? candidate.firstName ?? 'Member'),
      age,
      gender,
      bio: String(candidate.bio ?? ''),
      jobTitle: String(candidate.jobTitle ?? ''),
      education: String(candidate.education ?? ''),
      heightCm: typeof candidate.heightCm === 'number' ? candidate.heightCm : null,
      interests: candidateInterests,
      hobbies: Array.isArray(candidate.hobbies) ? (candidate.hobbies as string[]) : [],
      lifestyle:
        candidate.lifestyle && typeof candidate.lifestyle === 'object'
          ? (candidate.lifestyle as Record<string, unknown>)
          : {},
      city: String(candidateLoc?.city ?? candLoc?.city ?? ''),
      country: String(candidateLoc?.country ?? candLoc?.country ?? ''),
      distanceKm,
      photos: safePhotos,
      isVerified: candidate.isVerified === true,
    });
  }

  // Sort Near Me matches closest-first (GPS distance ascending, then same-city priority)
  cards.sort((a, b) => {
    if (a.distanceKm !== null && b.distanceKm !== null) {
      return a.distanceKm - b.distanceKm;
    }
    if (a.distanceKm !== null) return -1;
    if (b.distanceKm !== null) return 1;
    const aSameCity = Boolean(myCity && a.city.trim().toLowerCase() === myCity);
    const bSameCity = Boolean(myCity && b.city.trim().toLowerCase() === myCity);
    if (aSameCity !== bSameCity) return aSameCity ? -1 : 1;
    return 0;
  });

  const topCards = cards.slice(0, 25);

  const dailyLimit =
    userCtx.subscriptionStatus === 'free'
      ? limits.freeDailyLikeLimit
      : limits.premiumDailyLikeLimit;
  const likesUsedToday =
    typeof usageSnap.data()?.likesUsed === 'number' ? usageSnap.data()!.likesUsed : 0;

  return {
    profiles: topCards,
    dailyLikeLimit: dailyLimit,
    likesUsedToday,
    likesRemainingToday: Math.max(0, dailyLimit - likesUsedToday),
    subscriptionStatus: userCtx.subscriptionStatus,
    faceVerificationRequired: false,
    activeCity: String(myLoc?.city ?? userLocationObj?.city ?? ''),
    locationActive: originLat !== null && originLng !== null,
    appliedPreferences: {
      interestedIn,
      minAge,
      maxAge,
      maxDistanceKm,
    },
  };
}

export const getDiscoveryFeed = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleGetDiscoveryFeed(request.auth?.uid, request.data)
);

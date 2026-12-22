import { httpsCallable } from 'firebase/functions';
import { getMobileFirebaseServices } from '../config/firebase';
import type { GenderOption } from './phoneAuth';

export interface DiscoveryCard {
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

export interface DiscoveryFilters {
  interestedIn: GenderOption[];
  minAge: number;
  maxAge: number;
  maxDistanceKm: number;
  interests: string[];
  verifiedOnly?: boolean;
  lifestyleFilter?: string;
  customCity?: string;
  originLat?: number;
  originLng?: number;
  nearMeOnly?: boolean;
}

export interface DiscoveryFeedResponse {
  profiles: DiscoveryCard[];
  dailyLikeLimit: number;
  likesUsedToday: number;
  likesRemainingToday: number;
  subscriptionStatus: 'free' | 'lite' | 'plus' | 'gold';
  faceVerificationRequired?: boolean;
  activeCity?: string;
  locationActive?: boolean;
  appliedPreferences?: {
    interestedIn: GenderOption[];
    minAge: number;
    maxAge: number;
    maxDistanceKm: number;
  };
}

export interface SwipeResult {
  swipeId: string;
  action: 'like' | 'pass' | 'super_like';
  matched: boolean;
  matchId: string | null;
  likesUsedToday: number;
  dailyLikeLimit: number;
  likesRemainingToday: number;
}

export async function fetchDiscoveryFeed(
  filters?: Partial<DiscoveryFilters>
): Promise<DiscoveryFeedResponse> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const callable = httpsCallable<Partial<DiscoveryFilters> | undefined, DiscoveryFeedResponse>(
    services.functions,
    'getDiscoveryFeed'
  );
  const res = await callable(filters);
  return res.data;
}

export async function sendSwipeAction(
  targetUserId: string,
  action: 'like' | 'pass' | 'super_like'
): Promise<SwipeResult> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const callable = httpsCallable<{ targetUserId: string; action: string }, SwipeResult>(
    services.functions,
    'submitSwipe'
  );
  const res = await callable({ targetUserId, action });
  return res.data;
}

import { httpsCallable } from 'firebase/functions';
import { getMobileFirebaseServices } from '../config/firebase';

export interface MatchSummary {
  matchId: string;
  status: string;
  expiresAt: null;
  lastMessageText: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  createdAt: string | null;
  otherUser: {
    uid: string;
    displayName: string;
    age: number | null;
    city: string;
    photoUrl: string | null;
    isVerified: boolean;
  };
}

export interface LikesYouItem {
  uid: string | null;
  action: string;
  revealed: boolean;
  displayName: string;
  age: number | null;
  city: string;
  photoUrl: string | null;
  isVerified: boolean;
}

export async function fetchMyMatches(limit = 25): Promise<MatchSummary[]> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const callable = httpsCallable<{ limit: number }, { matches: MatchSummary[] }>(
    services.functions,
    'getMyMatches'
  );
  const res = await callable({ limit });
  return res.data.matches;
}

export async function fetchLikesYou(): Promise<{
  totalCount: number;
  canRevealProfiles: boolean;
  likes: LikesYouItem[];
}> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const callable = httpsCallable<
    undefined,
    { totalCount: number; canRevealProfiles: boolean; likes: LikesYouItem[] }
  >(services.functions, 'getLikesYou');
  const res = await callable();
  return res.data;
}

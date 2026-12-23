import { httpsCallable } from 'firebase/functions';
import { getDownloadURL, ref } from 'firebase/storage';
import { getFirebaseServices } from '../config/firebase';
import type { AdminRole } from '../types/admin';

export interface AdminUserProfileItem {
  uid: string;
  displayName: string;
  firstName: string;
  gender: string;
  age: number | null;
  bio: string;
  interests: string[];
  hobbies: string[];
  lifestyle: Record<string, string>;
  location: { city?: string; country?: string };
  photos: Array<{ id: string; url: string; storagePath: string; order: number }>;
  profileCompletion: number;
  isVerified: boolean;
  verificationStatus: string;
  accountStatus: string;
}

export interface VerificationQueueItem {
  verificationId: string;
  userId: string;
  userDisplayName: string;
  type: string;
  mediaKind?: 'video' | 'image' | string;
  contentType?: string;
  durationSeconds?: number | null;
  url?: string | null;
  thumbnailUrl?: string | null;
  storagePath: string;
  status: 'pending' | 'approved' | 'rejected' | string;
  reviewedBy: string | null;
  rejectionReason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
}

export function canModerateVerifications(role: AdminRole | undefined): boolean {
  return role === 'super_admin' || role === 'moderator';
}

export async function fetchAdminUserProfiles(): Promise<AdminUserProfileItem[]> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const callable = httpsCallable<undefined, { users: AdminUserProfileItem[] }>(
    services.functions,
    'listAdminUserProfiles'
  );
  const res = await callable();
  return res.data.users;
}

export async function fetchVerifications(
  status: 'pending' | 'approved' | 'rejected' | 'all' = 'pending'
): Promise<VerificationQueueItem[]> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const callable = httpsCallable<{ status: string }, { verifications: VerificationQueueItem[] }>(
    services.functions,
    'listVerifications'
  );
  const res = await callable({ status });
  return res.data.verifications;
}

export async function resolvePrivateVerificationUrl(storagePath: string): Promise<string> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }
  const baseUrl = services.apiBaseUrl.replace(/\/+$/, '');
  const useBackendMedia =
    !services.usingEmulator &&
    /^https?:\/\//i.test(baseUrl) &&
    !baseUrl.includes('cloudfunctions.net') &&
    !baseUrl.includes('your-live-project-id');
  if (useBackendMedia) {
    return `${baseUrl}/media?path=${encodeURIComponent(storagePath)}`;
  }
  return getDownloadURL(ref(services.storage, storagePath));
}

export async function submitVerificationReview(params: {
  verificationId: string;
  decision: 'approved' | 'rejected';
  rejectionReason?: string;
}): Promise<{ verificationId: string; status: string }> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const callable = httpsCallable<typeof params, { verificationId: string; status: string }>(
    services.functions,
    'reviewVerification'
  );
  const res = await callable(params);
  return res.data;
}

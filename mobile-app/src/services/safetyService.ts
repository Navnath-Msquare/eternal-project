import { httpsCallable } from 'firebase/functions';
import { getMobileFirebaseServices } from '../config/firebase';

export const REPORT_CATEGORY_OPTIONS = [
  { value: 'fake_profile', label: 'Fake Profile' },
  { value: 'inappropriate_photos', label: 'Inappropriate Photos' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'spam_scam', label: 'Spam / Scam' },
  { value: 'underage', label: 'Underage' },
  { value: 'other', label: 'Other' },
] as const;

export type ReportCategoryValue = (typeof REPORT_CATEGORY_OPTIONS)[number]['value'];

export interface BlockedUserItem {
  blockId: string;
  blockedUserId: string;
  displayName: string;
  createdAt: string | null;
}

export async function blockUserAccount(targetUserId: string, reason?: string): Promise<void> {
  const services = getMobileFirebaseServices();
  if (!services) throw new Error('Firebase is not configured.');
  const callable = httpsCallable<{ targetUserId: string; reason?: string }, unknown>(
    services.functions,
    'blockUser'
  );
  await callable({ targetUserId, reason });
}

export async function unblockUserAccount(targetUserId: string): Promise<void> {
  const services = getMobileFirebaseServices();
  if (!services) throw new Error('Firebase is not configured.');
  const callable = httpsCallable<{ targetUserId: string }, unknown>(
    services.functions,
    'unblockUser'
  );
  await callable({ targetUserId });
}

export async function fetchBlockedUsers(): Promise<BlockedUserItem[]> {
  const services = getMobileFirebaseServices();
  if (!services) throw new Error('Firebase is not configured.');
  const callable = httpsCallable<undefined, { blockedUsers: BlockedUserItem[] }>(
    services.functions,
    'getBlockedUsers'
  );
  const res = await callable();
  return res.data.blockedUsers;
}

export async function submitUserReport(params: {
  reportedUserId: string;
  category: ReportCategoryValue;
  details?: string;
  matchId?: string;
}): Promise<{ reportId: string; status: string }> {
  const services = getMobileFirebaseServices();
  if (!services) throw new Error('Firebase is not configured.');
  const callable = httpsCallable<typeof params, { reportId: string; status: string }>(
    services.functions,
    'submitReport'
  );
  const res = await callable(params);
  return res.data;
}

export async function requestAccountDeletion(
  confirmText: string,
  reason?: string
): Promise<{ deleted: boolean }> {
  const services = getMobileFirebaseServices();
  if (!services) throw new Error('Firebase is not configured.');
  const callable = httpsCallable<{ confirmText: string; reason?: string }, { deleted: boolean }>(
    services.functions,
    'requestAccountDeletion'
  );
  const res = await callable({ confirmText, reason });
  return res.data;
}

export async function blockContactNumbers(phoneNumbers: string[]): Promise<string[]> {
  const services = getMobileFirebaseServices();
  if (!services) throw new Error('Firebase is not configured.');
  const callable = httpsCallable<{ phoneNumbers: string[] }, { blockedPhoneNumbers: string[] }>(
    services.functions,
    'blockContactNumbers'
  );
  const res = await callable({ phoneNumbers });
  return res.data.blockedPhoneNumbers;
}

export async function unblockContactNumber(phoneNumber: string): Promise<string[]> {
  const services = getMobileFirebaseServices();
  if (!services) throw new Error('Firebase is not configured.');
  const callable = httpsCallable<{ phoneNumber: string }, { blockedPhoneNumbers: string[] }>(
    services.functions,
    'unblockContactNumber'
  );
  const res = await callable({ phoneNumber });
  return res.data.blockedPhoneNumbers;
}

export async function fetchBlockedContacts(): Promise<string[]> {
  const services = getMobileFirebaseServices();
  if (!services) throw new Error('Firebase is not configured.');
  const callable = httpsCallable<undefined, { blockedPhoneNumbers: string[] }>(
    services.functions,
    'getBlockedContacts'
  );
  const res = await callable();
  return res.data.blockedPhoneNumbers;
}

export interface ModerationStatusInfo {
  accountStatus: string;
  moderationReason: string | null;
  waitlistStatus: string;
  latestAppeal: {
    appealId: string;
    status: string;
    appealReason: string;
    requestRefund: boolean;
    moderatorNotes: string | null;
    createdAt: string | null;
  } | null;
}

export async function fetchMyModerationStatus(): Promise<ModerationStatusInfo> {
  const services = getMobileFirebaseServices();
  if (!services) {
    return {
      accountStatus: 'active',
      moderationReason: null,
      waitlistStatus: 'active',
      latestAppeal: null,
    };
  }
  const callable = httpsCallable<undefined, ModerationStatusInfo>(
    services.functions,
    'getMyModerationStatus'
  );
  const res = await callable();
  return res.data;
}

export async function submitBanAppeal(params: {
  appealReason: string;
  requestRefund: boolean;
}): Promise<{ appealId: string; status: string }> {
  const services = getMobileFirebaseServices();
  if (!services) throw new Error('Firebase is not configured.');
  const callable = httpsCallable<typeof params, { appealId: string; status: string }>(
    services.functions,
    'submitBanAppeal'
  );
  const res = await callable(params);
  return res.data;
}

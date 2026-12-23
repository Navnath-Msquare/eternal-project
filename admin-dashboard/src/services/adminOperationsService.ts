import { collection, doc, getDoc, getDocs, limit, query, where, type Firestore } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getFirebaseServices } from '../config/firebase';
import type { AdminRole } from '../types/admin';

export interface DailyUserCountItem {
  date: string;
  count: number;
}

export interface DailyUserSummary {
  uid: string;
  userCode: string;
  displayName: string;
  fullName: string;
  gender: string;
  accountStatus: string;
  verificationStatus: string;
  subscriptionStatus: string;
  city: string;
  createdAt: string | null;
}

export interface DashboardAnalytics {
  totalUsers: number;
  newUsers: number;
  activeUsers: number;
  genderBreakdown: Record<string, number>;
  totalLikes: number;
  totalMatches: number;
  totalMessages: number;
  premiumSubscribers: number;
  pendingReports: number;
  revenueAvailable: boolean;
  verifiedRevenueCents: number;
  todayDate?: string;
  todayUsers?: number;
  selectedDate?: string;
  selectedDateUsersCount?: number;
  selectedDateUsers?: DailyUserSummary[];
  dailyUserCounts?: DailyUserCountItem[];
}

export interface AdminSelfieVerification {
  verificationId: string;
  storagePath: string;
  url: string | null;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
  thumbnailStoragePath?: string | null;
  mediaKind?: 'video' | 'image' | string;
  contentType?: string;
  durationSeconds?: number | null;
  status: string;
  faceDetected: boolean;
  detectedGender: string | null;
  confidence: number;
  realScore: number;
  liveScore: number;
  livenessPassed: boolean;
  detectorEngine: string;
  capturedAt: string | null;
}

export interface AdminUserRecord {
  uid: string;
  userCode?: string;
  fullName?: string;
  displayName: string;
  firstName: string;
  dobIso?: string | null;
  email: string | null;
  phoneNumber: string | null;
  gender: string;
  age: number | null;
  bio: string;
  jobTitle?: string;
  education?: string;
  heightCm?: number | null;
  interests: string[];
  hobbies: string[];
  lifestyle: Record<string, string>;
  location: { city?: string; country?: string };
  photos: Array<{ id: string; url: string; storagePath: string; order: number }>;
  profileCompletion: number;
  isVerified: boolean;
  verificationStatus: string;
  verificationRejectionReason?: string | null;
  selfieVerification?: AdminSelfieVerification | null;
  accountStatus: string;
  subscriptionStatus: string;
  subscriptionExpiresAt?: string | null;
  latestOrderId?: string | null;
  orderIds?: string[];
  registrationCompleted?: boolean;
  onboardingCompleted?: boolean;
  createdAt: string | null;
  updatedAt?: string | null;
}

export interface AdminReportRecord {
  reportId: string;
  category: string;
  reporterId: string;
  reportedUserId: string;
  details: string;
  matchId: string | null;
  photoId: string | null;
  status: string;
  reviewedBy: string | null;
  moderatorNotes: string | null;
  resolutionAction: string | null;
  createdAt: string | null;
}

export interface AdminAppealRecord {
  appealId: string;
  userId: string;
  accountStatusAtAppeal: string;
  originalModerationReason: string | null;
  appealReason: string;
  requestRefund: boolean;
  status: string;
  reviewedBy: string | null;
  moderatorNotes: string | null;
  createdAt: string | null;
}

export interface AdminMatchRecord {
  matchId: string;
  participantIds: string[];
  status: string;
  createdAt: string | null;
}

export interface AdminSubscriptionRecord {
  subscriptionId: string;
  latestOrderId?: string | null;
  userId: string;
  userCode?: string;
  planId: string;
  tier: string;
  provider: string;
  status: string;
  autoRenew: boolean;
  currentPeriodEnd: string | null;
}

export interface PaymentEventRecord {
  eventId: string;
  orderId?: string | null;
  userId: string;
  provider: string;
  planId: string;
  status: string;
  amountCents: number;
  verified: boolean;
  createdAt: string | null;
}

export interface AdminOrderRecord {
  orderId: string;
  subscriptionId: string;
  eventId: string;
  userId: string;
  userCode: string;
  userName: string;
  userPhone: string;
  planId: string;
  tier: string;
  provider: string;
  externalTransactionId: string;
  amountCents: number;
  currency: string;
  status: string;
  autoRenew: boolean;
  verified: boolean;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  createdAt: string | null;
}

export interface NotificationCampaignRecord {
  campaignId: string;
  sentBy: string;
  targetType: string;
  targetUserId: string | null;
  title: string;
  body: string;
  recipientCount: number;
  pushDeliveredCount: number;
  status: string;
  createdAt: string | null;
}

export interface AdminRoleRecord {
  uid: string;
  email: string;
  displayName: string;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
}

export interface AdminAuditLogRecord {
  logId: string;
  adminId: string;
  action: string;
  targetCollection: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string | null;
}

export function isSuperAdmin(role: AdminRole | undefined): boolean {
  return role === 'super_admin';
}

export function isModeratorOrSuper(role: AdminRole | undefined): boolean {
  return role === 'super_admin' || role === 'moderator';
}

function requireServices() {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }
  return services;
}

function isTransientCallableError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code).toLowerCase()
      : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : '';
  return (
    code === 'functions/internal' ||
    code === 'internal' ||
    code === 'functions/unavailable' ||
    code === 'unavailable' ||
    code === 'functions/deadline-exceeded' ||
    code === 'deadline-exceeded' ||
    msg.includes('internal') ||
    msg.includes('timeout') ||
    msg.includes('network')
  );
}

async function callWithRetry<TReq, TRes>(
  name: string,
  payload?: TReq,
  maxAttempts = 3,
  timeoutMs = 15000
): Promise<TRes> {
  const { functions } = requireServices();
  const fn = httpsCallable<TReq | undefined, TRes>(functions, name, { timeout: timeoutMs });
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fn(payload);
      return response.data;
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts && isTransientCallableError(error)) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 700));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

function toLocalDateKey(ms: number, timezoneOffsetMinutes: number): string {
  const shifted = new Date(ms + timezoneOffsetMinutes * 60_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function emptyDashboardAnalytics(date?: string): DashboardAnalytics {
  const offset = -new Date().getTimezoneOffset();
  const todayDate = toLocalDateKey(Date.now(), offset);
  return {
    totalUsers: 0,
    newUsers: 0,
    activeUsers: 0,
    genderBreakdown: {
      woman: 0,
      man: 0,
      non_binary: 0,
      other: 0,
    },
    totalLikes: 0,
    totalMatches: 0,
    totalMessages: 0,
    premiumSubscribers: 0,
    pendingReports: 0,
    revenueAvailable: false,
    verifiedRevenueCents: 0,
    todayDate,
    todayUsers: 0,
    selectedDate: date || todayDate,
    selectedDateUsersCount: 0,
    selectedDateUsers: [],
    dailyUserCounts: [{ date: todayDate, count: 0 }],
  };
}

async function computeDashboardAnalyticsFromFirestore(
  db: Firestore,
  selectedDateInput?: string,
  timezoneOffsetMinutes = -new Date().getTimezoneOffset()
): Promise<DashboardAnalytics> {
  const [usersSnap, swipesSnap, matchesSnap, messagesSnap, reportsSnap, paymentsSnap] =
    await Promise.all([
      getDocs(collection(db, 'users')),
      getDocs(query(collection(db, 'swipes'), where('action', 'in', ['like', 'super_like']))),
      getDocs(query(collection(db, 'matches'), where('status', '==', 'active'))),
      getDocs(collection(db, 'messages')),
      getDocs(query(collection(db, 'reports'), where('status', '==', 'pending'))),
      getDocs(query(collection(db, 'paymentEvents'), where('verified', '==', true))),
    ]);

  const result = emptyDashboardAnalytics(selectedDateInput);
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const todayDate = toLocalDateKey(Date.now(), timezoneOffsetMinutes);
  const targetDate =
    selectedDateInput && /^\d{4}-\d{2}-\d{2}$/.test(selectedDateInput)
      ? selectedDateInput
      : todayDate;

  result.totalUsers = usersSnap.size;
  result.totalLikes = swipesSnap.size;
  result.totalMatches = matchesSnap.size;
  result.totalMessages = messagesSnap.size;
  result.pendingReports = reportsSnap.size;
  result.revenueAvailable = paymentsSnap.size > 0;
  result.todayDate = todayDate;
  result.selectedDate = targetDate;

  const dateCounts = new Map<string, number>();
  const matchedUsers: Array<DailyUserSummary & { createdAtMs: number }> = [];

  for (const userDoc of usersSnap.docs) {
    const u = userDoc.data();
    const status = String(u.accountStatus ?? 'active');
    if (status === 'active') result.activeUsers += 1;
    if (u.subscriptionStatus && u.subscriptionStatus !== 'free') {
      result.premiumSubscribers += 1;
    }
    const g = String(u.gender ?? 'other');
    result.genderBreakdown[g] = (result.genderBreakdown[g] ?? 0) + 1;

    const createdAtMs =
      typeof (u.createdAt as { toDate?: () => Date } | undefined)?.toDate === 'function'
        ? (u.createdAt as { toDate: () => Date }).toDate().getTime()
        : 0;
    if (createdAtMs >= sevenDaysAgoMs) {
      result.newUsers += 1;
    }
    if (createdAtMs > 0) {
      const dateKey = toLocalDateKey(createdAtMs, timezoneOffsetMinutes);
      dateCounts.set(dateKey, (dateCounts.get(dateKey) ?? 0) + 1);
      if (dateKey === targetDate) {
        matchedUsers.push({
          uid: userDoc.id,
          userCode: typeof u.userCode === 'string' ? u.userCode : '',
          displayName: String(u.displayName ?? u.fullName ?? u.firstName ?? ''),
          fullName: String(u.fullName ?? u.displayName ?? u.firstName ?? ''),
          gender: String(u.gender ?? ''),
          accountStatus: status,
          verificationStatus: String(u.verificationStatus ?? 'unsubmitted'),
          subscriptionStatus: String(u.subscriptionStatus ?? 'free'),
          city: String((u.location as { city?: unknown } | undefined)?.city ?? ''),
          createdAt: new Date(createdAtMs).toISOString(),
          createdAtMs,
        });
      }
    }
  }

  matchedUsers.sort((a, b) => b.createdAtMs - a.createdAtMs);
  if (!dateCounts.has(todayDate)) {
    dateCounts.set(todayDate, 0);
  }
  result.todayUsers = dateCounts.get(todayDate) ?? 0;
  result.selectedDateUsersCount = matchedUsers.length;
  result.selectedDateUsers = matchedUsers.map(({ createdAtMs: _ms, ...rest }) => rest);
  result.dailyUserCounts = Array.from(dateCounts.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 60)
    .map(([date, count]) => ({ date, count }));

  for (const paymentDoc of paymentsSnap.docs) {
    const amt = Number(paymentDoc.data().amountCents ?? 0);
    if (Number.isFinite(amt) && amt > 0) {
      result.verifiedRevenueCents += amt;
    }
  }

  return result;
}

export async function fetchDashboardAnalytics(params?: {
  date?: string;
}): Promise<DashboardAnalytics> {
  const { db } = requireServices();
  const timezoneOffsetMinutes = -new Date().getTimezoneOffset();
  const reqPayload = {
    ...(params?.date ? { date: params.date } : {}),
    timezoneOffsetMinutes,
  };
  try {
    return await callWithRetry<typeof reqPayload, DashboardAnalytics>(
      'getAdminDashboardAnalytics',
      reqPayload
    );
  } catch (callableError) {
    try {
      return await computeDashboardAnalyticsFromFirestore(db, params?.date, timezoneOffsetMinutes);
    } catch {
      if (isTransientCallableError(callableError)) {
        return emptyDashboardAnalytics(params?.date);
      }
      throw callableError;
    }
  }
}

export async function searchAdminUsers(params: {
  query?: string;
  status?: string;
  gender?: string;
  joinedDate?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ users: AdminUserRecord[]; total: number; page: number; pageSize: number }> {
  const timezoneOffsetMinutes = -new Date().getTimezoneOffset();
  const rpcPayload = { ...params, timezoneOffsetMinutes };
  try {
    return await callWithRetry<
      typeof rpcPayload,
      { users: AdminUserRecord[]; total: number; page: number; pageSize: number }
    >('adminSearchUsers', rpcPayload);
  } catch (callableError) {
    const { db } = requireServices();
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(500)));
      const q = (params.query ?? '').trim().toLowerCase();
      const statusFilter = params.status ?? 'all';
      const genderFilter = params.gender ?? 'all';
      const joinedDateFilter = params.joinedDate?.trim() ?? '';
      const page = params.page && params.page >= 1 ? Math.floor(params.page) : 1;
      const pageSize =
        params.pageSize && params.pageSize >= 1 && params.pageSize <= 50
          ? Math.floor(params.pageSize)
          : 20;

      const filtered: AdminUserRecord[] = snap.docs
        .map((docSnap) => {
          const u = docSnap.data() as Record<string, unknown>;
          const createdAtRaw = u.createdAt as { toDate?: () => Date } | undefined;
          return {
            uid: docSnap.id,
            userCode: typeof u.userCode === 'string' ? u.userCode : undefined,
            fullName: String(u.fullName ?? u.displayName ?? u.firstName ?? ''),
            displayName: String(u.displayName ?? u.fullName ?? u.firstName ?? ''),
            firstName: String(u.firstName ?? ''),
            dobIso: typeof u.dobIso === 'string' ? u.dobIso : null,
            email: typeof u.email === 'string' ? u.email : null,
            phoneNumber: typeof u.phoneNumber === 'string' ? u.phoneNumber : null,
            gender: String(u.gender ?? ''),
            age: typeof u.age === 'number' ? u.age : null,
            bio: String(u.bio ?? ''),
            jobTitle: typeof u.jobTitle === 'string' ? u.jobTitle : '',
            education: typeof u.education === 'string' ? u.education : '',
            heightCm: typeof u.heightCm === 'number' ? u.heightCm : null,
            interests: Array.isArray(u.interests) ? (u.interests as string[]) : [],
            hobbies: Array.isArray(u.hobbies) ? (u.hobbies as string[]) : [],
            lifestyle: (u.lifestyle as Record<string, string>) ?? {},
            location: (u.location as { city?: string; country?: string }) ?? {
              city: '',
              country: '',
            },
            photos: Array.isArray(u.photos)
              ? (u.photos as AdminUserRecord['photos'])
              : [],
            profileCompletion:
              typeof u.profileCompletion === 'number' ? u.profileCompletion : 0,
            isVerified: u.isVerified === true,
            verificationStatus: String(u.verificationStatus ?? 'unsubmitted'),
            verificationRejectionReason:
              typeof u.verificationRejectionReason === 'string'
                ? u.verificationRejectionReason
                : null,
            selfieVerification:
              (u.selfieVerification as AdminSelfieVerification | null) ?? null,
            accountStatus: String(u.accountStatus ?? 'active'),
            subscriptionStatus: String(u.subscriptionStatus ?? 'free'),
            subscriptionExpiresAt:
              (u.subscriptionExpiresAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() ?? null,
            latestOrderId: typeof u.latestOrderId === 'string' ? u.latestOrderId : null,
            orderIds: Array.isArray(u.orderIds) ? (u.orderIds as string[]) : [],
            createdAt: createdAtRaw?.toDate?.()?.toISOString?.() ?? null,
          };
        })
        .filter((u) => {
          if (statusFilter !== 'all' && u.accountStatus !== statusFilter) return false;
          if (genderFilter !== 'all' && u.gender !== genderFilter) return false;
          if (joinedDateFilter) {
            const ms = u.createdAt ? Date.parse(u.createdAt) : 0;
            if (!ms || toLocalDateKey(ms, timezoneOffsetMinutes) !== joinedDateFilter) {
              return false;
            }
          }
          if (!q) return true;
          return (
            u.uid.toLowerCase().includes(q) ||
            (u.userCode && u.userCode.toLowerCase().includes(q)) ||
            (u.latestOrderId && u.latestOrderId.toLowerCase().includes(q)) ||
            (u.orderIds && u.orderIds.some((id) => id.toLowerCase().includes(q))) ||
            (u.fullName ?? '').toLowerCase().includes(q) ||
            u.displayName.toLowerCase().includes(q) ||
            (u.email && u.email.toLowerCase().includes(q)) ||
            (u.phoneNumber && u.phoneNumber.toLowerCase().includes(q))
          );
        });

      const total = filtered.length;
      const start = (page - 1) * pageSize;
      return {
        users: filtered.slice(start, start + pageSize),
        total,
        page,
        pageSize,
      };
    } catch {
      throw callableError;
    }
  }
}

export async function updateAdminUserStatus(params: {
  targetUid: string;
  action: 'warn' | 'suspend' | 'ban' | 'activate';
  reason?: string;
}): Promise<void> {
  await callWithRetry<typeof params, unknown>('adminUpdateUserStatus', params, 3, 20000);
}

export async function deleteAdminUser(targetUid: string, reason: string): Promise<void> {
  await callWithRetry<{ targetUid: string; reason: string }, unknown>(
    'adminDeleteUser',
    { targetUid, reason },
    3,
    30000
  );
}

export async function moderateProfilePhoto(params: {
  targetUid: string;
  photoId: string;
  action: 'remove' | 'approve';
  reason?: string;
}): Promise<void> {
  const { functions } = requireServices();
  const fn = httpsCallable<typeof params, unknown>(functions, 'adminModeratePhoto');
  await fn(params);
}

export async function fetchAdminReports(status: string): Promise<AdminReportRecord[]> {
  const data = await callWithRetry<{ status: string }, { reports: AdminReportRecord[] }>(
    'adminListReports',
    { status }
  );
  return data.reports;
}

export async function fetchAdminAppeals(status: string): Promise<AdminAppealRecord[]> {
  const data = await callWithRetry<{ status: string }, { appeals: AdminAppealRecord[] }>(
    'adminListAppeals',
    { status }
  );
  return data.appeals;
}

export async function reviewBanAppeal(params: {
  appealId: string;
  decision: 'approve' | 'reject';
  moderatorNotes: string;
}): Promise<void> {
  const { functions } = requireServices();
  const fn = httpsCallable<typeof params, unknown>(functions, 'adminReviewBanAppeal');
  await fn(params);
}

export async function moderateAdminReport(params: {
  reportId: string;
  action: 'reviewing' | 'warn' | 'suspend' | 'ban' | 'resolve';
  moderatorNotes?: string;
}): Promise<void> {
  const { functions } = requireServices();
  const fn = httpsCallable<typeof params, unknown>(functions, 'adminModerateReport');
  await fn(params);
}

export async function fetchReportedChatMessages(reportId: string): Promise<{
  matchId: string | null;
  messages: Array<{ messageId: string; senderId: string; body: string; createdAt: string | null }>;
}> {
  const { functions } = requireServices();
  const fn = httpsCallable<
    { reportId: string },
    {
      matchId: string | null;
      messages: Array<{ messageId: string; senderId: string; body: string; createdAt: string | null }>;
    }
  >(functions, 'adminGetReportedConversation');
  return (await fn({ reportId })).data;
}

export async function fetchAdminMatches(queryText = ''): Promise<AdminMatchRecord[]> {
  const data = await callWithRetry<{ query: string }, { matches: AdminMatchRecord[] }>(
    'adminListMatches',
    { query: queryText }
  );
  return data.matches;
}

export async function fetchAdminSubscriptions(status = 'all'): Promise<{
  subscriptions: AdminSubscriptionRecord[];
  paymentEvents: PaymentEventRecord[];
  orders: AdminOrderRecord[];
}> {
  return callWithRetry<
    { status: string },
    {
      subscriptions: AdminSubscriptionRecord[];
      paymentEvents: PaymentEventRecord[];
      orders: AdminOrderRecord[];
    }
  >('adminListSubscriptions', { status });
}

export async function sendAdminNotificationCampaign(params: {
  targetType: 'all' | 'user';
  targetUserId?: string;
  title: string;
  body: string;
}): Promise<{ recipientCount: number }> {
  const { functions } = requireServices();
  const fn = httpsCallable<typeof params, { recipientCount: number }>(
    functions,
    'sendAdminNotification'
  );
  return (await fn(params)).data;
}

export async function fetchNotificationCampaigns(): Promise<NotificationCampaignRecord[]> {
  const data = await callWithRetry<undefined, { campaigns: NotificationCampaignRecord[] }>(
    'listNotificationCampaigns'
  );
  return data.campaigns;
}

export async function fetchPublicContentDoc(): Promise<Record<string, unknown>> {
  const { db } = requireServices();
  const snap = await getDoc(doc(db, 'appSettings', 'public'));
  return snap.exists() ? snap.data() : {};
}

export async function saveAppContent(payload: Record<string, unknown>): Promise<void> {
  const { functions } = requireServices();
  const fn = httpsCallable<Record<string, unknown>, unknown>(functions, 'adminUpdateAppContent');
  await fn(payload);
}

export async function fetchDiscoverySettingsDoc(): Promise<Record<string, unknown>> {
  const { db } = requireServices();
  const snap = await getDoc(doc(db, 'appSettings', 'discovery'));
  return snap.exists() ? snap.data() : {};
}

export async function saveDiscoverySettings(payload: {
  freeDailyLikeLimit: number;
  premiumDailyLikeLimit: number;
  minAllowedAge: number;
  maxAllowedAge: number;
  maxDistanceKm: number;
  requireFaceVerification?: boolean;
  waitlistEnabled?: boolean;
}): Promise<void> {
  const { functions } = requireServices();
  const fn = httpsCallable<typeof payload, unknown>(functions, 'adminUpdateDiscoverySettings');
  await fn(payload);
}

export async function fetchAdminRoles(): Promise<AdminRoleRecord[]> {
  const data = await callWithRetry<undefined, { admins: AdminRoleRecord[] }>('adminListRoles');
  return data.admins;
}

export async function assignAdminRoleRemote(params: {
  targetUid: string;
  role: AdminRole;
  isActive: boolean;
}): Promise<void> {
  const { functions } = requireServices();
  const fn = httpsCallable<typeof params, unknown>(functions, 'assignAdminRole');
  await fn(params);
}

export async function fetchAdminAuditLogs(): Promise<AdminAuditLogRecord[]> {
  const data = await callWithRetry<undefined, { logs: AdminAuditLogRecord[] }>('adminListLogs');
  return data.logs;
}

export type DashboardMetricKey =
  | 'total_users'
  | 'today_users'
  | 'new_users'
  | 'active_users'
  | 'total_likes'
  | 'total_matches'
  | 'total_messages'
  | 'premium_users'
  | 'pending_reports'
  | 'revenue_summary'
  | 'gender_woman'
  | 'gender_man'
  | 'gender_non_binary'
  | 'gender_other';

export interface DashboardMetricDetailRow {
  id: string;
  primary: string;
  secondary: string;
  meta: string;
  badge?: string;
  badgeTone?: 'emerald' | 'amber' | 'rose' | 'slate';
}

export interface DashboardMetricDetailsResult {
  title: string;
  subtitle: string;
  targetRoute: string | null;
  targetLabel: string | null;
  rows: DashboardMetricDetailRow[];
}

function readTimestampIso(value: unknown): string | null {
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return typeof value === 'string' ? value : null;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Just now';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

async function fetchUsersForDrilldown(db: Firestore): Promise<AdminUserRecord[]> {
  try {
    const res = await searchAdminUsers({ page: 1, pageSize: 50, status: 'all', gender: 'all' });
    return res.users;
  } catch {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs.map((docSnap) => {
      const u = docSnap.data();
      return {
        uid: docSnap.id,
        displayName: String(u.displayName ?? u.firstName ?? ''),
        firstName: String(u.firstName ?? ''),
        email: typeof u.email === 'string' ? u.email : null,
        phoneNumber: typeof u.phoneNumber === 'string' ? u.phoneNumber : null,
        gender: String(u.gender ?? ''),
        age: typeof u.age === 'number' ? u.age : null,
        bio: String(u.bio ?? ''),
        interests: Array.isArray(u.interests) ? u.interests : [],
        hobbies: Array.isArray(u.hobbies) ? u.hobbies : [],
        lifestyle: (u.lifestyle as Record<string, string>) ?? {},
        location: (u.location as { city?: string; country?: string }) ?? {},
        photos: [],
        profileCompletion: typeof u.profileCompletion === 'number' ? u.profileCompletion : 0,
        isVerified: u.isVerified === true,
        verificationStatus: String(u.verificationStatus ?? 'unsubmitted'),
        accountStatus: String(u.accountStatus ?? 'active'),
        subscriptionStatus: String(u.subscriptionStatus ?? 'free'),
        createdAt: readTimestampIso(u.createdAt),
      };
    });
  }
}

function mapUserToDetailRow(u: AdminUserRecord): DashboardMetricDetailRow {
  const name = u.displayName || u.firstName || 'Unnamed User';
  const ageStr = u.age ? `, ${u.age}` : '';
  const city = u.location?.city ? ` • ${u.location.city}` : '';
  const contact = u.phoneNumber || u.email || `UID: ${u.uid.slice(0, 8)}...`;
  const statusTone =
    u.accountStatus === 'active'
      ? 'emerald'
      : u.accountStatus === 'suspended'
        ? 'amber'
        : 'rose';
  return {
    id: u.uid,
    primary: `${name}${ageStr}`,
    secondary: `${contact} • ${(u.gender || 'other').replace('_', ' ')}${city}`,
    meta: `Joined ${formatDateTime(u.createdAt)} • Plan: ${u.subscriptionStatus.toUpperCase()}`,
    badge: u.isVerified ? `${u.accountStatus} • verified` : u.accountStatus,
    badgeTone: statusTone,
  };
}

export async function fetchDashboardMetricDetails(
  metricKey: DashboardMetricKey
): Promise<DashboardMetricDetailsResult> {
  const { db } = requireServices();

  if (
    metricKey === 'total_users' ||
    metricKey === 'today_users' ||
    metricKey === 'new_users' ||
    metricKey === 'active_users' ||
    metricKey === 'premium_users' ||
    metricKey.startsWith('gender_')
  ) {
    const allUsers = await fetchUsersForDrilldown(db);
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const tzOffset = -new Date().getTimezoneOffset();
    const todayKey = toLocalDateKey(Date.now(), tzOffset);

    let title = 'All Users';
    let subtitle = 'Registered platform members';
    let filtered = allUsers;

    if (metricKey === 'today_users') {
      title = `Today's Users (${todayKey})`;
      subtitle = 'Members who created accounts today';
      filtered = allUsers.filter((u) =>
        u.createdAt ? toLocalDateKey(Date.parse(u.createdAt), tzOffset) === todayKey : false
      );
    } else if (metricKey === 'new_users') {
      title = 'New Users (Last 7 Days)';
      subtitle = 'Members who created accounts in the past 7 days';
      filtered = allUsers.filter((u) => (u.createdAt ? Date.parse(u.createdAt) >= sevenDaysAgoMs : false));
    } else if (metricKey === 'active_users') {
      title = 'Active Users';
      subtitle = 'Accounts currently in good standing';
      filtered = allUsers.filter((u) => u.accountStatus === 'active');
    } else if (metricKey === 'premium_users') {
      title = 'Premium Subscribers';
      subtitle = 'Members on Eternal Lite, Plus, or Gold plans';
      filtered = allUsers.filter((u) => u.subscriptionStatus && u.subscriptionStatus !== 'free');
    } else if (metricKey.startsWith('gender_')) {
      const targetGender = metricKey.replace('gender_', '');
      title = `Members • ${targetGender.replace('_', ' ').toUpperCase()}`;
      subtitle = 'Registered members filtered by gender';
      filtered = allUsers.filter((u) => (u.gender || 'other') === targetGender);
    }

    return {
      title,
      subtitle,
      targetRoute: metricKey === 'premium_users' ? '/subscriptions' : '/users',
      targetLabel: metricKey === 'premium_users' ? 'Open Subscriptions' : 'Manage Users',
      rows: filtered.map(mapUserToDetailRow),
    };
  }

  if (metricKey === 'total_likes') {
    const [swipesSnap, users] = await Promise.all([
      getDocs(query(collection(db, 'swipes'), where('action', 'in', ['like', 'super_like']), limit(50))),
      fetchUsersForDrilldown(db).catch(() => [] as AdminUserRecord[]),
    ]);
    const nameMap = new Map(users.map((u) => [u.uid, u.displayName || u.firstName || u.uid.slice(0, 8)]));
    return {
      title: 'Total Likes & Super Likes',
      subtitle: 'Recent positive swipe interactions across discovery',
      targetRoute: '/matches',
      targetLabel: 'Open Matches',
      rows: swipesSnap.docs.map((docSnap) => {
        const s = docSnap.data();
        const fromId = String(s.swiperId ?? '');
        const toId = String(s.targetUserId ?? s.swipedId ?? '');
        const action = String(s.action ?? 'like');
        return {
          id: docSnap.id,
          primary: `${nameMap.get(fromId) ?? fromId} -> ${nameMap.get(toId) ?? toId}`,
          secondary: `Action: ${action.replace('_', ' ')}`,
          meta: formatDateTime(readTimestampIso(s.createdAt)),
          badge: action === 'super_like' ? 'super like' : 'like',
          badgeTone: action === 'super_like' ? 'amber' : 'emerald',
        };
      }),
    };
  }

  if (metricKey === 'total_matches') {
    const [matches, users] = await Promise.all([
      fetchAdminMatches('').catch(async () => {
        const snap = await getDocs(query(collection(db, 'matches'), where('status', '==', 'active'), limit(50)));
        return snap.docs.map((d) => ({
          matchId: d.id,
          participantIds: Array.isArray(d.data().participantIds) ? (d.data().participantIds as string[]) : [],
          status: String(d.data().status ?? 'active'),
          createdAt: readTimestampIso(d.data().createdAt),
        }));
      }),
      fetchUsersForDrilldown(db).catch(() => [] as AdminUserRecord[]),
    ]);
    const nameMap = new Map(users.map((u) => [u.uid, u.displayName || u.firstName || u.uid.slice(0, 8)]));
    return {
      title: 'Total Active Matches',
      subtitle: 'Mutual connections created between members',
      targetRoute: '/matches',
      targetLabel: 'Open Matches',
      rows: matches.map((m) => ({
        id: m.matchId,
        primary: m.participantIds.map((id) => nameMap.get(id) ?? id).join(' & '),
        secondary: `Match ID: ${m.matchId}`,
        meta: `Matched ${formatDateTime(m.createdAt)}`,
        badge: m.status,
        badgeTone: 'emerald',
      })),
    };
  }

  if (metricKey === 'total_messages') {
    const [messagesSnap, users] = await Promise.all([
      getDocs(query(collection(db, 'messages'), limit(50))),
      fetchUsersForDrilldown(db).catch(() => [] as AdminUserRecord[]),
    ]);
    const nameMap = new Map(users.map((u) => [u.uid, u.displayName || u.firstName || u.uid.slice(0, 8)]));
    return {
      title: 'Recent Messages',
      subtitle: 'Message activity across matched conversations',
      targetRoute: '/matches',
      targetLabel: 'Open Matches',
      rows: messagesSnap.docs.map((docSnap) => {
        const m = docSnap.data();
        const senderId = String(m.senderId ?? '');
        const body = String(m.body ?? m.text ?? '').trim();
        return {
          id: docSnap.id,
          primary: `${nameMap.get(senderId) ?? senderId}`,
          secondary: body || '[Message sent]',
          meta: `Match: ${String(m.matchId ?? '—')} • ${formatDateTime(readTimestampIso(m.createdAt))}`,
          badge: 'message',
          badgeTone: 'slate',
        };
      }),
    };
  }

  if (metricKey === 'pending_reports') {
    const reports = await fetchAdminReports('pending').catch(async () => {
      const snap = await getDocs(query(collection(db, 'reports'), where('status', '==', 'pending'), limit(50)));
      return snap.docs.map((d) => ({
        reportId: d.id,
        category: String(d.data().category ?? 'safety'),
        reporterId: String(d.data().reporterId ?? ''),
        reportedUserId: String(d.data().reportedUserId ?? ''),
        details: String(d.data().details ?? ''),
        matchId: null,
        photoId: null,
        status: String(d.data().status ?? 'pending'),
        reviewedBy: null,
        moderatorNotes: null,
        resolutionAction: null,
        createdAt: readTimestampIso(d.data().createdAt),
      }));
    });
    return {
      title: 'Pending Safety Reports',
      subtitle: 'User reports awaiting moderator review',
      targetRoute: '/reports',
      targetLabel: 'Open Reports Queue',
      rows: reports.map((r) => ({
        id: r.reportId,
        primary: `Category: ${r.category.replace(/_/g, ' ')}`,
        secondary: r.details || `Reported UID: ${r.reportedUserId}`,
        meta: `Reporter: ${r.reporterId} • ${formatDateTime(r.createdAt)}`,
        badge: r.status,
        badgeTone: 'amber',
      })),
    };
  }

  // revenue_summary
  const subsData = await fetchAdminSubscriptions('all').catch(async () => {
    const snap = await getDocs(query(collection(db, 'paymentEvents'), where('verified', '==', true), limit(50)));
    return {
      subscriptions: [],
      paymentEvents: snap.docs.map((d) => ({
        eventId: d.id,
        userId: String(d.data().userId ?? ''),
        provider: String(d.data().provider ?? 'store'),
        planId: String(d.data().planId ?? ''),
        status: String(d.data().status ?? 'verified'),
        amountCents: Number(d.data().amountCents ?? 0),
        verified: Boolean(d.data().verified),
        createdAt: readTimestampIso(d.data().createdAt),
      })),
    };
  });

  return {
    title: 'Verified Revenue & Payment Events',
    subtitle: 'Store-verified subscription transactions',
    targetRoute: '/subscriptions',
    targetLabel: 'Open Subscriptions',
    rows: subsData.paymentEvents.map((ev) => ({
      id: ev.eventId,
      primary: `${ev.planId || 'Subscription'} • $${(ev.amountCents / 100).toFixed(2)}`,
      secondary: `User: ${ev.userId} • Provider: ${ev.provider}`,
      meta: formatDateTime(ev.createdAt),
      badge: ev.verified ? 'verified' : ev.status,
      badgeTone: ev.verified ? 'emerald' : 'slate',
    })),
  };
}

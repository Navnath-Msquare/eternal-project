import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from '../config/firebaseAdmin';
import {
  generateUserCode,
  syncAdminLogToMongo,
  syncUserFieldsToMongo,
} from '../db/mongoRepository';
import { assertAdminRole } from '../utils/authGuards';
import {
  maskExpiredSelfieVideo,
  triggerExpiredSelfieVideoSweepInBackground,
} from '../users/verification';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

function toLocalDateKey(ms: number, timezoneOffsetMinutes = 330): string {
  const shifted = new Date(ms + timezoneOffsetMinutes * 60_000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes real server-side platform analytics for the Admin Dashboard (Week 8).
 */
export async function handleGetAdminDashboardAnalytics(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data?: unknown
) {
  await assertAdminRole(uid, claims, ['super_admin', 'moderator', 'support', 'analyst']);

  const payload =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as { date?: unknown; timezoneOffsetMinutes?: unknown })
      : {};
  const rawOffset = Number(payload.timezoneOffsetMinutes);
  const timezoneOffsetMinutes =
    Number.isFinite(rawOffset) && rawOffset >= -720 && rawOffset <= 840
      ? Math.round(rawOffset)
      : 330;
  const todayDate = toLocalDateKey(Date.now(), timezoneOffsetMinutes);
  const requestedDate =
    typeof payload.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.date.trim())
      ? payload.date.trim()
      : todayDate;

  const [usersSnap, swipesSnap, matchesSnap, messagesSnap, reportsSnap, paymentsSnap] =
    await Promise.all([
      db.collection('users').get(),
      db.collection('swipes').where('action', 'in', ['like', 'super_like']).get(),
      db.collection('matches').where('status', '==', 'active').get(),
      db.collection('messages').get(),
      db.collection('reports').where('status', '==', 'pending').get(),
      db.collection('paymentEvents').where('verified', '==', true).get(),
    ]);

  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  let newUsers = 0;
  let activeUsers = 0;
  let premiumSubscribers = 0;
  const genderBreakdown: Record<string, number> = {
    woman: 0,
    man: 0,
    non_binary: 0,
    other: 0,
  };
  const dateCountsMap = new Map<string, number>();
  const selectedDateUsers: Array<{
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
    createdAtMs: number;
  }> = [];

  for (const docSnap of usersSnap.docs) {
    const u = docSnap.data();
    const status = String(u.accountStatus ?? 'active');
    if (status === 'active') activeUsers += 1;
    if (u.subscriptionStatus && u.subscriptionStatus !== 'free') {
      premiumSubscribers += 1;
    }
    const g = String(u.gender ?? 'other');
    genderBreakdown[g] = (genderBreakdown[g] ?? 0) + 1;

    const createdAtMs =
      typeof u.createdAt?.toDate === 'function'
        ? u.createdAt.toDate().getTime()
        : typeof u.createdAt === 'string'
          ? Date.parse(u.createdAt) || 0
          : 0;
    if (createdAtMs >= sevenDaysAgoMs) {
      newUsers += 1;
    }

    if (createdAtMs > 0) {
      const dateKey = toLocalDateKey(createdAtMs, timezoneOffsetMinutes);
      dateCountsMap.set(dateKey, (dateCountsMap.get(dateKey) ?? 0) + 1);
      if (dateKey === requestedDate) {
        selectedDateUsers.push({
          uid: docSnap.id,
          userCode:
            typeof u.userCode === 'string' && u.userCode ? u.userCode : generateUserCode(docSnap.id),
          displayName: String(u.displayName ?? u.fullName ?? u.firstName ?? ''),
          fullName: String(u.fullName ?? u.displayName ?? u.firstName ?? ''),
          gender: String(u.gender ?? ''),
          accountStatus: status,
          verificationStatus: String(u.verificationStatus ?? 'unsubmitted'),
          subscriptionStatus: String(u.subscriptionStatus ?? 'free'),
          city: String(u.location?.city ?? ''),
          createdAt: new Date(createdAtMs).toISOString(),
          createdAtMs,
        });
      }
    }
  }

  selectedDateUsers.sort((a, b) => b.createdAtMs - a.createdAtMs);
  if (!dateCountsMap.has(todayDate)) {
    dateCountsMap.set(todayDate, 0);
  }
  const dailyUserCounts = Array.from(dateCountsMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 60)
    .map(([date, count]) => ({ date, count }));

  let verifiedRevenueCents = 0;
  for (const p of paymentsSnap.docs) {
    const amt = Number(p.data().amountCents ?? 0);
    if (Number.isFinite(amt) && amt > 0) verifiedRevenueCents += amt;
  }

  return {
    totalUsers: usersSnap.size,
    newUsers,
    activeUsers,
    genderBreakdown,
    totalLikes: swipesSnap.size,
    totalMatches: matchesSnap.size,
    totalMessages: messagesSnap.size,
    premiumSubscribers,
    pendingReports: reportsSnap.size,
    revenueAvailable: paymentsSnap.size > 0,
    verifiedRevenueCents,
    todayDate,
    todayUsers: dateCountsMap.get(todayDate) ?? 0,
    selectedDate: requestedDate,
    selectedDateUsersCount: selectedDateUsers.length,
    selectedDateUsers: selectedDateUsers.map(({ createdAtMs: _ms, ...rest }) => rest),
    dailyUserCounts,
  };
}

export const getAdminDashboardAnalytics = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleGetAdminDashboardAnalytics(request.auth?.uid, request.auth?.token, request.data)
);

/**
 * Searches and filters users with pagination and role-aware field visibility.
 */
export async function handleAdminSearchUsers(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  const admin = await assertAdminRole(uid, claims, [
    'super_admin',
    'moderator',
    'support',
    'analyst',
  ]);
  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const queryText =
    typeof payload.query === 'string' ? payload.query.trim().toLowerCase() : '';
  const statusFilter =
    typeof payload.status === 'string' ? payload.status.trim() : 'all';
  const genderFilter =
    typeof payload.gender === 'string' ? payload.gender.trim() : 'all';
  const joinedDateFilter =
    typeof payload.joinedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.joinedDate.trim())
      ? payload.joinedDate.trim()
      : '';
  const rawOffset = Number(payload.timezoneOffsetMinutes);
  const timezoneOffsetMinutes =
    Number.isFinite(rawOffset) && rawOffset >= -720 && rawOffset <= 840
      ? Math.round(rawOffset)
      : 330;
  const page = typeof payload.page === 'number' && payload.page >= 1 ? Math.floor(payload.page) : 1;
  const pageSize =
    typeof payload.pageSize === 'number' && payload.pageSize >= 1 && payload.pageSize <= 50
      ? Math.floor(payload.pageSize)
      : 20;

  const canViewContact = admin.role === 'super_admin' || admin.role === 'support';
  triggerExpiredSelfieVideoSweepInBackground();

  const snap = await db.collection('users').orderBy('createdAt', 'desc').limit(500).get();
  const filtered = snap.docs
    .map((docSnap) => {
      const u = docSnap.data();
      const userCode =
        typeof u.userCode === 'string' && u.userCode ? u.userCode : generateUserCode(docSnap.id);
      return {
        uid: docSnap.id,
        userCode,
        fullName: String(u.fullName ?? u.displayName ?? u.firstName ?? ''),
        displayName: String(u.displayName ?? u.fullName ?? u.firstName ?? ''),
        firstName: String(u.firstName ?? ''),
        dobIso: typeof u.dobIso === 'string' ? u.dobIso : null,
        email: canViewContact ? (typeof u.email === 'string' ? u.email : null) : null,
        phoneNumber: canViewContact
          ? typeof u.phoneNumber === 'string'
            ? u.phoneNumber
            : null
          : null,
        gender: String(u.gender ?? ''),
        age: typeof u.age === 'number' ? u.age : null,
        bio: String(u.bio ?? ''),
        jobTitle: String(u.jobTitle ?? ''),
        education: String(u.education ?? ''),
        heightCm: typeof u.heightCm === 'number' ? u.heightCm : null,
        interests: Array.isArray(u.interests) ? u.interests : [],
        hobbies: Array.isArray(u.hobbies) ? u.hobbies : [],
        lifestyle: u.lifestyle ?? {},
        location: u.location ?? { city: '', country: '' },
        photos: Array.isArray(u.photos) ? u.photos : [],
        profileCompletion: typeof u.profileCompletion === 'number' ? u.profileCompletion : 0,
        isVerified: u.isVerified === true,
        verificationStatus: String(u.verificationStatus ?? 'unsubmitted'),
        verificationRejectionReason:
          typeof u.verificationRejectionReason === 'string'
            ? u.verificationRejectionReason
            : null,
        selfieVerification: maskExpiredSelfieVideo(
          u.selfieVerification as Record<string, unknown> | null | undefined
        ),
        accountStatus: String(u.accountStatus ?? 'active'),
        subscriptionStatus: String(u.subscriptionStatus ?? 'free'),
        subscriptionExpiresAt: u.subscriptionExpiresAt?.toDate?.()?.toISOString?.() ?? null,
        latestOrderId: typeof u.latestOrderId === 'string' ? u.latestOrderId : null,
        orderIds: Array.isArray(u.orderIds) ? (u.orderIds as string[]) : [],
        registrationCompleted: u.registrationCompleted === true,
        onboardingCompleted: u.onboardingCompleted === true,
        createdAt: u.createdAt?.toDate?.()?.toISOString?.() ?? null,
        updatedAt: u.updatedAt?.toDate?.()?.toISOString?.() ?? null,
      };
    })
    .filter((u) => {
      if (statusFilter !== 'all' && u.accountStatus !== statusFilter) return false;
      if (genderFilter !== 'all' && u.gender !== genderFilter) return false;
      if (joinedDateFilter) {
        const ms = u.createdAt ? Date.parse(u.createdAt) : 0;
        if (!ms || toLocalDateKey(ms, timezoneOffsetMinutes) !== joinedDateFilter) return false;
      }
      if (!queryText) return true;
      return (
        u.uid.toLowerCase().includes(queryText) ||
        u.userCode.toLowerCase().includes(queryText) ||
        (u.latestOrderId && u.latestOrderId.toLowerCase().includes(queryText)) ||
        u.orderIds.some((id) => id.toLowerCase().includes(queryText)) ||
        u.fullName.toLowerCase().includes(queryText) ||
        u.displayName.toLowerCase().includes(queryText) ||
        (u.email && u.email.toLowerCase().includes(queryText)) ||
        (u.phoneNumber && u.phoneNumber.toLowerCase().includes(queryText))
      );
    });

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const users = filtered.slice(start, start + pageSize);

  return { users, total, page, pageSize };
}

export const adminSearchUsers = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminSearchUsers(request.auth?.uid, request.auth?.token, request.data)
);

/**
 * Suspends, bans, warns, or reactivates a user account (Super Admin & Moderator only).
 */
export async function handleAdminUpdateUserStatus(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  const admin = await assertAdminRole(uid, claims, ['super_admin', 'moderator']);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Payload must be an object.');
  }

  const payload = data as { targetUid?: unknown; action?: unknown; reason?: unknown };
  const targetUid = typeof payload.targetUid === 'string' ? payload.targetUid.trim() : '';
  const action = String(payload.action ?? '');
  const rawReason = typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 400) : '';

  if (!targetUid) {
    throw new HttpsError('invalid-argument', 'targetUid is required.');
  }
  if (!['warn', 'suspend', 'ban', 'activate'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Invalid moderation action.');
  }

  const defaultReasons: Record<string, string> = {
    warn: 'Please review our community safety guidelines.',
    suspend: 'Account temporarily suspended by administrator.',
    ban: 'Account permanently banned for policy violations.',
    activate: 'Account reactivated by administrator.',
  };
  const reason = rawReason.length >= 3 ? rawReason : defaultReasons[action];

  const userRef = db.collection('users').doc(targetUid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'User not found.');
  }

  const nextStatus =
    action === 'suspend'
      ? 'suspended'
      : action === 'ban'
        ? 'banned'
        : action === 'activate'
          ? 'active'
          : String(userSnap.data()?.accountStatus ?? 'active');

  const now = FieldValue.serverTimestamp();
  const batch = db.batch();

  batch.update(userRef, {
    accountStatus: nextStatus,
    moderationReason: action === 'activate' ? null : reason,
    ...(action === 'activate'
      ? {
          waitlistStatus: 'active',
          safetyScreeningStatus: 'cleared',
          safetyRiskLevel: 'normal',
        }
      : {}),
    updatedAt: now,
  });

  const notifTitleMap: Record<string, string> = {
    warn: 'Community Guidelines Warning',
    suspend: 'Account Suspended',
    ban: 'Account Banned',
    activate: 'Account Reactivated',
  };

  const notifRef = db.collection('notifications').doc();
  batch.set(notifRef, {
    notificationId: notifRef.id,
    userId: targetUid,
    type: 'system',
    title: notifTitleMap[action],
    body: reason,
    data: { action, accountStatus: nextStatus },
    isRead: false,
    readAt: null,
    createdAt: now,
  });

  const logRef = db.collection('adminLogs').doc();
  batch.set(logRef, {
    logId: logRef.id,
    adminId: admin.uid,
    action: `user.${action}`,
    targetCollection: 'users',
    targetId: targetUid,
    metadata: { nextStatus, reason },
    createdAt: now,
  });

  await batch.commit();

  await Promise.all([
    syncUserFieldsToMongo(targetUid, {
      accountStatus: nextStatus,
      moderationReason: action === 'activate' ? null : reason,
      ...(action === 'activate'
        ? {
            waitlistStatus: 'active',
            safetyScreeningStatus: 'cleared',
            safetyRiskLevel: 'normal',
          }
        : {}),
    }),
    syncAdminLogToMongo({
      logId: logRef.id,
      adminId: admin.uid,
      action: `user.${action}`,
      targetCollection: 'users',
      targetId: targetUid,
      metadata: { nextStatus, reason },
    }),
  ]);

  return { targetUid, accountStatus: nextStatus, action };
}

export const adminUpdateUserStatus = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminUpdateUserStatus(request.auth?.uid, request.auth?.token, request.data)
);

export async function handleAdminListRoles(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined
) {
  await assertAdminRole(uid, claims, ['super_admin']);
  const snap = await db.collection('adminUsers').orderBy('createdAt', 'desc').get();
  return {
    admins: snap.docs.map((d) => {
      const a = d.data();
      return {
        uid: d.id,
        email: String(a.email ?? ''),
        displayName: String(a.displayName ?? ''),
        role: String(a.role ?? 'support'),
        isActive: a.isActive === true,
        lastLoginAt: a.lastLoginAt?.toDate?.()?.toISOString?.() ?? null,
      };
    }),
  };
}

export const adminListRoles = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleAdminListRoles(request.auth?.uid, request.auth?.token)
);

export async function handleAdminListLogs(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined
) {
  await assertAdminRole(uid, claims, ['super_admin', 'moderator', 'support', 'analyst']);
  const snap = await db.collection('adminLogs').orderBy('createdAt', 'desc').limit(100).get();
  return {
    logs: snap.docs.map((d) => {
      const l = d.data();
      return {
        logId: d.id,
        adminId: String(l.adminId ?? ''),
        action: String(l.action ?? ''),
        targetCollection: String(l.targetCollection ?? ''),
        targetId: String(l.targetId ?? ''),
        metadata: l.metadata ?? {},
        createdAt: l.createdAt?.toDate?.()?.toISOString?.() ?? null,
      };
    }),
  };
}

export const adminListLogs = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleAdminListLogs(request.auth?.uid, request.auth?.token)
);

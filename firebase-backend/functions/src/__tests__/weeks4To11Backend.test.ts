import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockCollection,
  mockRunTransaction,
  mockBatch,
  mockBatchSet,
  mockBatchUpdate,
  mockBatchDelete,
  mockBatchCommit,
  mockAuthDeleteUser,
  mockStorageDeleteFiles,
  mockDocMap,
} = vi.hoisted(() => ({
  mockCollection: vi.fn(),
  mockRunTransaction: vi.fn(),
  mockBatch: vi.fn(),
  mockBatchSet: vi.fn(),
  mockBatchUpdate: vi.fn(),
  mockBatchDelete: vi.fn(),
  mockBatchCommit: vi.fn().mockResolvedValue(undefined),
  mockAuthDeleteUser: vi.fn().mockResolvedValue(undefined),
  mockStorageDeleteFiles: vi.fn().mockResolvedValue(undefined),
  mockDocMap: new Map<string, Record<string, unknown> | null>(),
}));

vi.mock('../config/firebaseAdmin', () => ({
  adminApp: { name: '[DEFAULT]' },
  db: {
    collection: mockCollection,
    runTransaction: mockRunTransaction,
    batch: mockBatch,
  },
  auth: {
    deleteUser: mockAuthDeleteUser,
  },
  storage: {
    bucket: () => ({
      deleteFiles: mockStorageDeleteFiles,
      file: () => ({ delete: vi.fn().mockResolvedValue(undefined) }),
    }),
  },
}));

import {
  handleAdminUpdateUserStatus,
  handleGetAdminDashboardAnalytics,
} from '../admin/dashboardAndUsers';
import {
  handleAdminGetReportedConversation,
  handleAdminModerateReport,
  handleAdminReviewBanAppeal,
  handleAdminUpdateAppContent,
} from '../admin/moderationAndContent';
import { handleGetLikesYou } from '../matches/matchesService';
import { handleSendMessage } from '../messages/chatService';
import {
  handleBlockContactNumbers,
  handleBlockUser,
  handleGetMyModerationStatus,
  handleSubmitBanAppeal,
  handleSubmitReport,
} from '../reports/safetyService';
import { applyVerifiedSubscriptionTransition } from '../subscriptions/billingService';
import { handleGetDiscoveryFeed } from '../swipes/discovery';
import { handleSubmitSwipe } from '../swipes/swipeAction';
import {
  handleAdminDeleteUser,
  handleRequestAccountDeletion,
} from '../users/accountDeletion';

function makeDocRef(collectionName: string, id: string) {
  const path = `${collectionName}/${id}`;
  return {
    id,
    path,
    get: vi.fn(async () => {
      const data = mockDocMap.get(path);
      return {
        id,
        exists: data !== undefined && data !== null,
        data: () => data ?? undefined,
      };
    }),
    set: vi.fn(async () => undefined),
    update: vi.fn(async () => undefined),
  };
}

describe('Weeks 4–11 Backend Core Rules, RBAC, Safety & Billing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDocMap.clear();

    mockBatch.mockReturnValue({
      set: mockBatchSet,
      update: mockBatchUpdate,
      delete: mockBatchDelete,
      commit: mockBatchCommit,
    });

    mockCollection.mockImplementation((name: string) => ({
      doc: (id = `auto_${name}_1`) => makeDocRef(name, id),
      add: vi.fn(async () => ({ id: `added_${name}_1` })),
      where: () => ({
        where: () => ({
          where: () => ({
            limit: () => ({
              get: async () => ({ empty: true, docs: [], size: 0 }),
            }),
          }),
          limit: () => ({
            get: async () => ({ empty: true, docs: [], size: 0 }),
          }),
          orderBy: () => ({
            limit: () => ({
              get: async () => ({ empty: true, docs: [], size: 0 }),
            }),
          }),
        }),
        limit: () => ({
          get: async () => ({ empty: true, docs: [], size: 0 }),
        }),
        get: async () => ({ empty: true, docs: [], size: 0 }),
      }),
      orderBy: () => ({
        limit: () => ({
          get: async () => ({ empty: true, docs: [], size: 0 }),
        }),
      }),
      get: async () => ({ empty: true, docs: [], size: 0 }),
    }));

    mockDocMap.set('users/u1', {
      uid: 'u1',
      displayName: 'Aarav',
      accountStatus: 'active',
      subscriptionStatus: 'free',
    });
    mockDocMap.set('users/u2', {
      uid: 'u2',
      displayName: 'Riya',
      accountStatus: 'active',
      subscriptionStatus: 'free',
    });
  });

  it('enforces 20 daily free likes, blocks 21st like, and allows mutual match on reverse like', async () => {
    const txSet = vi.fn();

    // 20th like succeeds (currentLikesUsed = 19)
    mockRunTransaction.mockImplementationOnce(async (fn) =>
      fn({
        get: vi
          .fn()
          .mockResolvedValueOnce({ exists: false, data: () => undefined }) // swipeRef
          .mockResolvedValueOnce({ exists: true, data: () => ({ action: 'like' }) }) // reverseSwipeRef
          .mockResolvedValueOnce({ exists: true, data: () => ({ likesUsed: 19 }) }) // usageRef
          .mockResolvedValueOnce({ exists: false, data: () => undefined }), // matchRef
        set: txSet,
      })
    );

    const res20 = await handleSubmitSwipe(
      'u1',
      { targetUserId: 'u2', action: 'like' },
      new Date('2026-12-05T10:00:00Z')
    );
    expect(res20.matched).toBe(true);
    expect(res20.likesUsedToday).toBe(20);
    expect(res20.likesRemainingToday).toBe(0);

    // 21st like rejected with resource-exhausted
    mockRunTransaction.mockImplementationOnce(async (fn) =>
      fn({
        get: vi
          .fn()
          .mockResolvedValueOnce({ exists: false })
          .mockResolvedValueOnce({ exists: false })
          .mockResolvedValueOnce({ exists: true, data: () => ({ likesUsed: 20 }) })
          .mockResolvedValueOnce({ exists: false }),
        set: txSet,
      })
    );

    await expect(
      handleSubmitSwipe(
        'u1',
        { targetUserId: 'u2', action: 'like' },
        new Date('2026-12-05T10:05:00Z')
      )
    ).rejects.toThrow(/Daily like limit of 20 reached/i);

    // Pass does NOT consume daily likes even at 20/20
    mockRunTransaction.mockImplementationOnce(async (fn) =>
      fn({
        get: vi
          .fn()
          .mockResolvedValueOnce({ exists: false, data: () => undefined })
          .mockResolvedValueOnce({ exists: false, data: () => undefined })
          .mockResolvedValueOnce({ exists: true, data: () => ({ likesUsed: 20 }) })
          .mockResolvedValueOnce({ exists: false, data: () => undefined }),
        set: txSet,
      })
    );
    const passRes = await handleSubmitSwipe('u1', { targetUserId: 'u2', action: 'pass' });
    expect(passRes.action).toBe('pass');
    expect(passRes.likesUsedToday).toBe(20);
  });

  it('blocks suspended/banned users and blocked pairs from swiping and chatting', async () => {
    mockDocMap.set('users/u1', { uid: 'u1', accountStatus: 'banned', subscriptionStatus: 'free' });
    await expect(handleSubmitSwipe('u1', { targetUserId: 'u2', action: 'like' })).rejects.toThrow(
      /permanently banned/i
    );

    mockDocMap.set('users/u1', { uid: 'u1', accountStatus: 'active', subscriptionStatus: 'free' });
    mockDocMap.set('blocks/u1_u2', { blockerId: 'u1', blockedUserId: 'u2' });
    mockDocMap.set('matches/u1_u2', {
      matchId: 'u1_u2',
      participantIds: ['u1', 'u2'],
      status: 'active',
    });

    await expect(handleSendMessage('u1', { matchId: 'u1_u2', body: 'Hello' })).rejects.toThrow(
      /blocked user/i
    );

    // Valid active non-blocked match sends message cleanly
    mockDocMap.delete('blocks/u1_u2');
    const msgRes = await handleSendMessage('u1', { matchId: 'u1_u2', body: 'Hi Riya!' });
    expect(msgRes.sent).toBe(true);
    expect(mockBatchCommit).toHaveBeenCalled();
  });

  it('validates block, report categories, and server-side account deletion', async () => {
    mockRunTransaction.mockImplementationOnce(async (fn) =>
      fn({
        get: vi.fn().mockResolvedValue({ exists: false }),
        set: vi.fn(),
        update: vi.fn(),
      })
    );
    const blockRes = await handleBlockUser('u1', { targetUserId: 'u2' });
    expect(blockRes.blocked).toBe(true);

    await expect(
      handleSubmitReport('u1', { reportedUserId: 'u2', category: 'invalid_cat' })
    ).rejects.toThrow(/Invalid report category/i);

    const repRes = await handleSubmitReport('u1', {
      reportedUserId: 'u2',
      category: 'harassment',
      details: 'Abusive language',
    });
    expect(repRes.status).toBe('pending');

    await expect(handleRequestAccountDeletion('u1', { confirmText: 'NOPE' })).rejects.toThrow(
      /Type DELETE/i
    );

    const delRes = await handleRequestAccountDeletion('u1', { confirmText: 'DELETE' });
    expect(delRes.deleted).toBe(true);
    expect(mockAuthDeleteUser).toHaveBeenCalledWith('u1');
    expect(mockStorageDeleteFiles).toHaveBeenCalledTimes(2);
  });

  it('enforces Admin RBAC across Super Admin, Moderator, and Support Staff on the backend', async () => {
    mockDocMap.set('adminUsers/support-1', { uid: 'support-1', role: 'support', isActive: true });
    mockDocMap.set('adminUsers/mod-1', { uid: 'mod-1', role: 'moderator', isActive: true });
    mockDocMap.set('adminUsers/super-1', { uid: 'super-1', role: 'super_admin', isActive: true });
    mockDocMap.set('reports/rep-1', { reportId: 'rep-1', reportedUserId: 'u2', status: 'pending' });

    // Support Staff cannot suspend/ban, moderate reports, or update CMS content
    await expect(
      handleAdminUpdateUserStatus('support-1', { admin: true }, {
        targetUid: 'u2',
        action: 'ban',
        reason: 'Policy breach',
      })
    ).rejects.toThrow(/not authorized/i);

    await expect(
      handleAdminModerateReport('support-1', { admin: true }, {
        reportId: 'rep-1',
        action: 'resolve',
      })
    ).rejects.toThrow(/not authorized/i);

    // Moderator cannot update CMS / system settings
    await expect(
      handleAdminUpdateAppContent('mod-1', { admin: true }, { maintenanceMode: false })
    ).rejects.toThrow(/not authorized/i);

    // Moderator CAN moderate reports
    mockRunTransaction.mockImplementationOnce(async (fn) =>
      fn({
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({ reportedUserId: 'u2', moderatorNotes: null }),
        }),
        update: vi.fn(),
        set: vi.fn(),
      })
    );
    const modRes = await handleAdminModerateReport('mod-1', { admin: true }, {
      reportId: 'rep-1',
      action: 'suspend',
      moderatorNotes: 'Confirmed harassment',
    });
    expect(modRes.status).toBe('resolved');

    // Support Staff CAN read dashboard analytics
    const analytics = await handleGetAdminDashboardAnalytics('support-1', { admin: true });
    expect(analytics.revenueAvailable).toBe(false);

    // Moderator chat inspection requires a valid reportId
    await expect(
      handleAdminGetReportedConversation('mod-1', { admin: true }, { reportId: '' })
    ).rejects.toThrow(/reportId is required/i);

    // Super Admin CAN update CMS content
    const cmsRes = await handleAdminUpdateAppContent('super-1', { admin: true }, {
      interestCategories: ['Coffee', 'Travel'],
    });
    expect(cmsRes.updated).toBe(true);
  });

  it('enforces verified-only subscription transitions, idempotency, and Likes You gating', async () => {
    await expect(
      applyVerifiedSubscriptionTransition({
        userId: 'u1',
        planId: 'gold_monthly',
        provider: 'google_play',
        externalTransactionId: 'GPA.1',
        purchaseToken: 'tok-1',
        eventId: 'ev-unverified',
        status: 'active',
        autoRenew: true,
        periodStartMs: Date.now(),
        periodEndMs: Date.now() + 86400_000,
        verified: false,
      })
    ).rejects.toThrow(/Unverified purchase/i);

    const txSet = vi.fn();
    const txUpdate = vi.fn();
    mockRunTransaction.mockImplementationOnce(async (fn) =>
      fn({
        get: vi
          .fn()
          .mockResolvedValueOnce({ exists: false })
          .mockResolvedValueOnce({ exists: false }),
        set: txSet,
        update: txUpdate,
      })
    );

    const activated = await applyVerifiedSubscriptionTransition({
      userId: 'u1',
      planId: 'gold_monthly',
      provider: 'google_play',
      externalTransactionId: 'GPA.1',
      purchaseToken: 'tok-1',
      eventId: 'ev-1',
      status: 'active',
      autoRenew: true,
      periodStartMs: Date.now(),
      periodEndMs: Date.now() + 30 * 86400_000,
      verified: true,
    });
    expect(activated.subscriptionStatus).toBe('gold');
    expect(activated.idempotentReplay).toBe(false);

    // Duplicate payment event replay is idempotent
    mockRunTransaction.mockImplementationOnce(async (fn) =>
      fn({
        get: vi
          .fn()
          .mockResolvedValueOnce({ exists: true })
          .mockResolvedValueOnce({ exists: true, data: () => ({ userId: 'u1' }) }),
        set: txSet,
        update: txUpdate,
      })
    );
    const replay = await applyVerifiedSubscriptionTransition({
      userId: 'u1',
      planId: 'gold_monthly',
      provider: 'google_play',
      externalTransactionId: 'GPA.1',
      purchaseToken: 'tok-1',
      eventId: 'ev-1',
      status: 'active',
      autoRenew: true,
      periodStartMs: Date.now(),
      periodEndMs: Date.now() + 30 * 86400_000,
      verified: true,
    });
    expect(replay.idempotentReplay).toBe(true);

    // Free user Likes You stays locked
    const freeLikes = await handleGetLikesYou('u1');
    expect(freeLikes.canRevealProfiles).toBe(false);
  });

  it('supports fair ban appeals, contact pre-blocking, safety-flagged exclusion, and budget Lite tier', async () => {
    // 1. Fair Ban Appeal submission & moderation review
    mockDocMap.set('users/u_banned', {
      uid: 'u_banned',
      accountStatus: 'banned',
      moderationReason: 'Automated spam heuristic',
    });

    const statusBefore = await handleGetMyModerationStatus('u_banned');
    expect(statusBefore.accountStatus).toBe('banned');
    expect(statusBefore.moderationReason).toBe('Automated spam heuristic');

    const appealCreated = await handleSubmitBanAppeal('u_banned', {
      appealReason: 'I was traveling and my account was flagged incorrectly.',
      requestRefund: true,
    });
    expect(appealCreated.status).toBe('pending');

    mockDocMap.set(`banAppeals/${appealCreated.appealId}`, {
      appealId: appealCreated.appealId,
      userId: 'u_banned',
      status: 'pending',
    });
    mockDocMap.set('adminUsers/adm1', { isActive: true, role: 'moderator' });

    const txUpdate = vi.fn();
    const txSet = vi.fn();
    mockRunTransaction.mockImplementationOnce(async (fn) =>
      fn({
        get: vi.fn().mockResolvedValueOnce({
          exists: true,
          data: () => ({ userId: 'u_banned', status: 'pending' }),
        }),
        update: txUpdate,
        set: txSet,
      })
    );
    const approved = await handleAdminReviewBanAppeal(
      'adm1',
      { admin: true },
      {
        appealId: appealCreated.appealId,
        decision: 'approve',
        moderatorNotes: 'False positive verified by human review.',
      }
    );
    expect(approved.status).toBe('approved');
    expect(txUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'users/u_banned' }),
      expect.objectContaining({ accountStatus: 'active' })
    );

    // 2. Contact number pre-block list
    mockDocMap.set('users/u1', {
      uid: 'u1',
      displayName: 'Aarav',
      phoneNumber: '+919800000001',
      accountStatus: 'active',
      subscriptionStatus: 'lite',
      blockedPhoneNumbers: [],
    });
    const contactRes = await handleBlockContactNumbers('u1', {
      phoneNumbers: ['+919876543210'],
    });
    expect(contactRes.blockedPhoneNumbers).toContain('+919876543210');

    // 3. Budget Lite tier subscription transition
    mockRunTransaction.mockImplementationOnce(async (fn) =>
      fn({
        get: vi
          .fn()
          .mockResolvedValueOnce({ exists: false })
          .mockResolvedValueOnce({ exists: false }),
        set: txSet,
        update: txUpdate,
      })
    );
    const liteRes = await applyVerifiedSubscriptionTransition({
      userId: 'u1',
      planId: 'lite_monthly',
      provider: 'google_play',
      externalTransactionId: 'GPA.LITE.1',
      purchaseToken: 'tok-lite-1',
      eventId: 'ev-lite-1',
      status: 'active',
      autoRenew: true,
      periodStartMs: Date.now(),
      periodEndMs: Date.now() + 30 * 86400_000,
      verified: true,
    });
    expect(liteRes.subscriptionStatus).toBe('lite');

    // 4. Discovery excludes safety-flagged users, incomplete profiles, and contact-blocked phones,
    // and sorts Near Me matches closest-first by GPS distance.
    mockDocMap.set('users/u1', {
      uid: 'u1',
      displayName: 'Aarav',
      phoneNumber: '+919800000001',
      accountStatus: 'active',
      subscriptionStatus: 'lite',
      blockedPhoneNumbers: ['+919876543210'],
    });
    mockDocMap.set('userLocations/u1', { uid: 'u1', lat: 18.5204, lng: 73.8567, city: 'Pune' });
    mockDocMap.set('userLocations/u_farther', { uid: 'u_farther', lat: 18.65, lng: 73.95, city: 'Pune' });
    mockDocMap.set('userLocations/u_nearest', { uid: 'u_nearest', lat: 18.525, lng: 73.86, city: 'Pune' });

    const baseCollection = mockCollection.getMockImplementation()!;
    mockCollection.mockImplementation((name: string) => {
      if (name === 'users') {
        return {
          doc: (id = `auto_${name}_1`) => ({
            id,
            path: `users/${id}`,
            get: vi.fn(async () => {
              const data = mockDocMap.get(`users/${id}`);
              return { id, exists: Boolean(data), data: () => data ?? undefined };
            }),
            set: vi.fn(async () => undefined),
            update: vi.fn(async () => undefined),
          }),
          where: () => ({
            limit: () => ({
              get: async () => ({
                empty: false,
                docs: [
                  {
                    id: 'u_blocked_phone',
                    data: () => ({
                      uid: 'u_blocked_phone',
                      displayName: 'Ex Contact',
                      phoneNumber: '+919876543210',
                      gender: 'woman',
                      age: 25,
                      isVerified: true,
                      registrationCompleted: true,
                      profileCompletion: 80,
                      location: { city: 'Pune', country: 'India' },
                    }),
                  },
                  {
                    id: 'u_flagged',
                    data: () => ({
                      uid: 'u_flagged',
                      displayName: 'Flagged User',
                      phoneNumber: '+919800000099',
                      gender: 'woman',
                      age: 26,
                      isVerified: true,
                      registrationCompleted: true,
                      profileCompletion: 80,
                      safetyScreeningStatus: 'flagged',
                      location: { city: 'Pune', country: 'India' },
                    }),
                  },
                  {
                    id: 'u_incomplete',
                    data: () => ({
                      uid: 'u_incomplete',
                      displayName: 'Incomplete User',
                      phoneNumber: '+919800000077',
                      gender: 'woman',
                      age: 23,
                      isVerified: true,
                      registrationCompleted: true,
                      profileCompletion: 0,
                      onboardingCompleted: false,
                      photos: [],
                      bio: '',
                      location: { city: 'Pune', country: 'India' },
                    }),
                  },
                  {
                    id: 'u_farther',
                    data: () => ({
                      uid: 'u_farther',
                      displayName: 'Meera',
                      phoneNumber: '+919800000087',
                      gender: 'woman',
                      age: 27,
                      isVerified: true,
                      registrationCompleted: true,
                      profileCompletion: 75,
                      location: { city: 'Pune', country: 'India' },
                    }),
                  },
                  {
                    id: 'u_nearest',
                    data: () => ({
                      uid: 'u_nearest',
                      displayName: 'Diya',
                      phoneNumber: '+919800000088',
                      gender: 'woman',
                      age: 24,
                      isVerified: true,
                      registrationCompleted: true,
                      profileCompletion: 85,
                      location: { city: 'Pune', country: 'India' },
                    }),
                  },
                ],
              }),
            }),
          }),
        };
      }
      return baseCollection(name);
    });

    const feed = await handleGetDiscoveryFeed('u1', {
      verifiedOnly: true,
      customCity: 'Pune',
      nearMeOnly: true,
      maxDistanceKm: 25,
    });
    expect(feed.profiles.map((p) => p.uid)).toEqual(['u_nearest', 'u_farther']);
    expect(feed.profiles[0].distanceKm!).toBeLessThan(feed.profiles[1].distanceKm!);
  });

  it('supports location radius filtering, new users without GPS, and customCity search across cities', async () => {
    mockDocMap.set('users/u1', {
      uid: 'u1',
      phoneNumber: '+919800000001',
      accountStatus: 'active',
      subscriptionStatus: 'plus',
    });
    mockDocMap.set('userLocations/u1', { uid: 'u1', lat: 18.5204, lng: 73.8567, city: 'Pune' });
    mockDocMap.set('userLocations/u_pune_near', { uid: 'u_pune_near', lat: 18.53, lng: 73.86, city: 'Pune' });
    mockDocMap.set('userLocations/u_pune_far', { uid: 'u_pune_far', lat: 18.65, lng: 73.95, city: 'Pune' });
    mockDocMap.set('userLocations/u_mumbai', { uid: 'u_mumbai', lat: 19.076, lng: 72.8777, city: 'Mumbai' });

    const baseCollection = mockCollection.getMockImplementation()!;
    mockCollection.mockImplementation((name: string) => {
      if (name === 'users') {
        return {
          doc: (id = `auto_${name}_1`) => ({
            id,
            path: `users/${id}`,
            get: vi.fn(async () => {
              const data = mockDocMap.get(`users/${id}`);
              return { id, exists: Boolean(data), data: () => data ?? undefined };
            }),
            set: vi.fn(async () => undefined),
            update: vi.fn(async () => undefined),
          }),
          where: () => ({
            limit: () => ({
              get: async () => ({
                empty: false,
                docs: [
                  {
                    id: 'u_new_nogps',
                    data: () => ({
                      uid: 'u_new_nogps',
                      displayName: 'New Member',
                      gender: 'woman',
                      age: 24,
                      registrationCompleted: true,
                      photos: [{ id: 'p1', url: 'https://example.com/1.jpg', order: 0 }],
                      location: { city: '', country: '' },
                    }),
                  },
                  {
                    id: 'u_pune_far',
                    data: () => ({
                      uid: 'u_pune_far',
                      displayName: 'Far Pune',
                      gender: 'woman',
                      age: 25,
                      registrationCompleted: true,
                      photos: [{ id: 'p1', url: 'https://example.com/2.jpg', order: 0 }],
                      location: { city: 'Pune', country: 'India' },
                    }),
                  },
                  {
                    id: 'u_pune_near',
                    data: () => ({
                      uid: 'u_pune_near',
                      displayName: 'Near Pune',
                      gender: 'woman',
                      age: 23,
                      registrationCompleted: true,
                      photos: [{ id: 'p1', url: 'https://example.com/3.jpg', order: 0 }],
                      location: { city: 'Pune', country: 'India' },
                    }),
                  },
                  {
                    id: 'u_mumbai',
                    data: () => ({
                      uid: 'u_mumbai',
                      displayName: 'Mumbai Member',
                      gender: 'woman',
                      age: 26,
                      registrationCompleted: true,
                      photos: [{ id: 'p1', url: 'https://example.com/4.jpg', order: 0 }],
                      location: { city: 'Mumbai', country: 'India' },
                    }),
                  },
                ],
              }),
            }),
          }),
        };
      }
      return baseCollection(name);
    });

    // Default mode (nearMeOnly: false, maxDistanceKm: 100) shows Pune users + new user without GPS, sorted nearest first
    const allFeed = await handleGetDiscoveryFeed('u1', {
      nearMeOnly: false,
      maxDistanceKm: 100,
    });
    expect(allFeed.profiles.map((p) => p.uid)).toEqual(['u_pune_near', 'u_pune_far', 'u_new_nogps']);

    // Strict Near Me (10 km) keeps only within 10 km
    const nearFeed = await handleGetDiscoveryFeed('u1', {
      nearMeOnly: true,
      maxDistanceKm: 10,
    });
    expect(nearFeed.profiles.map((p) => p.uid)).toEqual(['u_pune_near']);

    // customCity search finds Mumbai even from Pune with small maxDistanceKm
    const mumbaiFeed = await handleGetDiscoveryFeed('u1', {
      customCity: 'Mumbai',
      maxDistanceKm: 25,
    });
    expect(mumbaiFeed.profiles.map((p) => p.uid)).toEqual(['u_mumbai']);

    // Free users can also search by city/location (case-insensitive / partial match)
    mockDocMap.set('users/u1', {
      uid: 'u1',
      phoneNumber: '+919800000001',
      accountStatus: 'active',
      subscriptionStatus: 'free',
    });
    const freeCityFeed = await handleGetDiscoveryFeed('u1', {
      customCity: 'pun',
    });
    expect(freeCityFeed.profiles.map((p) => p.uid)).toEqual(['u_pune_near', 'u_pune_far']);
  });

  it('applies saved userPreferences (gender, age range, distance) in discovery when no manual overrides are sent', async () => {
    mockDocMap.set('users/u1', {
      uid: 'u1',
      phoneNumber: '+919800000001',
      accountStatus: 'active',
      subscriptionStatus: 'free',
    });
    mockDocMap.set('userPreferences/u1', {
      userId: 'u1',
      interestedIn: ['woman'],
      minAge: 21,
      maxAge: 25,
      maxDistanceKm: 20,
      showMeInDiscovery: true,
    });
    mockDocMap.set('userLocations/u1', { uid: 'u1', lat: 18.5204, lng: 73.8567, city: 'Pune' });
    mockDocMap.set('userLocations/u_match_woman', { uid: 'u_match_woman', lat: 18.53, lng: 73.86, city: 'Pune' });
    mockDocMap.set('userLocations/u_too_old', { uid: 'u_too_old', lat: 18.53, lng: 73.86, city: 'Pune' });
    mockDocMap.set('userLocations/u_man', { uid: 'u_man', lat: 18.53, lng: 73.86, city: 'Pune' });
    mockDocMap.set('userLocations/u_too_far', { uid: 'u_too_far', lat: 18.85, lng: 74.15, city: 'Pune' });

    const baseCollection = mockCollection.getMockImplementation()!;
    mockCollection.mockImplementation((name: string) => {
      if (name === 'users') {
        return {
          doc: (id = `auto_${name}_1`) => ({
            id,
            path: `users/${id}`,
            get: vi.fn(async () => {
              const data = mockDocMap.get(`users/${id}`);
              return { id, exists: Boolean(data), data: () => data ?? undefined };
            }),
            set: vi.fn(async () => undefined),
            update: vi.fn(async () => undefined),
          }),
          where: () => ({
            limit: () => ({
              get: async () => ({
                empty: false,
                docs: [
                  {
                    id: 'u_match_woman',
                    data: () => ({
                      uid: 'u_match_woman',
                      displayName: 'Ananya',
                      gender: 'woman',
                      age: 23,
                      registrationCompleted: true,
                      photos: [{ id: 'p1', url: 'https://example.com/a.jpg', order: 0 }],
                      location: { city: 'Pune', country: 'India' },
                    }),
                  },
                  {
                    id: 'u_too_old',
                    data: () => ({
                      uid: 'u_too_old',
                      displayName: 'Kavya',
                      gender: 'woman',
                      age: 30,
                      registrationCompleted: true,
                      photos: [{ id: 'p1', url: 'https://example.com/b.jpg', order: 0 }],
                      location: { city: 'Pune', country: 'India' },
                    }),
                  },
                  {
                    id: 'u_man',
                    data: () => ({
                      uid: 'u_man',
                      displayName: 'Rohan',
                      gender: 'man',
                      age: 23,
                      registrationCompleted: true,
                      photos: [{ id: 'p1', url: 'https://example.com/c.jpg', order: 0 }],
                      location: { city: 'Pune', country: 'India' },
                    }),
                  },
                  {
                    id: 'u_too_far',
                    data: () => ({
                      uid: 'u_too_far',
                      displayName: 'Neha',
                      gender: 'woman',
                      age: 24,
                      registrationCompleted: true,
                      photos: [{ id: 'p1', url: 'https://example.com/d.jpg', order: 0 }],
                      location: { city: 'Pune', country: 'India' },
                    }),
                  },
                ],
              }),
            }),
          }),
        };
      }
      return baseCollection(name);
    });

    const feed = await handleGetDiscoveryFeed('u1', { nearMeOnly: false });
    expect(feed.appliedPreferences).toEqual({
      interestedIn: ['woman'],
      minAge: 21,
      maxAge: 25,
      maxDistanceKm: 20,
    });
    expect(feed.profiles.map((p) => p.uid)).toEqual(['u_match_woman']);
  });

  it('supports admin warn, suspend, ban, activate (including default reasons) and super_admin delete user cleanup', async () => {
    mockDocMap.set('adminUsers/mod-1', { uid: 'mod-1', role: 'moderator', isActive: true });
    mockDocMap.set('adminUsers/super-1', { uid: 'super-1', role: 'super_admin', isActive: true });
    mockDocMap.set('users/u-mod-target', {
      uid: 'u-mod-target',
      phoneNumber: '+919876543210',
      accountStatus: 'active',
    });

    const warnRes = await handleAdminUpdateUserStatus('mod-1', { admin: true }, {
      targetUid: 'u-mod-target',
      action: 'warn',
    });
    expect(warnRes.accountStatus).toBe('active');

    const suspendRes = await handleAdminUpdateUserStatus('mod-1', { admin: true }, {
      targetUid: 'u-mod-target',
      action: 'suspend',
    });
    expect(suspendRes.accountStatus).toBe('suspended');

    const banRes = await handleAdminUpdateUserStatus('super-1', { admin: true }, {
      targetUid: 'u-mod-target',
      action: 'ban',
      reason: 'Severe violation',
    });
    expect(banRes.accountStatus).toBe('banned');

    const activateRes = await handleAdminUpdateUserStatus('mod-1', { admin: true }, {
      targetUid: 'u-mod-target',
      action: 'activate',
    });
    expect(activateRes.accountStatus).toBe('active');
    expect(mockBatchUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'u-mod-target' }),
      expect.objectContaining({
        accountStatus: 'active',
        moderationReason: null,
        waitlistStatus: 'active',
      })
    );

    // Moderator cannot permanently delete users; only Super Admin can
    await expect(
      handleAdminDeleteUser('mod-1', { admin: true }, { targetUid: 'u-mod-target' })
    ).rejects.toThrow(/not authorized/i);

    const delRes = await handleAdminDeleteUser('super-1', { admin: true }, {
      targetUid: 'u-mod-target',
      reason: 'Confirmed abuse',
    });
    expect(delRes).toEqual({ deleted: true, uid: 'u-mod-target' });
    expect(mockAuthDeleteUser).toHaveBeenCalledWith('u-mod-target');
    expect(mockStorageDeleteFiles).toHaveBeenCalledTimes(2);
  });

  it('aggregates daily user counts by date and returns users for past selected dates', async () => {
    mockDocMap.set('adminUsers/super-1', { uid: 'super-1', role: 'super_admin', isActive: true });
    const baseCollection = mockCollection.getMockImplementation()!;
    const dec20 = new Date('2026-12-20T10:15:00.000Z');
    const dec21 = new Date('2026-12-21T11:30:00.000Z');

    mockCollection.mockImplementation((name: string) => {
      if (name === 'users') {
        return {
          ...baseCollection(name),
          get: async () => ({
            size: 3,
            docs: [
              {
                id: 'u_dec20_a',
                data: () => ({
                  displayName: 'Aditi',
                  gender: 'woman',
                  accountStatus: 'active',
                  subscriptionStatus: 'free',
                  createdAt: { toDate: () => dec20 },
                }),
              },
              {
                id: 'u_dec20_b',
                data: () => ({
                  displayName: 'Rohan',
                  gender: 'man',
                  accountStatus: 'active',
                  subscriptionStatus: 'gold',
                  createdAt: { toDate: () => dec20 },
                }),
              },
              {
                id: 'u_dec21_a',
                data: () => ({
                  displayName: 'Meera',
                  gender: 'woman',
                  accountStatus: 'active',
                  subscriptionStatus: 'free',
                  createdAt: { toDate: () => dec21 },
                }),
              },
            ],
          }),
        };
      }
      return baseCollection(name);
    });

    const analytics = await handleGetAdminDashboardAnalytics('super-1', { admin: true }, {
      date: '2026-12-20',
      timezoneOffsetMinutes: 330,
    });
    expect(analytics.selectedDate).toBe('2026-12-20');
    expect(analytics.selectedDateUsersCount).toBe(2);
    expect(analytics.selectedDateUsers.map((u) => u.uid)).toEqual(['u_dec20_a', 'u_dec20_b']);
    expect(analytics.dailyUserCounts).toEqual(
      expect.arrayContaining([
        { date: '2026-12-20', count: 2 },
        { date: '2026-12-21', count: 1 },
      ])
    );
  });
});

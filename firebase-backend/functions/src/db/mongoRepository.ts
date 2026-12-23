import * as crypto from 'node:crypto';
import { getMongoDb } from '../config/mongo';

export interface SelfieVerificationMongoRecord {
  verificationId: string;
  storagePath: string;
  url: string | null;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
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
  capturedAt: string | Date;
}

export interface UserMongoSchema {
  uid: string;
  userCode: string;
  fullName: string;
  firstName: string;
  displayName: string;
  dobIso: string;
  age: number | null;
  gender: string;
  phoneNumber: string;
  email: string | null;
  bio: string;
  jobTitle: string;
  education: string;
  heightCm: number | null;
  interests: string[];
  hobbies: string[];
  lifestyle: Record<string, unknown>;
  location: {
    city: string;
    country: string;
    exactLat?: number;
    exactLng?: number;
  };
  photos: Array<Record<string, unknown>>;
  profileCompletion: number;
  preferences: {
    interestedIn: string[];
    minAge: number;
    maxAge: number;
    maxDistanceKm: number;
    showMeInDiscovery: boolean;
  };
  blockedPhoneNumbers: string[];
  isVerified: boolean;
  verificationStatus: string;
  verificationRejectionReason: string | null;
  selfieVerification: SelfieVerificationMongoRecord | null;
  subscriptionStatus: string;
  subscriptionExpiresAt: Date | null;
  latestOrderId: string | null;
  orderIds: string[];
  accountStatus: string;
  waitlistStatus: string;
  safetyScreeningStatus: string;
  safetyRiskLevel: string;
  registrationCompleted: boolean;
  onboardingCompleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderMongoSchema {
  orderId: string;
  subscriptionId: string;
  eventId: string;
  uid: string;
  userCode?: string;
  userName?: string;
  userPhone?: string;
  planId: string;
  tier: string;
  provider: string;
  externalTransactionId: string;
  amountCents: number;
  currency: string;
  status: string;
  autoRenew: boolean;
  verified: boolean;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  createdAt: Date;
  updatedAt: Date;
}

export function generateUserCode(uid: string): string {
  const hash = crypto.createHash('sha1').update(uid).digest('hex').slice(0, 8).toUpperCase();
  return `USR-${hash}`;
}

export function generateOrderId(seed?: string): string {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const suffix = seed
    ? crypto.createHash('sha256').update(seed).digest('hex').slice(0, 8).toUpperCase()
    : crypto.randomBytes(4).toString('hex').toUpperCase();
  return `ORD-${y}${m}${day}-${suffix}`;
}

async function safeMongoSync(operationName: string, runner: () => Promise<void>): Promise<void> {
  if (process.env.VITEST || process.env.DISABLE_MONGO_SYNC === 'true') {
    return;
  }
  const task = runner().catch((err) => {
    console.warn(`[MongoDB Sync] ${operationName} skipped:`, err instanceof Error ? err.message : err);
  });
  if (process.env.WAIT_FOR_MONGO_SYNC === 'true') {
    await task;
    return;
  }
  // Wait briefly (up to 350ms) so fast local Mongo writes finish inline without stalling API responses.
  await Promise.race([
    task,
    new Promise<void>((resolve) => {
      setTimeout(resolve, 350);
    }),
  ]);
}

export async function syncUserRegistrationToMongo(input: {
  uid: string;
  fullName?: string;
  firstName: string;
  displayName: string;
  dobIso: string;
  age: number;
  gender: string;
  phoneNumber: string;
  email: string | null;
  waitlistStatus: string;
}): Promise<void> {
  await safeMongoSync('syncUserRegistrationToMongo', async () => {
    const db = await getMongoDb();
    const now = new Date();
    const fullName = input.fullName || input.displayName || input.firstName;
    await db.collection<UserMongoSchema>('users').updateOne(
      { uid: input.uid },
      {
        $set: {
          uid: input.uid,
          userCode: generateUserCode(input.uid),
          fullName,
          firstName: input.firstName,
          displayName: input.displayName,
          dobIso: input.dobIso,
          age: input.age,
          gender: input.gender,
          phoneNumber: input.phoneNumber,
          email: input.email,
          waitlistStatus: input.waitlistStatus,
          accountStatus: 'active',
          registrationCompleted: true,
          updatedAt: now,
        },
        $setOnInsert: {
          bio: '',
          jobTitle: '',
          education: '',
          heightCm: null,
          interests: [],
          hobbies: [],
          lifestyle: {},
          location: { city: '', country: '' },
          photos: [],
          profileCompletion: 0,
          preferences: {
            interestedIn: ['woman', 'man'],
            minAge: 18,
            maxAge: 35,
            maxDistanceKm: 15,
            showMeInDiscovery: true,
          },
          blockedPhoneNumbers: [],
          isVerified: false,
          verificationStatus: 'unsubmitted',
          verificationRejectionReason: null,
          selfieVerification: null,
          subscriptionStatus: 'free',
          subscriptionExpiresAt: null,
          latestOrderId: null,
          orderIds: [],
          safetyScreeningStatus: 'normal',
          safetyRiskLevel: 'normal',
          onboardingCompleted: false,
          createdAt: now,
        },
      },
      { upsert: true }
    );
  });
}

export async function syncUserFieldsToMongo(
  uid: string,
  fields: Record<string, unknown>
): Promise<void> {
  await safeMongoSync('syncUserFieldsToMongo', async () => {
    const db = await getMongoDb();
    const now = new Date();
    await db.collection('users').updateOne(
      { uid },
      {
        $set: {
          uid,
          userCode: generateUserCode(uid),
          ...fields,
          updatedAt: now,
        },
        $setOnInsert: {
          createdAt: now,
        },
      },
      { upsert: true }
    );
  });
}

export async function syncOrderAndSubscriptionToMongo(input: OrderMongoSchema): Promise<void> {
  await safeMongoSync('syncOrderAndSubscriptionToMongo', async () => {
    const db = await getMongoDb();
    const userCode = input.userCode || generateUserCode(input.uid);
    await db.collection<OrderMongoSchema>('orders').updateOne(
      { orderId: input.orderId },
      { $set: { ...input, userCode } },
      { upsert: true }
    );
    await db.collection<UserMongoSchema>('users').updateOne(
      { uid: input.uid },
      {
        $set: {
          uid: input.uid,
          userCode,
          subscriptionStatus:
            input.status === 'active' || input.status === 'canceled' ? input.tier : 'free',
          subscriptionExpiresAt: input.currentPeriodEnd,
          latestOrderId: input.orderId,
          updatedAt: new Date(),
        },
        $addToSet: {
          orderIds: input.orderId,
        },
        $setOnInsert: {
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );
  });
}

export async function syncAdminLogToMongo(input: {
  logId: string;
  adminId: string;
  action: string;
  targetCollection: string;
  targetId: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await safeMongoSync('syncAdminLogToMongo', async () => {
    const db = await getMongoDb();
    await db.collection('adminLogs').updateOne(
      { logId: input.logId },
      {
        $set: {
          logId: input.logId,
          adminId: input.adminId,
          action: input.action,
          targetCollection: input.targetCollection,
          targetId: input.targetId,
          metadata: input.metadata ?? {},
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );
  });
}

export async function syncNotificationCampaignToMongo(input: {
  campaignId: string;
  sentBy: string;
  targetType: string;
  targetUserId: string | null;
  title: string;
  body: string;
  recipientCount: number;
  pushDeliveredCount: number;
  status: string;
}): Promise<void> {
  await safeMongoSync('syncNotificationCampaignToMongo', async () => {
    const db = await getMongoDb();
    await db.collection('notificationCampaigns').updateOne(
      { campaignId: input.campaignId },
      {
        $set: {
          ...input,
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );
  });
}

export async function syncSwipeToMongo(input: {
  swipeId: string;
  swiperId: string;
  targetUserId: string;
  action: string;
}): Promise<void> {
  await safeMongoSync('syncSwipeToMongo', async () => {
    const db = await getMongoDb();
    await db.collection('swipes').updateOne(
      { swipeId: input.swipeId },
      {
        $set: {
          ...input,
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );
  });
}

export async function syncMatchToMongo(input: {
  matchId: string;
  participantIds: string[];
  status: string;
  lastMessageText?: string;
}): Promise<void> {
  await safeMongoSync('syncMatchToMongo', async () => {
    const db = await getMongoDb();
    const now = new Date();
    await db.collection('matches').updateOne(
      { matchId: input.matchId },
      {
        $set: {
          matchId: input.matchId,
          participantIds: input.participantIds,
          status: input.status,
          ...(input.lastMessageText !== undefined
            ? { lastMessageText: input.lastMessageText, lastMessageAt: now }
            : {}),
          updatedAt: now,
        },
        $setOnInsert: {
          createdAt: now,
        },
      },
      { upsert: true }
    );
  });
}

export async function syncMessageToMongo(input: {
  messageId: string;
  matchId: string;
  participantIds: string[];
  senderId: string;
  type: string;
  body: string;
}): Promise<void> {
  await safeMongoSync('syncMessageToMongo', async () => {
    const db = await getMongoDb();
    const now = new Date();
    await db.collection('messages').insertOne({
      ...input,
      readBy: [input.senderId],
      createdAt: now,
    });
    await db.collection('matches').updateOne(
      { matchId: input.matchId },
      {
        $set: {
          lastMessageText: input.body.slice(0, 140),
          lastMessageAt: now,
          updatedAt: now,
        },
      }
    );
  });
}

export async function syncVerificationToMongo(input: {
  verificationId: string;
  uid: string;
  userDisplayName: string;
  type: string;
  mediaKind?: string;
  durationSeconds?: number | null;
  storagePath: string;
  videoStoragePath?: string | null;
  url?: string | null;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
  thumbnailStoragePath?: string | null;
  videoExpiresAt?: string | null;
  videoExpiresAtMs?: number | null;
  videoDeletedAt?: string | null;
  contentType: string;
  sizeBytes: number;
  faceDetected?: boolean;
  detectedGender?: string | null;
  confidence?: number;
  realScore?: number;
  liveScore?: number;
  livenessPassed?: boolean;
  detectorEngine?: string;
  status: string;
  reviewedBy?: string | null;
  rejectionReason?: string | null;
}): Promise<void> {
  await safeMongoSync('syncVerificationToMongo', async () => {
    const db = await getMongoDb();
    const now = new Date();
    await db.collection('verifications').updateOne(
      { verificationId: input.verificationId },
      {
        $set: {
          ...input,
          updatedAt: now,
        },
        $setOnInsert: {
          createdAt: now,
        },
      },
      { upsert: true }
    );
  });
}

export async function syncReportToMongo(input: {
  reportId: string;
  reporterId: string;
  reportedUserId: string;
  category: string;
  details: string;
  matchId?: string | null;
  status: string;
  resolutionAction?: string | null;
  reviewedBy?: string | null;
}): Promise<void> {
  await safeMongoSync('syncReportToMongo', async () => {
    const db = await getMongoDb();
    const now = new Date();
    await db.collection('reports').updateOne(
      { reportId: input.reportId },
      {
        $set: {
          ...input,
          updatedAt: now,
        },
        $setOnInsert: {
          createdAt: now,
        },
      },
      { upsert: true }
    );
  });
}

export async function syncBlockToMongo(input: {
  blockId: string;
  blockerId: string;
  blockedUserId: string;
  reason?: string;
  removed?: boolean;
}): Promise<void> {
  await safeMongoSync('syncBlockToMongo', async () => {
    const db = await getMongoDb();
    if (input.removed) {
      await db.collection('blocks').deleteOne({ blockId: input.blockId });
      return;
    }
    await db.collection('blocks').updateOne(
      { blockId: input.blockId },
      {
        $set: {
          blockId: input.blockId,
          blockerId: input.blockerId,
          blockedUserId: input.blockedUserId,
          reason: input.reason ?? 'User blocked',
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );
  });
}

export async function syncBanAppealToMongo(input: {
  appealId: string;
  uid: string;
  accountStatusAtAppeal: string;
  appealReason: string;
  requestRefund: boolean;
  status: string;
  moderatorNotes?: string | null;
  reviewedBy?: string | null;
}): Promise<void> {
  await safeMongoSync('syncBanAppealToMongo', async () => {
    const db = await getMongoDb();
    const now = new Date();
    await db.collection('banAppeals').updateOne(
      { appealId: input.appealId },
      {
        $set: {
          ...input,
          updatedAt: now,
        },
        $setOnInsert: {
          createdAt: now,
        },
      },
      { upsert: true }
    );
  });
}

export async function syncAccountDeletionToMongo(input: {
  uid: string;
  initiatedBy: string;
  reason: string;
  logId: string;
}): Promise<void> {
  await safeMongoSync('syncAccountDeletionToMongo', async () => {
    const db = await getMongoDb();
    const now = new Date();
    await Promise.all([
      db.collection('users').deleteOne({ uid: input.uid }),
      db.collection('verifications').deleteMany({ userId: input.uid }),
      db.collection('swipes').deleteMany({
        $or: [{ swiperId: input.uid }, { targetUserId: input.uid }],
      }),
      db.collection('matches').deleteMany({ participantIds: input.uid }),
      db.collection('messages').deleteMany({ senderId: input.uid }),
      db.collection('blocks').deleteMany({
        $or: [{ blockerId: input.uid }, { blockedUserId: input.uid }],
      }),
      db.collection('notifications').deleteMany({ userId: input.uid }),
      db.collection('banAppeals').deleteMany({ uid: input.uid }),
      db.collection('deletionRequests').updateOne(
        { uid: input.uid },
        {
          $set: {
            uid: input.uid,
            status: 'completed',
            initiatedBy: input.initiatedBy,
            reason: input.reason,
            completedAt: now,
          },
        },
        { upsert: true }
      ),
      db.collection('adminLogs').updateOne(
        { logId: input.logId },
        {
          $set: {
            logId: input.logId,
            adminId: input.initiatedBy,
            action: 'account.deleted',
            targetCollection: 'users',
            targetId: input.uid,
            metadata: { reason: input.reason },
            createdAt: now,
          },
        },
        { upsert: true }
      ),
    ]);
  });
}

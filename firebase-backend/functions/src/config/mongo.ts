import { MongoClient, type Db } from 'mongodb';

export interface MongoConfig {
  env: 'local' | 'live';
  uri: string;
  dbName: string;
}

export function resolveMongoConfig(): MongoConfig {
  const isLive =
    process.env.MONGODB_ENV?.trim().toLowerCase() === 'live' ||
    process.env.APP_ENVIRONMENT?.trim().toLowerCase() === 'production';

  if (isLive) {
    return {
      env: 'live',
      uri:
        process.env.MONGODB_LIVE_URI?.trim() ||
        process.env.MONGODB_URI?.trim() ||
        'mongodb://127.0.0.1:27017',
      dbName: process.env.MONGODB_LIVE_DB?.trim() || 'eternaldb',
    };
  }

  return {
    env: 'local',
    uri:
      process.env.MONGODB_LOCAL_URI?.trim() ||
      process.env.MONGODB_URI?.trim() ||
      'mongodb://127.0.0.1:27017',
    dbName: process.env.MONGODB_LOCAL_DB?.trim() || 'eternal',
  };
}

let clientPromise: Promise<MongoClient> | null = null;
let schemasInitialized = false;

async function createIndexSafe(
  db: Db,
  collectionName: string,
  spec: Record<string, 1 | -1>,
  options?: { unique?: boolean; sparse?: boolean }
) {
  try {
    await db.collection(collectionName).createIndex(spec, options);
  } catch (err) {
    console.warn(`[MongoDB] Index creation notice on ${collectionName}:`, err);
  }
}

export async function ensureMongoSchemasAndIndexes(db: Db): Promise<void> {
  if (schemasInitialized) {
    return;
  }
  schemasInitialized = true;

  // Run schema/index verification asynchronously so cold request workers never block user actions.
  void (async () => {
    const requiredCollections = [
      'users',
      'orders',
      'swipes',
      'matches',
      'messages',
      'verifications',
      'reports',
      'blocks',
      'banAppeals',
      'deletionRequests',
      'adminLogs',
      'notificationCampaigns',
    ];

    const existing = await db.listCollections({}, { nameOnly: true }).toArray();
    const existingSet = new Set(existing.map((c) => c.name));

    for (const col of requiredCollections) {
      if (!existingSet.has(col)) {
        await db.createCollection(col).catch(() => undefined);
      }
    }

    // Ensure phoneNumber index is non-unique in Mongo mirror so stale emulator UIDs never block user sync
    try {
      const userIndexes = await db.collection('users').indexes();
      const phoneIdx = userIndexes.find((idx) => idx.name === 'phoneNumber_1');
      if (phoneIdx && phoneIdx.unique) {
        await db.collection('users').dropIndex('phoneNumber_1').catch(() => undefined);
      }
    } catch {
      // Collection may not exist yet
    }

    await Promise.all([
      createIndexSafe(db, 'users', { uid: 1 }, { unique: true }),
      createIndexSafe(db, 'users', { userCode: 1 }, { unique: true, sparse: true }),
      createIndexSafe(db, 'users', { phoneNumber: 1 }),
      createIndexSafe(db, 'users', { accountStatus: 1 }),
      createIndexSafe(db, 'users', { subscriptionStatus: 1 }),
      createIndexSafe(db, 'users', { latestOrderId: 1 }, { sparse: true }),
      createIndexSafe(db, 'users', { orderIds: 1 }, { sparse: true }),
      createIndexSafe(db, 'users', { 'location.city': 1 }),
      createIndexSafe(db, 'users', { createdAt: -1 }),

      createIndexSafe(db, 'orders', { orderId: 1 }, { unique: true }),
      createIndexSafe(db, 'orders', { uid: 1, createdAt: -1 }),
      createIndexSafe(db, 'orders', { userCode: 1 }, { sparse: true }),
      createIndexSafe(db, 'orders', { subscriptionId: 1 }),
      createIndexSafe(db, 'orders', { eventId: 1 }, { unique: true, sparse: true }),
      createIndexSafe(db, 'orders', { status: 1 }),
      createIndexSafe(db, 'orders', { createdAt: -1 }),

      createIndexSafe(db, 'swipes', { swipeId: 1 }, { unique: true }),
      createIndexSafe(db, 'swipes', { swiperId: 1, targetUserId: 1 }, { unique: true }),

      createIndexSafe(db, 'matches', { matchId: 1 }, { unique: true }),
      createIndexSafe(db, 'matches', { participantIds: 1 }),

      createIndexSafe(db, 'messages', { messageId: 1 }, { unique: true }),
      createIndexSafe(db, 'messages', { matchId: 1, createdAt: 1 }),

      createIndexSafe(db, 'verifications', { verificationId: 1 }, { unique: true }),
      createIndexSafe(db, 'verifications', { uid: 1, status: 1 }),

      createIndexSafe(db, 'reports', { reportId: 1 }, { unique: true }),
      createIndexSafe(db, 'reports', { reportedUserId: 1, status: 1 }),

      createIndexSafe(db, 'blocks', { blockId: 1 }, { unique: true }),
      createIndexSafe(db, 'blocks', { blockerId: 1, blockedUserId: 1 }),

      createIndexSafe(db, 'banAppeals', { appealId: 1 }, { unique: true }),
      createIndexSafe(db, 'banAppeals', { uid: 1, status: 1 }),

      createIndexSafe(db, 'deletionRequests', { uid: 1 }),
      createIndexSafe(db, 'adminLogs', { logId: 1 }, { unique: true }),
      createIndexSafe(db, 'notificationCampaigns', { campaignId: 1 }, { unique: true }),
    ]);
  })().catch(() => {
    schemasInitialized = false;
  });
}

export async function getMongoDb(): Promise<Db> {
  const cfg = resolveMongoConfig();
  if (!clientPromise) {
    const client = new MongoClient(cfg.uri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
    });
    clientPromise = client.connect().catch((err) => {
      clientPromise = null;
      throw err;
    });
  }

  const client = await clientPromise;
  const db = client.db(cfg.dbName);
  await ensureMongoSchemasAndIndexes(db);
  return db;
}

export async function getMongoHealth(): Promise<{
  env: 'local' | 'live';
  dbName: string;
  connected: boolean;
}> {
  const cfg = resolveMongoConfig();
  try {
    const db = await getMongoDb();
    await db.command({ ping: 1 });
    return { env: cfg.env, dbName: cfg.dbName, connected: true };
  } catch {
    return { env: cfg.env, dbName: cfg.dbName, connected: false };
  }
}

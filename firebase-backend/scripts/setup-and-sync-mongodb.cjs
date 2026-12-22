const fs = require('node:fs');
const path = require('node:path');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(__dirname, '..', 'functions', '.env'));
loadEnvFile(path.join(__dirname, '..', '.env'));

const { initializeApp, getApps } = require(
  require.resolve('firebase-admin/app', { paths: [path.join(__dirname, '..', 'functions')] })
);
const { getFirestore } = require(
  require.resolve('firebase-admin/firestore', { paths: [path.join(__dirname, '..', 'functions')] })
);

const { getMongoDb, resolveMongoConfig } = require('../functions/lib/config/mongo');
const {
  generateOrderId,
  generateUserCode,
} = require('../functions/lib/db/mongoRepository');

function toDate(value, fallback = new Date()) {
  if (value && typeof value.toDate === 'function') {
    return value.toDate();
  }
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return fallback;
}

async function main() {
  const cfg = resolveMongoConfig();
  console.log(`[MongoDB Setup] Connecting (${cfg.env}) -> ${cfg.uri} | DB: ${cfg.dbName}`);
  const mongoDb = await getMongoDb();
  try {
    const userIndexes = await mongoDb.collection('users').indexes();
    const phoneIdx = userIndexes.find((idx) => idx.name === 'phoneNumber_1');
    if (phoneIdx && phoneIdx.unique) {
      await mongoDb.collection('users').dropIndex('phoneNumber_1').catch(() => undefined);
      await mongoDb.collection('users').createIndex({ phoneNumber: 1 }).catch(() => undefined);
    }
  } catch {
    // Ignore if users collection has no indexes yet
  }

  if (process.env.USE_FIREBASE_EMULATOR !== 'false' && !process.env.FIRESTORE_EMULATOR_HOST) {
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || 'demo-eternal-week1';
  if (getApps().length === 0) {
    initializeApp({ projectId });
  }
  const firestore = getFirestore();

  try {
    const [
      usersSnap,
      prefsSnap,
      locsSnap,
      ordersSnap,
      subsSnap,
      paymentsSnap,
      swipesSnap,
      matchesSnap,
      messagesSnap,
      verifsSnap,
      reportsSnap,
      blocksSnap,
      appealsSnap,
      logsSnap,
      campaignsSnap,
    ] = await Promise.all([
      firestore.collection('users').get(),
      firestore.collection('userPreferences').get(),
      firestore.collection('userLocations').get(),
      firestore.collection('orders').get(),
      firestore.collection('subscriptions').get(),
      firestore.collection('paymentEvents').get(),
      firestore.collection('swipes').get(),
      firestore.collection('matches').get(),
      firestore.collection('messages').get(),
      firestore.collection('verifications').get(),
      firestore.collection('reports').get(),
      firestore.collection('blocks').get(),
      firestore.collection('banAppeals').get(),
      firestore.collection('adminLogs').get(),
      firestore.collection('notificationCampaigns').get(),
    ]);

    const prefMap = new Map(prefsSnap.docs.map((d) => [d.id, d.data()]));
    const locMap = new Map(locsSnap.docs.map((d) => [d.id, d.data()]));
    const orderIdsByUser = new Map();
    for (const oDoc of ordersSnap.docs) {
      const o = oDoc.data();
      const uid = String(o.userId || '');
      if (!uid) continue;
      const list = orderIdsByUser.get(uid) || [];
      list.push(String(o.orderId || oDoc.id));
      orderIdsByUser.set(uid, list);
    }

    for (const userDoc of usersSnap.docs) {
      const u = userDoc.data();
      const uid = userDoc.id;
      const pref = prefMap.get(uid) || {};
      const loc = locMap.get(uid) || {};
      const userOrderIds = Array.from(
        new Set([
          ...(Array.isArray(u.orderIds) ? u.orderIds : []),
          ...(orderIdsByUser.get(uid) || []),
          ...(typeof u.latestOrderId === 'string' && u.latestOrderId ? [u.latestOrderId] : []),
        ])
      );
      await mongoDb.collection('users').updateOne(
        { uid },
        {
          $set: {
            uid,
            userCode: typeof u.userCode === 'string' && u.userCode ? u.userCode : generateUserCode(uid),
            fullName: String(u.fullName || u.displayName || u.firstName || ''),
            firstName: String(u.firstName || ''),
            displayName: String(u.displayName || u.fullName || u.firstName || ''),
            dobIso: String(u.dobIso || ''),
            age: typeof u.age === 'number' ? u.age : null,
            gender: String(u.gender || ''),
            phoneNumber: String(u.phoneNumber || ''),
            email: typeof u.email === 'string' ? u.email : null,
            bio: String(u.bio || ''),
            jobTitle: String(u.jobTitle || ''),
            education: String(u.education || ''),
            heightCm: typeof u.heightCm === 'number' ? u.heightCm : null,
            interests: Array.isArray(u.interests) ? u.interests : [],
            hobbies: Array.isArray(u.hobbies) ? u.hobbies : [],
            lifestyle: u.lifestyle || {},
            location: {
              city: String(u.location?.city || loc.city || ''),
              country: String(u.location?.country || loc.country || ''),
              ...(typeof loc.lat === 'number' ? { exactLat: loc.lat } : {}),
              ...(typeof loc.lng === 'number' ? { exactLng: loc.lng } : {}),
            },
            photos: Array.isArray(u.photos) ? u.photos : [],
            profileCompletion: typeof u.profileCompletion === 'number' ? u.profileCompletion : 0,
            preferences: {
              interestedIn: Array.isArray(pref.interestedIn) ? pref.interestedIn : ['woman', 'man'],
              minAge: typeof pref.minAge === 'number' ? pref.minAge : 18,
              maxAge: typeof pref.maxAge === 'number' ? pref.maxAge : 35,
              maxDistanceKm: typeof pref.maxDistanceKm === 'number' ? pref.maxDistanceKm : 15,
              showMeInDiscovery: typeof pref.showMeInDiscovery === 'boolean' ? pref.showMeInDiscovery : true,
            },
            blockedPhoneNumbers: Array.isArray(u.blockedPhoneNumbers) ? u.blockedPhoneNumbers : [],
            isVerified: u.isVerified === true,
            verificationStatus: String(u.verificationStatus || 'unsubmitted'),
            verificationRejectionReason: u.verificationRejectionReason || null,
            selfieVerification: u.selfieVerification || null,
            subscriptionStatus: String(u.subscriptionStatus || 'free'),
            subscriptionExpiresAt: u.subscriptionExpiresAt ? toDate(u.subscriptionExpiresAt) : null,
            latestOrderId:
              typeof u.latestOrderId === 'string'
                ? u.latestOrderId
                : userOrderIds[userOrderIds.length - 1] || null,
            orderIds: userOrderIds,
            accountStatus: String(u.accountStatus || 'active'),
            waitlistStatus: String(u.waitlistStatus || 'active'),
            safetyScreeningStatus: String(u.safetyScreeningStatus || 'normal'),
            safetyRiskLevel: String(u.safetyRiskLevel || 'normal'),
            registrationCompleted: u.registrationCompleted === true,
            onboardingCompleted: u.onboardingCompleted === true,
            createdAt: toDate(u.createdAt),
            updatedAt: toDate(u.updatedAt),
          },
        },
        { upsert: true }
      );
    }

    const syncedOrderIds = new Set();
    for (const oDoc of ordersSnap.docs) {
      const o = oDoc.data();
      const orderId = String(o.orderId || oDoc.id);
      const uid = String(o.userId || '');
      syncedOrderIds.add(orderId);
      await mongoDb.collection('orders').updateOne(
        { orderId },
        {
          $set: {
            orderId,
            subscriptionId: String(o.subscriptionId || ''),
            eventId: String(o.eventId || ''),
            uid,
            userCode: typeof o.userCode === 'string' && o.userCode ? o.userCode : generateUserCode(uid),
            userName: String(o.userName || ''),
            userPhone: String(o.userPhone || ''),
            planId: String(o.planId || ''),
            tier: String(o.tier || 'plus'),
            provider: String(o.provider || 'google_play'),
            externalTransactionId: String(o.externalTransactionId || ''),
            amountCents: Number(o.amountCents || 0),
            currency: String(o.currency || 'USD'),
            status: String(o.status || 'active'),
            autoRenew: Boolean(o.autoRenew),
            verified: o.verified === true,
            currentPeriodStart: toDate(o.currentPeriodStart || o.createdAt),
            currentPeriodEnd: toDate(o.currentPeriodEnd || o.createdAt),
            createdAt: toDate(o.createdAt),
            updatedAt: toDate(o.updatedAt || o.createdAt),
          },
        },
        { upsert: true }
      );
    }

    const subByUser = new Map(subsSnap.docs.map((d) => [d.data().userId, { id: d.id, ...d.data() }]));
    for (const payDoc of paymentsSnap.docs) {
      const p = payDoc.data();
      const sub = subByUser.get(p.userId) || {};
      const orderId = typeof p.orderId === 'string' ? p.orderId : generateOrderId(payDoc.id);
      if (syncedOrderIds.has(orderId)) continue;
      const uid = String(p.userId || '');
      await mongoDb.collection('orders').updateOne(
        { orderId },
        {
          $set: {
            orderId,
            subscriptionId: String(sub.subscriptionId || `${p.provider || 'store'}_${payDoc.id}`),
            eventId: payDoc.id,
            uid,
            userCode: generateUserCode(uid),
            planId: String(p.planId || ''),
            tier: String(sub.tier || 'plus'),
            provider: String(p.provider || 'google_play'),
            externalTransactionId: String(sub.externalTransactionId || payDoc.id),
            amountCents: Number(p.amountCents || 0),
            currency: 'USD',
            status: String(p.status || 'active'),
            autoRenew: Boolean(sub.autoRenew),
            verified: p.verified === true,
            currentPeriodStart: toDate(sub.currentPeriodStart || p.createdAt),
            currentPeriodEnd: toDate(sub.currentPeriodEnd || p.createdAt),
            createdAt: toDate(p.createdAt),
            updatedAt: toDate(sub.updatedAt || p.createdAt),
          },
        },
        { upsert: true }
      );
    }

    for (const sDoc of swipesSnap.docs) {
      const s = sDoc.data();
      await mongoDb.collection('swipes').updateOne(
        { swipeId: sDoc.id },
        {
          $set: {
            swipeId: sDoc.id,
            swiperId: String(s.swiperId || ''),
            targetUserId: String(s.targetUserId || ''),
            action: String(s.action || 'like'),
            createdAt: toDate(s.createdAt),
          },
        },
        { upsert: true }
      );
    }

    for (const mDoc of matchesSnap.docs) {
      const m = mDoc.data();
      await mongoDb.collection('matches').updateOne(
        { matchId: mDoc.id },
        {
          $set: {
            matchId: mDoc.id,
            participantIds: Array.isArray(m.participantIds) ? m.participantIds : [],
            status: String(m.status || 'active'),
            lastMessageText: m.lastMessageText || null,
            lastMessageAt: m.lastMessageAt ? toDate(m.lastMessageAt) : null,
            createdAt: toDate(m.createdAt),
            updatedAt: toDate(m.updatedAt),
          },
        },
        { upsert: true }
      );
    }

    for (const msgDoc of messagesSnap.docs) {
      const msg = msgDoc.data();
      await mongoDb.collection('messages').updateOne(
        { messageId: msgDoc.id },
        {
          $set: {
            messageId: msgDoc.id,
            matchId: String(msg.matchId || ''),
            participantIds: Array.isArray(msg.participantIds) ? msg.participantIds : [],
            senderId: String(msg.senderId || ''),
            type: String(msg.type || 'text'),
            body: String(msg.body || ''),
            readBy: Array.isArray(msg.readBy) ? msg.readBy : [],
            createdAt: toDate(msg.createdAt),
          },
        },
        { upsert: true }
      );
    }

    for (const vDoc of verifsSnap.docs) {
      const v = vDoc.data();
      await mongoDb.collection('verifications').updateOne(
        { verificationId: vDoc.id },
        {
          $set: {
            verificationId: vDoc.id,
            uid: String(v.userId || ''),
            userDisplayName: String(v.userDisplayName || ''),
            type: String(v.type || 'selfie_pose'),
            mediaKind: typeof v.mediaKind === 'string' ? v.mediaKind : 'image',
            durationSeconds: typeof v.durationSeconds === 'number' ? v.durationSeconds : null,
            storagePath: String(v.storagePath || ''),
            url: typeof v.url === 'string' ? v.url : null,
            videoUrl: typeof v.videoUrl === 'string' ? v.videoUrl : null,
            thumbnailUrl: typeof v.thumbnailUrl === 'string' ? v.thumbnailUrl : null,
            contentType: String(v.contentType || 'image/jpeg'),
            sizeBytes: Number(v.sizeBytes || 0),
            faceDetected: v.faceDetected === true,
            detectedGender: typeof v.detectedGender === 'string' ? v.detectedGender : null,
            confidence: typeof v.confidence === 'number' ? v.confidence : 0,
            realScore: typeof v.realScore === 'number' ? v.realScore : 0,
            liveScore: typeof v.liveScore === 'number' ? v.liveScore : 0,
            livenessPassed: v.livenessPassed === true,
            detectorEngine: typeof v.detectorEngine === 'string' ? v.detectorEngine : 'selfie_upload',
            status: String(v.status || 'pending'),
            reviewedBy: v.reviewedBy || null,
            rejectionReason: v.rejectionReason || null,
            createdAt: toDate(v.submittedAt),
            updatedAt: toDate(v.reviewedAt || v.submittedAt),
          },
        },
        { upsert: true }
      );
    }

    for (const rDoc of reportsSnap.docs) {
      const r = rDoc.data();
      await mongoDb.collection('reports').updateOne(
        { reportId: rDoc.id },
        {
          $set: {
            reportId: rDoc.id,
            reporterId: String(r.reporterId || ''),
            reportedUserId: String(r.reportedUserId || ''),
            category: String(r.category || 'other'),
            details: String(r.details || ''),
            matchId: r.matchId || null,
            status: String(r.status || 'pending'),
            resolutionAction: r.resolutionAction || null,
            reviewedBy: r.reviewedBy || null,
            createdAt: toDate(r.createdAt),
            updatedAt: toDate(r.updatedAt),
          },
        },
        { upsert: true }
      );
    }

    for (const bDoc of blocksSnap.docs) {
      const b = bDoc.data();
      await mongoDb.collection('blocks').updateOne(
        { blockId: bDoc.id },
        {
          $set: {
            blockId: bDoc.id,
            blockerId: String(b.blockerId || ''),
            blockedUserId: String(b.blockedUserId || ''),
            reason: String(b.reason || 'User blocked'),
            createdAt: toDate(b.createdAt),
          },
        },
        { upsert: true }
      );
    }

    for (const aDoc of appealsSnap.docs) {
      const a = aDoc.data();
      await mongoDb.collection('banAppeals').updateOne(
        { appealId: aDoc.id },
        {
          $set: {
            appealId: aDoc.id,
            uid: String(a.userId || ''),
            accountStatusAtAppeal: String(a.accountStatusAtAppeal || ''),
            appealReason: String(a.appealReason || ''),
            requestRefund: Boolean(a.requestRefund),
            status: String(a.status || 'pending'),
            moderatorNotes: a.moderatorNotes || null,
            reviewedBy: a.reviewedBy || null,
            createdAt: toDate(a.createdAt),
            updatedAt: toDate(a.updatedAt),
          },
        },
        { upsert: true }
      );
    }

    for (const lDoc of logsSnap.docs) {
      const l = lDoc.data();
      await mongoDb.collection('adminLogs').updateOne(
        { logId: lDoc.id },
        {
          $set: {
            logId: lDoc.id,
            adminId: String(l.adminId || ''),
            action: String(l.action || ''),
            targetCollection: String(l.targetCollection || ''),
            targetId: String(l.targetId || ''),
            metadata: l.metadata || {},
            createdAt: toDate(l.createdAt),
          },
        },
        { upsert: true }
      );
    }

    for (const cDoc of campaignsSnap.docs) {
      const c = cDoc.data();
      await mongoDb.collection('notificationCampaigns').updateOne(
        { campaignId: cDoc.id },
        {
          $set: {
            campaignId: cDoc.id,
            sentBy: String(c.sentBy || ''),
            targetType: String(c.targetType || 'all'),
            targetUserId: c.targetUserId || null,
            title: String(c.title || ''),
            body: String(c.body || ''),
            recipientCount: Number(c.recipientCount || 0),
            pushDeliveredCount: Number(c.pushDeliveredCount || 0),
            status: String(c.status || 'sent'),
            createdAt: toDate(c.createdAt),
          },
        },
        { upsert: true }
      );
    }

    console.log(
      `[MongoDB Sync Complete] DB "${cfg.dbName}" synced -> users:${usersSnap.size}, orders:${Math.max(ordersSnap.size, paymentsSnap.size)}, swipes:${swipesSnap.size}, matches:${matchesSnap.size}, messages:${messagesSnap.size}, verifications:${verifsSnap.size}, reports:${reportsSnap.size}, blocks:${blocksSnap.size}, banAppeals:${appealsSnap.size}, adminLogs:${logsSnap.size}, notificationCampaigns:${campaignsSnap.size}`
    );
  } catch (err) {
    console.warn('[MongoDB Setup] Firestore emulator sync notice (schemas/indexes still created):', err.message);
  }

  process.exit(0);
}

main().catch((err) => {
  console.error('[MongoDB Setup] Error:', err);
  process.exit(1);
});

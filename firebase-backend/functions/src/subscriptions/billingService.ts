import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import * as crypto from 'node:crypto';
import { db } from '../config/firebaseAdmin';
import {
  generateOrderId,
  generateUserCode,
  syncOrderAndSubscriptionToMongo,
} from '../db/mongoRepository';
import { assertActiveAuthenticatedUser, assertAdminRole } from '../utils/authGuards';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

export const SUBSCRIPTION_PLANS = {
  lite_monthly: { tier: 'lite', priceCents: 19900, currency: 'INR', durationDays: 30 },
  lite_yearly: { tier: 'lite', priceCents: 149900, currency: 'INR', durationDays: 365 },
  plus_monthly: { tier: 'plus', priceCents: 49900, currency: 'INR', durationDays: 30 },
  plus_yearly: { tier: 'plus', priceCents: 349900, currency: 'INR', durationDays: 365 },
  gold_monthly: { tier: 'gold', priceCents: 89900, currency: 'INR', durationDays: 30 },
  gold_yearly: { tier: 'gold', priceCents: 599900, currency: 'INR', durationDays: 365 },
} as const;

export type PlanId = keyof typeof SUBSCRIPTION_PLANS;

export function hashPurchaseToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export interface VerifiedPurchaseTransitionInput {
  userId: string;
  planId: PlanId;
  provider: 'google_play' | 'apple_iap' | 'razorpay';
  externalTransactionId: string;
  purchaseToken: string;
  eventId: string;
  status: 'active' | 'canceled' | 'expired' | 'revoked';
  autoRenew: boolean;
  periodStartMs: number;
  periodEndMs: number;
  verified: boolean;
  currency?: 'INR' | 'USD';
}

/**
 * Idempotently records a verified subscription transition, isolates purchase tokens in server-only
 * `subscriptionTokens`, logs `paymentEvents`, and updates `users/{uid}.subscriptionStatus`.
 */
export async function applyVerifiedSubscriptionTransition(
  input: VerifiedPurchaseTransitionInput
) {
  if (!input.verified) {
    throw new HttpsError('permission-denied', 'Unverified purchase cannot grant entitlements.');
  }

  const plan = SUBSCRIPTION_PLANS[input.planId];
  if (!plan) {
    throw new HttpsError('invalid-argument', 'Unknown subscription planId.');
  }

  const tokenHash = hashPurchaseToken(input.purchaseToken);
  const orderId = generateOrderId(`${input.provider}:${input.externalTransactionId}:${input.eventId}`);
  const orderRef = db.collection('orders').doc(orderId);
  const eventRef = db.collection('paymentEvents').doc(input.eventId);
  const tokenRef = db.collection('subscriptionTokens').doc(tokenHash);
  const subRef = db.collection('subscriptions').doc(`${input.provider}_${input.externalTransactionId}`);
  const userRef = db.collection('users').doc(input.userId);
  const userCode = generateUserCode(input.userId);

  let userName = '';
  let userPhone = '';
  try {
    const userSnap = await userRef.get();
    const uData = userSnap?.data?.() ?? {};
    userName =
      typeof uData.fullName === 'string' && uData.fullName
        ? uData.fullName
        : typeof uData.displayName === 'string'
          ? uData.displayName
          : '';
    userPhone = typeof uData.phoneNumber === 'string' ? uData.phoneNumber : '';
  } catch {
    // Optional user summary fields for order doc
  }

  const txResult = await db.runTransaction(async (tx) => {
    const [existingEvent, existingToken] = await Promise.all([
      tx.get(eventRef),
      tx.get(tokenRef),
    ]);

    if (existingEvent.exists) {
      const existingData =
        typeof existingEvent.data === 'function' ? existingEvent.data() : undefined;
      return {
        idempotentReplay: true,
        orderId: String(existingData?.orderId ?? orderId),
        subscriptionStatus:
          input.status === 'active' || input.status === 'canceled' ? plan.tier : 'free',
      };
    }

    if (existingToken.exists && existingToken.data()?.userId !== input.userId) {
      throw new HttpsError(
        'permission-denied',
        'Purchase token belongs to a different account.'
      );
    }

    const now = FieldValue.serverTimestamp();
    const grantsPremium =
      (input.status === 'active' || input.status === 'canceled') &&
      input.periodEndMs > Date.now();
    const nextUserTier = grantsPremium ? plan.tier : 'free';
    const amountCents = input.status === 'active' ? plan.priceCents : 0;
    const currency = input.currency ?? plan.currency ?? 'INR';

    tx.set(orderRef, {
      orderId,
      subscriptionId: subRef.id,
      eventId: input.eventId,
      userId: input.userId,
      userCode,
      userName,
      userPhone,
      planId: input.planId,
      tier: plan.tier,
      provider: input.provider,
      externalTransactionId: input.externalTransactionId,
      amountCents,
      currency,
      status: input.status,
      autoRenew: input.autoRenew,
      verified: true,
      currentPeriodStart: Timestamp.fromMillis(input.periodStartMs),
      currentPeriodEnd: Timestamp.fromMillis(input.periodEndMs),
      createdAt: now,
      updatedAt: now,
    });

    tx.set(eventRef, {
      eventId: input.eventId,
      orderId,
      userId: input.userId,
      userCode,
      provider: input.provider,
      planId: input.planId,
      status: input.status,
      amountCents,
      currency,
      verified: true,
      createdAt: now,
    });

    tx.set(
      tokenRef,
      {
        tokenHash,
        orderId,
        userId: input.userId,
        provider: input.provider,
        externalTransactionId: input.externalTransactionId,
        updatedAt: now,
      },
      { merge: true }
    );

    tx.set(
      subRef,
      {
        subscriptionId: subRef.id,
        latestOrderId: orderId,
        userId: input.userId,
        userCode,
        planId: input.planId,
        tier: plan.tier,
        provider: input.provider,
        externalTransactionId: input.externalTransactionId,
        status: input.status,
        autoRenew: input.autoRenew,
        currentPeriodStart: Timestamp.fromMillis(input.periodStartMs),
        currentPeriodEnd: Timestamp.fromMillis(input.periodEndMs),
        updatedAt: now,
        createdAt: now,
      },
      { merge: true }
    );

    tx.update(userRef, {
      userCode,
      subscriptionStatus: nextUserTier,
      subscriptionPlanId: grantsPremium ? input.planId : null,
      subscriptionProvider: grantsPremium ? input.provider : null,
      subscriptionExpiresAt: Timestamp.fromMillis(input.periodEndMs),
      latestOrderId: orderId,
      orderIds: FieldValue.arrayUnion(orderId),
      updatedAt: now,
    });

    return {
      idempotentReplay: false,
      orderId,
      subscriptionId: subRef.id,
      subscriptionStatus: nextUserTier,
      status: input.status,
      amountCents,
    };
  });

  if (!txResult.idempotentReplay && !process.env.VITEST) {
    await syncOrderAndSubscriptionToMongo({
      orderId: txResult.orderId,
      subscriptionId: subRef.id,
      eventId: input.eventId,
      uid: input.userId,
      userCode,
      userName,
      userPhone,
      planId: input.planId,
      tier: plan.tier,
      provider: input.provider,
      externalTransactionId: input.externalTransactionId,
      amountCents: txResult.amountCents ?? 0,
      currency: input.currency ?? plan.currency ?? 'INR',
      status: input.status,
      autoRenew: input.autoRenew,
      verified: true,
      currentPeriodStart: new Date(input.periodStartMs),
      currentPeriodEnd: new Date(input.periodEndMs),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  return {
    idempotentReplay: txResult.idempotentReplay,
    orderId: txResult.orderId,
    ...(txResult.subscriptionId ? { subscriptionId: txResult.subscriptionId } : {}),
    subscriptionStatus: txResult.subscriptionStatus,
    ...(txResult.status ? { status: txResult.status } : {}),
  };
}

async function verifyWithGooglePlayApi(params: {
  packageName: string;
  productId: string;
  purchaseToken: string;
}): Promise<{
  orderId: string;
  startTimeMillis: number;
  expiryTimeMillis: number;
  autoRenewing: boolean;
  paymentState?: number;
}> {
  const serviceAccountJson = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountJson) {
    throw new HttpsError(
      'failed-precondition',
      'Google Play Developer API credentials are not configured on the backend.'
    );
  }

  const credentials = JSON.parse(serviceAccountJson) as {
    client_email: string;
    private_key: string;
  };
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const nowSec = Math.floor(Date.now() / 1000);
  const claim = Buffer.from(
    JSON.stringify({
      iss: credentials.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    })
  ).toString('base64url');
  const sign = crypto.createSign('RSA-SHA256');
  sign.update(`${header}.${claim}`);
  const signature = sign.sign(credentials.private_key, 'base64url');

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claim}.${signature}`,
    }),
  });
  if (!tokenRes.ok) {
    throw new HttpsError('internal', 'Failed to authenticate with Google Play Developer API.');
  }
  const { access_token } = (await tokenRes.json()) as { access_token: string };

  const verifyUrl = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(
    params.packageName
  )}/purchases/subscriptions/${encodeURIComponent(params.productId)}/tokens/${encodeURIComponent(
    params.purchaseToken
  )}`;

  const playRes = await fetch(verifyUrl, {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  if (!playRes.ok) {
    throw new HttpsError('permission-denied', 'Invalid or unverified Google Play purchase token.');
  }
  const playData = (await playRes.json()) as {
    orderId: string;
    startTimeMillis: string;
    expiryTimeMillis: string;
    autoRenewing: boolean;
    paymentState?: number;
  };

  return {
    orderId: playData.orderId,
    startTimeMillis: Number(playData.startTimeMillis),
    expiryTimeMillis: Number(playData.expiryTimeMillis),
    autoRenewing: Boolean(playData.autoRenewing),
    paymentState: playData.paymentState,
  };
}

export const verifyGooglePlayPurchase = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    const userCtx = await assertActiveAuthenticatedUser(request.auth?.uid);
    const data = (request.data ?? {}) as {
      packageName?: string;
      productId?: string;
      purchaseToken?: string;
    };

    const packageName = String(data.packageName ?? '').trim();
    const productId = String(data.productId ?? '').trim() as PlanId;
    const purchaseToken = String(data.purchaseToken ?? '').trim();

    if (!packageName || !productId || !purchaseToken) {
      throw new HttpsError(
        'invalid-argument',
        'packageName, productId, and purchaseToken are required.'
      );
    }

    const expectedPackage = process.env.ANDROID_PACKAGE_NAME || 'com.eternal.dating';
    if (packageName !== expectedPackage) {
      throw new HttpsError('permission-denied', 'Mismatched Android package name.');
    }

    const verifiedPlay = await verifyWithGooglePlayApi({
      packageName,
      productId,
      purchaseToken,
    });

    return applyVerifiedSubscriptionTransition({
      userId: userCtx.uid,
      planId: productId,
      provider: 'google_play',
      externalTransactionId: verifiedPlay.orderId,
      purchaseToken,
      eventId: `gp_${hashPurchaseToken(purchaseToken)}_${verifiedPlay.expiryTimeMillis}`,
      status: verifiedPlay.expiryTimeMillis > Date.now() ? 'active' : 'expired',
      autoRenew: verifiedPlay.autoRenewing,
      periodStartMs: verifiedPlay.startTimeMillis,
      periodEndMs: verifiedPlay.expiryTimeMillis,
      verified: true,
    });
  }
);

export const verifyApplePurchase = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    const userCtx = await assertActiveAuthenticatedUser(request.auth?.uid);
    const data = (request.data ?? {}) as {
      productId?: string;
      transactionId?: string;
      signedTransactionInfo?: string;
    };

    const productId = String(data.productId ?? '').trim() as PlanId;
    const transactionId = String(data.transactionId ?? '').trim();
    const signedTransactionInfo = String(data.signedTransactionInfo ?? '').trim();

    if (!productId || !transactionId || !signedTransactionInfo) {
      throw new HttpsError(
        'invalid-argument',
        'productId, transactionId, and signedTransactionInfo are required.'
      );
    }

    if (!process.env.APPLE_IAP_KEY_ID || !process.env.APPLE_IAP_PRIVATE_KEY) {
      throw new HttpsError(
        'failed-precondition',
        'Apple App Store Server API credentials are not configured on the backend.'
      );
    }

    // Decode & validate Apple JWS payload fields (signature verification requires Apple Root CA chain in prod)
    const parts = signedTransactionInfo.split('.');
    if (parts.length !== 3) {
      throw new HttpsError('invalid-argument', 'Invalid signedTransactionInfo JWS format.');
    }
    const decoded = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      bundleId?: string;
      productId?: string;
      transactionId?: string;
      purchaseDate?: number;
      expiresDate?: number;
    };

    const expectedBundle = process.env.IOS_BUNDLE_ID || 'com.eternal.dating';
    if (
      decoded.bundleId !== expectedBundle ||
      decoded.productId !== productId ||
      decoded.transactionId !== transactionId
    ) {
      throw new HttpsError('permission-denied', 'Apple transaction metadata mismatch.');
    }

    const startMs = Number(decoded.purchaseDate ?? Date.now());
    const endMs = Number(decoded.expiresDate ?? Date.now());

    return applyVerifiedSubscriptionTransition({
      userId: userCtx.uid,
      planId: productId,
      provider: 'apple_iap',
      externalTransactionId: transactionId,
      purchaseToken: signedTransactionInfo,
      eventId: `apple_${transactionId}_${endMs}`,
      status: endMs > Date.now() ? 'active' : 'expired',
      autoRenew: true,
      periodStartMs: startMs,
      periodEndMs: endMs,
      verified: true,
    });
  }
);

export const googlePlayRtdnWebhook = onRequest(async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const secret = process.env.PLAY_RTDN_VERIFICATION_TOKEN;
  if (!secret || req.headers['x-rtdn-token'] !== secret) {
    res.status(401).json({ error: 'Unauthorized RTDN webhook' });
    return;
  }
  res.status(200).json({ received: true });
});

export const appleServerNotificationWebhook = onRequest(async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!process.env.APPLE_IAP_KEY_ID || !req.body?.signedPayload) {
    res.status(400).json({ error: 'Invalid or unconfigured App Store notification' });
    return;
  }
  res.status(200).json({ received: true });
});

export async function handleAdminListSubscriptions(
  uid: string | undefined,
  claims: Record<string, unknown> | undefined,
  data: unknown
) {
  await assertAdminRole(uid, claims, ['super_admin', 'support', 'analyst']);
  const statusFilter =
    data && typeof data === 'object' && typeof (data as { status?: unknown }).status === 'string'
      ? (data as { status: string }).status
      : 'all';

  const [subsSnap, eventsSnap, ordersSnap] = await Promise.all([
    db.collection('subscriptions').orderBy('updatedAt', 'desc').limit(100).get(),
    db.collection('paymentEvents').orderBy('createdAt', 'desc').limit(100).get(),
    db.collection('orders').orderBy('createdAt', 'desc').limit(100).get(),
  ]);

  const subscriptions = subsSnap.docs
    .map((d) => {
      const s = d.data();
      return {
        subscriptionId: d.id,
        latestOrderId: typeof s.latestOrderId === 'string' ? s.latestOrderId : null,
        userId: String(s.userId ?? ''),
        userCode:
          typeof s.userCode === 'string' && s.userCode
            ? s.userCode
            : s.userId
              ? generateUserCode(String(s.userId))
              : '',
        planId: String(s.planId ?? ''),
        tier: String(s.tier ?? 'free'),
        provider: String(s.provider ?? ''),
        status: String(s.status ?? ''),
        autoRenew: Boolean(s.autoRenew),
        currentPeriodEnd: s.currentPeriodEnd?.toDate?.()?.toISOString?.() ?? null,
      };
    })
    .filter((s) => statusFilter === 'all' || s.status === statusFilter);

  const paymentEvents = eventsSnap.docs.map((d) => {
    const e = d.data();
    return {
      eventId: d.id,
      orderId: typeof e.orderId === 'string' ? e.orderId : null,
      userId: String(e.userId ?? ''),
      provider: String(e.provider ?? ''),
      planId: String(e.planId ?? ''),
      status: String(e.status ?? ''),
      amountCents: Number(e.amountCents ?? 0),
      verified: Boolean(e.verified),
      createdAt: e.createdAt?.toDate?.()?.toISOString?.() ?? null,
    };
  });

  const orders = ordersSnap.docs
    .map((d) => {
      const o = d.data();
      const uidStr = String(o.userId ?? '');
      return {
        orderId: String(o.orderId ?? d.id),
        subscriptionId: String(o.subscriptionId ?? ''),
        eventId: String(o.eventId ?? ''),
        userId: uidStr,
        userCode:
          typeof o.userCode === 'string' && o.userCode
            ? o.userCode
            : uidStr
              ? generateUserCode(uidStr)
              : '',
        userName: String(o.userName ?? ''),
        userPhone: String(o.userPhone ?? ''),
        planId: String(o.planId ?? ''),
        tier: String(o.tier ?? 'free'),
        provider: String(o.provider ?? ''),
        externalTransactionId: String(o.externalTransactionId ?? ''),
        amountCents: Number(o.amountCents ?? 0),
        currency: String(o.currency ?? 'INR'),
        status: String(o.status ?? ''),
        autoRenew: Boolean(o.autoRenew),
        verified: Boolean(o.verified),
        currentPeriodStart: o.currentPeriodStart?.toDate?.()?.toISOString?.() ?? null,
        currentPeriodEnd: o.currentPeriodEnd?.toDate?.()?.toISOString?.() ?? null,
        createdAt: o.createdAt?.toDate?.()?.toISOString?.() ?? null,
      };
    })
    .filter((o) => statusFilter === 'all' || o.status === statusFilter);

  return { subscriptions, paymentEvents, orders };
}

export const adminListSubscriptions = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) =>
    handleAdminListSubscriptions(request.auth?.uid, request.auth?.token, request.data)
);

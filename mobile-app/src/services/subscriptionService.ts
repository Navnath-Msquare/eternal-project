import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { Platform } from 'react-native';
import { getMobileFirebaseServices } from '../config/firebase';

export interface SubscriptionPlanOption {
  planId:
    | 'lite_monthly'
    | 'lite_yearly'
    | 'plus_monthly'
    | 'plus_yearly'
    | 'gold_monthly'
    | 'gold_yearly';
  title: string;
  tier: 'lite' | 'plus' | 'gold';
  billingPeriod: 'Monthly' | 'Yearly';
  priceInr: number;
  priceDisplay: string;
  perMonthDisplay: string;
  savingsBadge?: string;
  badge?: string;
  benefits: string[];
}

export const SUBSCRIPTION_PLAN_OPTIONS: readonly SubscriptionPlanOption[] = [
  {
    planId: 'lite_monthly',
    title: 'Eternal Lite',
    tier: 'lite',
    billingPeriod: 'Monthly',
    priceInr: 199,
    priceDisplay: '₹199',
    perMonthDisplay: '₹199 / month',
    badge: 'Budget Filter Pass',
    benefits: [
      'Verified-only & Lifestyle discovery filters',
      'Custom city & distance boundary search',
      '20 daily likes & standard matching',
    ],
  },
  {
    planId: 'lite_yearly',
    title: 'Eternal Lite',
    tier: 'lite',
    billingPeriod: 'Yearly',
    priceInr: 1499,
    priceDisplay: '₹1,499',
    perMonthDisplay: '₹125 / month billed yearly',
    savingsBadge: 'Save 37%',
    badge: 'Budget Filter Pass',
    benefits: [
      'Verified-only & Lifestyle discovery filters all year',
      'Custom city & distance boundary search',
      'Best annual rate for casual filtering',
    ],
  },
  {
    planId: 'plus_monthly',
    title: 'Eternal Plus',
    tier: 'plus',
    billingPeriod: 'Monthly',
    priceInr: 499,
    priceDisplay: '₹499',
    perMonthDisplay: '₹499 / month',
    badge: 'Most Popular',
    benefits: [
      '200 daily likes (10x more than Free)',
      'See everyone who liked you instantly',
      'All Lite Verified & Lifestyle filters included',
    ],
  },
  {
    planId: 'plus_yearly',
    title: 'Eternal Plus',
    tier: 'plus',
    billingPeriod: 'Yearly',
    priceInr: 3499,
    priceDisplay: '₹3,499',
    perMonthDisplay: '₹292 / month billed yearly',
    savingsBadge: 'Save 42%',
    badge: 'Most Popular',
    benefits: [
      '200 daily likes every day',
      'Full Likes You access without limits',
      'All Lite Verified & Lifestyle filters included',
    ],
  },
  {
    planId: 'gold_monthly',
    title: 'Eternal Gold',
    tier: 'gold',
    billingPeriod: 'Monthly',
    priceInr: 899,
    priceDisplay: '₹899',
    perMonthDisplay: '₹899 / month',
    badge: 'VIP Priority',
    benefits: [
      'Priority discovery visibility (seen first)',
      '200 daily likes & full Likes You unlock',
      'All Verified, Lifestyle & Location boundary filters',
    ],
  },
  {
    planId: 'gold_yearly',
    title: 'Eternal Gold',
    tier: 'gold',
    billingPeriod: 'Yearly',
    priceInr: 5999,
    priceDisplay: '₹5,999',
    perMonthDisplay: '₹500 / month billed yearly',
    savingsBadge: 'Save 44%',
    badge: 'VIP Priority',
    benefits: [
      'Priority discovery visibility all year',
      '200 daily likes & full Likes You unlock',
      'All Verified, Lifestyle & Location boundary filters',
    ],
  },
] as const;

export interface UserSubscriptionStatusInfo {
  subscriptionStatus: 'free' | 'lite' | 'plus' | 'gold';
  activePlanId: string | null;
  provider: string | null;
  expiresAtIso: string | null;
}

const TIER_RANK: Record<UserSubscriptionStatusInfo['subscriptionStatus'], number> = {
  free: 0,
  lite: 1,
  plus: 2,
  gold: 3,
};

export function getSubscriptionTierRank(
  tier: UserSubscriptionStatusInfo['subscriptionStatus']
): number {
  return TIER_RANK[tier] ?? 0;
}

export async function fetchUserSubscriptionStatus(
  uid: string
): Promise<UserSubscriptionStatusInfo> {
  const services = getMobileFirebaseServices();
  if (!services) {
    return {
      subscriptionStatus: 'free',
      activePlanId: null,
      provider: null,
      expiresAtIso: null,
    };
  }

  const snap = await getDoc(doc(services.db, 'users', uid));
  const data = snap.data() ?? {};
  const expiresAtDate = data.subscriptionExpiresAt?.toDate?.() ?? null;
  const isExpired = expiresAtDate instanceof Date && expiresAtDate.getTime() <= Date.now();
  const rawTier =
    data.subscriptionStatus === 'lite' ||
    data.subscriptionStatus === 'plus' ||
    data.subscriptionStatus === 'gold'
      ? data.subscriptionStatus
      : 'free';

  const tier = isExpired ? 'free' : rawTier;

  return {
    subscriptionStatus: tier,
    activePlanId: !isExpired && typeof data.subscriptionPlanId === 'string'
      ? data.subscriptionPlanId
      : null,
    provider: !isExpired && typeof data.subscriptionProvider === 'string'
      ? data.subscriptionProvider
      : null,
    expiresAtIso: expiresAtDate instanceof Date ? expiresAtDate.toISOString() : null,
  };
}

/**
 * Initiates platform store purchase verification against the trusted backend.
 * Never grants client-side entitlements without backend payment/receipt verification.
 */
export async function verifyStorePurchaseWithBackend(params: {
  planId: SubscriptionPlanOption['planId'];
  purchaseToken?: string;
  transactionId?: string;
  signedTransactionInfo?: string;
}): Promise<{ subscriptionStatus: string }> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  if (Platform.OS === 'ios') {
    if (!params.transactionId || !params.signedTransactionInfo) {
      throw new Error(
        'Store checkout is pending payment gateway setup. Razorpay test checkout will launch here once keys are configured.'
      );
    }
    const callable = httpsCallable<
      { productId: string; transactionId: string; signedTransactionInfo: string },
      { subscriptionStatus: string }
    >(services.functions, 'verifyApplePurchase');
    const res = await callable({
      productId: params.planId,
      transactionId: params.transactionId,
      signedTransactionInfo: params.signedTransactionInfo,
    });
    return res.data;
  }

  if (!params.purchaseToken) {
    throw new Error(
      'Payment gateway setup in progress. Razorpay test checkout will open here once your Razorpay test key is connected.'
    );
  }
  const callable = httpsCallable<
    { packageName: string; productId: string; purchaseToken: string },
    { subscriptionStatus: string }
  >(services.functions, 'verifyGooglePlayPurchase');
  const res = await callable({
    packageName: 'com.eternal.dating',
    productId: params.planId,
    purchaseToken: params.purchaseToken,
  });
  return res.data;
}

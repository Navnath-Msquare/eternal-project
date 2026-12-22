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
  badge?: string;
  benefits: string[];
}

export const SUBSCRIPTION_PLAN_OPTIONS: readonly SubscriptionPlanOption[] = [
  {
    planId: 'lite_monthly',
    title: 'Eternal Lite (Monthly)',
    tier: 'lite',
    billingPeriod: 'Monthly',
    badge: 'Budget Filter Pass',
    benefits: [
      'Affordable budget tier for price-sensitive members',
      'Extra Verified-only & Lifestyle filters',
      'Custom location boundary search',
    ],
  },
  {
    planId: 'lite_yearly',
    title: 'Eternal Lite (Yearly)',
    tier: 'lite',
    billingPeriod: 'Yearly',
    badge: 'Best Budget Savings',
    benefits: [
      'Extra Verified-only & Lifestyle filters all year',
      'Custom location boundary search',
      'Lower monthly equivalent rate',
    ],
  },
  {
    planId: 'plus_monthly',
    title: 'Eternal Plus (Monthly)',
    tier: 'plus',
    billingPeriod: 'Monthly',
    benefits: ['200 daily likes', 'See who likes you', 'All Lite filters & ad-free'],
  },
  {
    planId: 'plus_yearly',
    title: 'Eternal Plus (Yearly)',
    tier: 'plus',
    billingPeriod: 'Yearly',
    benefits: ['200 daily likes', 'See who likes you', 'Best value annual billing'],
  },
  {
    planId: 'gold_monthly',
    title: 'Eternal Gold (Monthly)',
    tier: 'gold',
    billingPeriod: 'Monthly',
    benefits: ['200 daily likes', 'Full Likes You access', 'Priority discovery visibility'],
  },
  {
    planId: 'gold_yearly',
    title: 'Eternal Gold (Yearly)',
    tier: 'gold',
    billingPeriod: 'Yearly',
    benefits: ['All Gold perks', 'Full Likes You access', 'Maximum annual savings'],
  },
] as const;

export interface UserSubscriptionStatusInfo {
  subscriptionStatus: 'free' | 'lite' | 'plus' | 'gold';
  expiresAtIso: string | null;
}

export async function fetchUserSubscriptionStatus(
  uid: string
): Promise<UserSubscriptionStatusInfo> {
  const services = getMobileFirebaseServices();
  if (!services) {
    return { subscriptionStatus: 'free', expiresAtIso: null };
  }

  const snap = await getDoc(doc(services.db, 'users', uid));
  const data = snap.data() ?? {};
  const tier =
    data.subscriptionStatus === 'lite' ||
    data.subscriptionStatus === 'plus' ||
    data.subscriptionStatus === 'gold'
      ? data.subscriptionStatus
      : 'free';

  return {
    subscriptionStatus: tier,
    expiresAtIso: data.subscriptionExpiresAt?.toDate?.()?.toISOString?.() ?? null,
  };
}

/**
 * Initiates platform store purchase verification against the trusted backend.
 * Never grants client-side entitlements without backend store receipt verification.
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
        'Connect react-native-iap / StoreKit 2 in an EAS native iOS build to supply a signed App Store transaction.'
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
      'Connect Google Play Billing in an EAS Android build to supply a verified Play purchaseToken.'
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

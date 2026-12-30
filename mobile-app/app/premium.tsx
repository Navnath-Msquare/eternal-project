import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import {
  fetchUserSubscriptionStatus,
  getSubscriptionTierRank,
  SUBSCRIPTION_PLAN_OPTIONS,
  verifyStorePurchaseWithBackend,
  type SubscriptionPlanOption,
  type UserSubscriptionStatusInfo,
} from '../src/services/subscriptionService';
import { safeGoBack } from '../src/utils/navigation';

export default function PremiumScreen() {
  const router = useRouter();
  const { user, isConfigured } = useMobileAuth();

  const [billingPeriod, setBillingPeriod] = useState<'Monthly' | 'Yearly'>('Monthly');
  const [status, setStatus] = useState<UserSubscriptionStatusInfo>({
    subscriptionStatus: 'free',
    activePlanId: null,
    provider: null,
    expiresAtIso: null,
  });
  const [loading, setLoading] = useState(Boolean(user?.uid && isConfigured));
  const [purchasingPlan, setPurchasingPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSubscriptionStatus = useCallback(async () => {
    if (!user?.uid || !isConfigured) {
      setLoading(false);
      return;
    }
    try {
      setStatus(await fetchUserSubscriptionStatus(user.uid));
    } finally {
      setLoading(false);
    }
  }, [isConfigured, user?.uid]);

  useFocusEffect(
    useCallback(() => {
      void loadSubscriptionStatus();
    }, [loadSubscriptionStatus])
  );

  const handleSelectPlan = async (plan: SubscriptionPlanOption) => {
    setError(null);
    setNotice(null);

    if (status.subscriptionStatus === plan.tier) {
      setNotice(`You already have Eternal ${plan.tier.toUpperCase()} active.`);
      return;
    }

    setPurchasingPlan(plan.planId);
    try {
      await verifyStorePurchaseWithBackend({ planId: plan.planId });
      await loadSubscriptionStatus();
      setNotice(`Upgraded to ${plan.title} (${plan.priceDisplay})!`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to start payment checkout right now.'
      );
    } finally {
      setPurchasingPlan(null);
    }
  };

  const handleRestorePurchases = async () => {
    setError(null);
    setNotice(null);
    if (!user?.uid) return;
    setLoading(true);
    try {
      const latest = await fetchUserSubscriptionStatus(user.uid);
      setStatus(latest);
      setNotice(
        latest.subscriptionStatus === 'free'
          ? 'Current entitlement: FREE (20 daily likes).'
          : `Active plan verified: ETERNAL ${latest.subscriptionStatus.toUpperCase()}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sync subscription status.');
    } finally {
      setLoading(false);
    }
  };

  const visiblePlans = SUBSCRIPTION_PLAN_OPTIONS.filter(
    (plan) => plan.billingPeriod === billingPeriod
  );
  const currentRank = getSubscriptionTierRank(status.subscriptionStatus);

  return (
    <ScreenContainer fullBleed className="bg-[#FAF4EC]">
      <View className="flex-row items-center justify-between bg-[#420C14] px-5 pt-3 pb-4">
        <Pressable
          onPress={() => safeGoBack(router, '/profile')}
          className="h-9 w-9 items-center justify-center rounded-full bg-[#29070C]/70"
        >
          <Ionicons name="arrow-back" size={19} color="#FAF4EC" />
        </Pressable>
        <Text className="text-lg font-bold text-[#FAF4EC]">Eternal Premium</Text>
        <View className="h-9 w-9" />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 32 }}>
        {/* Current Tier Summary */}
        <View className="rounded-3xl border border-[#D8AC5D]/50 bg-[#29070C] p-5">
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-bold uppercase tracking-wider text-[#F3D693]">
              Eternal • Current Plan
            </Text>
            {status.subscriptionStatus !== 'free' && (
              <View className="rounded-full bg-emerald-500/20 px-2.5 py-0.5">
                <Text className="text-[10px] font-bold uppercase text-emerald-300">Active</Text>
              </View>
            )}
          </View>
          <Text testID="premium-current-tier" className="mt-1 text-2xl font-bold text-[#FAF4EC]">
            {status.subscriptionStatus === 'free'
              ? 'FREE'
              : `ETERNAL ${status.subscriptionStatus.toUpperCase()}`}
          </Text>
          <Text className="mt-1.5 text-xs leading-5 text-[#FAF4EC]/80">
            {status.expiresAtIso && status.subscriptionStatus !== 'free'
              ? `Valid until ${new Date(status.expiresAtIso).toLocaleDateString()} • ${
                  status.subscriptionStatus === 'lite'
                    ? 'Verified & Lifestyle filters unlocked'
                    : '200 daily likes + Likes You unlocked'
                }`
              : 'Free includes 20 daily likes. Upgrade to unlock Verified filters, See Who Likes You, and 200 daily likes.'}
          </Text>
        </View>

        {/* Monthly vs Yearly Billing Cycle Switcher */}
        <View className="flex-row rounded-2xl border border-[#E5D8C9] bg-white p-1">
          {(['Monthly', 'Yearly'] as const).map((period) => {
            const active = billingPeriod === period;
            return (
              <Pressable
                key={period}
                testID={`billing-toggle-${period.toLowerCase()}`}
                onPress={() => setBillingPeriod(period)}
                className={[
                  'flex-1 flex-row items-center justify-center gap-1.5 rounded-xl py-2.5',
                  active ? 'bg-[#4A0E17]' : 'bg-transparent',
                ].join(' ')}
              >
                <Text
                  className={[
                    'text-xs font-bold',
                    active ? 'text-[#FAF4EC]' : 'text-[#6B585B]',
                  ].join(' ')}
                >
                  {period}
                </Text>
                {period === 'Yearly' && (
                  <View className="rounded-full bg-[#D8AC5D] px-2 py-0.5">
                    <Text className="text-[9px] font-extrabold text-[#29070C]">SAVE 44%</Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>

        {error && (
          <View testID="premium-error" className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5">
            <Text className="text-xs font-medium leading-5 text-amber-900">{error}</Text>
          </View>
        )}

        {notice && (
          <View className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5">
            <Text className="text-xs font-medium leading-5 text-emerald-800">{notice}</Text>
          </View>
        )}

        {loading ? (
          <ActivityIndicator size="large" color="#4A0E17" />
        ) : (
          visiblePlans.map((plan) => {
            const isCurrentTier = status.subscriptionStatus === plan.tier;
            const planRank = getSubscriptionTierRank(plan.tier);
            const isGold = plan.tier === 'gold';
            const isPlus = plan.tier === 'plus';

            return (
              <View
                key={plan.planId}
                className={[
                  'gap-3.5 rounded-3xl border bg-white p-5 shadow-xs',
                  isCurrentTier
                    ? 'border-emerald-500'
                    : isPlus
                      ? 'border-[#8B1A26]'
                      : isGold
                        ? 'border-[#D8AC5D]'
                        : 'border-[#E5D8C9]',
                ].join(' ')}
              >
                <View className="flex-row items-start justify-between gap-3">
                  <View className="flex-1">
                    <View className="flex-row flex-wrap items-center gap-1.5">
                      <Text className="text-lg font-bold text-[#1E1113]">{plan.title}</Text>
                      {plan.badge && (
                        <View
                          className={[
                            'rounded-full px-2.5 py-0.5',
                            isGold
                              ? 'bg-[#FBF0D9]'
                              : isPlus
                                ? 'bg-[#FDECEF]'
                                : 'bg-[#F3E9DE]',
                          ].join(' ')}
                        >
                          <Text className="text-[10px] font-bold uppercase tracking-wider text-[#6B0D20]">
                            {plan.badge}
                          </Text>
                        </View>
                      )}
                      {isCurrentTier && (
                        <View className="rounded-full bg-emerald-100 px-2.5 py-0.5">
                          <Text className="text-[10px] font-bold uppercase text-emerald-800">
                            Active Plan
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text className="mt-1 text-xs font-medium text-[#6B585B]">
                      {plan.perMonthDisplay}
                    </Text>
                  </View>

                  <View className="items-end">
                    <Text className="text-2xl font-extrabold text-[#4A0E17]">
                      {plan.priceDisplay}
                    </Text>
                    {plan.savingsBadge && (
                      <Text className="text-[10px] font-bold text-emerald-700">
                        {plan.savingsBadge}
                      </Text>
                    )}
                  </View>
                </View>

                <View className="gap-1.5 border-t border-[#F3E9DE] pt-3">
                  {plan.benefits.map((b) => (
                    <View key={b} className="flex-row items-center gap-2">
                      <Ionicons name="checkmark-circle" size={15} color="#059669" />
                      <Text className="flex-1 text-xs text-[#4C3B3E]">{b}</Text>
                    </View>
                  ))}
                </View>

                <PrimaryButton
                  testID={`subscribe-${plan.planId}`}
                  label={
                    isCurrentTier
                      ? 'Current Active Plan'
                      : planRank > currentRank
                        ? `Upgrade to ${plan.title} • ${plan.priceDisplay}`
                        : `Select ${plan.title} • ${plan.priceDisplay}`
                  }
                  variant={isCurrentTier ? 'secondary' : isGold || isPlus ? 'gold' : 'primary'}
                  disabled={isCurrentTier}
                  loading={purchasingPlan === plan.planId}
                  onPress={() => handleSelectPlan(plan)}
                />
              </View>
            );
          })
        )}

        <PrimaryButton
          testID="restore-purchases-button"
          label="Sync / Restore Active Plan"
          variant="secondary"
          onPress={handleRestorePurchases}
        />
      </ScrollView>
    </ScreenContainer>
  );
}

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import {
  fetchUserSubscriptionStatus,
  SUBSCRIPTION_PLAN_OPTIONS,
  verifyStorePurchaseWithBackend,
  type SubscriptionPlanOption,
  type UserSubscriptionStatusInfo,
} from '../src/services/subscriptionService';
import { colors } from '../src/theme';
import { safeGoBack } from '../src/utils/navigation';

export default function PremiumScreen() {
  const router = useRouter();
  const { user, isConfigured } = useMobileAuth();

  const [status, setStatus] = useState<UserSubscriptionStatusInfo>({
    subscriptionStatus: 'free',
    expiresAtIso: null,
  });
  const [loading, setLoading] = useState(Boolean(user?.uid && isConfigured));
  const [purchasingPlan, setPurchasingPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      if (!user?.uid || !isConfigured) {
        setLoading(false);
        return;
      }
      try {
        setStatus(await fetchUserSubscriptionStatus(user.uid));
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [isConfigured, user?.uid]);

  const handleSelectPlan = async (plan: SubscriptionPlanOption) => {
    setError(null);
    setNotice(null);
    setPurchasingPlan(plan.planId);
    try {
      await verifyStorePurchaseWithBackend({ planId: plan.planId });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Store billing requires a configured Google Play / App Store build.'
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
      setNotice(`Synced verified entitlement: ${latest.subscriptionStatus.toUpperCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to restore purchases.');
    } finally {
      setLoading(false);
    }
  };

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

      <ScrollView contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 28 }}>
        <View className="rounded-3xl border border-[#D8AC5D]/50 bg-[#29070C] p-5">
          <Text className="text-xs font-bold uppercase tracking-wider text-[#F3D693]">
            Eternal • Current Plan
          </Text>
          <Text testID="premium-current-tier" className="mt-1 text-2xl font-bold text-[#FAF4EC]">
            {status.subscriptionStatus.toUpperCase()}
          </Text>
          <Text className="mt-1 text-xs leading-5 text-[#FAF4EC]/80">
            {status.expiresAtIso
              ? `Renews / expires: ${new Date(status.expiresAtIso).toLocaleDateString()}`
              : 'Free tier includes 20 daily likes. Try Budget Eternal Lite for extra filters & custom location boundaries.'}
          </Text>
        </View>

        {error && (
          <View testID="premium-error" className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5">
            <Text className="text-xs font-medium text-rose-800">{error}</Text>
          </View>
        )}

        {notice && (
          <View className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5">
            <Text className="text-xs font-medium text-emerald-800">{notice}</Text>
          </View>
        )}

        {loading ? (
          <ActivityIndicator size="large" color="#4A0E17" />
        ) : (
          SUBSCRIPTION_PLAN_OPTIONS.map((plan) => (
            <View
              key={plan.planId}
              className="gap-3 rounded-3xl border border-[#E5D8C9] bg-white p-5 shadow-xs"
            >
              <View className="flex-row items-center justify-between gap-2">
                <View className="flex-1">
                  <Text className="text-base font-bold text-[#1E1113]">{plan.title}</Text>
                  {plan.badge && (
                    <Text className="mt-0.5 text-[11px] font-bold uppercase tracking-wider text-[#8B1A26]">
                      {plan.badge}
                    </Text>
                  )}
                </View>
                <Text className="rounded-full bg-[#F3E9DE] px-3 py-1 text-xs font-semibold text-[#4A0E17]">
                  {Platform.OS === 'ios' ? 'App Store' : 'Google Play'}
                </Text>
              </View>

              <View className="gap-1">
                {plan.benefits.map((b) => (
                  <Text key={b} className="text-xs text-[#6B585B]">
                    • {b}
                  </Text>
                ))}
              </View>

              <PrimaryButton
                testID={`subscribe-${plan.planId}`}
                label="Subscribe (Store Verified)"
                variant="gold"
                loading={purchasingPlan === plan.planId}
                onPress={() => handleSelectPlan(plan)}
              />
            </View>
          ))
        )}

        <PrimaryButton
          testID="restore-purchases-button"
          label="Restore Purchases"
          variant="secondary"
          onPress={handleRestorePurchases}
        />
      </ScrollView>
    </ScreenContainer>
  );
}

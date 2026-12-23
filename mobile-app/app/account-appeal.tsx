import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import {
  fetchMyModerationStatus,
  submitBanAppeal,
  type ModerationStatusInfo,
} from '../src/services/safetyService';
import { colors } from '../src/theme';
import { safeGoBack } from '../src/utils/navigation';

export default function AccountAppealScreen() {
  const router = useRouter();
  const { isConfigured } = useMobileAuth();

  const [statusInfo, setStatusInfo] = useState<ModerationStatusInfo | null>(null);
  const [loading, setLoading] = useState(Boolean(isConfigured));
  const [appealReason, setAppealReason] = useState('');
  const [requestRefund, setRequestRefund] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setStatusInfo(await fetchMyModerationStatus());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load account status.');
    } finally {
      setLoading(false);
    }
  }, [isConfigured]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSubmit = async () => {
    setError(null);
    setNotice(null);
    if (appealReason.trim().length < 10) {
      setError('Please write at least 10 characters explaining why this restriction should be reviewed.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitBanAppeal({
        appealReason: appealReason.trim(),
        requestRefund,
      });
      setAppealReason('');
      setNotice(`Appeal ${res.appealId} submitted for moderator review.`);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit appeal.');
    } finally {
      setSubmitting(false);
    }
  };

  const isRestricted =
    statusInfo?.accountStatus === 'suspended' || statusInfo?.accountStatus === 'banned';

  return (
    <ScreenContainer fullBleed className="bg-[#FAF4EC]">
      <View className="flex-row items-center justify-between bg-[#420C14] px-5 pt-3 pb-4">
        <Pressable
          onPress={() => safeGoBack(router, '/home')}
          className="h-9 w-9 items-center justify-center rounded-full bg-[#29070C]/70"
        >
          <Ionicons name="arrow-back" size={19} color="#FAF4EC" />
        </Pressable>
        <Text className="text-lg font-bold text-[#FAF4EC]">Account Status & Appeals</Text>
        <View className="h-9 w-9" />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 28 }}>
        {loading ? (
          <ActivityIndicator size="large" color="#4A0E17" />
        ) : (
          <>
            <View className="rounded-3xl border border-[#E5D8C9] bg-white p-5">
              <Text className="text-xs font-bold uppercase tracking-wider text-[#9C8A8C]">
                Current Account Standing
              </Text>
              <Text
                testID="appeal-account-status"
                className="mt-1 text-2xl font-bold uppercase text-[#4A0E17]"
              >
                {statusInfo?.accountStatus ?? 'active'}
              </Text>
              {statusInfo?.moderationReason ? (
                <View className="mt-3 rounded-2xl border border-rose-300 bg-rose-50 p-3.5">
                  <Text className="text-xs font-semibold text-rose-900">
                    Reason Provided by Moderation Team
                  </Text>
                  <Text testID="appeal-moderation-reason" className="mt-1 text-xs leading-5 text-rose-800">
                    {statusInfo.moderationReason}
                  </Text>
                </View>
              ) : (
                <Text className="mt-2 text-xs text-[#6B585B]">
                  Your account is in good standing with no active restrictions.
                </Text>
              )}
            </View>

            {statusInfo?.latestAppeal && (
              <View
                testID="appeal-latest-card"
                className="rounded-3xl border border-[#D8AC5D]/50 bg-[#F3E9DE] p-5"
              >
                <Text className="text-xs font-bold uppercase tracking-wider text-[#4A0E17]">
                  Latest Appeal ({statusInfo.latestAppeal.status.toUpperCase()})
                </Text>
                <Text className="mt-1.5 text-xs leading-5 text-[#1E1113]">
                  Your note: {statusInfo.latestAppeal.appealReason}
                </Text>
                {statusInfo.latestAppeal.moderatorNotes && (
                  <Text className="mt-2 text-xs font-semibold text-[#4A0E17]">
                    Reviewer response: {statusInfo.latestAppeal.moderatorNotes}
                  </Text>
                )}
              </View>
            )}

            {error && (
              <View className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5">
                <Text className="text-xs font-medium text-rose-800">{error}</Text>
              </View>
            )}
            {notice && (
              <View className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5">
                <Text className="text-xs font-medium text-emerald-800">{notice}</Text>
              </View>
            )}

            {isRestricted && statusInfo?.latestAppeal?.status !== 'pending' && (
              <View className="gap-4 rounded-3xl border border-[#E5D8C9] bg-white p-5">
                <Text className="text-base font-bold text-[#1E1113]">
                  Request a Fair Review
                </Text>
                <Text className="text-xs leading-5 text-[#6B585B]">
                  If you believe this restriction was issued in error, submit an explanation for human review. Paid members may also request a prorated refund check.
                </Text>

                <TextInput
                  testID="appeal-reason-input"
                  value={appealReason}
                  onChangeText={setAppealReason}
                  multiline
                  numberOfLines={4}
                  placeholder="Explain what happened and why your account should be reviewed..."
                  placeholderTextColor="#9C8A8C"
                  className="min-h-24 rounded-2xl border border-[#E5D8C9] bg-[#FAF4EC] p-3.5 text-sm text-[#1E1113]"
                />

                <View className="flex-row items-center justify-between rounded-2xl border border-[#E5D8C9] bg-[#FAF4EC] px-4 py-3">
                  <Text className="flex-1 pr-3 text-xs font-semibold text-[#1E1113]">
                    Also review active subscription refund eligibility
                  </Text>
                  <Switch
                    testID="appeal-refund-switch"
                    value={requestRefund}
                    onValueChange={setRequestRefund}
                  />
                </View>

                <PrimaryButton
                  testID="appeal-submit-button"
                  label="Submit Appeal"
                  variant="gold"
                  loading={submitting}
                  onPress={handleSubmit}
                />
              </View>
            )}
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

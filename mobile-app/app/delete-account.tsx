import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import { requestAccountDeletion } from '../src/services/safetyService';
import { colors } from '../src/theme';
import { safeGoBack } from '../src/utils/navigation';

export default function DeleteAccountScreen() {
  const router = useRouter();
  const { logout } = useMobileAuth();

  const [confirmText, setConfirmText] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    setError(null);
    if (confirmText.trim() !== 'DELETE') {
      setError('Please type DELETE in all caps to confirm permanent account deletion.');
      return;
    }

    setSubmitting(true);
    try {
      await requestAccountDeletion(confirmText.trim(), reason.trim() || undefined);
      await logout();
      router.replace('/login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer fullBleed className="bg-[#FAF4EC]">
      <View className="flex-row items-center justify-between bg-[#420C14] px-5 pt-3 pb-4">
        <Pressable
          onPress={() => safeGoBack(router, '/settings')}
          className="h-9 w-9 items-center justify-center rounded-full bg-[#29070C]/70"
        >
          <Ionicons name="arrow-back" size={19} color="#FAF4EC" />
        </Pressable>
        <Text className="text-lg font-bold text-[#FAF4EC]">Delete Account</Text>
        <View className="h-9 w-9" />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <View className="gap-2 rounded-3xl border border-rose-300 bg-rose-50 p-5">
          <Ionicons name="warning-outline" size={28} color="#BE123C" />
          <Text className="text-base font-bold text-rose-900">
            This action is permanent
          </Text>
          <Text className="text-sm leading-5 text-rose-800">
            Deleting your account permanently removes your profile, photos, matches, and preferences from Eternal.
          </Text>
        </View>

        {error && (
          <View testID="delete-account-error" className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5">
            <Text className="text-xs font-medium text-rose-800">{error}</Text>
          </View>
        )}

        <View className="gap-4 rounded-3xl border border-[#E5D8C9] bg-white p-5">
          <View>
            <Text className="mb-1.5 text-xs font-semibold text-[#6B585B]">
              Reason (Optional)
            </Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="Tell us why you're leaving..."
              placeholderTextColor="#9C8A8C"
              className="h-11 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3.5 text-sm text-[#1E1113]"
            />
          </View>

          <View>
            <Text className="mb-1.5 text-xs font-semibold text-[#6B585B]">
              Type DELETE to confirm
            </Text>
            <TextInput
              testID="delete-confirm-input"
              value={confirmText}
              onChangeText={setConfirmText}
              autoCapitalize="characters"
              placeholder="DELETE"
              placeholderTextColor="#9C8A8C"
              className="h-11 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3.5 text-sm font-bold text-[#1E1113]"
            />
          </View>

          <PrimaryButton
            testID="delete-account-submit-button"
            label="Permanently Delete Account"
            loading={submitting}
            onPress={handleDelete}
          />
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

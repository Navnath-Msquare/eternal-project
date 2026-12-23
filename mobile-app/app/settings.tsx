import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { MobileBottomNav } from '../src/components/MobileBottomNav';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import {
  fetchPublicAppContent,
  updateNotificationPreference,
  type PublicAppContent,
} from '../src/services/appContentService';
import { colors } from '../src/theme';
import { safeGoBack } from '../src/utils/navigation';

export default function SettingsScreen() {
  const router = useRouter();
  const { user, logout } = useMobileAuth();

  const [pushEnabled, setPushEnabled] = useState(true);
  const [content, setContent] = useState<PublicAppContent | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    void fetchPublicAppContent().then(setContent);
  }, []);

  const handleTogglePush = async (next: boolean) => {
    setPushEnabled(next);
    if (user?.uid) {
      try {
        await updateNotificationPreference(user.uid, next);
      } catch {
        // Keep responsive toggle even if offline
      }
    }
  };

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
      router.replace('/login');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <ScreenContainer fullBleed className="bg-[#FAF4EC]">
      {/* Deep Burgundy Header (Screen 19) */}
      <View className="flex-row items-center justify-between bg-[#420C14] px-5 pt-3 pb-4">
        <Pressable
          onPress={() => safeGoBack(router, '/home')}
          className="h-9 w-9 items-center justify-center rounded-full bg-[#29070C]/70"
        >
          <Ionicons name="arrow-back" size={19} color="#FAF4EC" />
        </Pressable>
        <Text className="text-lg font-bold text-[#FAF4EC]">Settings</Text>
        <View className="h-9 w-9" />
      </View>

      <View className="flex-1 justify-between px-5">
        <ScrollView contentContainerStyle={{ paddingVertical: 16, gap: 12 }} showsVerticalScrollIndicator={false}>
          {user?.phoneNumber && (
            <View className="flex-row items-center gap-3 rounded-2xl border border-[#E5D8C9] bg-white p-4">
              <View className="h-10 w-10 items-center justify-center rounded-full bg-[#F3E9DE]">
                <Ionicons name="call-outline" size={18} color="#4A0E17" />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-semibold text-[#6B585B]">Verified Phone</Text>
                <Text className="mt-0.5 text-sm font-bold text-[#1E1113]">{user.phoneNumber}</Text>
              </View>
              <Ionicons name="checkmark-circle" size={18} color="#059669" />
            </View>
          )}

          {/* Account & Edit Profile */}
          <View className="overflow-hidden rounded-2xl border border-[#E5D8C9] bg-white">
            <Pressable
              onPress={() => router.push('/edit-profile')}
              className="flex-row items-center justify-between border-b border-[#F3E9DE] p-4 active:bg-[#FAF4EC]"
            >
              <View className="flex-row items-center gap-3">
                <View className="h-9 w-9 items-center justify-center rounded-full bg-[#F3E9DE]">
                  <Ionicons name="person-outline" size={18} color="#4A0E17" />
                </View>
                <View>
                  <Text className="text-sm font-bold text-[#1E1113]">Account</Text>
                  <Text className="text-xs text-[#6B585B]">Edit profile, photos & preferences</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#9C8A8C" />
            </Pressable>

            <View className="flex-row items-center justify-between border-b border-[#F3E9DE] p-4">
              <View className="flex-1 flex-row items-center gap-3 pr-3">
                <View className="h-9 w-9 items-center justify-center rounded-full bg-[#F3E9DE]">
                  <Ionicons name="notifications-outline" size={18} color="#4A0E17" />
                </View>
                <View className="flex-1">
                  <Text className="text-sm font-bold text-[#1E1113]">Notifications</Text>
                  <Text className="text-xs text-[#6B585B]">Messages, likes & matches</Text>
                </View>
              </View>
              <Switch
                testID="settings-push-switch"
                value={pushEnabled}
                onValueChange={handleTogglePush}
                trackColor={{ false: '#E5D8C9', true: '#D8AC5D' }}
                thumbColor={pushEnabled ? '#4A0E17' : '#FAF4EC'}
              />
            </View>

            <Pressable
              testID="settings-blocked-link"
              onPress={() => router.push('/blocked-users')}
              className="flex-row items-center justify-between border-b border-[#F3E9DE] p-4 active:bg-[#FAF4EC]"
            >
              <View className="flex-row items-center gap-3">
                <View className="h-9 w-9 items-center justify-center rounded-full bg-[#F3E9DE]">
                  <Ionicons name="shield-checkmark-outline" size={18} color="#4A0E17" />
                </View>
                <View>
                  <Text className="text-sm font-bold text-[#1E1113]">Privacy & Safety</Text>
                  <Text className="text-xs text-[#6B585B]">Block contacts, blocked users & protection</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#9C8A8C" />
            </Pressable>

            <Pressable
              testID="settings-premium-link"
              onPress={() => router.push('/premium')}
              className="flex-row items-center justify-between border-b border-[#F3E9DE] bg-[#FAF4EC]/50 p-4 active:bg-[#F3E9DE]"
            >
              <View className="flex-row items-center gap-3">
                <View className="h-9 w-9 items-center justify-center rounded-full bg-[#D8AC5D]/30">
                  <Ionicons name="sparkles" size={18} color="#4A0E17" />
                </View>
                <View>
                  <Text className="text-sm font-bold text-[#4A0E17]">Subscription</Text>
                  <Text className="text-xs text-[#6B585B]">Manage Eternal Lite, Plus & Gold</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#4A0E17" />
            </Pressable>

            <Pressable
              testID="settings-privacy-policy-link"
              onPress={() => router.push('/privacy-policy' as Href)}
              className="flex-row items-center justify-between border-b border-[#F3E9DE] p-4 active:bg-[#FAF4EC]"
            >
              <View className="flex-row items-center gap-3">
                <View className="h-9 w-9 items-center justify-center rounded-full bg-[#F3E9DE]">
                  <Ionicons name="document-text-outline" size={18} color="#4A0E17" />
                </View>
                <View>
                  <Text className="text-sm font-bold text-[#1E1113]">Terms & Privacy Policy</Text>
                  <Text className="text-xs text-[#6B585B]">Data notices, IT Rules & user rights</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#9C8A8C" />
            </Pressable>

            <Pressable
              testID="settings-appeals-link"
              onPress={() => router.push('/account-appeal' as Href)}
              className="flex-row items-center justify-between border-b border-[#F3E9DE] p-4 active:bg-[#FAF4EC]"
            >
              <View className="flex-row items-center gap-3">
                <View className="h-9 w-9 items-center justify-center rounded-full bg-[#F3E9DE]">
                  <Ionicons name="help-circle-outline" size={18} color="#4A0E17" />
                </View>
                <View>
                  <Text className="text-sm font-bold text-[#1E1113]">Help & Appeals</Text>
                  <Text className="text-xs text-[#6B585B]">Account standing & ban appeals</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#9C8A8C" />
            </Pressable>

            <Pressable
              testID="settings-delete-account-link"
              onPress={() => router.push('/delete-account')}
              className="flex-row items-center justify-between p-4 active:bg-rose-50"
            >
              <View className="flex-row items-center gap-3">
                <View className="h-9 w-9 items-center justify-center rounded-full bg-rose-50">
                  <Ionicons name="trash-outline" size={18} color="#BE123C" />
                </View>
                <View>
                  <Text className="text-sm font-bold text-rose-800">Delete Account</Text>
                  <Text className="text-xs text-rose-700/75">Permanently remove profile and data</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#BE123C" />
            </Pressable>
          </View>

          {content && (
            <View className="gap-1.5 rounded-2xl border border-[#E5D8C9] bg-white p-4">
              <Text className="text-xs font-bold uppercase tracking-wider text-[#9C8A8C]">
                Terms & Support
              </Text>
              <Text className="text-xs text-[#6B585B]">Support: {content.supportInfo}</Text>
              <Text className="text-xs text-[#6B585B]">Terms: {content.termsAndConditions}</Text>
              <Text className="text-xs text-[#6B585B]">Privacy: {content.privacyPolicy}</Text>
            </View>
          )}

          <PrimaryButton
            testID="settings-logout-button"
            label="Log Out"
            loading={signingOut}
            onPress={handleLogout}
          />
        </ScrollView>

        <MobileBottomNav active="settings" />
      </View>
    </ScreenContainer>
  );
}

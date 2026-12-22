import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { MobileBottomNav } from '../src/components/MobileBottomNav';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import {
  loadUserProfileAndPreferences,
  type UserPreferencesDetails,
  type UserProfileDetails,
} from '../src/services/profileService';
import { colors } from '../src/theme';

const profileCacheByUid = new Map<
  string,
  { profile: UserProfileDetails; preferences: UserPreferencesDetails }
>();

export default function ProfileScreen() {
  const router = useRouter();
  const { user, profile: authProfile, isConfigured } = useMobileAuth();
  const cachedProfile = user?.uid ? profileCacheByUid.get(user.uid) : undefined;

  const [profile, setProfile] = useState<UserProfileDetails | null>(cachedProfile?.profile ?? null);
  const [preferences, setPreferences] = useState<UserPreferencesDetails | null>(
    cachedProfile?.preferences ?? null
  );
  const [loading, setLoading] = useState(Boolean(user?.uid && isConfigured) && !cachedProfile);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (silent = false) => {
    if (!user?.uid || !isConfigured) {
      setLoading(false);
      return;
    }
    if (!silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await loadUserProfileAndPreferences(user.uid);
      profileCacheByUid.set(user.uid, data);
      setProfile(data.profile);
      setPreferences(data.preferences);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Failed to load profile.');
      }
    } finally {
      setLoading(false);
    }
  }, [isConfigured, user?.uid]);

  useFocusEffect(
    useCallback(() => {
      void loadData(Boolean(cachedProfile));
    }, [cachedProfile, loadData])
  );

  const displayName =
    profile?.displayName || authProfile?.firstName || 'Your Profile';
  const completion = profile?.profileCompletion ?? 0;
  const verificationStatus = profile?.verificationStatus ?? 'unsubmitted';
  const selfieImageUri =
    profile?.selfieVerification?.thumbnailUrl ||
    (profile?.selfieVerification?.mediaKind !== 'video'
      ? profile?.selfieVerification?.url
      : null) ||
    null;

  return (
    <ScreenContainer className="bg-[#FAF4EC]">
      <View className="flex-1 justify-between">
        <ScrollView
          contentContainerStyle={{ paddingVertical: 16, gap: 16 }}
          showsVerticalScrollIndicator={false}
        >
          <View className="flex-row items-center justify-between">
            <Pressable
              onPress={() => router.replace('/home')}
              className="h-10 w-10 items-center justify-center rounded-full border border-[#E5D8C9] bg-white"
            >
              <Ionicons name="arrow-back" size={18} color="#1E1113" />
            </Pressable>
            <Text className="text-lg font-bold text-[#1E1113]">My Profile</Text>
            <Pressable
              testID="profile-refresh-button"
              onPress={() => void loadData(false)}
              className="h-10 w-10 items-center justify-center rounded-full border border-[#E5D8C9] bg-white"
              accessibilityLabel="Refresh profile"
            >
              <Ionicons name="refresh" size={18} color="#4A0E17" />
            </Pressable>
          </View>

          {loading && (
            <View className="items-center py-8">
              <ActivityIndicator size="large" color="#4A0E17" />
            </View>
          )}

          {error && (
            <View className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5">
              <Text className="text-xs font-medium text-rose-800">{error}</Text>
            </View>
          )}

          {/* Centered Profile Hero Card (Screen 18) */}
          <View className="items-center rounded-3xl border border-[#E5D8C9] bg-white p-6 shadow-xs">
            <View className="h-28 w-28 overflow-hidden rounded-full border-2 border-[#D8AC5D] bg-[#F3E9DE]">
              {profile?.photos?.[0]?.url ? (
                <Image source={{ uri: profile.photos[0].url }} className="h-full w-full" resizeMode="cover" />
              ) : (
                <View className="h-full w-full items-center justify-center">
                  <Ionicons name="person" size={44} color="#4A0E17" />
                </View>
              )}
            </View>

            <View className="mt-4 flex-row items-center gap-1.5">
              <Text className="text-2xl font-bold text-[#1E1113]">
                {displayName}
                {profile?.age ? `, ${profile.age}` : ''}
              </Text>
              {profile?.isVerified && (
                <Ionicons name="checkmark-circle" size={20} color="#2563EB" />
              )}
            </View>

            <Text className="mt-1 text-xs font-medium text-[#6B585B]">
              {profile?.location.city
                ? `${profile.location.city}${profile.location.country ? `, ${profile.location.country}` : ''}`
                : 'Add your city and photos to complete your profile.'}
            </Text>

            <View className="mt-4 w-full">
              <View className="mb-1.5 flex-row items-center justify-between">
                <Text className="text-xs font-semibold text-[#6B585B]">Profile strength</Text>
                <Text testID="profile-completion-percent" className="text-xs font-bold text-[#4A0E17]">
                  {completion}% Complete
                </Text>
              </View>
              <View className="h-2 w-full overflow-hidden rounded-full bg-[#F3E9DE]">
                <View
                  style={{ width: `${completion}%` }}
                  className="h-full rounded-full bg-[#4A0E17]"
                />
              </View>
            </View>

            <View className="mt-5 w-full flex-row gap-3">
              <View className="flex-1">
                <PrimaryButton
                  testID="profile-edit-button"
                  label="Edit profile"
                  onPress={() => router.push('/edit-profile')}
                />
              </View>
              <View className="flex-1">
                <PrimaryButton
                  testID="profile-verify-button"
                  label={profile?.isVerified ? 'Verified' : 'Verify Selfie'}
                  variant="secondary"
                  onPress={() => router.push('/verification')}
                />
              </View>
            </View>
          </View>

          {/* Verification Status Banner & Captured Selfie Image */}
          <View className="rounded-2xl border border-[#D8AC5D]/40 bg-[#F3E9DE] p-4">
            <View className="flex-row items-center gap-3.5">
              {selfieImageUri ? (
                <View className="h-16 w-16 overflow-hidden rounded-2xl border-2 border-emerald-500 bg-[#FAF4EC]">
                  <Image
                    testID="profile-selfie-image"
                    source={{ uri: selfieImageUri }}
                    className="h-full w-full"
                    resizeMode="cover"
                  />
                </View>
              ) : (
                <View className="h-16 w-16 items-center justify-center rounded-2xl border border-dashed border-[#D8AC5D] bg-[#FAF4EC]">
                  <Ionicons name="camera-outline" size={24} color="#4A0E17" />
                </View>
              )}
              <View className="flex-1">
                <Text className="text-xs font-bold uppercase tracking-wider text-[#6B585B]">
                  Selfie Verification
                </Text>
                <Text
                  testID="profile-verification-status"
                  className={[
                    'mt-1 text-base font-bold',
                    verificationStatus === 'approved' || profile?.isVerified
                      ? 'text-emerald-700'
                      : 'text-[#4A0E17]',
                  ].join(' ')}
                >
                  Status:{' '}
                  {verificationStatus === 'approved' || profile?.isVerified
                    ? 'VERIFIED'
                    : verificationStatus.toUpperCase()}
                </Text>
                {selfieImageUri ? (
                  <Text className="mt-0.5 text-xs font-medium text-emerald-800">
                    Selfie image saved to your profile
                  </Text>
                ) : (
                  <Text className="mt-0.5 text-xs text-[#6B585B]">
                    Take a live selfie to verify your identity
                  </Text>
                )}
              </View>
            </View>
            {verificationStatus === 'rejected' && profile?.verificationRejectionReason && (
              <Text className="mt-2 text-xs text-rose-700">
                Reason: {profile.verificationRejectionReason}
              </Text>
            )}
          </View>

          {/* About Me, Interests & Preferences */}
          <View className="gap-3 rounded-3xl border border-[#E5D8C9] bg-white p-5">
            <Text className="text-base font-bold text-[#1E1113]">About me</Text>
            <Text className="text-sm leading-6 text-[#6B585B]">
              {profile?.bio || 'No bio added yet.'}
            </Text>

            {profile && profile.interests.length > 0 && (
              <View className="mt-1">
                <Text className="mb-2 text-sm font-bold text-[#1E1113]">Interests</Text>
                <View className="flex-row flex-wrap gap-2">
                  {profile.interests.map((interest) => (
                    <View key={interest} className="rounded-full border border-[#E5D8C9] bg-[#FAF4EC] px-3 py-1">
                      <Text className="text-xs font-semibold text-[#4A0E17]">{interest}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {preferences && (
              <View className="mt-2 border-t border-[#E5D8C9] pt-3">
                <Text className="text-xs font-bold uppercase tracking-wider text-[#9C8A8C]">
                  Dating Preferences
                </Text>
                <Text className="mt-1 text-sm font-medium text-[#6B585B]">
                  Ages {preferences.minAge}–{preferences.maxAge} • Within {preferences.maxDistanceKm} km
                </Text>
              </View>
            )}
          </View>

          {/* Photos */}
          <View className="rounded-3xl border border-[#E5D8C9] bg-white p-5">
            <Text className="mb-3 text-base font-bold text-[#1E1113]">
              Photos ({profile?.photos.length ?? 0}/6)
            </Text>
            {profile && profile.photos.length > 0 ? (
              <View className="flex-row flex-wrap gap-2.5">
                {profile.photos.map((photo) => (
                  <Image
                    key={photo.id}
                    source={{ uri: photo.url }}
                    className="h-24 w-24 rounded-2xl bg-[#F3E9DE]"
                  />
                ))}
              </View>
            ) : (
              <Text className="text-sm text-[#6B585B]">
                No photos added yet. Tap Edit profile to upload your photos.
              </Text>
            )}
          </View>
        </ScrollView>

        <MobileBottomNav active="profile" />
      </View>
    </ScreenContainer>
  );
}

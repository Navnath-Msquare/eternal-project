import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { MobileBottomNav } from '../src/components/MobileBottomNav';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import { sendSwipeAction } from '../src/services/discoveryService';
import { fetchLikesYou, type LikesYouItem } from '../src/services/matchesService';
import { useScreenshotProtection } from '../src/services/privacyService';
import { colors } from '../src/theme';

const likesCacheByUid = new Map<
  string,
  { likes: LikesYouItem[]; totalCount: number; canReveal: boolean }
>();

export default function LikesYouScreen() {
  const router = useRouter();
  const { user, isConfigured } = useMobileAuth();
  const screenshotProtected = useScreenshotProtection(true, 'eternal-likes');
  const cachedLikes = user?.uid ? likesCacheByUid.get(user.uid) : undefined;

  const [likes, setLikes] = useState<LikesYouItem[]>(cachedLikes?.likes ?? []);
  const [totalCount, setTotalCount] = useState(cachedLikes?.totalCount ?? 0);
  const [canReveal, setCanReveal] = useState(cachedLikes?.canReveal ?? false);
  const [loading, setLoading] = useState(Boolean(isConfigured) && !cachedLikes);
  const [error, setError] = useState<string | null>(null);

  const loadLikes = useCallback(async (silent = false) => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }
    if (!silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetchLikesYou();
      if (user?.uid) {
        likesCacheByUid.set(user.uid, {
          likes: res.likes,
          totalCount: res.totalCount,
          canReveal: res.canRevealProfiles,
        });
      }
      setLikes(res.likes);
      setTotalCount(res.totalCount);
      setCanReveal(res.canRevealProfiles);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Unable to load Likes You.');
      }
    } finally {
      setLoading(false);
    }
  }, [isConfigured, user?.uid]);

  const [likingBackUid, setLikingBackUid] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void loadLikes(Boolean(cachedLikes));
    }, [cachedLikes, loadLikes])
  );

  const handleLikeBack = async (targetUid: string) => {
    if (likingBackUid) return;
    setLikingBackUid(targetUid);
    setError(null);
    try {
      const res = await sendSwipeAction(targetUid, 'like');
      setLikes((prev) => prev.filter((item) => item.uid !== targetUid));
      setTotalCount((prev) => Math.max(0, prev - 1));
      if (res.matched && res.matchId) {
        router.push(`/chat/${res.matchId}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to like back.');
    } finally {
      setLikingBackUid(null);
    }
  };

  const [activeTab, setActiveTab] = useState<'new' | 'top'>('new');
  const visibleLikes =
    activeTab === 'top' ? likes.filter((l, i) => l.revealed || i < 4) : likes;

  return (
    <ScreenContainer className="bg-[#FAF4EC]">
      <View className="flex-1 justify-between">
        <View className="pt-3 pb-2">
          <View className="flex-row items-center justify-between">
            <View>
              <View className="flex-row items-center gap-2">
                <Text className="text-2xl font-bold text-[#1E1113]">Likes You</Text>
                <View
                  testID="likes-screenshot-protection-badge"
                  className="flex-row items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5"
                >
                  <Ionicons name="shield-checkmark" size={12} color="#059669" />
                  <Text className="text-[10px] font-bold text-emerald-800">
                    {screenshotProtected ? 'Screenshots Blocked' : 'Privacy Shield'}
                  </Text>
                </View>
              </View>
              <Text className="mt-0.5 text-xs font-semibold text-[#4A0E17]">
                {totalCount} {totalCount === 1 ? 'person likes' : 'people like'} you
              </Text>
            </View>
            <Pressable
              onPress={() => void loadLikes(false)}
              className="h-10 w-10 items-center justify-center rounded-full border border-[#E5D8C9] bg-white"
            >
              <Ionicons name="refresh" size={18} color="#4A0E17" />
            </Pressable>
          </View>

          {/* New / Top Picks Pill Switcher (Screen 14) */}
          <View className="mt-3 flex-row rounded-full border border-[#E5D8C9] bg-white p-1">
            <Pressable
              onPress={() => setActiveTab('new')}
              className={[
                'flex-1 items-center rounded-full py-2',
                activeTab === 'new' ? 'bg-[#4A0E17]' : 'bg-transparent',
              ].join(' ')}
            >
              <Text className={activeTab === 'new' ? 'text-xs font-bold text-[#FAF4EC]' : 'text-xs font-semibold text-[#6B585B]'}>
                New
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setActiveTab('top')}
              className={[
                'flex-1 items-center rounded-full py-2',
                activeTab === 'top' ? 'bg-[#4A0E17]' : 'bg-transparent',
              ].join(' ')}
            >
              <Text className={activeTab === 'top' ? 'text-xs font-bold text-[#FAF4EC]' : 'text-xs font-semibold text-[#6B585B]'}>
                Top Picks
              </Text>
            </Pressable>
          </View>
        </View>

        {error && (
          <View className="mb-3 rounded-2xl border border-rose-300 bg-rose-50 p-3">
            <Text className="text-xs font-medium text-rose-800">{error}</Text>
          </View>
        )}

        <ScrollView className="flex-1" contentContainerStyle={{ gap: 10, paddingBottom: 16 }}>
          {!canReveal && totalCount > 0 && (
            <View testID="likes-you-upsell" className="gap-3 rounded-3xl border border-[#D8AC5D]/50 bg-[#29070C] p-5">
              <Text className="text-base font-bold text-[#F3D693]">
                {totalCount} people already liked you!
              </Text>
              <Text className="text-xs leading-5 text-[#FAF4EC]/85">
                Upgrade to Eternal Plus or Gold to reveal everyone who liked your profile.
              </Text>
              <PrimaryButton label="See Premium Plans" variant="gold" onPress={() => router.push('/premium')} />
            </View>
          )}

          {loading ? (
            <ActivityIndicator size="large" color="#4A0E17" />
          ) : visibleLikes.length === 0 ? (
            <View className="items-center gap-3 rounded-3xl border border-[#E5D8C9] bg-white p-8">
              <View className="h-14 w-14 items-center justify-center rounded-full bg-[#F3E9DE]">
                <Ionicons name="heart-outline" size={30} color="#4A0E17" />
              </View>
              <Text className="text-lg font-bold text-[#1E1113]">No Incoming Likes Yet</Text>
              <Text className="text-center text-sm text-[#6B585B]">
                Complete your profile and keep discovering nearby people.
              </Text>
            </View>
          ) : (
            <View className="gap-2.5">
              {visibleLikes.map((item, idx) => (
                <View
                  key={item.uid ?? `locked-${idx}`}
                  className="flex-row items-center gap-3.5 rounded-2xl border border-[#E5D8C9] bg-white p-3.5 shadow-2xs"
                >
                  {item.revealed && item.photoUrl ? (
                    <Image source={{ uri: item.photoUrl }} className="h-14 w-14 rounded-full bg-[#F3E9DE]" />
                  ) : (
                    <View className="h-14 w-14 items-center justify-center rounded-full border border-[#E5D8C9] bg-[#F3E9DE]">
                      <Ionicons
                        name={item.revealed ? 'person' : 'lock-closed'}
                        size={22}
                        color="#4A0E17"
                      />
                    </View>
                  )}

                  <View className="min-w-0 flex-1">
                    <Text className="text-base font-bold text-[#1E1113]">
                      {item.displayName}
                      {item.age ? `, ${item.age}` : ''}
                    </Text>
                    <Text className="mt-0.5 text-xs text-[#6B585B]">
                      {item.revealed ? item.city || 'Nearby' : 'Upgrade to reveal profile'}
                    </Text>
                  </View>

                  {item.revealed && item.uid ? (
                    <Pressable
                      disabled={likingBackUid === item.uid}
                      onPress={() => void handleLikeBack(item.uid!)}
                      className="h-10 w-10 items-center justify-center rounded-full bg-[#8B1A26] active:opacity-80 disabled:opacity-50"
                      accessibilityLabel={`Like ${item.displayName} back`}
                    >
                      {likingBackUid === item.uid ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Ionicons name="heart" size={18} color="#FFFFFF" />
                      )}
                    </Pressable>
                  ) : (
                    <View className="h-10 w-10 items-center justify-center rounded-full bg-[#F3E9DE]">
                      <Ionicons name="heart" size={18} color="#8B1A26" />
                    </View>
                  )}
                </View>
              ))}
            </View>
          )}
        </ScrollView>

        <MobileBottomNav active="likes-you" />
      </View>
    </ScreenContainer>
  );
}

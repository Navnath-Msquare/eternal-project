import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { MobileBottomNav } from '../src/components/MobileBottomNav';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import { fetchMyMatches, type MatchSummary } from '../src/services/matchesService';
import { colors } from '../src/theme';

const matchesCacheByUid = new Map<string, MatchSummary[]>();

export default function MatchesScreen() {
  const router = useRouter();
  const { user, isConfigured } = useMobileAuth();
  const cachedMatches = user?.uid ? matchesCacheByUid.get(user.uid) : undefined;

  const [matches, setMatches] = useState<MatchSummary[]>(cachedMatches ?? []);
  const [loading, setLoading] = useState(Boolean(isConfigured) && !cachedMatches);
  const [error, setError] = useState<string | null>(null);

  const loadMatches = useCallback(async (silent = false) => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }
    if (!silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const list = await fetchMyMatches();
      if (user?.uid) {
        matchesCacheByUid.set(user.uid, list);
      }
      setMatches(list);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Unable to load matches.');
      }
    } finally {
      setLoading(false);
    }
  }, [isConfigured, user?.uid]);

  useFocusEffect(
    useCallback(() => {
      void loadMatches(Boolean(cachedMatches));
    }, [cachedMatches, loadMatches])
  );

  const [activeTab, setActiveTab] = useState<'all' | 'conversations'>('all');
  const visibleMatches =
    activeTab === 'conversations'
      ? matches.filter((m) => Boolean(m.lastMessageText?.trim()))
      : matches;

  return (
    <ScreenContainer className="bg-[#FAF4EC]">
      <View className="flex-1 justify-between">
        <View className="pt-3 pb-2">
          <View className="flex-row items-center justify-between">
            <Text className="text-2xl font-bold text-[#1E1113]">Matches</Text>
            <Pressable
              testID="matches-refresh-button"
              onPress={() => void loadMatches(false)}
              className="h-10 w-10 items-center justify-center rounded-full border border-[#E5D8C9] bg-white"
            >
              <Ionicons name="refresh" size={18} color="#4A0E17" />
            </Pressable>
          </View>

          {/* All / Conversations Pill Tabs (Screen 16) */}
          <View className="mt-3 flex-row rounded-full border border-[#E5D8C9] bg-white p-1">
            <Pressable
              onPress={() => setActiveTab('all')}
              className={[
                'flex-1 items-center rounded-full py-2',
                activeTab === 'all' ? 'bg-[#4A0E17]' : 'bg-transparent',
              ].join(' ')}
            >
              <Text className={activeTab === 'all' ? 'text-xs font-bold text-[#FAF4EC]' : 'text-xs font-semibold text-[#6B585B]'}>
                All ({matches.length})
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setActiveTab('conversations')}
              className={[
                'flex-1 items-center rounded-full py-2',
                activeTab === 'conversations' ? 'bg-[#4A0E17]' : 'bg-transparent',
              ].join(' ')}
            >
              <Text className={activeTab === 'conversations' ? 'text-xs font-bold text-[#FAF4EC]' : 'text-xs font-semibold text-[#6B585B]'}>
                Conversations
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
          {loading ? (
            <ActivityIndicator size="large" color="#4A0E17" />
          ) : visibleMatches.length === 0 ? (
            <View testID="matches-empty-state" className="items-center gap-3 rounded-3xl border border-[#E5D8C9] bg-white p-8">
              <View className="h-14 w-14 items-center justify-center rounded-full bg-[#F3E9DE]">
                <Ionicons name="chatbubbles-outline" size={30} color="#4A0E17" />
              </View>
              <Text className="text-lg font-bold text-[#1E1113]">
                {activeTab === 'conversations' && matches.length > 0 ? 'No Conversations Yet' : 'No Matches Yet'}
              </Text>
              <Text className="text-center text-sm text-[#6B585B]">
                Keep swiping in Discover. When two people like each other, your match appears here permanently.
              </Text>
              <View className="mt-1 w-full">
                <PrimaryButton label="Go to Discover" variant="gold" onPress={() => router.replace('/home')} />
              </View>
            </View>
          ) : (
            visibleMatches.map((match) => (
              <Pressable
                key={match.matchId}
                testID={`match-item-${match.matchId}`}
                onPress={() => router.push(`/chat/${match.matchId}`)}
                className="flex-row items-center gap-3.5 rounded-2xl border border-[#E5D8C9] bg-white p-3.5 active:bg-[#F3E9DE]"
              >
                {match.otherUser.photoUrl ? (
                  <Image
                    source={{ uri: match.otherUser.photoUrl }}
                    className="h-14 w-14 rounded-full bg-[#F3E9DE]"
                  />
                ) : (
                  <View className="h-14 w-14 items-center justify-center rounded-full bg-[#F3E9DE]">
                    <Ionicons name="person" size={24} color="#4A0E17" />
                  </View>
                )}

                <View className="min-w-0 flex-1">
                  <View className="flex-row items-center gap-1.5">
                    <Text className="truncate text-base font-bold text-[#1E1113]">
                      {match.otherUser.displayName}
                      {match.otherUser.age ? `, ${match.otherUser.age}` : ''}
                    </Text>
                    {match.otherUser.isVerified && (
                      <Ionicons name="checkmark-circle" size={16} color="#2563EB" />
                    )}
                  </View>
                  <Text numberOfLines={1} className="mt-0.5 text-sm text-[#6B585B]">
                    {match.lastMessageText || 'Say hello — start the conversation!'}
                  </Text>
                </View>

                {match.unreadCount > 0 ? (
                  <View className="min-w-[24px] items-center justify-center rounded-full bg-[#4A0E17] px-2 py-0.5">
                    <Text className="text-xs font-bold text-[#FAF4EC]">{match.unreadCount}</Text>
                  </View>
                ) : (
                  <Ionicons name="chevron-forward" size={18} color="#9C8A8C" />
                )}
              </Pressable>
            ))
          )}
        </ScrollView>

        <MobileBottomNav active="matches" />
      </View>
    </ScreenContainer>
  );
}

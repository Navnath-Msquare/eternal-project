import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Linking,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MobileBottomNav } from '../src/components/MobileBottomNav';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ReportModal } from '../src/components/ReportModal';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { INTEREST_OPTIONS } from '../src/constants/profile';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import {
  fetchDiscoveryFeed,
  sendSwipeAction,
  type DiscoveryCard,
  type DiscoveryFeedResponse,
  type DiscoveryFilters,
} from '../src/services/discoveryService';
import {
  GENDER_OPTIONS,
  getOnboardingNextRoute,
  isOnboardingFinished,
  type GenderOption,
} from '../src/services/phoneAuth';
import { useScreenshotProtection } from '../src/services/privacyService';
import {
  getSilentCurrentLocationIfPermitted,
  persistSilentLocationToProfile,
  saveUserPreferences,
  syncCurrentLocationToProfile,
} from '../src/services/profileService';
import { blockUserAccount } from '../src/services/safetyService';
import { colors } from '../src/theme';

const discoveryCacheByUid = new Map<string, DiscoveryFeedResponse>();

export default function HomeScreen() {
  const router = useRouter();
  const {
    user,
    profile: authProfile,
    authLoading,
    isConfigured,
    refreshProfile,
    logout,
  } = useMobileAuth();
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const cachedFeed = user?.uid ? discoveryCacheByUid.get(user.uid) : undefined;

  const [cards, setCards] = useState<DiscoveryCard[]>(cachedFeed?.profiles ?? []);
  const [likesRemaining, setLikesRemaining] = useState(cachedFeed?.likesRemainingToday ?? 20);
  const [dailyLimit, setDailyLimit] = useState(cachedFeed?.dailyLikeLimit ?? 20);
  const [loading, setLoading] = useState(Boolean(isConfigured) && !cachedFeed);
  const [swiping, setSwiping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limitReachedMessage, setLimitReachedMessage] = useState<string | null>(null);
  const [faceVerificationRequired, setFaceVerificationRequired] = useState(false);
  const [subscriptionTier, setSubscriptionTier] = useState<'free' | 'lite' | 'plus' | 'gold'>('free');
  const [activeCity, setActiveCity] = useState('');
  const [locationActive, setLocationActive] = useState(false);
  const [locating, setLocating] = useState(false);
  const screenshotProtected = useScreenshotProtection(true, 'eternal-discover');

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [detailsCard, setDetailsCard] = useState<DiscoveryCard | null>(null);
  const [reportTarget, setReportTarget] = useState<DiscoveryCard | null>(null);
  const [matchPopup, setMatchPopup] = useState<{
    matchId: string;
    otherUser: DiscoveryCard;
  } | null>(null);

  const [filters, setFilters] = useState<DiscoveryFilters>({
    interestedIn: ['woman', 'man'],
    minAge: 18,
    maxAge: 35,
    maxDistanceKm: 50,
    interests: [],
    nearMeOnly: false,
  });
  const [minAgeInput, setMinAgeInput] = useState('18');
  const [maxAgeInput, setMaxAgeInput] = useState('35');
  const [distanceInput, setDistanceInput] = useState('50');
  const hasManualFilterOverrideRef = useRef(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [customCityInput, setCustomCityInput] = useState('');
  const [topLocationSearch, setTopLocationSearch] = useState('');
  const [locationPromptBanner, setLocationPromptBanner] = useState<{
    message: string;
    openSettings: boolean;
  } | null>(null);
  const topLocationInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const filtersRef = useRef<DiscoveryFilters>(filters);
  filtersRef.current = filters;
  const lastFeedFetchAtRef = useRef(0);

  const pan = useRef(new Animated.ValueXY()).current;

  const accountStatus = authProfile?.accountStatus ?? 'active';

  const loadFeed = useCallback(
    async (activeFilters: DiscoveryFilters = filtersRef.current, silent = false) => {
      if (!isConfigured) {
        setLoading(false);
        return;
      }
      lastFeedFetchAtRef.current = Date.now();
      if (!silent) {
        setLoading(true);
      }
      setError(null);
      try {
        const requestPayload: Partial<DiscoveryFilters> = hasManualFilterOverrideRef.current
          ? activeFilters
          : {
              ...(activeFilters.originLat !== undefined
                ? { originLat: activeFilters.originLat, originLng: activeFilters.originLng }
                : {}),
              ...(activeFilters.nearMeOnly ? { nearMeOnly: true } : { nearMeOnly: false }),
              ...(activeFilters.interests.length > 0
                ? { interests: activeFilters.interests }
                : {}),
              ...(activeFilters.verifiedOnly ? { verifiedOnly: true } : {}),
              ...(activeFilters.customCity ? { customCity: activeFilters.customCity } : {}),
            };
        const res = await fetchDiscoveryFeed(requestPayload);
        if (user?.uid) {
          discoveryCacheByUid.set(user.uid, res);
        }
        setCards(res.profiles);
        setLikesRemaining(res.likesRemainingToday);
        setDailyLimit(res.dailyLikeLimit);
        setFaceVerificationRequired(res.faceVerificationRequired === true);
        setSubscriptionTier(res.subscriptionStatus ?? 'free');
        if (typeof res.activeCity === 'string') setActiveCity(res.activeCity);
        if (typeof res.locationActive === 'boolean') setLocationActive(res.locationActive);
        if (!hasManualFilterOverrideRef.current && res.appliedPreferences) {
          const applied = res.appliedPreferences;
          setFilters((prev) => {
            const nextInterestedIn =
              applied.interestedIn.length > 0 ? applied.interestedIn : prev.interestedIn;
            const sameInterested =
              prev.interestedIn.length === nextInterestedIn.length &&
              prev.interestedIn.every((v, idx) => v === nextInterestedIn[idx]);
            if (
              sameInterested &&
              prev.minAge === applied.minAge &&
              prev.maxAge === applied.maxAge &&
              prev.maxDistanceKm === applied.maxDistanceKm
            ) {
              return prev;
            }
            return {
              ...prev,
              interestedIn: nextInterestedIn,
              minAge: applied.minAge,
              maxAge: applied.maxAge,
              maxDistanceKm: applied.maxDistanceKm,
            };
          });
          setMinAgeInput(String(applied.minAge));
          setMaxAgeInput(String(applied.maxAge));
          setDistanceInput(String(applied.maxDistanceKm));
        }
        setLimitReachedMessage(
          res.likesRemainingToday === 0
            ? `You've used all ${res.dailyLikeLimit} daily likes. Come back tomorrow or upgrade to Premium.`
            : null
        );
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Unable to load discovery feed.');
        }
      } finally {
        setLoading(false);
      }
    },
    [isConfigured, user?.uid]
  );

  useEffect(() => {
    if (!isConfigured || authLoading || !user || !authProfile) {
      return;
    }
    if (!isOnboardingFinished(authProfile)) {
      router.replace(getOnboardingNextRoute(authProfile) as Href);
    }
  }, [authLoading, authProfile, isConfigured, router, user]);

  useEffect(() => {
    let active = true;
    // Fetch discovery immediately without stalling on GPS hardware.
    void loadFeed(filtersRef.current, Boolean(cachedFeed));

    if (isConfigured) {
      void getSilentCurrentLocationIfPermitted().then((silentLoc) => {
        if (!active) return;
        if (
          silentLoc.granted &&
          silentLoc.exactLat !== undefined &&
          silentLoc.exactLng !== undefined
        ) {
          const nextFilters: DiscoveryFilters = {
            ...filtersRef.current,
            originLat: silentLoc.exactLat,
            originLng: silentLoc.exactLng,
          };
          if (silentLoc.city) setActiveCity(silentLoc.city);
          setLocationActive(true);
          setFilters(nextFilters);
          if (user?.uid) {
            void persistSilentLocationToProfile(user.uid, {
              city: silentLoc.city,
              country: silentLoc.country,
              exactLat: silentLoc.exactLat,
              exactLng: silentLoc.exactLng,
            });
          }
          void loadFeed(nextFilters, true);
        }
      });
    }

    return () => {
      active = false;
    };
  }, [isConfigured, loadFeed]);

  useFocusEffect(
    useCallback(() => {
      if (isConfigured && Date.now() - lastFeedFetchAtRef.current > 1000) {
        void loadFeed(filtersRef.current, true);
      }
    }, [isConfigured, loadFeed])
  );

  const handleEnableNearMe = async () => {
    if (locating) return;
    if (filters.nearMeOnly) {
      const nextFilters: DiscoveryFilters = {
        ...filters,
        nearMeOnly: false,
      };
      setFilters(nextFilters);
      await loadFeed(nextFilters);
      return;
    }
    setLocating(true);
    setError(null);
    setLocationPromptBanner(null);
    try {
      const loc = await syncCurrentLocationToProfile(user?.uid ?? '');
      if (loc.granted && loc.exactLat !== undefined && loc.exactLng !== undefined) {
        if (loc.city) setActiveCity(loc.city);
        setLocationActive(true);
        setTopLocationSearch('');
        setCustomCityInput('');
        const nextFilters: DiscoveryFilters = {
          ...filters,
          originLat: loc.exactLat,
          originLng: loc.exactLng,
          customCity: undefined,
          nearMeOnly: true,
        };
        setFilters(nextFilters);
        await loadFeed(nextFilters);
      } else if (activeCity) {
        setTopLocationSearch('');
        setCustomCityInput('');
        const nextFilters: DiscoveryFilters = {
          ...filters,
          customCity: undefined,
          nearMeOnly: true,
        };
        setFilters(nextFilters);
        await loadFeed(nextFilters);
      } else {
        setLocationPromptBanner({
          message:
            loc.message ??
            'Location permission is not allowed. Allow Location or search your city.',
          openSettings: loc.canAskAgain === false || loc.servicesDisabled === true,
        });
      }
    } catch (err) {
      setLocationPromptBanner({
        message:
          err instanceof Error
            ? err.message
            : 'Unable to access location. Allow Location or search your city.',
        openSettings: false,
      });
    } finally {
      setLocating(false);
    }
  };

  const handleTopLocationSearch = async () => {
    const cityQuery = topLocationSearch.trim();
    setCustomCityInput(cityQuery);
    const nextFilters: DiscoveryFilters = {
      ...filters,
      customCity: cityQuery || undefined,
      nearMeOnly: cityQuery ? false : filters.nearMeOnly,
    };
    setFilters(nextFilters);
    await loadFeed(nextFilters);
  };

  const handleClearTopLocationSearch = async () => {
    setTopLocationSearch('');
    setCustomCityInput('');
    const nextFilters: DiscoveryFilters = {
      ...filters,
      customCity: undefined,
    };
    setFilters(nextFilters);
    await loadFeed(nextFilters);
  };

  const currentCard = cards[0] ?? null;

  const handleSwipe = useCallback(
    async (action: 'like' | 'pass') => {
      if (!currentCard || swiping) {
        return;
      }

      if (action === 'like' && likesRemaining <= 0) {
        setLimitReachedMessage(
          `Daily limit reached (${dailyLimit}/${dailyLimit} likes used). Upgrade to Premium or wait until tomorrow (UTC).`
        );
        Animated.spring(pan, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
        return;
      }

      setSwiping(true);
      setError(null);
      try {
        const res = await sendSwipeAction(currentCard.uid, action);
        setLikesRemaining(res.likesRemainingToday);
        setDailyLimit(res.dailyLikeLimit);
        if (res.likesRemainingToday === 0) {
          setLimitReachedMessage(
            `Daily limit reached (${res.dailyLikeLimit} likes used today).`
          );
        }

        const swipedCard = currentCard;
        setCards((prev) => prev.slice(1));
        pan.setValue({ x: 0, y: 0 });

        if (res.matched && res.matchId) {
          setMatchPopup({ matchId: res.matchId, otherUser: swipedCard });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Swipe failed.';
        if (/limit/i.test(msg)) {
          setLimitReachedMessage(msg);
          setLikesRemaining(0);
        } else {
          setError(msg);
        }
        Animated.spring(pan, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
      } finally {
        setSwiping(false);
      }
    },
    [currentCard, dailyLimit, likesRemaining, pan, swiping]
  );

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, gesture) => Math.abs(gesture.dx) > 12,
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], {
        useNativeDriver: false,
      }),
      onPanResponderRelease: (_evt, gesture) => {
        if (gesture.dx > 110) {
          void handleSwipe('like');
        } else if (gesture.dx < -110) {
          void handleSwipe('pass');
        } else {
          Animated.spring(pan, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
        }
      },
    })
  ).current;

  const handleBlockCardUser = (card: DiscoveryCard) => {
    Alert.alert(
      `Block ${card.displayName}?`,
      'They will no longer appear in your discovery feed or be able to message you.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            try {
              await blockUserAccount(card.uid, 'Blocked from discovery');
              setCards((prev) => prev.filter((c) => c.uid !== card.uid));
              setDetailsCard(null);
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Unable to block user.');
            }
          },
        },
      ]
    );
  };

  if (accountStatus === 'suspended' || accountStatus === 'banned') {
    return (
      <ScreenContainer>
        <View className="flex-1 items-center justify-center gap-4">
          <Ionicons name="ban-outline" size={52} color="#E11D48" />
          <Text className="text-center text-2xl font-bold text-ink-primary">
            Account {accountStatus === 'banned' ? 'Banned' : 'Suspended'}
          </Text>
          <Text className="text-center text-sm leading-6 text-ink-secondary">
            Your account is currently {accountStatus}. Review the exact moderation reason or submit a fair appeal.
          </Text>
          <View className="w-full gap-3">
            <PrimaryButton
              testID="home-submit-appeal-button"
              label="View Reason & Submit Appeal"
              onPress={() => router.push('/account-appeal' as Href)}
            />
            <PrimaryButton
              label={refreshingStatus ? 'Checking Status...' : 'Refresh Account Status'}
              variant="secondary"
              disabled={refreshingStatus}
              onPress={async () => {
                setRefreshingStatus(true);
                try {
                  await refreshProfile();
                } finally {
                  setRefreshingStatus(false);
                }
              }}
            />
            <PrimaryButton
              label="Log Out"
              variant="secondary"
              onPress={async () => {
                await logout();
                router.replace('/login');
              }}
            />
          </View>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <View className="flex-1 bg-[#FAF4EC]">
      {/* Deep Burgundy Top Header Bar (Screen 12) */}
      <SafeAreaView edges={['top']} className="bg-[#420C14]">
        <View className="flex-row items-center justify-between px-5 py-3">
          <View className="flex-row items-center gap-2.5">
            <Image
              source={require('../assets/eternallogo.jpg')}
              className="h-9 w-9 rounded-full border border-[#D8AC5D]/60"
              resizeMode="cover"
            />
            <View>
              <Text className="text-lg font-extrabold tracking-[2px] text-[#F3D693]">
                ETERNAL
              </Text>
              <Text testID="daily-likes-remaining" className="text-[10px] font-semibold text-[#FAF4EC]/80">
                {likesRemaining} / {dailyLimit} likes left today
              </Text>
            </View>
          </View>

          <View className="flex-row items-center gap-2">
            <Pressable
              testID="discovery-refresh-button"
              onPress={() => loadFeed(filters)}
              className="h-9 w-9 items-center justify-center rounded-full border border-[#D8AC5D]/40 bg-[#29070C]/60"
              accessibilityLabel="Refresh discovery"
            >
              <Ionicons name="refresh" size={17} color="#F3D693" />
            </Pressable>
            <Pressable
              testID="discovery-filters-button"
              onPress={() => setFiltersOpen(true)}
              className="h-9 flex-row items-center gap-1.5 rounded-full border border-[#D8AC5D]/50 bg-[#29070C]/70 px-3.5"
            >
              <Ionicons name="options-outline" size={16} color="#F3D693" />
              <Text className="text-xs font-semibold text-[#FAF4EC]">Filters</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>

      <View className="flex-1 justify-between px-5 pt-3">
        {/* Location & Screenshot Shield Pill Strip */}
        <View className="gap-2 pb-2">
          <View className="flex-row items-center justify-between gap-2">
            <Pressable
              testID="discovery-near-me-button"
              onPress={handleEnableNearMe}
              className={[
                'flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 shadow-2xs',
                filters.nearMeOnly
                  ? 'border-[#4A0E17] bg-[#4A0E17]'
                  : 'border-[#E5D8C9] bg-white',
              ].join(' ')}
            >
              <Ionicons
                name="location"
                size={13}
                color={filters.nearMeOnly ? '#F3D693' : '#4A0E17'}
              />
              <Text
                className={[
                  'text-[11px] font-semibold',
                  filters.nearMeOnly ? 'text-[#FAF4EC]' : 'text-[#4A0E17]',
                ].join(' ')}
              >
                {locating
                  ? 'Updating location...'
                  : filters.nearMeOnly
                    ? `Near Me ON${activeCity ? ` • ${activeCity}` : ''}`
                    : locationActive
                      ? `All Distances${activeCity ? ` • ${activeCity}` : ''}`
                      : 'Near Me'}
              </Text>
            </Pressable>

            <View
              testID="screenshot-protection-badge"
              className="flex-row items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1"
            >
              <Ionicons name="shield-checkmark" size={12} color="#059669" />
              <Text className="text-[10px] font-bold text-emerald-800">
                {screenshotProtected ? 'Screenshots Blocked' : 'Privacy Shield'}
              </Text>
            </View>
          </View>

          {/* Quick Location / City Search Bar */}
          <View className="flex-row items-center gap-2 rounded-2xl border border-[#E5D8C9] bg-white px-3 py-1.5">
            <Ionicons name="search-outline" size={15} color="#6B585B" />
            <TextInput
              ref={topLocationInputRef}
              testID="top-location-search-input"
              value={topLocationSearch}
              onChangeText={setTopLocationSearch}
              onSubmitEditing={() => void handleTopLocationSearch()}
              returnKeyType="search"
              placeholder="Search city / location (e.g. Pune, Mumbai)..."
              placeholderTextColor="#9C8A8C"
              className="flex-1 py-1 text-xs text-[#1E1113]"
            />
            {(topLocationSearch.length > 0 || Boolean(filters.customCity)) && (
              <Pressable
                testID="top-location-clear-button"
                onPress={() => void handleClearTopLocationSearch()}
                className="rounded-full p-1"
                accessibilityLabel="Clear location filter"
              >
                <Ionicons name="close-circle" size={16} color="#9C8A8C" />
              </Pressable>
            )}
            <Pressable
              testID="top-location-search-button"
              onPress={() => void handleTopLocationSearch()}
              className="rounded-xl bg-[#4A0E17] px-3 py-1.5"
            >
              <Text className="text-[11px] font-bold text-[#F3D693]">Search</Text>
            </Pressable>
          </View>
        </View>

        {limitReachedMessage && (
          <View
            testID="daily-limit-banner"
            className="mb-2 flex-row items-center justify-between rounded-2xl border border-[#D8AC5D]/50 bg-[#F3E9DE] px-4 py-2.5"
          >
            <Text className="flex-1 text-xs font-medium text-[#4A0E17]">{limitReachedMessage}</Text>
            <Pressable onPress={() => router.push('/premium')} className="ml-2 rounded-full bg-[#4A0E17] px-3 py-1">
              <Text className="text-xs font-bold text-[#F3D693]">Upgrade</Text>
            </Pressable>
          </View>
        )}

        {locationPromptBanner && (
          <View
            testID="location-permission-banner"
            className="mb-2 gap-2 rounded-2xl border border-[#D8AC5D] bg-[#FFF8EB] p-3"
          >
            <Text className="text-xs font-medium text-[#4A0E17]">
              {locationPromptBanner.message}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <Pressable
                onPress={() => {
                  if (locationPromptBanner.openSettings) {
                    void Linking.openSettings().catch(() => undefined);
                  } else {
                    void handleEnableNearMe();
                  }
                }}
                className="rounded-full bg-[#4A0E17] px-3.5 py-1.5"
              >
                <Text className="text-xs font-bold text-[#F3D693]">
                  {locationPromptBanner.openSettings ? 'Allow in Settings' : 'Allow Location'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setLocationPromptBanner(null);
                  topLocationInputRef.current?.focus();
                }}
                className="rounded-full border border-[#D8AC5D] bg-white px-3.5 py-1.5"
              >
                <Text className="text-xs font-semibold text-[#4A0E17]">
                  Don&apos;t Allow • Use City
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {error && (
          <View testID="discovery-error" className="mb-2 rounded-2xl border border-rose-300 bg-rose-50 p-3">
            <Text className="text-xs font-medium text-rose-800">{error}</Text>
          </View>
        )}

        {/* Swipe Card Stage */}
        <View className="flex-1 justify-center py-1">
          {loading ? (
            <View className="items-center gap-3">
              <ActivityIndicator testID="discovery-loading" size="large" color="#4A0E17" />
              <Text className="text-sm font-medium text-[#6B585B]">Finding people near you...</Text>
            </View>
          ) : faceVerificationRequired ? (
            <View
              testID="mandatory-face-check-card"
              className="items-center gap-3 rounded-3xl border border-[#D8AC5D]/60 bg-white p-6 shadow-sm"
            >
              <View className="h-14 w-14 items-center justify-center rounded-full bg-[#F3E9DE]">
                <Ionicons name="scan-circle-outline" size={34} color="#4A0E17" />
              </View>
              <Text className="text-center text-lg font-bold text-[#1E1113]">
                Face Check Verification Required
              </Text>
              <Text className="text-center text-xs leading-5 text-[#6B585B]">
                Complete a quick selfie verification so everyone on Eternal knows profiles are real and safe.
              </Text>
              <View className="mt-1 w-full">
                <PrimaryButton
                  testID="discovery-face-check-button"
                  label="Verify with Selfie"
                  variant="gold"
                  onPress={() => router.push('/verification')}
                />
              </View>
            </View>
          ) : currentCard ? (
            <Animated.View
              {...panResponder.panHandlers}
              style={{
                transform: [{ translateX: pan.x }, { translateY: pan.y }],
              }}
              className="overflow-hidden rounded-[28px] border border-[#E5D8C9] bg-white shadow-md"
            >
              <Pressable onPress={() => setDetailsCard(currentCard)} className="relative">
                {currentCard.photos[0]?.url ? (
                  <Image
                    source={{ uri: currentCard.photos[0].url }}
                    className="h-80 w-full bg-[#29070C]"
                    resizeMode="cover"
                  />
                ) : (
                  <View className="h-72 w-full items-center justify-center bg-[#420C14]">
                    <Ionicons name="person" size={64} color="#F3D693" />
                  </View>
                )}

                {/* Bottom Overlay Banner on Photo (Screen 12) */}
                <View className="bg-[#29070C] px-5 py-3.5">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-1.5">
                      <Text testID="discovery-card-title" className="text-2xl font-bold text-[#FAF4EC]">
                        {currentCard.displayName}
                        {currentCard.age ? `, ${currentCard.age}` : ''}
                      </Text>
                      {currentCard.isVerified && (
                        <Ionicons name="checkmark-circle" size={20} color="#F3D693" />
                      )}
                    </View>
                    <Pressable
                      testID="discovery-card-safety"
                      onPress={() => setDetailsCard(currentCard)}
                      className="rounded-full border border-[#D8AC5D]/40 bg-[#420C14] p-1.5"
                    >
                      <Ionicons name="information-circle-outline" size={20} color="#F3D693" />
                    </Pressable>
                  </View>

                  <Text className="mt-0.5 text-xs font-medium text-[#FAF4EC]/80">
                    {currentCard.city ? currentCard.city : 'Nearby'}
                    {currentCard.distanceKm !== null ? ` • ${currentCard.distanceKm} km` : ''}
                  </Text>
                </View>

                {(currentCard.bio || currentCard.interests.length > 0) && (
                  <View className="px-5 pt-3 pb-1">
                    {currentCard.bio ? (
                      <Text numberOfLines={2} className="text-sm leading-5 text-[#6B585B]">
                        {currentCard.bio}
                      </Text>
                    ) : null}

                    {currentCard.interests.length > 0 && (
                      <View className="mt-2.5 flex-row flex-wrap gap-1.5">
                        {currentCard.interests.slice(0, 3).map((interest) => (
                          <View
                            key={interest}
                            className="rounded-full border border-[#E5D8C9] bg-[#FAF4EC] px-2.5 py-1"
                          >
                            <Text className="text-xs font-semibold text-[#4A0E17]">{interest}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                )}
              </Pressable>

              {/* 3-Button Action Bar (Screen 12: X / ★ / ♥) */}
              <View className="flex-row items-center justify-center gap-6 px-5 py-4">
                <Pressable
                  testID="swipe-pass-button"
                  disabled={swiping}
                  onPress={() => handleSwipe('pass')}
                  className="h-14 w-14 items-center justify-center rounded-full border border-[#E5D8C9] bg-white shadow-xs active:bg-[#F3E9DE]"
                  accessibilityLabel="Pass"
                >
                  <Ionicons name="close" size={26} color="#1E1113" />
                </Pressable>

                <Pressable
                  onPress={() => setDetailsCard(currentCard)}
                  className="h-14 w-14 items-center justify-center rounded-full bg-[#D8AC5D] shadow-sm active:bg-[#C39543]"
                  accessibilityLabel="View full profile"
                >
                  <Ionicons name="star" size={24} color="#FFFFFF" />
                </Pressable>

                <Pressable
                  testID="swipe-like-button"
                  disabled={swiping}
                  onPress={() => handleSwipe('like')}
                  className="h-14 w-14 items-center justify-center rounded-full bg-[#8B1A26] shadow-md active:bg-[#4A0E17]"
                  accessibilityLabel="Like"
                >
                  <Ionicons name="heart" size={26} color="#FFFFFF" />
                </Pressable>
              </View>
            </Animated.View>
          ) : (
            <View testID="discovery-empty-state" className="items-center gap-3 rounded-3xl border border-[#E5D8C9] bg-white p-8 shadow-xs">
              <View className="h-14 w-14 items-center justify-center rounded-full bg-[#F3E9DE]">
                <Ionicons name="compass-outline" size={32} color="#4A0E17" />
              </View>
              <Text className="text-center text-lg font-bold text-[#1E1113]">
                You're all caught up
              </Text>
              <Text className="text-center text-sm text-[#6B585B]">
                No more profiles match your current filters right now. Adjust filters or refresh to check again.
              </Text>
              <View className="mt-2 w-full">
                <PrimaryButton label="Refresh Discovery" variant="gold" onPress={() => loadFeed(filters)} />
              </View>
            </View>
          )}
        </View>
      </View>

      <SafeAreaView edges={['bottom']} className="bg-[#FAF4EC] px-5">
        <MobileBottomNav active="home" />
      </SafeAreaView>

      {/* Discovery Filters Modal (Screen 21) */}
      <Modal visible={filtersOpen} animationType="slide" onRequestClose={() => setFiltersOpen(false)}>
        <View className="flex-1 bg-[#FAF4EC]">
          <SafeAreaView edges={['top']} className="bg-[#420C14]">
            <View className="flex-row items-center justify-between px-5 py-3.5">
              <Pressable onPress={() => setFiltersOpen(false)} className="h-9 w-9 items-center justify-center rounded-full bg-[#29070C]/60">
                <Ionicons name="arrow-back" size={20} color="#FAF4EC" />
              </Pressable>
              <Text className="text-lg font-bold text-[#FAF4EC]">Filters</Text>
              <View className="h-9 w-9" />
            </View>
          </SafeAreaView>

          <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
            <View className="gap-3 rounded-2xl border border-[#E5D8C9] bg-white p-4">
              <Text className="text-sm font-bold text-[#1E1113]">Interested in</Text>
              <View className="flex-row flex-wrap gap-2">
                {GENDER_OPTIONS.map((opt) => {
                  const active = filters.interestedIn.includes(opt.value);
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => {
                        setFilters((prev) => ({
                          ...prev,
                          interestedIn: active
                            ? prev.interestedIn.filter((g) => g !== opt.value)
                            : [...prev.interestedIn, opt.value as GenderOption],
                        }));
                      }}
                      className={[
                        'rounded-full border px-4 py-2',
                        active ? 'border-[#4A0E17] bg-[#4A0E17]' : 'border-[#E5D8C9] bg-[#FAF4EC]',
                      ].join(' ')}
                    >
                      <Text className={active ? 'text-xs font-bold text-[#FAF4EC]' : 'text-xs font-medium text-[#6B585B]'}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View className="gap-3 rounded-2xl border border-[#E5D8C9] bg-white p-4">
              <Text className="text-sm font-bold text-[#1E1113]">Age & Distance</Text>
              <View className="flex-row gap-3">
                <View className="flex-1">
                  <Text className="mb-1 text-xs font-semibold text-[#6B585B]">Min Age</Text>
                  <TextInput
                    testID="filter-min-age"
                    value={minAgeInput}
                    onChangeText={setMinAgeInput}
                    keyboardType="number-pad"
                    className="h-11 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3 text-sm text-[#1E1113]"
                  />
                </View>
                <View className="flex-1">
                  <Text className="mb-1 text-xs font-semibold text-[#6B585B]">Max Age</Text>
                  <TextInput
                    testID="filter-max-age"
                    value={maxAgeInput}
                    onChangeText={setMaxAgeInput}
                    keyboardType="number-pad"
                    className="h-11 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3 text-sm text-[#1E1113]"
                  />
                </View>
                <View className="flex-1">
                  <Text className="mb-1 text-xs font-semibold text-[#6B585B]">Within km</Text>
                  <TextInput
                    testID="filter-distance"
                    value={distanceInput}
                    onChangeText={setDistanceInput}
                    keyboardType="number-pad"
                    className="h-11 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3 text-sm text-[#1E1113]"
                  />
                </View>
              </View>
            </View>

            <View className="gap-3 rounded-2xl border border-[#E5D8C9] bg-white p-4">
              <Text className="text-sm font-bold text-[#1E1113]">Interests Filter</Text>
              <View className="flex-row flex-wrap gap-2">
                {INTEREST_OPTIONS.slice(0, 10).map((item) => {
                  const selected = filters.interests.includes(item);
                  return (
                    <Pressable
                      key={item}
                      onPress={() =>
                        setFilters((prev) => ({
                          ...prev,
                          interests: selected
                            ? prev.interests.filter((i) => i !== item)
                            : [...prev.interests, item],
                        }))
                      }
                      className={[
                        'rounded-full border px-3 py-1.5',
                        selected ? 'border-[#4A0E17] bg-[#4A0E17]' : 'border-[#E5D8C9] bg-[#FAF4EC]',
                      ].join(' ')}
                    >
                      <Text className={selected ? 'text-xs font-bold text-[#FAF4EC]' : 'text-xs font-medium text-[#6B585B]'}>
                        {item}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View className="gap-3 rounded-2xl border border-[#D8AC5D]/50 bg-[#F3E9DE] p-4">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-bold text-[#4A0E17]">
                  Budget Lite & Plus Extra Filters
                </Text>
                <Pressable onPress={() => {
                  setFiltersOpen(false);
                  router.push('/premium');
                }}>
                  <Text className="text-xs font-bold text-[#4A0E17] underline">
                    {subscriptionTier === 'free' ? 'Unlock with Lite' : subscriptionTier.toUpperCase()}
                  </Text>
                </Pressable>
              </View>

              <Pressable
                testID="filter-verified-only-toggle"
                onPress={() => setVerifiedOnly((prev) => !prev)}
                className="flex-row items-center justify-between rounded-xl border border-[#E5D8C9] bg-white px-3.5 py-3"
              >
                <Text className="text-xs font-semibold text-[#1E1113]">
                  Verified profiles only
                </Text>
                <Ionicons
                  name={verifiedOnly ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={verifiedOnly ? '#4A0E17' : '#9C8A8C'}
                />
              </Pressable>

              <View>
                <Text className="mb-1 text-xs font-semibold text-[#6B585B]">
                  Custom Location Boundary (City)
                </Text>
                <TextInput
                  testID="filter-custom-city"
                  value={customCityInput}
                  onChangeText={setCustomCityInput}
                  placeholder="e.g. Pune, Mumbai, Bengaluru"
                  placeholderTextColor="#9C8A8C"
                  className="h-11 rounded-xl border border-[#E5D8C9] bg-white px-3 text-sm text-[#1E1113]"
                />
              </View>
            </View>

            <PrimaryButton
              testID="apply-filters-button"
              label="Apply"
              variant="gold"
              onPress={() => {
                const resolvedMinAge = Math.max(18, Number(minAgeInput) || 18);
                const resolvedMaxAge = Math.min(100, Math.max(resolvedMinAge, Number(maxAgeInput) || 35));
                const resolvedDistance = Math.max(1, Math.min(500, Number(distanceInput) || 50));
                const nextFilters: DiscoveryFilters = {
                  ...filters,
                  minAge: resolvedMinAge,
                  maxAge: resolvedMaxAge,
                  maxDistanceKm: resolvedDistance,
                  verifiedOnly,
                  customCity: customCityInput.trim() || undefined,
                };
                hasManualFilterOverrideRef.current = true;
                setTopLocationSearch(customCityInput.trim());
                setFilters(nextFilters);
                setFiltersOpen(false);
                if (nextFilters.interestedIn.length > 0) {
                  void saveUserPreferences({
                    interestedIn: nextFilters.interestedIn,
                    minAge: resolvedMinAge,
                    maxAge: resolvedMaxAge,
                    maxDistanceKm: resolvedDistance,
                    showMeInDiscovery: true,
                  }).catch(() => undefined);
                }
                void loadFeed(nextFilters);
              }}
            />
          </ScrollView>
        </View>
      </Modal>

      {/* Full Profile View & Safety Modal (Screen 13) */}
      <Modal visible={Boolean(detailsCard)} animationType="slide" onRequestClose={() => setDetailsCard(null)}>
        {detailsCard && (
          <SafeAreaView edges={['bottom']} className="flex-1 bg-[#FAF4EC]">
            <ScrollView className="flex-1">
              <View className="relative">
                {detailsCard.photos[0]?.url ? (
                  <Image
                    source={{ uri: detailsCard.photos[0].url }}
                    className="h-96 w-full bg-[#29070C]"
                    resizeMode="cover"
                  />
                ) : (
                  <View className="h-80 w-full items-center justify-center bg-[#420C14]">
                    <Ionicons name="person" size={72} color="#F3D693" />
                  </View>
                )}

                <SafeAreaView edges={['top']} className="absolute left-4 top-2">
                  <Pressable
                    onPress={() => setDetailsCard(null)}
                    className="h-10 w-10 items-center justify-center rounded-full bg-[#29070C]/75"
                  >
                    <Ionicons name="arrow-back" size={20} color="#FAF4EC" />
                  </Pressable>
                </SafeAreaView>
              </View>

              <View className="gap-4 p-5">
                <View>
                  <View className="flex-row items-center gap-2">
                    <Text className="text-2xl font-bold text-[#1E1113]">
                      {detailsCard.displayName}
                      {detailsCard.age ? `, ${detailsCard.age}` : ''}
                    </Text>
                    {detailsCard.isVerified && (
                      <Ionicons name="checkmark-circle" size={22} color="#2563EB" />
                    )}
                  </View>
                  <Text className="mt-1 text-xs font-medium text-[#6B585B]">
                    {detailsCard.city ? detailsCard.city : 'Nearby'}
                    {detailsCard.distanceKm !== null ? ` • ${detailsCard.distanceKm} km` : ''}
                  </Text>
                </View>

                <View className="rounded-2xl border border-[#E5D8C9] bg-white p-4">
                  <Text className="mb-1.5 text-sm font-bold text-[#1E1113]">About me</Text>
                  <Text className="text-sm leading-6 text-[#6B585B]">
                    {detailsCard.bio || 'No bio added yet.'}
                  </Text>
                  {detailsCard.jobTitle ? (
                    <Text className="mt-2 text-xs font-medium text-[#4A0E17]">Work: {detailsCard.jobTitle}</Text>
                  ) : null}
                  {detailsCard.education ? (
                    <Text className="mt-1 text-xs font-medium text-[#4A0E17]">Education: {detailsCard.education}</Text>
                  ) : null}
                </View>

                {detailsCard.interests.length > 0 && (
                  <View className="rounded-2xl border border-[#E5D8C9] bg-white p-4">
                    <Text className="mb-2.5 text-sm font-bold text-[#1E1113]">Interests</Text>
                    <View className="flex-row flex-wrap gap-2">
                      {detailsCard.interests.map((item) => (
                        <View key={item} className="rounded-full border border-[#E5D8C9] bg-[#FAF4EC] px-3 py-1">
                          <Text className="text-xs font-semibold text-[#4A0E17]">{item}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                <View className="mt-2 gap-3 pt-2">
                  <PrimaryButton
                    testID="details-block-button"
                    label={`Block ${detailsCard.displayName}`}
                    variant="secondary"
                    onPress={() => handleBlockCardUser(detailsCard)}
                  />
                  <PrimaryButton
                    testID="details-report-button"
                    label={`Report ${detailsCard.displayName}`}
                    variant="ghost"
                    onPress={() => {
                      const target = detailsCard;
                      setDetailsCard(null);
                      setReportTarget(target);
                    }}
                  />
                </View>
              </View>
            </ScrollView>
          </SafeAreaView>
        )}
      </Modal>

      {/* Match Popup Modal (Screen 15: Dark Burgundy) */}
      <Modal visible={Boolean(matchPopup)} transparent animationType="fade" onRequestClose={() => setMatchPopup(null)}>
        {matchPopup && (
          <View className="flex-1 items-center justify-center bg-[#29070C]/95 px-6">
            <View testID="match-popup-modal" className="w-full max-w-sm items-center rounded-3xl border border-[#D8AC5D]/35 bg-[#420C14] p-7">
              {/* Dual Avatars */}
              <View className="flex-row items-center justify-center">
                <View className="h-24 w-24 items-center justify-center overflow-hidden rounded-full border-2 border-[#F3D693] bg-[#29070C]">
                  {authProfile?.firstName ? (
                    <Text className="text-3xl font-bold text-[#F3D693]">
                      {authProfile.firstName.charAt(0).toUpperCase()}
                    </Text>
                  ) : (
                    <Ionicons name="person" size={34} color="#F3D693" />
                  )}
                </View>
                <View className="-mx-3 z-10 h-10 w-10 items-center justify-center rounded-full border-2 border-[#29070C] bg-[#8B1A26]">
                  <Ionicons name="heart" size={18} color="#FFFFFF" />
                </View>
                <View className="h-24 w-24 overflow-hidden rounded-full border-2 border-[#F3D693] bg-[#29070C]">
                  {matchPopup.otherUser.photos?.[0]?.url ? (
                    <Image source={{ uri: matchPopup.otherUser.photos[0].url }} className="h-full w-full" resizeMode="cover" />
                  ) : (
                    <View className="h-full w-full items-center justify-center">
                      <Ionicons name="person" size={34} color="#F3D693" />
                    </View>
                  )}
                </View>
              </View>

              <Text className="mt-5 text-3xl font-bold text-[#F3D693]">It's a Match!</Text>
              <Text className="mt-2 text-center text-sm text-[#FAF4EC]/85">
                You and {matchPopup.otherUser.displayName} liked each other.
              </Text>

              <View className="mt-7 w-full gap-3">
                <PrimaryButton
                  testID="match-popup-chat-button"
                  label="Send a message"
                  variant="gold"
                  onPress={() => {
                    const id = matchPopup.matchId;
                    setMatchPopup(null);
                    router.push(`/chat/${id}`);
                  }}
                />
                <Pressable
                  onPress={() => setMatchPopup(null)}
                  className="min-h-[48px] items-center justify-center rounded-full border border-[#D8AC5D]/40 bg-[#29070C] px-6 py-3"
                >
                  <Text className="text-sm font-semibold text-[#FAF4EC]">Keep browsing</Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}
      </Modal>

      {reportTarget && (
        <ReportModal
          visible
          reportedUserId={reportTarget.uid}
          reportedName={reportTarget.displayName}
          onClose={() => setReportTarget(null)}
          onReported={() => setCards((prev) => prev.filter((c) => c.uid !== reportTarget.uid))}
        />
      )}
    </View>
  );
}

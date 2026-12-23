import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  PanResponder,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import type { GenderOption } from '../src/services/phoneAuth';
import {
  getSilentCurrentLocationIfPermitted,
  loadUserProfileAndPreferences,
  persistSilentLocationToProfile,
  saveUserPreferences,
} from '../src/services/profileService';
import { safeGoBack } from '../src/utils/navigation';

const MIN_DISTANCE_KM = 5;
const MAX_DISTANCE_KM = 200;

type InterestChoice = 'men' | 'women' | 'both';
type AgeRangeChoice = '18_25' | '26_35' | '36_plus';

const AGE_RANGE_OPTIONS: ReadonlyArray<{
  key: AgeRangeChoice;
  label: string;
  summary: string;
  minAge: number;
  maxAge: number;
}> = [
  { key: '18_25', label: '18+ - 25', summary: '18 - 25', minAge: 18, maxAge: 25 },
  { key: '26_35', label: '26 - 35', summary: '26 - 35', minAge: 26, maxAge: 35 },
  { key: '36_plus', label: '36+', summary: '36+', minAge: 36, maxAge: 80 },
];

function mapMinMaxToAgeChoice(minAge: number, maxAge: number): AgeRangeChoice {
  if (minAge >= 36) return '36_plus';
  if (minAge >= 26 || (minAge >= 21 && maxAge <= 35)) return '26_35';
  return '18_25';
}

function mapInterestedInToChoice(interestedIn: GenderOption[]): InterestChoice {
  const hasMan = interestedIn.includes('man');
  const hasWoman = interestedIn.includes('woman');
  if (hasMan && hasWoman) return 'both';
  if (hasMan) return 'men';
  if (hasWoman) return 'women';
  return 'both';
}

function mapChoiceToInterestedIn(choice: InterestChoice): GenderOption[] {
  if (choice === 'men') return ['man'];
  if (choice === 'women') return ['woman'];
  return ['woman', 'man'];
}

interface SingleRangeSliderProps {
  min: number;
  max: number;
  value: number;
  onChange: (nextVal: number) => void;
  onSlidingChange?: (sliding: boolean) => void;
}

function SingleRangeSlider({
  min,
  max,
  value,
  onChange,
  onSlidingChange,
}: SingleRangeSliderProps) {
  const trackRef = useRef<ComponentRef<typeof View> | null>(null);
  const trackPageXRef = useRef(0);
  const trackWidthRef = useRef(1);

  const valueRef = useRef(value);
  valueRef.current = value;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSlidingChangeRef = useRef(onSlidingChange);
  onSlidingChangeRef.current = onSlidingChange;

  const measureTrack = (onMeasured?: () => void) => {
    trackRef.current?.measureInWindow((x: number, _y: number, width: number) => {
      if (Number.isFinite(x)) trackPageXRef.current = x;
      if (Number.isFinite(width) && width > 0) trackWidthRef.current = width;
      onMeasured?.();
    });
  };

  const applyForPageX = (pageX: number) => {
    const width = Math.max(1, trackWidthRef.current);
    const rel = Math.max(0, Math.min(1, (pageX - trackPageXRef.current) / width));
    const next = Math.round(min + rel * (max - min));
    if (next !== valueRef.current) {
      onChangeRef.current(next);
    }
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (evt) => {
          onSlidingChangeRef.current?.(true);
          const pageX = evt.nativeEvent.pageX;
          measureTrack(() => {
            applyForPageX(pageX);
          });
        },
        onPanResponderMove: (evt, gesture) => {
          const pageX = gesture.moveX || evt.nativeEvent.pageX;
          applyForPageX(pageX);
        },
        onPanResponderRelease: () => {
          onSlidingChangeRef.current?.(false);
        },
        onPanResponderTerminate: () => {
          onSlidingChangeRef.current?.(false);
        },
      }),
    [min, max]
  );

  const percent = ((value - min) / (max - min)) * 100;

  return (
    <View className="py-2">
      <View
        ref={trackRef}
        collapsable={false}
        onLayout={(e) => {
          trackWidthRef.current = e.nativeEvent.layout.width || 1;
          measureTrack();
        }}
        {...panResponder.panHandlers}
        className="relative h-11 justify-center"
      >
        <View pointerEvents="none" className="h-1.5 w-full rounded-full bg-[#EFE4D7]" />
        <View
          pointerEvents="none"
          style={{ left: 0, width: `${percent}%` }}
          className="absolute h-1.5 rounded-full bg-[#4A0E17]"
        />
        <View
          pointerEvents="none"
          style={{ left: `${percent}%`, transform: [{ translateX: -12 }] }}
          className="absolute h-6 w-6 rounded-full border-2 border-[#D8AC5D] bg-[#4A0E17] shadow-sm"
        />
      </View>
    </View>
  );
}

export default function PreferencesScreen() {
  const router = useRouter();
  const { flow } = useLocalSearchParams<{ flow?: string }>();
  const isOnboardingFlow = flow !== 'edit';
  const { user, isConfigured, refreshProfile } = useMobileAuth();

  const [interestChoice, setInterestChoice] = useState<InterestChoice>('both');
  const [ageChoice, setAgeChoice] = useState<AgeRangeChoice>('18_25');
  const [maxDistanceKm, setMaxDistanceKm] = useState(50);
  const [loading, setLoading] = useState(Boolean(user?.uid && isConfigured));
  const [saving, setSaving] = useState(false);
  const [isSliding, setIsSliding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedAgeOption =
    AGE_RANGE_OPTIONS.find((opt) => opt.key === ageChoice) ?? AGE_RANGE_OPTIONS[0];

  useEffect(() => {
    let active = true;
    async function loadExisting() {
      if (!user?.uid || !isConfigured) {
        setLoading(false);
        return;
      }
      try {
        const { preferences } = await loadUserProfileAndPreferences(user.uid);
        if (!active) return;
        setInterestChoice(mapInterestedInToChoice(preferences.interestedIn));
        setAgeChoice(mapMinMaxToAgeChoice(preferences.minAge, preferences.maxAge));
        setMaxDistanceKm(Math.max(MIN_DISTANCE_KM, Math.min(MAX_DISTANCE_KM, preferences.maxDistanceKm)));
      } catch {
        // Keep defaults for freshly registered accounts
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadExisting();
    return () => {
      active = false;
    };
  }, [isConfigured, user?.uid]);

  const handleNext = async () => {
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      const interestedIn = mapChoiceToInterestedIn(interestChoice);
      await saveUserPreferences({
        interestedIn,
        minAge: selectedAgeOption.minAge,
        maxAge: selectedAgeOption.maxAge,
        maxDistanceKm,
        showMeInDiscovery: true,
      });
      await refreshProfile();

      if (user?.uid) {
        void getSilentCurrentLocationIfPermitted().then((loc) => {
          if (loc.granted && loc.exactLat !== undefined && loc.exactLng !== undefined) {
            void persistSilentLocationToProfile(user.uid, {
              city: loc.city,
              country: loc.country,
              exactLat: loc.exactLat,
              exactLng: loc.exactLng,
            });
          }
        });
      }

      if (isOnboardingFlow) {
        router.replace('/upload-photos' as Href);
      } else {
        safeGoBack(router, '/settings');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save your preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer className="bg-[#FAF4EC]">
      <View className="flex-1 justify-between pb-6 pt-3">
        <View>
          {/* Header */}
          <View className="flex-row items-center justify-between">
            <Pressable
              onPress={() =>
                isOnboardingFlow ? router.replace('/register' as Href) : safeGoBack(router, '/settings')
              }
              className="h-9 w-9 items-center justify-center rounded-full"
              accessibilityLabel="Back"
            >
              <Ionicons name="arrow-back" size={22} color="#1E1113" />
            </Pressable>
            <Text className="text-xl font-bold text-[#1E1113]">Your Preferences</Text>
            <Text className="w-9 text-right text-sm font-medium text-[#6B585B]">
              {isOnboardingFlow ? '2/4' : ''}
            </Text>
          </View>

          {/* Top Progress Bar */}
          {isOnboardingFlow && (
            <View className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[#EFE4D7]">
              <View className="h-full w-2/4 rounded-full bg-[#4A0E17]" />
            </View>
          )}
        </View>

        {loading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color="#4A0E17" />
          </View>
        ) : (
          <ScrollView
            className="flex-1"
            scrollEnabled={!isSliding}
            contentContainerStyle={{ paddingTop: 28, gap: 32 }}
            showsVerticalScrollIndicator={false}
          >
            {error && (
              <View
                testID="preferences-error"
                className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5"
              >
                <Text className="text-xs font-medium text-rose-800">{error}</Text>
              </View>
            )}

            {/* I'm interested in */}
            <View className="gap-3.5">
              <Text className="text-base font-bold text-[#1E1113]">I&apos;m interested in</Text>
              <View className="flex-row gap-3">
                {(
                  [
                    { key: 'men', label: 'Men' },
                    { key: 'women', label: 'Women' },
                    { key: 'both', label: 'Both' },
                  ] as const
                ).map((item) => {
                  const active = interestChoice === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      testID={`preferences-interest-${item.key}`}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      onPress={() => setInterestChoice(item.key)}
                      className={[
                        'flex-1 items-center justify-center rounded-full border py-3.5 shadow-2xs',
                        active
                          ? 'border-[#4A0E17] bg-[#4A0E17]'
                          : 'border-[#EFE4D7] bg-white',
                      ].join(' ')}
                    >
                      <Text
                        className={[
                          'text-sm font-bold',
                          active ? 'text-[#FAF4EC]' : 'text-[#1E1113]',
                        ].join(' ')}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Age range */}
            <View className="gap-3.5">
              <View className="flex-row items-center justify-between">
                <Text className="text-base font-bold text-[#1E1113]">Age range</Text>
                <Text testID="preferences-age-label" className="text-base font-bold text-[#4A0E17]">
                  {selectedAgeOption.summary}
                </Text>
              </View>
              <View className="flex-row gap-3">
                {AGE_RANGE_OPTIONS.map((item) => {
                  const active = ageChoice === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      testID={`preferences-age-${item.key}`}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      onPress={() => setAgeChoice(item.key)}
                      className={[
                        'flex-1 items-center justify-center rounded-full border py-3.5 shadow-2xs',
                        active
                          ? 'border-[#4A0E17] bg-[#4A0E17]'
                          : 'border-[#EFE4D7] bg-white',
                      ].join(' ')}
                    >
                      <Text
                        className={[
                          'text-sm font-bold',
                          active ? 'text-[#FAF4EC]' : 'text-[#1E1113]',
                        ].join(' ')}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Distance */}
            <View className="gap-1">
              <View className="flex-row items-center justify-between">
                <Text className="text-base font-bold text-[#1E1113]">Distance</Text>
                <Text
                  testID="preferences-distance-label"
                  className="text-base font-bold text-[#4A0E17]"
                >
                  Within {maxDistanceKm} km
                </Text>
              </View>
              <SingleRangeSlider
                min={MIN_DISTANCE_KM}
                max={MAX_DISTANCE_KM}
                value={maxDistanceKm}
                onSlidingChange={setIsSliding}
                onChange={setMaxDistanceKm}
              />
            </View>
          </ScrollView>
        )}

        <View className="pt-4">
          <PrimaryButton
            testID="preferences-next-button"
            label={isOnboardingFlow ? 'Next' : 'Save Preferences'}
            variant="gold"
            loading={saving}
            onPress={handleNext}
          />
        </View>
      </View>
    </ScreenContainer>
  );
}

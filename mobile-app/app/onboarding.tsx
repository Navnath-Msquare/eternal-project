import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PageIndicator } from '../src/components/PageIndicator';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ONBOARDING_SLIDES } from '../src/constants/onboarding';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import { setOnboardingCompleted } from '../src/services/onboardingStorage';
import { getOnboardingNextRoute } from '../src/services/phoneAuth';

const AUTO_SLIDE_INTERVAL_MS = 2800;
const LOOPED_SLIDES = [...ONBOARDING_SLIDES, ONBOARDING_SLIDES[0]];

export default function OnboardingScreen() {
  const router = useRouter();
  const { width: screenWidth } = useWindowDimensions();
  const { user, profile } = useMobileAuth();

  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const currentIndexRef = useRef(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isSaving, setIsSaving] = useState(false);

  const totalSlides = ONBOARDING_SLIDES.length;
  const activeSlide = ONBOARDING_SLIDES[currentIndex] ?? ONBOARDING_SLIDES[0];
  const isLastSlide = currentIndex === totalSlides - 1;

  const slideToIndex = useCallback(
    (rawIndex: number) => {
      if (!scrollRef.current || screenWidth <= 0) return;
      scrollRef.current.scrollTo({ x: rawIndex * screenWidth, animated: true });
      if (rawIndex === totalSlides) {
        currentIndexRef.current = 0;
        setCurrentIndex(0);
        setTimeout(() => {
          scrollRef.current?.scrollTo({ x: 0, animated: false });
        }, 420);
      } else {
        currentIndexRef.current = rawIndex;
        setCurrentIndex(rawIndex);
      }
    },
    [screenWidth, totalSlides]
  );

  // Smoothly auto-slide forward without shaking or bouncing
  useEffect(() => {
    const timer = setInterval(() => {
      const nextRaw = currentIndexRef.current + 1;
      slideToIndex(nextRaw);
    }, AUTO_SLIDE_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [slideToIndex]);

  const handleScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (screenWidth <= 0) return;
    const offsetX = event.nativeEvent.contentOffset.x;
    const landedRaw = Math.round(offsetX / screenWidth);
    if (landedRaw >= totalSlides) {
      currentIndexRef.current = 0;
      setCurrentIndex(0);
      scrollRef.current?.scrollTo({ x: 0, animated: false });
    } else {
      const bounded = Math.max(0, Math.min(totalSlides - 1, landedRaw));
      currentIndexRef.current = bounded;
      setCurrentIndex(bounded);
    }
  };

  const finishOnboarding = () => {
    if (isSaving) {
      return;
    }
    setIsSaving(true);
    void setOnboardingCompleted(true);
    if (user && profile?.registrationCompleted) {
      router.replace(getOnboardingNextRoute(profile) as Href);
    } else if (user) {
      router.replace('/register');
    } else {
      router.replace('/login');
    }
  };

  const handleNext = () => {
    if (isLastSlide) {
      finishOnboarding();
      return;
    }
    slideToIndex(currentIndex + 1);
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      {/* Full-Screen Smooth Horizontal Photo Carousel (Zero shake, zero bounce, original crisp photos) */}
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onMomentumScrollEnd={handleScrollEnd}
        style={{ position: 'absolute', inset: 0 }}
      >
        {LOOPED_SLIDES.map((slide, idx) => (
          <View key={`${slide.id}-${idx}`} style={{ width: screenWidth, height: '100%' }}>
            <Image
              source={slide.image}
              resizeMode="cover"
              style={{ width: '100%', height: '100%' }}
            />
          </View>
        ))}
      </ScrollView>

      <SafeAreaView
        edges={['top', 'bottom']}
        pointerEvents="box-none"
        style={{ flex: 1, justifyContent: 'space-between', zIndex: 10 }}
        className="px-6 pb-8 pt-3"
      >
        {/* Top Right Skip Pill Button */}
        <View pointerEvents="box-none" className="flex-row items-center justify-end">
          <Pressable
            testID="onboarding-skip-button"
            accessibilityRole="button"
            accessibilityLabel="Skip"
            disabled={isSaving}
            onPress={finishOnboarding}
            className="rounded-full border border-white/25 bg-black/35 px-4 py-1.5 active:bg-black/55"
          >
            <Text className="text-sm font-semibold text-[#FAF4EC]">Skip</Text>
          </Pressable>
        </View>

        {/* Bottom Copy, 4 Dots & Full-Width Gold Next Button */}
        <View pointerEvents="box-none" className="gap-5">
          <View pointerEvents="none" className="items-center px-2">
            <Text
              style={{
                textShadowColor: 'rgba(0, 0, 0, 0.85)',
                textShadowOffset: { width: 0, height: 2 },
                textShadowRadius: 8,
              }}
              className="text-center text-3xl font-bold tracking-tight text-white"
            >
              {activeSlide.title}
            </Text>
            <Text
              style={{
                textShadowColor: 'rgba(0, 0, 0, 0.85)',
                textShadowOffset: { width: 0, height: 1 },
                textShadowRadius: 6,
              }}
              className="mt-2.5 max-w-xs text-center text-sm leading-5 text-white"
            >
              {activeSlide.description}
            </Text>
          </View>

          <PageIndicator total={totalSlides} currentIndex={currentIndex} tone="dark" />

          <PrimaryButton
            testID={isLastSlide ? 'onboarding-get-started-button' : 'onboarding-next-button'}
            label={isLastSlide ? 'Get Started' : 'Next'}
            variant="gold"
            loading={isSaving}
            onPress={handleNext}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

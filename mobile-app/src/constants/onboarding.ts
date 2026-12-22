import type { ImageSourcePropType } from 'react-native';

export interface OnboardingSlide {
  id: string;
  stepNumber: number;
  title: string;
  subtitle: string;
  description: string;
  image: ImageSourcePropType;
  iconName: 'compass' | 'heart' | 'chatbubbles';
  accentBg: string;
  accentColor: string;
}

export const ONBOARDING_SLIDES: readonly OnboardingSlide[] = [
  {
    id: 'discover',
    stepNumber: 1,
    title: 'Find Your Forever',
    subtitle: 'ETERNAL',
    description: 'Real people. Genuine connections. Not just swipes.',
    image: require('../../assets/onboarding-slide-1.jpg'),
    iconName: 'compass',
    accentBg: '#420C14',
    accentColor: '#F3D693',
  },
  {
    id: 'connections',
    stepNumber: 2,
    title: 'Safe & Verified Profiles',
    subtitle: 'PRIVACY FIRST',
    description:
      'Selfie verification, screenshot protection, and contact privacy controls.',
    image: require('../../assets/onboarding-slide-2.jpg'),
    iconName: 'heart',
    accentBg: '#420C14',
    accentColor: '#F3D693',
  },
  {
    id: 'conversations',
    stepNumber: 3,
    title: 'Start Conversations',
    subtitle: 'ETERNAL',
    description:
      'Meaningful matches that never expire — connect authentically offline.',
    image: require('../../assets/onboarding-slide-3.jpg'),
    iconName: 'chatbubbles',
    accentBg: '#420C14',
    accentColor: '#F3D693',
  },
  {
    id: 'nearby',
    stepNumber: 4,
    title: 'Meet Nearby Matches',
    subtitle: 'NEAR ME',
    description:
      'Discover genuine people near you with smart location and interest filters.',
    image: require('../../assets/onboarding-slide-4.jpg'),
    iconName: 'compass',
    accentBg: '#420C14',
    accentColor: '#F3D693',
  },
] as const;

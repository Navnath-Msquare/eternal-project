import { Image, Text, View } from 'react-native';

const eternalLogo = require('../../assets/eternallogo.jpg');

interface AppLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  tone?: 'light' | 'dark';
}

export function AppLogo({
  size = 'lg',
  showTagline = false,
  tone = 'light',
}: AppLogoProps) {
  const isLarge = size === 'lg';
  const isSmall = size === 'sm';
  const isDarkSurface = tone === 'dark';

  return (
    <View className="items-center">
      <View
        className={[
          'overflow-hidden bg-[#29070C]',
          isLarge
            ? 'h-48 w-48 rounded-full border-2 border-[#D8AC5D]/50 shadow-lg'
            : isSmall
              ? 'h-16 w-16 rounded-2xl border border-[#D8AC5D]/35 shadow-sm'
              : 'h-24 w-24 rounded-3xl border border-[#D8AC5D]/40 shadow-md',
        ].join(' ')}
        accessibilityRole="image"
        accessibilityLabel="Eternal application logo"
      >
        <Image
          testID="eternal-logo-image"
          source={eternalLogo}
          resizeMode="cover"
          accessibilityLabel="Eternal application logo"
          className="h-full w-full"
        />
      </View>
      {showTagline && (
        <Text
          className={[
            'mt-4 text-center text-sm font-medium tracking-wide',
            isDarkSurface ? 'text-[#EBD9BE]' : 'text-[#6B585B]',
          ].join(' ')}
        >
          Wow. Beyond the Obvious.
        </Text>
      )}
    </View>
  );
}

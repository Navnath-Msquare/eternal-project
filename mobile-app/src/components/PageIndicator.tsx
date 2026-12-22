import { View } from 'react-native';

interface PageIndicatorProps {
  total: number;
  currentIndex: number;
  tone?: 'light' | 'dark';
}

export function PageIndicator({
  total,
  currentIndex,
  tone = 'dark',
}: PageIndicatorProps) {
  return (
    <View
      className="flex-row items-center justify-center gap-2"
      accessibilityRole="adjustable"
      accessibilityLabel={`Step ${currentIndex + 1} of ${total}`}
    >
      {Array.from({ length: total }).map((_, index) => {
        const isActive = index === currentIndex;
        return (
          <View
            key={index}
            testID={`page-indicator-${index}`}
            className={[
              'h-2 rounded-full',
              isActive
                ? tone === 'dark'
                  ? 'w-7 bg-[#D8AC5D]'
                  : 'w-7 bg-[#4A0E17]'
                : tone === 'dark'
                  ? 'w-2 bg-white/30'
                  : 'w-2 bg-[#D6C5B3]',
            ].join(' ')}
          />
        );
      })}
    </View>
  );
}

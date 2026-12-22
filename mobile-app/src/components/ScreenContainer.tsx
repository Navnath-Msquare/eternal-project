import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface ScreenContainerProps {
  children: ReactNode;
  className?: string;
  fullBleed?: boolean;
}

export function ScreenContainer({
  children,
  className = '',
  fullBleed = false,
}: ScreenContainerProps) {
  return (
    <SafeAreaView className={`flex-1 ${className || 'bg-[#FAF4EC]'}`}>
      <View className={fullBleed ? 'w-full flex-1' : 'w-full max-w-lg flex-1 self-center px-6'}>
        {children}
      </View>
    </SafeAreaView>
  );
}

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { colors } from '../theme';

type TabKey = 'home' | 'matches' | 'likes-you' | 'profile' | 'settings';

interface MobileBottomNavProps {
  active: TabKey;
}

const TABS: ReadonlyArray<{
  key: TabKey;
  label: string;
  href: '/home' | '/matches' | '/likes-you' | '/profile' | '/settings';
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'home', label: 'Discover', href: '/home', icon: 'compass-outline', activeIcon: 'compass' },
  { key: 'likes-you', label: 'Likes', href: '/likes-you', icon: 'heart-outline', activeIcon: 'heart' },
  { key: 'matches', label: 'Matches', href: '/matches', icon: 'chatbubbles-outline', activeIcon: 'chatbubbles' },
  { key: 'profile', label: 'Profile', href: '/profile', icon: 'person-outline', activeIcon: 'person' },
  { key: 'settings', label: 'Settings', href: '/settings', icon: 'settings-outline', activeIcon: 'settings' },
];

export function MobileBottomNav({ active }: MobileBottomNavProps) {
  const router = useRouter();

  return (
    <View className="flex-row items-center justify-around border-t border-[#E5D8C9] bg-[#FAF4EC] py-2.5">
      {TABS.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Pressable
            key={tab.key}
            testID={`nav-tab-${tab.key}`}
            onPress={() => {
              if (!isActive) router.replace(tab.href);
            }}
            className="items-center px-2 py-1"
          >
            <Ionicons
              name={isActive ? tab.activeIcon : tab.icon}
              size={22}
              color={isActive ? colors.brand.primary : colors.text.muted}
            />
            <Text
              className={[
                'mt-0.5 text-[11px] font-semibold',
                isActive ? 'text-[#4A0E17]' : 'text-[#9C8A8C]',
              ].join(' ')}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

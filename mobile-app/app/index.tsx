import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { AppLogo } from '../src/components/AppLogo';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { warmDevOtpWorker } from '../src/services/phoneAuth';

export default function WelcomeLogoScreen() {
  const router = useRouter();
  const [continuing, setContinuing] = useState(false);

  useEffect(() => {
    warmDevOtpWorker();
  }, []);

  const handleContinue = () => {
    if (continuing) {
      return;
    }
    setContinuing(true);
    router.replace('/onboarding');
  };

  return (
    <ScreenContainer className="bg-[#29070C]">
      <View className="flex-1 items-center justify-between py-12">
        <View />

        <View className="items-center px-4">
          <AppLogo size="lg" showTagline tone="dark" />
        </View>

        <View className="w-full gap-3 pb-2">
          <PrimaryButton
            testID="welcome-continue-button"
            label="Continue"
            variant="gold"
            loading={continuing}
            onPress={handleContinue}
          />
          <Text className="text-center text-xs text-[#EBD9BE]/70">
            Safe, verified &amp; private dating for adults 18+
          </Text>
        </View>
      </View>
    </ScreenContainer>
  );
}

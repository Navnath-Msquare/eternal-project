import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AppLogo } from '../src/components/AppLogo';
import { CountryCodePicker } from '../src/components/CountryCodePicker';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { DEFAULT_COUNTRY, type CountryCodeItem } from '../src/constants/countries';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import { validatePhoneInput, warmDevOtpWorker } from '../src/services/phoneAuth';
import { colors } from '../src/theme';

export default function LoginScreen() {
  const router = useRouter();
  const { sendOtp, error, clearError, isConfigured } = useMobileAuth();

  const [selectedCountry, setSelectedCountry] = useState<CountryCodeItem>(DEFAULT_COUNTRY);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    warmDevOtpWorker();
  }, []);

  const handleSendOtp = async () => {
    clearError();
    const validationError = validatePhoneInput(
      selectedCountry.dialCode,
      phoneNumber,
      selectedCountry.code
    );
    setFieldError(validationError);
    if (validationError) {
      return;
    }

    setSubmitting(true);
    try {
      const sent = await sendOtp(selectedCountry.dialCode, phoneNumber);
      if (sent) {
        router.push('/otp');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const digitsCount = phoneNumber.replace(/\D/g, '').length;
  const expectedDigitsText =
    selectedCountry.minDigits === selectedCountry.maxDigits
      ? `${selectedCountry.maxDigits} digits`
      : `${selectedCountry.minDigits}–${selectedCountry.maxDigits} digits`;

  return (
    <ScreenContainer className="bg-[#FAF4EC]">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: 24 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View className="mb-7 items-center">
            <AppLogo size="md" tone="light" />
          </View>

          <View className="gap-4">
            <View className="items-center">
              <Text className="text-2xl font-bold text-[#1E1113]">Welcome to ETERNAL</Text>
              <Text
                testID="login-destination-headline"
                className="mt-1 text-center text-xs font-medium text-[#6B585B]"
              >
                Wow. Beyond the Obvious.
              </Text>
            </View>

            {!isConfigured && (
              <View className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5">
                <Text className="text-xs font-semibold text-amber-900">
                  Firebase not configured
                </Text>
                <Text className="mt-1 text-xs leading-4 text-amber-800">
                  Configure EXPO_PUBLIC_FIREBASE_* in mobile-app/.env to enable Phone Auth.
                </Text>
              </View>
            )}

            {error && (
              <View
                testID="login-auth-error"
                className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5"
              >
                <Text className="text-xs font-medium text-rose-800">{error}</Text>
              </View>
            )}

            <View className="mt-2">
              <Text className="mb-2 text-sm font-semibold text-[#1E1113]">
                Enter your mobile number
              </Text>
              <View className="flex-row items-center gap-2.5">
                <CountryCodePicker
                  selectedCountry={selectedCountry}
                  onSelect={(country) => {
                    setSelectedCountry(country);
                    setPhoneNumber((prev) => prev.replace(/\D/g, '').slice(0, country.maxDigits));
                    if (fieldError) setFieldError(null);
                  }}
                  disabled={submitting}
                />

                <TextInput
                  testID="login-phone-input"
                  value={phoneNumber}
                  onChangeText={(value) => {
                    const sanitized = value.replace(/\D/g, '').slice(0, selectedCountry.maxDigits);
                    setPhoneNumber(sanitized);
                    if (fieldError) setFieldError(null);
                    if (error) clearError();
                  }}
                  placeholder={selectedCountry.example}
                  placeholderTextColor={colors.text.muted}
                  keyboardType="number-pad"
                  maxLength={selectedCountry.maxDigits}
                  autoComplete="tel"
                  editable={!submitting}
                  className="h-12 flex-1 rounded-2xl border border-[#E5D8C9] bg-white px-4 text-base text-[#1E1113]"
                />
              </View>

              <Text className="mt-1.5 text-[11px] text-[#6B585B]">
                {selectedCountry.name} ({selectedCountry.dialCode}) • {digitsCount}/{selectedCountry.maxDigits} digits ({expectedDigitsText} required)
              </Text>

              {fieldError && (
                <Text testID="login-phone-error" className="mt-2 text-xs font-medium text-rose-700">
                  {fieldError}
                </Text>
              )}
            </View>

            <View className="mt-2">
              <PrimaryButton
                testID="login-send-otp-button"
                label="Continue"
                variant="primary"
                loading={submitting}
                onPress={handleSendOtp}
              />
            </View>

            <View className="mt-2 flex-row flex-wrap items-center justify-center">
              <Text className="text-center text-xs leading-5 text-[#6B585B]">
                By continuing, you agree to our{' '}
              </Text>
              <Pressable
                testID="login-terms-link"
                onPress={() => router.push('/privacy-policy' as Href)}
                className="px-0.5 py-0.5"
              >
                <Text className="text-xs font-bold text-[#4A0E17] underline">Terms</Text>
              </Pressable>
              <Text className="text-xs leading-5 text-[#6B585B]"> &amp; </Text>
              <Pressable
                testID="login-privacy-policy-link"
                onPress={() => router.push('/privacy-policy' as Href)}
                className="px-0.5 py-0.5"
              >
                <Text className="text-xs font-bold text-[#4A0E17] underline">Privacy Policy</Text>
              </Pressable>
              <Text className="text-xs leading-5 text-[#6B585B]">.</Text>
            </View>

            <View className="mt-1 flex-row items-center justify-center gap-1">
              <Text className="text-sm text-[#6B585B]">New to Eternal?</Text>
              <Pressable
                testID="login-go-register-link"
                onPress={() => router.push('/register')}
                className="px-1 py-1"
              >
                <Text className="text-sm font-bold text-[#4A0E17]">Create Account</Text>
              </Pressable>
            </View>
          </View>

          {Platform.OS === 'web' && <View nativeID="recaptcha-container" />}
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

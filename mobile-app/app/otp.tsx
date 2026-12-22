import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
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
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { isMobileUsingEmulator } from '../src/config/firebase';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import {
  getOnboardingNextRoute,
  validateOtpInput,
  warmRegistrationWorkers,
} from '../src/services/phoneAuth';
import { colors } from '../src/theme';

const RESEND_COOLDOWN_SECONDS = 45;
const OTP_DIGITS = [0, 1, 2, 3] as const;

export default function OtpVerificationScreen() {
  const router = useRouter();
  const { pendingPhone, confirmOtp, resendOtp, error, clearError } = useMobileAuth();

  const [otpCode, setOtpCode] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN_SECONDS);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (countdown <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const handleVerifyOtp = async (codeOverride?: string) => {
    if (submittingRef.current) {
      return;
    }
    const targetCode = codeOverride ?? otpCode;
    clearError();
    const validationError = validateOtpInput(targetCode);
    setFieldError(validationError);
    if (validationError) {
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const result = await confirmOtp(targetCode);
      if (result.verified) {
        if (result.registered) {
          router.replace(getOnboardingNextRoute(result.profile) as Href);
        } else {
          warmRegistrationWorkers();
          router.replace('/register');
        }
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (countdown > 0 || resending) {
      return;
    }
    clearError();
    setFieldError(null);
    setResending(true);
    try {
      const sent = await resendOtp();
      if (sent) {
        setCountdown(RESEND_COOLDOWN_SECONDS);
      }
    } finally {
      setResending(false);
    }
  };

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
          <Pressable
            testID="otp-back-button"
            onPress={() => router.replace('/login')}
            className="mb-4 flex-row items-center gap-1.5 self-start rounded-xl px-2 py-1.5"
          >
            <Ionicons name="arrow-back" size={20} color={colors.brand.primary} />
            <Text className="text-sm font-semibold text-[#4A0E17]">Change number</Text>
          </Pressable>

          <View className="mb-6 items-center">
            <AppLogo size="sm" tone="light" />
          </View>

          <View className="items-center">
            <Text className="text-center text-2xl font-bold text-[#1E1113]">
              Verify Your Number
            </Text>
            <Text className="mt-1.5 text-center text-sm leading-5 text-[#6B585B]">
              {pendingPhone
                ? `Enter the 4-digit code sent to ${pendingPhone}`
                : 'Enter the 4-digit SMS code sent to your phone'}
            </Text>
          </View>

          {isMobileUsingEmulator() && (
            <View className="mt-4 rounded-2xl border border-[#D8AC5D]/45 bg-[#F3E9DE] p-3.5">
              <Text className="text-center text-xs font-semibold text-[#4A0E17]">
                Local Emulator OTP: <Text className="font-bold">1234</Text>
              </Text>
            </View>
          )}

          {error && (
            <View
              testID="otp-auth-error"
              className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-3.5"
            >
              <Text className="text-center text-xs font-medium text-rose-800">{error}</Text>
            </View>
          )}

          {/* 4-Box Interactive OTP Input */}
          <Pressable
            onPress={() => inputRef.current?.focus()}
            className="relative mt-6 items-center"
          >
            <View className="flex-row justify-center gap-3.5">
              {OTP_DIGITS.map((idx) => {
                const digit = otpCode[idx] ?? '';
                const isActive = otpCode.length === idx || (idx === 3 && otpCode.length === 4);
                return (
                  <View
                    key={idx}
                    className={[
                      'h-14 w-14 items-center justify-center rounded-2xl border-2 bg-white shadow-xs',
                      isActive ? 'border-[#4A0E17]' : 'border-[#E5D8C9]',
                    ].join(' ')}
                  >
                    <Text className="text-2xl font-bold text-[#1E1113]">{digit}</Text>
                  </View>
                );
              })}
            </View>

            <TextInput
              ref={inputRef}
              testID="otp-code-input"
              value={otpCode}
              onChangeText={(value) => {
                const sanitized = value.replace(/\D/g, '').slice(0, 4);
                const wasShort = otpCode.length < 4;
                setOtpCode(sanitized);
                if (fieldError) setFieldError(null);
                if (error) clearError();
                if (wasShort && sanitized.length === 4) {
                  void handleVerifyOtp(sanitized);
                }
              }}
              keyboardType="number-pad"
              maxLength={4}
              autoComplete="one-time-code"
              editable={!submitting}
              caretHidden
              className="absolute inset-0 opacity-0"
            />
          </Pressable>

          {fieldError && (
            <Text testID="otp-field-error" className="mt-3 text-center text-xs font-medium text-rose-700">
              {fieldError}
            </Text>
          )}

          <View className="mt-5 items-center">
            {countdown > 0 ? (
              <Text testID="otp-countdown-text" className="text-xs font-medium text-[#6B585B]">
                Didn't receive code? <Text className="font-bold text-[#4A0E17]">Resend ({`00:${String(countdown).padStart(2, '0')}`})</Text>
              </Text>
            ) : (
              <Pressable
                testID="otp-resend-button"
                disabled={resending}
                onPress={handleResend}
                className="rounded-xl px-3 py-1.5"
              >
                <Text className="text-sm font-bold text-[#4A0E17]">
                  {resending ? 'Sending new code...' : 'Resend OTP'}
                </Text>
              </Pressable>
            )}
          </View>

          <View className="mt-7">
            <PrimaryButton
              testID="otp-verify-button"
              label="Verify & Continue"
              variant="primary"
              loading={submitting}
              onPress={() => void handleVerifyOtp()}
            />
          </View>

          {Platform.OS === 'web' && <View nativeID="recaptcha-container" />}
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

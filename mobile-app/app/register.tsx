import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CountryCodePicker } from '../src/components/CountryCodePicker';
import { DatePickerModal } from '../src/components/DatePickerModal';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { DEFAULT_COUNTRY, type CountryCodeItem } from '../src/constants/countries';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import {
  formatE164Phone,
  GENDER_OPTIONS,
  getOnboardingNextRoute,
  validatePhoneInput,
  validateRegistrationForm,
  warmRegistrationWorkers,
  type GenderOption,
  type RegistrationValidationErrors,
} from '../src/services/phoneAuth';
import { blockContactNumbers } from '../src/services/safetyService';
import { colors } from '../src/theme';

export default function RegisterScreen() {
  const router = useRouter();
  const {
    user,
    profile,
    pendingPhone,
    sendOtp,
    completeRegistration,
    error,
    clearError,
  } = useMobileAuth();

  const verifiedPhone = user?.phoneNumber || pendingPhone || '';
  const isPhoneVerified = Boolean(user?.uid && user?.phoneNumber);

  const [fullName, setFullName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<GenderOption | ''>('');
  const [selectedCountry, setSelectedCountry] = useState<CountryCodeItem>(DEFAULT_COUNTRY);
  const [localPhone, setLocalPhone] = useState('');
  const [fieldErrors, setFieldErrors] = useState<RegistrationValidationErrors>({});
  const [blockContactsInput, setBlockContactsInput] = useState('');
  const [dobPickerVisible, setDobPickerVisible] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [underAgeNotice, setUnderAgeNotice] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const justRegisteredRef = useRef(false);

  useEffect(() => {
    warmRegistrationWorkers();
  }, []);

  useEffect(() => {
    if (profile?.registrationCompleted && !justRegisteredRef.current) {
      router.replace(getOnboardingNextRoute(profile) as Href);
    }
  }, [profile, router]);

  const resolvedPhone = isPhoneVerified
    ? verifiedPhone
    : formatE164Phone(selectedCountry.dialCode, localPhone);

  const handleRegister = async () => {
    clearError();

    if (!isPhoneVerified) {
      const phoneError = validatePhoneInput(
        selectedCountry.dialCode,
        localPhone,
        selectedCountry.code
      );
      const formValidation = validateRegistrationForm({
        fullName,
        firstName: fullName,
        dateOfBirth,
        gender,
        phoneNumber: phoneError ? '' : resolvedPhone,
      });
      if (phoneError) {
        formValidation.phoneNumber = phoneError;
      }
      setFieldErrors(formValidation);
      if (Object.keys(formValidation).length > 0) {
        return;
      }

      setSubmitting(true);
      try {
        const sent = await sendOtp(selectedCountry.dialCode, localPhone);
        if (sent) {
          router.push('/otp');
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const validation = validateRegistrationForm({
      fullName,
      firstName: fullName,
      dateOfBirth,
      gender,
      phoneNumber: resolvedPhone,
    });
    setFieldErrors(validation);
    if (Object.keys(validation).length > 0) {
      return;
    }

    setSubmitting(true);
    justRegisteredRef.current = true;
    try {
      const cleanName = fullName.trim().replace(/\s+/g, ' ');
      const created = await completeRegistration({
        fullName: cleanName,
        firstName: cleanName,
        dateOfBirth: dateOfBirth.trim(),
        gender,
        phoneNumber: resolvedPhone,
      });
      if (created) {
        const preBlockNumbers = blockContactsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (preBlockNumbers.length > 0) {
          void blockContactNumbers(preBlockNumbers).catch(() => undefined);
        }
        router.replace('/preferences?flow=onboarding' as Href);
      } else {
        justRegisteredRef.current = false;
      }
    } catch (err) {
      justRegisteredRef.current = false;
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  if (!ageConfirmed) {
    return (
      <ScreenContainer className="bg-[#29070C]">
        <View className="flex-1 items-center justify-center gap-6 px-2">
          <View className="h-24 w-24 items-center justify-center rounded-3xl border-2 border-[#D8AC5D]/70 bg-[#420C14] shadow-lg">
            <Text className="text-3xl font-extrabold text-[#F3D693]">18+</Text>
          </View>

          <View className="items-center">
            <Text className="text-center text-3xl font-bold text-white">
              Are you 18 or older?
            </Text>
            <Text className="mt-2 text-center text-sm text-[#EBD9BE]/80">
              This app is strictly for adults 18 and older.
            </Text>
          </View>

          {underAgeNotice && (
            <View className="w-full rounded-2xl border border-rose-300/40 bg-rose-950/80 p-4">
              <Text className="text-center text-xs font-medium text-rose-100">
                Sorry, you must be at least 18 years old to create an Eternal account.
              </Text>
            </View>
          )}

          <View className="w-full gap-3 pt-2">
            <PrimaryButton
              testID="register-age-yes-button"
              label="Yes, I am 18+"
              variant="gold"
              onPress={() => {
                setUnderAgeNotice(false);
                setAgeConfirmed(true);
              }}
            />
            <Pressable
              testID="register-age-no-button"
              onPress={() => setUnderAgeNotice(true)}
              className="items-center rounded-full border border-white/25 bg-white/5 py-3.5"
            >
              <Text className="text-sm font-semibold text-[#EBD9BE]">No, I'm under 18</Text>
            </Pressable>
          </View>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="bg-[#FAF4EC]">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, paddingVertical: 20 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View className="mb-4 flex-row items-center justify-between">
            <Pressable
              onPress={() => setAgeConfirmed(false)}
              className="flex-row items-center gap-1 rounded-xl px-1 py-1"
            >
              <Ionicons name="arrow-back" size={20} color={colors.brand.primary} />
            </Pressable>
            <Text className="text-lg font-bold text-[#1E1113]">Create Your Profile</Text>
            <Text className="text-xs font-bold text-[#6B585B]">1/3</Text>
          </View>

          <View className="mb-5 h-1.5 w-full overflow-hidden rounded-full bg-[#E5D8C9]">
            <View className="h-full w-1/3 rounded-full bg-[#4A0E17]" />
          </View>

          {error && (
            <View
              testID="register-server-error"
              className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 p-3.5"
            >
              <Text className="text-xs font-medium text-rose-800">{error}</Text>
            </View>
          )}

          <View className="gap-5 rounded-3xl border border-[#E5D8C9] bg-white p-6 shadow-xs">
            {/* Full Name */}
            <View>
              <Text className="mb-2 text-sm font-semibold text-ink-primary">Full Name</Text>
              <TextInput
                testID="register-firstname-input"
                value={fullName}
                onChangeText={(value) => {
                  setFullName(value);
                  if (fieldErrors.fullName || fieldErrors.firstName) {
                    setFieldErrors((prev) => ({ ...prev, fullName: undefined, firstName: undefined }));
                  }
                }}
                placeholder="Enter your full name"
                placeholderTextColor={colors.text.muted}
                autoCapitalize="words"
                editable={!submitting}
                className="h-12 rounded-2xl border border-surface-border bg-surface-base px-4 text-base text-ink-primary"
              />
              {(fieldErrors.fullName || fieldErrors.firstName) && (
                <Text testID="register-firstname-error" className="mt-1.5 text-xs font-medium text-rose-600">
                  {fieldErrors.fullName || fieldErrors.firstName}
                </Text>
              )}
            </View>

            {/* Date of Birth */}
            <View>
              <Text className="mb-2 text-sm font-semibold text-ink-primary">
                Date of Birth (YYYY-MM-DD)
              </Text>
              <View className="h-12 flex-row items-center rounded-2xl border border-surface-border bg-surface-base pl-4 pr-2">
                <TextInput
                  testID="register-dob-input"
                  value={dateOfBirth}
                  onChangeText={(value) => {
                    setDateOfBirth(value.trim());
                    if (fieldErrors.dateOfBirth) {
                      setFieldErrors((prev) => ({ ...prev, dateOfBirth: undefined }));
                    }
                  }}
                  placeholder="1998-06-15"
                  placeholderTextColor={colors.text.muted}
                  keyboardType="numbers-and-punctuation"
                  maxLength={10}
                  editable={!submitting}
                  className="flex-1 text-base text-ink-primary"
                />
                <Pressable
                  testID="register-dob-calendar-button"
                  accessibilityRole="button"
                  accessibilityLabel="Open calendar to pick date of birth"
                  disabled={submitting}
                  onPress={() => setDobPickerVisible(true)}
                  className="ml-2 rounded-xl bg-brand-tint p-2 active:opacity-80"
                >
                  <Ionicons name="calendar-outline" size={20} color={colors.brand.primary} />
                </Pressable>
              </View>
              {fieldErrors.dateOfBirth && (
                <Text testID="register-dob-error" className="mt-1.5 text-xs font-medium text-rose-600">
                  {fieldErrors.dateOfBirth}
                </Text>
              )}
            </View>

            {/* Gender */}
            <View>
              <Text className="mb-2 text-sm font-semibold text-ink-primary">Gender</Text>
              <View className="flex-row flex-wrap gap-2">
                {GENDER_OPTIONS.map((option) => {
                  const selected = gender === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      testID={`register-gender-${option.value}`}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      disabled={submitting}
                      onPress={() => {
                        setGender(option.value);
                        if (fieldErrors.gender) {
                          setFieldErrors((prev) => ({ ...prev, gender: undefined }));
                        }
                      }}
                      className={[
                        'rounded-2xl border px-4 py-2.5',
                        selected
                          ? 'border-brand-primary bg-brand-tint'
                          : 'border-surface-border bg-surface-muted',
                      ].join(' ')}
                    >
                      <Text
                        className={[
                          'text-sm font-semibold',
                          selected ? 'text-brand-primary' : 'text-ink-secondary',
                        ].join(' ')}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {fieldErrors.gender && (
                <Text testID="register-gender-error" className="mt-1.5 text-xs font-medium text-rose-600">
                  {fieldErrors.gender}
                </Text>
              )}
            </View>

            {/* Phone Number */}
            <View>
              <Text className="mb-2 text-sm font-semibold text-ink-primary">Phone Number</Text>
              {isPhoneVerified ? (
                <View className="flex-row items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                  <Text testID="register-verified-phone" className="text-base font-semibold text-emerald-900">
                    {verifiedPhone}
                  </Text>
                  <View className="flex-row items-center gap-1">
                    <Ionicons name="checkmark-circle" size={18} color="#059669" />
                    <Text className="text-xs font-semibold text-emerald-700">Verified</Text>
                  </View>
                </View>
              ) : (
                <>
                  <View className="flex-row items-center gap-2.5">
                    <CountryCodePicker
                      selectedCountry={selectedCountry}
                      onSelect={(country) => {
                        setSelectedCountry(country);
                        setLocalPhone((prev) => prev.replace(/\D/g, '').slice(0, country.maxDigits));
                        if (fieldErrors.phoneNumber) {
                          setFieldErrors((prev) => ({ ...prev, phoneNumber: undefined }));
                        }
                      }}
                      disabled={submitting}
                    />
                    <TextInput
                      testID="register-phone-input"
                      value={localPhone}
                      onChangeText={(value) => {
                        setLocalPhone(value.replace(/\D/g, '').slice(0, selectedCountry.maxDigits));
                        if (fieldErrors.phoneNumber) {
                          setFieldErrors((prev) => ({ ...prev, phoneNumber: undefined }));
                        }
                      }}
                      placeholder={selectedCountry.example}
                      placeholderTextColor={colors.text.muted}
                      keyboardType="number-pad"
                      maxLength={selectedCountry.maxDigits}
                      editable={!submitting}
                      className="h-12 flex-1 rounded-2xl border border-surface-border bg-surface-base px-4 text-base text-ink-primary"
                    />
                  </View>
                  <Text className="mt-1.5 text-[11px] text-[#6B585B]">
                    {selectedCountry.name} ({selectedCountry.dialCode}) • {localPhone.length}/{selectedCountry.maxDigits} digits
                  </Text>
                </>
              )}
              {fieldErrors.phoneNumber && (
                <Text testID="register-phone-error" className="mt-1.5 text-xs font-medium text-rose-600">
                  {fieldErrors.phoneNumber}
                </Text>
              )}
            </View>

            {/* Sign-Up Privacy Block List (Optional) */}
            <View>
              <Text className="mb-1 text-sm font-semibold text-ink-primary">
                Hide from Known Contacts (Optional)
              </Text>
              <Text className="mb-2 text-xs text-ink-secondary">
                Enter phone numbers of family, colleagues, or exes separated by commas so they never see your profile.
              </Text>
              <TextInput
                testID="register-block-contacts-input"
                value={blockContactsInput}
                onChangeText={setBlockContactsInput}
                placeholder="+919876500001, +919876500002"
                placeholderTextColor={colors.text.muted}
                editable={!submitting}
                className="h-12 rounded-2xl border border-surface-border bg-surface-base px-4 text-sm text-ink-primary"
              />
            </View>

            <View className="pt-2">
              <PrimaryButton
                testID="register-submit-button"
                label={isPhoneVerified ? 'Complete Registration' : 'Verify Phone & Continue'}
                variant="gold"
                loading={submitting}
                onPress={handleRegister}
              />
            </View>

            <View className="flex-row flex-wrap items-center justify-center">
              <Text className="text-center text-xs text-[#6B585B]">
                By creating an account, you agree to our{' '}
              </Text>
              <Pressable
                testID="register-privacy-policy-link"
                onPress={() => router.push('/privacy-policy' as Href)}
                className="px-0.5 py-0.5"
              >
                <Text className="text-xs font-bold text-[#4A0E17] underline">
                  Terms &amp; Privacy Policy
                </Text>
              </Pressable>
            </View>

            {!isPhoneVerified && (
              <Pressable
                testID="register-back-login-link"
                onPress={() => router.replace('/login')}
                className="items-center py-1"
              >
                <Text className="text-sm font-semibold text-ink-secondary">
                  Already have an account? <Text className="text-brand-primary">Sign In</Text>
                </Text>
              </Pressable>
            )}
          </View>

          {Platform.OS === 'web' && <View nativeID="recaptcha-container" />}
          <DatePickerModal
            visible={dobPickerVisible}
            value={dateOfBirth}
            onSelect={(isoDate) => {
              setDateOfBirth(isoDate);
              if (fieldErrors.dateOfBirth) {
                setFieldErrors((prev) => ({ ...prev, dateOfBirth: undefined }));
              }
            }}
            onClose={() => setDobPickerVisible(false)}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

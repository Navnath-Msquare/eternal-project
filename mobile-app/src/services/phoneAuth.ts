import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  RecaptchaVerifier,
  onAuthStateChanged,
  signInWithCustomToken,
  signInWithPhoneNumber,
  signOut,
  type ApplicationVerifier,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { Platform } from 'react-native';
import {
  getMobileFirebaseServices,
  isMobileFirebaseConfigured,
  isMobileUsingEmulator,
} from '../config/firebase';
import { findCountryRule } from '../constants/countries';

export const GENDER_OPTIONS = [
  { value: 'woman', label: 'Woman' },
  { value: 'man', label: 'Man' },
  { value: 'non_binary', label: 'Non-binary' },
  { value: 'other', label: 'Other' },
] as const;

export type GenderOption = (typeof GENDER_OPTIONS)[number]['value'];

export interface RegisteredUserProfile {
  uid: string;
  fullName?: string;
  firstName: string;
  gender: GenderOption | string;
  phoneNumber: string;
  registrationCompleted: boolean;
  preferencesConfigured?: boolean;
  photosCount?: number;
  selfieSubmitted?: boolean;
  onboardingCompleted?: boolean;
  accountStatus: string;
}

export function isOnboardingFinished(profile: RegisteredUserProfile | null | undefined): boolean {
  if (!profile || !profile.registrationCompleted) {
    return false;
  }
  if (profile.onboardingCompleted === true) {
    return true;
  }
  return Boolean(
    profile.preferencesConfigured &&
      (profile.photosCount ?? 0) >= 6 &&
      profile.selfieSubmitted
  );
}

export function getOnboardingNextRoute(profile: RegisteredUserProfile | null | undefined): string {
  if (!profile || !profile.registrationCompleted) {
    return '/register';
  }
  if (isOnboardingFinished(profile)) {
    return '/home';
  }
  if (!profile.preferencesConfigured) {
    return '/preferences?flow=onboarding';
  }
  if ((profile.photosCount ?? 0) < 6) {
    return '/upload-photos';
  }
  if (!profile.selfieSubmitted) {
    return '/verification?flow=onboarding';
  }
  return '/home';
}

export interface RegistrationFormInput {
  fullName?: string;
  firstName: string;
  dateOfBirth: string;
  gender: GenderOption | '';
  phoneNumber: string;
}

export interface RegistrationValidationErrors {
  fullName?: string;
  firstName?: string;
  dateOfBirth?: string;
  gender?: string;
  phoneNumber?: string;
}

const E164_PHONE_REGEX = /^\+[1-9]\d{6,14}$/;
const DOB_ISO_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const OTP_REGEX = /^\d{4}$/;
export const DEV_HARDCODED_OTP = '1234';

export function formatE164Phone(dialCode: string, localNumber: string): string {
  const digits = localNumber.replace(/\D/g, '');
  const cleanDial = dialCode.startsWith('+') ? dialCode : `+${dialCode}`;
  return `${cleanDial}${digits}`;
}

export function validatePhoneInput(
  dialCode: string,
  localNumber: string,
  countryCode?: string
): string | null {
  const digits = localNumber.replace(/\D/g, '');
  if (!digits) {
    return 'Phone number is required.';
  }

  const rule = findCountryRule(dialCode, countryCode);
  if (rule && (digits.length < rule.minDigits || digits.length > rule.maxDigits)) {
    const expected =
      rule.minDigits === rule.maxDigits
        ? `${rule.maxDigits} digits`
        : `${rule.minDigits}–${rule.maxDigits} digits`;
    return `${rule.name} (${rule.dialCode}) mobile number must be ${expected}.`;
  }

  const e164 = formatE164Phone(dialCode, digits);
  if (!E164_PHONE_REGEX.test(e164)) {
    return 'Please enter a valid phone number.';
  }
  return null;
}

export function validateOtpInput(code: string): string | null {
  const trimmed = code.trim();
  if (!trimmed) {
    return 'Please enter the 4-digit verification code.';
  }
  if (!OTP_REGEX.test(trimmed)) {
    return 'Verification code must be 4 digits.';
  }
  return null;
}

export function calculateAge(dobIso: string, referenceDate: Date = new Date()): number | null {
  const match = DOB_ISO_REGEX.exec(dobIso.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  if (parsed.getTime() > referenceDate.getTime()) {
    return -1;
  }

  let age = referenceDate.getUTCFullYear() - year;
  const monthDiff = referenceDate.getUTCMonth() - (month - 1);
  if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getUTCDate() < day)) {
    age -= 1;
  }
  return age;
}

export function validateRegistrationForm(
  input: RegistrationFormInput
): RegistrationValidationErrors {
  const errors: RegistrationValidationErrors = {};

  const trimmedName = (input.fullName ?? input.firstName).trim().replace(/\s+/g, ' ');
  if (!trimmedName) {
    errors.fullName = 'Full name is required.';
    errors.firstName = 'Full name is required.';
  } else if (trimmedName.length < 2 || trimmedName.length > 80) {
    errors.fullName = 'Full name must be between 2 and 80 characters.';
    errors.firstName = 'Full name must be between 2 and 80 characters.';
  }

  const trimmedDob = input.dateOfBirth.trim();
  if (!trimmedDob) {
    errors.dateOfBirth = 'Date of birth is required.';
  } else {
    const age = calculateAge(trimmedDob);
    if (age === null || age < 0) {
      errors.dateOfBirth = 'Enter a valid date in YYYY-MM-DD format.';
    } else if (age < 18) {
      errors.dateOfBirth = 'You must be at least 18 years old to join Eternal.';
    } else if (age > 120) {
      errors.dateOfBirth = 'Please enter a valid birth year.';
    }
  }

  if (!input.gender) {
    errors.gender = 'Please select your gender.';
  }

  if (!E164_PHONE_REGEX.test(input.phoneNumber.trim())) {
    errors.phoneNumber = 'A valid verified phone number is required.';
  }

  return errors;
}

export function mapPhoneAuthError(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String((error as { code: unknown }).code);
    switch (code) {
      case 'auth/invalid-phone-number':
        return 'The phone number format is invalid. Please check your country code and number.';
      case 'auth/invalid-verification-code':
        return 'Invalid OTP code. Please check the 4-digit code and try again.';
      case 'auth/code-expired':
      case 'auth/session-expired':
        return 'This OTP code has expired. Please request a new code.';
      case 'auth/too-many-requests':
        return 'Too many verification attempts. Please wait a moment and try again.';
      case 'auth/quota-exceeded':
        return 'SMS verification quota reached. Please try again later.';
      case 'auth/network-request-failed':
        return 'Network error while verifying your phone number. Please check Wi-Fi and make sure Firebase Emulators (npm start) are running.';
      case 'functions/not-found':
      case 'not-found':
        return 'Backend OTP function (verifyDevPhoneOtp) is not loaded yet. Wait a moment or restart firebase-backend (npm start).';
      case 'functions/deadline-exceeded':
      case 'deadline-exceeded':
      case 'functions/unavailable':
      case 'unavailable':
      case 'functions/internal':
      case 'internal':
        return 'Backend server is warming up or unreachable on port 5001. Wait 2 seconds and try again (ensure firebase-backend npm start is running and phone & PC are on the same Wi-Fi).';
      case 'auth/invalid-refresh-token':
      case 'auth/user-token-expired':
        return 'Your previous session expired. Please verify with OTP 1234 again.';
      case 'functions/already-exists':
      case 'already-exists':
        return 'An account is already registered for this phone number.';
      case 'functions/failed-precondition':
      case 'failed-precondition':
        return error instanceof Error
          ? error.message
          : 'You do not meet the age eligibility requirements.';
      default:
        break;
    }
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return 'Unable to complete authentication. Please try again.';
}

export function isTestPhoneOtpEnabled(): boolean {
  return (
    isMobileUsingEmulator() ||
    process.env.EXPO_PUBLIC_ALLOW_TEST_OTP?.trim().toLowerCase() === 'true'
  );
}

export function createPhoneApplicationVerifier(
  containerId = 'recaptcha-container'
): ApplicationVerifier | undefined {
  const services = getMobileFirebaseServices();
  if (!services) {
    return undefined;
  }

  if (Platform.OS === 'web') {
    return new RecaptchaVerifier(services.auth, containerId, { size: 'invisible' });
  }

  // Firebase Auth Emulator & free test APK mode accept a local ApplicationVerifier without DOM reCAPTCHA.
  if (isTestPhoneOtpEnabled()) {
    return {
      type: 'recaptcha',
      verify: async () => 'local-firebase-emulator-verifier-token',
    };
  }

  return undefined;
}

interface DevOtpCallableResult {
  customToken: string;
  uid: string;
  phoneNumber: string;
  registered?: boolean;
  profile?: RegisteredUserProfile | null;
}

const verifiedOtpMetaCache = new Map<
  string,
  { registered: boolean; profile: RegisteredUserProfile | null; cachedAt: number }
>();
const PROFILE_CACHE_PREFIX = '@eternal/profile_cache:';
let devWorkerWarmed = false;
let registrationWorkersWarmed = false;

export async function readCachedMobileProfile(uid: string): Promise<RegisteredUserProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(`${PROFILE_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RegisteredUserProfile | null;
    if (parsed && typeof parsed.uid === 'string' && parsed.registrationCompleted === true) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function writeCachedMobileProfile(
  uid: string,
  profile: RegisteredUserProfile | null
): Promise<void> {
  try {
    if (profile && profile.registrationCompleted) {
      await AsyncStorage.setItem(`${PROFILE_CACHE_PREFIX}${uid}`, JSON.stringify(profile));
    } else {
      await AsyncStorage.removeItem(`${PROFILE_CACHE_PREFIX}${uid}`);
    }
  } catch {
    // Ignore storage cache errors
  }
}

async function callDevOtpEndpoint(
  payload: Record<string, unknown>,
  timeoutMs = 8000
): Promise<DevOtpCallableResult> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Unable to initialize Firebase services.');
  }

  // Call the Functions emulator HTTP endpoint directly to bypass Firebase SDK authStateReady() locks on login.
  if (services.functionsBaseUrl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${services.functionsBaseUrl}/verifyDevPhoneOtp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: payload }),
        signal: controller.signal,
      });
      const json = (await response.json().catch(() => null)) as {
        result?: DevOtpCallableResult;
        error?: { status?: string; message?: string };
      } | null;

      if (!response.ok || json?.error) {
        const status = (json?.error?.status || 'internal').toLowerCase().replace(/_/g, '-');
        const err = new Error(json?.error?.message || 'Unable to verify OTP.') as Error & {
          code?: string;
        };
        err.code = `functions/${status}`;
        throw err;
      }

      if (json && 'result' in json && json.result) {
        return json.result;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        const timeoutErr = new Error('OTP verification timed out.') as Error & { code?: string };
        timeoutErr.code = 'functions/deadline-exceeded';
        throw timeoutErr;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  const callable = httpsCallable<Record<string, unknown>, DevOtpCallableResult>(
    services.functions,
    'verifyDevPhoneOtp',
    { timeout: timeoutMs }
  );
  const res = await callable(payload);
  return res.data;
}

export function warmDevOtpWorker(): void {
  if (devWorkerWarmed || !isTestPhoneOtpEnabled() || !isMobileFirebaseConfigured()) {
    return;
  }
  devWorkerWarmed = true;
  void callDevOtpEndpoint({ warmup: true }, 25000).catch(() => {
    devWorkerWarmed = false;
  });
}

export function warmRegistrationWorkers(): void {
  if (registrationWorkersWarmed || !isMobileFirebaseConfigured()) {
    return;
  }
  const services = getMobileFirebaseServices();
  if (!services) {
    return;
  }
  registrationWorkersWarmed = true;
  const warmReg = httpsCallable(services.functions, 'registerUser', { timeout: 30000 });
  const warmPhotos = httpsCallable(services.functions, 'saveProfilePhotos', { timeout: 30000 });
  void warmReg({}).catch(() => undefined);
  void warmPhotos({}).catch(() => undefined);
}

export function consumeCachedVerificationMeta(uid: string): {
  registered: boolean;
  profile: RegisteredUserProfile | null;
} | null {
  const hit = verifiedOtpMetaCache.get(uid) ?? null;
  if (!hit) {
    return null;
  }
  if (Date.now() - hit.cachedAt > 60000) {
    verifiedOtpMetaCache.delete(uid);
    return null;
  }
  return { registered: hit.registered, profile: hit.profile };
}
export async function requestPhoneOtp(
  e164Phone: string,
  verifier?: ApplicationVerifier
): Promise<ConfirmationResult> {
  if (!isMobileFirebaseConfigured()) {
    throw new Error(
      'Firebase configuration is missing. Configure mobile-app/.env before using Phone Auth.'
    );
  }
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Unable to initialize Firebase services.');
  }

  if (isTestPhoneOtpEnabled()) {
    const fetchToken = async (): Promise<{ data: DevOtpCallableResult }> => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const data = await callDevOtpEndpoint(
            { phoneNumber: e164Phone, otpCode: DEV_HARDCODED_OTP },
            45000
          );
          devWorkerWarmed = true;
          return { data };
        } catch (err) {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 150));
            continue;
          }
          throw err;
        }
      }
      throw new Error('Unable to reach local OTP service.');
    };

    // Start minting the dev token immediately on Continue so OTP submit completes near-instantly.
    let prefetchedPromise: Promise<{ data: DevOtpCallableResult }> | null = fetchToken();
    void prefetchedPromise.catch(() => {
      prefetchedPromise = null;
    });

    return {
      verificationId: `dev-otp-${e164Phone}`,
      confirm: async (code: string) => {
        const trimmed = code.trim();
        if (trimmed !== DEV_HARDCODED_OTP) {
          const invalidErr = new Error('Invalid OTP code. Please enter 1234.');
          (invalidErr as Error & { code?: string }).code = 'auth/invalid-verification-code';
          throw invalidErr;
        }
        const response = prefetchedPromise
          ? await prefetchedPromise.catch(() => fetchToken())
          : await fetchToken();
        if (typeof response.data.registered === 'boolean') {
          verifiedOtpMetaCache.set(response.data.uid, {
            registered: response.data.registered,
            profile: response.data.profile ?? null,
            cachedAt: Date.now(),
          });
          if (response.data.registered && response.data.profile) {
            void writeCachedMobileProfile(response.data.uid, response.data.profile);
          }
        }
        try {
          return await signInWithCustomToken(services.auth, response.data.customToken);
        } catch (err) {
          const errCode =
            typeof err === 'object' && err !== null && 'code' in err
              ? String((err as { code: unknown }).code)
              : '';
          if (
            errCode === 'auth/invalid-refresh-token' ||
            errCode === 'auth/user-token-expired'
          ) {
            await signOut(services.auth).catch(() => undefined);
            return signInWithCustomToken(services.auth, response.data.customToken);
          }
          throw err;
        }
      },
    };
  }

  const resolvedVerifier = verifier ?? createPhoneApplicationVerifier();
  if (!resolvedVerifier) {
    throw new Error(
      'Live native Phone Auth requires a reCAPTCHA WebView or native Firebase Auth build. Enable local emulator mode in .env for local testing.'
    );
  }

  try {
    return await signInWithPhoneNumber(services.auth, e164Phone, resolvedVerifier);
  } catch (error) {
    throw new Error(mapPhoneAuthError(error));
  }
}

export async function verifyPhoneOtp(
  confirmationResult: ConfirmationResult,
  otpCode: string
): Promise<User> {
  try {
    const credential = await confirmationResult.confirm(otpCode.trim());
    return credential.user;
  } catch (error) {
    throw new Error(mapPhoneAuthError(error));
  }
}

export async function fetchRegistrationStatus(uid: string): Promise<{
  registered: boolean;
  profile: RegisteredUserProfile | null;
}> {
  const services = getMobileFirebaseServices();
  if (!services) {
    return { registered: false, profile: null };
  }

  try {
    const [snap, prefSnap] = await Promise.race([
      Promise.all([
        getDoc(doc(services.db, 'users', uid)),
        getDoc(doc(services.db, 'userPreferences', uid)),
      ]),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('firestore-status-timeout')), 2000)
      ),
    ]);
    if (!snap.exists()) {
      return { registered: false, profile: null };
    }
    const data = snap.data();
    const photosCount = Array.isArray(data.photos) ? data.photos.length : 0;
    const selfieSubmitted =
      Boolean(data.selfieVerification) ||
      (typeof data.verificationStatus === 'string' && data.verificationStatus !== 'unsubmitted') ||
      data.isVerified === true;
    const preferencesConfigured = prefSnap.exists();
    const onboardingCompleted =
      data.onboardingCompleted === true ||
      (preferencesConfigured && photosCount >= 6 && selfieSubmitted);
    return {
      registered: data.registrationCompleted === true,
      profile: {
        uid,
        fullName:
          typeof data.fullName === 'string'
            ? data.fullName
            : typeof data.displayName === 'string'
              ? data.displayName
              : typeof data.firstName === 'string'
                ? data.firstName
                : '',
        firstName: typeof data.firstName === 'string' ? data.firstName : '',
        gender: typeof data.gender === 'string' ? data.gender : '',
        phoneNumber: typeof data.phoneNumber === 'string' ? data.phoneNumber : '',
        registrationCompleted: data.registrationCompleted === true,
        preferencesConfigured,
        photosCount,
        selfieSubmitted,
        onboardingCompleted,
        accountStatus: typeof data.accountStatus === 'string' ? data.accountStatus : 'active',
      },
    };
  } catch {
    const callable = httpsCallable<undefined, { registered: boolean; profile: RegisteredUserProfile | null }>(
      services.functions,
      'getRegistrationStatus',
      { timeout: 15000 }
    );
    const response = await callable();
    return response.data;
  }
}

export async function submitUserRegistration(
  input: RegistrationFormInput
): Promise<RegisteredUserProfile> {
  const services = getMobileFirebaseServices();
  if (!services || !services.auth.currentUser) {
    throw new Error('Please verify your phone number via OTP before registering.');
  }

  const cleanFullName = (input.fullName ?? input.firstName).trim().replace(/\s+/g, ' ');
  const payload: RegistrationFormInput = {
    ...input,
    fullName: cleanFullName,
    firstName: cleanFullName.split(' ')[0] || cleanFullName,
  };
  const callable = httpsCallable<
    RegistrationFormInput,
    { registered: boolean; profile: RegisteredUserProfile }
  >(services.functions, 'registerUser', { timeout: 30000 });

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await callable(payload);
      return response.data.profile;
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code).toLowerCase()
          : '';
      const isTransient =
        code.includes('internal') ||
        code.includes('unavailable') ||
        code.includes('deadline-exceeded');
      if (isTransient && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      if (code.includes('already-exists')) {
        const existing = await fetchRegistrationStatus(services.auth.currentUser.uid).catch(
          () => null
        );
        if (existing?.registered && existing.profile) {
          return existing.profile;
        }
      }
      throw new Error(mapPhoneAuthError(error));
    }
  }
  throw new Error('Registration timed out. Please try again.');
}

export async function signOutMobileUser(): Promise<void> {
  const services = getMobileFirebaseServices();
  if (!services) {
    return;
  }
  await signOut(services.auth);
}

export function subscribeToMobileAuth(
  onUserChanged: (user: User | null) => void
): () => void {
  const services = getMobileFirebaseServices();
  if (!services) {
    onUserChanged(null);
    return () => {};
  }
  return onAuthStateChanged(services.auth, onUserChanged);
}

import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { auth, db } from '../config/firebaseAdmin';
import { isValidE164Phone } from './validation';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';
export const DEV_HARDCODED_OTP = '1234';

/**
 * Local Firebase Emulator helper that verifies the hardcoded 4-digit dev OTP (`1234`),
 * ensures an Auth user exists for the E.164 phone number, and mints a custom sign-in token.
 */
export async function handleVerifyDevPhoneOtp(data: unknown) {
  const isEmulator =
    process.env.FUNCTIONS_EMULATOR === 'true' ||
    Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  const allowTestOtp = process.env.ALLOW_TEST_PHONE_OTP === 'true';

  if (!isEmulator && !allowTestOtp) {
    throw new HttpsError(
      'failed-precondition',
      'Development OTP verification is only enabled in local Firebase Emulator mode.'
    );
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'OTP verification payload must be an object.');
  }

  const payload = data as Record<string, unknown>;
  if (payload.warmup === true) {
    return { warmed: true };
  }

  const phoneNumber = typeof payload.phoneNumber === 'string' ? payload.phoneNumber.trim() : '';
  const otpCode = typeof payload.otpCode === 'string' ? payload.otpCode.trim() : '';

  if (!isValidE164Phone(phoneNumber)) {
    throw new HttpsError(
      'invalid-argument',
      'Phone number must be in valid international E.164 format (e.g. +919876543210).'
    );
  }

  if (otpCode !== DEV_HARDCODED_OTP) {
    throw new HttpsError('permission-denied', 'Invalid OTP code. Please enter 1234.');
  }

  let userRecord;
  try {
    userRecord = await auth.getUserByPhoneNumber(phoneNumber);
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : '';
    if (code !== 'auth/user-not-found') {
      throw error;
    }
    userRecord = await auth.createUser({ phoneNumber });
  }

  const [customToken, userSnap, prefSnap] = await Promise.all([
    auth.createCustomToken(userRecord.uid),
    Promise.resolve()
      .then(() => db.collection('users').doc(userRecord.uid).get())
      .catch(() => null),
    Promise.resolve()
      .then(() => db.collection('userPreferences').doc(userRecord.uid).get())
      .catch(() => null),
  ]);

  let registered = false;
  let profile: Record<string, unknown> | null = null;
  if (userSnap && userSnap.exists) {
    const userData = userSnap.data() ?? {};
    registered = userData.registrationCompleted === true;
    if (registered) {
      const photosCount = Array.isArray(userData.photos) ? userData.photos.length : 0;
      const selfieSubmitted =
        Boolean(userData.selfieVerification) ||
        (typeof userData.verificationStatus === 'string' &&
          userData.verificationStatus !== 'unsubmitted') ||
        userData.isVerified === true;
      const preferencesConfigured = Boolean(prefSnap && prefSnap.exists);
      const onboardingCompleted =
        userData.onboardingCompleted === true ||
        (preferencesConfigured && photosCount >= 6 && selfieSubmitted);

      profile = {
        uid: userRecord.uid,
        fullName:
          typeof userData.fullName === 'string'
            ? userData.fullName
            : typeof userData.displayName === 'string'
              ? userData.displayName
              : typeof userData.firstName === 'string'
                ? userData.firstName
                : '',
        firstName: typeof userData.firstName === 'string' ? userData.firstName : '',
        gender: typeof userData.gender === 'string' ? userData.gender : '',
        phoneNumber:
          typeof userData.phoneNumber === 'string' ? userData.phoneNumber : phoneNumber,
        registrationCompleted: true,
        preferencesConfigured,
        photosCount,
        selfieSubmitted,
        onboardingCompleted,
        accountStatus:
          typeof userData.accountStatus === 'string' ? userData.accountStatus : 'active',
        waitlistStatus:
          typeof userData.waitlistStatus === 'string' ? userData.waitlistStatus : 'active',
      };
    }
  }

  return {
    customToken,
    uid: userRecord.uid,
    phoneNumber,
    registered,
    profile,
  };
}

export const verifyDevPhoneOtp = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    return handleVerifyDevPhoneOtp(request.data);
  }
);

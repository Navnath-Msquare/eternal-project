import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db } from '../config/firebaseAdmin';
import { generateUserCode } from '../db/mongoRepository';
import { validateRegistrationPayload } from './validation';
import { triggerExpiredSelfieVideoSweepInBackground } from './verification';
export { DEV_HARDCODED_OTP, handleVerifyDevPhoneOtp, verifyDevPhoneOtp } from './devOtp';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

/**
 * Registers a verified Firebase Phone Auth user inside a Firestore transaction,
 * enforcing 18+ age eligibility and preventing duplicate UID or phone profiles.
 */
export async function handleRegisterUser(
  uid: string | undefined,
  verifiedPhone: string | undefined,
  verifiedEmail: string | undefined,
  data: unknown
) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required to register.');
  }

  const { validated, dobDate, age } = validateRegistrationPayload(data, verifiedPhone);

  let waitlistEnabled = false;
  try {
    const discoverySettingsSnap = await db.collection('appSettings').doc('discovery').get();
    waitlistEnabled = discoverySettingsSnap?.data?.()?.waitlistEnabled === true;
  } catch {
    waitlistEnabled = false;
  }
  const initialWaitlistStatus = waitlistEnabled ? 'waitlisted' : 'active';

  const userRef = db.collection('users').doc(uid);
  const phoneKey = encodeURIComponent(validated.phoneNumber);
  const phoneRef = db.collection('phoneRegistrations').doc(phoneKey);

  await db.runTransaction(async (tx) => {
    const [existingUser, existingPhone] = await Promise.all([
      tx.get(userRef),
      tx.get(phoneRef),
    ]);

    if (existingUser.exists) {
      throw new HttpsError(
        'already-exists',
        'An account is already registered for this user.'
      );
    }

    if (existingPhone.exists && existingPhone.data()?.uid !== uid) {
      throw new HttpsError(
        'already-exists',
        'This phone number is already associated with an existing account.'
      );
    }

    const now = FieldValue.serverTimestamp();
    const userCode = generateUserCode(uid);

    tx.set(phoneRef, {
      uid,
      phoneNumber: validated.phoneNumber,
      createdAt: now,
    });

    tx.set(userRef, {
      uid,
      userCode,
      fullName: validated.fullName,
      firstName: validated.firstName,
      displayName: validated.fullName,
      dateOfBirth: Timestamp.fromDate(dobDate),
      dobIso: validated.dateOfBirth,
      age,
      gender: validated.gender,
      phoneNumber: validated.phoneNumber,
      email: verifiedEmail ?? null,
      bio: '',
      jobTitle: '',
      education: '',
      heightCm: null,
      interests: [],
      hobbies: [],
      lifestyle: {},
      location: { city: '', country: '' },
      photos: [],
      profileCompletion: 0,
      isVerified: false,
      verificationStatus: 'unsubmitted',
      verificationRejectionReason: null,
      selfieVerification: null,
      subscriptionStatus: 'free',
      subscriptionExpiresAt: null,
      latestOrderId: null,
      orderIds: [],
      accountStatus: 'active',
      waitlistStatus: initialWaitlistStatus,
      safetyScreeningStatus: 'normal',
      safetyRiskLevel: 'normal',
      blockedPhoneNumbers: [],
      registrationCompleted: true,
      onboardingCompleted: false,
      createdAt: now,
      updatedAt: now,
    });
  });

  const { syncUserRegistrationToMongo } = await import('../db/mongoRepository');
  await syncUserRegistrationToMongo({
    uid,
    fullName: validated.fullName,
    firstName: validated.firstName,
    displayName: validated.fullName,
    dobIso: validated.dateOfBirth,
    age,
    gender: validated.gender,
    phoneNumber: validated.phoneNumber,
    email: verifiedEmail ?? null,
    waitlistStatus: initialWaitlistStatus,
  });

  return {
    registered: true,
    profile: {
      uid,
      fullName: validated.fullName,
      firstName: validated.firstName,
      gender: validated.gender,
      phoneNumber: validated.phoneNumber,
      registrationCompleted: true,
      accountStatus: 'active',
      waitlistStatus: initialWaitlistStatus,
    },
  };
}

export const registerUser = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    return handleRegisterUser(
      request.auth?.uid,
      request.auth?.token.phone_number,
      request.auth?.token.email,
      request.data
    );
  }
);

/**
 * Checks whether the currently authenticated user has completed registration.
 */
export async function handleGetRegistrationStatus(uid: string | undefined) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  triggerExpiredSelfieVideoSweepInBackground();

  const prefDocRef = db.collection('userPreferences').doc(uid);
  const [snapshot, prefSnapshot] = await Promise.all([
    db.collection('users').doc(uid).get(),
    typeof prefDocRef.get === 'function'
      ? prefDocRef.get().catch(() => null)
      : Promise.resolve(null),
  ]);
  if (!snapshot.exists) {
    return { registered: false, profile: null };
  }

  const data = snapshot.data() ?? {};
  const photosCount = Array.isArray(data.photos) ? data.photos.length : 0;
  const selfieSubmitted =
    Boolean(data.selfieVerification) ||
    (typeof data.verificationStatus === 'string' && data.verificationStatus !== 'unsubmitted') ||
    data.isVerified === true;
  const preferencesConfigured = Boolean(prefSnapshot && prefSnapshot.exists);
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
      waitlistStatus: typeof data.waitlistStatus === 'string' ? data.waitlistStatus : 'active',
    },
  };
}

export const getRegistrationStatus = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => {
    return handleGetRegistrationStatus(request.auth?.uid);
  }
);

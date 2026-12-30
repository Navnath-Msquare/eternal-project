import type { ApplicationVerifier, ConfirmationResult, User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getMobileFirebaseServices, isMobileFirebaseConfigured } from '../config/firebase';
import {
  consumeCachedVerificationMeta,
  fetchRegistrationStatus,
  formatE164Phone,
  readCachedMobileProfile,
  requestPhoneOtp,
  signOutMobileUser,
  submitUserRegistration,
  subscribeToMobileAuth,
  verifyPhoneOtp,
  warmDevOtpWorker,
  writeCachedMobileProfile,
  type RegisteredUserProfile,
  type RegistrationFormInput,
} from '../services/phoneAuth';

export interface MobileAuthContextValue {
  user: User | null;
  profile: RegisteredUserProfile | null;
  authLoading: boolean;
  pendingPhone: string | null;
  error: string | null;
  isConfigured: boolean;
  sendOtp: (
    dialCode: string,
    localPhone: string,
    verifier?: ApplicationVerifier
  ) => Promise<boolean>;
  resendOtp: (verifier?: ApplicationVerifier) => Promise<boolean>;
  confirmOtp: (
    otpCode: string
  ) => Promise<{
    verified: boolean;
    registered: boolean;
    profile: RegisteredUserProfile | null;
  }>;
  completeRegistration: (
    input: RegistrationFormInput
  ) => Promise<RegisteredUserProfile | null>;
  refreshProfile: () => Promise<RegisteredUserProfile | null>;
  logout: () => Promise<void>;
  clearError: () => void;
}

const MobileAuthContext = createContext<MobileAuthContextValue | null>(null);

interface MobileAuthProviderProps {
  children: ReactNode;
  testValue?: MobileAuthContextValue;
}

export function MobileAuthProvider({ children, testValue }: MobileAuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<RegisteredUserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(
    !testValue && isMobileFirebaseConfigured()
  );
  const [pendingPhone, setPendingPhone] = useState<string | null>(null);
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const verifiedCacheRef = useState(
    () => new Map<string, { registered: boolean; profile: RegisteredUserProfile | null }>()
  )[0];
  const sawRegisteredDocRef = useRef(false);

  const configured = isMobileFirebaseConfigured();

  useEffect(() => {
    if (testValue) {
      return;
    }
    if (!configured) {
      setAuthLoading(false);
      return;
    }

    warmDevOtpWorker();
    let active = true;

    const unsubscribe = subscribeToMobileAuth(async (firebaseUser) => {
      if (!active) {
        return;
      }
      if (!firebaseUser) {
        setUser(null);
        setProfile(null);
        setAuthLoading(false);
        return;
      }

      const freshLoginMeta =
        consumeCachedVerificationMeta(firebaseUser.uid) ??
        verifiedCacheRef.get(firebaseUser.uid) ??
        null;
      if (freshLoginMeta) {
        setUser(firebaseUser);
        setAuthLoading(false);
        verifiedCacheRef.set(firebaseUser.uid, freshLoginMeta);
        setProfile(freshLoginMeta.registered ? freshLoginMeta.profile : null);
        return;
      }

      // Verify restored token before mounting Firestore listeners so stale emulator/live tokens
      // are cleared silently without triggering Firestore Watch auth/invalid-refresh-token errors.
      try {
        await firebaseUser.getIdToken();
      } catch (err) {
        if (!active) return;
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code: unknown }).code)
            : '';
        const msg = err instanceof Error ? err.message : '';
        if (
          code === 'auth/invalid-refresh-token' ||
          code === 'auth/user-token-expired' ||
          code === 'auth/user-not-found' ||
          msg.includes('invalid-refresh-token')
        ) {
          await signOutMobileUser().catch(() => undefined);
          void writeCachedMobileProfile(firebaseUser.uid, null);
          setUser(null);
          setProfile(null);
          setAuthLoading(false);
          return;
        }
      }

      if (!active) return;
      setUser(firebaseUser);
      setAuthLoading(false);

      const localProfile = await readCachedMobileProfile(firebaseUser.uid);
      if (!active) return;
      if (localProfile) {
        verifiedCacheRef.set(firebaseUser.uid, { registered: true, profile: localProfile });
        setProfile(localProfile);
      }

      try {
        const status = await fetchRegistrationStatus(firebaseUser.uid);
        if (!active) return;
        verifiedCacheRef.set(firebaseUser.uid, status);
        setProfile(status.registered ? status.profile : null);
        void writeCachedMobileProfile(
          firebaseUser.uid,
          status.registered ? status.profile : null
        );
      } catch (err) {
        if (!active) return;
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code: unknown }).code)
            : '';
        const msg = err instanceof Error ? err.message : '';
        if (
          code === 'auth/invalid-refresh-token' ||
          code === 'auth/user-token-expired' ||
          code === 'auth/user-not-found' ||
          msg.includes('invalid-refresh-token')
        ) {
          await signOutMobileUser().catch(() => undefined);
          setUser(null);
          setProfile(null);
          void writeCachedMobileProfile(firebaseUser.uid, null);
        } else if (!localProfile) {
          setProfile(null);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [configured, testValue]);

  useEffect(() => {
    if (testValue || !configured || !user?.uid) {
      sawRegisteredDocRef.current = false;
      return;
    }
    const services = getMobileFirebaseServices();
    if (!services) return;

    if (profile?.registrationCompleted) {
      sawRegisteredDocRef.current = true;
    }

    const uid = user.uid;
    const unsubscribeDoc = onSnapshot(
      doc(services.db, 'users', uid),
      (snap) => {
        if (!snap.exists()) {
          if (sawRegisteredDocRef.current) {
            sawRegisteredDocRef.current = false;
            verifiedCacheRef.clear();
            void writeCachedMobileProfile(uid, null);
            void signOutMobileUser().catch(() => undefined);
            setUser(null);
            setProfile(null);
          }
          return;
        }

        const data = snap.data();
        if (data.registrationCompleted === true) {
          sawRegisteredDocRef.current = true;
        }

        setProfile((prev) => {
          const photosCount = Array.isArray(data.photos) ? data.photos.length : prev?.photosCount ?? 0;
          const selfieSubmitted =
            Boolean(data.selfieVerification) ||
            (typeof data.verificationStatus === 'string' &&
              data.verificationStatus !== 'unsubmitted') ||
            data.isVerified === true ||
            Boolean(prev?.selfieSubmitted);
          const preferencesConfigured =
            prev?.preferencesConfigured ?? data.onboardingCompleted === true;
          const onboardingCompleted =
            data.onboardingCompleted === true ||
            Boolean(preferencesConfigured && photosCount >= 6 && selfieSubmitted);
          const nextProfile: RegisteredUserProfile = {
            uid,
            fullName:
              typeof data.fullName === 'string'
                ? data.fullName
                : typeof data.displayName === 'string'
                  ? data.displayName
                  : typeof data.firstName === 'string'
                    ? data.firstName
                    : prev?.fullName ?? '',
            firstName:
              typeof data.firstName === 'string' ? data.firstName : prev?.firstName ?? '',
            gender: typeof data.gender === 'string' ? data.gender : prev?.gender ?? '',
            phoneNumber:
              typeof data.phoneNumber === 'string' ? data.phoneNumber : prev?.phoneNumber ?? '',
            registrationCompleted: data.registrationCompleted === true,
            preferencesConfigured,
            photosCount,
            selfieSubmitted,
            onboardingCompleted,
            accountStatus:
              typeof data.accountStatus === 'string' ? data.accountStatus : 'active',
          };
          verifiedCacheRef.set(uid, {
            registered: nextProfile.registrationCompleted,
            profile: nextProfile.registrationCompleted ? nextProfile : null,
          });
          void writeCachedMobileProfile(
            uid,
            nextProfile.registrationCompleted ? nextProfile : null
          );
          return nextProfile.registrationCompleted ? nextProfile : null;
        });
      },
      () => {
        // Ignore transient permission/emulator listener errors cleanly.
      }
    );

    return () => {
      unsubscribeDoc();
    };
  }, [configured, profile?.registrationCompleted, testValue, user?.uid, verifiedCacheRef]);

  const sendOtp = useCallback(
    async (
      dialCode: string,
      localPhone: string,
      verifier?: ApplicationVerifier
    ): Promise<boolean> => {
      setError(null);
      const e164 = formatE164Phone(dialCode, localPhone);
      try {
        const result = await requestPhoneOtp(e164, verifier);
        setPendingPhone(e164);
        setConfirmationResult(result);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to send OTP.');
        return false;
      }
    },
    []
  );

  const resendOtp = useCallback(
    async (verifier?: ApplicationVerifier): Promise<boolean> => {
      if (!pendingPhone) {
        setError('No phone number pending verification.');
        return false;
      }
      setError(null);
      try {
        const result = await requestPhoneOtp(pendingPhone, verifier);
        setConfirmationResult(result);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to resend OTP.');
        return false;
      }
    },
    [pendingPhone]
  );

  const confirmOtp = useCallback(
    async (
      otpCode: string
    ): Promise<{
      verified: boolean;
      registered: boolean;
      profile: RegisteredUserProfile | null;
    }> => {
      if (!confirmationResult) {
        setError('Verification session expired. Please request a new OTP.');
        return { verified: false, registered: false, profile: null };
      }

      setError(null);
      try {
        const verifiedUser = await verifyPhoneOtp(confirmationResult, otpCode);
        const cached =
          consumeCachedVerificationMeta(verifiedUser.uid) ??
          verifiedCacheRef.get(verifiedUser.uid) ??
          null;
        if (cached) {
          verifiedCacheRef.set(verifiedUser.uid, cached);
        }
        setUser(verifiedUser);
        setConfirmationResult(null);

        const status = cached ?? (await fetchRegistrationStatus(verifiedUser.uid));
        verifiedCacheRef.set(verifiedUser.uid, status);
        const resolvedProfile = status.registered ? status.profile : null;
        setProfile(resolvedProfile);
        void writeCachedMobileProfile(verifiedUser.uid, resolvedProfile);
        return { verified: true, registered: status.registered, profile: resolvedProfile };
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Invalid verification code.');
        return { verified: false, registered: false, profile: null };
      }
    },
    [confirmationResult]
  );

  const completeRegistration = useCallback(
    async (input: RegistrationFormInput): Promise<RegisteredUserProfile | null> => {
      setError(null);
      try {
        const createdProfile = await submitUserRegistration(input);
        const hydratedProfile: RegisteredUserProfile = {
          ...createdProfile,
          preferencesConfigured: false,
          photosCount: 0,
          selfieSubmitted: false,
          onboardingCompleted: false,
        };
        verifiedCacheRef.set(hydratedProfile.uid, { registered: true, profile: hydratedProfile });
        void writeCachedMobileProfile(hydratedProfile.uid, hydratedProfile);
        setProfile(hydratedProfile);
        setPendingPhone(null);
        return hydratedProfile;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Registration failed.');
        return null;
      }
    },
    []
  );

  const refreshProfile = useCallback(async (): Promise<RegisteredUserProfile | null> => {
    const uid = user?.uid;
    if (!uid) return null;
    try {
      const status = await fetchRegistrationStatus(uid);
      const resolved = status.registered ? status.profile : null;
      verifiedCacheRef.set(uid, status);
      setProfile(resolved);
      void writeCachedMobileProfile(uid, resolved);
      return resolved;
    } catch {
      return profile;
    }
  }, [profile, user?.uid]);

  const logout = useCallback(async () => {
    setError(null);
    const currentUid = user?.uid;
    verifiedCacheRef.clear();
    if (currentUid) {
      void writeCachedMobileProfile(currentUid, null);
    }
    await signOutMobileUser();
    setUser(null);
    setProfile(null);
    setPendingPhone(null);
    setConfirmationResult(null);
  }, [user?.uid]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const value: MobileAuthContextValue = testValue ?? {
    user,
    profile,
    authLoading,
    pendingPhone,
    error,
    isConfigured: configured,
    sendOtp,
    resendOtp,
    confirmOtp,
    completeRegistration,
    refreshProfile,
    logout,
    clearError,
  };

  return <MobileAuthContext.Provider value={value}>{children}</MobileAuthContext.Provider>;
}

export function useMobileAuth(): MobileAuthContextValue {
  const ctx = useContext(MobileAuthContext);
  if (!ctx) {
    throw new Error('useMobileAuth must be used within a MobileAuthProvider');
  }
  return ctx;
}

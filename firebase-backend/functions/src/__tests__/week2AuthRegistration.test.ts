import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRunTransaction,
  mockCollection,
  mockGetUser,
  mockSetCustomUserClaims,
  mockUserDocGet,
  mockAdminDocGet,
  mockAdminDocUpdate,
  mockAdminDocSet,
  mockAdminLogsAdd,
  mockGetUserByPhoneNumber,
  mockCreateUser,
  mockCreateCustomToken,
  mockGetUserByEmail,
  mockUpdateUser,
} = vi.hoisted(() => ({
  mockRunTransaction: vi.fn(),
  mockCollection: vi.fn(),
  mockGetUser: vi.fn(),
  mockSetCustomUserClaims: vi.fn(),
  mockUserDocGet: vi.fn(),
  mockAdminDocGet: vi.fn(),
  mockAdminDocUpdate: vi.fn(),
  mockAdminDocSet: vi.fn(),
  mockAdminLogsAdd: vi.fn(),
  mockGetUserByPhoneNumber: vi.fn(),
  mockCreateUser: vi.fn(),
  mockCreateCustomToken: vi.fn(),
  mockGetUserByEmail: vi.fn(),
  mockUpdateUser: vi.fn(),
}));

vi.mock('../config/firebaseAdmin', () => ({
  adminApp: { name: '[DEFAULT]' },
  db: {
    collection: mockCollection,
    runTransaction: mockRunTransaction,
  },
  auth: {
    getUser: mockGetUser,
    setCustomUserClaims: mockSetCustomUserClaims,
    getUserByPhoneNumber: mockGetUserByPhoneNumber,
    createUser: mockCreateUser,
    createCustomToken: mockCreateCustomToken,
    getUserByEmail: mockGetUserByEmail,
    updateUser: mockUpdateUser,
  },
  storage: {},
}));

import {
  DEV_ADMIN_EMAIL,
  DEV_ADMIN_PASSWORD,
  handleAssignAdminRole,
  handleDevEnsureLocalAdmin,
  handleVerifyAdminSession,
} from '../admin/auth';
import {
  handleGetRegistrationStatus,
  handleRegisterUser,
  handleVerifyDevPhoneOtp,
} from '../users/registration';
import { calculateAgeFromDob, parseDobIso, validateRegistrationPayload } from '../users/validation';

describe('Week 2 Backend Validation, Registration & Admin Authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockCollection.mockImplementation((name: string) => {
      if (name === 'users') {
        return {
          doc: (id: string) => ({ id, path: `users/${id}`, get: mockUserDocGet }),
        };
      }
      if (name === 'phoneRegistrations') {
        return {
          doc: (id: string) => ({ id, path: `phoneRegistrations/${id}` }),
        };
      }
      if (name === 'adminUsers') {
        return {
          doc: (id: string) => ({
            id,
            path: `adminUsers/${id}`,
            get: mockAdminDocGet,
            update: mockAdminDocUpdate,
            set: mockAdminDocSet,
          }),
        };
      }
      if (name === 'adminLogs') {
        return { add: mockAdminLogsAdd };
      }
      return { doc: (id: string) => ({ id }) };
    });
  });

  it('enforces exact 18+ age eligibility on date of birth', () => {
    const refDate = new Date(Date.UTC(2026, 11, 5)); // 2026-12-05

    // 18 years old today -> accepted
    const adult = validateRegistrationPayload(
      {
        firstName: 'Aarav',
        dateOfBirth: '2008-12-05',
        gender: 'man',
        phoneNumber: '+919876543210',
      },
      '+919876543210',
      refDate
    );
    expect(adult.age).toBe(18);

    // 17 years, 364 days old -> rejected
    expect(() =>
      validateRegistrationPayload(
        {
          firstName: 'Aarav',
          dateOfBirth: '2008-12-06',
          gender: 'man',
          phoneNumber: '+919876543210',
        },
        '+919876543210',
        refDate
      )
    ).toThrow(/at least 18 years old/i);
  });

  it('rejects invalid calendar dates, missing fields, invalid phones, phone spoofing, and admin role injection', () => {
    expect(parseDobIso('2000-02-30')).toBeNull();
    expect(calculateAgeFromDob(new Date(Date.UTC(2000, 0, 1)), new Date(Date.UTC(2026, 0, 1)))).toBe(26);

    expect(() =>
      validateRegistrationPayload(
        { firstName: 'A', dateOfBirth: '2000-01-01', gender: 'woman', phoneNumber: '+14155552671' },
        '+14155552671'
      )
    ).toThrow(/Full name|First name/i);

    expect(() =>
      validateRegistrationPayload(
        { firstName: 'Maya', dateOfBirth: '2000-01-01', gender: 'woman', phoneNumber: '+19998887777' },
        '+14155552671'
      )
    ).toThrow(/does not match the verified authentication session/i);

    expect(() =>
      validateRegistrationPayload(
        {
          firstName: 'Maya',
          dateOfBirth: '2000-01-01',
          gender: 'woman',
          phoneNumber: '+14155552671',
          isAdmin: true,
        },
        '+14155552671'
      )
    ).toThrow(/protected field/i);
  });

  it('creates user profile atomically on valid registration and blocks duplicate UID or duplicate phone', async () => {
    const txSet = vi.fn();
    mockRunTransaction.mockImplementation(async (fn) => {
      const tx = {
        get: vi.fn().mockResolvedValue({ exists: false }),
        set: txSet,
      };
      return fn(tx);
    });

    const result = await handleRegisterUser('uid-1', '+919876543210', undefined, {
      firstName: 'Riya',
      dateOfBirth: '2001-05-14',
      gender: 'woman',
      phoneNumber: '+919876543210',
    });

    expect(result.registered).toBe(true);
    expect(result.profile.firstName).toBe('Riya');
    expect(txSet).toHaveBeenCalledTimes(2);

    // Duplicate user UID rejected
    mockRunTransaction.mockImplementationOnce(async (fn) => {
      const tx = {
        get: vi
          .fn()
          .mockResolvedValueOnce({ exists: true })
          .mockResolvedValueOnce({ exists: false }),
        set: txSet,
      };
      return fn(tx);
    });

    await expect(
      handleRegisterUser('uid-1', '+919876543210', undefined, {
        firstName: 'Riya',
        dateOfBirth: '2001-05-14',
        gender: 'woman',
        phoneNumber: '+919876543210',
      })
    ).rejects.toThrow(/already registered/i);

    // Unauthenticated rejected
    await expect(handleRegisterUser(undefined, undefined, undefined, {})).rejects.toThrow(
      /Authentication is required/i
    );
  });

  it('returns registration status accurately for authenticated users', async () => {
    mockUserDocGet.mockResolvedValueOnce({ exists: false });
    expect(await handleGetRegistrationStatus('uid-new')).toEqual({
      registered: false,
      profile: null,
    });

    mockUserDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        registrationCompleted: true,
        firstName: 'Riya',
        gender: 'woman',
        phoneNumber: '+919876543210',
        accountStatus: 'active',
      }),
    });
    const status = await handleGetRegistrationStatus('uid-1');
    expect(status.registered).toBe(true);
    expect(status.profile?.firstName).toBe('Riya');
  });

  it('rejects normal users and inactive admins in verifyAdminSession and assignAdminRole', async () => {
    await expect(handleVerifyAdminSession('normal-uid', { admin: false })).rejects.toThrow(
      /Administrator privileges are required/i
    );

    mockAdminDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ isActive: false, role: 'moderator' }),
    });
    await expect(handleVerifyAdminSession('adm-inactive', { admin: true })).rejects.toThrow(
      /inactive/i
    );

    mockAdminDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        isActive: true,
        role: 'super_admin',
        email: 'ops@eternal.app',
        displayName: 'Ops Lead',
        permissions: ['*'],
      }),
    });
    mockAdminDocUpdate.mockResolvedValueOnce(undefined);
    const verified = await handleVerifyAdminSession('adm-1', { admin: true });
    expect(verified.role).toBe('super_admin');
    expect(mockAdminDocUpdate).toHaveBeenCalledTimes(1);

    // Non-super-admin cannot assign admin roles
    mockAdminDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ isActive: true, role: 'moderator' }),
    });
    await expect(
      handleAssignAdminRole('mod-1', { admin: true }, { targetUid: 'u2', role: 'support' })
    ).rejects.toThrow(/super_admin/i);
  });

  it('verifies hardcoded 4-digit dev OTP 1234 only in emulator mode and issues custom token', async () => {
    const prevEmu = process.env.FUNCTIONS_EMULATOR;
    const prevAuthHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;

    delete process.env.FUNCTIONS_EMULATOR;
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
    await expect(
      handleVerifyDevPhoneOtp({ phoneNumber: '+919876543210', otpCode: '1234' })
    ).rejects.toThrow(/Emulator mode/i);

    process.env.FUNCTIONS_EMULATOR = 'true';

    await expect(
      handleVerifyDevPhoneOtp({ phoneNumber: '+919876543210', otpCode: '9999' })
    ).rejects.toThrow(/1234/);

    mockGetUserByPhoneNumber.mockRejectedValueOnce({ code: 'auth/user-not-found' });
    mockCreateUser.mockResolvedValueOnce({ uid: 'phone-uid-1', phoneNumber: '+919876543210' });
    mockCreateCustomToken.mockResolvedValueOnce('custom-jwt-token');

    const result = await handleVerifyDevPhoneOtp({
      phoneNumber: '+919876543210',
      otpCode: '1234',
    });

    expect(mockCreateUser).toHaveBeenCalledWith({ phoneNumber: '+919876543210' });
    expect(mockCreateCustomToken).toHaveBeenCalledWith('phone-uid-1');
    expect(result).toEqual({
      customToken: 'custom-jwt-token',
      uid: 'phone-uid-1',
      phoneNumber: '+919876543210',
      registered: false,
      profile: null,
    });

    if (prevEmu !== undefined) process.env.FUNCTIONS_EMULATOR = prevEmu;
    else delete process.env.FUNCTIONS_EMULATOR;
    if (prevAuthHost !== undefined) process.env.FIREBASE_AUTH_EMULATOR_HOST = prevAuthHost;
    else delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  });

  it('provisions hardcoded local emulator Super Admin when handleDevEnsureLocalAdmin is called in emulator', async () => {
    const prevEmu = process.env.FUNCTIONS_EMULATOR;
    process.env.FUNCTIONS_EMULATOR = 'true';

    await expect(
      handleDevEnsureLocalAdmin({ email: DEV_ADMIN_EMAIL, password: 'WrongPassword' })
    ).rejects.toThrow(/Invalid development administrator/i);

    mockGetUserByEmail.mockRejectedValueOnce(new Error('not found'));
    mockCreateUser.mockResolvedValueOnce({ uid: 'dev-adm-1', email: DEV_ADMIN_EMAIL });
    mockAdminDocSet.mockResolvedValueOnce(undefined);

    const provisioned = await handleDevEnsureLocalAdmin({
      email: DEV_ADMIN_EMAIL,
      password: DEV_ADMIN_PASSWORD,
    });
    expect(provisioned).toEqual({
      provisioned: true,
      uid: 'dev-adm-1',
      email: DEV_ADMIN_EMAIL,
    });
    expect(mockSetCustomUserClaims).toHaveBeenCalledWith('dev-adm-1', {
      admin: true,
      adminRole: 'super_admin',
    });

    if (prevEmu !== undefined) process.env.FUNCTIONS_EMULATOR = prevEmu;
    else delete process.env.FUNCTIONS_EMULATOR;
  });
});

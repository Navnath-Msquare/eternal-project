import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockCollection,
  mockRunTransaction,
  mockBatch,
  mockBatchUpdate,
  mockBatchSet,
  mockBatchCommit,
  mockUserDocGet,
  mockPrefDocGet,
  mockAdminDocGet,
  mockStorageDelete,
} = vi.hoisted(() => ({
  mockCollection: vi.fn(),
  mockRunTransaction: vi.fn(),
  mockBatch: vi.fn(),
  mockBatchUpdate: vi.fn(),
  mockBatchSet: vi.fn(),
  mockBatchCommit: vi.fn().mockResolvedValue(undefined),
  mockUserDocGet: vi.fn(),
  mockPrefDocGet: vi.fn(),
  mockAdminDocGet: vi.fn(),
  mockStorageDelete: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../config/firebaseAdmin', () => ({
  adminApp: { name: '[DEFAULT]' },
  db: {
    collection: mockCollection,
    runTransaction: mockRunTransaction,
    batch: mockBatch,
  },
  auth: {},
  storage: {
    bucket: () => ({
      file: () => ({ delete: mockStorageDelete }),
    }),
  },
}));

import { handleReviewVerification } from '../admin/verification';
import {
  handleSaveProfilePhotos,
  handleUpdateUserPreferences,
  handleUpdateUserProfile,
} from '../users/profile';
import {
  validatePhotosPayload,
  validatePreferencesPayload,
  validateProfileUpdatePayload,
} from '../users/profileValidation';
import { analyzeHumanSelfieBase64 } from '../users/faceVerification';
import {
  handleSubmitVerification,
  purgeExpiredSelfieVideos,
  SELFIE_VIDEO_TTL_MS,
} from '../users/verification';

describe('Week 3 Backend – Profile, Preferences, Photos & Verification', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockBatch.mockReturnValue({
      update: mockBatchUpdate,
      set: mockBatchSet,
      commit: mockBatchCommit,
    });

    mockCollection.mockImplementation((name: string) => {
      if (name === 'users') {
        return {
          doc: (id: string) => ({
            id,
            path: `users/${id}`,
            get: mockUserDocGet,
            update: vi.fn().mockResolvedValue(undefined),
          }),
        };
      }
      if (name === 'userPreferences') {
        return {
          doc: (id: string) => ({ id, path: `userPreferences/${id}`, get: mockPrefDocGet }),
        };
      }
      if (name === 'userLocations') {
        return { doc: (id: string) => ({ id, path: `userLocations/${id}` }) };
      }
      if (name === 'verifications') {
        return {
          doc: (id = 'ver-auto-1') => ({ id, path: `verifications/${id}` }),
        };
      }
      if (name === 'adminUsers') {
        return {
          doc: (id: string) => ({ id, path: `adminUsers/${id}`, get: mockAdminDocGet }),
        };
      }
      if (name === 'adminLogs') {
        return {
          doc: (id = 'log-auto-1') => ({ id, path: `adminLogs/${id}` }),
        };
      }
      return { doc: (id: string) => ({ id }) };
    });
  });

  it('validates profile fields, blocks protected flags, and isolates exact coordinates from users doc', async () => {
    expect(() =>
      validateProfileUpdatePayload({
        displayName: 'Aarav',
        gender: 'man',
        bio: 'Hello',
        interests: [],
        isVerified: true,
      })
    ).toThrow(/protected field/i);

    mockUserDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ photos: [{ id: 'p1' }] }),
    });
    mockPrefDocGet.mockResolvedValueOnce({ exists: true });

    const res = await handleUpdateUserProfile('uid-1', {
      displayName: 'Aarav',
      gender: 'man',
      bio: 'Coffee lover, mountain hiker, and weekend photographer.',
      interests: ['Coffee', 'Hiking', 'Photography'],
      hobbies: ['Cycling'],
      lifestyle: { smoking: 'never', exercise: 'often' },
      location: { city: 'Pune', country: 'India', exactLat: 18.5204, exactLng: 73.8567 },
    });

    expect(res.updated).toBe(true);
    expect(res.profileCompletion).toBe(100);

    // Ensure users/{uid} only receives coarse city/country, never exactLat/exactLng
    const userUpdatePayload = mockBatchUpdate.mock.calls[0][1] as Record<string, unknown>;
    expect(userUpdatePayload.location).toEqual({ city: 'Pune', country: 'India' });

    // Ensure exact coordinates go to private userLocations/{uid}
    const locationSetPayload = mockBatchSet.mock.calls[0][1] as Record<string, unknown>;
    expect(locationSetPayload.lat).toBe(18.5204);
    expect(locationSetPayload.lng).toBe(73.8567);
  });

  it('validates preferences and invalid photo file uploads', async () => {
    expect(() =>
      validatePreferencesPayload({
        interestedIn: ['woman'],
        minAge: 17,
        maxAge: 30,
        maxDistanceKm: 25,
      })
    ).toThrow(/Minimum age must be between 18/i);

    mockUserDocGet.mockResolvedValueOnce({ exists: true, data: () => ({}) });
    const prefResult = await handleUpdateUserPreferences('uid-1', {
      interestedIn: ['woman'],
      minAge: 22,
      maxAge: 32,
      maxDistanceKm: 40,
      showMeInDiscovery: true,
    });
    expect(prefResult.updated).toBe(true);

    // Reject invalid MIME type and oversized files
    expect(() =>
      validatePhotosPayload('uid-1', [
        {
          id: 'p1',
          url: 'https://example.com/file.pdf',
          storagePath: 'users/uid-1/photos/file.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1024,
        },
      ])
    ).toThrow(/Invalid photo file type/i);

    expect(() =>
      validatePhotosPayload('uid-1', [
        {
          id: 'p1',
          url: 'https://example.com/huge.jpg',
          storagePath: 'users/uid-1/photos/huge.jpg',
          contentType: 'image/jpeg',
          sizeBytes: 15 * 1024 * 1024,
        },
      ])
    ).toThrow(/under 10 MB/i);

    mockUserDocGet.mockResolvedValueOnce({ exists: true, data: () => ({ displayName: 'Aarav' }) });
    mockPrefDocGet.mockResolvedValueOnce({ exists: false });

    const photoResult = await handleSaveProfilePhotos('uid-1', {
      photos: [
        {
          id: 'p1',
          url: 'https://example.com/p1.jpg',
          storagePath: 'users/uid-1/photos/p1.jpg',
          contentType: 'image/jpeg',
          sizeBytes: 500000,
        },
      ],
      deletedStoragePaths: ['users/uid-1/photos/old.jpg'],
    });
    expect(photoResult.updated).toBe(true);
    expect(mockStorageDelete).toHaveBeenCalledTimes(1);
  });

  it('enforces pending verification status and restricts review to moderator/super_admin', async () => {
    await expect(
      handleSubmitVerification('uid-1', {
        storagePath: 'verifications/uid-1/selfie.jpg',
        contentType: 'image/jpeg',
        sizeBytes: 250000,
        status: 'approved',
      })
    ).rejects.toThrow(/Client cannot supply verification approval/i);

    mockUserDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ displayName: 'Aarav' }),
    });
    const submitted = await handleSubmitVerification('uid-1', {
      storagePath: 'verifications/uid-1/selfie.jpg',
      contentType: 'image/jpeg',
      sizeBytes: 250000,
      type: 'selfie_pose',
    });
    expect(submitted.status).toBe('pending');

    // Support staff cannot review verifications
    mockAdminDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ isActive: true, role: 'support' }),
    });
    await expect(
      handleReviewVerification('support-1', { admin: true }, {
        verificationId: 'ver-1',
        decision: 'approved',
      })
    ).rejects.toThrow(/Only authorized moderators and super admins/i);

    // Moderator must provide rejectionReason when rejecting
    mockAdminDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ isActive: true, role: 'moderator' }),
    });
    await expect(
      handleReviewVerification('mod-1', { admin: true }, {
        verificationId: 'ver-1',
        decision: 'rejected',
        rejectionReason: '',
      })
    ).rejects.toThrow(/rejection reason/i);

    // Moderator approves pending verification inside transaction
    mockAdminDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ isActive: true, role: 'moderator' }),
    });
    const txUpdate = vi.fn();
    const txSet = vi.fn();
    mockRunTransaction.mockImplementationOnce(async (fn) =>
      fn({
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({ status: 'pending', userId: 'uid-1' }),
        }),
        update: txUpdate,
        set: txSet,
      })
    );

    const reviewed = await handleReviewVerification('mod-1', { admin: true }, {
      verificationId: 'ver-1',
      decision: 'approved',
    });
    expect(reviewed.status).toBe('approved');
    expect(txUpdate).toHaveBeenCalledTimes(2);
    expect(txSet).toHaveBeenCalledTimes(1); // adminLogs audit entry
  });

  it('rejects flat wall or non-face JPEG frames in live selfie face verification', async () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const jpeg = require('jpeg-js') as {
      encode: (img: { data: Uint8Array; width: number; height: number }, q: number) => {
        data: Uint8Array;
      };
    };
    const flatWallRgba = new Uint8Array(128 * 128 * 4);
    for (let i = 0; i < flatWallRgba.length; i += 4) {
      flatWallRgba[i] = 210;
      flatWallRgba[i + 1] = 205;
      flatWallRgba[i + 2] = 198;
      flatWallRgba[i + 3] = 255;
    }
    const wallJpegBase64 = Buffer.from(
      jpeg.encode({ data: flatWallRgba, width: 128, height: 128 }, 75).data
    ).toString('base64');

    const wallResult = await analyzeHumanSelfieBase64(wallJpegBase64);
    expect(wallResult.faceDetected).toBe(false);
    expect(wallResult.isRealHuman).toBe(false);

    mockUserDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ fullName: 'Aarav Sharma', displayName: 'Aarav Sharma' }),
    });
    const videoSubmitted = await handleSubmitVerification('uid-1', {
      storagePath: 'verifications/uid-1/selfie_video_1.mp4',
      url: 'https://example.com/selfie_video_1.mp4',
      thumbnailUrl: 'https://example.com/selfie_thumb_1.jpg',
      type: 'selfie_video',
      contentType: 'video/mp4',
      sizeBytes: 1250000,
      durationSeconds: 5,
    });
    expect(videoSubmitted.status).toBe('pending');
    expect(videoSubmitted.selfieVerification.mediaKind).toBe('video');
    expect(videoSubmitted.selfieVerification.durationSeconds).toBe(5);
  });

  it('detects a real human face even when mesh faceScore is 0 and populates thumbnailUrl for image selfies', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const faceAssetPath = path.resolve(
      __dirname,
      '../../../../mobile-app/assets/onboarding-slide-1.jpg'
    );
    const faceBase64 = fs.readFileSync(faceAssetPath).toString('base64');

    const faceResult = await analyzeHumanSelfieBase64(faceBase64);
    expect(faceResult.faceDetected).toBe(true);
    expect(faceResult.isRealHuman).toBe(true);
    expect(faceResult.confidence).toBeGreaterThanOrEqual(0.5);

    mockUserDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ fullName: 'Aarav Sharma', displayName: 'Aarav Sharma' }),
    });
    const imageSubmitted = await handleSubmitVerification('uid-1', {
      storagePath: 'verifications/uid-1/selfie_1.jpg',
      url: 'https://example.com/selfie_1.jpg',
      type: 'selfie_pose',
      contentType: 'image/jpeg',
      sizeBytes: 320000,
    });
    expect(imageSubmitted.status).toBe('pending');
    expect(imageSubmitted.selfieVerification.thumbnailUrl).toBe('https://example.com/selfie_1.jpg');

    mockUserDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ fullName: 'Aarav Sharma', displayName: 'Aarav Sharma' }),
    });
    const autoVerified = await handleSubmitVerification('uid-1', {
      storagePath: 'verifications/uid-1/selfie_video_verified.mp4',
      url: 'https://example.com/selfie_video_verified.mp4',
      thumbnailUrl: 'https://example.com/selfie_verified_thumb.jpg',
      type: 'selfie_video',
      contentType: 'video/mp4',
      sizeBytes: 1250000,
      durationSeconds: 5,
      imageBase64: faceBase64,
    });
    expect(autoVerified.status).toBe('approved');
    expect(autoVerified.isVerified).toBe(true);
    expect(autoVerified.selfieVerification.status).toBe('approved');
    expect(autoVerified.selfieVerification.videoExpiresAtMs).toBeGreaterThan(Date.now());
  });

  it('rejects duplicate photos in validatePhotosPayload and removes expired 5s selfie videos after 24h while keeping selfie photo permanently', async () => {
    expect(() =>
      validatePhotosPayload('uid-1', [
        {
          id: 'p1',
          url: 'https://example.com/p1.jpg',
          storagePath: 'users/uid-1/photos/p1.jpg',
          contentType: 'image/jpeg',
          sizeBytes: 120000,
          contentHash: 'fnv_120000_abcd_1234',
        },
        {
          id: 'p2',
          url: 'https://example.com/p2.jpg',
          storagePath: 'users/uid-1/photos/p2.jpg',
          contentType: 'image/jpeg',
          sizeBytes: 120000,
          contentHash: 'fnv_120000_abcd_1234',
        },
      ])
    ).toThrow(/Duplicate profile photos/i);

    const mockFileDelete = vi.fn().mockResolvedValue(undefined);
    const expiredMs = Date.now() - SELFIE_VIDEO_TTL_MS - 1000;
    const baseCollection = mockCollection.getMockImplementation()!;
    mockCollection.mockImplementation((name: string) => {
      if (name === 'verifications') {
        return {
          doc: (id = 'ver-exp-1') => ({ id, path: `verifications/${id}` }),
          where: () => ({
            limit: () => ({
              get: async () => ({
                empty: false,
                docs: [
                  {
                    id: 'ver-exp-1',
                    data: () => ({
                      verificationId: 'ver-exp-1',
                      userId: 'uid-1',
                      type: 'selfie_video',
                      mediaKind: 'video',
                      storagePath: 'verifications/uid-1/selfie_video_old.mp4',
                      videoStoragePath: 'verifications/uid-1/selfie_video_old.mp4',
                      url: 'https://example.com/selfie_video_old.mp4',
                      videoUrl: 'https://example.com/selfie_video_old.mp4',
                      thumbnailUrl: 'https://example.com/selfie_thumb_perm.jpg',
                      thumbnailStoragePath: 'verifications/uid-1/selfie_thumb_perm.jpg',
                      videoExpiresAtMs: expiredMs,
                      videoDeletedAt: null,
                      status: 'approved',
                    }),
                  },
                ],
              }),
            }),
          }),
        };
      }
      return baseCollection(name);
    });

    mockUserDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        uid: 'uid-1',
        selfieVerification: {
          verificationId: 'ver-exp-1',
          videoUrl: 'https://example.com/selfie_video_old.mp4',
          thumbnailUrl: 'https://example.com/selfie_thumb_perm.jpg',
          thumbnailStoragePath: 'verifications/uid-1/selfie_thumb_perm.jpg',
          mediaKind: 'video',
        },
      }),
    });

    const storageMod = await import('../config/firebaseAdmin');
    const origBucket = storageMod.storage.bucket;
    storageMod.storage.bucket = (() => ({
      file: () => ({ delete: mockFileDelete }),
    })) as unknown as typeof origBucket;

    const cleaned = await purgeExpiredSelfieVideos(Date.now());
    storageMod.storage.bucket = origBucket;

    expect(cleaned).toBe(1);
    expect(mockFileDelete).toHaveBeenCalledTimes(1);
    expect(mockBatchUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ver-exp-1' }),
      expect.objectContaining({
        videoUrl: null,
        mediaKind: 'image',
        url: 'https://example.com/selfie_thumb_perm.jpg',
      })
    );
    expect(mockBatchUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'uid-1' }),
      expect.objectContaining({
        selfieVerification: expect.objectContaining({
          videoUrl: null,
          mediaKind: 'image',
          url: 'https://example.com/selfie_thumb_perm.jpg',
          thumbnailUrl: 'https://example.com/selfie_thumb_perm.jpg',
        }),
      })
    );
  });
});

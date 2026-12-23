import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { MAX_PROFILE_PHOTOS } from '../src/constants/profile';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import {
  loadUserProfileAndPreferences,
  persistProfilePhotos,
  reorderPhotosList,
  uploadProfilePhotoAsset,
  type ImageAssetInput,
  type ProfilePhotoItem,
} from '../src/services/profileService';
import { colors } from '../src/theme';

const PHOTO_SLOTS = [0, 1, 2, 3, 4, 5] as const;

export default function UploadPhotosScreen() {
  const router = useRouter();
  const { user, isConfigured, refreshProfile } = useMobileAuth();

  const [photos, setPhotos] = useState<ProfilePhotoItem[]>([]);
  const [uploadedAssetKeys, setUploadedAssetKeys] = useState<string[]>([]);
  const [deletedStoragePaths, setDeletedStoragePaths] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadExisting() {
      if (!user?.uid || !isConfigured) {
        setLoading(false);
        return;
      }
      try {
        const { profile } = await loadUserProfileAndPreferences(user.uid);
        if (active && Array.isArray(profile.photos) && profile.photos.length > 0) {
          setPhotos((prev) => (prev.length > 0 ? prev : profile.photos.slice(0, MAX_PROFILE_PHOTOS)));
        }
      } catch {
        // Keep empty list if first load fails
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadExisting();
    return () => {
      active = false;
    };
  }, [isConfigured, user?.uid]);

  const getAssetKey = (asset: ImageAssetInput): string => {
    if (asset.assetId) return `id:${asset.assetId}`;
    if (asset.fileName && typeof asset.fileSize === 'number') {
      return `name:${asset.fileName}:${asset.fileSize}`;
    }
    return `uri:${asset.uri}`;
  };

  const uploadPickedAssets = async (assets: ImageAssetInput[]) => {
    if (!user?.uid) {
      setError('Sign in before uploading photos.');
      return;
    }
    const availableSlots = MAX_PROFILE_PHOTOS - photos.length;
    if (availableSlots <= 0) {
      setError(`You already have all ${MAX_PROFILE_PHOTOS} photos uploaded.`);
      return;
    }

    const batch = assets.slice(0, availableSlots);
    setError(null);
    setNotice(null);
    setUploadingCount(batch.length);

    try {
      const uploadedItems: ProfilePhotoItem[] = [];
      const newlyAddedKeys: string[] = [];
      const seenKeys = new Set(uploadedAssetKeys);
      let workingPhotos = [...photos];
      let nextOrder = photos.length;
      let duplicateSkipped = 0;

      for (const asset of batch) {
        const assetKey = getAssetKey(asset);
        if (seenKeys.has(assetKey)) {
          duplicateSkipped += 1;
          continue;
        }

        try {
          const uploaded = await uploadProfilePhotoAsset(
            user.uid,
            asset,
            nextOrder,
            workingPhotos
          );
          uploadedItems.push(uploaded);
          workingPhotos = [...workingPhotos, uploaded];
          seenKeys.add(assetKey);
          newlyAddedKeys.push(assetKey);
          nextOrder += 1;
        } catch (itemErr) {
          const msg = itemErr instanceof Error ? itemErr.message : '';
          if (/duplicate/i.test(msg)) {
            duplicateSkipped += 1;
            continue;
          }
          throw itemErr;
        }
      }

      if (uploadedItems.length > 0) {
        const nextPhotos = [...photos, ...uploadedItems].map((p, idx) => ({ ...p, order: idx }));
        setPhotos(nextPhotos);
        setUploadedAssetKeys((prev) => [...prev, ...newlyAddedKeys]);
        await persistProfilePhotos(nextPhotos, deletedStoragePaths);
        setDeletedStoragePaths([]);
        setNotice(`${nextPhotos.length}/${MAX_PROFILE_PHOTOS} photos saved to your profile.`);
      }

      if (duplicateSkipped > 0) {
        setError(
          duplicateSkipped === 1
            ? 'Duplicate photo skipped — please upload 6 different photos.'
            : `${duplicateSkipped} duplicate photos were skipped — all 6 photos must be unique.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload selected photo.');
    } finally {
      setUploadingCount(0);
    }
  };

  const handlePickFromGallery = async () => {
    setError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== 'granted') {
      setError('Photo library permission is required to upload your 6 profile photos.');
      return;
    }

    const remaining = Math.max(1, MAX_PROFILE_PHOTOS - photos.length);
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: remaining > 1,
      selectionLimit: remaining,
      quality: 0.85,
    });

    if (!res.canceled && res.assets.length > 0) {
      await uploadPickedAssets(res.assets);
    }
  };

  const handleCapturePhoto = async () => {
    setError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (perm.status !== 'granted') {
      setError('Camera permission is required to take a profile photo.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.85,
    });
    if (!res.canceled && res.assets[0]) {
      await uploadPickedAssets([res.assets[0]]);
    }
  };

  const handleRemovePhoto = async (index: number) => {
    const target = photos[index];
    if (!target) return;
    const nextDeleted = target.storagePath
      ? [...deletedStoragePaths, target.storagePath]
      : deletedStoragePaths;
    const nextPhotos = photos
      .filter((_, idx) => idx !== index)
      .map((item, idx) => ({ ...item, order: idx }));
    setPhotos(nextPhotos);
    setUploadedAssetKeys([]);
    setDeletedStoragePaths(nextDeleted);
    setNotice(null);
    try {
      await persistProfilePhotos(nextPhotos, nextDeleted);
      setDeletedStoragePaths([]);
    } catch {
      // Will retry on next save
    }
  };

  const handleMakePrimary = async (index: number) => {
    if (index <= 0) return;
    const reordered = reorderPhotosList(photos, index, 0);
    setPhotos(reordered);
    try {
      await persistProfilePhotos(reordered, deletedStoragePaths);
      setDeletedStoragePaths([]);
    } catch {
      // Keep local order until final save
    }
  };

  const handleContinue = async () => {
    setError(null);
    if (photos.length < MAX_PROFILE_PHOTOS) {
      setError(
        `Please upload all ${MAX_PROFILE_PHOTOS} photos (${photos.length}/${MAX_PROFILE_PHOTOS} uploaded so far).`
      );
      return;
    }

    setSaving(true);
    try {
      await persistProfilePhotos(photos, deletedStoragePaths);
      setDeletedStoragePaths([]);
      await refreshProfile();
      router.replace('/verification?flow=onboarding' as Href);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save photos.');
    } finally {
      setSaving(false);
    }
  };

  const remainingPhotos = Math.max(0, MAX_PROFILE_PHOTOS - photos.length);

  return (
    <ScreenContainer className="bg-[#FAF4EC]">
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingVertical: 20, gap: 16 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-row items-center justify-between">
          <Pressable
            onPress={() => router.replace('/preferences?flow=onboarding' as Href)}
            className="h-9 w-9 items-center justify-center rounded-full border border-[#E5D8C9] bg-white"
          >
            <Ionicons name="arrow-back" size={18} color={colors.brand.primary} />
          </Pressable>
          <Text className="text-lg font-bold text-[#1E1113]">Add Your 6 Photos</Text>
          <Text className="text-xs font-bold text-[#6B585B]">3/4</Text>
        </View>

        <View className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5D8C9]">
          <View className="h-full w-3/4 rounded-full bg-[#4A0E17]" />
        </View>

        <View className="rounded-3xl border border-[#E5D8C9] bg-white p-5 shadow-xs">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-base font-bold text-[#1E1113]">
                Upload 6 Profile Photos
              </Text>
              <Text className="mt-1 text-xs leading-4 text-[#6B585B]">
                Add 6 clear photos of yourself. All 6 photos are saved to your profile and visible on your Eternal card.
              </Text>
            </View>
            <View
              className={[
                'rounded-full px-3 py-1.5',
                photos.length === MAX_PROFILE_PHOTOS ? 'bg-emerald-100' : 'bg-[#F3E9DE]',
              ].join(' ')}
            >
              <Text
                testID="upload-photos-counter"
                className={[
                  'text-xs font-bold',
                  photos.length === MAX_PROFILE_PHOTOS ? 'text-emerald-800' : 'text-[#4A0E17]',
                ].join(' ')}
              >
                {photos.length} / {MAX_PROFILE_PHOTOS}
              </Text>
            </View>
          </View>

          {error && (
            <View testID="upload-photos-error" className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 p-3">
              <Text className="text-xs font-medium text-rose-800">{error}</Text>
            </View>
          )}

          {notice && (
            <View className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
              <Text className="text-xs font-medium text-emerald-800">{notice}</Text>
            </View>
          )}

          {loading ? (
            <View className="items-center py-10">
              <ActivityIndicator size="large" color={colors.brand.primary} />
            </View>
          ) : (
            <View className="mt-4 flex-row flex-wrap justify-between gap-y-3">
              {PHOTO_SLOTS.map((slotIdx) => {
                const photo = photos[slotIdx];
                return (
                  <View key={slotIdx} className="w-[31.5%]">
                    {photo ? (
                      <View className="relative h-36 overflow-hidden rounded-2xl border-2 border-[#D8AC5D] bg-[#F3E9DE]">
                        <Image
                          source={{ uri: photo.url }}
                          className="h-full w-full"
                          resizeMode="cover"
                        />
                        <View className="absolute top-1.5 left-1.5 rounded-full bg-black/65 px-2 py-0.5">
                          <Text className="text-[10px] font-bold text-white">
                            {slotIdx === 0 ? '#1 Main' : `#${slotIdx + 1}`}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() => void handleRemovePhoto(slotIdx)}
                          className="absolute top-1.5 right-1.5 h-6 w-6 items-center justify-center rounded-full bg-black/70"
                          accessibilityLabel={`Remove photo ${slotIdx + 1}`}
                        >
                          <Ionicons name="close" size={14} color="#FFFFFF" />
                        </Pressable>
                        {slotIdx > 0 && (
                          <Pressable
                            onPress={() => void handleMakePrimary(slotIdx)}
                            className="absolute right-1.5 bottom-1.5 rounded-full bg-[#4A0E17]/90 px-2 py-0.5"
                          >
                            <Text className="text-[9px] font-bold text-white">Make #1</Text>
                          </Pressable>
                        )}
                      </View>
                    ) : (
                      <Pressable
                        testID={`upload-photo-slot-${slotIdx + 1}`}
                        disabled={uploadingCount > 0}
                        onPress={handlePickFromGallery}
                        className="h-36 items-center justify-center rounded-2xl border-2 border-dashed border-[#D8AC5D] bg-[#FAF4EC] active:opacity-80"
                      >
                        {uploadingCount > 0 && slotIdx === photos.length ? (
                          <ActivityIndicator color={colors.brand.primary} />
                        ) : (
                          <>
                            <View className="h-9 w-9 items-center justify-center rounded-full bg-[#4A0E17]/10">
                              <Ionicons name="add" size={22} color={colors.brand.primary} />
                            </View>
                            <Text className="mt-1.5 text-[11px] font-semibold text-[#4A0E17]">
                              Photo {slotIdx + 1}
                            </Text>
                          </>
                        )}
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {remainingPhotos > 0 && (
            <View className="mt-5 flex-row gap-3">
              <View className="flex-1">
                <PrimaryButton
                  testID="upload-photos-gallery-button"
                  label={
                    uploadingCount > 0
                      ? `Uploading (${uploadingCount})...`
                      : `Select Photos (${remainingPhotos} left)`
                  }
                  variant="secondary"
                  loading={uploadingCount > 0}
                  onPress={handlePickFromGallery}
                />
              </View>
              <Pressable
                testID="upload-photos-camera-button"
                disabled={uploadingCount > 0}
                onPress={handleCapturePhoto}
                className="h-12 w-12 items-center justify-center rounded-full border border-[#E5D8C9] bg-[#FAF4EC] active:opacity-80"
                accessibilityLabel="Take photo with camera"
              >
                <Ionicons name="camera-outline" size={22} color={colors.brand.primary} />
              </Pressable>
            </View>
          )}

          <View className="mt-5">
            <PrimaryButton
              testID="upload-photos-continue-button"
              label={
                photos.length === MAX_PROFILE_PHOTOS
                  ? 'Continue to Live Selfie Verification'
                  : `Upload ${remainingPhotos} More Photo${remainingPhotos === 1 ? '' : 's'} to Continue`
              }
              variant={photos.length === MAX_PROFILE_PHOTOS ? 'gold' : 'primary'}
              disabled={uploadingCount > 0}
              loading={saving}
              onPress={handleContinue}
            />
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

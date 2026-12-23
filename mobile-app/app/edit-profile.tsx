import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import {
  HOBBY_SUGGESTIONS,
  INTEREST_OPTIONS,
  LIFESTYLE_OPTIONS,
  MAX_PROFILE_PHOTOS,
} from '../src/constants/profile';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import { GENDER_OPTIONS, type GenderOption } from '../src/services/phoneAuth';
import { safeGoBack } from '../src/utils/navigation';
import {
  computeClientProfileCompletion,
  loadUserProfileAndPreferences,
  persistProfilePhotos,
  reorderPhotosList,
  requestCurrentLocation,
  saveUserPreferences,
  saveUserProfile,
  uploadProfilePhotoAsset,
  type LifestyleDetails,
  type ProfilePhotoItem,
} from '../src/services/profileService';
import { colors } from '../src/theme';

export default function EditProfileScreen() {
  const router = useRouter();
  const { user, profile: authProfile, isConfigured } = useMobileAuth();

  const [loading, setLoading] = useState(Boolean(user?.uid && isConfigured));
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [locating, setLocating] = useState(false);

  const [displayName, setDisplayName] = useState(authProfile?.firstName ?? '');
  const [dobIso, setDobIso] = useState('');
  const [age, setAge] = useState<number | null>(null);
  const [gender, setGender] = useState<GenderOption>('woman');
  const [bio, setBio] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [education, setEducation] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [hobbies, setHobbies] = useState<string[]>([]);
  const [lifestyle, setLifestyle] = useState<LifestyleDetails>({});

  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [exactCoords, setExactCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  const [interestedIn, setInterestedIn] = useState<GenderOption[]>(['woman', 'man']);
  const [minAge, setMinAge] = useState('18');
  const [maxAge, setMaxAge] = useState('35');
  const [maxDistanceKm, setMaxDistanceKm] = useState('50');

  const [photos, setPhotos] = useState<ProfilePhotoItem[]>([]);
  const [deletedStoragePaths, setDeletedStoragePaths] = useState<string[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!user?.uid || !isConfigured) {
        setLoading(false);
        return;
      }
      try {
        const { profile, preferences } = await loadUserProfileAndPreferences(user.uid);
        if (!active) return;
        setDisplayName(profile.displayName || profile.firstName);
        setDobIso(profile.dobIso);
        setAge(profile.age);
        setGender(profile.gender);
        setBio(profile.bio);
        setJobTitle(profile.jobTitle);
        setEducation(profile.education);
        setHeightCm(profile.heightCm ? String(profile.heightCm) : '');
        setInterests(profile.interests);
        setHobbies(profile.hobbies);
        setLifestyle(profile.lifestyle);
        setCity(profile.location.city);
        setCountry(profile.location.country);
        setPhotos(profile.photos);
        setInterestedIn(preferences.interestedIn);
        setMinAge(String(preferences.minAge));
        setMaxAge(String(preferences.maxAge));
        setMaxDistanceKm(String(preferences.maxDistanceKm));
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load profile details.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [isConfigured, user?.uid]);

  const completionPercent = useMemo(
    () =>
      computeClientProfileCompletion({
        displayName,
        bio,
        interests,
        photos,
        city,
        lifestyle,
        preferencesConfigured: interestedIn.length > 0,
      }),
    [bio, city, displayName, interestedIn.length, interests, lifestyle, photos]
  );

  const toggleItem = (list: string[], value: string, maxItems: number, setter: (v: string[]) => void) => {
    if (list.includes(value)) {
      setter(list.filter((item) => item !== value));
    } else if (list.length < maxItems) {
      setter([...list, value]);
    }
  };

  const toggleGenderPref = (value: GenderOption) => {
    if (interestedIn.includes(value)) {
      if (interestedIn.length > 1) {
        setInterestedIn(interestedIn.filter((g) => g !== value));
      }
    } else {
      setInterestedIn([...interestedIn, value]);
    }
  };

  const handleAddPhoto = async () => {
    if (!user?.uid) {
      setError('Sign in to upload profile photos.');
      return;
    }
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permission.status !== 'granted') {
      setError('Photo library permission is required to upload photos.');
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.85,
    });
    if (picked.canceled || !picked.assets[0]) {
      return;
    }

    setUploadingPhoto(true);
    try {
      const uploaded = await uploadProfilePhotoAsset(
        user.uid,
        picked.assets[0],
        photos.length,
        photos
      );
      setPhotos((prev) => [...prev, uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleMovePhoto = (index: number, delta: -1 | 1) => {
    setPhotos((prev) => reorderPhotosList(prev, index, index + delta));
  };

  const handleDeletePhoto = (index: number) => {
    setPhotos((prev) => {
      const target = prev[index];
      if (target?.storagePath) {
        setDeletedStoragePaths((paths) => [...paths, target.storagePath]);
      }
      return prev
        .filter((_, idx) => idx !== index)
        .map((photo, idx) => ({ ...photo, order: idx }));
    });
  };

  const handleDetectLocation = async () => {
    setLocating(true);
    setLocationNotice(null);
    try {
      const res = await requestCurrentLocation();
      if (!res.granted) {
        setLocationNotice(res.message ?? 'Location permission denied.');
        return;
      }
      if (res.city) setCity(res.city);
      if (res.country) setCountry(res.country);
      if (res.exactLat !== undefined && res.exactLng !== undefined) {
        setExactCoords({ lat: res.exactLat, lng: res.exactLng });
      }
      setLocationNotice('City detected. Exact coordinates stay private.');
    } finally {
      setLocating(false);
    }
  };

  const handleSaveAll = async () => {
    setError(null);
    setSuccessMessage(null);

    if (displayName.trim().length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }

    const parsedMinAge = Number(minAge);
    const parsedMaxAge = Number(maxAge);
    const parsedDistance = Number(maxDistanceKm);
    if (!Number.isInteger(parsedMinAge) || parsedMinAge < 18) {
      setError('Preferred minimum age must be at least 18.');
      return;
    }
    if (!Number.isInteger(parsedMaxAge) || parsedMaxAge < parsedMinAge || parsedMaxAge > 100) {
      setError('Preferred maximum age must be between minimum age and 100.');
      return;
    }
    if (!Number.isFinite(parsedDistance) || parsedDistance < 1 || parsedDistance > 500) {
      setError('Maximum distance must be between 1 and 500 km.');
      return;
    }

    setSaving(true);
    try {
      await saveUserProfile({
        displayName: displayName.trim(),
        gender,
        bio: bio.trim(),
        jobTitle: jobTitle.trim(),
        education: education.trim(),
        heightCm: heightCm.trim() ? Number(heightCm.trim()) : null,
        interests,
        hobbies,
        lifestyle,
        location: {
          city: city.trim(),
          country: country.trim(),
          ...(exactCoords ? { exactLat: exactCoords.lat, exactLng: exactCoords.lng } : {}),
        },
      });

      await saveUserPreferences({
        interestedIn,
        minAge: parsedMinAge,
        maxAge: parsedMaxAge,
        maxDistanceKm: Math.round(parsedDistance),
        showMeInDiscovery: true,
      });

      await persistProfilePhotos(photos, deletedStoragePaths);
      setDeletedStoragePaths([]);
      setSuccessMessage('Profile and preferences saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer fullBleed className="bg-[#FAF4EC]">
      {/* Burgundy Top Header (Screens 7-11) */}
      <View className="bg-[#420C14] px-5 pt-3 pb-4">
        <View className="flex-row items-center justify-between">
          <Pressable
            onPress={() => safeGoBack(router, '/profile')}
            className="h-9 w-9 items-center justify-center rounded-full bg-[#29070C]/70"
          >
            <Ionicons name="arrow-back" size={19} color="#FAF4EC" />
          </Pressable>
          <Text className="text-lg font-bold text-[#FAF4EC]">Edit Profile</Text>
          <View className="rounded-full bg-[#29070C] px-3 py-1">
            <Text testID="edit-profile-completion" className="text-xs font-bold text-[#F3D693]">
              {completionPercent}%
            </Text>
          </View>
        </View>
        <View className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#29070C]">
          <View style={{ width: `${completionPercent}%` }} className="h-full rounded-full bg-[#D8AC5D]" />
        </View>
      </View>

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: 20, gap: 16 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {loading ? (
            <ActivityIndicator size="large" color="#4A0E17" />
          ) : (
            <>
              {error && (
                <View testID="edit-profile-error" className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5">
                  <Text className="text-xs font-medium text-rose-800">{error}</Text>
                </View>
              )}

              {successMessage && (
                <View testID="edit-profile-success" className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5">
                  <Text className="text-xs font-medium text-emerald-800">{successMessage}</Text>
                </View>
              )}

              {/* Photos Section (Screen 8) */}
              <View className="gap-3 rounded-3xl border border-[#E5D8C9] bg-white p-5">
                <View className="flex-row items-center justify-between">
                  <View>
                    <Text className="text-base font-bold text-[#1E1113]">
                      Add Photos ({photos.length}/{MAX_PROFILE_PHOTOS})
                    </Text>
                    <Text className="text-xs text-[#6B585B]">Upload 2–6 clear photos</Text>
                  </View>
                  <Pressable
                    testID="add-photo-button"
                    disabled={uploadingPhoto || photos.length >= MAX_PROFILE_PHOTOS}
                    onPress={handleAddPhoto}
                    className="rounded-full bg-[#4A0E17] px-3.5 py-1.5"
                  >
                    <Text className="text-xs font-bold text-[#F3D693]">
                      {uploadingPhoto ? 'Uploading...' : '+ Add Photo'}
                    </Text>
                  </Pressable>
                </View>

                <View className="flex-row flex-wrap gap-3">
                  {photos.map((photo, index) => (
                    <View key={photo.id} className="w-[47%] overflow-hidden rounded-2xl border border-[#E5D8C9] bg-[#FAF4EC] p-2">
                      <Image source={{ uri: photo.url }} className="h-32 w-full rounded-xl bg-[#F3E9DE]" />
                      <View className="mt-2 flex-row items-center justify-between">
                        <Pressable
                          testID={`photo-move-left-${index}`}
                          disabled={index === 0}
                          onPress={() => handleMovePhoto(index, -1)}
                          className="rounded-lg bg-white p-1.5"
                        >
                          <Ionicons name="chevron-back" size={16} color="#1E1113" />
                        </Pressable>
                        <Pressable
                          testID={`photo-delete-${index}`}
                          onPress={() => handleDeletePhoto(index)}
                          className="rounded-lg bg-rose-50 p-1.5"
                        >
                          <Ionicons name="trash-outline" size={16} color="#E11D48" />
                        </Pressable>
                        <Pressable
                          testID={`photo-move-right-${index}`}
                          disabled={index === photos.length - 1}
                          onPress={() => handleMovePhoto(index, 1)}
                          className="rounded-lg bg-white p-1.5"
                        >
                          <Ionicons name="chevron-forward" size={16} color="#1E1113" />
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              </View>

              {/* Basic Info & Bio (Screen 9) */}
              <View className="gap-4 rounded-3xl border border-[#E5D8C9] bg-white p-5">
                <Text className="text-base font-bold text-[#1E1113]">Basic Information</Text>

                <View>
                  <Text className="mb-1.5 text-xs font-semibold text-[#6B585B]">Display Name</Text>
                  <TextInput
                    testID="edit-displayname-input"
                    value={displayName}
                    onChangeText={setDisplayName}
                    placeholder="First name"
                    placeholderTextColor="#9C8A8C"
                    className="h-11 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3.5 text-sm text-[#1E1113]"
                  />
                </View>

                {dobIso ? (
                  <View className="rounded-xl border border-[#E5D8C9] bg-[#F3E9DE] px-3.5 py-2.5">
                    <Text className="text-xs font-semibold text-[#4A0E17]">
                      Date of Birth: {dobIso} {age ? `(${age} yrs • 18+ Verified)` : ''}
                    </Text>
                  </View>
                ) : null}

                <View>
                  <Text className="mb-1.5 text-xs font-semibold text-[#6B585B]">
                    About Me / Bio ({bio.length}/500)
                  </Text>
                  <TextInput
                    testID="edit-bio-input"
                    value={bio}
                    onChangeText={(text) => setBio(text.slice(0, 500))}
                    multiline
                    numberOfLines={4}
                    placeholder="Share your story, passions, and what you're looking for..."
                    placeholderTextColor="#9C8A8C"
                    className="min-h-[96px] rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] p-3.5 text-sm text-[#1E1113]"
                    textAlignVertical="top"
                  />
                </View>

                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <Text className="mb-1.5 text-xs font-semibold text-[#6B585B]">Job Title</Text>
                    <TextInput
                      testID="edit-job-input"
                      value={jobTitle}
                      onChangeText={setJobTitle}
                      placeholder="e.g. Designer"
                      placeholderTextColor="#9C8A8C"
                      className="h-11 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3.5 text-sm text-[#1E1113]"
                    />
                  </View>
                  <View className="flex-1">
                    <Text className="mb-1.5 text-xs font-semibold text-[#6B585B]">Education</Text>
                    <TextInput
                      testID="edit-education-input"
                      value={education}
                      onChangeText={setEducation}
                      placeholder="e.g. B.Tech"
                      placeholderTextColor="#9C8A8C"
                      className="h-11 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3.5 text-sm text-[#1E1113]"
                    />
                  </View>
                </View>

                <View>
                  <Text className="mb-1.5 text-xs font-semibold text-[#6B585B]">Height (cm)</Text>
                  <TextInput
                    testID="edit-height-input"
                    value={heightCm}
                    onChangeText={(val) => setHeightCm(val.replace(/\D/g, ''))}
                    keyboardType="number-pad"
                    placeholder="172"
                    placeholderTextColor="#9C8A8C"
                    className="h-11 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3.5 text-sm text-[#1E1113]"
                  />
                </View>
              </View>

              {/* Interests & Hobbies (Screen 10) */}
              <View className="gap-3 rounded-3xl border border-[#E5D8C9] bg-white p-5">
                <Text className="text-base font-bold text-[#1E1113]">
                  Your Interests ({interests.length}/10)
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {INTEREST_OPTIONS.map((item) => {
                    const selected = interests.includes(item);
                    return (
                      <Pressable
                        key={item}
                        testID={`interest-chip-${item}`}
                        onPress={() => toggleItem(interests, item, 10, setInterests)}
                        className={[
                          'rounded-full border px-3.5 py-1.5',
                          selected ? 'border-[#4A0E17] bg-[#4A0E17]' : 'border-[#E5D8C9] bg-[#FAF4EC]',
                        ].join(' ')}
                      >
                        <Text className={selected ? 'text-xs font-bold text-[#FAF4EC]' : 'text-xs font-medium text-[#6B585B]'}>
                          {item}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text className="mt-2 text-base font-bold text-[#1E1113]">Hobbies</Text>
                <View className="flex-row flex-wrap gap-2">
                  {HOBBY_SUGGESTIONS.map((item) => {
                    const selected = hobbies.includes(item);
                    return (
                      <Pressable
                        key={item}
                        testID={`hobby-chip-${item}`}
                        onPress={() => toggleItem(hobbies, item, 10, setHobbies)}
                        className={[
                          'rounded-full border px-3.5 py-1.5',
                          selected ? 'border-[#4A0E17] bg-[#4A0E17]' : 'border-[#E5D8C9] bg-[#FAF4EC]',
                        ].join(' ')}
                      >
                        <Text className={selected ? 'text-xs font-bold text-[#FAF4EC]' : 'text-xs font-medium text-[#6B585B]'}>
                          {item}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Lifestyle */}
              <View className="gap-3 rounded-3xl border border-[#E5D8C9] bg-white p-5">
                <Text className="text-base font-bold text-[#1E1113]">Lifestyle & Goals</Text>

                {(['relationshipGoal', 'exercise', 'drinking', 'smoking'] as const).map((field) => (
                  <View key={field}>
                    <Text className="mb-1.5 text-xs font-semibold capitalize text-[#6B585B]">
                      {field === 'relationshipGoal' ? 'Looking For' : field}
                    </Text>
                    <View className="flex-row flex-wrap gap-2">
                      {LIFESTYLE_OPTIONS[field].map((opt) => {
                        const selected = lifestyle[field] === opt.value;
                        return (
                          <Pressable
                            key={opt.value}
                            onPress={() =>
                              setLifestyle((prev) => ({ ...prev, [field]: opt.value }))
                            }
                            className={[
                              'rounded-full border px-3 py-1.5',
                              selected ? 'border-[#4A0E17] bg-[#4A0E17]' : 'border-[#E5D8C9] bg-[#FAF4EC]',
                            ].join(' ')}
                          >
                            <Text className={selected ? 'text-xs font-semibold text-[#FAF4EC]' : 'text-xs text-[#6B585B]'}>
                              {opt.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </View>

              {/* Gender & Preferences (Screen 7) */}
              <View className="gap-4 rounded-3xl border border-[#E5D8C9] bg-white p-5">
                <Text className="text-base font-bold text-[#1E1113]">Your Preferences</Text>

                <View>
                  <Text className="mb-1.5 text-xs font-semibold text-[#6B585B]">My Gender</Text>
                  <View className="flex-row flex-wrap gap-2">
                    {GENDER_OPTIONS.map((opt) => (
                      <Pressable
                        key={opt.value}
                        onPress={() => setGender(opt.value)}
                        className={[
                          'rounded-full border px-3.5 py-2',
                          gender === opt.value ? 'border-[#4A0E17] bg-[#4A0E17]' : 'border-[#E5D8C9] bg-[#FAF4EC]',
                        ].join(' ')}
                      >
                        <Text className={gender === opt.value ? 'text-xs font-bold text-[#FAF4EC]' : 'text-xs text-[#6B585B]'}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <View>
                  <Text className="mb-1.5 text-xs font-semibold text-[#6B585B]">I'm interested in</Text>
                  <View className="flex-row flex-wrap gap-2">
                    {GENDER_OPTIONS.map((opt) => {
                      const active = interestedIn.includes(opt.value);
                      return (
                        <Pressable
                          key={opt.value}
                          testID={`pref-gender-${opt.value}`}
                          onPress={() => toggleGenderPref(opt.value)}
                          className={[
                            'rounded-full border px-3.5 py-2',
                            active ? 'border-[#4A0E17] bg-[#4A0E17]' : 'border-[#E5D8C9] bg-[#FAF4EC]',
                          ].join(' ')}
                        >
                          <Text className={active ? 'text-xs font-bold text-[#FAF4EC]' : 'text-xs text-[#6B585B]'}>
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <Text className="mb-1 text-xs font-semibold text-[#6B585B]">Min Age</Text>
                    <TextInput
                      testID="pref-min-age-input"
                      value={minAge}
                      onChangeText={(v) => setMinAge(v.replace(/\D/g, ''))}
                      keyboardType="number-pad"
                      className="h-11 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3 text-sm text-[#1E1113]"
                    />
                  </View>
                  <View className="flex-1">
                    <Text className="mb-1 text-xs font-semibold text-[#6B585B]">Max Age</Text>
                    <TextInput
                      testID="pref-max-age-input"
                      value={maxAge}
                      onChangeText={(v) => setMaxAge(v.replace(/\D/g, ''))}
                      keyboardType="number-pad"
                      className="h-11 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3 text-sm text-[#1E1113]"
                    />
                  </View>
                  <View className="flex-1">
                    <Text className="mb-1 text-xs font-semibold text-[#6B585B]">Max km</Text>
                    <TextInput
                      testID="pref-distance-input"
                      value={maxDistanceKm}
                      onChangeText={(v) => setMaxDistanceKm(v.replace(/\D/g, ''))}
                      keyboardType="number-pad"
                      className="h-11 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3 text-sm text-[#1E1113]"
                    />
                  </View>
                </View>
              </View>

              {/* Location (Screen 11) */}
              <View className="gap-3 rounded-3xl border border-[#E5D8C9] bg-white p-5">
                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center gap-2">
                    <View className="h-8 w-8 items-center justify-center rounded-full bg-[#F3E9DE]">
                      <Ionicons name="location" size={16} color="#4A0E17" />
                    </View>
                    <Text className="text-base font-bold text-[#1E1113]">Location Access</Text>
                  </View>
                  <Pressable
                    testID="detect-location-button"
                    disabled={locating}
                    onPress={handleDetectLocation}
                    className="rounded-full bg-[#D8AC5D] px-3.5 py-1.5"
                  >
                    <Text className="text-xs font-bold text-[#24060A]">
                      {locating ? 'Locating...' : 'Allow Location'}
                    </Text>
                  </Pressable>
                </View>

                {locationNotice && (
                  <Text testID="location-notice" className="text-xs text-[#6B585B]">
                    {locationNotice}
                  </Text>
                )}

                <View className="flex-row gap-3">
                  <TextInput
                    testID="edit-city-input"
                    value={city}
                    onChangeText={setCity}
                    placeholder="City"
                    placeholderTextColor="#9C8A8C"
                    className="h-11 flex-1 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3.5 text-sm text-[#1E1113]"
                  />
                  <TextInput
                    testID="edit-country-input"
                    value={country}
                    onChangeText={setCountry}
                    placeholder="Country"
                    placeholderTextColor="#9C8A8C"
                    className="h-11 flex-1 rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3.5 text-sm text-[#1E1113]"
                  />
                </View>
              </View>

              <PrimaryButton
                testID="edit-profile-save-button"
                label="Save Profile & Preferences"
                variant="gold"
                loading={saving}
                onPress={handleSaveAll}
              />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

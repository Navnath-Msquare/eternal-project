import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import {
  analyzeLiveSelfieFrame,
  loadUserProfileAndPreferences,
  submitSelfieVerification,
  submitSelfieVideoVerification,
  type ImageAssetInput,
  type SelfieFaceAnalysisResult,
} from '../src/services/profileService';

const SELFIE_CAPTURE_SECONDS = 3;
const VIDEO_DURATION_SECONDS = 5;

type LiveScanState =
  | 'scanning'
  | 'rejected_scene'
  | 'selfie_countdown'
  | 'green_locked'
  | 'recording'
  | 'uploading'
  | 'verified';

interface PendingVideoCapture {
  frameBase64: string;
  frameUri: string;
  analysis: SelfieFaceAnalysisResult;
}

async function recordFiveSecondWebVideo(): Promise<{ uri: string; mimeType: string } | null> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === 'undefined'
  ) {
    return null;
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
    ? 'video/webm'
    : 'video/mp4';

  return new Promise((resolve, reject) => {
    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, { mimeType });

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onerror = () => {
      stream.getTracks().forEach((t) => t.stop());
      reject(new Error('Web camera video recording failed.'));
    };

    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: mimeType });
      resolve({ uri: URL.createObjectURL(blob), mimeType });
    };

    recorder.start();
    setTimeout(() => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    }, VIDEO_DURATION_SECONDS * 1000);
  });
}

export default function VerificationScreen() {
  const router = useRouter();
  const { flow } = useLocalSearchParams<{ flow?: string }>();
  const isOnboardingFlow = flow === 'onboarding';

  const { user, isConfigured, refreshProfile } = useMobileAuth();
  const [permission, requestPermission] = useCameraPermissions();

  const cameraRef = useRef<CameraView | null>(null);
  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanningLockRef = useRef(false);
  const selfieCountdownStartedRef = useRef(false);
  const recordingStartedRef = useRef(false);

  const [status, setStatus] = useState<'unsubmitted' | 'pending' | 'approved' | 'rejected'>(
    'unsubmitted'
  );
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);
  const [cameraAvailable, setCameraAvailable] = useState(true);
  const [cameraMode, setCameraMode] = useState<'picture' | 'video'>('picture');
  const [cameraReady, setCameraReady] = useState(false);
  const [scanningPaused, setScanningPaused] = useState(false);
  const [scanState, setScanState] = useState<LiveScanState>('scanning');
  const [scanMessage, setScanMessage] = useState<string>(
    'Position a real human face inside the circle for a 3-second selfie & 5-second video.'
  );
  const [selfieSecondsRemaining, setSelfieSecondsRemaining] = useState<number>(SELFIE_CAPTURE_SECONDS);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(VIDEO_DURATION_SECONDS);
  const [pendingSelfieLock, setPendingSelfieLock] = useState<PendingVideoCapture | null>(null);
  const [pendingVideoCapture, setPendingVideoCapture] = useState<PendingVideoCapture | null>(null);
  const [faceAnalysis, setFaceAnalysis] = useState<SelfieFaceAnalysisResult | null>(null);

  const [selectedSelfie, setSelectedSelfie] = useState<ImageAssetInput | null>(null);
  const [savedVideoUrl, setSavedVideoUrl] = useState<string | null>(null);
  const [savedThumbUrl, setSavedThumbUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function init() {
      const available = await CameraView.isAvailableAsync().catch(() => true);
      if (active) setCameraAvailable(available);

      if (!user?.uid || !isConfigured) return;
      try {
        const { profile } = await loadUserProfileAndPreferences(user.uid);
        if (!active) return;
        setStatus(profile.verificationStatus);
        setRejectionReason(profile.verificationRejectionReason);
        if (profile.selfieVerification?.videoUrl || profile.selfieVerification?.url) {
          setSavedVideoUrl(
            profile.selfieVerification.videoUrl || profile.selfieVerification.url || null
          );
        }
        if (profile.selfieVerification?.thumbnailUrl) {
          setSavedThumbUrl(profile.selfieVerification.thumbnailUrl);
        } else if (
          profile.selfieVerification?.mediaKind !== 'video' &&
          profile.selfieVerification?.url
        ) {
          setSavedThumbUrl(profile.selfieVerification.url);
        }
      } catch {
        // Keep default status if fetch fails
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [isConfigured, user?.uid]);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [permission, requestPermission]);

  // Step 1: Live frame scanning in picture mode until a real human face locks the green circle.
  useEffect(() => {
    const canScan =
      Boolean(permission?.granted) &&
      cameraAvailable &&
      cameraMode === 'picture' &&
      cameraReady &&
      !scanningPaused &&
      !pendingSelfieLock &&
      !pendingVideoCapture &&
      !selectedSelfie &&
      !submitting &&
      status !== 'approved' &&
      (isOnboardingFlow || status !== 'pending');

    if (!canScan) {
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }
      return;
    }

    let cancelled = false;

    const runNextScan = async () => {
      if (cancelled || scanningLockRef.current || !cameraRef.current || !user?.uid) {
        return;
      }
      scanningLockRef.current = true;

      try {
        const frame = await cameraRef.current.takePictureAsync({
          quality: 0.45,
          base64: true,
          imageType: 'jpg',
          shutterSound: false,
        });

        if (cancelled) return;

        const frameBase64 =
          frame?.base64 ||
          (typeof frame?.uri === 'string' && frame.uri.startsWith('data:image/')
            ? frame.uri.split(',')[1] ?? ''
            : '');

        if (!frameBase64) {
          setScanState('scanning');
          setScanMessage('Hold steady inside the circle...');
        } else {
          const analysis = await analyzeLiveSelfieFrame(frameBase64);
          if (cancelled) return;

          setFaceAnalysis(analysis);

          if (analysis.isRealHuman) {
            setScanState('selfie_countdown');
            setSelfieSecondsRemaining(SELFIE_CAPTURE_SECONDS);
            setScanMessage(
              `Green Circle Locked (${
                analysis.detectedGender === 'man'
                  ? 'Man'
                  : analysis.detectedGender === 'woman'
                    ? 'Woman'
                    : 'Real Person'
              })! Taking camera selfie in ${SELFIE_CAPTURE_SECONDS}s...`
            );
            setPendingSelfieLock({
              frameBase64,
              frameUri: frame?.uri || `data:image/jpeg;base64,${frameBase64}`,
              analysis,
            });
            return;
          }

          setScanState('rejected_scene');
          setScanMessage(analysis.message);
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Scanning camera...';
          setScanState('scanning');
          setScanMessage(msg);
        }
      } finally {
        scanningLockRef.current = false;
        if (!cancelled && !selectedSelfie && !pendingSelfieLock && !pendingVideoCapture) {
          scanTimerRef.current = setTimeout(() => {
            void runNextScan();
          }, 1100);
        }
      }
    };

    scanTimerRef.current = setTimeout(() => {
      void runNextScan();
    }, 800);

    return () => {
      cancelled = true;
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }
    };
  }, [
    cameraAvailable,
    cameraMode,
    cameraReady,
    isOnboardingFlow,
    pendingSelfieLock,
    pendingVideoCapture,
    permission?.granted,
    scanningPaused,
    selectedSelfie,
    status,
    submitting,
    user?.uid,
  ]);

  // Step 2: 3-second camera selfie countdown before capturing the selfie image and starting the 5-second video.
  useEffect(() => {
    if (!pendingSelfieLock || pendingVideoCapture || selfieCountdownStartedRef.current) {
      return;
    }

    selfieCountdownStartedRef.current = true;
    let active = true;
    setSelfieSecondsRemaining(SELFIE_CAPTURE_SECONDS);
    setScanState('selfie_countdown');
    setScanMessage(`Hold steady! Taking camera selfie in ${SELFIE_CAPTURE_SECONDS}s...`);

    const startMs = Date.now();
    const countdownInterval = setInterval(() => {
      if (!active) return;
      const elapsed = Math.floor((Date.now() - startMs) / 1000);
      const rem = Math.max(0, SELFIE_CAPTURE_SECONDS - elapsed);
      setSelfieSecondsRemaining(rem);
      setScanMessage(
        rem > 0 ? `Taking camera selfie in ${rem}s... Hold steady!` : 'Capturing camera selfie...'
      );
    }, 250);

    const captureTimer = setTimeout(() => {
      void (async () => {
        clearInterval(countdownInterval);
        if (!active) return;

        let finalFrameBase64 = pendingSelfieLock.frameBase64;
        let finalFrameUri = pendingSelfieLock.frameUri;

        if (cameraRef.current) {
          try {
            const crispFrame = await cameraRef.current.takePictureAsync({
              quality: 0.65,
              base64: true,
              imageType: 'jpg',
              shutterSound: false,
            });
            const crispBase64 =
              crispFrame?.base64 ||
              (typeof crispFrame?.uri === 'string' && crispFrame.uri.startsWith('data:image/')
                ? crispFrame.uri.split(',')[1] ?? ''
                : '');
            if (crispBase64) {
              finalFrameBase64 = crispBase64;
            }
            if (crispFrame?.uri) {
              finalFrameUri = crispFrame.uri;
            }
          } catch {
            // Fall back to the verified locked frame if taking the 3s frame fails
          }
        }

        if (!active) return;

        setScanState('green_locked');
        setScanMessage(`Selfie captured! Starting ${VIDEO_DURATION_SECONDS}-second video...`);
        setPendingVideoCapture({
          frameBase64: finalFrameBase64,
          frameUri: finalFrameUri,
          analysis: pendingSelfieLock.analysis,
        });
        setPendingSelfieLock(null);
        selfieCountdownStartedRef.current = false;

        if (Platform.OS !== 'web') {
          setCameraReady(false);
          setCameraMode('video');
        }
      })();
    }, SELFIE_CAPTURE_SECONDS * 1000);

    return () => {
      active = false;
      selfieCountdownStartedRef.current = false;
      clearInterval(countdownInterval);
      clearTimeout(captureTimer);
    };
  }, [pendingSelfieLock, pendingVideoCapture]);

  // Safety timer: if switching cameraMode to 'video' on iOS/Android doesn't re-fire onCameraReady quickly, proceed.
  useEffect(() => {
    if (Platform.OS === 'web' || !pendingVideoCapture || cameraMode !== 'video' || cameraReady) {
      return;
    }
    const fallbackReadyTimer = setTimeout(() => {
      setCameraReady(true);
    }, 1200);
    return () => clearTimeout(fallbackReadyTimer);
  }, [cameraMode, cameraReady, pendingVideoCapture]);

  // Step 2: Once green circle locks and video mode is ready, automatically record a 5-second video selfie
  // and always save the captured selfie image (with graceful image-only fallback if video recording is unavailable).
  useEffect(() => {
    const readyForNativeVideo = Platform.OS !== 'web' && cameraMode === 'video' && cameraReady;
    const readyForWebVideo = Platform.OS === 'web';

    if (
      !pendingVideoCapture ||
      recordingStartedRef.current ||
      !user?.uid ||
      (!readyForNativeVideo && !readyForWebVideo)
    ) {
      return;
    }

    recordingStartedRef.current = true;
    let active = true;
    let countdownInterval: ReturnType<typeof setInterval> | null = null;
    let stopTimeout: ReturnType<typeof setTimeout> | null = null;

    const recordAndUpload = async () => {
      setScanState('recording');
      setSubmitting(true);
      setError(null);
      setSecondsRemaining(VIDEO_DURATION_SECONDS);
      setScanMessage(`Recording ${VIDEO_DURATION_SECONDS}s live selfie video... Hold steady!`);

      const startMs = Date.now();
      countdownInterval = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startMs) / 1000);
        const rem = Math.max(0, VIDEO_DURATION_SECONDS - elapsed);
        setSecondsRemaining(rem);
        setScanMessage(
          rem > 0
            ? `Recording 5s selfie video: ${rem}s remaining...`
            : 'Finishing 5s selfie video...'
        );
      }, 250);

      try {
        let recordedUri: string | null = null;
        let recordedMimeType: string | undefined;

        if (Platform.OS === 'web') {
          const webResult = await recordFiveSecondWebVideo().catch(() => null);
          if (webResult) {
            recordedUri = webResult.uri;
            recordedMimeType = webResult.mimeType;
          }
        } else if (cameraRef.current) {
          stopTimeout = setTimeout(() => {
            cameraRef.current?.stopRecording();
          }, (VIDEO_DURATION_SECONDS + 1) * 1000);

          try {
            const videoRes = await cameraRef.current.recordAsync({
              maxDuration: VIDEO_DURATION_SECONDS,
            });
            if (videoRes?.uri) {
              recordedUri = videoRes.uri;
            }
          } catch {
            // Fall back to submitting the verified live selfie image if video recording is unsupported on this device.
            recordedUri = null;
          }
        }

        if (countdownInterval) clearInterval(countdownInterval);
        if (stopTimeout) clearTimeout(stopTimeout);
        if (!active) return;

        setScanState('uploading');
        setScanMessage('Saving selfie verification to your profile & Dashboard...');

        const thumbAsset: ImageAssetInput = {
          uri: pendingVideoCapture.frameUri,
          mimeType: 'image/jpeg',
        };

        if (recordedUri) {
          const res = await submitSelfieVideoVerification(user.uid, recordedUri, {
            mimeType: recordedMimeType,
            thumbnailUri: pendingVideoCapture.frameUri,
            imageBase64: pendingVideoCapture.frameBase64,
            faceAnalysis: pendingVideoCapture.analysis,
            durationSeconds: VIDEO_DURATION_SECONDS,
          });
          setSelectedSelfie(thumbAsset);
          setSavedVideoUrl(res.url);
          setSavedThumbUrl(res.thumbnailUrl ?? pendingVideoCapture.frameUri);
          setStatus(res.status);
          setRejectionReason(null);
          setScanState('verified');
        } else {
          const fallbackRes = await submitSelfieVerification(user.uid, thumbAsset, {
            imageBase64: pendingVideoCapture.frameBase64,
            faceAnalysis: pendingVideoCapture.analysis,
          });
          setSelectedSelfie(thumbAsset);
          setSavedThumbUrl(fallbackRes.url);
          setStatus(fallbackRes.status);
          setRejectionReason(null);
          setScanState('verified');
        }

        const genderText =
          pendingVideoCapture.analysis.detectedGender === 'man'
            ? 'Man'
            : pendingVideoCapture.analysis.detectedGender === 'woman'
              ? 'Woman'
              : 'Real Person';

        await refreshProfile();
        setScanMessage(`Live Selfie Verified (${genderText})!`);
        setSuccess(
          `Real-person selfie (${genderText}, ${Math.round(
            pendingVideoCapture.analysis.confidence * 100
          )}% confidence) captured and added to your profile & Dashboard.`
        );
      } catch (err) {
        if (countdownInterval) clearInterval(countdownInterval);
        if (stopTimeout) clearTimeout(stopTimeout);
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to record 5-second verification video. Please try again.';
        setError(msg);
        setPendingVideoCapture(null);
        setCameraMode('picture');
        setCameraReady(false);
        setScanState('rejected_scene');
        setScanMessage(msg);
      } finally {
        recordingStartedRef.current = false;
        setSubmitting(false);
      }
    };

    void recordAndUpload();

    return () => {
      active = false;
      if (countdownInterval) clearInterval(countdownInterval);
      if (stopTimeout) clearTimeout(stopTimeout);
    };
  }, [cameraMode, cameraReady, pendingVideoCapture, user?.uid]);

  const handleRetake = () => {
    selfieCountdownStartedRef.current = false;
    recordingStartedRef.current = false;
    setSelectedSelfie(null);
    setPendingSelfieLock(null);
    setPendingVideoCapture(null);
    setCameraMode('picture');
    setCameraReady(false);
    setSelfieSecondsRemaining(SELFIE_CAPTURE_SECONDS);
    setSecondsRemaining(VIDEO_DURATION_SECONDS);
    setError(null);
    setSuccess(null);
    setStatus('unsubmitted');
    setScanState('scanning');
    setScanningPaused(false);
    setScanMessage(
      'Position a real human face inside the circle for a 3-second selfie & 5-second video.'
    );
  };

  const circleBorderColor =
    scanState === 'recording'
      ? '#EF4444'
      : scanState === 'selfie_countdown' ||
          scanState === 'green_locked' ||
          scanState === 'uploading' ||
          scanState === 'verified'
        ? '#10B981'
        : scanState === 'rejected_scene'
          ? '#F43F5E'
          : '#D8AC5D';

  const statusPillBg =
    scanState === 'recording'
      ? 'bg-red-600'
      : scanState === 'selfie_countdown' ||
          scanState === 'green_locked' ||
          scanState === 'uploading' ||
          scanState === 'verified'
        ? 'bg-emerald-600'
        : scanState === 'rejected_scene'
          ? 'bg-rose-600'
          : 'bg-[#4A0E17]';

  const displayPreviewUri = selectedSelfie?.uri || savedThumbUrl || savedVideoUrl;

  return (
    <ScreenContainer fullBleed className="bg-[#FAF4EC]">
      <View className="flex-row items-center justify-between bg-[#420C14] px-5 pt-3 pb-4">
        <Pressable
          onPress={() =>
            isOnboardingFlow ? router.replace('/upload-photos' as Href) : router.back()
          }
          className="h-9 w-9 items-center justify-center rounded-full bg-[#29070C]/70"
        >
          <Ionicons name="arrow-back" size={19} color="#FAF4EC" />
        </Pressable>
        <Text className="text-lg font-bold text-[#FAF4EC]">
          {isOnboardingFlow ? '5s Live Video Selfie' : 'Video Selfie Verification'}
        </Text>
        <Text className="text-xs font-bold text-[#F3D693]">
          {isOnboardingFlow ? '4/4' : ''}
        </Text>
      </View>

      {isOnboardingFlow && (
        <View className="h-1.5 w-full bg-[#E5D8C9]">
          <View className="h-full w-full bg-[#10B981]" />
        </View>
      )}

      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 16 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="rounded-3xl border border-[#E5D8C9] bg-white p-5 shadow-xs">
          <View className="flex-row items-center justify-between">
            <View>
              <Text className="text-xs font-bold uppercase tracking-wider text-[#9C8A8C]">
                5-Second Real Human Video Check
              </Text>
              <Text
                testID="verification-status-badge"
                className={[
                  'mt-1 text-xl font-bold',
                  status === 'approved' ? 'text-emerald-700' : 'text-[#4A0E17]',
                ].join(' ')}
              >
                {status === 'approved' ? 'VERIFIED' : status.toUpperCase()}
              </Text>
            </View>
            {faceAnalysis?.isRealHuman && (
              <View className="rounded-full bg-emerald-100 px-3 py-1">
                <Text className="text-xs font-bold text-emerald-800">
                  {faceAnalysis.detectedGender === 'man'
                    ? 'Man Detected'
                    : faceAnalysis.detectedGender === 'woman'
                      ? 'Woman Detected'
                      : 'Human Verified'}
                </Text>
              </View>
            )}
          </View>
          <Text className="mt-2 text-xs leading-5 text-[#6B585B]">
            Align your face in the circle. When it turns{' '}
            <Text className="font-bold text-emerald-700">GREEN</Text>, Eternal takes a{' '}
            <Text className="font-bold text-[#4A0E17]">3-second camera selfie</Text> followed by a{' '}
            <Text className="font-bold text-[#4A0E17]">5-second live selfie video</Text> and saves both to your profile &amp; Admin Dashboard. Walls, trees, and chairs are rejected.
          </Text>

          {status === 'rejected' && rejectionReason && (
            <View testID="verification-rejection-banner" className="mt-3 rounded-2xl border border-rose-300 bg-rose-50 p-3.5">
              <Text className="text-xs font-bold text-rose-900">Previous Submission Rejected</Text>
              <Text className="mt-1 text-xs text-rose-800">{rejectionReason}</Text>
            </View>
          )}
        </View>

        {error && (
          <View testID="verification-error" className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5">
            <Text className="text-xs font-medium text-rose-800">{error}</Text>
          </View>
        )}

        {success && (
          <View testID="verification-success" className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5">
            <Text className="text-xs font-medium text-emerald-800">{success}</Text>
          </View>
        )}

        {(selectedSelfie || (!isOnboardingFlow && (status === 'approved' || status === 'pending'))) &&
        (displayPreviewUri || savedVideoUrl) ? (
          <View className="items-center gap-4 rounded-3xl border border-[#E5D8C9] bg-white p-6">
            <View className="relative h-64 w-64 overflow-hidden rounded-full border-4 border-emerald-500 bg-[#F3E9DE]">
              {displayPreviewUri ? (
                <Image
                  testID="verification-preview-image"
                  source={{ uri: displayPreviewUri }}
                  className="h-full w-full"
                  resizeMode="cover"
                />
              ) : (
                <View className="h-full w-full items-center justify-center bg-[#29070C]">
                  <Ionicons name="videocam" size={48} color="#10B981" />
                </View>
              )}
              <View className="absolute right-0 bottom-3 left-0 items-center">
                <View className="flex-row items-center gap-1 rounded-full bg-black/75 px-3 py-1">
                  <Ionicons name="videocam" size={14} color="#10B981" />
                  <Text className="text-[11px] font-bold text-white">5s Live Video Saved</Text>
                </View>
              </View>
            </View>

            <View className="flex-row items-center gap-1.5 rounded-full bg-emerald-100 px-3.5 py-1.5">
              <Ionicons name="checkmark-circle" size={18} color="#059669" />
              <Text className="text-xs font-bold text-emerald-900">
                5s Video Selfie Saved to Database &amp; Dashboard Profile
              </Text>
            </View>

            <View className="w-full gap-3 pt-1">
              {isOnboardingFlow ? (
                <PrimaryButton
                  testID="verification-finish-onboarding-button"
                  label="Complete & Enter Eternal"
                  variant="gold"
                  onPress={() => router.replace('/home')}
                />
              ) : (
                <PrimaryButton
                  testID="verification-back-profile-button"
                  label="Done"
                  variant="primary"
                  onPress={() => router.replace('/profile')}
                />
              )}

              {status !== 'approved' && (
                <Pressable
                  onPress={handleRetake}
                  className="items-center rounded-full border border-[#E5D8C9] py-3"
                >
                  <Text className="text-xs font-semibold text-[#4A0E17]">
                    Retake 5s Video Selfie
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        ) : (
          <View className="items-center gap-4 rounded-3xl border border-[#E5D8C9] bg-[#1E1113] p-5">
            {!permission ? (
              <View className="h-72 items-center justify-center">
                <ActivityIndicator size="large" color="#D8AC5D" />
                <Text className="mt-3 text-xs text-[#EBD9BE]">Checking camera permissions...</Text>
              </View>
            ) : !permission.granted ? (
              <View className="items-center gap-4 py-8">
                <Ionicons name="videocam-outline" size={44} color="#D8AC5D" />
                <Text className="text-center text-sm font-semibold text-white">
                  Front camera access is required to record your 5-second verification selfie video.
                </Text>
                <View className="w-full">
                  <PrimaryButton
                    label="Allow Camera Access"
                    variant="gold"
                    onPress={() => void requestPermission()}
                  />
                </View>
              </View>
            ) : !cameraAvailable ? (
              <View className="items-center gap-3 py-8">
                <Ionicons name="videocam-off-outline" size={40} color="#F43F5E" />
                <Text className="text-center text-sm font-semibold text-white">
                  Camera device not detected on this browser/simulator.
                </Text>
                <Text className="text-center text-xs text-[#EBD9BE]/80">
                  Run on a physical phone in Expo Go or enable webcam access in your browser.
                </Text>
              </View>
            ) : (
              <>
                <View
                  style={{ borderColor: circleBorderColor, borderWidth: 6 }}
                  className="relative h-72 w-72 overflow-hidden rounded-full bg-black"
                >
                  <CameraView
                    ref={cameraRef}
                    facing="front"
                    mode={cameraMode}
                    mute
                    mirror
                    animateShutter={false}
                    videoQuality="480p"
                    onCameraReady={() => setCameraReady(true)}
                    style={{ width: '100%', height: '100%' }}
                  />

                  {scanState === 'selfie_countdown' && (
                    <View className="absolute top-3 right-0 left-0 items-center">
                      <View className="flex-row items-center gap-1.5 rounded-full bg-emerald-600/90 px-3 py-1">
                        <Ionicons name="camera" size={14} color="#FFFFFF" />
                        <Text className="text-xs font-extrabold text-white">
                          SELFIE • {selfieSecondsRemaining}s
                        </Text>
                      </View>
                    </View>
                  )}

                  {scanState === 'recording' && (
                    <View className="absolute top-3 right-0 left-0 items-center">
                      <View className="flex-row items-center gap-1.5 rounded-full bg-red-600/90 px-3 py-1">
                        <View className="h-2.5 w-2.5 rounded-full bg-white" />
                        <Text className="text-xs font-extrabold text-white">
                          REC • {secondsRemaining}s
                        </Text>
                      </View>
                    </View>
                  )}

                  {scanState === 'uploading' && (
                    <View className="absolute inset-0 items-center justify-center bg-black/55">
                      <ActivityIndicator size="large" color="#10B981" />
                      <Text className="mt-2 text-xs font-bold text-white">Saving 5s Video...</Text>
                    </View>
                  )}
                </View>

                <View className={`rounded-full px-4 py-2 ${statusPillBg}`}>
                  <Text testID="verification-live-status" className="text-center text-xs font-bold text-white">
                    {scanMessage}
                  </Text>
                </View>

                <View className="w-full flex-row items-center justify-between px-2">
                  <View className="flex-row items-center gap-2">
                    <View
                      style={{ backgroundColor: circleBorderColor }}
                      className="h-3 w-3 rounded-full"
                    />
                    <Text className="text-xs font-medium text-[#EBD9BE]">
                      {scanState === 'recording'
                        ? `Recording 5s Video (${secondsRemaining}s)...`
                        : scanState === 'selfie_countdown'
                          ? `Taking 3s Camera Selfie (${selfieSecondsRemaining}s)...`
                          : scanState === 'green_locked' || scanState === 'uploading'
                            ? 'Green Lock: Real Face Confirmed'
                            : scanState === 'rejected_scene'
                              ? 'Rejected: Show Real Face (Not Wall/Tree/Chair)'
                              : 'Scanning Live Camera...'}
                    </Text>
                  </View>

                  {scanState !== 'selfie_countdown' &&
                    scanState !== 'recording' &&
                    scanState !== 'uploading' && (
                    <Pressable
                      onPress={() => setScanningPaused((prev) => !prev)}
                      className="rounded-full border border-white/25 px-3 py-1"
                    >
                      <Text className="text-[11px] font-semibold text-white">
                        {scanningPaused ? 'Resume' : 'Pause'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </>
            )}
          </View>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

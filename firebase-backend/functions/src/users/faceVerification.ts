import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

export interface SelfieFaceAnalysisResult {
  faceDetected: boolean;
  isRealHuman: boolean;
  detectedGender: 'man' | 'woman' | 'person' | null;
  genderScore: number;
  confidence: number;
  realScore: number;
  liveScore: number;
  faceBoxRatio: number;
  detectorEngine: string;
  reasonCode: 'ok' | 'no_face' | 'too_far' | 'off_center' | 'spoof_or_object' | 'poor_lighting';
  message: string;
}

interface HumanFacePrediction {
  score?: number;
  boxScore?: number;
  faceScore?: number;
  box?: [number, number, number, number];
  gender?: string;
  genderScore?: number;
  real?: number;
  live?: number;
}

interface HumanInstanceLike {
  load: () => Promise<void>;
  detect: (input: unknown) => Promise<{ face?: HumanFacePrediction[] }>;
  tf: {
    tensor3d: (values: Uint8Array, shape: [number, number, number], dtype: 'int32') => unknown;
    dispose: (tensor: unknown) => void;
  };
}

let humanPromise: Promise<HumanInstanceLike> | null = null;

function resolvePackageRoot(pkgName: string): string {
  // Check local node_modules relative to compiled lib/users or src/users
  const candidates = [
    path.resolve(__dirname, '../../node_modules', pkgName),
    path.resolve(process.cwd(), 'node_modules', pkgName),
    path.resolve(process.cwd(), 'functions/node_modules', pkgName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(`Unable to locate package directory for ${pkgName}`);
}

async function getHumanDetector(): Promise<HumanInstanceLike> {
  if (!humanPromise) {
    humanPromise = (async () => {
      const humanRoot = resolvePackageRoot('@vladmandic/human');
      const wasmRoot = resolvePackageRoot('@tensorflow/tfjs-backend-wasm');
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { Human } = require(path.join(humanRoot, 'dist/human.node-wasm.js')) as {
        Human: new (config: Record<string, unknown>) => HumanInstanceLike;
      };

      const wasmBaseUrl = pathToFileURL(path.join(wasmRoot, 'dist')).href + '/';
      const modelBaseUrl = pathToFileURL(path.join(humanRoot, 'models')).href + '/';

      const human = new Human({
        backend: 'wasm',
        wasmPath: wasmBaseUrl,
        modelBasePath: modelBaseUrl,
        debug: false,
        async: true,
        warmup: 'none',
        filter: { enabled: false },
        face: {
          enabled: true,
          detector: {
            enabled: true,
            rotation: true,
            maxDetected: 2,
            minConfidence: 0.45,
          },
          mesh: { enabled: false },
          iris: { enabled: false },
          description: { enabled: true },
          emotion: { enabled: false },
          antispoof: { enabled: true },
          liveness: { enabled: true },
        },
        body: { enabled: false },
        hand: { enabled: false },
        object: { enabled: false },
        gesture: { enabled: false },
        segmentation: { enabled: false },
      });

      const originalFetch = globalThis.fetch;
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (rawUrl.startsWith('file://')) {
          const data = await fs.promises.readFile(fileURLToPath(rawUrl));
          return new Response(data, { status: 200 });
        }
        return originalFetch(input, init);
      }) as typeof fetch;

      try {
        await human.load();
      } finally {
        globalThis.fetch = originalFetch;
      }

      return human;
    })();
  }
  return humanPromise;
}

/**
 * Computes average luma and luminance standard deviation to reject solid walls, covered lenses,
 * or completely dark frames before running ML inference.
 */
function checkImageVariance(rgba: Uint8Array, width: number, height: number): {
  meanLuma: number;
  stdLuma: number;
} {
  const totalPixels = width * height;
  const step = Math.max(1, Math.floor(totalPixels / 2500));
  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let p = 0; p < totalPixels; p += step) {
    const idx = p * 4;
    const luma = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
    sum += luma;
    sumSq += luma * luma;
    count += 1;
  }

  const meanLuma = count > 0 ? sum / count : 0;
  const variance = count > 0 ? Math.max(0, sumSq / count - meanLuma * meanLuma) : 0;
  return { meanLuma, stdLuma: Math.sqrt(variance) };
}

/**
 * Runs BlazeFace human face detection + antispoof + liveness + gender prediction on a JPEG buffer.
 * Rejects blank walls, trees, chairs, animals, and non-human objects.
 */
export async function analyzeHumanSelfieBase64(
  rawBase64: string
): Promise<SelfieFaceAnalysisResult> {
  const stripped = rawBase64.replace(/^data:image\/\w+;base64,/i, '').trim();
  if (!stripped || stripped.length < 100) {
    throw new HttpsError('invalid-argument', 'Valid camera frame data is required.');
  }

  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length > 5 * 1024 * 1024) {
    throw new HttpsError('invalid-argument', 'Camera frame exceeds maximum allowed size.');
  }

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const jpeg = require('jpeg-js') as {
    decode: (data: Uint8Array, opts?: { useTArray?: boolean }) => {
      width: number;
      height: number;
      data: Uint8Array;
    };
  };

  let decoded: { width: number; height: number; data: Uint8Array };
  try {
    decoded = jpeg.decode(buffer, { useTArray: true });
  } catch {
    throw new HttpsError('invalid-argument', 'Unable to decode JPEG camera frame.');
  }

  const { width, height, data: rgba } = decoded;
  if (!width || !height || width < 64 || height < 64) {
    return {
      faceDetected: false,
      isRealHuman: false,
      detectedGender: null,
      genderScore: 0,
      confidence: 0,
      realScore: 0,
      liveScore: 0,
      faceBoxRatio: 0,
      detectorEngine: 'human-blazeface-liveness',
      reasonCode: 'poor_lighting',
      message: 'Camera frame resolution is too low. Hold your phone steady in good light.',
    };
  }

  const { meanLuma, stdLuma } = checkImageVariance(rgba, width, height);
  if (meanLuma < 16) {
    return {
      faceDetected: false,
      isRealHuman: false,
      detectedGender: null,
      genderScore: 0,
      confidence: 0,
      realScore: 0,
      liveScore: 0,
      faceBoxRatio: 0,
      detectorEngine: 'human-blazeface-liveness',
      reasonCode: 'poor_lighting',
      message: 'Too dark. Move to a well-lit area so your face is clearly visible.',
    };
  }

  if (stdLuma < 8) {
    return {
      faceDetected: false,
      isRealHuman: false,
      detectedGender: null,
      genderScore: 0,
      confidence: 0,
      realScore: 0,
      liveScore: 0,
      faceBoxRatio: 0,
      detectorEngine: 'human-blazeface-liveness',
      reasonCode: 'no_face',
      message: 'Flat wall or blank surface detected. Show a real human face inside the circle.',
    };
  }

  let targetWidth = width;
  let targetHeight = height;
  const maxDim = Math.max(width, height);
  let rgb: Uint8Array;

  if (maxDim > 640) {
    const scale = 640 / maxDim;
    targetWidth = Math.max(64, Math.round(width * scale));
    targetHeight = Math.max(64, Math.round(height * scale));
    rgb = new Uint8Array(targetWidth * targetHeight * 3);
    for (let y = 0; y < targetHeight; y += 1) {
      const srcY = Math.min(height - 1, Math.floor((y * height) / targetHeight));
      for (let x = 0; x < targetWidth; x += 1) {
        const srcX = Math.min(width - 1, Math.floor((x * width) / targetWidth));
        const srcIdx = (srcY * width + srcX) * 4;
        const dstIdx = (y * targetWidth + x) * 3;
        rgb[dstIdx] = rgba[srcIdx];
        rgb[dstIdx + 1] = rgba[srcIdx + 1];
        rgb[dstIdx + 2] = rgba[srcIdx + 2];
      }
    }
  } else {
    rgb = new Uint8Array(width * height * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
      rgb[j] = rgba[i];
      rgb[j + 1] = rgba[i + 1];
      rgb[j + 2] = rgba[i + 2];
    }
  }

  const human = await getHumanDetector();
  const tensor = human.tf.tensor3d(rgb, [targetHeight, targetWidth, 3], 'int32');
  let faces: HumanFacePrediction[] = [];
  try {
    const result = await human.detect(tensor);
    faces = Array.isArray(result.face) ? result.face : [];
  } finally {
    human.tf.dispose(tensor);
  }

  if (faces.length === 0) {
    return {
      faceDetected: false,
      isRealHuman: false,
      detectedGender: null,
      genderScore: 0,
      confidence: 0,
      realScore: 0,
      liveScore: 0,
      faceBoxRatio: 0,
      detectorEngine: 'human-blazeface-liveness',
      reasonCode: 'no_face',
      message:
        'No real person detected (avoid walls, trees, chairs, or objects). Place your face inside the circle.',
    };
  }

  const primary = faces[0];
  // When mesh is disabled, Human sets primary.faceScore to 0; fall back to boxScore/score.
  const rawConfidence =
    (typeof primary.faceScore === 'number' && primary.faceScore > 0 ? primary.faceScore : null) ??
    (typeof primary.boxScore === 'number' && primary.boxScore > 0 ? primary.boxScore : null) ??
    primary.score ??
    0;
  const confidence = Number(rawConfidence.toFixed(3));
  const realScore = Number((primary.real ?? 0.5).toFixed(3));
  const liveScore = Number((primary.live ?? 0.5).toFixed(3));
  const genderScore = Number((primary.genderScore ?? 0).toFixed(3));

  const box = primary.box ?? [0, 0, 0, 0];
  const [bx, by, bw, bh] = box;
  const faceBoxRatio = Number((Math.max(bw / targetWidth, bh / targetHeight)).toFixed(3));
  const centerX = (bx + bw / 2) / targetWidth;
  const centerY = (by + bh / 2) / targetHeight;

  const detectedGender: 'man' | 'woman' | 'person' =
    primary.gender === 'male' ? 'man' : primary.gender === 'female' ? 'woman' : 'person';

  if (confidence < 0.42) {
    return {
      faceDetected: false,
      isRealHuman: false,
      detectedGender: null,
      genderScore,
      confidence,
      realScore,
      liveScore,
      faceBoxRatio,
      detectorEngine: 'human-blazeface-liveness',
      reasonCode: 'no_face',
      message: 'Could not confirm a clear human face. Look directly at the camera.',
    };
  }

  if (faceBoxRatio < 0.11) {
    return {
      faceDetected: true,
      isRealHuman: false,
      detectedGender,
      genderScore,
      confidence,
      realScore,
      liveScore,
      faceBoxRatio,
      detectorEngine: 'human-blazeface-liveness',
      reasonCode: 'too_far',
      message: 'Move closer so your face fills the circle.',
    };
  }

  if (centerX < 0.12 || centerX > 0.88 || centerY < 0.1 || centerY > 0.9) {
    return {
      faceDetected: true,
      isRealHuman: false,
      detectedGender,
      genderScore,
      confidence,
      realScore,
      liveScore,
      faceBoxRatio,
      detectorEngine: 'human-blazeface-liveness',
      reasonCode: 'off_center',
      message: 'Center your face inside the circle.',
    };
  }

  if (primary.real !== undefined && primary.real < 0.25) {
    return {
      faceDetected: true,
      isRealHuman: false,
      detectedGender,
      genderScore,
      confidence,
      realScore,
      liveScore,
      faceBoxRatio,
      detectorEngine: 'human-blazeface-liveness',
      reasonCode: 'spoof_or_object',
      message: 'Please show a real live person in front of the camera (not a screen or photo).',
    };
  }

  return {
    faceDetected: true,
    isRealHuman: true,
    detectedGender,
    genderScore,
    confidence,
    realScore,
    liveScore,
    faceBoxRatio,
    detectorEngine: 'human-blazeface-liveness',
    reasonCode: 'ok',
    message: `Real human face verified (${detectedGender === 'man' ? 'Man' : detectedGender === 'woman' ? 'Woman' : 'Person'}). Hold steady...`,
  };
}

/**
 * Analyzes a live camera frame for human face alignment & liveness before auto-capture.
 */
export async function handleAnalyzeSelfieFrame(
  uid: string | undefined,
  data: unknown
): Promise<SelfieFaceAnalysisResult> {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'Frame payload must be an object.');
  }

  if ((data as { warmup?: unknown }).warmup === true) {
    void getHumanDetector().catch(() => undefined);
    return {
      faceDetected: false,
      isRealHuman: false,
      detectedGender: null,
      genderScore: 0,
      confidence: 0,
      realScore: 0,
      liveScore: 0,
      faceBoxRatio: 0,
      detectorEngine: 'human-blazeface-liveness',
      reasonCode: 'no_face',
      message: 'Face scanner warming up...',
    };
  }

  const imageBase64 =
    typeof (data as { imageBase64?: unknown }).imageBase64 === 'string'
      ? (data as { imageBase64: string }).imageBase64
      : '';

  if (!imageBase64) {
    throw new HttpsError('invalid-argument', 'imageBase64 is required.');
  }

  return analyzeHumanSelfieBase64(imageBase64);
}

export const analyzeSelfieFrame = onCall(
  { enforceAppCheck: ENFORCE_APP_CHECK },
  async (request) => handleAnalyzeSelfieFrame(request.auth?.uid, request.data)
);

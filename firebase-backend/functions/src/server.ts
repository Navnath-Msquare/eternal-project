import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import type { CallableFunction, HttpsError, HttpsFunction } from 'firebase-functions/v2/https';
import { auth } from './config/firebaseAdmin';
import * as triggers from './index';

const MAX_BODY_BYTES = 18 * 1024 * 1024; // 18 MB for base64 media & 6-photo payloads
const SELFIE_CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 60 minutes

/**
 * Loads `.env` values locally without overwriting platform env vars (e.g. Render dashboard).
 */
export function loadLocalEnvIfPresent(envPaths?: string[]): void {
  const candidates = envPaths ?? [
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '../../.env'),
  ];

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const content = fs.readFileSync(filePath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

function setCorsHeaders(req: IncomingMessage, res: ServerResponse): void {
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', typeof origin === 'string' && origin ? origin : '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Firebase-Instance-Id-Token, X-Firebase-AppCheck, x-rtdn-token'
  );
  res.setHeader('Access-Control-Max-Age', '3600');
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  if (res.writableEnded) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', reject);
  });
}

function resolveTriggerName(rawUrl: string | undefined): string {
  const pathname = new URL(rawUrl || '/', 'http://localhost').pathname;
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) {
    return 'healthCheck';
  }
  if (segments.length === 1) {
    return segments[0] === 'health' ? 'healthCheck' : segments[0];
  }
  // Support /<projectId>/<region>/<functionName> or /api/<functionName>
  if (segments.length === 2 && segments[0] === 'api') {
    return segments[1];
  }
  if (segments.length === 3) {
    return segments[2];
  }
  return '';
}

function isCallableTrigger(fn: unknown): fn is CallableFunction<unknown, unknown> {
  return (
    typeof fn === 'function' &&
    'run' in fn &&
    typeof (fn as { run?: unknown }).run === 'function'
  );
}

function isHttpsTrigger(fn: unknown): fn is HttpsFunction {
  return (
    typeof fn === 'function' &&
    !isCallableTrigger(fn) &&
    '__endpoint' in fn
  );
}

function isHttpsErrorLike(err: unknown): err is HttpsError {
  return (
    typeof err === 'object' &&
    err !== null &&
    'httpErrorCode' in err &&
    typeof (err as HttpsError).toJSON === 'function'
  );
}

async function dispatchHttpTrigger(
  trigger: HttpsFunction,
  req: IncomingMessage,
  res: ServerResponse,
  parsedBody: unknown
): Promise<void> {
  const adaptedReq = Object.assign(req, {
    body: parsedBody,
    header(name: string): string | undefined {
      const val = req.headers[name.toLowerCase()];
      return Array.isArray(val) ? val[0] : val;
    },
    get(name: string): string | undefined {
      const val = req.headers[name.toLowerCase()];
      return Array.isArray(val) ? val[0] : val;
    },
  });

  const adaptedRes = Object.assign(res, {
    status(code: number) {
      res.statusCode = code;
      return adaptedRes;
    },
    set(field: string, value: string) {
      res.setHeader(field, value);
      return adaptedRes;
    },
    json(payload: unknown) {
      sendJson(res, res.statusCode || 200, payload);
      return adaptedRes;
    },
    send(payload: unknown) {
      if (res.writableEnded) return adaptedRes;
      if (typeof payload === 'object' && payload !== null && !Buffer.isBuffer(payload)) {
        sendJson(res, res.statusCode || 200, payload);
      } else {
        res.end(payload as string | Buffer);
      }
      return adaptedRes;
    },
  });

  await trigger(adaptedReq as never, adaptedRes as never);
}

export function createStandaloneServer(): http.Server {
  const triggerMap = triggers as Record<string, unknown>;

  return http.createServer(async (req, res) => {
    setCorsHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const cleanPath = parsedUrl.pathname.replace(/\/+$/, '') || '/';

    if (cleanPath === '/uploadMedia') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'Method not allowed' });
        return;
      }
      const authHeader = req.headers.authorization;
      const idToken =
        typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.slice('Bearer '.length).trim()
          : '';
      if (!idToken) {
        sendJson(res, 401, { error: 'Unauthorized' });
        return;
      }
      let uid = '';
      try {
        const decoded = await auth.verifyIdToken(idToken);
        uid = decoded.uid;
      } catch {
        sendJson(res, 401, { error: 'Unauthorized' });
        return;
      }

      try {
        const raw = (await readJsonBody(req)) as {
          storagePath?: unknown;
          contentType?: unknown;
          dataBase64?: unknown;
        };
        const storagePath = typeof raw.storagePath === 'string' ? raw.storagePath.trim() : '';
        const contentType =
          typeof raw.contentType === 'string' ? raw.contentType.trim() : 'application/octet-stream';
        const rawBase64 = typeof raw.dataBase64 === 'string' ? raw.dataBase64.trim() : '';
        const cleanedBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, '');
        if (!storagePath || !cleanedBase64) {
          sendJson(res, 400, { error: 'storagePath and dataBase64 are required.' });
          return;
        }
        const buffer = Buffer.from(cleanedBase64, 'base64');
        const { saveMediaFile, isValidUserMediaPath, MAX_MEDIA_FILE_BYTES } = await import(
          './media/mediaStore'
        );
        if (!isValidUserMediaPath(uid, storagePath)) {
          sendJson(res, 403, { error: 'Forbidden media storage path.' });
          return;
        }
        if (buffer.length <= 0 || buffer.length > MAX_MEDIA_FILE_BYTES) {
          sendJson(res, 400, { error: 'Media file exceeds 12 MB limit or is empty.' });
          return;
        }
        const saved = await saveMediaFile({
          storagePath,
          ownerUid: uid,
          contentType,
          buffer,
        });
        const configuredBase = process.env.PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, '');
        const protoHeader = req.headers['x-forwarded-proto'];
        const proto = Array.isArray(protoHeader)
          ? protoHeader[0]
          : protoHeader || 'http';
        const hostHeader = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
        const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
        const origin = configuredBase || `${proto}://${host}`;
        const url = `${origin}/media?path=${encodeURIComponent(saved.storagePath)}`;
        sendJson(res, 200, {
          url,
          storagePath: saved.storagePath,
          sizeBytes: saved.sizeBytes,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed';
        if (msg === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { error: 'Payload too large' });
          return;
        }
        if (msg === 'INVALID_JSON') {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        console.error('[MediaUpload] Failed:', err);
        sendJson(res, 500, { error: 'Media upload failed' });
      }
      return;
    }

    if (cleanPath === '/media') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method not allowed' });
        return;
      }
      const mediaPath = parsedUrl.searchParams.get('path')?.trim() || '';
      if (!mediaPath) {
        sendJson(res, 400, { error: 'Missing path parameter.' });
        return;
      }
      try {
        const { readMediaFile } = await import('./media/mediaStore');
        const file = await readMediaFile(mediaPath);
        if (!file) {
          sendJson(res, 404, { error: 'Media not found.' });
          return;
        }
        const total = file.buffer.length;
        const rangeHeader = req.headers.range;
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Content-Type', file.contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');

        if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
          const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-');
          const start = Math.max(0, Number.parseInt(startStr || '0', 10) || 0);
          const end = endStr ? Math.min(total - 1, Number.parseInt(endStr, 10)) : total - 1;
          if (start >= total || end < start) {
            res.statusCode = 416;
            res.setHeader('Content-Range', `bytes */${total}`);
            res.end();
            return;
          }
          const chunk = file.buffer.subarray(start, end + 1);
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(chunk.length));
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          res.end(chunk);
          return;
        }

        res.statusCode = 200;
        res.setHeader('Content-Length', String(total));
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        res.end(file.buffer);
      } catch (err) {
        console.error('[MediaServe] Failed:', err);
        sendJson(res, 500, { error: 'Failed to serve media.' });
      }
      return;
    }

    const triggerName = resolveTriggerName(req.url);
    const target = triggerName ? triggerMap[triggerName] : undefined;

    if (!target) {
      sendJson(res, 404, {
        error: {
          status: 'NOT_FOUND',
          message: `Function '${triggerName || '/'}' not found.`,
        },
      });
      return;
    }

    if (isHttpsTrigger(target)) {
      try {
        const body = req.method === 'POST' ? await readJsonBody(req) : {};
        await dispatchHttpTrigger(target, req, res, body);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Request failed';
        if (msg === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { error: 'Payload too large' });
          return;
        }
        if (msg === 'INVALID_JSON') {
          sendJson(res, 400, { error: 'Invalid JSON body' });
          return;
        }
        console.error(`[HTTP Trigger Error] ${triggerName}:`, err);
        sendJson(res, 500, { error: 'Internal server error' });
      }
      return;
    }

    if (!isCallableTrigger(target)) {
      sendJson(res, 404, {
        error: {
          status: 'NOT_FOUND',
          message: `Endpoint '${triggerName}' is not an HTTP or callable trigger.`,
        },
      });
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, {
        error: {
          status: 'INVALID_ARGUMENT',
          message: 'Callable functions only accept POST requests.',
        },
      });
      return;
    }

    let rawPayload: unknown;
    try {
      rawPayload = await readJsonBody(req);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, {
          error: { status: 'INVALID_ARGUMENT', message: 'Request payload exceeds 16 MB limit.' },
        });
        return;
      }
      sendJson(res, 400, {
        error: { status: 'INVALID_ARGUMENT', message: 'Invalid JSON body.' },
      });
      return;
    }

    const callableBody =
      rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
        ? (rawPayload as Record<string, unknown>)
        : {};
    const data = 'data' in callableBody ? callableBody.data : callableBody;

    let authContext: { uid: string; token: Awaited<ReturnType<typeof auth.verifyIdToken>>; rawToken: string } | undefined;
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const idToken = authHeader.slice('Bearer '.length).trim();
      if (idToken) {
        try {
          const decoded = await auth.verifyIdToken(idToken);
          authContext = {
            uid: decoded.uid,
            token: decoded,
            rawToken: idToken,
          };
        } catch (err) {
          console.warn(`[Auth] Invalid bearer token on ${triggerName}:`, err);
          sendJson(res, 401, {
            error: {
              status: 'UNAUTHENTICATED',
              message: 'Unauthorized',
            },
          });
          return;
        }
      }
    }

    try {
      const result = await target.run({
        data,
        auth: authContext,
        rawRequest: req as never,
        acceptsStreaming: false,
      });
      sendJson(res, 200, { result: result === undefined ? null : result });
    } catch (err) {
      if (isHttpsErrorLike(err)) {
        sendJson(res, err.httpErrorCode.status, { error: err.toJSON() });
        return;
      }
      console.error(`[Callable Error] ${triggerName}:`, err);
      sendJson(res, 500, {
        error: {
          status: 'INTERNAL',
          message: 'Internal',
        },
      });
    }
  });
}

function startBackgroundMaintenance(): void {
  const timer = setInterval(() => {
    void import('./users/verification')
      .then(({ purgeExpiredSelfieVideos }) => purgeExpiredSelfieVideos())
      .catch((err) => {
        console.error('[Maintenance] Failed to purge expired selfie videos:', err);
      });
  }, SELFIE_CLEANUP_INTERVAL_MS);
  timer.unref();
}

if (require.main === module) {
  loadLocalEnvIfPresent();
  const port = Number(process.env.PORT || 5001);
  const server = createStandaloneServer();
  startBackgroundMaintenance();
  server.listen(port, '0.0.0.0', () => {
    console.log(`[Eternal Backend] Listening on http://0.0.0.0:${port}`);
  });
}

import { Binary } from 'mongodb';
import { getMongoDb } from '../config/mongo';

const COLLECTION = 'mediaFiles';
export const MAX_MEDIA_FILE_BYTES = 12 * 1024 * 1024; // 12 MB (fits safely inside 16 MB MongoDB BSON doc)

interface MediaDocument {
  _id: string;
  ownerUid: string;
  contentType: string;
  data: Binary | Buffer;
  sizeBytes: number;
  updatedAt: string;
}

export function isValidUserMediaPath(uid: string, storagePath: string): boolean {
  if (!uid || !storagePath || storagePath.includes('..')) {
    return false;
  }
  return (
    storagePath.startsWith(`users/${uid}/`) ||
    storagePath.startsWith(`verifications/${uid}/`)
  );
}

export async function saveMediaFile(params: {
  storagePath: string;
  ownerUid: string;
  contentType: string;
  buffer: Buffer;
}): Promise<{ storagePath: string; sizeBytes: number; contentType: string }> {
  const { storagePath, ownerUid, contentType, buffer } = params;
  if (!isValidUserMediaPath(ownerUid, storagePath)) {
    throw new Error('Forbidden media storage path.');
  }
  if (buffer.length <= 0 || buffer.length > MAX_MEDIA_FILE_BYTES) {
    throw new Error(`Media file size must be between 1 byte and ${MAX_MEDIA_FILE_BYTES} bytes.`);
  }

  const db = await getMongoDb();
  const safeContentType = contentType.trim() || 'application/octet-stream';
  await db.collection<MediaDocument>(COLLECTION).updateOne(
    { _id: storagePath },
    {
      $set: {
        ownerUid,
        contentType: safeContentType,
        data: new Binary(buffer),
        sizeBytes: buffer.length,
        updatedAt: new Date().toISOString(),
      },
    },
    { upsert: true }
  );

  return {
    storagePath,
    sizeBytes: buffer.length,
    contentType: safeContentType,
  };
}

export async function readMediaFile(
  storagePath: string
): Promise<{ contentType: string; buffer: Buffer; sizeBytes: number } | null> {
  if (!storagePath || storagePath.includes('..')) {
    return null;
  }
  const db = await getMongoDb();
  const doc = await db.collection<MediaDocument>(COLLECTION).findOne({ _id: storagePath });
  if (!doc || !doc.data) {
    return null;
  }

  let buffer: Buffer;
  if (Buffer.isBuffer(doc.data)) {
    buffer = doc.data;
  } else if (doc.data instanceof Binary) {
    buffer = Buffer.from(doc.data.buffer);
  } else {
    const raw = (doc.data as { buffer?: Uint8Array }).buffer;
    buffer = raw ? Buffer.from(raw) : Buffer.alloc(0);
  }

  return {
    contentType: doc.contentType || 'application/octet-stream',
    buffer,
    sizeBytes: buffer.length,
  };
}

export async function deleteMediaFile(storagePath: string): Promise<void> {
  if (!storagePath) return;
  try {
    const db = await getMongoDb();
    await db.collection<MediaDocument>(COLLECTION).deleteOne({ _id: storagePath });
  } catch (err) {
    console.warn('[MediaStore] Mongo delete warning:', storagePath, err);
  }
}

export async function deleteUserMediaFiles(uid: string): Promise<void> {
  if (!uid) return;
  try {
    const db = await getMongoDb();
    await db.collection<MediaDocument>(COLLECTION).deleteMany({ ownerUid: uid });
  } catch (err) {
    console.warn('[MediaStore] Mongo prefix delete warning:', uid, err);
  }
}

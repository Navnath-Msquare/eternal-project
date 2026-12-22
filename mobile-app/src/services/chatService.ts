import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getMobileFirebaseServices } from '../config/firebase';

export interface ChatMessageItem {
  messageId: string;
  matchId: string;
  senderId: string;
  body: string;
  type: string;
  readBy: string[];
  createdAtIso: string | null;
}

export function subscribeToMatchMessages(
  matchId: string,
  onMessages: (messages: ChatMessageItem[]) => void,
  onError: (err: Error) => void
): () => void {
  const services = getMobileFirebaseServices();
  const currentUid = services?.auth.currentUser?.uid;
  if (!services || !currentUid) {
    onMessages([]);
    return () => {};
  }

  const q = query(
    collection(services.db, 'messages'),
    where('participantIds', 'array-contains', currentUid),
    where('matchId', '==', matchId),
    orderBy('createdAt', 'asc'),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ChatMessageItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          messageId: docSnap.id,
          matchId: String(d.matchId ?? matchId),
          senderId: String(d.senderId ?? ''),
          body: String(d.body ?? ''),
          type: String(d.type ?? 'text'),
          readBy: Array.isArray(d.readBy) ? (d.readBy as string[]) : [],
          createdAtIso: d.createdAt?.toDate?.()?.toISOString?.() ?? null,
        };
      });
      onMessages(items);
    },
    (error) => onError(error)
  );
}

export async function sendChatMessage(matchId: string, body: string): Promise<{ messageId: string }> {
  const services = getMobileFirebaseServices();
  if (!services) {
    throw new Error('Firebase is not configured.');
  }

  const callable = httpsCallable<{ matchId: string; body: string }, { messageId: string }>(
    services.functions,
    'sendMessage'
  );
  const res = await callable({ matchId, body });
  return res.data;
}

export async function markChatMessagesRead(matchId: string): Promise<void> {
  const services = getMobileFirebaseServices();
  if (!services) return;
  const callable = httpsCallable<{ matchId: string }, unknown>(
    services.functions,
    'markMessagesRead'
  );
  await callable({ matchId });
}

export async function updateTypingIndicator(matchId: string, isTyping: boolean): Promise<void> {
  const services = getMobileFirebaseServices();
  if (!services) return;
  const callable = httpsCallable<{ matchId: string; isTyping: boolean }, unknown>(
    services.functions,
    'setTypingStatus'
  );
  await callable({ matchId, isTyping });
}

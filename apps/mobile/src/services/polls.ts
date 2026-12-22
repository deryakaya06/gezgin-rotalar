import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { COLLECTIONS, type TripPoll, type WithId } from '@repo/shared';

import { db } from '@/firebase';

const polls = (tripId: string) => collection(db, COLLECTIONS.plannedTrips, tripId, 'polls');
const pollRef = (tripId: string, pollId: string) => doc(polls(tripId), pollId);
const voteRef = (tripId: string, pollId: string, uid: string) => doc(polls(tripId), pollId, 'votes', uid);

export function subscribePolls(
  tripId: string,
  onData: (items: WithId<TripPoll>[]) => void,
  onError: (error: Error) => void
) {
  return onSnapshot(
    query(polls(tripId), orderBy('createdAt', 'desc')),
    (snapshot) => onData(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as TripPoll) }))),
    onError
  );
}

/** Kullanıcının bir ankette seçtiği şık; oy vermediyse null. */
export function subscribeMyVote(
  tripId: string,
  pollId: string,
  uid: string,
  onData: (option: number | null) => void,
  onError: (error: Error) => void
) {
  return onSnapshot(
    voteRef(tripId, pollId, uid),
    (snap) => onData(snap.exists() ? (snap.get('option') as number) : null),
    onError
  );
}

export function createPoll(tripId: string, uid: string, question: string, options: string[]) {
  return setDoc(doc(polls(tripId)), {
    question,
    options,
    counts: options.map(() => 0),
    createdBy: uid,
    createdAt: serverTimestamp(),
  });
}

export function deletePoll(tripId: string, pollId: string) {
  return deleteDoc(pollRef(tripId, pollId));
}

/**
 * Oy kaydını ekler ya da siler ve sayacı aynı transaction'da günceller. Sayılar dizi olduğu
 * için güncel değer transaction içinde okunur; aynı anda oy verenler birbirini ezmez.
 */
function changeVote(tripId: string, pollId: string, uid: string, option: number, add: boolean) {
  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(pollRef(tripId, pollId));
    if (!snap.exists()) throw new Error('Anket kaldırılmış.');
    const counts = [...(snap.get('counts') as number[])];
    counts[option] = (counts[option] ?? 0) + (add ? 1 : -1);
    if (add) transaction.set(voteRef(tripId, pollId, uid), { option, createdAt: serverTimestamp() });
    else transaction.delete(voteRef(tripId, pollId, uid));
    transaction.update(pollRef(tripId, pollId), { counts });
  });
}

/**
 * Oy ver: aynı şıkka tekrar dokunmak oyu geri alır; başka şıkka dokunmak oyu taşır
 * (önce eski oy silinir, sonra yenisi yazılır — kurallar ikisini ayrı işlem ister).
 */
export async function toggleVote(
  tripId: string,
  pollId: string,
  uid: string,
  current: number | null,
  option: number
) {
  if (current !== null) await changeVote(tripId, pollId, uid, current, false);
  if (current === option) return;
  try {
    await changeVote(tripId, pollId, uid, option, true);
  } catch (error) {
    // Taşımanın ikinci adımı başarısız olduysa eski oy geri yazılır; oy kaybolmaz.
    if (current !== null) {
      await changeVote(tripId, pollId, uid, current, true).catch((e: Error) =>
        console.log('Eski oy geri yazılamadı:', e.message)
      );
    }
    throw error;
  }
}

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from 'firebase/firestore';
import { COLLECTIONS, type TripMessage, type WithId } from '@repo/shared';

import { db } from '@/firebase';

/** Sohbette gösterilen en fazla mesaj (son mesajlar). */
const MESSAGE_LIMIT = 200;

const messages = (tripId: string) => collection(db, COLLECTIONS.plannedTrips, tripId, 'messages');

/** Gezi sohbetinin son mesajları, eskiden yeniye. */
export function subscribeTripMessages(
  tripId: string,
  onData: (items: WithId<TripMessage>[]) => void,
  onError: (error: Error) => void
) {
  return onSnapshot(
    query(messages(tripId), orderBy('createdAt', 'asc'), limitToLast(MESSAGE_LIMIT)),
    (snapshot) => onData(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as TripMessage) }))),
    onError
  );
}

export function sendTripMessage(tripId: string, uid: string, userName: string, text: string) {
  return addDoc(messages(tripId), { userId: uid, userName, text, createdAt: serverTimestamp() });
}

export function deleteTripMessage(tripId: string, messageId: string) {
  return deleteDoc(doc(messages(tripId), messageId));
}

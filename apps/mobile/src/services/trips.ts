import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { COLLECTIONS, type PlannedTrip, type WithId } from '@repo/shared';

import { db } from '@/firebase';
import { notificationRef, notificationData } from '@/services/notifications';

/**
 * Planı ve davet bildirimlerini tek batch'te yazar. firestore.rules davet edilenlerin
 * sahibin takip ettiği kişiler olduğunu ve bildirimlerin yalnızca bu planın davetlilerine
 * gittiğini doğrular.
 */
export function createPlannedTrip(
  uid: string,
  actorName: string,
  trip: Pick<PlannedTrip, 'title' | 'date' | 'locationIds' | 'locationNames' | 'note'>,
  invitedIds: string[] = []
) {
  const tripRef = doc(collection(db, COLLECTIONS.plannedTrips));
  const batch = writeBatch(db);
  batch.set(tripRef, {
    ...trip,
    userId: uid,
    invitedIds,
    memberIds: [],
    createdAt: serverTimestamp(),
  });
  for (const invitedId of invitedIds) {
    batch.set(
      notificationRef(invitedId, `trip_${tripRef.id}`),
      notificationData(uid, actorName, 'trip_invite', tripRef.id, trip.title)
    );
  }
  return batch.commit();
}

/** Daveti kabul eder (katılanlara geçer, sahibine bildirim gider) ya da reddeder. */
export function respondToTripInvite(
  uid: string,
  actorName: string,
  trip: WithId<PlannedTrip>,
  accept: boolean
) {
  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTIONS.plannedTrips, trip.id), {
    invitedIds: arrayRemove(uid),
    ...(accept ? { memberIds: arrayUnion(uid) } : {}),
  });
  if (accept) {
    batch.set(
      notificationRef(trip.userId, `tripjoin_${trip.id}_${uid}`),
      notificationData(uid, actorName, 'trip_joined', trip.id, trip.title)
    );
  }
  return batch.commit();
}

/** Katılınan plandan ayrılır. */
export function leaveTrip(uid: string, tripId: string) {
  return updateDoc(doc(db, COLLECTIONS.plannedTrips, tripId), { memberIds: arrayRemove(uid) });
}

export function deletePlannedTrip(id: string) {
  return deleteDoc(doc(db, COLLECTIONS.plannedTrips, id));
}

export type TripLists = {
  /** Kullanıcının oluşturduğu planlar. */
  own: WithId<PlannedTrip>[];
  /** Daveti kabul ederek katıldığı planlar. */
  joined: WithId<PlannedTrip>[];
  /** Yanıt bekleyen davetler. */
  invites: WithId<PlannedTrip>[];
};

/**
 * Kullanıcının kendi planlarını, katıldıklarını ve bekleyen davetlerini canlı dinler.
 * Üç sorgu da gelene (ya da hata verene) kadar onData çağrılmaz.
 */
export function subscribePlannedTrips(
  uid: string,
  onData: (lists: TripLists) => void,
  onError: (error: Error) => void
) {
  const trips = collection(db, COLLECTIONS.plannedTrips);
  const state: Partial<TripLists> = {};
  const emit = () => {
    if (state.own && state.joined && state.invites) {
      onData({ own: state.own, joined: state.joined, invites: state.invites });
    }
  };
  const listen = (key: keyof TripLists, field: string, op: '==' | 'array-contains') =>
    onSnapshot(
      query(trips, where(field, op, uid)),
      (snapshot) => {
        state[key] = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as PlannedTrip) }));
        emit();
      },
      (error) => {
        // Bir sorgu başarısız olsa da diğer listeler (ör. kendi planların) gösterilsin.
        state[key] ??= [];
        emit();
        onError(error);
      }
    );
  const unsubscribers = [
    listen('own', 'userId', '=='),
    listen('joined', 'memberIds', 'array-contains'),
    listen('invites', 'invitedIds', 'array-contains'),
  ];
  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { COLLECTIONS, type CheckInVisibility } from '@repo/shared';

import { db } from '@/firebase';

/**
 * Yakın Arkadaşlar (Instagram'daki gibi): kişinin seçtiği, takip ettiği kişiler.
 *
 *  - users/{uid}/close_friends/{friendId}: liste; yalnızca sahibi görür.
 *  - Gizli (visibility: 'close') check-in'ler listedekilere açıktır. Sorgular gizli kayıtları
 *    döndürmediği için check-in sahibi, check-in'den sonra listedeki herkesin
 *    users/{friendId}/close_feed/{checkInId} kutusuna bir kayıt yazar; arkadaşın uygulaması
 *    kutusunu okuyup check-in'leri tek tek çeker (kurallar her okumada listeyi yeniden denetler).
 *  - Her check-in'de listedekilere "X mekanında check-in yaptı" bildirimi gider.
 */

const closeFriends = (uid: string) => collection(db, COLLECTIONS.users, uid, 'close_friends');

/** Listedeki kişilerin id'leri (canlı). */
export function subscribeCloseFriends(
  uid: string,
  onData: (ids: string[]) => void,
  onError?: (error: Error) => void
) {
  return onSnapshot(closeFriends(uid), (snap) => onData(snap.docs.map((d) => d.id)), onError);
}

export async function fetchCloseFriendIds(uid: string) {
  return (await getDocs(closeFriends(uid))).docs.map((d) => d.id);
}

export function addCloseFriend(uid: string, friendId: string) {
  return setDoc(doc(closeFriends(uid), friendId), { createdAt: serverTimestamp() });
}

export function removeCloseFriend(uid: string, friendId: string) {
  return deleteDoc(doc(closeFriends(uid), friendId));
}

/**
 * Kurallar her kayıt için check-in'i ve listeyi okur; bir batch'teki okuma sınırını aşmamak
 * için yazımlar küçük gruplar halinde gönderilir.
 */
const FAN_OUT_CHUNK = 8;

/**
 * Check-in'i Yakın Arkadaşlar'a duyurur: herkese bildirim, gizli check-in ise ayrıca kutularına
 * kayıt. Check-in kaydedildikten sonra çağrılır; hata check-in'i geri almaz.
 */
export async function shareWithCloseFriends(
  uid: string,
  actorName: string,
  checkIn: { id: string; locationName: string; visibility: CheckInVisibility }
) {
  const friendIds = await fetchCloseFriendIds(uid);
  for (let i = 0; i < friendIds.length; i += FAN_OUT_CHUNK) {
    const batch = writeBatch(db);
    for (const friendId of friendIds.slice(i, i + FAN_OUT_CHUNK)) {
      batch.set(doc(db, COLLECTIONS.users, friendId, 'notifications', `close_${checkIn.id}`), {
        type: 'close_checkin',
        actorId: uid,
        actorName,
        targetId: checkIn.id,
        targetName: checkIn.locationName,
        read: false,
        createdAt: serverTimestamp(),
      });
      if (checkIn.visibility === 'close') {
        batch.set(doc(db, COLLECTIONS.users, friendId, 'close_feed', checkIn.id), {
          ownerId: uid,
          createdAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  }
  return friendIds.length;
}

/**
 * Bana açılmış gizli check-in'ler (en yeni önce). ownerId verilirse yalnızca o kişininkiler.
 * Silinmiş ya da artık göremediğim (listeden çıkarıldığım) check-in'ler atlanır.
 */
export async function fetchCloseCheckIns(
  uid: string,
  { size, ownerId, since }: { size: number; ownerId?: string; since?: Date | null }
): Promise<QueryDocumentSnapshot[]> {
  const box = collection(db, COLLECTIONS.users, uid, 'close_feed');
  const snapshot = await getDocs(
    query(
      box,
      ...(ownerId ? [where('ownerId', '==', ownerId)] : []),
      ...(since ? [where('createdAt', '>=', since)] : []),
      orderBy('createdAt', 'desc'),
      limit(size)
    )
  );
  const results = await Promise.all(
    snapshot.docs.map(async (entry) => {
      try {
        const checkIn = await getDoc(doc(db, COLLECTIONS.checkIns, entry.id));
        return checkIn.exists() ? checkIn : null;
      } catch {
        // Listeden çıkarıldım: kural okumayı reddeder.
        return null;
      }
    })
  );
  return results.filter((d): d is QueryDocumentSnapshot => d !== null);
}

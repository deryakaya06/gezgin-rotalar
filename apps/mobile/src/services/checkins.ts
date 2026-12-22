import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  COLLECTIONS,
  DUPLICATE_CHECKIN_WINDOW_HOURS,
  POINTS_PER_CHECKIN,
  type CheckIn,
  type CheckInVisibility,
  type Interaction,
  type Visit,
  type WithId,
} from '@repo/shared';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { db } from '@/firebase';
import { shareWithCloseFriends } from '@/services/close-friends';

export type NewCheckIn = {
  uid: string;
  /** Paylaşanın görünen adı (etiket ve Yakın Arkadaşlar bildirimlerinde). */
  actorName: string;
  location: { id: string; name: string };
  note: string;
  photoUrl?: string;
  /** Etiketlenen kişiler; her birine aynı batch'te bildirim gider. */
  taggedIds?: string[];
  /** close: yalnızca Yakın Arkadaşlar görür (gizlilik modu). */
  visibility?: CheckInVisibility;
  /** Cloudinary'ye yüklenmiş sesli not. */
  voiceNote?: { url: string; seconds: number };
};

/**
 * Check-in'i, kullanıcının puan/ziyaret sayacını ve (puan verildiyse) mekanın
 * visits kaydını tek batch'te yazar. firestore.rules bu üçünün tutarlı olduğunu
 * ve 24 saat kuralını doğrular. Kazanılan puanı döndürür.
 */
export async function createCheckIn({
  uid,
  actorName,
  location,
  note,
  photoUrl,
  taggedIds = [],
  visibility = 'public',
  voiceNote,
}: NewCheckIn) {
  const visitRef = doc(db, COLLECTIONS.users, uid, 'visits', location.id);
  const visit = await getDoc(visitRef);
  const lastAwardedAt = visit.exists() ? (visit.data() as Visit).lastAwardedAt.toDate() : null;
  const windowMs = DUPLICATE_CHECKIN_WINDOW_HOURS * 60 * 60 * 1000;
  const points =
    !lastAwardedAt || Date.now() - lastAwardedAt.getTime() >= windowMs ? POINTS_PER_CHECKIN : 0;

  const checkInRef = doc(collection(db, COLLECTIONS.checkIns));

  function buildBatch(points: number) {
    const batch = writeBatch(db);
    batch.set(checkInRef, {
      userId: uid,
      locationId: location.id,
      locationName: location.name,
      note,
      points,
      visibility,
      createdAt: serverTimestamp(),
      ...(photoUrl ? { photoUrl } : {}),
      ...(voiceNote ? { voiceNoteUrl: voiceNote.url, voiceNoteSeconds: voiceNote.seconds } : {}),
      ...(taggedIds.length ? { taggedUserIds: taggedIds } : {}),
    });
    batch.update(doc(db, COLLECTIONS.users, uid), {
      totalPoints: increment(points),
      visitCount: increment(1),
      lastCheckInId: checkInRef.id,
    });
    if (points > 0) {
      batch.set(visitRef, { lastAwardedAt: serverTimestamp(), checkInId: checkInRef.id });
    }
    for (const taggedId of taggedIds) {
      batch.set(doc(db, COLLECTIONS.users, taggedId, 'notifications', `tag_${checkInRef.id}`), {
        type: 'tag',
        actorId: uid,
        actorName,
        targetId: checkInRef.id,
        targetName: location.name,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    return batch;
  }

  let awarded = points;
  try {
    await buildBatch(points).commit();
  } catch (error) {
    // Puan cihaz saatine göre hesaplanır, kural ise sunucu saatine bakar. Saati ileri olan
    // cihazda 24 saat dolmamışken puan istenir ve batch reddedilir; check-in kaybolmasın
    // diye puansız olarak bir kez daha gönderilir.
    if (points > 0 && (error as { code?: string }).code === 'permission-denied') {
      await buildBatch(0).commit();
      awarded = 0;
    } else {
      throw error;
    }
  }

  // Yakın Arkadaşlar'a bildirim (ve gizliyse kutularına kayıt). Check-in'i bekletmez.
  shareWithCloseFriends(uid, actorName, { id: checkInRef.id, locationName: location.name, visibility }).catch(
    (error: Error) => console.log("Yakın Arkadaşlar'a duyurulamadı:", error.message)
  );
  return { points: awarded, checkInId: checkInRef.id };
}

/**
 * Kendi check-in'ini siler; aynı batch'te kazanılan puan ve ziyaret geri alınır.
 * firestore.rules miktarların doğruluğunu denetler. visits kaydı silinmez; böylece
 * silip tekrar check-in yapmak 24 saat içinde yeniden puan getirmez.
 */
export function deleteCheckIn(uid: string, checkIn: { id: string; points?: number }) {
  const batch = writeBatch(db);
  batch.delete(doc(db, COLLECTIONS.checkIns, checkIn.id));
  batch.update(doc(db, COLLECTIONS.users, uid), {
    totalPoints: increment(-(checkIn.points ?? 0)),
    visitCount: increment(-1),
    lastDeletedCheckInId: checkIn.id,
  });
  return batch.commit();
}

/** Başka bir kullanıcının verilen gündeki ("2026-11-23", cihaz saatine göre) herkese açık check-in'leri. */
export async function fetchDayCheckIns(uid: string, day: string): Promise<WithId<CheckIn>[]> {
  const [year, month, date] = day.split('-').map(Number);
  const snapshot = await getDocs(
    query(
      collection(db, COLLECTIONS.checkIns),
      where('userId', '==', uid),
      where('visibility', '==', 'public'),
      where('createdAt', '>=', new Date(year, month - 1, date)),
      where('createdAt', '<', new Date(year, month - 1, date + 1)),
      orderBy('createdAt', 'desc')
    )
  );
  return snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as CheckIn) }));
}

/** Öneri motorunun eğitim verisi: herkese açık son check-in'ler (yalnızca kim, nereye, ne zaman). */
export async function fetchRecentInteractions(count: number): Promise<Interaction[]> {
  const snapshot = await getDocs(
    query(
      collection(db, COLLECTIONS.checkIns),
      where('visibility', '==', 'public'),
      orderBy('createdAt', 'desc'),
      limit(count)
    )
  );
  return snapshot.docs.map((d) => {
    const data = d.data() as CheckIn;
    return {
      userId: data.userId,
      locationId: data.locationId,
      time: data.createdAt?.toDate?.().getTime() ?? Date.now(),
    };
  });
}

/**
 * Gizlilik modundan önceki kendi check-in'lerine visibility: 'public' ekler. Sorgular yalnızca bu
 * alanı olanları döndürdüğü için eski paylaşımlar ancak böyle akışta ve profilde görünür.
 * Kurallar yalnızca alanı olmayan kayda ve yalnızca 'public' değeriyle izin verir.
 * Taşınan kayıt sayısını döndürür.
 */
export async function migrateLegacyVisibility(uid: string) {
  const snapshot = await getDocs(query(collection(db, COLLECTIONS.checkIns), where('userId', '==', uid)));
  const legacy = snapshot.docs.filter((d) => d.get('visibility') === undefined);
  for (let i = 0; i < legacy.length; i += 400) {
    const batch = writeBatch(db);
    for (const d of legacy.slice(i, i + 400)) batch.update(d.ref, { visibility: 'public' });
    await batch.commit();
  }
  return legacy.length;
}

const MIGRATED_KEY = 'visibility-migrated-v1:';

/** migrateLegacyVisibility'yi bu cihazda kullanıcı başına bir kez çalıştırır. */
export async function migrateLegacyVisibilityOnce(uid: string) {
  if (await AsyncStorage.getItem(MIGRATED_KEY + uid)) return;
  await migrateLegacyVisibility(uid);
  await AsyncStorage.setItem(MIGRATED_KEY + uid, '1');
}

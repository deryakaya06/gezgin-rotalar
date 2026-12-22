import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BADGE_BONUS_POINTS,
  BADGES,
  COLLECTIONS,
  evaluateBadge,
  type BadgeDefinition,
  type BadgeId,
  type BadgeInputs,
  type CheckIn,
  type FirestoreTimestamp,
  type UserProfile,
} from '@repo/shared';

import { db } from '@/firebase';
import { fetchLocations } from '@/services/locations';

/** Rozet hesaplamasında bakılan en fazla check-in sayısı. */
const CHECK_IN_WINDOW = 300;

export type EarnedBadges = ReadonlyMap<BadgeId, Date | null>;

/** Kullanıcının kazandığı rozetler (id → kazanma zamanı); herkes okuyabilir. */
export function subscribeBadges(
  uid: string,
  onData: (earned: EarnedBadges) => void,
  onError: (error: Error) => void
) {
  return onSnapshot(
    collection(db, COLLECTIONS.users, uid, 'badges'),
    (snapshot) =>
      onData(
        new Map(
          snapshot.docs.map((d) => [
            d.id as BadgeId,
            (d.get('earnedAt') as FirestoreTimestamp | null)?.toDate?.() ?? null,
          ])
        )
      ),
    onError
  );
}

/**
 * Profil her açıldığında rozet girdileri (300 check-in, ziyaretler, takipler, planlar) baştan
 * okunmasın diye kısa süre saklanır. Check-in'den sonra force ile yenilenir.
 */
const INPUTS_CACHE_MS = 2 * 60 * 1000;
let inputsCache: { uid: string; at: number; promise: Promise<BadgeInputs> } | null = null;
/** Kuralların reddettiği rozetler bu oturumda yeniden denenmez (veri değişmeden sonuç aynı). */
const rejectedBadges = new Set<string>();

/** Rozetleri hesaplamak için gereken her şey (yalnızca kullanıcının kendisi için okunabilir). */
export function fetchBadgeInputs(uid: string, { force = false }: { force?: boolean } = {}): Promise<BadgeInputs> {
  if (!force && inputsCache?.uid === uid && Date.now() - inputsCache.at < INPUTS_CACHE_MS) {
    return inputsCache.promise;
  }
  if (force) rejectedBadges.clear();
  const promise = loadBadgeInputs(uid);
  const entry = { uid, at: Date.now(), promise };
  inputsCache = entry;
  promise.catch(() => {
    if (inputsCache === entry) inputsCache = null;
  });
  return promise;
}

async function loadBadgeInputs(uid: string): Promise<BadgeInputs> {
  const [userSnap, checkIns, visits, following, joined, locations] = await Promise.all([
    getDoc(doc(db, COLLECTIONS.users, uid)),
    getDocs(
      query(
        collection(db, COLLECTIONS.checkIns),
        where('userId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(CHECK_IN_WINDOW)
      )
    ),
    getDocs(collection(db, COLLECTIONS.users, uid, 'visits')),
    getDocs(collection(db, COLLECTIONS.users, uid, 'following')),
    getDocs(query(collection(db, COLLECTIONS.plannedTrips), where('memberIds', 'array-contains', uid))),
    fetchLocations(),
  ]);
  const profile = userSnap.data() as Partial<UserProfile> | undefined;
  return {
    visitCount: profile?.visitCount ?? 0,
    totalPoints: profile?.totalPoints ?? 0,
    visitedLocationIds: visits.docs.map((d) => d.id),
    checkIns: checkIns.docs.flatMap((d) => {
      const data = d.data() as CheckIn;
      const time = data.createdAt?.toDate?.().getTime();
      return time ? [{ id: d.id, locationId: data.locationId, time }] : [];
    }),
    locations: new Map(locations.map((l) => [l.id, l])),
    followingIds: following.docs.map((d) => d.id),
    joinedTripIds: joined.docs.map((d) => d.id),
  };
}

/**
 * Hak edilip henüz yazılmamış rozetleri kanıtlarıyla yazar. Kurallar kanıtı reddederse
 * (ör. veri değişti) o rozet atlanır. Yeni kazanılanları döndürür.
 */
export async function claimNewBadges(
  uid: string,
  earned: EarnedBadges,
  inputs?: BadgeInputs
): Promise<BadgeDefinition[]> {
  const data = inputs ?? (await fetchBadgeInputs(uid));
  const candidates = BADGES.flatMap((badge) => {
    if (earned.has(badge.id) || rejectedBadges.has(`${uid}|${badge.id}`)) return [];
    const { evidence } = evaluateBadge(badge.id, data);
    return evidence ? [{ badge, evidence }] : [];
  });
  // Her rozet, profildeki bonus puanla aynı batch'te yazılır. Aynı profil belgesini
  // güncelledikleri için sırayla gönderilir.
  const won: BadgeDefinition[] = [];
  for (const { badge, evidence } of candidates) {
    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.users, uid, 'badges', badge.id), { evidence, earnedAt: serverTimestamp() });
    batch.update(doc(db, COLLECTIONS.users, uid), {
      totalPoints: increment(BADGE_BONUS_POINTS),
      lastBadgeId: badge.id,
    });
    try {
      await batch.commit();
      won.push(badge);
    } catch (error) {
      rejectedBadges.add(`${uid}|${badge.id}`);
      console.log(`Rozet yazılamadı (${badge.id}):`, (error as Error).message);
    }
  }
  return won;
}

/** Kazanılmış rozetleri okuyup yenilerini yazar (ör. check-in'den sonra). */
export async function checkForNewBadges(uid: string) {
  const snapshot = await getDocs(collection(db, COLLECTIONS.users, uid, 'badges'));
  // Yeni check-in'den sonra çağrılır: girdiler kesin güncel olmalı.
  const inputs = await fetchBadgeInputs(uid, { force: true });
  return claimNewBadges(uid, new Map(snapshot.docs.map((d) => [d.id as BadgeId, null])), inputs);
}

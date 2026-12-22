import {
  collection,
  deleteField,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  COLLECTIONS,
  POINTS_PER_CHECKIN,
  searchKey,
  type AccountType,
  type UserProfile,
  type WithId,
} from '@repo/shared';

import { db } from '@/firebase';

/** Profil oluşturulamadıysa e-postadan kurallara uyan (2–40 karakter) bir görünen ad. */
export function fallbackDisplayName(email: string | null) {
  const base = (email?.split('@')[0] ?? '').replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 40);
  return base.length >= 2 ? base : 'Gezgin';
}

export function createUserProfile(
  uid: string,
  data: { displayName: string; accountType: AccountType }
) {
  return setDoc(doc(db, COLLECTIONS.users, uid), {
    displayName: data.displayName,
    accountType: data.accountType,
    searchName: searchKey(data.displayName),
    totalPoints: 0,
    visitCount: 0,
    createdAt: serverTimestamp(),
  });
}

/**
 * Eski şemadaki (points, email) bir profili yeni şemaya taşır. firestore.rules bu
 * güncellemeye yalnızca bir kez ve totalPoints eski points değerine eşitse izin verir.
 * Eski takiplerin eksik followers kayıtları da tamamlanır.
 */
export async function migrateLegacyProfile(
  uid: string,
  email: string | null,
  legacy: Record<string, any>
) {
  const legacyPoints: number = legacy.points ?? 0;
  const displayName: string = legacy.displayName ?? email?.split('@')[0] ?? 'Gezgin';
  const batch = writeBatch(db);

  batch.update(doc(db, COLLECTIONS.users, uid), {
    displayName,
    searchName: searchKey(displayName),
    accountType: legacy.accountType === 'couple' ? 'couple' : 'friends',
    totalPoints: legacyPoints,
    visitCount: Math.floor(legacyPoints / POINTS_PER_CHECKIN),
    points: deleteField(),
    email: deleteField(),
  });

  const following = await getDocs(collection(db, COLLECTIONS.users, uid, 'following'));
  for (const f of following.docs) {
    const target = await getDoc(doc(db, COLLECTIONS.users, f.id));
    // Zaten var olan kayda set güncelleme sayılır ve kural reddeder; yalnızca eksikler yazılır.
    const mirror = await getDoc(doc(db, COLLECTIONS.users, f.id, 'followers', uid));
    if (target.exists() && !mirror.exists()) {
      batch.set(doc(db, COLLECTIONS.users, f.id, 'followers', uid), {
        createdAt: serverTimestamp(),
      });
    }
  }

  await batch.commit();
}

/** Arama alanı eksik ya da adla uyuşmuyorsa düzeltir (giriş yapan kullanıcı kendisi için). */
export function syncSearchName(uid: string, profile: UserProfile) {
  const expected = searchKey(profile.displayName);
  if (profile.searchName === expected) return null;
  return updateDoc(doc(db, COLLECTIONS.users, uid), { searchName: expected });
}

/** Ayarlar'dan görünen adı ve hesap türünü değiştirir; arama alanı adla birlikte güncellenir. */
export function updateUserProfile(
  uid: string,
  data: { displayName: string; accountType: AccountType }
) {
  return updateDoc(doc(db, COLLECTIONS.users, uid), {
    ...data,
    searchName: searchKey(data.displayName),
  });
}

/** Firestore 'in' sorgusu en fazla 30 değer alır. */
const IN_LIMIT = 30;
/** Ad ve fotoğraf sık değişmez; akış, takip listeleri ve etiketler aynı profilleri paylaşır. */
const PROFILE_CACHE_MS = 2 * 60 * 1000;
const profileCache = new Map<string, { at: number; profile: WithId<UserProfile> | null }>();

/**
 * Verilen id'lerdeki kullanıcıların profilleri, verilen sırayla; silinmiş olanlar atlanır.
 * Her profili ayrı okumak yerine 30'arlı toplu sorgu yapılır ve kısa süre önbellekte tutulur.
 */
export async function fetchUsers(ids: string[]): Promise<WithId<UserProfile>[]> {
  const now = Date.now();
  const unique = [...new Set(ids)];
  const missing = unique.filter((id) => {
    const hit = profileCache.get(id);
    return !hit || now - hit.at >= PROFILE_CACHE_MS;
  });
  for (let i = 0; i < missing.length; i += IN_LIMIT) {
    const chunk = missing.slice(i, i + IN_LIMIT);
    const snapshot = await getDocs(query(collection(db, COLLECTIONS.users), where(documentId(), 'in', chunk)));
    const found = new Map(snapshot.docs.map((d) => [d.id, { id: d.id, ...(d.data() as UserProfile) }]));
    for (const id of chunk) profileCache.set(id, { at: now, profile: found.get(id) ?? null });
  }
  return unique.flatMap((id) => {
    const profile = profileCache.get(id)?.profile;
    return profile ? [profile] : [];
  });
}

/** Görünen adı aranan metinle başlayan kullanıcılar (en fazla 20). */
export async function searchUsers(text: string): Promise<WithId<UserProfile>[]> {
  const q = searchKey(text);
  if (!q) return [];
  const snapshot = await getDocs(
    query(
      collection(db, COLLECTIONS.users),
      where('searchName', '>=', q),
      where('searchName', '<=', q + '\uf8ff'),
      orderBy('searchName'),
      limit(20)
    )
  );
  return snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as UserProfile) }));
}

/** users/{uid}/followers veya following listesindeki kullanıcıların profilleri (en fazla 100). */
export async function fetchFollowList(
  uid: string,
  type: 'followers' | 'following'
): Promise<WithId<UserProfile>[]> {
  const snapshot = await getDocs(
    query(collection(db, COLLECTIONS.users, uid, type), orderBy('createdAt', 'desc'), limit(100))
  );
  return fetchUsers(snapshot.docs.map((d) => d.id));
}

/** Profil fotoğrafını ayarlar; null verilirse kaldırır (hesap türü emojisine döner). */
export function setProfilePhoto(uid: string, photoUrl: string | null) {
  return updateDoc(doc(db, COLLECTIONS.users, uid), {
    photoUrl: photoUrl ?? deleteField(),
  });
}

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { COLLECTIONS, type CheckIn, type UserProfile } from '@repo/shared';

import { db } from '@/firebase';
import { fetchCloseCheckIns } from '@/services/close-friends';
import { fetchUsers } from '@/services/users';

/** Akışta gösterilen check-in: paylaşanın bilgileriyle birlikte. */
export type FeedItem = CheckIn & {
  id: string;
  displayName: string;
  accountType: UserProfile['accountType'];
  authorPhotoUrl?: string;
  taggedNames: string[];
};

export type FeedMode = 'kesfet' | 'takip';

const createdMillis = (d: QueryDocumentSnapshot) => d.get('createdAt')?.toMillis?.() ?? 0;

/** Firestore 'in' sorgusu en fazla 30 değer kabul eder. */
const IN_QUERY_LIMIT = 30;

/**
 * Keşfet: herkesin son herkese açık check-in'leri. Takip: yalnızca verilen kişilerinkiler.
 * since verilirse yalnızca o andan sonrakiler gelir. Gizli check-in'ler sorgularda hiç
 * dönmez (firestore.rules); onları fetchFeed Yakın Arkadaşlar kutusundan ekler.
 */
async function fetchCheckInDocs(
  mode: FeedMode,
  userIds: string[],
  { size, since }: { size: number; since: Date | null }
) {
  const checkIns = collection(db, COLLECTIONS.checkIns);
  const range: QueryConstraint[] = [
    where('visibility', '==', 'public'),
    ...(since ? [where('createdAt', '>=', since)] : []),
  ];
  if (mode === 'kesfet') {
    const snapshot = await getDocs(query(checkIns, ...range, orderBy('createdAt', 'desc'), limit(size)));
    return snapshot.docs;
  }

  const chunks: string[][] = [];
  for (let i = 0; i < userIds.length; i += IN_QUERY_LIMIT) {
    chunks.push(userIds.slice(i, i + IN_QUERY_LIMIT));
  }
  const snapshots = await Promise.all(
    chunks.map((ids) =>
      getDocs(query(checkIns, where('userId', 'in', ids), ...range, orderBy('createdAt', 'desc'), limit(size)))
    )
  );
  return snapshots
    .flatMap((s) => s.docs)
    .sort((a, b) => createdMillis(b) - createdMillis(a))
    .slice(0, size);
}

/** Check-in'lere paylaşanların ve etiketlenenlerin adlarını ekler. */
async function withAuthors(docs: QueryDocumentSnapshot[]): Promise<FeedItem[]> {
  const rawItems = docs.map((d) => ({ id: d.id, ...(d.data() as CheckIn) }));
  const uniqueUserIds = Array.from(
    new Set(rawItems.flatMap((item) => [item.userId, ...(item.taggedUserIds ?? [])]))
  );
  // Toplu ve önbellekli okuma: her sekme dönüşünde yazar başına ayrı okuma yapılmaz.
  const userMap: Record<string, Partial<UserProfile> | undefined> = Object.fromEntries(
    (await fetchUsers(uniqueUserIds)).map((profile) => [profile.id, profile])
  );

  return rawItems.map((item) => ({
    ...item,
    displayName: userMap[item.userId]?.displayName ?? 'Bir Gezgin',
    accountType: userMap[item.userId]?.accountType ?? 'friends',
    authorPhotoUrl: userMap[item.userId]?.photoUrl,
    taggedNames: (item.taggedUserIds ?? []).flatMap((id) => userMap[id]?.displayName ?? []),
  }));
}

/**
 * Akış: herkese açık check-in'ler ve izleyicinin Yakın Arkadaşlar listesinde olduğu kişilerin
 * gizli check-in'leri, en yeni önce. Takip modunda gizliler de yalnızca verilen kişilerden gelir.
 */
export async function fetchFeed(
  viewerUid: string,
  mode: FeedMode,
  userIds: string[],
  options: { size: number; since: Date | null }
): Promise<FeedItem[]> {
  const onlyOwner = mode === 'takip' && userIds.length === 1 ? userIds[0] : undefined;
  const [publicDocs, closeDocs] = await Promise.all([
    fetchCheckInDocs(mode, userIds, options),
    // Kutu okunamazsa akış yine herkese açıklarla gösterilir.
    fetchCloseCheckIns(viewerUid, { size: options.size, ownerId: onlyOwner, since: options.since }).catch(
      (error: Error) => {
        console.log('Gizli paylaşımlar alınamadı:', error.message);
        return [];
      }
    ),
  ]);
  const allowed = mode === 'takip' ? new Set(userIds) : null;
  const seen = new Set<string>();
  const merged = [...publicDocs, ...closeDocs.filter((d) => !allowed || allowed.has(d.get('userId')))]
    .filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)))
    .sort((a, b) => createdMillis(b) - createdMillis(a))
    .slice(0, options.size);
  return withAuthors(merged);
}

/** Tek bir paylaşım (detay ekranı); silinmişse null. */
export async function fetchFeedItem(id: string): Promise<FeedItem | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.checkIns, id));
  if (!snap.exists()) return null;
  const [item] = await withAuthors([snap as QueryDocumentSnapshot]);
  return item;
}

/**
 * Bir kişinin profilinde gösterilen check-in'ler: kendi profilinde hepsi, başkasınınkinde
 * herkese açıklar ve (izleyici o kişinin Yakın Arkadaşlar listesindeyse) gizliler.
 */
export async function fetchUserCheckIns(viewerUid: string, ownerId: string, size: number) {
  const checkIns = collection(db, COLLECTIONS.checkIns);
  const own = viewerUid === ownerId;
  const [publicSnap, closeDocs] = await Promise.all([
    getDocs(
      query(
        checkIns,
        where('userId', '==', ownerId),
        ...(own ? [] : [where('visibility', '==', 'public')]),
        orderBy('createdAt', 'desc'),
        limit(size)
      )
    ),
    own ? Promise.resolve([]) : fetchCloseCheckIns(viewerUid, { size, ownerId }).catch(() => []),
  ]);
  return [...publicSnap.docs, ...closeDocs]
    .sort((a, b) => createdMillis(b) - createdMillis(a))
    .slice(0, size)
    .map((d) => ({ id: d.id, ...(d.data() as CheckIn) }));
}

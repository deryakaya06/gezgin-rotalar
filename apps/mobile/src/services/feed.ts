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

/** Akışta gösterilen check-in: paylaşanın bilgileriyle birlikte. */
export type FeedItem = CheckIn & {
  id: string;
  displayName: string;
  accountType: UserProfile['accountType'];
  authorPhotoUrl?: string;
  taggedNames: string[];
};

export type FeedMode = 'kesfet' | 'takip';

/** Firestore 'in' sorgusu en fazla 30 değer kabul eder. */
const IN_QUERY_LIMIT = 30;

/**
 * Keşfet: herkesin son check-in'leri. Takip: yalnızca verilen kişilerin check-in'leri.
 * since verilirse yalnızca o andan sonrakiler gelir (userId + createdAt dizini bunu karşılar).
 */
async function fetchCheckInDocs(
  mode: FeedMode,
  userIds: string[],
  { size, since }: { size: number; since: Date | null }
) {
  const checkIns = collection(db, COLLECTIONS.checkIns);
  const range: QueryConstraint[] = since ? [where('createdAt', '>=', since)] : [];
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
    .sort((a, b) => (b.get('createdAt')?.toMillis() ?? 0) - (a.get('createdAt')?.toMillis() ?? 0))
    .slice(0, size);
}

/** Check-in'lere paylaşanların ve etiketlenenlerin adlarını ekler. */
async function withAuthors(docs: QueryDocumentSnapshot[]): Promise<FeedItem[]> {
  const rawItems = docs.map((d) => ({ id: d.id, ...(d.data() as CheckIn) }));
  const uniqueUserIds = Array.from(
    new Set(rawItems.flatMap((item) => [item.userId, ...(item.taggedUserIds ?? [])]))
  );
  const userDocs = await Promise.all(uniqueUserIds.map((uid) => getDoc(doc(db, COLLECTIONS.users, uid))));
  const userMap: Record<string, Partial<UserProfile> | undefined> = {};
  userDocs.forEach((snap, index) => {
    userMap[uniqueUserIds[index]] = snap.data() as Partial<UserProfile> | undefined;
  });

  return rawItems.map((item) => ({
    ...item,
    displayName: userMap[item.userId]?.displayName ?? 'Bir Gezgin',
    accountType: userMap[item.userId]?.accountType ?? 'friends',
    authorPhotoUrl: userMap[item.userId]?.photoUrl,
    taggedNames: (item.taggedUserIds ?? []).flatMap((id) => userMap[id]?.displayName ?? []),
  }));
}

export async function fetchFeed(
  mode: FeedMode,
  userIds: string[],
  options: { size: number; since: Date | null }
): Promise<FeedItem[]> {
  return withAuthors(await fetchCheckInDocs(mode, userIds, options));
}

/** Tek bir paylaşım (detay ekranı); silinmişse null. */
export async function fetchFeedItem(id: string): Promise<FeedItem | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.checkIns, id));
  if (!snap.exists()) return null;
  const [item] = await withAuthors([snap as QueryDocumentSnapshot]);
  return item;
}

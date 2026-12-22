import { EmailAuthProvider, deleteUser, reauthenticateWithCredential, type User } from 'firebase/auth';
import {
  arrayRemove,
  collection,
  collectionGroup,
  doc,
  getDocs,
  increment,
  query,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { COLLECTIONS } from '@repo/shared';

import { db } from '@/firebase';
import { clearOffline } from '@/services/offline-cache';
import { clearPendingCheckIns } from '@/services/offline-queue';

let deletionInProgress = false;
/** Hesap silinirken profil kasıtlı olarak yok; eksik profili onaran kod (context/auth) beklemeli. */
export const isAccountDeletionInProgress = () => deletionInProgress;

/** Firestore bir batch'te en fazla 500 işlem kabul eder; payı bırakıyoruz. */
const BATCH_LIMIT = 400;

async function deleteAll(refs: DocumentReference[]) {
  for (let i = 0; i < refs.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    refs.slice(i, i + BATCH_LIMIT).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

async function refsOf(path: [string, ...string[]]) {
  const snapshot = await getDocs(collection(db, ...path));
  return snapshot.docs.map((d) => d.ref);
}

export type DeletionStep =
  | 'dogrulama'
  | 'paylasimlar'
  | 'yorumlar'
  | 'planlar'
  | 'takip'
  | 'profil'
  | 'hesap';

export const DELETION_STEPS: Record<DeletionStep, string> = {
  dogrulama: 'Şifre doğrulanıyor',
  paylasimlar: 'Check-in’ler siliniyor',
  yorumlar: 'Yorumların siliniyor',
  planlar: 'Gezi planları kapatılıyor',
  takip: 'Takip ilişkileri kaldırılıyor',
  profil: 'Profil ve rozetler siliniyor',
  hesap: 'Hesap kapatılıyor',
};

/**
 * Hesabı ve kişiye ait verileri kalıcı olarak siler (App Store / Google Play hesap silme şartı).
 * Sıra firestore.rules'a göredir: önce profile `deleting` işareti konur; işaret varken kurallar
 * kişinin kendi verilerini puan/sayaç düzeltmesi olmadan silmesine izin verir. Profil en son,
 * Firebase Auth hesabı ondan sonra silinir. Yarıda kesilirse tekrar çalıştırmak güvenlidir.
 *
 * Silinmeyenler: şikâyet kayıtları ve mekan önerileri (moderasyon kaydı), başka paylaşımlara
 * bırakılan beğeni sayıları ve başkalarının bildirimlerindeki ad (gizlilik politikasında yazar).
 */
export async function deleteAccount(user: User, password: string, onStep: (step: DeletionStep) => void) {
  deletionInProgress = true;
  try {
    await runDeletion(user, password, onStep);
  } finally {
    deletionInProgress = false;
  }
}

async function runDeletion(user: User, password: string, onStep: (step: DeletionStep) => void) {
  const uid = user.uid;

  // Firebase hesabı silmek için yakın zamanda giriş ister; şifre burada doğrulanır.
  onStep('dogrulama');
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email ?? '', password));

  await updateDoc(doc(db, COLLECTIONS.users, uid), { deleting: true });

  // 1. Kendi check-in'leri: önce beğeni ve yorum alt koleksiyonları, sonra paylaşımın kendisi.
  onStep('paylasimlar');
  const own = await getDocs(query(collection(db, COLLECTIONS.checkIns), where('userId', '==', uid)));
  for (const checkIn of own.docs) {
    await deleteAll([
      ...(await refsOf([COLLECTIONS.checkIns, checkIn.id, 'likes'])),
      ...(await refsOf([COLLECTIONS.checkIns, checkIn.id, 'comments'])),
    ]);
  }
  await deleteAll(own.docs.map((d) => d.ref));

  // 2. Başkalarının paylaşımlarına yazdığı yorumlar: her biri sayaçla birlikte ayrı batch'te
  //    (kural, aynı batch'te check-in'in lastCommentId'sinin o yorum olmasını ister).
  onStep('yorumlar');
  const comments = await getDocs(query(collectionGroup(db, 'comments'), where('userId', '==', uid)));
  for (const comment of comments.docs) {
    const checkInRef = comment.ref.parent.parent;
    if (!checkInRef || checkInRef.parent.id !== COLLECTIONS.checkIns) continue;
    const batch = writeBatch(db);
    batch.delete(comment.ref);
    batch.update(checkInRef, { commentCount: increment(-1), lastCommentId: comment.id });
    await batch.commit().catch((e: Error) => console.log('Yorum silinemedi:', comment.ref.path, e.message));
  }

  // 3. Gezi planları: kendi planları silinir, katıldıklarından ayrılır, davetler reddedilir.
  onStep('planlar');
  const trips = collection(db, COLLECTIONS.plannedTrips);
  const [owned, joined, invited] = await Promise.all([
    getDocs(query(trips, where('userId', '==', uid))),
    getDocs(query(trips, where('memberIds', 'array-contains', uid))),
    getDocs(query(trips, where('invitedIds', 'array-contains', uid))),
  ]);
  const myMessages = async (tripId: string) =>
    (
      await getDocs(
        query(collection(db, COLLECTIONS.plannedTrips, tripId, 'messages'), where('userId', '==', uid))
      )
    ).docs.map((d) => d.ref);
  // Başkalarının mesajları silinemez (yalnızca yazan siler); plan silinince onlara da erişilemez.
  for (const trip of owned.docs) {
    await deleteAll([...(await myMessages(trip.id)), ...(await refsOf([COLLECTIONS.plannedTrips, trip.id, 'polls']))]);
  }
  await deleteAll(owned.docs.map((d) => d.ref));
  for (const trip of joined.docs) {
    await deleteAll(await myMessages(trip.id));
    await updateDoc(trip.ref, { memberIds: arrayRemove(uid) });
  }
  for (const trip of invited.docs) await updateDoc(trip.ref, { invitedIds: arrayRemove(uid) });

  // 4. Takip ilişkileri iki tarafta tutulur; ikisi aynı batch'te silinir.
  onStep('takip');
  const [following, followers] = await Promise.all([
    getDocs(collection(db, COLLECTIONS.users, uid, 'following')),
    getDocs(collection(db, COLLECTIONS.users, uid, 'followers')),
  ]);
  // Takip edilen tarafta: takipçi kaydı ve "seni takip etti" bildirimi.
  const pairs: DocumentReference[][] = [
    ...following.docs.map((d) => [
      d.ref,
      doc(db, COLLECTIONS.users, d.id, 'followers', uid),
      doc(db, COLLECTIONS.users, d.id, 'notifications', `follow_${uid}`),
    ]),
    ...followers.docs.map((d) => [d.ref, doc(db, COLLECTIONS.users, d.id, 'following', uid)]),
  ];
  for (let i = 0; i < pairs.length; i += BATCH_LIMIT / 3) {
    const batch = writeBatch(db);
    pairs.slice(i, i + BATCH_LIMIT / 3).flat().forEach((ref) => batch.delete(ref));
    await batch.commit();
  }

  // 5. Profilin alt koleksiyonları ve profilin kendisi.
  onStep('profil');
  for (const sub of [
    'notifications',
    'notification_state',
    'blocked',
    'badges',
    'visits',
    'close_friends',
    'close_feed',
  ]) {
    await deleteAll(await refsOf([COLLECTIONS.users, uid, sub]));
  }
  await deleteAll([doc(db, COLLECTIONS.users, uid)]);

  onStep('hesap');
  await deleteUser(user);
  // Cihazda bu hesaba ait çevrimdışı kopya ve bekleyen check-in kalmasın.
  await Promise.all([clearOffline(), clearPendingCheckIns(uid)]).catch(() => {});
}

import {
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { COLLECTIONS, type CheckIn, type Comment, type WithId } from '@repo/shared';

import { db } from '@/firebase';
import { notificationData, notificationRef } from '@/services/notifications';

const COMMENT_LIMIT = 200;

/**
 * Yorumu, check-in'in yorum sayacını ve (başkasının paylaşımıysa) sahibine giden bildirimi
 * tek batch'te yazar; firestore.rules üçünün tutarlı olduğunu doğrular.
 */
export function addComment(
  uid: string,
  userName: string,
  checkIn: WithId<Pick<CheckIn, 'userId' | 'locationName'>>,
  text: string
) {
  const commentRef = doc(collection(db, COLLECTIONS.checkIns, checkIn.id, 'comments'));
  const batch = writeBatch(db);
  batch.set(commentRef, { userId: uid, userName, text, createdAt: serverTimestamp() });
  batch.update(doc(db, COLLECTIONS.checkIns, checkIn.id), {
    commentCount: increment(1),
    lastCommentId: commentRef.id,
  });
  if (checkIn.userId !== uid) {
    batch.set(
      notificationRef(checkIn.userId, `comment_${commentRef.id}`),
      notificationData(uid, userName, 'comment', checkIn.id, checkIn.locationName)
    );
  }
  return batch.commit();
}

/** Yorumu siler (yazan, paylaşımın sahibi veya admin); sayaç aynı batch'te azalır. */
export function deleteComment(checkInId: string, commentId: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, COLLECTIONS.checkIns, checkInId, 'comments', commentId));
  batch.update(doc(db, COLLECTIONS.checkIns, checkInId), {
    commentCount: increment(-1),
    lastCommentId: commentId,
  });
  return batch.commit();
}

/** Bir paylaşımın yorumları, eskiden yeniye. */
export function subscribeComments(
  checkInId: string,
  onData: (comments: WithId<Comment>[]) => void,
  onError: (error: Error) => void
) {
  return onSnapshot(
    query(
      collection(db, COLLECTIONS.checkIns, checkInId, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(COMMENT_LIMIT)
    ),
    (snapshot) => onData(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Comment) }))),
    onError
  );
}

import { setDoc } from 'firebase/firestore';

import { notificationData, notificationRef } from '@/services/notifications';

/** UTC günü, ör. "20261206"; firestore.rules utcDayKey() ile aynı biçim. */
export function utcDayKey(date = new Date()) {
  return String(date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate());
}

/**
 * "Buraya gidelim" daveti: her kişiye ayrı yazılır, böylece birine bugün zaten davet
 * gönderilmişse (kural aynı gün ikinciyi reddeder) diğerleri yine gider.
 * Gönderilebilen ve gönderilemeyen kişi sayılarını döndürür.
 */
export async function inviteToPlace(
  uid: string,
  actorName: string,
  location: { id: string; name: string },
  userIds: string[]
) {
  const day = utcDayKey();
  const results = await Promise.allSettled(
    userIds.map((userId) =>
      setDoc(
        notificationRef(userId, `place_${location.id}_${uid}_${day}`),
        notificationData(uid, actorName, 'place_invite', location.id, location.name)
      )
    )
  );
  const sent = results.filter((r) => r.status === 'fulfilled').length;
  // Kural aynı gün aynı kişiye ikinci daveti reddeder (permission-denied). Başkasının
  // bildirimleri okunamadığı için tekrarı kesin bilemeyiz; ağ hatalarını ayrı sayarız.
  const duplicate = results.filter(
    (r) => r.status === 'rejected' && (r.reason as { code?: string })?.code === 'permission-denied'
  ).length;
  return { sent, duplicate, failed: results.length - sent - duplicate };
}

import AsyncStorage from '@react-native-async-storage/async-storage';

import { checkForNewBadges } from '@/services/badges';
import { createCheckIn, type NewCheckIn } from '@/services/checkins';

/**
 * Çevrimdışı check-in kuyruğu. Bağlantı yokken yapılan check-in cihazda saklanır, internet
 * gelince (ya da uygulama açılınca) sırayla paylaşılır. Fotoğraf ve sesli not önce Cloudinary'ye
 * yüklenmesi gerektiği için kuyruğa alınmaz. Kurallar createdAt'in sunucu zamanı olmasını
 * istediğinden check-in'in tarihi gönderildiği an olur.
 */

export type QueuedCheckIn = Omit<NewCheckIn, 'photoUrl' | 'voiceNote'> & {
  localId: string;
  queuedAt: number;
};

const key = (uid: string) => `pending-checkins-v1:${uid}`;

async function readQueue(uid: string): Promise<QueuedCheckIn[]> {
  try {
    const raw = await AsyncStorage.getItem(key(uid));
    return raw ? (JSON.parse(raw) as QueuedCheckIn[]) : [];
  } catch {
    return [];
  }
}

async function writeQueue(uid: string, items: QueuedCheckIn[]) {
  if (items.length) await AsyncStorage.setItem(key(uid), JSON.stringify(items));
  else await AsyncStorage.removeItem(key(uid));
}

export async function enqueueCheckIn(checkIn: Omit<NewCheckIn, 'photoUrl' | 'voiceNote'>) {
  const queue = await readQueue(checkIn.uid);
  queue.push({ ...checkIn, localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, queuedAt: Date.now() });
  await writeQueue(checkIn.uid, queue);
  return queue.length;
}

export async function clearPendingCheckIns(uid: string) {
  await AsyncStorage.removeItem(key(uid));
}

export async function pendingCheckInCount(uid: string) {
  return (await readQueue(uid)).length;
}

let flushing: Promise<number> | null = null;

/**
 * Kuyruktaki check-in'leri sırayla gönderir; ilk hatada durur (sıradakiler bir sonraki
 * denemeye kalır). Aynı anda tek gönderim çalışır. Gönderilen check-in sayısını döndürür.
 */
export function flushPendingCheckIns(uid: string): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0;
    try {
      for (;;) {
        const [next] = await readQueue(uid);
        if (!next) break;
        const { localId, queuedAt: _queuedAt, ...checkIn } = next;
        try {
          await createCheckIn(checkIn);
          sent += 1;
        } catch (error: any) {
          // Kurallar reddettiyse (ör. mekan silinmiş) tekrar denemek işe yaramaz; kayıt bırakılır.
          // Ağ hatalarında kayıt kuyrukta kalır ve gönderim durur.
          if (error?.code !== 'permission-denied' && error?.code !== 'invalid-argument') throw error;
          console.log('Bekleyen check-in reddedildi, kuyruktan çıkarıldı:', error.message);
        }
        // Gönderim sürerken yeni check-in eklenmiş olabilir; yalnızca bu kaydı çıkar.
        await writeQueue(
          uid,
          (await readQueue(uid)).filter((item) => item.localId !== localId)
        );
      }
    } catch (error: any) {
      console.log('Bekleyen check-in gönderilemedi:', error.message);
    }
    if (sent) {
      checkForNewBadges(uid).catch((error) => console.log('Rozetler denetlenemedi:', error.message));
    }
    return sent;
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

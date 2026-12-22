import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';

/**
 * Çevrimdışı önbellek. Firebase JS SDK'nın kalıcı önbelleği IndexedDB ister ve React Native'de
 * çalışmaz; bu yüzden ekranların son başarılı verisi AsyncStorage'da saklanır. Bağlantı yokken
 * (ya da istek başarısız olunca) bu kopya gösterilir.
 *
 * Firestore Timestamp'leri ve Date'ler JSON'a çevrilirken işaretlenir, okunurken geri kurulur.
 */

const PREFIX = 'offline-cache-v1:';

type Encoded = { __ts: number } | { __date: number };

function encode(value: unknown): unknown {
  if (value instanceof Date) return { __date: value.getTime() } satisfies Encoded;
  if (Array.isArray(value)) return value.map(encode);
  if (value && typeof value === 'object') {
    const toDate = (value as { toDate?: () => Date }).toDate;
    if (typeof toDate === 'function') return { __ts: toDate.call(value).getTime() } satisfies Encoded;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]));
  }
  return value;
}

/** Firestore Timestamp yerine geçen, uygulamanın kullandığı yöntemleri olan nesne. */
function timestampLike(ms: number) {
  return {
    seconds: Math.floor(ms / 1000),
    nanoseconds: (ms % 1000) * 1e6,
    toDate: () => new Date(ms),
    toMillis: () => ms,
  };
}

function decode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decode);
  if (value && typeof value === 'object') {
    if ('__ts' in value && typeof value.__ts === 'number') return timestampLike(value.__ts);
    if ('__date' in value && typeof value.__date === 'number') return new Date(value.__date);
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v)]));
  }
  return value;
}

export async function saveOffline(key: string, data: unknown) {
  await AsyncStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), data: encode(data) }));
}

export async function loadOffline<T>(key: string): Promise<{ data: T; at: number } | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; data: unknown };
    return { data: decode(parsed.data) as T, at: parsed.at };
  } catch {
    return null;
  }
}

/** Hesap değişince (çıkış, silme) başkasının verisi görünmesin diye. */
export async function clearOffline() {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}

/** Cihaz internete bağlı mı (bilinmiyorsa bağlı sayılır). */
export async function isOnline() {
  try {
    const state = await NetInfo.fetch();
    return state.isConnected !== false && state.isInternetReachable !== false;
  } catch {
    return true;
  }
}

export class OfflineError extends Error {
  constructor() {
    super('İnternet bağlantısı yok.');
    this.name = 'OfflineError';
  }
}

export type WithOrigin<T> = { data: T; fromCache: boolean; savedAt: number | null };

/**
 * Çevrimiçiyken veriyi çeker ve saklar; çevrimdışıyken ya da istek başarısız olursa saklanan
 * kopyayı döndürür. Çevrimdışıyken Firestore sorguları hata vermeden boş sonuç dönebildiği
 * için bağlantı önce denetlenir (boş sonuç saklanan kopyanın üzerine yazılmasın).
 */
export async function withOfflineFallback<T>(key: string, fetcher: () => Promise<T>): Promise<WithOrigin<T>> {
  if (await isOnline()) {
    try {
      const data = await fetcher();
      saveOffline(key, data).catch((error: Error) => console.log('Önbelleğe yazılamadı:', error.message));
      return { data, fromCache: false, savedAt: null };
    } catch (error) {
      const cached = await loadOffline<T>(key);
      if (cached) return { data: cached.data, fromCache: true, savedAt: cached.at };
      throw error;
    }
  }
  const cached = await loadOffline<T>(key);
  if (cached) return { data: cached.data, fromCache: true, savedAt: cached.at };
  throw new OfflineError();
}

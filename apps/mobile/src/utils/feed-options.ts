import AsyncStorage from '@react-native-async-storage/async-storage';
import { rankFeed, type Location, type RecommenderModel } from '@repo/shared';

import type { FeedItem } from '@/services/feed';

export const FEED_SORTS = {
  new: 'En Yeni',
  forYou: 'Sana Göre',
  liked: 'En Beğenilen',
  discussed: 'En Çok Yorumlanan',
} as const;
export type FeedSort = keyof typeof FEED_SORTS;

export const FEED_RANGES = {
  all: 'Tüm Zamanlar',
  day: 'Son 24 Saat',
  week: 'Bu Hafta',
  month: 'Bu Ay',
} as const;
export type FeedRange = keyof typeof FEED_RANGES;

const RANGE_DAYS: Record<FeedRange, number | null> = { all: null, day: 1, week: 7, month: 30 };

export type FeedOptions = {
  sort: FeedSort;
  range: FeedRange;
  /** Mekan kategorisi; null ise hepsi. */
  category: string | null;
  /** Yalnızca bu kişinin paylaşımları (Takip Edilenler sekmesinde). */
  personId: string | null;
  photoOnly: boolean;
};

export const DEFAULT_FEED_OPTIONS: FeedOptions = {
  sort: 'new',
  range: 'all',
  category: null,
  personId: null,
  photoOnly: false,
};

const STORAGE_KEY = 'feed-options-v1';

/** Varsayılandan farklı seçenek sayısı (düğmedeki rozet için). */
export function activeOptionCount(options: FeedOptions) {
  return (Object.keys(DEFAULT_FEED_OPTIONS) as (keyof FeedOptions)[]).filter(
    (key) => options[key] !== DEFAULT_FEED_OPTIONS[key]
  ).length;
}

export function rangeStart(range: FeedRange, now = Date.now()) {
  const days = RANGE_DAYS[range];
  return days === null ? null : new Date(now - days * 24 * 60 * 60 * 1000);
}

/** Kaydedilmiş seçenekler; kişi filtresi oturumlar arasında saklanmaz. */
export async function loadFeedOptions(): Promise<FeedOptions> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_FEED_OPTIONS;
    const saved = JSON.parse(raw) as Partial<FeedOptions>;
    return {
      ...DEFAULT_FEED_OPTIONS,
      sort: saved.sort && saved.sort in FEED_SORTS ? saved.sort : 'new',
      range: saved.range && saved.range in FEED_RANGES ? saved.range : 'all',
      category: typeof saved.category === 'string' ? saved.category : null,
      photoOnly: saved.photoOnly === true,
    };
  } catch {
    return DEFAULT_FEED_OPTIONS;
  }
}

export function saveFeedOptions(options: FeedOptions) {
  const { personId: _ignored, ...rest } = options;
  return AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(rest)).catch(() => undefined);
}

export type RankedFeedItem = FeedItem & { relevance?: number };

/**
 * Sunucudan gelen listeye istemci tarafı filtreleri (kategori, fotoğraf) ve sıralamayı uygular.
 * "Sana Göre" sıralaması cihazda eğitilen öneri modelini kullanır; model yoksa en yeniye düşer.
 */
export function applyFeedOptions(
  items: FeedItem[],
  options: FeedOptions,
  context: {
    locationsById: ReadonlyMap<string, Location>;
    model: RecommenderModel | null;
    userId: string | undefined;
  }
): RankedFeedItem[] {
  const filtered = items.filter(
    (item) =>
      (!options.photoOnly || !!item.photoUrl) &&
      (!options.category || context.locationsById.get(item.locationId)?.category === options.category)
  );
  const time = (item: FeedItem) => item.createdAt?.toDate?.().getTime() ?? Date.now();

  switch (options.sort) {
    case 'liked':
      return [...filtered].sort((a, b) => (b.likeCount ?? 0) - (a.likeCount ?? 0) || time(b) - time(a));
    case 'discussed':
      return [...filtered].sort((a, b) => (b.commentCount ?? 0) - (a.commentCount ?? 0) || time(b) - time(a));
    case 'forYou':
      if (!context.model || !context.userId) return filtered;
      return rankFeed(
        context.model,
        context.userId,
        filtered.map((item) => ({ ...item, time: time(item) }))
      );
    default:
      return filtered;
  }
}

import { Platform } from 'react-native';
import {
  KULTUR_TYPES,
  kulturListingToEvent,
  parseCityTheatreProgram,
  parseKulturEventDates,
  type CultureEvent,
  type KulturListing,
} from '@repo/shared';

import { loadOffline, withOfflineFallback } from '@/services/offline-cache';
import { dayKey } from '@/utils/route';

/**
 * İstanbul'daki tiyatro ve sergiler, iki resmî kaynaktan canlı çekilir (ayrıştırma
 * @repo/shared/events'te). İki site de resmî bir API sunmaz: Şehir Tiyatroları programı
 * HTML tablo, Kültür AŞ'nin tarihleri etkinlik sayfasındadır. Siteler CORS izni vermediği
 * için tarayıcıda (web sürümü) çalışmaz; telefonda sorunsuzdur.
 */
export const isEventsAvailable = Platform.OS !== 'web';

const THEATRE_URL = 'https://sehirtiyatrolari.ibb.istanbul';
const KULTUR_API = 'https://kultur.istanbul/wp-json/wp/v2/event_listing';
/** Programlar gün içinde nadiren değişir; "tükendi" bilgisi için yarım saat yeterince taze. */
const CACHE_MS = 30 * 60 * 1000;
const TIMEOUT_MS = 15_000;
/** Kültür AŞ'de tarih için her etkinliğin sayfası açılır; aynı anda en fazla bu kadar istek. */
const PAGE_CONCURRENCY = 8;
/** Son çekilen program bu anahtarla cihazda saklanır (withOfflineFallback). */
const SAVED_KEY = 'culture-events';

export type EventsResult = {
  events: CultureEvent[];
  /** Ulaşılamayan kaynaklar; diğerinin etkinlikleri yine gösterilir. */
  failedSources: string[];
  fetchedAt: Date;
};

async function getText(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`${url} yanıt vermedi (${response.status}).`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

/** Şehir Tiyatroları: bu ayın ve gelecek ayın programı. */
async function loadTheatre(): Promise<CultureEvent[]> {
  const pages = await Promise.all([0, 1].map((m) => getText(`${THEATRE_URL}/takvim?addMount=${m}`)));
  const events = pages.flatMap((html) => parseCityTheatreProgram(html, THEATRE_URL));
  if (events.length === 0) throw new Error('Şehir Tiyatroları programı okunamadı.');
  return events;
}

/** Kültür AŞ: yayındaki sergi ve tiyatrolar; tarihler her etkinliğin sayfasından okunur. */
async function loadKultur(): Promise<CultureEvent[]> {
  const listings = JSON.parse(
    await getText(
      `${KULTUR_API}?event_listing_type=${KULTUR_TYPES.sergi},${KULTUR_TYPES.tiyatro}` +
        '&per_page=50&_embed=wp:featuredmedia,wp:term'
    )
  ) as KulturListing[];

  const events: CultureEvent[] = [];
  const queue = [...listings];
  async function worker() {
    for (let listing = queue.shift(); listing; listing = queue.shift()) {
      try {
        const dates = parseKulturEventDates(await getText(listing.link));
        const event = dates && kulturListingToEvent(listing, dates);
        if (event) events.push(event);
      } catch (e) {
        console.log('Etkinlik tarihi okunamadı:', listing.link, (e as Error).message);
      }
    }
  }
  await Promise.all(Array.from({ length: PAGE_CONCURRENCY }, worker));
  return events;
}

const SOURCES: [string, () => Promise<CultureEvent[]>][] = [
  ['İBB Şehir Tiyatroları', loadTheatre],
  ['İBB Kültür AŞ', loadKultur],
];

type CacheEntry = {
  at: number;
  result: Promise<EventsResult>;
  /** Çekim sürerken o ana kadar gelen kaynaklar; sonradan katılan ekranlar da hemen görür. */
  partial: EventsResult | null;
  listeners: Set<(partial: EventsResult) => void>;
};

let cache: CacheEntry | null = null;

/** Bitenleri ayıklar; yalnızca bugün ve sonrasında süren etkinlikler kalır. */
function upcoming(events: CultureEvent[]) {
  const today = dayKey(new Date());
  return events.filter((e) => e.endDate >= today);
}

/**
 * İki kaynak paralel çekilir. onPartial, her kaynak geldikçe o ana kadar gelenlerle çağrılır:
 * hızlı gelen Şehir Tiyatroları, sayfa sayfa okunan Kültür AŞ'yi beklemeden gösterilir.
 */
async function loadAll(onPartial?: (partial: EventsResult) => void): Promise<EventsResult> {
  const arrived: CultureEvent[][] = [];
  const settled = await Promise.allSettled(
    SOURCES.map(([, load]) =>
      load().then((events) => {
        arrived.push(events);
        onPartial?.({ events: upcoming(arrived.flat()), failedSources: [], fetchedAt: new Date() });
        return events;
      })
    )
  );
  const failedSources = SOURCES.filter((_, i) => settled[i].status === 'rejected').map(([name]) => name);
  settled.forEach((s, i) => {
    if (s.status === 'rejected') console.log(`${SOURCES[i][0]} alınamadı:`, (s.reason as Error).message);
  });
  if (failedSources.length === SOURCES.length) throw new Error('Etkinlik kaynaklarına ulaşılamadı.');

  const events = upcoming(settled.flatMap((s) => (s.status === 'fulfilled' ? s.value : [])));
  return { events, failedSources, fetchedAt: new Date() };
}

/**
 * Bugünden itibaren İstanbul'daki tiyatro ve sergiler; force önbelleği atlar.
 * onPartial, süren bir çekimde kaynaklar geldikçe çağrılır (çekim bitmişse çağrılmaz).
 */
export function fetchCultureEvents({
  force = false,
  onPartial,
}: { force?: boolean; onPartial?: (partial: EventsResult) => void } = {}): Promise<EventsResult> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) {
    const hit = cache;
    if (onPartial) {
      if (hit.partial) onPartial(hit.partial);
      hit.listeners.add(onPartial);
      hit.result.finally(() => hit.listeners.delete(onPartial)).catch(() => {});
    }
    return hit.result;
  }
  const listeners = new Set<(partial: EventsResult) => void>(onPartial ? [onPartial] : []);
  const entry: CacheEntry = { at: Date.now(), result: null!, partial: null, listeners };
  // Çevrimdışıyken son çekilen program gelir (fetchedAt eski saati gösterir).
  entry.result = withOfflineFallback(SAVED_KEY, () =>
    loadAll((partial) => {
      entry.partial = partial;
      for (const listener of entry.listeners) listener(partial);
    })
  ).then((r) => r.data);
  cache = entry;
  entry.result
    .finally(() => {
      entry.listeners.clear();
      entry.partial = null;
    })
    .catch(() => {
      if (cache === entry) cache = null;
    });
  return entry.result;
}

/**
 * Cihazda saklanan son program (biten etkinlikler ayıklanır). Ekran açılır açılmaz bu
 * gösterilir, güncel program arkada çekilir.
 */
export async function loadSavedCultureEvents(): Promise<EventsResult | null> {
  if (!isEventsAvailable) return null;
  const saved = await loadOffline<EventsResult>(SAVED_KEY);
  return saved ? { ...saved.data, events: upcoming(saved.data.events) } : null;
}

/** Keşfet açılınca program arkada çekilmeye başlar; banda dokunulduğunda hazır olur. */
export function prefetchCultureEvents() {
  if (isEventsAvailable) fetchCultureEvents().catch(() => {});
}

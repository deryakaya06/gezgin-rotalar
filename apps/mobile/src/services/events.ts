import { Platform } from 'react-native';
import {
  KULTUR_TYPES,
  kulturListingToEvent,
  parseCityTheatreProgram,
  parseKulturEventDates,
  type CultureEvent,
  type KulturListing,
} from '@repo/shared';

import { withOfflineFallback } from '@/services/offline-cache';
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
const PAGE_CONCURRENCY = 4;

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

let cache: { at: number; result: Promise<EventsResult> } | null = null;

async function loadAll(): Promise<EventsResult> {
  const today = dayKey(new Date());
  const settled = await Promise.allSettled(SOURCES.map(([, load]) => load()));
  const failedSources = SOURCES.filter((_, i) => settled[i].status === 'rejected').map(([name]) => name);
  settled.forEach((s, i) => {
    if (s.status === 'rejected') console.log(`${SOURCES[i][0]} alınamadı:`, (s.reason as Error).message);
  });
  if (failedSources.length === SOURCES.length) throw new Error('Etkinlik kaynaklarına ulaşılamadı.');

  const events = settled
    .flatMap((s) => (s.status === 'fulfilled' ? s.value : []))
    .filter((e) => e.endDate >= today);
  return { events, failedSources, fetchedAt: new Date() };
}

/** Bugünden itibaren İstanbul'daki tiyatro ve sergiler; force önbelleği atlar. */
export function fetchCultureEvents({ force = false }: { force?: boolean } = {}): Promise<EventsResult> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.result;
  // Çevrimdışıyken son çekilen program gelir (fetchedAt eski saati gösterir).
  const result = withOfflineFallback('culture-events', loadAll).then((r) => r.data);
  const entry = { at: Date.now(), result };
  cache = entry;
  result.catch(() => {
    if (cache === entry) cache = null;
  });
  return result;
}

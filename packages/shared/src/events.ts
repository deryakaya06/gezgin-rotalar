/**
 * İstanbul'daki tiyatro ve sergiler. Veriler iki resmî kaynaktan, uygulama içinde canlı çekilir:
 *  - İBB Şehir Tiyatroları aylık oyun programı (sehirtiyatrolari.ibb.istanbul/takvim, HTML tablo)
 *  - İBB Kültür AŞ etkinlikleri (kultur.istanbul, WordPress REST + etkinlik sayfasındaki tarih)
 * Bu dosya yalnızca ayrıştırmayı yapar; ağ istekleri mobil uygulamadadır (services/events.ts).
 */

export type CultureEventKind = 'tiyatro' | 'sergi';

export type CultureEvent = {
  id: string;
  kind: CultureEventKind;
  title: string;
  /** Sahne ya da mekan adı. */
  venue: string;
  /** Mekanın ilçesi (addan çıkarılabildiyse). */
  district?: string;
  /** İlk gün, 'YYYY-MM-DD'. */
  startDate: string;
  /** Son gün; tek seferlik etkinlikte startDate ile aynı, süresiz sergide OPEN_END. */
  endDate: string;
  /** Bitiş tarihi duyurulmamış, devam eden sergi. */
  openEnded?: boolean;
  /** 'HH:MM'; sergilerde çoğunlukla yok. */
  time?: string;
  audience?: 'yetiskin' | 'cocuk';
  soldOut?: boolean;
  free?: boolean;
  imageUrl?: string;
  /** Ayrıntı ve bilet sayfası. */
  url: string;
  source: 'İBB Şehir Tiyatroları' | 'İBB Kültür AŞ';
};

/** Bitişi belli olmayan sergilerin endDate değeri; her tarihten sonra gelir. */
export const OPEN_END = '9999-12-31';

const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
  hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', laquo: '«', raquo: '»',
};

/** HTML varlıklarını (&#x131; &#8217; &amp; ...) karaktere çevirir. */
export function decodeHtml(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** Etiketleri atar, varlıkları çözer, boşlukları sadeleştirir. */
export function htmlText(fragment: string): string {
  return decodeHtml(fragment.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

const pad = (n: number) => String(n).padStart(2, '0');

/** İstanbul'un ilçeleri; mekan adında geçen ilk ilçe mekanın ilçesi sayılır. */
const DISTRICTS = [
  'Adalar', 'Arnavutköy', 'Ataşehir', 'Avcılar', 'Bağcılar', 'Bahçelievler', 'Bakırköy', 'Başakşehir',
  'Bayrampaşa', 'Beşiktaş', 'Beykoz', 'Beylikdüzü', 'Beyoğlu', 'Büyükçekmece', 'Çatalca', 'Çekmeköy',
  'Esenler', 'Esenyurt', 'Eyüpsultan', 'Fatih', 'Gaziosmanpaşa', 'Güngören', 'Kadıköy', 'Kağıthane',
  'Kartal', 'Küçükçekmece', 'Maltepe', 'Pendik', 'Sancaktepe', 'Sarıyer', 'Silivri', 'Sultanbeyli',
  'Sultangazi', 'Şile', 'Şişli', 'Tuzla', 'Ümraniye', 'Üsküdar', 'Zeytinburnu',
];

/** Adında ilçe geçmeyen bilinen mekan/semtler. */
const PLACE_DISTRICTS: [string, string][] = [
  ['harbiye', 'Şişli'], ['nişantaşı', 'Şişli'], ['mecidiyeköy', 'Şişli'], ['gazhane', 'Kadıköy'],
  ['moda', 'Kadıköy'], ['caddebostan', 'Kadıköy'], ['sadabad', 'Kağıthane'], ['taksim', 'Beyoğlu'],
  ['galata', 'Beyoğlu'], ['karaköy', 'Beyoğlu'], ['dolapdere', 'Beyoğlu'], ['feshane', 'Eyüpsultan'],
  ['haliç', 'Beyoğlu'], ['arter', 'Beyoğlu'], ['gülhane', 'Fatih'], ['saraçhane', 'Fatih'],
  ['panorama 1453', 'Zeytinburnu'], ['crr', 'Şişli'], ['cemal reşit rey', 'Şişli'], ['akm', 'Beyoğlu'],
  ['atatürk kültür merkezi', 'Beyoğlu'], ['borusan contemporary', 'Sarıyer'], ['elgiz', 'Sarıyer'],
  ['bebek', 'Beşiktaş'], ['akaretler', 'Beşiktaş'], ['yenibosna', 'Bahçelievler'], ['florya', 'Bakırköy'],
];

export function districtOf(venue: string): string | undefined {
  const lower = venue.toLocaleLowerCase('tr');
  return (
    DISTRICTS.find((d) => lower.includes(d.toLocaleLowerCase('tr'))) ??
    PLACE_DISTRICTS.find(([place]) => lower.includes(place))?.[1]
  );
}

const cells = (row: string) =>
  [...row.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)].map((m) => ({ attrs: m[1] ?? '', html: m[2] ?? '' }));

/**
 * Şehir Tiyatroları'nın aylık takvim tablosu: sütunlar sahneler, satırlar gün + seans saati.
 * Bir günün ilk satırında gün, tarih ve saat hücreleri; sonraki satırlarında yalnızca saat bulunur.
 */
export function parseCityTheatreProgram(html: string, baseUrl = 'https://sehirtiyatrolari.ibb.istanbul'): CultureEvent[] {
  const head = html.match(/<thead[^>]*yn_calendar__header[^>]*>([\s\S]*?)<\/thead>/)?.[1];
  const body = html.match(/<tbody[^>]*yn_calendar_list[^>]*>([\s\S]*?)<\/tbody>/)?.[1];
  if (!head || !body) return [];
  const stages = cells(head).slice(3).map((c) => htmlText(c.html));

  const events: CultureEvent[] = [];
  let date = '';
  for (const match of body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    let list = cells(match[1] ?? '');
    if (list[0]?.attrs.includes('yn_calendar_day')) {
      const day = Number(htmlText(list[0].html));
      // "Aralık 2026 Çarşamba"
      const [monthName, year] = htmlText(list[1]?.html ?? '').toLocaleLowerCase('tr').split(' ');
      const month = MONTHS.indexOf(monthName ?? '') + 1;
      date = month > 0 && day > 0 && Number(year) > 0 ? `${year}-${pad(month)}-${pad(day)}` : '';
      list = list.slice(2);
    }
    if (!date || !list[0]?.attrs.includes('yn_calendar_time')) continue;
    const time = htmlText(list[0].html);

    list.slice(1).forEach((cell, index) => {
      const link = cell.html.match(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/);
      const title = link ? htmlText(link[2] ?? '').replace(/-ibb$/i, '').trim() : '';
      const venue = stages[index];
      if (!title || !venue) return;
      const path = link?.[1] ?? '';
      events.push({
        id: `st-${date}-${time}-${index}`,
        kind: 'tiyatro',
        title,
        venue,
        district: districtOf(venue),
        startDate: date,
        endDate: date,
        time: /^\d{1,2}:\d{2}$/.test(time) ? time : undefined,
        audience: cell.html.includes('yn_cocuk') ? 'cocuk' : cell.html.includes('yn_yetiskin') ? 'yetiskin' : undefined,
        soldOut: cell.html.includes('yn_tukendi'),
        url: /^\/oyun\/[^/]+/.test(path) ? baseUrl + path : `${baseUrl}/takvim`,
        source: 'İBB Şehir Tiyatroları',
      });
    });
  }
  return events;
}

/** "04.11.2026", "04-11-2026 17:00", "2026-12-26 17:00:00" → { date, time }. */
export function parseLooseDate(text: string): { date: string; time?: string } | null {
  const t = text.trim();
  const time = t.match(/(\d{1,2}):(\d{2})/);
  const hhmm = time && !(time[1] === '00' && time[2] === '00' && /:00:00/.test(t)) ? `${pad(Number(time[1]))}:${time[2]}` : undefined;
  const iso = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return { date: `${iso[1]}-${iso[2]}-${iso[3]}`, time: hhmm };
  const tr = t.match(/(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})/);
  if (tr) return { date: `${tr[3]}-${pad(Number(tr[2]))}-${pad(Number(tr[1]))}`, time: hhmm };
  return null;
}

/**
 * Kültür AŞ etkinlik sayfasındaki tarih: önce yapılandırılmış veri (startDate/endDate),
 * yoksa sayfadaki "04-11-2026 - 10-01-2027" metni.
 */
export function parseKulturEventDates(html: string): { startDate: string; endDate?: string; time?: string } | null {
  const startRaw = html.match(/"startDate"\s*:\s*"([^"]+)"/)?.[1];
  const endRaw = html.match(/"endDate"\s*:\s*"([^"]+)"/)?.[1];
  let start = startRaw ? parseLooseDate(startRaw) : null;
  let end = endRaw ? parseLooseDate(endRaw) : null;
  if (!start) {
    const text = html.match(/event-date-time-text">([^<]+)/)?.[1] ?? '';
    const [a, b] = text.split(/\s+-\s+/);
    start = a ? parseLooseDate(a) : null;
    end = b ? parseLooseDate(b) : null;
  }
  if (!start) return null;
  return { startDate: start.date, endDate: end?.date, time: start.time };
}

/** Kültür AŞ etkinlik türleri (event_listing_type kimlikleri). */
export const KULTUR_TYPES = { tiyatro: 4, sergi: 5, cocuk: 88, ucretsiz: 41, tukendi: 43, iptal: 229, ertelendi: 1433 } as const;

/** kultur.istanbul REST yanıtındaki bir etkinlik (_embed=wp:featuredmedia,wp:term ile). */
export type KulturListing = {
  id: number;
  link: string;
  title: { rendered: string };
  event_listing_type: number[];
  _embedded?: {
    'wp:featuredmedia'?: { source_url?: string; media_details?: { sizes?: Record<string, { source_url: string }> } }[];
    'wp:term'?: { taxonomy: string; name: string }[][];
  };
};

/**
 * REST kaydını, sayfasından okunan tarihle birleştirir; iptal/ertelenmiş olanlar atlanır.
 * Kültür AŞ biten etkinlikleri yayından kaldırdığı için bitiş tarihi de saati de yazılmamış
 * ama yayında duran bir sergi hâlâ açık sayılır (openEnded). Saati olanlar (ör. rehberli
 * sergi turu) ve diğer etkinlikler tek günlüktür.
 */
export function kulturListingToEvent(
  listing: KulturListing,
  dates: { startDate: string; endDate?: string; time?: string }
): CultureEvent | null {
  const types = listing.event_listing_type ?? [];
  if (types.includes(KULTUR_TYPES.iptal) || types.includes(KULTUR_TYPES.ertelendi)) return null;
  const kind: CultureEventKind | null = types.includes(KULTUR_TYPES.sergi)
    ? 'sergi'
    : types.includes(KULTUR_TYPES.tiyatro)
      ? 'tiyatro'
      : null;
  if (!kind) return null;
  const openEnded = kind === 'sergi' && !dates.endDate && !dates.time;
  const venue = decodeHtml(
    listing._embedded?.['wp:term']?.flat().find((t) => t.taxonomy === 'event_listing_category')?.name ?? ''
  );
  const media = listing._embedded?.['wp:featuredmedia']?.[0];
  const sizes = media?.media_details?.sizes;
  return {
    id: `ka-${listing.id}`,
    kind,
    title: htmlText(listing.title.rendered),
    venue,
    district: districtOf(venue),
    startDate: dates.startDate,
    endDate: openEnded
      ? OPEN_END
      : !dates.endDate || dates.endDate < dates.startDate
        ? dates.startDate
        : dates.endDate,
    openEnded,
    time: dates.time,
    audience: types.includes(KULTUR_TYPES.cocuk) ? 'cocuk' : undefined,
    soldOut: types.includes(KULTUR_TYPES.tukendi),
    free: types.includes(KULTUR_TYPES.ucretsiz),
    imageUrl: sizes?.medium_large?.source_url ?? sizes?.large?.source_url ?? media?.source_url,
    url: listing.link,
    source: 'İBB Kültür AŞ',
  };
}

/** Etkinlik verilen gün ('YYYY-MM-DD') açık/sahnede mi? */
export function isOnDate(event: CultureEvent, date: string) {
  return event.startDate <= date && date <= event.endDate;
}

/** [from, to] aralığına (iki uç dahil) değen etkinlikler; tarih, saat ve ada göre sıralı. */
export function eventsInRange(events: CultureEvent[], from: string, to: string) {
  return events
    .filter((e) => e.startDate <= to && e.endDate >= from)
    .sort(
      (a, b) =>
        a.startDate.localeCompare(b.startDate) ||
        (a.time ?? '99').localeCompare(b.time ?? '99') ||
        a.title.localeCompare(b.title, 'tr')
    );
}

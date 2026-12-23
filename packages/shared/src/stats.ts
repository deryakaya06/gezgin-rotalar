/**
 * Kişisel ziyaret istatistikleri (İstatistiklerim ekranı). Firebase'e bağımlı değildir;
 * `npm test -w @repo/shared` ile test edilir. Gün/ay/hafta günü cihazın yerel saatine göredir.
 */

export type StatsCheckIn = {
  locationId: string;
  locationName: string;
  /** Milisaniye. */
  time: number;
  points?: number;
  likeCount?: number;
  commentCount?: number;
};

export type StatsLocation = { category?: string; district?: string };

export type CountRow = { label: string; count: number };

export type VisitStats = {
  checkIns: number;
  places: number;
  districts: number;
  points: number;
  likes: number;
  comments: number;
  /** Kategoriye göre check-in sayısı, çoktan aza. */
  categories: CountRow[];
  /** En çok gidilen 5 ilçe. */
  topDistricts: CountRow[];
  /** En çok gidilen 3 mekan. */
  topPlaces: CountRow[];
  /** Son 6 ay, eskiden yeniye ("Ara 2026" gibi). */
  months: CountRow[];
  /** Pazartesi'den pazara. */
  weekdays: CountRow[];
  /** Art arda check-in yapılan en uzun gün serisi. */
  longestStreak: number;
};

const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const WEEKDAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const MONTH_COUNT = 6;

function countBy(values: string[]): CountRow[] {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'tr'));
}

/** Yerel takvim günü numarası (gün farkı hesaplamak için; yaz saati kaymasına dayanıklı). */
function localDayNumber(time: number) {
  const d = new Date(time);
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

export function computeVisitStats(
  checkIns: StatsCheckIn[],
  locations: ReadonlyMap<string, StatsLocation>,
  now = Date.now()
): VisitStats {
  const located = checkIns.map((c) => ({ ...c, location: locations.get(c.locationId) }));

  const current = new Date(now);
  const months: CountRow[] = [];
  const monthIndex = new Map<string, number>();
  for (let i = MONTH_COUNT - 1; i >= 0; i--) {
    const d = new Date(current.getFullYear(), current.getMonth() - i, 1);
    monthIndex.set(`${d.getFullYear()}-${d.getMonth()}`, months.length);
    months.push({ label: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`, count: 0 });
  }
  const weekdays = WEEKDAYS.map((label) => ({ label, count: 0 }));
  for (const c of checkIns) {
    const d = new Date(c.time);
    const index = monthIndex.get(`${d.getFullYear()}-${d.getMonth()}`);
    if (index !== undefined) months[index]!.count++;
    weekdays[(d.getDay() + 6) % 7]!.count++;
  }

  const days = [...new Set(checkIns.map((c) => localDayNumber(c.time)))].sort((a, b) => a - b);
  let longestStreak = days.length > 0 ? 1 : 0;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    run = days[i] === days[i - 1]! + 1 ? run + 1 : 1;
    longestStreak = Math.max(longestStreak, run);
  }

  return {
    checkIns: checkIns.length,
    places: new Set(checkIns.map((c) => c.locationId)).size,
    districts: new Set(located.flatMap((c) => (c.location?.district ? [c.location.district] : []))).size,
    points: checkIns.reduce((sum, c) => sum + (c.points ?? 0), 0),
    likes: checkIns.reduce((sum, c) => sum + (c.likeCount ?? 0), 0),
    comments: checkIns.reduce((sum, c) => sum + (c.commentCount ?? 0), 0),
    categories: countBy(located.map((c) => c.location?.category ?? 'Diğer')),
    topDistricts: countBy(located.flatMap((c) => (c.location?.district ? [c.location.district] : []))).slice(0, 5),
    topPlaces: countBy(checkIns.map((c) => c.locationName)).slice(0, 3),
    months,
    weekdays,
    longestStreak,
  };
}

/**
 * Öneri modelinin zevk profilini ("cat:Müze" → ağırlık) okunur paylara çevirir:
 * yalnızca kategoriler, toplamı 1, büyükten küçüğe.
 */
export function tasteShares(profile: ReadonlyMap<string, number>, prefix: 'cat:' | 'dist:' = 'cat:') {
  const rows = [...profile.entries()].filter(([key, value]) => key.startsWith(prefix) && value > 0);
  const total = rows.reduce((sum, [, value]) => sum + value, 0);
  return rows
    .map(([key, value]) => ({ label: key.slice(prefix.length), share: total > 0 ? value / total : 0 }))
    .sort((a, b) => b.share - a.share);
}

// ---------------------------------------------------------------- Gezgin Wrapped

export type WrappedCheckIn = StatsCheckIn & { taggedUserIds?: string[] };

export type GezginWrapped = {
  year: number;
  stats: VisitStats;
  /** Yılın en çok check-in yapılan ayı, ör. "Ekim". */
  busiestMonth: CountRow | null;
  /** Yerel saatle 22.00–04.00 arası check-in sayısı. */
  nightCheckIns: number;
  /** Bu yıl ilk kez gidilen mekan sayısı (yıl öncesinde gidilmemiş). */
  newPlaces: number;
  /** Mekanların yüzde kaçı gezildi (0–100). */
  explored: number;
  /** En çok birlikte etiketlenen kişi ve sayısı. */
  topCompanion: { userId: string; count: number } | null;
  /** En sevilen kategoriye göre gezgin tipi. */
  persona: { title: string; description: string };
  first: WrappedCheckIn | null;
};

const MONTH_NAMES = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

const PERSONAS: Record<string, { title: string; description: string }> = {
  Müze: { title: 'Kültür Avcısı', description: 'Müzeler senin ikinci evin oldu.' },
  Tarihi: { title: 'Zaman Yolcusu', description: 'Şehrin tarihini adım adım dolaştın.' },
  Park: { title: 'Doğa Ruhu', description: 'Yeşili bulduğun her yerde soluklandın.' },
  Manzara: { title: 'Manzara Tutkunu', description: 'En güzel seyirlik noktalar senden sorulur.' },
  Çarşı: { title: 'Çarşı Kurdu', description: 'Hanların ve çarşıların dilinden anlıyorsun.' },
  Sokak: { title: 'Sokak Kaşifi', description: 'Ara sokakların gizli köşelerini buldun.' },
  Ada: { title: 'Ada Sevdalısı', description: 'Vapur sesi sana tatil demek.' },
  Kafe: { title: 'Kahve Tutkunu', description: 'Rotanı kahve molaları çizdi.' },
  Restoran: { title: 'Gurme Gezgin', description: 'Rotanı lezzet durakları çizdi.' },
};
const DEFAULT_PERSONA = { title: 'Şehir Gezgini', description: 'İstanbul’un dört bir yanını keşfettin.' };

/**
 * Yıl sonu özeti: yalnızca o yılın check-in'leri (yerel saate göre) sayılır. allCheckIns,
 * "ilk kez gidilen" mekanları bulmak için önceki yılları da içerebilir.
 */
export function computeWrapped(
  allCheckIns: WrappedCheckIn[],
  locations: ReadonlyMap<string, StatsLocation>,
  year: number
): GezginWrapped {
  const start = new Date(year, 0, 1).getTime();
  const end = new Date(year + 1, 0, 1).getTime();
  const inYear = allCheckIns.filter((c) => c.time >= start && c.time < end).sort((a, b) => a.time - b.time);
  const before = new Set(allCheckIns.filter((c) => c.time < start).map((c) => c.locationId));

  // computeVisitStats'ın ay listesi "şimdi"ye göre son 6 aydır; yılın sonuna göre hesaplanır.
  const stats = computeVisitStats(inYear, locations, Math.min(Date.now(), end - 1));

  const monthCounts = MONTH_NAMES.map((label) => ({ label, count: 0 }));
  for (const c of inYear) monthCounts[new Date(c.time).getMonth()]!.count++;
  const busiest = monthCounts.reduce<CountRow | null>((best, m) => (m.count > (best?.count ?? 0) ? m : best), null);

  const companions = countBy(inYear.flatMap((c) => c.taggedUserIds ?? []));
  const favourite = stats.categories.find((c) => c.label !== 'Diğer')?.label;

  return {
    year,
    stats,
    busiestMonth: busiest,
    nightCheckIns: inYear.filter((c) => {
      const hour = new Date(c.time).getHours();
      return hour >= 22 || hour < 4;
    }).length,
    newPlaces: new Set(inYear.map((c) => c.locationId).filter((id) => !before.has(id))).size,
    explored: locations.size ? Math.round((stats.places / locations.size) * 100) : 0,
    topCompanion: companions[0] ? { userId: companions[0].label, count: companions[0].count } : null,
    persona: (favourite && PERSONAS[favourite]) || DEFAULT_PERSONA,
    first: inYear[0] ?? null,
  };
}

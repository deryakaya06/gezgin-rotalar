/**
 * Gezi planındaki durakları en kısa yürüme sırasına dizer (açık uçlu gezgin satıcı problemi:
 * başlangıca geri dönülmez).
 *
 *  - Kesin çözüm: Held-Karp dinamik programlaması, O(n² · 2ⁿ). Plan en fazla 10 durak
 *    olduğu için (2¹⁰ · 10² ≈ 100 bin adım) telefonda anında biter.
 *  - Sezgisel çözüm: en yakın komşu ile başlayıp 2-opt iyileştirmesi. Çok duraklı rotalar
 *    için hızlıdır ve kesin çözümle karşılaştırılarak kalitesi gösterilir.
 *
 * Mesafeler haversine formülüyle kuş uçuşu hesaplanır; yürüme mesafesi için sokak
 * dolambacını yaklaşık karşılayan bir katsayı uygulanır.
 */

export type Point = { latitude: number; longitude: number };

const EARTH_RADIUS_KM = 6371;
/** Kuş uçuşu mesafeyi yaklaşık yürüme mesafesine çeviren katsayı (sokaklar düz değil). */
export const WALKING_DETOUR = 1.3;
/** Ortalama yürüme hızı (km/sa). */
export const WALKING_SPEED_KMH = 4.5;
/** Kesin çözümün kullanılacağı en fazla durak sayısı. */
export const EXACT_LIMIT = 12;

/** İki nokta arası kuş uçuşu mesafe (km). */
export function haversineKm(a: Point, b: Point) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function distanceMatrix(points: Point[]) {
  return points.map((a) => points.map((b) => haversineKm(a, b)));
}

/** Verilen sıradaki rotanın uzunluğu (km, kuş uçuşu). */
export function pathLength(order: number[], dist: number[][]) {
  let total = 0;
  for (let i = 1; i < order.length; i++) total += dist[order[i - 1]!]![order[i]!]!;
  return total;
}

/** Yürüme süresi tahmini (dakika), kuş uçuşu km'den. */
export function walkingMinutes(km: number) {
  return Math.round(((km * WALKING_DETOUR) / WALKING_SPEED_KMH) * 60);
}

/**
 * En yakın komşu: her adımda henüz gidilmemiş en yakın durağa geçilir.
 * start verilirse oradan, verilmezse her başlangıç denenip en kısası seçilir.
 */
export function nearestNeighbor(dist: number[][], start?: number): number[] {
  const n = dist.length;
  if (n === 0) return [];
  const starts = start === undefined ? [...Array(n).keys()] : [start];
  let best: number[] = [];
  let bestLength = Infinity;
  for (const s of starts) {
    const order = [s];
    const visited = new Set(order);
    while (order.length < n) {
      const last = order[order.length - 1]!;
      let next = -1;
      for (let j = 0; j < n; j++) {
        if (!visited.has(j) && (next === -1 || dist[last]![j]! < dist[last]![next]!)) next = j;
      }
      order.push(next);
      visited.add(next);
    }
    const length = pathLength(order, dist);
    if (length < bestLength) {
      best = order;
      bestLength = length;
    }
  }
  return best;
}

/**
 * 2-opt: rotadaki iki kenarı kaldırıp aradaki parçayı ters çevirmek rotayı kısaltıyorsa
 * uygular; hiçbir iyileştirme kalmayana kadar tekrarlar. fixedStart ise ilk durak yerinde kalır.
 */
export function twoOpt(initial: number[], dist: number[][], fixedStart = false): number[] {
  const order = [...initial];
  const n = order.length;
  const d = (a: number, b: number) => dist[order[a]!]![order[b]!]!;
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = fixedStart ? 1 : 0; i < n - 1; i++) {
      for (let k = i + 1; k < n; k++) {
        // i..k parçası ters çevrilir. Açık rotada uçlardaki kenarlar yoksa 0 sayılır.
        const before = (i > 0 ? d(i - 1, i) : 0) + (k < n - 1 ? d(k, k + 1) : 0);
        const after = (i > 0 ? d(i - 1, k) : 0) + (k < n - 1 ? d(i, k + 1) : 0);
        if (after < before - 1e-9) {
          order.splice(i, k - i + 1, ...order.slice(i, k + 1).reverse());
          improved = true;
        }
      }
    }
  }
  return order;
}

/**
 * Held-Karp: dp[S][j] = S kümesindeki durakları gezip j'de biten en kısa yol.
 * Açık uçlu rota için her duraktan (ya da yalnızca start'tan) başlanabilir.
 */
export function heldKarp(dist: number[][], start?: number): number[] {
  const n = dist.length;
  if (n <= 1) return n === 1 ? [0] : [];
  if (n > EXACT_LIMIT) throw new Error(`Kesin çözüm en fazla ${EXACT_LIMIT} durak için`);
  const full = (1 << n) - 1;
  const dp = Array.from({ length: 1 << n }, () => new Float64Array(n).fill(Infinity));
  const parent = Array.from({ length: 1 << n }, () => new Int8Array(n).fill(-1));
  for (let j = 0; j < n; j++) if (start === undefined || start === j) dp[1 << j]![j] = 0;

  for (let mask = 1; mask <= full; mask++) {
    for (let j = 0; j < n; j++) {
      const current = dp[mask]![j]!;
      if (current === Infinity || !(mask & (1 << j))) continue;
      for (let k = 0; k < n; k++) {
        if (mask & (1 << k)) continue;
        const nextMask = mask | (1 << k);
        const candidate = current + dist[j]![k]!;
        if (candidate < dp[nextMask]![k]!) {
          dp[nextMask]![k] = candidate;
          parent[nextMask]![k] = j;
        }
      }
    }
  }

  let end = 0;
  for (let j = 1; j < n; j++) if (dp[full]![j]! < dp[full]![end]!) end = j;
  const order: number[] = [];
  let mask = full;
  let node = end;
  while (node !== -1) {
    order.push(node);
    const previous = parent[mask]![node]!;
    mask &= ~(1 << node);
    node = previous;
  }
  return order.reverse();
}

export type OptimizedRoute = {
  /** Girdi dizisindeki indekslerin yeni sırası. */
  order: number[];
  /** Mevcut sıradaki uzunluk (km, kuş uçuşu). */
  originalKm: number;
  optimizedKm: number;
  /** Sezgisel (en yakın komşu + 2-opt) çözümün uzunluğu; kesin çözümle karşılaştırma için. */
  heuristicKm: number;
  method: 'kesin' | 'sezgisel';
};

/**
 * Durakları en kısa sıraya dizer. keepFirst ise ilk durak başlangıç olarak sabit kalır
 * (ör. kullanıcı oteline yakın yerden başlamak istiyor).
 */
export function optimizeRoute(points: Point[], options: { keepFirst?: boolean } = {}): OptimizedRoute {
  const dist = distanceMatrix(points);
  const start = options.keepFirst ? 0 : undefined;
  const identity = [...points.keys()];
  const heuristic = twoOpt(nearestNeighbor(dist, start), dist, options.keepFirst);
  const exact = points.length <= EXACT_LIMIT ? heldKarp(dist, start) : null;
  const order = exact ?? heuristic;
  return {
    order,
    originalKm: pathLength(identity, dist),
    optimizedKm: pathLength(order, dist),
    heuristicKm: pathLength(heuristic, dist),
    method: exact ? 'kesin' : 'sezgisel',
  };
}

/** Mekanda ortalama geçirilen süre (dakika), kategoriye göre. */
export const VISIT_MINUTES: Record<string, number> = {
  Tarihi: 60,
  Müze: 90,
  Park: 45,
  Manzara: 30,
  Çarşı: 60,
  Sokak: 45,
  Ada: 180,
  Kafe: 40,
  Restoran: 75,
};
export const DEFAULT_VISIT_MINUTES = 45;
/** Bu mesafeden (kuş uçuşu km) uzun ayaklar yürünmez, toplu taşımayla gidilir sayılır. */
export const TRANSIT_THRESHOLD_KM = 2;
/** Şehir içi toplu taşıma ortalama hızı (km/sa) ve durak/aktarma bekleme süresi (dk). */
export const TRANSIT_SPEED_KMH = 18;
export const TRANSIT_WAIT_MINUTES = 10;

export type TripStop = { coordinates?: Point | null; category?: string | null };

export type TripLeg = {
  /** Kuş uçuşu mesafe (km). */
  km: number;
  mode: 'yürüyüş' | 'toplu taşıma';
  minutes: number;
};

export type TripEstimate = {
  /** legs[i]: i. duraktan i+1. durağa geçiş; konumu olmayan durak varsa null. */
  legs: (TripLeg | null)[];
  walkKm: number;
  transitKm: number;
  travelMinutes: number;
  visitMinutes: number;
  totalMinutes: number;
};

export function legEstimate(km: number): TripLeg {
  if (km > TRANSIT_THRESHOLD_KM) {
    const minutes = Math.round(((km * WALKING_DETOUR) / TRANSIT_SPEED_KMH) * 60) + TRANSIT_WAIT_MINUTES;
    return { km, mode: 'toplu taşıma', minutes };
  }
  return { km, mode: 'yürüyüş', minutes: walkingMinutes(km) };
}

/**
 * Verilen sıradaki gezinin tahmini süresi: duraklar arası geçiş + mekanlarda geçen süre.
 * Konumu olmayan durağın ayağı null'dur; ondan sonraki konumlu durağa geçiş, konumu bilinen
 * bir önceki duraktan hesaplanır (haritadaki çizgiyle aynı: A, X, B → A'dan B'ye).
 */
export function estimateTrip(stops: TripStop[]): TripEstimate {
  const legs: (TripLeg | null)[] = [];
  let walkKm = 0;
  let transitKm = 0;
  let travelMinutes = 0;
  let previous = stops[0]?.coordinates ?? null;
  for (let i = 1; i < stops.length; i++) {
    const a = previous;
    const b = stops[i]!.coordinates;
    if (b) previous = b;
    if (!a || !b) {
      legs.push(null);
      continue;
    }
    const leg = legEstimate(haversineKm(a, b));
    legs.push(leg);
    travelMinutes += leg.minutes;
    if (leg.mode === 'yürüyüş') walkKm += leg.km;
    else transitKm += leg.km;
  }
  const visitMinutes = stops.reduce(
    (sum, stop) => sum + ((stop.category && VISIT_MINUTES[stop.category]) || DEFAULT_VISIT_MINUTES),
    0,
  );
  return { legs, walkKm, transitKm, travelMinutes, visitMinutes, totalMinutes: travelMinutes + visitMinutes };
}

/** 200 -> "3 sa 20 dk", 45 -> "45 dk", 120 -> "2 sa". */
export function formatMinutes(minutes: number) {
  const m = Math.max(0, Math.round(minutes));
  const hours = Math.floor(m / 60);
  const rest = m % 60;
  if (hours === 0) return `${rest} dk`;
  return rest === 0 ? `${hours} sa` : `${hours} sa ${rest} dk`;
}

// ---------------------------------------------------------------- Sürpriz Rota

/**
 * Sürpriz Rota: kişisel öneri puanlarından (recommend.ts) yola çıkıp yürünebilir, çeşitli ve
 * havaya uygun 3–4 duraklı bir gezi kurar.
 *
 *  1. Puan ayarı: hava kötüyse kapalı mekanlar öne çıkar; yeterli kapalı aday varsa açık hava
 *     mekanları (park, ada, manzara, sokak) hiç seçilmez, yoksa puanları düşürülür.
 *  2. Başlangıç: en iyi adaylar arasından puanla orantılı rastgele seçilir (her istekte başka
 *     bir sürpriz; aynı tohumla aynı sonuç, testler için).
 *  3. Diğer duraklar: puan − uzaklık cezası − aynı kategori cezası en yüksek olan, rotaya en fazla
 *     maxLegKm uzaklıktaki aday (yoksa sınır gevşetilir).
 *  4. Sıra: optimizeRoute ile en kısa yürüme sırası.
 */
export type SurpriseCandidate = {
  id: string;
  category?: string;
  district?: string;
  coordinates?: Point | null;
  /** Öneri puanı, 0–1. */
  score: number;
};

export type SurpriseOptions = {
  /** Durak sayısı (varsayılan 3). */
  stops?: number;
  /** Yağış, kar, fırtına gibi dışarıda gezmeye uygun olmayan hava. */
  badWeather?: boolean;
  /** Rastgele seçimin tohumu; her "başka bir sürpriz" isteğinde değişir. */
  seed?: number;
  /** Bir durağın rotadaki en yakın durağa uzaklığı için üst sınır (km, kuş uçuşu). */
  maxLegKm?: number;
  /** Başlangıç durağının seçileceği en iyi aday sayısı. */
  anchorPool?: number;
};

export type SurpriseRoute = {
  /** Gezi sırasına göre durak id'leri. */
  ids: string[];
  estimate: TripEstimate;
  /** Hava yüzünden puanlar ayarlandı mı. */
  weatherAdjusted: boolean;
};

/** Hava kötüyken tercih edilen kapalı mekan kategorileri. */
export const INDOOR_CATEGORIES = ['Müze', 'Çarşı', 'Kafe', 'Restoran'];
/** Hava kötüyken geri düşen açık hava kategorileri. */
export const OUTDOOR_CATEGORIES = ['Park', 'Ada', 'Manzara', 'Sokak'];

const DISTANCE_PENALTY_PER_KM = 0.08;
const SAME_CATEGORY_FACTOR = 0.6;

/** Küçük, tohumlanabilir rastgele sayı üreteci (mulberry32). */
export function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function weatherAdjustedScore(candidate: SurpriseCandidate, badWeather: boolean) {
  if (!badWeather) return candidate.score;
  if (candidate.category && INDOOR_CATEGORIES.includes(candidate.category)) return candidate.score * 1.3;
  if (candidate.category && OUTDOOR_CATEGORIES.includes(candidate.category)) return candidate.score * 0.4;
  return candidate.score;
}

export function surpriseRoute(candidates: SurpriseCandidate[], options: SurpriseOptions = {}): SurpriseRoute | null {
  const stops = options.stops ?? 3;
  const badWeather = !!options.badWeather;
  const maxLegKm = options.maxLegKm ?? 3;
  const random = seededRandom(options.seed ?? Date.now());

  const located = candidates.filter((c): c is SurpriseCandidate & { coordinates: Point } => !!c.coordinates);
  // Kötü havada yeterince kapalı/nötr aday varsa açık hava mekanları hiç seçilmez.
  const sheltered = located.filter((c) => !c.category || !OUTDOOR_CATEGORIES.includes(c.category));
  const pool = (badWeather && sheltered.length >= stops ? sheltered : located)
    .map((c) => ({ ...c, adjusted: weatherAdjustedScore(c, badWeather) }))
    .sort((a, b) => b.adjusted - a.adjusted || a.id.localeCompare(b.id));
  if (pool.length < 2) return null;

  // 2. Başlangıç: en iyi adaylardan puanın karesiyle orantılı rastgele seçim.
  const top = pool.slice(0, options.anchorPool ?? 6);
  const weights = top.map((c) => Math.max(c.adjusted, 0.01) ** 2);
  let pick = random() * weights.reduce((sum, w) => sum + w, 0);
  let anchorIndex = 0;
  while (anchorIndex < top.length - 1 && pick >= weights[anchorIndex]!) {
    pick -= weights[anchorIndex]!;
    anchorIndex++;
  }
  const route = [top[anchorIndex]!];

  // 3. Yakın, çeşitli ve iyi puanlı duraklar.
  for (let limit = maxLegKm; route.length < Math.min(stops, pool.length); ) {
    let best: (typeof pool)[number] | null = null;
    let bestValue = -Infinity;
    for (const candidate of pool) {
      if (route.some((r) => r.id === candidate.id)) continue;
      const nearest = Math.min(...route.map((r) => haversineKm(r.coordinates, candidate.coordinates)));
      if (nearest > limit) continue;
      const sameCategory = route.some((r) => r.category && r.category === candidate.category);
      const value =
        candidate.adjusted * (sameCategory ? SAME_CATEGORY_FACTOR : 1) -
        DISTANCE_PENALTY_PER_KM * nearest +
        random() * 0.02; // eşit adaylar arasında küçük bir sürpriz
      if (value > bestValue) {
        bestValue = value;
        best = candidate;
      }
    }
    if (best) route.push(best);
    else if (limit < 50) limit *= 2; // yakında aday yoksa sınır gevşetilir
    else break;
  }

  // 4. En kısa yürüme sırası.
  const optimized = optimizeRoute(route.map((r) => r.coordinates));
  const ordered = optimized.order.map((i) => route[i]!);
  return {
    ids: ordered.map((r) => r.id),
    estimate: estimateTrip(ordered.map((r) => ({ coordinates: r.coordinates, category: r.category }))),
    weatherAdjusted: badWeather,
  };
}

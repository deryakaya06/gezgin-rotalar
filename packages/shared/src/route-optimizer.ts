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

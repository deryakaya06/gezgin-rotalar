/**
 * Cihazda çalışan öneri motoru (Spark planında sunucu tarafı kod çalıştıramıyoruz).
 *
 * Girdi, son check-in'lerden çıkarılan örtük geri bildirimdir: "kullanıcı u, mekan i'ye gitti".
 * Üç sinyal birleştirilir (hibrit öneri sistemi):
 *
 *  1. İşbirlikçi filtreleme (item-based collaborative filtering): kullanıcı × mekan matrisinden
 *     mekan-mekan kosinüs benzerliği hesaplanır; az ortak ziyaretçisi olan çiftlerin benzerliği
 *     "shrinkage" ile küçültülür. Kullanıcının gittiği mekanlara benzeyen mekanlar puan alır.
 *  2. İçerik tabanlı filtreleme: her mekan kategori/ilçe/ücretsiz özelliklerinden TF-IDF
 *     ağırlıklı bir vektördür. Kullanıcının gittiği mekanların vektörlerinin ağırlıklı toplamı
 *     onun "zevk profili"dir; aday mekanla profil arasındaki kosinüs benzerliği puandır.
 *  3. Popülerlik ve kalite: son dönemde kaç farklı kişinin gittiği (log ölçekli) ve mekan puanı.
 *
 * Eski ziyaretler zaman çürümesiyle (yarı ömür) daha az ağırlık taşır; aynı mekana tekrar
 * gitmenin etkisi log(1+x) ile yumuşatılır. Her öneri, hangi sinyalden geldiğini anlatan
 * gerekçelerle döner. evaluateHitRate, modeli "birini dışarıda bırak" yöntemiyle ölçer.
 *
 * Bu dosya Firebase'e ve React'e bağımlı değildir; `npm test -w @repo/shared` ile test edilir.
 */

/** Bir check-in'den çıkarılan etkileşim. time: milisaniye. */
export type Interaction = { userId: string; locationId: string; time: number };

/** Önerinin ihtiyaç duyduğu mekan bilgisi. */
export type ItemInfo = {
  id: string;
  name?: string;
  category?: string;
  district?: string;
  rating?: number;
  isFree?: boolean;
};

export type SparseVector = Map<string, number>;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Bir ziyaretin ağırlığı bu kadar günde yarıya iner. */
export const DEFAULT_HALF_LIFE_DAYS = 60;

/** Az ortak ziyaretçili mekan çiftlerinin benzerliğini küçülten sabit: sim · n / (n + λ). */
export const DEFAULT_SHRINKAGE = 2;

// ---------------------------------------------------------------- vektör işlemleri

export function dot(a: SparseVector, b: SparseVector) {
  // Küçük vektör üzerinde dönmek yeterli.
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let sum = 0;
  for (const [key, value] of small) {
    const other = large.get(key);
    if (other !== undefined) sum += value * other;
  }
  return sum;
}

export function norm(a: SparseVector) {
  let sum = 0;
  for (const value of a.values()) sum += value * value;
  return Math.sqrt(sum);
}

/** Kosinüs benzerliği; boş vektörde 0. */
export function cosine(a: SparseVector, b: SparseVector) {
  const denominator = norm(a) * norm(b);
  return denominator === 0 ? 0 : dot(a, b) / denominator;
}

function addTo(target: SparseVector, key: string, value: number) {
  target.set(key, (target.get(key) ?? 0) + value);
}

// ---------------------------------------------------------------- etkileşim matrisi

/**
 * Kullanıcı × mekan matrisi (seyrek). Her ziyaret 0.5^(yaş/yarıÖmür) ağırlık katar,
 * sonra toplam log(1+x) ile yumuşatılır: 1 ziyaret ≈ 0.69, 3 ziyaret ≈ 1.39.
 */
export function buildUserItemMatrix(
  interactions: Interaction[],
  now: number,
  halfLifeDays = DEFAULT_HALF_LIFE_DAYS
): Map<string, SparseVector> {
  const matrix = new Map<string, SparseVector>();
  for (const { userId, locationId, time } of interactions) {
    const ageDays = Math.max(0, now - time) / DAY_MS;
    const weight = Math.pow(0.5, ageDays / halfLifeDays);
    let row = matrix.get(userId);
    if (!row) matrix.set(userId, (row = new Map()));
    addTo(row, locationId, weight);
  }
  for (const row of matrix.values()) {
    for (const [key, value] of row) row.set(key, Math.log1p(value));
  }
  return matrix;
}

/**
 * Mekan-mekan kosinüs benzerliği (mekanlar, ziyaretçi vektörleriyle temsil edilir).
 * Yalnızca en az bir ortak ziyaretçisi olan çiftler hesaplanır.
 */
export function itemSimilarities(
  matrix: Map<string, SparseVector>,
  shrinkage = DEFAULT_SHRINKAGE
): Map<string, SparseVector> {
  const dots = new Map<string, SparseVector>();
  const counts = new Map<string, SparseVector>();
  const squares = new Map<string, number>();

  for (const row of matrix.values()) {
    const entries = [...row];
    for (const [item, weight] of entries) {
      squares.set(item, (squares.get(item) ?? 0) + weight * weight);
    }
    for (let x = 0; x < entries.length; x++) {
      for (let y = x + 1; y < entries.length; y++) {
        const [a, wa] = entries[x]!;
        const [b, wb] = entries[y]!;
        for (const [from, to] of [[a, b], [b, a]] as const) {
          if (!dots.has(from)) {
            dots.set(from, new Map());
            counts.set(from, new Map());
          }
          addTo(dots.get(from)!, to, wa * wb);
          addTo(counts.get(from)!, to, 1);
        }
      }
    }
  }

  const similarities = new Map<string, SparseVector>();
  for (const [a, row] of dots) {
    const sims: SparseVector = new Map();
    for (const [b, product] of row) {
      const n = counts.get(a)!.get(b)!;
      const sim = (product / Math.sqrt(squares.get(a)! * squares.get(b)!)) * (n / (n + shrinkage));
      if (sim > 0) sims.set(b, sim);
    }
    similarities.set(a, sims);
  }
  return similarities;
}

// ---------------------------------------------------------------- içerik (TF-IDF)

/** Özellik başına taban ağırlık: kategori zevki ilçeden, ilçe ücretsiz girişten önemli. */
const FEATURE_WEIGHTS = { cat: 1, dist: 0.6, free: 0.3 } as const;

export function itemFeatures(item: ItemInfo): string[] {
  const features: string[] = [];
  if (item.category) features.push(`cat:${item.category}`);
  if (item.district) features.push(`dist:${item.district}`);
  if (item.isFree) features.push('free');
  return features;
}

/** Ters belge sıklığı: nadir özellik (ör. az mekanı olan ilçe) daha ayırt edicidir. */
export function inverseDocumentFrequency(items: ItemInfo[]): Map<string, number> {
  const df = new Map<string, number>();
  for (const item of items) for (const f of itemFeatures(item)) df.set(f, (df.get(f) ?? 0) + 1);
  const idf = new Map<string, number>();
  for (const [f, count] of df) idf.set(f, Math.log((items.length + 1) / (count + 1)) + 1);
  return idf;
}

export function featureVector(item: ItemInfo, idf: Map<string, number>): SparseVector {
  const vector: SparseVector = new Map();
  for (const f of itemFeatures(item)) {
    const base = FEATURE_WEIGHTS[f.split(':')[0] as keyof typeof FEATURE_WEIGHTS] ?? 1;
    vector.set(f, base * (idf.get(f) ?? 1));
  }
  return vector;
}

/** Kullanıcının zevk profili: gittiği mekanların özellik vektörlerinin ağırlıklı toplamı. */
export function tasteProfile(
  userRow: SparseVector | undefined,
  itemVectors: Map<string, SparseVector>
): SparseVector {
  const profile: SparseVector = new Map();
  for (const [itemId, weight] of userRow ?? []) {
    for (const [f, value] of itemVectors.get(itemId) ?? []) addTo(profile, f, weight * value);
  }
  return profile;
}

/** Profilde en ağır kategori ("Müze" gibi); yoksa null. */
export function topCategory(profile: SparseVector): string | null {
  let best: [string, number] | null = null;
  for (const [f, value] of profile) {
    if (f.startsWith('cat:') && (!best || value > best[1])) best = [f.slice(4), value];
  }
  return best?.[0] ?? null;
}

// ---------------------------------------------------------------- model

/** Eğitilmiş (matrisleri hesaplanmış) model; aynı veriyle birden çok öneri için bir kez kurulur. */
export type RecommenderModel = {
  now: number;
  matrix: Map<string, SparseVector>;
  similarities: Map<string, SparseVector>;
  itemsById: Map<string, ItemInfo>;
  itemVectors: Map<string, SparseVector>;
  /** Mekanı son dönemde ziyaret eden farklı kişi sayısı. */
  visitors: Map<string, number>;
  maxVisitors: number;
};

export function trainRecommender(
  interactions: Interaction[],
  items: ItemInfo[],
  now: number,
  options: { halfLifeDays?: number; shrinkage?: number } = {}
): RecommenderModel {
  const matrix = buildUserItemMatrix(interactions, now, options.halfLifeDays);
  const idf = inverseDocumentFrequency(items);
  const visitors = new Map<string, number>();
  for (const row of matrix.values()) for (const item of row.keys()) addTo(visitors, item, 1);
  return {
    now,
    matrix,
    similarities: itemSimilarities(matrix, options.shrinkage),
    itemsById: new Map(items.map((i) => [i.id, i])),
    itemVectors: new Map(items.map((i) => [i.id, featureVector(i, idf)])),
    visitors,
    maxVisitors: Math.max(0, ...visitors.values()),
  };
}

// ---------------------------------------------------------------- mekan önerisi

export type SignalWeights = {
  collaborative: number;
  content: number;
  popularity: number;
  quality: number;
};

/** Kullanıcının seçebileceği öneri stratejileri ve sinyal ağırlıkları. */
export const RECOMMENDATION_STRATEGIES = {
  karma: {
    label: 'Karma',
    description: 'Benzer gezginler, zevkin ve popülerlik birlikte',
    weights: { collaborative: 0.45, content: 0.3, popularity: 0.15, quality: 0.1 },
  },
  benzer: {
    label: 'Benzer Gezginler',
    description: 'Senin gittiğin yerlere gidenlerin sevdikleri',
    weights: { collaborative: 0.8, content: 0.1, popularity: 0.05, quality: 0.05 },
  },
  zevk: {
    label: 'Zevkime Göre',
    description: 'En çok gittiğin kategori ve ilçelere benzeyenler',
    weights: { collaborative: 0.1, content: 0.75, popularity: 0.05, quality: 0.1 },
  },
  populer: {
    label: 'Popüler',
    description: 'Son zamanlarda en çok gidilen ve en yüksek puanlı yerler',
    weights: { collaborative: 0, content: 0, popularity: 0.65, quality: 0.35 },
  },
} as const satisfies Record<string, { label: string; description: string; weights: SignalWeights }>;

export type RecommendationStrategy = keyof typeof RECOMMENDATION_STRATEGIES;

export type LocationRecommendation = {
  id: string;
  /** 0–1 arası toplam puan. */
  score: number;
  /** Her sinyalin 0–1 arası katkısı (ağırlıklandırılmadan önce). */
  parts: SignalWeights;
  reasons: string[];
};

const NEUTRAL_RATING = 3;

export function recommendLocations(
  model: RecommenderModel,
  userId: string,
  options: { weights?: SignalWeights; limit?: number; includeVisited?: boolean } = {}
): LocationRecommendation[] {
  const weights = { ...(options.weights ?? RECOMMENDATION_STRATEGIES.karma.weights) };
  const userRow = model.matrix.get(userId) ?? new Map<string, number>();
  const profile = tasteProfile(userRow, model.itemVectors);
  const favourite = topCategory(profile);

  // Soğuk başlangıç: hiç check-in'i olmayan kullanıcıda kişisel sinyal yoktur.
  if (userRow.size === 0) {
    weights.collaborative = 0;
    weights.content = 0;
    if (weights.popularity + weights.quality === 0) weights.popularity = weights.quality = 1;
  }
  const totalWeight =
    weights.collaborative + weights.content + weights.popularity + weights.quality || 1;

  type Draft = { id: string; cf: number; cfSource: string | null; content: number };
  const drafts: Draft[] = [];
  for (const item of model.itemsById.values()) {
    if (!options.includeVisited && userRow.has(item.id)) continue;
    // Tahmin: Σ benzerlik(i, j) · w(u, j), j kullanıcının gittiği mekanlar.
    let cf = 0;
    let best: [string, number] | null = null;
    const sims = model.similarities.get(item.id);
    if (sims) {
      for (const [visited, weight] of userRow) {
        const contribution = (sims.get(visited) ?? 0) * weight;
        cf += contribution;
        if (contribution > 0 && (!best || contribution > best[1])) best = [visited, contribution];
      }
    }
    drafts.push({
      id: item.id,
      cf,
      cfSource: best?.[0] ?? null,
      content: cosine(profile, model.itemVectors.get(item.id) ?? new Map()),
    });
  }

  const maxCf = Math.max(0, ...drafts.map((d) => d.cf));
  const results = drafts.map(({ id, cf, cfSource, content }): LocationRecommendation => {
    const item = model.itemsById.get(id)!;
    const parts: SignalWeights = {
      collaborative: maxCf > 0 ? cf / maxCf : 0,
      content,
      popularity:
        model.maxVisitors > 0
          ? Math.log1p(model.visitors.get(id) ?? 0) / Math.log1p(model.maxVisitors)
          : 0,
      quality: (item.rating ?? NEUTRAL_RATING) / 5,
    };
    const score =
      (weights.collaborative * parts.collaborative +
        weights.content * parts.content +
        weights.popularity * parts.popularity +
        weights.quality * parts.quality) /
      totalWeight;

    const reasons: string[] = [];
    if (weights.collaborative > 0 && parts.collaborative >= 0.2 && cfSource) {
      const source = model.itemsById.get(cfSource)?.name ?? 'gittiğin bir yer';
      reasons.push(`${source} ziyaretçileri burayı da sevdi`);
    }
    if (weights.content > 0 && parts.content >= 0.35) {
      if (item.category && item.category === favourite) reasons.push(`En sevdiğin kategori: ${item.category}`);
      else if (item.district && profile.has(`dist:${item.district}`)) reasons.push(`Sık gittiğin ilçe: ${item.district}`);
      else reasons.push('Gittiğin yerlere benziyor');
    }
    if (weights.popularity > 0 && parts.popularity >= 0.6) reasons.push('Bu ara gezginlerin gözdesi');
    if (weights.quality > 0 && (item.rating ?? 0) >= 4.6) reasons.push(`Yüksek puanlı (★ ${item.rating!.toFixed(1)})`);
    if (reasons.length === 0) reasons.push(userRow.size === 0 ? 'Yeni başlayanlar için iyi bir durak' : 'Keşfetmeye değer');

    return { id, score, parts, reasons };
  });

  return results
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, options.limit ?? 10);
}

// ---------------------------------------------------------------- kişi önerisi

export type UserSuggestion = {
  id: string;
  score: number;
  /** İki kişinin de gittiği mekan sayısı. */
  commonPlaces: number;
  reason: string;
};

/**
 * "Tanıyor olabileceğin gezginler": kullanıcı-kullanıcı benzerliği (k en yakın komşu).
 * Aynı mekanlara gitmek (%60) ve benzer zevk profiline sahip olmak (%40) birlikte sayılır.
 */
export function suggestUsers(
  model: RecommenderModel,
  userId: string,
  options: { exclude?: ReadonlySet<string>; limit?: number } = {}
): UserSuggestion[] {
  const mine = model.matrix.get(userId);
  if (!mine || mine.size === 0) return [];
  const myProfile = tasteProfile(mine, model.itemVectors);

  const results: UserSuggestion[] = [];
  for (const [otherId, row] of model.matrix) {
    if (otherId === userId || options.exclude?.has(otherId)) continue;
    const placeSimilarity = cosine(mine, row);
    const theirProfile = tasteProfile(row, model.itemVectors);
    const tasteSimilarity = cosine(myProfile, theirProfile);
    const score = 0.6 * placeSimilarity + 0.4 * tasteSimilarity;
    if (score <= 0.05) continue;
    let commonPlaces = 0;
    for (const key of row.keys()) if (mine.has(key)) commonPlaces++;
    const category = topCategory(theirProfile);
    results.push({
      id: otherId,
      score,
      commonPlaces,
      reason:
        commonPlaces > 0
          ? `${commonPlaces} ortak mekan`
          : category
            ? `O da ${category} seviyor`
            : 'Benzer rotalar',
    });
  }
  return results
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, options.limit ?? 10);
}

// ---------------------------------------------------------------- akış sıralaması

export type RankablePost = {
  userId: string;
  locationId: string;
  time: number;
  likeCount?: number;
  commentCount?: number;
};

/** Paylaşımın yarı ömrü (saat): 3 günlük paylaşım yarı tazelik puanı alır. */
const FEED_HALF_LIFE_HOURS = 72;

/**
 * "Sana göre" sıralaması: zevkine uyan mekan, sana benzeyen paylaşan, etkileşim ve tazelik.
 * Kişisel sinyal yoksa yalnızca etkileşim ve tazelik kullanılır.
 */
export function rankFeed<T extends RankablePost>(
  model: RecommenderModel,
  userId: string,
  posts: T[]
): (T & { relevance: number })[] {
  const mine = model.matrix.get(userId);
  const profile = tasteProfile(mine, model.itemVectors);
  const personal = !!mine && mine.size > 0;
  const engagement = posts.map((p) => Math.log1p((p.likeCount ?? 0) + 2 * (p.commentCount ?? 0)));
  const maxEngagement = Math.max(0, ...engagement);

  return posts
    .map((post, index) => {
      const ageHours = Math.max(0, model.now - post.time) / (60 * 60 * 1000);
      const recency = Math.pow(0.5, ageHours / FEED_HALF_LIFE_HOURS);
      const social = maxEngagement > 0 ? engagement[index]! / maxEngagement : 0;
      const relevance = personal
        ? 0.3 * cosine(profile, model.itemVectors.get(post.locationId) ?? new Map()) +
          0.2 * cosine(mine!, model.matrix.get(post.userId) ?? new Map()) +
          0.2 * social +
          0.3 * recency
        : 0.4 * social + 0.6 * recency;
      return { ...post, relevance };
    })
    .sort((a, b) => b.relevance - a.relevance || b.time - a.time);
}

// ---------------------------------------------------------------- değerlendirme

/**
 * Birini dışarıda bırak (leave-one-out) değerlendirmesi: en az iki farklı mekana gitmiş her
 * kullanıcının en son gittiği mekan saklanır, model kalan verilerle eğitilir ve saklanan
 * mekanın ilk k öneride olup olmadığına bakılır. hitRate = isabet / denenen kullanıcı.
 */
export function evaluateHitRate(
  interactions: Interaction[],
  items: ItemInfo[],
  options: { k?: number; weights?: SignalWeights; now?: number } = {}
) {
  const k = options.k ?? 5;
  const now = options.now ?? Math.max(0, ...interactions.map((i) => i.time));
  const byUser = new Map<string, Interaction[]>();
  for (const interaction of interactions) {
    const list = byUser.get(interaction.userId) ?? [];
    list.push(interaction);
    byUser.set(interaction.userId, list);
  }

  let users = 0;
  let hits = 0;
  for (const [userId, list] of byUser) {
    if (new Set(list.map((i) => i.locationId)).size < 2) continue;
    const latest = list.reduce((a, b) => (b.time > a.time ? b : a));
    const training = interactions.filter(
      (i) => !(i.userId === userId && i.locationId === latest.locationId)
    );
    const model = trainRecommender(training, items, now);
    const top = recommendLocations(model, userId, { weights: options.weights, limit: k });
    users++;
    if (top.some((r) => r.id === latest.locationId)) hits++;
  }
  return { users, hits, hitRate: users === 0 ? 0 : hits / users };
}

// ---------------------------------------------------------------- ağırlık öğrenme

/**
 * Öneri sinyallerinin ağırlıklarını veriden öğrenme (denetimli öğrenme, lojistik regresyon).
 *
 * recommend.ts dört sinyal üretir: benzer gezginler, zevke uyum, popülerlik, mekan puanı.
 * "Karma" stratejide bunların ağırlıkları elle seçilmiştir. Burada ağırlıklar veriden öğrenilir:
 *
 *  - Pozitif örnek: bir kullanıcının gerçekten gittiği mekan. Veri sızıntısı olmasın diye o
 *    ziyaret eğitim verisinden çıkarılır, model kalanla yeniden kurulur ve mekanın sinyalleri
 *    bu modelle hesaplanır ("birini dışarıda bırak").
 *  - Negatif örnek: aynı anda kullanıcının gitmediği, rastgele seçilen mekanlar
 *    (negatif örnekleme) ve kullanıcının "Bunu önerme" dediği mekanlar.
 *
 * P(gider | sinyaller) = σ(b + w·x) modeli L2 düzenlemeli gradyan inişiyle eğitilir. Pozitif
 * katsayılar normalize edilerek öneri ağırlığına dönüşür. Kişisel model, genel modelin
 * katsayılarını ön bilgi (prior) alıp kullanıcının kendi örnekleriyle ince ayar yapar.
 */

export type TrainingExample = { features: SignalWeights; label: 0 | 1 };

export type LogisticModel = {
  bias: number;
  coefficients: SignalWeights;
  /** Eğitim sonundaki ortalama log-kayıp (düzenleme hariç). */
  loss: number;
  examples: number;
};

const SIGNALS = ['collaborative', 'content', 'popularity', 'quality'] as const;

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

function score(model: Pick<LogisticModel, 'bias' | 'coefficients'>, x: SignalWeights) {
  let z = model.bias;
  for (const key of SIGNALS) z += model.coefficients[key] * x[key];
  return z;
}

/** Olasılık: bu sinyallere sahip mekana gidilme ihtimali. */
export function predict(model: Pick<LogisticModel, 'bias' | 'coefficients'>, x: SignalWeights) {
  return sigmoid(score(model, x));
}

/**
 * Toplu gradyan inişi. prior verilirse L2 cezası sıfıra değil prior katsayılarına doğru
 * çeker (az örnekli kişisel modelin genel modelden fazla sapmaması için).
 * Pozitif ve negatif örnekler sınıf dengesizliğine karşı eşit toplam ağırlık alır.
 */
export function fitLogisticRegression(
  examples: TrainingExample[],
  options: {
    epochs?: number;
    learningRate?: number;
    l2?: number;
    prior?: Pick<LogisticModel, 'bias' | 'coefficients'>;
  } = {}
): LogisticModel {
  const epochs = options.epochs ?? 500;
  const learningRate = options.learningRate ?? 0.5;
  const l2 = options.l2 ?? 0.01;
  const prior = options.prior ?? {
    bias: 0,
    coefficients: { collaborative: 0, content: 0, popularity: 0, quality: 0 },
  };
  const model = { bias: prior.bias, coefficients: { ...prior.coefficients } };

  const positives = examples.filter((e) => e.label === 1).length;
  const negatives = examples.length - positives;
  const sampleWeight = (e: TrainingExample) =>
    positives === 0 || negatives === 0 ? 1 : e.label === 1 ? examples.length / (2 * positives) : examples.length / (2 * negatives);

  const n = examples.length || 1;
  for (let epoch = 0; epoch < epochs; epoch++) {
    let gradBias = 0;
    const grad: SignalWeights = { collaborative: 0, content: 0, popularity: 0, quality: 0 };
    for (const example of examples) {
      const error = (predict(model, example.features) - example.label) * sampleWeight(example);
      gradBias += error;
      for (const key of SIGNALS) grad[key] += error * example.features[key];
    }
    model.bias -= (learningRate * gradBias) / n;
    for (const key of SIGNALS) {
      const penalty = l2 * (model.coefficients[key] - prior.coefficients[key]);
      model.coefficients[key] -= learningRate * (grad[key] / n + penalty);
    }
  }

  let loss = 0;
  for (const example of examples) {
    const p = Math.min(1 - 1e-12, Math.max(1e-12, predict(model, example.features)));
    loss -= example.label === 1 ? Math.log(p) : Math.log(1 - p);
  }
  return { ...model, loss: loss / n, examples: examples.length };
}

/** Katsayıları öneri ağırlıklarına çevirir: negatifler 0, kalanlar toplamı 1 olacak şekilde. */
export function coefficientsToWeights(coefficients: SignalWeights): SignalWeights | null {
  const positive = SIGNALS.map((key) => Math.max(0, coefficients[key]));
  const total = positive.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  return {
    collaborative: positive[0]! / total,
    content: positive[1]! / total,
    popularity: positive[2]! / total,
    quality: positive[3]! / total,
  };
}

/** Tekrarlanabilir sözde rastgele sayı üreteci (aynı veriyle aynı model). */
function seededRandom(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

/** Kullanıcının mekanları, son ziyareti önce. */
function placesByRecency(list: Interaction[]) {
  const last = new Map<string, number>();
  for (const i of list) last.set(i.locationId, Math.max(last.get(i.locationId) ?? 0, i.time));
  return [...last.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/**
 * Genel eğitim kümesi. excludeLatest ise her kullanıcının son gittiği mekan hiç kullanılmaz;
 * böylece evaluateHitRate o mekanlarla adil bir test yapabilir.
 */
export function buildTrainingExamples(
  interactions: Interaction[],
  items: ItemInfo[],
  options: {
    now?: number;
    positivesPerUser?: number;
    negativesPerPositive?: number;
    excludeLatest?: boolean;
    seed?: number;
  } = {}
): TrainingExample[] {
  const now = options.now ?? Math.max(0, ...interactions.map((i) => i.time));
  const positivesPerUser = options.positivesPerUser ?? 2;
  const negativesPerPositive = options.negativesPerPositive ?? 4;
  const random = seededRandom(options.seed ?? 7);

  // Silinmiş mekanlara ait etkileşimler modelde karşılığı olmadığı için baştan elenir
  // (aksi hâlde hedefin özellikleri bulunamaz ve eğitim çöker).
  const known = new Set(items.map((item) => item.id));
  interactions = interactions.filter((i) => known.has(i.locationId));

  const byUser = new Map<string, Interaction[]>();
  for (const i of interactions) byUser.set(i.userId, [...(byUser.get(i.userId) ?? []), i]);

  let data = interactions;
  const heldOut = new Set<string>();
  if (options.excludeLatest) {
    for (const [userId, list] of byUser) {
      const places = placesByRecency(list);
      if (places.length >= 2) heldOut.add(`${userId}|${places[0]}`);
    }
    data = interactions.filter((i) => !heldOut.has(`${i.userId}|${i.locationId}`));
  }

  const examples: TrainingExample[] = [];
  for (const [userId, list] of byUser) {
    const places = placesByRecency(list).filter((id) => !heldOut.has(`${userId}|${id}`));
    // Tek mekanlı kullanıcıda o mekan çıkarılınca kişisel sinyal kalmaz; öğretici değildir.
    if (places.length < 2) continue;
    const visited = new Set(places);
    for (const target of places.slice(0, positivesPerUser)) {
      const model = trainRecommender(
        data.filter((i) => !(i.userId === userId && i.locationId === target)),
        items,
        now
      );
      const parts = new Map(
        recommendLocations(model, userId, { includeVisited: true, limit: items.length }).map((r) => [r.id, r.parts])
      );
      const positive = parts.get(target);
      if (!positive) continue;
      examples.push({ features: positive, label: 1 });
      const candidates = items.filter((item) => !visited.has(item.id));
      for (let k = 0; k < negativesPerPositive && candidates.length > 0; k++) {
        const [negative] = candidates.splice(Math.floor(random() * candidates.length), 1);
        const features = negative && parts.get(negative.id);
        if (features) examples.push({ features, label: 0 });
      }
    }
  }
  return examples;
}

/** Bütün kullanıcıların verisinden genel ağırlıkları öğrenir. */
export function learnSignalWeights(
  interactions: Interaction[],
  items: ItemInfo[],
  options: Parameters<typeof buildTrainingExamples>[2] = {}
) {
  const model = fitLogisticRegression(buildTrainingExamples(interactions, items, options));
  return { model, weights: coefficientsToWeights(model.coefficients) };
}

/**
 * Kişisel ince ayar: kullanıcının gittiği mekanlar pozitif, "Bunu önerme" dedikleri negatif.
 * Genel model prior olarak kullanılır; örnek azsa sonuç genel modele yakın kalır.
 */
export function personalizeWeights(
  model: RecommenderModel,
  userId: string,
  general: Pick<LogisticModel, 'bias' | 'coefficients'>,
  dismissedIds: ReadonlySet<string>
) {
  const visited = model.matrix.get(userId);
  const parts = new Map(
    recommendLocations(model, userId, { includeVisited: true, limit: model.itemsById.size }).map((r) => [r.id, r.parts])
  );
  const examples: TrainingExample[] = [];
  for (const id of visited?.keys() ?? []) {
    const features = parts.get(id);
    if (features) examples.push({ features, label: 1 });
  }
  for (const id of dismissedIds) {
    const features = parts.get(id);
    if (features && !visited?.has(id)) examples.push({ features, label: 0 });
  }
  if (examples.length === 0 || !examples.some((e) => e.label === 0)) {
    return { model: { ...general, loss: 0, examples: 0 }, weights: coefficientsToWeights(general.coefficients) };
  }
  // Prior'a doğru güçlü çekim: birkaç "Bunu önerme" modeli tamamen değiştirmesin.
  const personal = fitLogisticRegression(examples, { prior: general, l2: 0.2, epochs: 300 });
  return { model: personal, weights: coefficientsToWeights(personal.coefficients) };
}

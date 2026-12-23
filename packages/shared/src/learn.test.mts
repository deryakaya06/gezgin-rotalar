// Ağırlık öğrenme (lojistik regresyon) testleri. Çalıştırma: npm test -w @repo/shared
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  RECOMMENDATION_STRATEGIES,
  buildTrainingExamples,
  coefficientsToWeights,
  evaluateHitRate,
  fitLogisticRegression,
  learnSignalWeights,
  personalizeWeights,
  predict,
  trainRecommender,
  type Interaction,
  type ItemInfo,
  type TrainingExample,
} from './recommend.ts';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 6);
const zero = { collaborative: 0, content: 0, popularity: 0, quality: 0 };

function seeded(seed: number) {
  let state = seed;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

/**
 * Zevke dayalı yapay şehir: 4 kategori × 6 mekan. Her kullanıcının favori kategorisi var ve
 * ziyaretlerinin %85'i oraya. Popülerlik zevkten bağımsız (her mekana gidiş ihtimali eşit).
 */
function tasteWorld(seed = 3) {
  const random = seeded(seed);
  const categories = ['Tarihi', 'Müze', 'Park', 'Restoran'];
  const items: ItemInfo[] = categories.flatMap((category, c) =>
    Array.from({ length: 6 }, (_, k) => ({
      id: `${category}-${k}`,
      category,
      district: `İlçe${(c + k) % 5}`,
      rating: 3.5 + random() * 1.5,
    }))
  );
  const interactions: Interaction[] = [];
  for (let u = 0; u < 40; u++) {
    const favourite = categories[u % 4]!;
    for (let v = 0; v < 6; v++) {
      const category = random() < 0.85 ? favourite : categories[Math.floor(random() * 4)]!;
      const pool = items.filter((i) => i.category === category);
      interactions.push({
        userId: `u${u}`,
        locationId: pool[Math.floor(random() * pool.length)]!.id,
        time: NOW - (6 - v) * DAY - Math.floor(random() * DAY),
      });
    }
  }
  return { items, interactions };
}

describe('lojistik regresyon', () => {
  test('ayrılabilir veride doğru sinyale pozitif katsayı verir', () => {
    const examples: TrainingExample[] = [];
    for (let i = 0; i < 50; i++) {
      const v = i / 50;
      examples.push({ features: { ...zero, content: 0.6 + v * 0.4, popularity: v }, label: 1 });
      examples.push({ features: { ...zero, content: v * 0.4, popularity: v }, label: 0 });
    }
    const model = fitLogisticRegression(examples);
    assert.ok(model.coefficients.content > 2, `content=${model.coefficients.content}`);
    assert.ok(Math.abs(model.coefficients.popularity) < model.coefficients.content / 4);
    assert.ok(predict(model, { ...zero, content: 0.9 }) > 0.8);
    assert.ok(predict(model, { ...zero, content: 0.1 }) < 0.2);
    assert.ok(model.loss < 0.3);
  });

  test('güçlü L2 prior katsayıları prior\'a yakın tutar', () => {
    const prior = { bias: 0, coefficients: { ...zero, quality: 3 } };
    const examples: TrainingExample[] = [
      { features: { ...zero, quality: 1 }, label: 0 },
      { features: { ...zero, quality: 0 }, label: 1 },
    ];
    const free = fitLogisticRegression(examples);
    const anchored = fitLogisticRegression(examples, { prior, l2: 5 });
    assert.ok(free.coefficients.quality < 0);
    assert.ok(anchored.coefficients.quality > 1.5);
  });

  test('katsayılar ağırlığa dönüşür: negatifler sıfır, toplam bir', () => {
    const weights = coefficientsToWeights({ collaborative: 2, content: 1, popularity: -3, quality: 1 })!;
    assert.equal(weights.popularity, 0);
    assert.equal(weights.collaborative, 0.5);
    assert.ok(Math.abs(Object.values(weights).reduce((a, b) => a + b, 0) - 1) < 1e-12);
    assert.equal(coefficientsToWeights({ collaborative: -1, content: 0, popularity: -1, quality: 0 }), null);
  });
});

describe('eğitim kümesi', () => {
  test('pozitif başına istenen sayıda negatif üretir, tekrarlanabilir', () => {
    const { items, interactions } = tasteWorld();
    const examples = buildTrainingExamples(interactions, items, { now: NOW, positivesPerUser: 1, negativesPerPositive: 3 });
    const positives = examples.filter((e) => e.label === 1).length;
    assert.equal(positives, 40);
    assert.equal(examples.length, 40 * 4);
    const again = buildTrainingExamples(interactions, items, { now: NOW, positivesPerUser: 1, negativesPerPositive: 3 });
    assert.deepEqual(again, examples);
  });

  test('excludeLatest son ziyaretleri eğitimden tamamen çıkarır', () => {
    const { items, interactions } = tasteWorld();
    const all = buildTrainingExamples(interactions, items, { now: NOW });
    const fair = buildTrainingExamples(interactions, items, { now: NOW, excludeLatest: true });
    assert.ok(fair.length <= all.length);
    assert.ok(fair.length > 0);
  });

  test('silinmiş mekanın etkileşimleri eğitimi çökertmez', () => {
    const { items, interactions } = tasteWorld();
    // Admin bir mekanı silmiş: etkileşimler duruyor, mekan listede yok.
    const deleted = interactions[0]!.locationId;
    const remaining = items.filter((item) => item.id !== deleted);
    const examples = buildTrainingExamples(interactions, remaining, { now: NOW });
    assert.ok(examples.length > 0);
    assert.ok(examples.every((e) => e.features !== undefined));
    assert.doesNotThrow(() => learnSignalWeights(interactions, remaining, { now: NOW }));
  });
});

describe('öğrenilen ağırlıklar', () => {
  const { items, interactions } = tasteWorld();

  test('zevke dayalı veride zevk ve benzer gezgin sinyallerini popülerlikten üstün tutar', () => {
    const { weights } = learnSignalWeights(interactions, items, { now: NOW });
    assert.ok(weights);
    assert.ok(weights.content + weights.collaborative > weights.popularity + weights.quality, JSON.stringify(weights));
  });

  test('adil testte (son ziyaretler gizli) popüler stratejiden iyi isabet', () => {
    const { weights } = learnSignalWeights(interactions, items, { now: NOW, excludeLatest: true });
    const learned = evaluateHitRate(interactions, items, { k: 5, weights: weights!, now: NOW });
    const popular = evaluateHitRate(interactions, items, {
      k: 5,
      weights: RECOMMENDATION_STRATEGIES.populer.weights,
      now: NOW,
    });
    assert.ok(learned.hitRate > popular.hitRate, `öğrenilen=${learned.hitRate} popüler=${popular.hitRate}`);
  });

  test('"Bunu önerme" denen popüler yerler kişisel modelde popülerliğin ağırlığını düşürür', () => {
    const model = trainRecommender(interactions, items, NOW);
    const general = { bias: -1, coefficients: { collaborative: 1, content: 1, popularity: 1, quality: 0.5 } };
    const mostPopular = [...model.visitors.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id)
      .filter((id) => !model.matrix.get('u0')!.has(id))
      .slice(0, 5);
    const personal = personalizeWeights(model, 'u0', general, new Set(mostPopular));
    const baseline = coefficientsToWeights(general.coefficients)!;
    assert.ok(personal.weights!.popularity < baseline.popularity, JSON.stringify(personal.weights));
  });

  test('hiç "Bunu önerme" yoksa genel model aynen kullanılır', () => {
    const model = trainRecommender(interactions, items, NOW);
    const general = { bias: 0, coefficients: { collaborative: 1, content: 1, popularity: 0, quality: 0 } };
    assert.deepEqual(personalizeWeights(model, 'u0', general, new Set()).weights, coefficientsToWeights(general.coefficients));
  });
});

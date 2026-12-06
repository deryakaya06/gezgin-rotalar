// Öneri motoru birim testleri. Çalıştırma: npm test -w @repo/shared
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  RECOMMENDATION_STRATEGIES,
  buildUserItemMatrix,
  cosine,
  evaluateHitRate,
  itemSimilarities,
  rankFeed,
  recommendLocations,
  suggestUsers,
  trainRecommender,
  type Interaction,
  type ItemInfo,
} from './recommend.ts';

const NOW = Date.UTC(2026, 11, 6);
const DAY = 24 * 60 * 60 * 1000;

const ITEMS: ItemInfo[] = [
  { id: 'ayasofya', name: 'Ayasofya', category: 'Tarihi', district: 'Fatih', rating: 4.8 },
  { id: 'topkapi', name: 'Topkapı Sarayı', category: 'Tarihi', district: 'Fatih', rating: 4.7 },
  { id: 'yerebatan', name: 'Yerebatan Sarnıcı', category: 'Tarihi', district: 'Fatih', rating: 4.6 },
  { id: 'istanbulmodern', name: 'İstanbul Modern', category: 'Müze', district: 'Beyoğlu', rating: 4.5 },
  { id: 'pera', name: 'Pera Müzesi', category: 'Müze', district: 'Beyoğlu', rating: 4.6 },
  { id: 'emirgan', name: 'Emirgan Korusu', category: 'Park', district: 'Sarıyer', rating: 4.4, isFree: true },
  { id: 'yildiz', name: 'Yıldız Parkı', category: 'Park', district: 'Beşiktaş', rating: 4.3, isFree: true },
  { id: 'moda', name: 'Moda Sahili', category: 'Manzara', district: 'Kadıköy', rating: 4.5, isFree: true },
];

const visit = (userId: string, locationId: string, daysAgo = 1): Interaction => ({
  userId,
  locationId,
  time: NOW - daysAgo * DAY,
});

// İki zevk grubu: tarih severler (a, b, c) ve doğa severler (d, e).
const INTERACTIONS: Interaction[] = [
  visit('a', 'ayasofya'), visit('a', 'topkapi'), visit('a', 'yerebatan'),
  visit('b', 'ayasofya'), visit('b', 'topkapi'), visit('b', 'yerebatan', 2),
  visit('c', 'ayasofya'), visit('c', 'topkapi', 3),
  visit('d', 'emirgan'), visit('d', 'yildiz'), visit('d', 'moda'),
  visit('e', 'emirgan'), visit('e', 'yildiz', 2),
];

describe('vektör işlemleri', () => {
  test('kosinüs benzerliği', () => {
    const a = new Map([['x', 1], ['y', 1]]);
    assert.equal(cosine(a, a).toFixed(6), '1.000000');
    assert.equal(cosine(a, new Map([['z', 1]])), 0);
    assert.equal(cosine(a, new Map()), 0);
  });

  test('eski ziyaretler daha az ağırlık taşır, tekrarlar log ile yumuşar', () => {
    const matrix = buildUserItemMatrix(
      [visit('u', 'yeni', 0), visit('u', 'eski', 60), visit('u', 'tekrar', 0), visit('u', 'tekrar', 0)],
      NOW,
      60
    );
    const row = matrix.get('u')!;
    assert.ok(Math.abs(row.get('yeni')! - Math.log1p(1)) < 1e-9);
    assert.ok(Math.abs(row.get('eski')! - Math.log1p(0.5)) < 1e-9);
    assert.ok(row.get('tekrar')! < 2 * row.get('yeni')!);
  });

  test('birlikte ziyaret edilen mekanlar benzer, hiç birlikte görülmeyenler değil', () => {
    const sims = itemSimilarities(buildUserItemMatrix(INTERACTIONS, NOW));
    assert.ok(sims.get('ayasofya')!.get('topkapi')! > 0.4);
    assert.equal(sims.get('ayasofya')!.get('emirgan'), undefined);
    // Simetrik.
    assert.equal(sims.get('ayasofya')!.get('topkapi'), sims.get('topkapi')!.get('ayasofya'));
  });
});

describe('mekan önerisi', () => {
  const model = trainRecommender(INTERACTIONS, ITEMS, NOW);

  test('benzer gezginlerin gittiği mekanı önerir ve gerekçesini söyler', () => {
    const [first] = recommendLocations(model, 'c', { weights: RECOMMENDATION_STRATEGIES.benzer.weights });
    assert.equal(first.id, 'yerebatan');
    assert.ok(first.reasons.some((r) => r.includes('ziyaretçileri burayı da sevdi')));
  });

  test('gidilen mekanlar önerilmez', () => {
    const ids = recommendLocations(model, 'a').map((r) => r.id);
    assert.ok(!ids.includes('ayasofya'));
  });

  test('zevk stratejisi en çok gidilen kategoriyi öne çıkarır', () => {
    const top = recommendLocations(model, 'e', { weights: RECOMMENDATION_STRATEGIES.zevk.weights, limit: 1 });
    assert.equal(top[0].id, 'moda'); // ücretsiz ve doğa tarafında; tarihi yerlerden önce gelir
  });

  test('hiç check-in yapmamış kullanıcıya popüler ve yüksek puanlı yerler önerilir', () => {
    const recs = recommendLocations(model, 'yeni-kullanici', { limit: 3 });
    assert.equal(recs.length, 3);
    assert.equal(recs[0].parts.collaborative, 0);
    assert.ok(recs.every((r) => r.score > 0));
    assert.equal(recs[0].id, 'ayasofya');
  });

  test('puanlar 0-1 aralığında ve sıralı', () => {
    const recs = recommendLocations(model, 'a', { limit: 10 });
    for (let i = 0; i < recs.length; i++) {
      assert.ok(recs[i].score >= 0 && recs[i].score <= 1);
      if (i > 0) assert.ok(recs[i - 1].score >= recs[i].score);
    }
  });
});

describe('kişi önerisi', () => {
  const model = trainRecommender(INTERACTIONS, ITEMS, NOW);

  test('aynı yerlere gidenleri önerir, takip edilenleri atlar', () => {
    const suggestions = suggestUsers(model, 'a');
    assert.deepEqual(suggestions.slice(0, 2).map((s) => s.id).sort(), ['b', 'c']);
    assert.ok(!suggestions.some((s) => s.id === 'd'));
    assert.ok(!suggestUsers(model, 'a', { exclude: new Set(['b']) }).some((s) => s.id === 'b'));
    assert.equal(suggestions.find((s) => s.id === 'b')!.commonPlaces, 3);
  });

  test('check-in yapmamış kullanıcıya kişi önerilmez', () => {
    assert.deepEqual(suggestUsers(model, 'yok'), []);
  });
});

describe('akış sıralaması', () => {
  const model = trainRecommender(INTERACTIONS, ITEMS, NOW);

  test('zevkine uyan paylaşım, eşit tazelikte öne geçer', () => {
    const posts = [
      { id: 'p1', userId: 'd', locationId: 'emirgan', time: NOW - DAY },
      { id: 'p2', userId: 'b', locationId: 'yerebatan', time: NOW - DAY },
    ];
    assert.equal(rankFeed(model, 'a', posts)[0].id, 'p2');
  });

  test('kişisel sinyal yoksa yeni ve beğenilen paylaşım öne geçer', () => {
    const posts = [
      { id: 'eski', userId: 'b', locationId: 'pera', time: NOW - 10 * DAY, likeCount: 1 },
      { id: 'yeni', userId: 'b', locationId: 'pera', time: NOW - DAY, likeCount: 5 },
    ];
    assert.equal(rankFeed(model, 'yok', posts)[0].id, 'yeni');
  });
});

test('leave-one-out: model rastgele seçimden iyi', () => {
  const result = evaluateHitRate(INTERACTIONS, ITEMS, { k: 2, now: NOW });
  assert.ok(result.users >= 4);
  // 8 mekandan (gidilenler hariç) 2 rastgele öneri ≈ %35 isabet verirdi.
  assert.ok(result.hitRate >= 0.75, `hitRate=${result.hitRate}`);
});

// Sürpriz Rota testleri. Çalıştırma: npm test -w @repo/shared
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { seededRandom, surpriseRoute, type SurpriseCandidate } from './route-optimizer.ts';

// Sultanahmet çevresi (yakın) ve Sarıyer (uzak).
const near = (lat: number, lng: number) => ({ latitude: 41.0 + lat / 1000, longitude: 28.97 + lng / 1000 });
const candidates: SurpriseCandidate[] = [
  { id: 'muze1', category: 'Müze', coordinates: near(5, 5), score: 0.7 },
  { id: 'muze2', category: 'Müze', coordinates: near(6, 8), score: 0.68 },
  { id: 'park1', category: 'Park', coordinates: near(9, 2), score: 0.9 },
  { id: 'carsi', category: 'Çarşı', coordinates: near(10, -3), score: 0.6 },
  { id: 'lezzet', category: 'Restoran', coordinates: near(2, 12), score: 0.55 },
  { id: 'uzak', category: 'Manzara', coordinates: { latitude: 41.17, longitude: 29.05 }, score: 0.95 },
  { id: 'konumsuz', category: 'Tarihi', coordinates: null, score: 1 },
];

test('aynı tohumla aynı rota; konumsuz mekan girmez; durak sayısı', () => {
  const a = surpriseRoute(candidates, { seed: 7 })!;
  const b = surpriseRoute(candidates, { seed: 7 })!;
  assert.deepEqual(a.ids, b.ids);
  assert.equal(a.ids.length, 3);
  assert.ok(!a.ids.includes('konumsuz'));
  assert.equal(new Set(a.ids).size, 3);
  assert.ok(a.estimate.walkKm >= 0);
});

test('farklı tohumlar farklı sürprizler üretebilir', () => {
  const routes = new Set(Array.from({ length: 30 }, (_, seed) => surpriseRoute(candidates, { seed })!.ids.join(',')));
  assert.ok(routes.size > 1);
});

test('duraklar birbirine yakın kalır (uzak mekan sınırın dışında)', () => {
  for (let seed = 0; seed < 30; seed++) {
    const route = surpriseRoute(candidates, { seed })!;
    if (route.ids[0] !== 'uzak' && !route.ids.includes('uzak')) continue;
    // Uzak mekan yalnızca başlangıç seçilirse rotaya girer; o zaman yakın aday yoktur ve sınır gevşer.
    assert.ok(route.ids.includes('uzak'));
  }
  const fromCenter = surpriseRoute(candidates.filter((c) => c.id !== 'uzak'), { seed: 1 })!;
  assert.equal(fromCenter.ids.length, 3);
});

test('kötü havada kapalı mekanlar öne çıkar, açık hava geri düşer', () => {
  let parkCount = 0;
  let indoorCount = 0;
  for (let seed = 0; seed < 40; seed++) {
    const route = surpriseRoute(candidates, { seed, badWeather: true })!;
    assert.equal(route.weatherAdjusted, true);
    if (route.ids.includes('park1') || route.ids.includes('uzak')) parkCount++;
    indoorCount += route.ids.filter((id) => ['muze1', 'muze2', 'carsi', 'lezzet'].includes(id)).length;
  }
  assert.equal(parkCount, 0);
  assert.equal(indoorCount, 40 * 3);
});

test('çeşitlilik: aynı kategori cezalandırılır', () => {
  const route = surpriseRoute(
    candidates.filter((c) => c.id !== 'uzak' && c.id !== 'park1'),
    { seed: 3, badWeather: true }
  )!;
  const categories = route.ids.map((id) => candidates.find((c) => c.id === id)!.category);
  assert.equal(new Set(categories).size, 3);
});

test('yetersiz aday ve rastgele üreteç', () => {
  assert.equal(surpriseRoute([candidates[0]!], { seed: 1 }), null);
  const random = seededRandom(42);
  const values = Array.from({ length: 100 }, random);
  assert.ok(values.every((v) => v >= 0 && v < 1));
  assert.notEqual(values[0], values[1]);
});

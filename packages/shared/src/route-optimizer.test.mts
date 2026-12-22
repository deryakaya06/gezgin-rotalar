// Rota optimizasyonu birim testleri. Çalıştırma: npm test -w @repo/shared
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  distanceMatrix,
  estimateTrip,
  formatMinutes,
  haversineKm,
  heldKarp,
  nearestNeighbor,
  optimizeRoute,
  pathLength,
  twoOpt,
  walkingMinutes,
  type Point,
} from './route-optimizer.ts';

const GALATA = { latitude: 41.0256, longitude: 28.9742 };
const AYASOFYA = { latitude: 41.0086, longitude: 28.9802 };

/** Tekrarlanabilir rastgele noktalar (İstanbul civarı). */
function randomPoints(count: number, seed: number): Point[] {
  let state = seed;
  const next = () => ((state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  return Array.from({ length: count }, () => ({
    latitude: 41 + next() * 0.1,
    longitude: 28.9 + next() * 0.2,
  }));
}

/** Bütün sıralamaları deneyen kaba kuvvet (yalnızca küçük n için). */
function bruteForce(dist: number[][]) {
  let best = Infinity;
  const permute = (rest: number[], path: number[]) => {
    if (rest.length === 0) best = Math.min(best, pathLength(path, dist));
    rest.forEach((x, i) => permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...path, x]));
  };
  permute([...dist.keys()], []);
  return best;
}

const isPermutation = (order: number[], n: number) =>
  order.length === n && new Set(order).size === n && order.every((x) => x >= 0 && x < n);

describe('mesafe', () => {
  test('Galata Kulesi – Ayasofya yaklaşık 1,9 km', () => {
    const km = haversineKm(GALATA, AYASOFYA);
    assert.ok(km > 1.8 && km < 2.0, `km=${km}`);
    assert.equal(haversineKm(GALATA, GALATA), 0);
  });

  test('yürüme süresi: 4,5 km/sa ve 1,3 dolambaç katsayısı', () => {
    assert.equal(walkingMinutes(4.5 / 1.3), 60);
  });
});

describe('algoritmalar', () => {
  test('doğru üzerindeki noktalar sırayla gezilir', () => {
    const points = [0.03, 0.0, 0.02, 0.01].map((d) => ({ latitude: 41, longitude: 29 + d }));
    const order = heldKarp(distanceMatrix(points));
    assert.ok(
      JSON.stringify(order) === JSON.stringify([1, 3, 2, 0]) ||
        JSON.stringify(order) === JSON.stringify([0, 2, 3, 1])
    );
  });

  test('Held-Karp kaba kuvvetle aynı en kısa uzunluğu bulur', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const dist = distanceMatrix(randomPoints(7, seed));
      const order = heldKarp(dist);
      assert.ok(isPermutation(order, 7));
      assert.ok(Math.abs(pathLength(order, dist) - bruteForce(dist)) < 1e-9, `seed=${seed}`);
    }
  });

  test('2-opt en yakın komşuyu kötüleştirmez ve kesin çözümden kısa olamaz', () => {
    for (const seed of [11, 12, 13, 14, 15, 16]) {
      const dist = distanceMatrix(randomPoints(10, seed));
      const nn = nearestNeighbor(dist);
      const improved = twoOpt(nn, dist);
      const exact = heldKarp(dist);
      assert.ok(isPermutation(improved, 10));
      assert.ok(pathLength(improved, dist) <= pathLength(nn, dist) + 1e-9);
      assert.ok(pathLength(exact, dist) <= pathLength(improved, dist) + 1e-9);
    }
  });

  test('sabit başlangıç korunur', () => {
    const dist = distanceMatrix(randomPoints(8, 42));
    assert.equal(heldKarp(dist, 3)[0], 3);
    assert.equal(twoOpt(nearestNeighbor(dist, 3), dist, true)[0], 3);
  });
});

describe('optimizeRoute', () => {
  test('rota kısalır, sırası geçerlidir ve kesin yöntem kullanılır', () => {
    const points = randomPoints(9, 7);
    const result = optimizeRoute(points);
    assert.equal(result.method, 'kesin');
    assert.ok(isPermutation(result.order, 9));
    assert.ok(result.optimizedKm <= result.originalKm + 1e-9);
    assert.ok(result.optimizedKm <= result.heuristicKm + 1e-9);
  });

  test('keepFirst ilk durağı yerinde bırakır', () => {
    const result = optimizeRoute(randomPoints(6, 9), { keepFirst: true });
    assert.equal(result.order[0], 0);
  });

  test('çok durakta sezgisel yönteme geçer', () => {
    const result = optimizeRoute(randomPoints(15, 3));
    assert.equal(result.method, 'sezgisel');
    assert.ok(isPermutation(result.order, 15));
  });

  test('tek ve sıfır durak', () => {
    assert.deepEqual(optimizeRoute([GALATA]).order, [0]);
    assert.deepEqual(optimizeRoute([]).order, []);
  });
});

describe('estimateTrip', () => {
  test('yakın duraklar yürünür, ziyaret süreleri kategoriye göre eklenir', () => {
    const e = estimateTrip([
      { coordinates: GALATA, category: 'Manzara' },
      { coordinates: AYASOFYA, category: 'Tarihi' },
    ]);
    assert.equal(e.legs.length, 1);
    assert.equal(e.legs[0]!.mode, 'yürüyüş');
    assert.equal(e.visitMinutes, 30 + 60);
    assert.equal(e.travelMinutes, walkingMinutes(haversineKm(GALATA, AYASOFYA)));
    assert.equal(e.totalMinutes, e.travelMinutes + e.visitMinutes);
  });

  test('uzak ayak toplu taşıma sayılır ve yürümekten kısa sürer', () => {
    const KADIKOY = { latitude: 40.9909, longitude: 29.0303 };
    const SARIYER = { latitude: 41.1667, longitude: 29.05 };
    const e = estimateTrip([{ coordinates: KADIKOY }, { coordinates: SARIYER }]);
    assert.equal(e.legs[0]!.mode, 'toplu taşıma');
    assert.ok(e.legs[0]!.minutes < walkingMinutes(e.legs[0]!.km));
    assert.equal(e.visitMinutes, 2 * 45);
  });

  test('konumu olmayan durağın ayağı null olur, süre yine hesaplanır', () => {
    const e = estimateTrip([{ coordinates: GALATA }, { coordinates: null, category: 'Müze' }]);
    assert.deepEqual(e.legs, [null]);
    assert.equal(e.travelMinutes, 0);
    assert.equal(e.totalMinutes, 45 + 90);
  });

  test('aradaki konumsuz durak atlanır, geçiş bir önceki konumlu duraktan hesaplanır', () => {
    const direct = estimateTrip([{ coordinates: GALATA }, { coordinates: AYASOFYA }]);
    const withGap = estimateTrip([{ coordinates: GALATA }, { coordinates: null }, { coordinates: AYASOFYA }]);
    assert.equal(withGap.legs[0], null);
    assert.deepEqual(withGap.legs[1], direct.legs[0]);
    assert.equal(withGap.travelMinutes, direct.travelMinutes);
  });
});

describe('formatMinutes', () => {
  test('saat ve dakika', () => {
    assert.equal(formatMinutes(45), '45 dk');
    assert.equal(formatMinutes(120), '2 sa');
    assert.equal(formatMinutes(200), '3 sa 20 dk');
    assert.equal(formatMinutes(-5), '0 dk');
  });
});

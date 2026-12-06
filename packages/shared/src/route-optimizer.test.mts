// Rota optimizasyonu birim testleri. Çalıştırma: npm test -w @repo/shared
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  distanceMatrix,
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

// Rozet kanıtı bulma testleri. Çalıştırma: npm test -w @repo/shared
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BADGES, evaluateBadge, isNightTime, type BadgeInputs } from './badges.ts';

const DAY = 24 * 60 * 60 * 1000;
const BASE = Date.UTC(2026, 10, 10, 12);

const locations = new Map([
  ['m1', { category: 'Müze', district: 'Beyoğlu' }],
  ['m2', { category: 'Müze', district: 'Fatih' }],
  ['m3', { category: 'Müze', district: 'Fatih' }],
  ['p1', { category: 'Park', district: 'Sarıyer' }],
  ['t1', { category: 'Tarihi', district: 'Fatih' }],
  ['k1', { category: 'Sokak', district: 'Fatih', tags: ['kahve'] }],
  ['k2', { category: 'Manzara', district: 'Beşiktaş', tags: ['kahve'] }],
  ['k3', { category: 'Sokak', district: 'Kadıköy', tags: ['kahve'] }],
]);

const empty: BadgeInputs = {
  visitCount: 0,
  totalPoints: 0,
  visitedLocationIds: [],
  checkIns: [],
  locations,
  followingIds: [],
  joinedTripIds: [],
};

test('her rozetin tanımı ve boş kullanıcıda ilerlemesi sıfır', () => {
  assert.equal(new Set(BADGES.map((b) => b.id)).size, BADGES.length);
  for (const badge of BADGES) {
    const result = evaluateBadge(badge.id, empty);
    assert.equal(result.progress, 0, badge.id);
    assert.equal(result.evidence, null, badge.id);
  }
});

test('kategori rozeti: yalnızca o kategorideki ziyaretler sayılır', () => {
  const partial = evaluateBadge('muze', { ...empty, visitedLocationIds: ['m1', 'm2', 'p1'] });
  assert.deepEqual([partial.progress, partial.evidence], [2, null]);
  const done = evaluateBadge('muze', { ...empty, visitedLocationIds: ['m1', 'm2', 'm3', 'p1'] });
  assert.deepEqual(done.evidence, ['m1', 'm2', 'm3']);
});

test('Semt Semt: kanıttaki ilçeler farklı', () => {
  const result = evaluateBadge('semt-semt', { ...empty, visitedLocationIds: ['m2', 'm3', 't1', 'm1', 'p1'] });
  const districts = result.evidence!.map((id) => locations.get(id)!.district);
  assert.equal(new Set(districts).size, 3);
});

test('Üç Gün Üst Üste: en uzun seri ve ardışık kanıt', () => {
  const checkIns = [
    { id: 'a', locationId: 'm1', time: BASE },
    { id: 'b', locationId: 'm1', time: BASE + DAY },
    { id: 'b2', locationId: 'm2', time: BASE + DAY + 1000 },
    { id: 'c', locationId: 'm1', time: BASE + 3 * DAY },
  ];
  const partial = evaluateBadge('seri', { ...empty, checkIns });
  assert.deepEqual([partial.progress, partial.evidence], [2, null]);
  const done = evaluateBadge('seri', {
    ...empty,
    checkIns: [...checkIns, { id: 'd', locationId: 'm1', time: BASE + 2 * DAY }],
  });
  assert.equal(done.progress, 3);
  assert.deepEqual(done.evidence, ['a', 'b', 'd']);
});

test('Maraton: aynı UTC gününde üç farklı ilçe', () => {
  const sameDay = [
    { id: 'x', locationId: 'm2', time: BASE },
    { id: 'y', locationId: 'm3', time: BASE + 1000 }, // Fatih tekrar
    { id: 'z', locationId: 'm1', time: BASE + 2000 },
  ];
  assert.equal(evaluateBadge('maraton', { ...empty, checkIns: sameDay }).progress, 2);
  const done = evaluateBadge('maraton', {
    ...empty,
    checkIns: [...sameDay, { id: 'w', locationId: 'p1', time: BASE + 3000 }],
  });
  assert.deepEqual(done.evidence, ['x', 'z', 'w']);
});

test('puan, takip ve ekip rozetleri', () => {
  assert.deepEqual(evaluateBadge('yuz-puan', { ...empty, totalPoints: 120 }), { progress: 100, target: 100, evidence: [] });
  assert.equal(evaluateBadge('sosyal', { ...empty, followingIds: ['e', 'd', 'c', 'b', 'a', 'f'] }).evidence!.length, 5);
  assert.deepEqual(evaluateBadge('ekip', { ...empty, joinedTripIds: ['t'] }).evidence, ['t']);
});

test('Kahve Kaşifi: kahve etiketli üç farklı mekan', () => {
  const partial = evaluateBadge('kahve-kasifi', { ...empty, visitedLocationIds: ['k1', 'k2', 'p1'] });
  assert.deepEqual([partial.progress, partial.evidence], [2, null]);
  const done = evaluateBadge('kahve-kasifi', { ...empty, visitedLocationIds: ['k3', 'k1', 'k2', 'm1'] });
  assert.deepEqual(done.evidence, ['k1', 'k2', 'k3']);
});

test('Gece Kuşu: İstanbul saatiyle 22.00–04.00', () => {
  assert.equal(isNightTime(Date.UTC(2026, 10, 10, 19, 0)), true); // 22:00
  assert.equal(isNightTime(Date.UTC(2026, 10, 10, 18, 59)), false); // 21:59
  assert.equal(isNightTime(Date.UTC(2026, 10, 10, 0, 59)), true); // 03:59
  assert.equal(isNightTime(Date.UTC(2026, 10, 10, 1, 0)), false); // 04:00
  const checkIns = [
    { id: 'a', locationId: 'm1', time: Date.UTC(2026, 10, 10, 20) },
    { id: 'b', locationId: 'm1', time: Date.UTC(2026, 10, 11, 12) },
    { id: 'c', locationId: 'm1', time: Date.UTC(2026, 10, 12, 23) },
    { id: 'd', locationId: 'm1', time: Date.UTC(2026, 10, 13, 0, 30) },
  ];
  assert.deepEqual(evaluateBadge('gece-kusu', { ...empty, checkIns }).evidence, ['a', 'c', 'd']);
  assert.equal(evaluateBadge('gece-kusu', { ...empty, checkIns: checkIns.slice(0, 2) }).progress, 1);
});

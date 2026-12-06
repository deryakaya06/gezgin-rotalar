// Rozet kanıtı bulma testleri. Çalıştırma: npm test -w @repo/shared
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BADGES, evaluateBadge, type BadgeInputs } from './badges.ts';

const DAY = 24 * 60 * 60 * 1000;
const BASE = Date.UTC(2026, 10, 10, 12);

const locations = new Map([
  ['m1', { category: 'Müze', district: 'Beyoğlu' }],
  ['m2', { category: 'Müze', district: 'Fatih' }],
  ['m3', { category: 'Müze', district: 'Fatih' }],
  ['p1', { category: 'Park', district: 'Sarıyer' }],
  ['t1', { category: 'Tarihi', district: 'Fatih' }],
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

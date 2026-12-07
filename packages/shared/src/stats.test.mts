// İstatistik testleri. Çalıştırma: npm test -w @repo/shared
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { computeVisitStats, tasteShares, type StatsCheckIn } from './stats.ts';

// Öğle saatleri: saat dilimi farkı günü/ayı değiştirmesin.
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();
const NOW = at(2026, 12, 7);

const locations = new Map([
  ['galata', { category: 'Tarihi', district: 'Beyoğlu' }],
  ['pera', { category: 'Müze', district: 'Beyoğlu' }],
  ['emirgan', { category: 'Park', district: 'Sarıyer' }],
]);

const checkIn = (locationId: string, time: number, extra: Partial<StatsCheckIn> = {}): StatsCheckIn => ({
  locationId,
  locationName: locationId,
  time,
  ...extra,
});

test('boş geçmiş', () => {
  const stats = computeVisitStats([], locations, NOW);
  assert.equal(stats.checkIns, 0);
  assert.equal(stats.longestStreak, 0);
  assert.equal(stats.months.length, 6);
  assert.ok(stats.months.every((m) => m.count === 0));
  assert.deepEqual(stats.categories, []);
});

test('sayılar, kategori ve ilçe dağılımı', () => {
  const stats = computeVisitStats(
    [
      checkIn('galata', at(2026, 12, 1), { points: 10, likeCount: 3, commentCount: 1 }),
      checkIn('galata', at(2026, 12, 5), { points: 10 }),
      checkIn('pera', at(2026, 11, 20), { points: 10, likeCount: 2 }),
      checkIn('emirgan', at(2026, 10, 2), { points: 0 }),
      checkIn('silinmis-mekan', at(2026, 10, 3)),
    ],
    locations,
    NOW
  );
  assert.equal(stats.checkIns, 5);
  assert.equal(stats.places, 4);
  assert.equal(stats.districts, 2);
  assert.equal(stats.points, 30);
  assert.equal(stats.likes, 5);
  assert.equal(stats.comments, 1);
  assert.deepEqual(stats.categories[0], { label: 'Tarihi', count: 2 });
  assert.ok(stats.categories.some((c) => c.label === 'Diğer'));
  assert.deepEqual(stats.topDistricts[0], { label: 'Beyoğlu', count: 3 });
  assert.deepEqual(stats.topPlaces[0], { label: 'galata', count: 2 });
});

test('son 6 ay eskiden yeniye, pencere dışı sayılmaz', () => {
  const stats = computeVisitStats(
    [checkIn('galata', at(2026, 12, 2)), checkIn('galata', at(2026, 7, 2)), checkIn('galata', at(2026, 5, 2))],
    locations,
    NOW
  );
  assert.deepEqual(stats.months.map((m) => m.label), [
    'Tem 2026', 'Ağu 2026', 'Eyl 2026', 'Eki 2026', 'Kas 2026', 'Ara 2026',
  ]);
  assert.deepEqual(stats.months.map((m) => m.count), [1, 0, 0, 0, 0, 1]);
});

test('hafta günleri pazartesiden başlar, en uzun seri', () => {
  // 30 Kasım 2026 pazartesi.
  const stats = computeVisitStats(
    [
      checkIn('galata', at(2026, 11, 30)),
      checkIn('pera', at(2026, 12, 1)),
      checkIn('pera', at(2026, 12, 1)),
      checkIn('pera', at(2026, 12, 2)),
      checkIn('pera', at(2026, 12, 6)),
    ],
    locations,
    NOW
  );
  assert.equal(stats.weekdays[0]!.label, 'Pzt');
  assert.equal(stats.weekdays[0]!.count, 1);
  assert.equal(stats.weekdays[1]!.count, 2);
  assert.equal(stats.weekdays[6]!.count, 1);
  assert.equal(stats.longestStreak, 3);
});

test('zevk profili paylara çevrilir', () => {
  const shares = tasteShares(new Map([['cat:Müze', 3], ['cat:Park', 1], ['dist:Fatih', 5]]));
  assert.deepEqual(shares, [
    { label: 'Müze', share: 0.75 },
    { label: 'Park', share: 0.25 },
  ]);
  assert.deepEqual(tasteShares(new Map(), 'dist:'), []);
});

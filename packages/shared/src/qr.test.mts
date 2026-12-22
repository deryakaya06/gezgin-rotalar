// QR kodu testleri. Çalıştırma: npm test -w @repo/shared
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { locationQrUrl, parseLocationQr } from './qr.ts';

test('üretilen adres geri çözülür', () => {
  assert.equal(locationQrUrl('galata-kulesi'), 'gezginrotalar://location/galata-kulesi?checkin=1');
  assert.equal(parseLocationQr(locationQrUrl('galata-kulesi')), 'galata-kulesi');
  assert.equal(parseLocationQr('  gezginrotalar://location/moda_2  '), 'moda_2');
});

test('başka kodlar ve bozuk id reddedilir', () => {
  for (const data of [
    'https://ornek.com/location/galata',
    'gezginrotalar://user/abc',
    'gezginrotalar://location/',
    'gezginrotalar://location/../admin',
    'gezginrotalar://location/a%2Fb',
    'gezginrotalar://location/%E0%A4%A',
    'merhaba',
  ]) {
    assert.equal(parseLocationQr(data), null, data);
  }
});

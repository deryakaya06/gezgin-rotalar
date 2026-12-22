// Tiyatro/sergi ayrıştırıcı testleri. Çalıştırma: npm test -w @repo/shared
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  decodeHtml,
  districtOf,
  eventsInRange,
  isOnDate,
  kulturListingToEvent,
  parseCityTheatreProgram,
  parseKulturEventDates,
  parseLooseDate,
  OPEN_END,
} from './events.ts';

// sehirtiyatrolari.ibb.istanbul/takvim tablosunun sadeleştirilmiş hali.
const PROGRAM = `
<table class="yn_calendar-table">
<thead class="yn_calendar__header"><tr><td>Gün</td><td>Tarih</td><td>Saat</td>
<td>Harbiye Muhsin Ertu&#x11F;rul Sahnesi</td><td>&#xDC;sk&#xFC;dar Kerem Y&#x131;lmazer Sahnesi</td></tr></thead>
<tbody class="yn_calendar_list">
<tr><td rowspan="2" class="yn_calendar_day">02</td><td rowspan="2" class="yn_calendar_date">Aral&#x131;k 2026 &#xC7;ar&#x15F;amba</td>
<td class="yn_calendar_time">15:00</td>
<td><div><strong><a href="/oyun/masal">Masal</a></strong> <span class="yn_cocuk">Çocuk</span></div></td>
<td><div><strong></strong><span></span></div></td></tr>
<tr><td class="yn_calendar_time">20:00</td>
<td><div><strong><a href="/oyun/gidionun-dugumu">Gidion&#x27;un D&#xFC;&#x11F;&#xFC;m&#xFC;</a></strong> <span class="yn_yetiskin">Yetişkin</span> <span class="yn_tukendi">TÜKENDİ</span></div></td>
<td><div><strong><a href="/oyun/">&#xD6;ks&#xFC;zler-ibb</a></strong></div></td></tr>
</tbody></table>`;

describe('Şehir Tiyatroları programı', () => {
  const events = parseCityTheatreProgram(PROGRAM);

  test('her dolu hücre bir seanstır; boş hücreler atlanır', () => {
    assert.equal(events.length, 3);
  });

  test('gün satırındaki tarih sonraki saat satırına da geçer', () => {
    assert.deepEqual(
      events.map((e) => [e.startDate, e.time, e.title, e.venue]),
      [
        ['2026-12-02', '15:00', 'Masal', 'Harbiye Muhsin Ertuğrul Sahnesi'],
        ['2026-12-02', '20:00', "Gidion'un Düğümü", 'Harbiye Muhsin Ertuğrul Sahnesi'],
        ['2026-12-02', '20:00', 'Öksüzler', 'Üsküdar Kerem Yılmazer Sahnesi'],
      ]
    );
  });

  test('çocuk/yetişkin, tükendi, ilçe ve bağlantı', () => {
    assert.equal(events[0].audience, 'cocuk');
    assert.equal(events[1].audience, 'yetiskin');
    assert.equal(events[1].soldOut, true);
    assert.equal(events[0].soldOut, false);
    assert.equal(events[0].district, 'Şişli');
    assert.equal(events[2].district, 'Üsküdar');
    assert.equal(events[0].url, 'https://sehirtiyatrolari.ibb.istanbul/oyun/masal');
    // Sayfası olmayan oyun programa yönlenir.
    assert.equal(events[2].url, 'https://sehirtiyatrolari.ibb.istanbul/takvim');
  });

  test('tablo yoksa boş liste', () => {
    assert.deepEqual(parseCityTheatreProgram('<html></html>'), []);
  });
});

describe('Kültür AŞ etkinlikleri', () => {
  test('tarih biçimleri', () => {
    assert.deepEqual(parseLooseDate('04.11.2026 '), { date: '2026-11-04', time: undefined });
    assert.deepEqual(parseLooseDate('2026-12-26 17:00:00'), { date: '2026-12-26', time: '17:00' });
    assert.deepEqual(parseLooseDate('26-12-2026 17:00'), { date: '2026-12-26', time: '17:00' });
    assert.equal(parseLooseDate('yakında'), null);
  });

  test('sayfadaki yapılandırılmış veri, yoksa görünen metin', () => {
    assert.deepEqual(parseKulturEventDates('{"startDate": "04.11.2026 ","endDate": "10.01.2027 "}'), {
      startDate: '2026-11-04',
      endDate: '2027-01-10',
      time: undefined,
    });
    assert.deepEqual(parseKulturEventDates('<span class="event-date-time-text">04-11-2026 - 10-01-2027 </span>'), {
      startDate: '2026-11-04',
      endDate: '2027-01-10',
      time: undefined,
    });
    assert.deepEqual(parseKulturEventDates('{"startDate": "22.10.2026 "}'), {
      startDate: '2026-10-22',
      endDate: undefined,
      time: undefined,
    });
    assert.equal(parseKulturEventDates('<p>tarih yok</p>'), null);
  });

  const listing = {
    id: 7,
    link: 'https://kultur.istanbul/etkinlik/x/',
    title: { rendered: '&#8220;Mutluluk Garanti&#8221;' },
    event_listing_type: [5, 41],
    _embedded: { 'wp:term': [[{ taxonomy: 'event_listing_category', name: 'Taksim Sanat' }]] },
  };

  test('sergi, ücretsiz, mekan ve ilçe', () => {
    const e = kulturListingToEvent(listing, { startDate: '2026-11-04', endDate: '2027-01-10' })!;
    assert.equal(e.kind, 'sergi');
    assert.equal(e.title, '“Mutluluk Garanti”');
    assert.equal(e.free, true);
    assert.equal(e.venue, 'Taksim Sanat');
    assert.equal(e.district, 'Beyoğlu');
  });

  test('bitişi ve saati yazılmamış sergi devam ediyor sayılır; diğerleri tek günlüktür', () => {
    const exhibition = kulturListingToEvent(listing, { startDate: '2026-10-22' })!;
    assert.equal(exhibition.endDate, OPEN_END);
    assert.equal(exhibition.openEnded, true);
    // Saatli sergi etkinliği (rehberli tur) yalnızca o gün.
    const tour = kulturListingToEvent(listing, { startDate: '2026-12-26', time: '17:00' })!;
    assert.equal(tour.endDate, '2026-12-26');
    assert.equal(tour.openEnded, false);
    const play = kulturListingToEvent({ ...listing, event_listing_type: [4] }, { startDate: '2026-12-26', time: '20:00' })!;
    assert.equal(play.kind, 'tiyatro');
    assert.equal(play.endDate, '2026-12-26');
    assert.equal(play.openEnded, false);
  });

  test('iptal edilen ve tiyatro/sergi olmayan etkinlikler atlanır', () => {
    const dates = { startDate: '2026-12-01', endDate: '2026-12-01' };
    assert.equal(kulturListingToEvent({ ...listing, event_listing_type: [5, 229] }, dates), null);
    assert.equal(kulturListingToEvent({ ...listing, event_listing_type: [3] }, dates), null);
  });
});

describe('tarih aralığı', () => {
  const base = { kind: 'tiyatro' as const, venue: 'S', url: '', source: 'İBB Şehir Tiyatroları' as const };
  const events = [
    { ...base, id: 'b', title: 'B', startDate: '2026-12-02', endDate: '2026-12-02', time: '20:00' },
    { ...base, id: 'a', title: 'A', startDate: '2026-12-02', endDate: '2026-12-02', time: '15:00' },
    { ...base, id: 's', kind: 'sergi' as const, title: 'Sergi', startDate: '2026-11-01', endDate: '2027-01-10' },
    { ...base, id: 'x', title: 'Eski', startDate: '2026-11-20', endDate: '2026-11-20' },
  ];

  test('aralığa değenler, tarih ve saate göre', () => {
    assert.deepEqual(eventsInRange(events, '2026-12-02', '2026-12-02').map((e) => e.id), ['s', 'a', 'b']);
  });

  test('uzun süren sergi aradaki her gün açıktır', () => {
    assert.equal(isOnDate(events[2], '2026-12-25'), true);
    assert.equal(isOnDate(events[2], '2027-01-11'), false);
  });
});

test('yardımcılar', () => {
  assert.equal(decodeHtml('Gidion&#x27;un &amp; &#8217;'), "Gidion'un & ’");
  assert.equal(districtOf('Müze Gazhane Meydan Sahne'), 'Kadıköy');
  assert.equal(districtOf('Bilinmeyen Salon'), undefined);
});

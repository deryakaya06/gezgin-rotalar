/**
 * Mekan QR kodu: mekanın girişine asılır; okutulunca uygulama mekan sayfasını açar ve
 * check-in formuna götürür. İçerik uygulamanın derin bağlantısıdır (app.json "scheme"), böylece
 * telefonun kendi kamerasıyla okutulduğunda da uygulama açılır.
 */

/** apps/mobile/app.json içindeki "scheme" ile aynı olmalı. */
export const APP_SCHEME = 'gezginrotalar';

const LOCATION_ID = /^[A-Za-z0-9_-]{1,100}$/;

/** Mekanın QR kodundaki adres, ör. gezginrotalar://location/galata-kulesi?checkin=1 */
export function locationQrUrl(locationId: string) {
  return `${APP_SCHEME}://location/${encodeURIComponent(locationId)}?checkin=1`;
}

/** Okunan QR içeriğinden mekan id'si; Gezgin Rotalar kodu değilse null. */
export function parseLocationQr(data: string): string | null {
  const match = data.trim().match(new RegExp(`^${APP_SCHEME}://location/([^/?#]+)(?:[?#].*)?$`));
  if (!match?.[1]) return null;
  let id: string;
  try {
    id = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return LOCATION_ID.test(id) ? id : null;
}

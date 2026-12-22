import type { ComponentProps } from 'react';
import { Platform } from 'react-native';
import type Ionicons from '@expo/vector-icons/Ionicons';
import type { Coordinates } from '@repo/shared';

import { withOfflineFallback } from '@/services/offline-cache';

/**
 * Meteoroloji Genel Müdürlüğü (MGM) hava durumu servisi.
 * mgm.gov.tr'nin kendi sayfalarının kullandığı servis.mgm.gov.tr uçlarıdır; resmî ve
 * belgelenmiş bir API değildir. Servis yalnızca Origin'i mgm.gov.tr olan istekleri kabul
 * eder ve CORS izni vermez. Telefonda başlık elle eklenebildiği için çalışır; tarayıcı
 * Origin'i değiştirmeye izin vermediğinden web sürümünde kullanılamaz.
 */
const BASE_URL = 'https://servis.mgm.gov.tr/web';
const HEADERS = { Origin: 'https://www.mgm.gov.tr', Referer: 'https://www.mgm.gov.tr/' };
/** MGM eksik ölçümü bu değerle döndürür. */
const MISSING = -9999;
/** Aynı yer kısa sürede tekrar açıldığında servise yeniden gidilmez. */
const CACHE_MS = 2 * 60 * 1000;
/** Açık ekranlar bu aralıkla MGM'den yeni ölçümü çeker; istasyonlar ~10-15 dakikada bir ölçer. */
export const WEATHER_REFRESH_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 10_000;

export const isWeatherAvailable = Platform.OS !== 'web';

export type WeatherCondition = { code: string; label: string };

export type CurrentWeather = WeatherCondition & {
  temperature: number;
  feelsLike: number | null;
  /** Bağıl nem, %. */
  humidity: number | null;
  /** km/sa. */
  windSpeed: number | null;
  /** Son 24 saatteki yağış, mm. */
  rain24h: number | null;
  observedAt: Date;
};

export type DailyForecast = WeatherCondition & {
  /** Tahminin günü, 'YYYY-MM-DD' (takvimin dayKey biçimi). */
  dateKey: string;
  date: Date;
  min: number;
  max: number;
};

/**
 * Hava durumunun isteneceği yer: bir koordinat (en yakın istasyon) ya da bir il.
 * İl verilirse MGM'nin o il için gösterdiği genel hava durumu (il merkezi istasyonu) gelir.
 */
export type WeatherTarget = Coordinates | { city: string };

export type WeatherReport = {
  /** Ölçümü yapan istasyonun yeri, ör. "İstanbul / Fatih"; il için yalnızca "İstanbul". */
  place: string;
  current: CurrentWeather | null;
  /** MGM'nin 5 günlük tahmini; ilk gün yayın saatine göre bugün ya da yarın olabilir. */
  forecast: DailyForecast[];
  /** Verinin MGM'den çekildiği an. */
  fetchedAt: Date;
};

/** MGM hadise kodları (mgm.gov.tr'deki simgelerle aynı adlar). */
const CONDITIONS: Record<string, string> = {
  A: 'Açık',
  AB: 'Az Bulutlu',
  PB: 'Parçalı Bulutlu',
  CB: 'Çok Bulutlu',
  HY: 'Hafif Yağmurlu',
  Y: 'Yağmurlu',
  KY: 'Kuvvetli Yağmurlu',
  KKY: 'Karla Karışık Yağmurlu',
  HKY: 'Hafif Kar Yağışlı',
  K: 'Kar Yağışlı',
  YKY: 'Yoğun Kar Yağışlı',
  HSY: 'Hafif Sağanak Yağışlı',
  SY: 'Sağanak Yağışlı',
  KSY: 'Kuvvetli Sağanak Yağışlı',
  MSY: 'Mevzi Sağanak Yağışlı',
  DY: 'Dolu',
  GSY: 'Gök Gürültülü Sağanak Yağışlı',
  KGSY: 'Kuvvetli Gök Gürültülü Sağanak Yağışlı',
  SIS: 'Sisli',
  PUS: 'Puslu',
  DMN: 'Dumanlı',
  KF: 'Toz veya Kum Fırtınası',
  R: 'Rüzgarlı',
  GKR: 'Güneyli Kuvvetli Rüzgar',
  KKR: 'Kuzeyli Kuvvetli Rüzgar',
  SCK: 'Sıcak',
  SGK: 'Soğuk',
  HHY: 'Yağışlı',
};

/** Yağış, kar, dolu, toz ya da fırtına: dışarıda gezmeye uygun olmayan hadiseler. */
const BAD_CONDITIONS = new Set([
  'HY', 'Y', 'KY', 'KKY', 'HKY', 'K', 'YKY', 'HSY', 'SY', 'KSY', 'MSY', 'DY', 'GSY', 'KGSY', 'KF', 'GKR', 'KKR', 'HHY',
]);

/** Gezi için kötü hava: yağış/fırtına ya da çok soğuk/çok sıcak (°C). */
export function isBadWeather(code: string, temperature?: number | null) {
  return BAD_CONDITIONS.has(code) || (temperature != null && (temperature <= 2 || temperature >= 35));
}

function condition(code: string | null | undefined): WeatherCondition {
  const key = code && code !== String(MISSING) ? code : '';
  return { code: key, label: CONDITIONS[key] ?? 'Bilinmiyor' };
}

function value(n: number | null | undefined): number | null {
  return typeof n === 'number' && n !== MISSING ? n : null;
}

async function get<T>(path: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${BASE_URL}${path}`, { headers: HEADERS, signal: controller.signal });
    if (!response.ok) throw new Error(`Meteoroloji servisi yanıt vermedi (${response.status}).`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

type Station = {
  il: string;
  ilce: string;
  sondurumIstNo: number;
  gunlukTahminIstNo: number;
};

type Observation = {
  hadiseKodu: string;
  sicaklik: number;
  hissedilenSicaklik?: number;
  nem: number;
  ruzgarHiz: number;
  yagis24Saat: number;
  veriZamani: string;
};

type DailyRaw = Record<string, number | string>;

const cache = new Map<string, { at: number; report: Promise<WeatherReport> }>();

/** Hedefin önbellek anahtarı; ~1 km'lik yuvarlama ile aynı semtteki mekanlar aynı sonucu paylaşır. */
export function weatherKey(target: WeatherTarget) {
  return 'city' in target
    ? `il:${target.city}`
    : `${target.latitude.toFixed(2)},${target.longitude.toFixed(2)}`;
}

/**
 * Hedefin MGM istasyonundan son ölçüm ve 5 günlük tahmin.
 * force: önbelleği atlayıp MGM'den yeniden çeker (otomatik/elle yenileme).
 */
export function fetchWeather(
  target: WeatherTarget,
  { force = false }: { force?: boolean } = {}
): Promise<WeatherReport> {
  const key = weatherKey(target);
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < CACHE_MS) return hit.report;

  // Çevrimdışıyken son ölçüm gelir; fetchedAt eski saati gösterir.
  const report = withOfflineFallback(`weather:${key}`, () => loadWeather(target)).then((r) => r.data);
  cache.set(key, { at: Date.now(), report });
  // Hata önbellekte kalmasın; bir sonraki açılışta yeniden denensin.
  report.catch(() => cache.delete(key));
  return report;
}

async function findStation(target: WeatherTarget): Promise<Station | undefined> {
  if ('city' in target) {
    // Bir il için tek kayıt döner: mgm.gov.tr'de il seçilince gösterilen il merkezi.
    const stations = await get<Station[]>(`/merkezler?il=${encodeURIComponent(target.city)}`);
    return stations[0];
  }
  return get<Station>(`/merkezler/lokasyon?enlem=${target.latitude}&boylam=${target.longitude}`);
}

async function loadWeather(target: WeatherTarget): Promise<WeatherReport> {
  const station = await findStation(target);
  if (!station?.sondurumIstNo) throw new Error('Bu konuma yakın bir meteoroloji istasyonu bulunamadı.');

  const [observations, daily] = await Promise.all([
    get<Observation[]>(`/sondurumlar?istno=${station.sondurumIstNo}`),
    get<DailyRaw[]>(`/tahminler/gunluk?istno=${station.gunlukTahminIstNo}`).catch(() => []),
  ]);

  const obs = observations[0];
  const temperature = value(obs?.sicaklik);
  const current: CurrentWeather | null =
    obs && temperature !== null
      ? {
          ...condition(obs.hadiseKodu),
          temperature,
          feelsLike: value(obs.hissedilenSicaklik),
          humidity: value(obs.nem),
          windSpeed: value(obs.ruzgarHiz),
          rain24h: value(obs.yagis24Saat),
          observedAt: new Date(obs.veriZamani),
        }
      : null;

  const day = daily[0];
  const forecast: DailyForecast[] = [];
  for (let i = 1; day && i <= 5; i++) {
    const min = value(day[`enDusukGun${i}`] as number);
    const max = value(day[`enYuksekGun${i}`] as number);
    const date = day[`tarihGun${i}`];
    if (min === null || max === null || typeof date !== 'string') continue;
    // MGM günü Türkiye tarihinin UTC gece yarısı olarak yazar ("2026-12-23T00:00:00.000Z").
    const dateKey = date.slice(0, 10);
    forecast.push({
      ...condition(day[`hadiseGun${i}`] as string),
      dateKey,
      date: new Date(`${dateKey}T12:00:00`),
      min,
      max,
    });
  }

  return {
    place: 'city' in target ? station.il : [station.il, station.ilce].filter(Boolean).join(' / '),
    current,
    forecast,
    fetchedAt: new Date(),
  };
}

/** Hadise kodunu Ionicons simgesine çevirir; geceleri açık/az bulutlu için ay simgesi. */
export type WeatherIconName = ComponentProps<typeof Ionicons>['name'];

export function weatherIcon(code: string, night = false): WeatherIconName {
  switch (code) {
    case 'A':
    case 'SCK':
      return night ? 'moon-outline' : 'sunny-outline';
    case 'AB':
    case 'PB':
      return night ? 'cloudy-night-outline' : 'partly-sunny-outline';
    case 'CB':
    case 'SGK':
      return 'cloudy-outline';
    case 'HY':
    case 'Y':
    case 'KY':
    case 'HHY':
    case 'HSY':
    case 'SY':
    case 'KSY':
    case 'MSY':
      return 'rainy-outline';
    case 'KKY':
    case 'HKY':
    case 'K':
    case 'YKY':
    case 'DY':
      return 'snow-outline';
    case 'GSY':
    case 'KGSY':
      return 'thunderstorm-outline';
    case 'R':
    case 'GKR':
    case 'KKR':
    case 'KF':
      return 'flag-outline';
    case 'SIS':
    case 'PUS':
    case 'DMN':
      return 'reorder-three-outline';
    default:
      return 'partly-sunny-outline';
  }
}

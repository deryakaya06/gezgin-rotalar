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

/** Telefonda MGM, web'de (CORS izni veren) Open-Meteo kullanılır; iki platformda da hava durumu var. */
export const isWeatherAvailable = true;
const USE_OPEN_METEO = Platform.OS === 'web';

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
  /** Verinin çekildiği an. */
  fetchedAt: Date;
  /** Verinin kaynağı, kartın altında gösterilir (eski önbellek kayıtlarında yok). */
  source?: string;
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
  if (USE_OPEN_METEO) return loadOpenMeteo(target);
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
    source: 'Meteoroloji Genel Müdürlüğü',
  };
}

/**
 * Web sürümü: MGM tarayıcıya CORS izni vermediği için Open-Meteo (ücretsiz, anahtarsız,
 * CORS açık) kullanılır. WMO hava kodları MGM hadise kodlarına çevrilir; böylece simgeler,
 * etiketler ve isBadWeather iki kaynakta aynı çalışır.
 */
const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';
/** İl hedefleri için il merkezi koordinatları (MGM'nin il merkezi istasyonuna karşılık). */
const CITY_COORDINATES: Record<string, Coordinates> = {
  İstanbul: { latitude: 41.0082, longitude: 28.9784 },
};

/** WMO 4677 hava kodu (Open-Meteo) → MGM hadise kodu. */
export function wmoToMgm(code: number): string {
  if (code === 0) return 'A';
  if (code === 1) return 'AB';
  if (code === 2) return 'PB';
  if (code === 3) return 'CB';
  if (code === 45 || code === 48) return 'SIS';
  if (code >= 51 && code <= 55) return 'HY';
  if (code === 56 || code === 57) return 'KKY';
  if (code === 61) return 'HY';
  if (code === 63) return 'Y';
  if (code === 65) return 'KY';
  if (code === 66 || code === 67) return 'KKY';
  if (code === 71) return 'HKY';
  if (code === 73) return 'K';
  if (code === 75) return 'YKY';
  if (code === 77) return 'HKY';
  if (code === 80) return 'HSY';
  if (code === 81) return 'SY';
  if (code === 82) return 'KSY';
  if (code === 85 || code === 86) return 'K';
  if (code === 95) return 'GSY';
  if (code === 96 || code === 99) return 'KGSY';
  return '';
}

type OpenMeteoResponse = {
  utc_offset_seconds: number;
  current?: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number | null;
    relative_humidity_2m: number | null;
    wind_speed_10m: number | null;
    weather_code: number;
  };
  hourly?: { precipitation: (number | null)[] };
  daily?: {
    time: string[];
    weather_code: number[];
    temperature_2m_min: number[];
    temperature_2m_max: number[];
  };
};

async function loadOpenMeteo(target: WeatherTarget): Promise<WeatherReport> {
  const coordinates = 'city' in target ? CITY_COORDINATES[target.city] : target;
  if (!coordinates) throw new Error('Bu il için hava durumu bulunamadı.');

  const params = new URLSearchParams({
    latitude: String(coordinates.latitude),
    longitude: String(coordinates.longitude),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code',
    hourly: 'precipitation',
    past_hours: '24',
    forecast_hours: '0',
    daily: 'weather_code,temperature_2m_min,temperature_2m_max',
    forecast_days: '6',
    timezone: 'Europe/Istanbul',
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let data: OpenMeteoResponse;
  try {
    const response = await fetch(`${OPEN_METEO_URL}?${params}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`Hava durumu servisi yanıt vermedi (${response.status}).`);
    data = (await response.json()) as OpenMeteoResponse;
  } finally {
    clearTimeout(timer);
  }

  const c = data.current;
  const rain = data.hourly?.precipitation.filter((n): n is number => typeof n === 'number');
  const current: CurrentWeather | null = c
    ? {
        ...condition(wmoToMgm(c.weather_code)),
        temperature: Math.round(c.temperature_2m),
        feelsLike: c.apparent_temperature == null ? null : Math.round(c.apparent_temperature),
        humidity: c.relative_humidity_2m,
        windSpeed: c.wind_speed_10m == null ? null : Math.round(c.wind_speed_10m),
        rain24h: rain?.length ? Math.round(rain.reduce((a, b) => a + b, 0) * 10) / 10 : null,
        // Saat yerel (Europe/Istanbul) gelir; UTC farkıyla gerçek ana çevrilir.
        observedAt: new Date(Date.parse(`${c.time}:00Z`) - data.utc_offset_seconds * 1000),
      }
    : null;

  // MGM gibi bugünden sonraki 5 gün.
  const d = data.daily;
  const forecast: DailyForecast[] = (d?.time ?? []).slice(1, 6).map((dateKey, j) => {
    const i = j + 1;
    return {
      ...condition(wmoToMgm(d!.weather_code[i])),
      dateKey,
      date: new Date(`${dateKey}T12:00:00`),
      min: Math.round(d!.temperature_2m_min[i]),
      max: Math.round(d!.temperature_2m_max[i]),
    };
  });

  return {
    place: 'city' in target ? target.city : 'mekânın konumu',
    current,
    forecast,
    fetchedAt: new Date(),
    source: 'Open-Meteo',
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

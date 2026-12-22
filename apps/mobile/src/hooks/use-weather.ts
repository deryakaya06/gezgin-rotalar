import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  fetchWeather,
  isWeatherAvailable,
  WEATHER_REFRESH_MS,
  type WeatherReport,
  type WeatherTarget,
} from '@/services/weather';

type Result = { key: string; report?: WeatherReport; error?: string };

/**
 * Bir koordinatın ya da ilin hava durumu; ekran açık kaldıkça MGM'deki yeni ölçümlerle güncellenir:
 * her WEATHER_REFRESH_MS'de bir ve uygulama arka plandan öne geldiğinde yeniden çekilir.
 * Yenileme sırasında eski veri ekranda kalır; hata olursa son başarılı veri korunur.
 */
export function useWeather(target: WeatherTarget | null | undefined) {
  // Hedef her çizimde yeni bir nesne olabilir; efektler yalnızca ilkel değerlere bağlanır.
  const city = target && 'city' in target ? target.city : undefined;
  const latitude = target && 'latitude' in target ? target.latitude : undefined;
  const longitude = target && 'longitude' in target ? target.longitude : undefined;
  const key = city
    ? `il:${city}`
    : latitude === undefined || longitude === undefined
      ? ''
      : `${latitude},${longitude}`;
  const enabled = isWeatherAvailable && !!key;

  const [result, setResult] = useState<Result | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Aynı anda iki istek dönerse yalnızca en sonuncusu yazılır.
  const requestId = useRef(0);

  const load = useCallback(
    (force: boolean) => {
      if (!enabled) return Promise.resolve();
      const id = ++requestId.current;
      const request: WeatherTarget = city ? { city } : { latitude: latitude!, longitude: longitude! };
      return fetchWeather(request, { force })
        .then((report) => {
          if (id === requestId.current) setResult({ key, report });
        })
        .catch((e: Error) => {
          console.log('Hava durumu alınamadı:', e.message);
          if (id !== requestId.current) return;
          setResult((prev) =>
            prev?.key === key && prev.report
              ? prev // Eski ölçümü göstermeye devam et; bir sonraki yenilemede tekrar denenir.
              : { key, error: 'Hava durumu şu an alınamadı.' }
          );
        });
    },
    [enabled, key, city, latitude, longitude]
  );

  useEffect(() => {
    if (!enabled) return;
    const ids = requestId;
    load(false);
    const timer = setInterval(() => load(true), WEATHER_REFRESH_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') load(true);
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
      ids.current++; // Ekrandan çıkınca dönen yanıtlar yok sayılır.
    };
  }, [enabled, load]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    load(true).finally(() => setRefreshing(false));
  }, [load]);

  const current = result?.key === key ? result : null;
  return {
    available: isWeatherAvailable,
    report: current?.report ?? null,
    error: current?.error ?? '',
    loading: enabled && !current,
    refreshing,
    refresh,
  };
}

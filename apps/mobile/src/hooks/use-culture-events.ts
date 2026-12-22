import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { fetchCultureEvents, isEventsAvailable, type EventsResult } from '@/services/events';

/**
 * İstanbul'daki tiyatro ve sergiler. Ekran açılınca ve uygulama öne gelince çekilir
 * (yarım saatlik önbellekle); refresh() önbelleği atlayıp kaynaklardan yeniden çeker.
 */
export function useCultureEvents() {
  const [result, setResult] = useState<EventsResult | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);

  const load = useCallback((force: boolean) => {
    if (!isEventsAvailable) return Promise.resolve();
    return fetchCultureEvents({ force })
      .then((next) => {
        if (!mounted.current) return;
        setResult(next);
        setError('');
      })
      .catch((e: Error) => {
        console.log('Etkinlikler alınamadı:', e.message);
        // Önceki liste varsa ekranda kalır; yoksa hata gösterilir.
        if (mounted.current) setError('Etkinlikler şu an alınamadı. Aşağı çekerek tekrar dene.');
      });
  }, []);

  useEffect(() => {
    mounted.current = true;
    load(false);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') load(false);
    });
    return () => {
      mounted.current = false;
      subscription.remove();
    };
  }, [load]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    load(true).finally(() => mounted.current && setRefreshing(false));
  }, [load]);

  return {
    available: isEventsAvailable,
    events: result?.events ?? [],
    failedSources: result?.failedSources ?? [],
    fetchedAt: result?.fetchedAt ?? null,
    loading: isEventsAvailable && !result && !error,
    error: result ? '' : error,
    refreshing,
    refresh,
  };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  fetchCultureEvents,
  isEventsAvailable,
  loadSavedCultureEvents,
  type EventsResult,
} from '@/services/events';

/** Ekranda ne var: hiçbir şey, cihazda saklanan eski program, kaynakların bir kısmı ya da güncel program. */
type Shown = 'none' | 'saved' | 'partial' | 'fresh';

/**
 * İstanbul'daki tiyatro ve sergiler. Önce cihazda saklanan son program anında gösterilir;
 * güncel program arkada çekilir (yarım saatlik önbellekle) ve kaynaklar geldikçe ekrana
 * eklenir. refresh() önbelleği atlayıp kaynaklardan yeniden çeker.
 */
export function useCultureEvents() {
  const [result, setResult] = useState<EventsResult | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  // Ekran açılınca çekim hemen başladığı için true başlar.
  const [updating, setUpdating] = useState(isEventsAvailable);
  const mounted = useRef(true);
  const shown = useRef<Shown>('none');

  const show = useCallback((next: EventsResult, kind: Shown) => {
    if (!mounted.current) return;
    shown.current = kind;
    setResult(next);
  }, []);

  const load = useCallback(
    (force: boolean) => {
      if (!isEventsAvailable) return Promise.resolve();
      return fetchCultureEvents({
        force,
        // Kaynaklardan biri gelince gösterilir; ama elde tam bir (saklanmış) liste varsa
        // yarım liste onun yerini almaz, güncel program tamamlanınca değişir.
        onPartial: (partial) => {
          if (shown.current === 'none' || shown.current === 'partial') show(partial, 'partial');
        },
      })
        .then((next) => {
          show(next, 'fresh');
          if (mounted.current) setError('');
        })
        .catch((e: Error) => {
          console.log('Etkinlikler alınamadı:', e.message);
          // Önceki liste varsa ekranda kalır; yoksa hata gösterilir.
          if (mounted.current) setError('Etkinlikler şu an alınamadı. Aşağı çekerek tekrar dene.');
        })
        .finally(() => mounted.current && setUpdating(false));
    },
    [show]
  );

  useEffect(() => {
    mounted.current = true;
    loadSavedCultureEvents()
      .then((saved) => {
        if (saved && shown.current === 'none') show(saved, 'saved');
      })
      .catch(() => {});
    load(false);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setUpdating(true);
      load(false);
    });
    return () => {
      mounted.current = false;
      subscription.remove();
    };
  }, [load, show]);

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
    /** Ekranda bir liste varken güncel program hâlâ geliyor. */
    updating: !!result && updating && !refreshing,
    error: result ? '' : error,
    refreshing,
    refresh,
  };
}

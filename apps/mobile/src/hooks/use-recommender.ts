import { useCallback, useEffect, useState } from 'react';
import {
  learnSignalWeights,
  trainRecommender,
  type Interaction,
  type Location,
  type RecommenderModel,
  type WithId,
} from '@repo/shared';

import { fetchRecentInteractions } from '@/services/checkins';
import { fetchLocations } from '@/services/locations';

/** Model bu kadar son check-in ile eğitilir (Spark kotası için sınırlı tutulur). */
const TRAINING_SIZE = 400;
/** Eğitilmiş model bu süre boyunca ekranlar arasında yeniden kullanılır. */
const CACHE_MS = 5 * 60 * 1000;

export type RecommenderData = {
  model: RecommenderModel;
  locations: WithId<Location>[];
  locationsById: Map<string, WithId<Location>>;
  /** Eğitim verisi (modeli değerlendirmek için saklanır). */
  interactions: Interaction[];
  /** Lojistik regresyonla bütün kullanıcıların verisinden öğrenilen sinyal ağırlıkları. */
  learned: ReturnType<typeof learnSignalWeights>;
};

let cache: { at: number; promise: Promise<RecommenderData> } | null = null;

/** Son check-in'leri ve mekanları indirip öneri modelini cihazda eğitir (önbellekli). */
export function loadRecommender(force = false): Promise<RecommenderData> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.promise;
  const promise = Promise.all([fetchRecentInteractions(TRAINING_SIZE), fetchLocations()]).then(
    ([interactions, locations]) => ({
      model: trainRecommender(interactions, locations, Date.now()),
      locations,
      locationsById: new Map(locations.map((l) => [l.id, l])),
      interactions,
      learned: learnSignalWeights(interactions, locations),
    })
  );
  cache = { at: Date.now(), promise };
  // Başarısız yükleme önbellekte kalmasın; bir sonraki çağrı yeniden dener.
  promise.catch(() => {
    if (cache?.promise === promise) cache = null;
  });
  return promise;
}

export function useRecommender() {
  const [data, setData] = useState<RecommenderData | null>(null);
  const [error, setError] = useState('');

  const load = useCallback((force = false) => {
    let cancelled = false;
    loadRecommender(force)
      .then((next) => {
        if (cancelled) return;
        setData(next);
        setError('');
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => load(), [load]);

  return { data, error, reload: () => load(true) };
}

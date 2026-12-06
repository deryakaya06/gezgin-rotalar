import { useCallback, useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { useAuth } from '@/context/auth';

/**
 * "Bunu önerme" denen mekanlar. Cihazda kullanıcı başına saklanır; öneri listelerinden
 * çıkarılır ve kişisel modelde negatif örnek olarak kullanılır. Ekranlar aynı listeyi
 * paylaşsın diye küçük bir modül deposu tutulur.
 */
const EMPTY: ReadonlySet<string> = new Set();
let state: { uid: string | null; ids: ReadonlySet<string> } = { uid: null, ids: EMPTY };
const listeners = new Set<() => void>();

const storageKey = (uid: string) => `dismissed-places-v1:${uid}`;

function set(uid: string, ids: ReadonlySet<string>) {
  state = { uid, ids };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDismissedPlaces() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const snapshot = useSyncExternalStore(subscribe, () => state);

  useEffect(() => {
    if (!uid || state.uid === uid) return;
    AsyncStorage.getItem(storageKey(uid))
      .then((raw) => set(uid, new Set(raw ? (JSON.parse(raw) as string[]) : [])))
      .catch(() => set(uid, EMPTY));
  }, [uid]);

  const update = useCallback(
    (next: ReadonlySet<string>) => {
      if (!uid) return;
      set(uid, next);
      AsyncStorage.setItem(storageKey(uid), JSON.stringify([...next])).catch(() => undefined);
    },
    [uid]
  );

  const ids = snapshot.uid === uid ? snapshot.ids : EMPTY;
  return {
    dismissedIds: ids,
    dismiss: (id: string) => update(new Set([...ids, id])),
    clear: () => update(EMPTY),
  };
}

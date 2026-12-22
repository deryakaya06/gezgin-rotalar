import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { useColorScheme as useSystem } from 'react-native';

type Mode = 'light' | 'dark';
const key = 'gezgin.theme';
let preference: Mode | undefined;
const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((fn) => fn());
}
let pending: Promise<unknown> | undefined;
function subscribe(fn: () => void) {
  listeners.add(fn);
  pending ??= AsyncStorage.getItem(key)
    .then((value) => {
      if (!preference && (value === 'dark' || value === 'light')) {
        preference = value;
        notify();
      }
    })
    .catch(() => {});
  return () => {
    listeners.delete(fn);
  };
}
export function selectTheme(mode: Mode) {
  preference = mode;
  notify();
  pending = Promise.resolve(pending)
    .then(() => AsyncStorage.setItem(key, mode))
    .catch(() => {});
}
export function useColorScheme(): Mode {
  const system = useSystem();
  return useSyncExternalStore(
    subscribe,
    () => preference ?? system ?? 'light',
    () => 'light' as const,
  );
}

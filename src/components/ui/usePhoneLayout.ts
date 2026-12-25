import { useSyncExternalStore } from 'react';

// Même seuil que mobile-priority.css, y compris après rotation du téléphone.
const query =
  '(max-width: 700px), (max-width: 960px) and (max-height: 500px) and (orientation: landscape) and (pointer: coarse)';
const viewport = typeof window !== 'undefined' ? window.matchMedia?.(query) : undefined;

function subscribe(notify: () => void) {
  viewport?.addEventListener('change', notify);
  return () => viewport?.removeEventListener('change', notify);
}

export function usePhoneLayout() {
  return useSyncExternalStore(
    subscribe,
    () => viewport?.matches ?? false,
    () => false,
  );
}

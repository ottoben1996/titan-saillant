import { flushSync } from 'react-dom';

export interface OrigineTransition {
  x: number;
  y: number;
}

let derniereOrigine: OrigineTransition | null = null;

/** Mémorise la position du dernier geste (souris ou doigt) pour ancrer l'onde. */
export function suivreOrigineGeste(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener(
    'pointerdown',
    (event) => {
      derniereOrigine = { x: event.clientX, y: event.clientY };
    },
    { passive: true, capture: true },
  );
}

function animationsCoupeees(): boolean {
  if (typeof window === 'undefined') return true;
  if (document.documentElement.hasAttribute('data-still') || document.documentElement.dataset.perf === 'bas')
    return true;
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return true;
  }
  return false;
}

/**
 * Enveloppe un changement d'état visuel dans l'API View Transitions si le
 * navigateur la supporte et que l'appareil n'est ni bridé ni en mouvement réduit.
 *
 * En mode `onde`, une onde circulaire part du dernier geste (changement d'accent
 * ou bascule Ottman ↔ Laura) et balaie l'écran sans dépendance externe.
 */
export function lancerTransitionVue(
  action: () => void,
  options?: { origine?: OrigineTransition; onde?: boolean },
): void {
  if (typeof document === 'undefined' || typeof document.startViewTransition !== 'function' || animationsCoupeees()) {
    action();
    return;
  }

  const root = document.documentElement;
  const onde = Boolean(options?.onde);

  if (onde) {
    const point = options?.origine ?? derniereOrigine;
    const x = point?.x ?? window.innerWidth / 2;
    const y = point?.y ?? window.innerHeight / 2;
    const rayon = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.style.setProperty('--vt-x', `${Math.round(x)}px`);
    root.style.setProperty('--vt-y', `${Math.round(y)}px`);
    root.style.setProperty('--vt-r', `${Math.ceil(rayon)}px`);
    root.dataset.vt = 'onde';
  }

  try {
    const transition = document.startViewTransition(() => {
      flushSync(action);
    });
    void transition.finished.finally(() => {
      if (onde) delete root.dataset.vt;
    });
  } catch {
    if (onde) delete root.dataset.vt;
    action();
  }
}

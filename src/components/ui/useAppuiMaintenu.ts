import type { PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useRef } from 'react';

/**
 * Appui maintenu progressif pour les boutons « + » et « − » de séance.
 *
 * Un appui court laisse agir le `onClick` classique (accessibilité, clavier et
 * tests inchangés). Maintenu au-delà de 380 ms, le pas répète à 130 ms puis
 * accélère à 65 ms — pour ajuster une charge lourde d'une seule main sans
 * tapoter huit fois.
 */
export function useAppuiMaintenu(action: () => void) {
  const actionRef = useRef(action);
  actionRef.current = action;

  const timerRef = useRef<number | null>(null);
  const aRepeteRef = useRef(false);

  const stop = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    },
    [],
  );

  const planifier = (delai: number, coups: number) => {
    timerRef.current = window.setTimeout(() => {
      aRepeteRef.current = true;
      actionRef.current();
      const prochain = coups >= 5 ? 65 : 130;
      planifier(prochain, coups + 1);
    }, delai);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    aRepeteRef.current = false;
    stop();
    planifier(380, 0);
  };

  const onClick = () => {
    if (aRepeteRef.current) {
      aRepeteRef.current = false;
      return;
    }
    actionRef.current();
  };

  return {
    onPointerDown,
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onClick,
  };
}

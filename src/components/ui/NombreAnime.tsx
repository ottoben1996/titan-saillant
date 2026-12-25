import NumberFlow from '@number-flow/react';
import { formatNombre } from '../../workout/followup';

interface NombreAnimeProps {
  /** Valeur à afficher. */
  valeur: number;
  /** Décimales maximales conservées, comme partout ailleurs dans l'application. */
  decimals?: number;
  /** Décimales minimales (0 par défaut : « 78 kg », jamais « 78,0 kg »). */
  minDecimals?: number;
  /** Unité accolée, alignée sur la valeur. */
  suffixe?: string;
}

function supporteCustomElement(): boolean {
  if (typeof window === 'undefined' || typeof customElements === 'undefined') return false;
  const ctor = customElements.get('number-flow-react');
  return Boolean(ctor && typeof (ctor.prototype as { willUpdate?: unknown }).willUpdate === 'function');
}

/**
 * Un grand nombre qui défile au lieu de sauter.
 *
 * Repli : l'élément personnalisé de number-flow n'est enregistré que dans un
 * navigateur. Là où il ne l'est pas (jsdom, moteur sans éléments personnalisés),
 * le nombre s'écrit en clair, sans mouvement.
 */
export function NombreAnime({ valeur, decimals = 1, minDecimals = 0, suffixe }: NombreAnimeProps) {
  const nombre = Number.isFinite(valeur) ? valeur : 0;
  const texte = `${formatNombre(nombre, decimals)}${suffixe ? ` ${suffixe}` : ''}`;

  if (!supporteCustomElement() || document.documentElement.hasAttribute('data-still')) return <span>{texte}</span>;

  return (
    <NumberFlow
      value={nombre}
      locales="fr-FR"
      format={{ minimumFractionDigits: minDecimals, maximumFractionDigits: decimals }}
      suffix={suffixe ? ` ${suffixe}` : undefined}
      aria-label={texte}
      willChange
    />
  );
}

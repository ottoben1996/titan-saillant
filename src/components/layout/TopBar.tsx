import type { ReactNode } from 'react';
import { FullScreenButton } from '../ui/FullScreenButton';
import { ChevronLeft, X } from '../ui/Icons';
import { LogoMark } from '../ui/LogoMark';

/**
 * Ce que porte le bord gauche de la barre :
 *  - `onglet` : marque à gauche, avatar du profil à droite ;
 *  - `retour` : un chevron qui remonte d'un niveau (bilan) ;
 *  - `fermer` : une croix qui quitte la séance.
 */
export type ModeBarre = 'onglet' | 'retour' | 'fermer';

interface TopBarProps {
  children?: ReactNode;
  mode: ModeBarre;
  onBack: () => void;
  backLabel: string;
  isOnline: boolean;
  /** Titre de l'écran courant : il apparaît au défilement, quand le grand titre s'efface. */
  titre?: string;
  /** Initiale du profil actif, affichée dans l'avatar des écrans racines. */
  initiale: string;
  onChangerProfil: () => void;
}

export function TopBar({ mode, onBack, backLabel, isOnline, titre, initiale, onChangerProfil, children }: TopBarProps) {
  return (
    <header className="topbar" data-mode={mode}>
      <div className="topbar-gauche">
        {mode !== 'onglet' && (
          <button className="icon-button" type="button" onClick={onBack} aria-label={backLabel}>
            {mode === 'fermer' ? <X size={20} /> : <ChevronLeft size={22} />}
          </button>
        )}
        {mode === 'onglet' && (
          <span className="coach-logo">
            <LogoMark size={26} />
            <strong>Coach</strong>
          </span>
        )}
      </div>
      {children ??
        (titre && (
          <span className="topbar-titre" aria-hidden="true">
            {titre}
          </span>
        ))}
      <div className="topbar-droite">
        <FullScreenButton />
        {/* Le mode local est la situation normale : seul le passage hors ligne
            apporte une information utile à la personne. */}
        {!isOnline && (
          <span className="connection-pill offline" role="status">
            <span className="connection-dot" aria-hidden="true" />
            Hors ligne
          </span>
        )}
        {mode === 'onglet' && (
          <button className="topbar-avatar" type="button" onClick={onChangerProfil} aria-label="Changer de profil">
            <span aria-hidden="true">{initiale}</span>
          </button>
        )}
      </div>
    </header>
  );
}

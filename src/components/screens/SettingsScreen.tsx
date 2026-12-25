import { useEffect, useRef, useState } from 'react';
import { type AccentId, accents } from '../../domain/palettes';
import type { ProfileId } from '../../domain/types';
import type { ProgramEdition } from '../../storage/programSelection';
import { openView } from '../../performance/phone';
import { importProfileData, type ResumeSauvegarde, resumerSauvegarde } from '../../storage/backup';
import { telechargerCalendrierSuivi, telechargerSauvegarde } from '../../storage/backupFile';
import { debutDePause, mettreEnPause, reprendreCycle } from '../../storage/cyclePause';
import { journalEnTexte, lireErreurs, viderErreurs } from '../../storage/journalErreurs';
import { type EtatPersistance, etatPersistance, libellePersistance } from '../../storage/persistance';
import { deleteProfileData, listSessions } from '../../storage/sessionRepository';
import { isSoundEnabled, playTimerChime, setSoundEnabled } from '../../workout/alerts';
import { ArrowRight, Check, DownloadSimple, Timer, Trash, Warning } from '../ui/Icons';
import { profileLabels } from './HomeScreen';

const ERASE_WORD = 'SUPPRIMER';

interface SessionCounts {
  total: number;
  completed: number;
}

/** Rappel de sauvegarde affiché en tête du Profil. */
export interface RappelSauvegarde {
  sessions: number;
  joursDepuisExport?: number;
  onExport: () => void;
  onLater: () => void;
}

interface SettingsScreenProps {
  profile: ProfileId;
  /** Couleur choisie par ce profil, appliquée immédiatement. */
  accent: AccentId;
  onAccentChange: (accent: AccentId) => void;
  /** Rappel de sauvegarde : présent seulement quand les données méritent d'être mises à l'abri. */
  sauvegarde?: RappelSauvegarde;
  onSwitch: () => void;
  onNotice: (notice: string) => void;
  onImported: () => void;
  isOnline: boolean;
  offlineReady: boolean;
  serviceWorkerReady: boolean;
  installAvailable: boolean;
  onInstall: () => void;
  notificationPermission: NotificationPermission | 'unsupported';
  onEnableNotifications: () => void;
  /** Force la vérification d'une nouvelle version (service worker). */
  onCheckUpdate: () => void;
  programEdition?: ProgramEdition;
  onProgramEditionChange?: (edition: ProgramEdition) => void;
}

/** Version réellement embarquée dans cette copie de l'application. */
function buildLabel(): string {
  const date = new Date(__BUILD_DATE__);
  if (Number.isNaN(date.getTime())) return 'inconnue';
  return date.toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function describeSessions(counts: SessionCounts | null): string {
  if (!counts) return 'toutes les données de ce profil';
  if (counts.total === 0) return 'aucune séance enregistrée';
  const total = `${counts.total} séance${counts.total > 1 ? 's' : ''} enregistrée${counts.total > 1 ? 's' : ''}`;
  const inProgress = counts.total - counts.completed;
  return inProgress > 0 ? `${total} (dont ${inProgress} en cours)` : total;
}

export function SettingsScreen({
  accent,
  onAccentChange,
  profile,
  sauvegarde,
  onSwitch,
  onNotice,
  onImported,
  isOnline,
  offlineReady,
  serviceWorkerReady,
  installAvailable,
  onInstall,
  notificationPermission,
  onEnableNotifications,
  onCheckUpdate,
  programEdition,
  onProgramEditionChange,
}: SettingsScreenProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled());
  /** Journal local des erreurs : combien, et depuis quand. */
  const [erreurs, setErreurs] = useState(() => lireErreurs());
  /** Consignes d'installation : la seule voie possible sur iPhone. */
  const aInstaller = (() => {
    if (typeof window === 'undefined') return false;
    const estIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    // `matchMedia` n'existe pas dans tous les environnements : on ne suppose rien.
    const enPleinEcran =
      typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
    const dejaInstalle = enPleinEcran || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    return estIOS && !dejaInstalle;
  })();

  /** Cycle en pause : la date de mise en pause, ou rien. */
  const [pause, setPause] = useState<Date | undefined>(() => debutDePause(profile));
  const [counts, setCounts] = useState<SessionCounts | null>(null);
  const [eraseConfirming, setEraseConfirming] = useState(false);
  const [eraseWord, setEraseWord] = useState('');
  const [erasing, setErasing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void listSessions(profile)
      .then((items) => {
        if (cancelled) return;
        setCounts({ total: items.length, completed: items.filter((item) => item.completedAt).length });
      })
      .catch(() => {
        if (!cancelled) setCounts(null);
      });
    return () => {
      cancelled = true;
    };
  }, [profile]);

  const download = async () => {
    await telechargerSauvegarde(profile);
    onNotice('Sauvegarde exportée.');
  };

  const ajouterAuCalendrier = () => {
    telechargerCalendrierSuivi(profile);
    onNotice('Fichier prêt : ouvre-le pour inscrire les huit rendez-vous.');
  };

  /**
   * L'import est une fusion par identifiant : il peut donc **rajeunir** des
   * séances et des mesures déjà présentes. On lit le fichier une première fois,
   * sans rien écrire, pour annoncer ce qu'il contient avant de l'appliquer.
   */
  const preparerImport = async (file: File) => {
    try {
      const resume = await resumerSauvegarde(await file.text(), profile);
      setImportEnAttente({ fichier: file, resume });
    } catch (error) {
      onNotice(error instanceof Error ? error.message : 'Fichier de sauvegarde invalide.');
    }
  };

  const confirmerImport = async () => {
    if (!importEnAttente) return;
    try {
      await importProfileData(await importEnAttente.fichier.text(), profile);
      setImportEnAttente(null);
      onImported();
      onNotice('Sauvegarde importée.');
    } catch (error) {
      setImportEnAttente(null);
      onNotice(error instanceof Error ? error.message : 'Fichier de sauvegarde invalide.');
    }
  };

  /** Fichier choisi, en attente de confirmation : rien n'est écrit avant. */
  const [importEnAttente, setImportEnAttente] = useState<{ fichier: File; resume: ResumeSauvegarde } | null>(null);

  /**
   * Ce que l'appareil accorde réellement à cette origine. Affiché tel quel :
   * annoncer « Disponibles » quoi qu'il arrive était un faux sentiment de
   * sécurité, alors que le navigateur a le droit d'évincer l'origine.
   */
  const [persistance, setPersistance] = useState<EtatPersistance>('indisponible');
  useEffect(() => {
    let annule = false;
    void etatPersistance().then((etat) => {
      if (!annule) setPersistance(etat);
    });
    return () => {
      annule = true;
    };
  }, []);

  const persistanceAffichee = libellePersistance(persistance);

  const eraseConfirmed = eraseWord.trim().toLocaleUpperCase('fr-FR') === ERASE_WORD;

  const erase = async () => {
    if (!eraseConfirmed || erasing) return;
    setErasing(true);
    try {
      await deleteProfileData(profile);
      onSwitch();
    } finally {
      setErasing(false);
    }
  };

  const cancelErase = () => {
    setEraseConfirming(false);
    setEraseWord('');
  };

  const apk = import.meta.env.MODE === 'apk';
  const statusLabel = (ok: boolean, ready: string, pending: string) => (ok ? ready : pending);

  return (
    <section className="content settings-content">
      <header className="large-title">
        <h1>Profil</h1>
      </header>

      <div className="profil-tete">
        <div className={`avatar avatar-${profile}`} aria-hidden="true">
          {profileLabels[profile][0]}
        </div>
        <div>
          <strong>{profileLabels[profile]}</strong>
          <small>
            Programme privé sur cet appareil
            {counts ? ` · ${describeSessions(counts)}` : ''}
          </small>
        </div>
        <button className="secondary-button" onClick={onSwitch} type="button">
          Changer de profil
        </button>
      </div>

      {/* Le suivi ne vit que dans ce téléphone : on propose de le mettre à l'abri. */}
      {sauvegarde && (
        <aside className="backup-card">
          <div>
            <p className="eyebrow">Sauvegarde</p>
            <strong>Ton suivi n'existe que sur ce téléphone</strong>
            <small>
              {sauvegarde.sessions} séances enregistrées
              {sauvegarde.joursDepuisExport !== undefined
                ? ` · dernière sauvegarde il y a ${sauvegarde.joursDepuisExport} jours`
                : ' · jamais sauvegardé'}
            </small>
          </div>
          <div className="backup-actions">
            <button type="button" className="primary-button" onClick={sauvegarde.onExport}>
              <DownloadSimple size={16} /> Exporter
            </button>
            <button type="button" className="text-button" onClick={sauvegarde.onLater}>
              Plus tard
            </button>
          </div>
        </aside>
      )}

      {/* -------------------------------------------------- cycle en pause --- */}
      <section className="settings-section">
        <h2 className="settings-title">Programme d’entraînement</h2>
        <div className="settings-list">
          <label className="settings-field">
            <span>Version pour {profileLabels[profile]}</span>
            <select
              aria-label="Programme d’entraînement"
              value={programEdition ?? 1}
              onChange={(event) => onProgramEditionChange?.(Number(event.target.value) as ProgramEdition)}
            >
              <option value="1">Programme 1 · actuel</option>
              <option value="3">Programme 3 · PDF importé</option>
            </select>
            <small>Les séances déjà enregistrées restent inchangées.</small>
          </label>
        </div>
      </section>
      <section className="settings-section">
        <h2 className="settings-title">Titan Performance</h2>
        <div className="settings-list">
          {(
            [
              ['options', 'En salle et sauvegarde automatique'],
              ['photos', 'Photos avant et après'],
            ] as const
          ).map(([view, label]) => (
            <button type="button" className="toggle-row" key={view} onClick={() => openView(view)}>
              {label}
              <span aria-hidden="true">→</span>
            </button>
          ))}
        </div>
      </section>
      <section className="settings-section">
        <h2 className="settings-title">Mon cycle</h2>
        <div className="settings-list">
          <button
            type="button"
            className="toggle-row"
            aria-pressed={pause !== undefined}
            onClick={() => {
              if (pause) {
                reprendreCycle(profile);
                setPause(undefined);
                onNotice('Cycle repris : le point du samedi est de nouveau attendu.');
              } else {
                const maintenant = new Date();
                mettreEnPause(profile, maintenant);
                setPause(maintenant);
                onNotice('Cycle en pause : les courbes sont gelées, pas faussées.');
              }
            }}
          >
            <Timer size={21} />
            <span>
              <strong>{pause ? 'Cycle en pause' : 'Cycle en cours'}</strong>
              <small>
                {pause
                  ? `Depuis le ${pause.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} · aucun point attendu`
                  : 'Blessure, vacances, semaine chargée : mets le cycle en pause plutôt que de sauter un point'}
              </small>
            </span>
            <span className={`toggle-pill${pause ? ' on' : ''}`} aria-hidden="true">
              <i />
            </span>
          </button>
        </div>
      </section>

      {/* ----------------------------------------------------- rappels ------- */}
      <section className="settings-section">
        <h2 className="settings-title">Rappels</h2>
        <div className="settings-list">
          <div className="settings-row">
            <div>
              <strong>Point du samedi</strong>
              <small>
                Huit rendez-vous de 30 minutes, avec un rappel 30 minutes avant, dans le calendrier du téléphone.
              </small>
            </div>
          </div>
        </div>
        <button type="button" className="secondary-button full" onClick={ajouterAuCalendrier}>
          <Timer size={16} /> Ajouter à mon calendrier
        </button>
        <p className="settings-footnote">
          Aucune notification serveur : le rappel vient du calendrier du téléphone, qui ne rate jamais une alerte, même
          application fermée.
        </p>
      </section>

      {/* --------------------------------------------------- ma couleur ------ */}
      <section className="settings-section">
        <h2 className="settings-title">Apparence</h2>
        {/* Clin d'œil : la couleur de Laura n'a pas été choisie par quelqu'un d'autre. */}
        {profile === 'laura' && <p className="accent-teaser">Parce qu'Ottman te connaît pas, choisis par toi-même.</p>}
        <div className="accent-choices" role="radiogroup" aria-label="Couleur de l'application">
          {accents.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={accent === item.id}
              className={`accent-choice${accent === item.id ? ' on' : ''}`}
              onClick={() => onAccentChange(item.id)}
            >
              <span className="accent-dot" style={{ background: item.accent }} aria-hidden="true">
                {accent === item.id ? <Check size={18} weight="bold" /> : null}
              </span>
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------ préférences -- */}
      <section className="settings-section">
        <h2 className="settings-title">Préférences</h2>
        <div className="settings-list">
          <button
            className="toggle-row"
            aria-pressed={soundOn}
            onClick={() => {
              const next = !soundOn;
              setSoundOn(next);
              setSoundEnabled(next);
              if (next) playTimerChime('rest');
              onNotice(next ? 'Signal sonore activé.' : 'Signal sonore coupé.');
            }}
            type="button"
          >
            <Timer size={21} />
            <span>
              <strong>Signal sonore de fin de repos</strong>
              <small>{soundOn ? 'Activé · bip à la fin du chrono' : 'Coupé · vibration seulement'}</small>
            </span>
            <span className={`toggle-pill${soundOn ? ' on' : ''}`} aria-hidden="true">
              <i />
            </span>
          </button>
        </div>
      </section>

      {/* ----------------------------------------------------------- données -- */}
      <section className="settings-section">
        <h2 className="settings-title">Mes données</h2>
        <div className="settings-list">
          <button onClick={download} type="button">
            <DownloadSimple size={21} />
            <span>
              <strong>Exporter mes données</strong>
              <small>Créer une sauvegarde JSON de {profileLabels[profile]}</small>
            </span>
            <ArrowRight size={18} />
          </button>
          <button onClick={() => fileInput.current?.click()} type="button">
            <DownloadSimple size={21} />
            <span>
              <strong>Importer une sauvegarde</strong>
              <small>Restaurer un fichier JSON</small>
            </span>
            <ArrowRight size={18} />
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json"
            hidden
            onChange={(event) => {
              const fichier = event.target.files?.[0];
              // Remis à zéro pour pouvoir rejouer le même fichier après un refus.
              event.target.value = '';
              if (fichier) void preparerImport(fichier);
            }}
          />
          {!eraseConfirming && (
            <button className="danger-row" onClick={() => setEraseConfirming(true)} type="button">
              <Trash size={21} />
              <span>
                <strong>Effacer ce profil</strong>
                <small>Supprime uniquement les données de {profileLabels[profile]}</small>
              </span>
              <ArrowRight size={18} />
            </button>
          )}
        </div>

        {importEnAttente && (
          <div className="danger-confirm" role="alertdialog" aria-label="Confirmation de la restauration">
            <div className="danger-confirm-head">
              <Warning size={20} />
              <strong>Restaurer cette sauvegarde ?</strong>
            </div>
            <p className="danger-lead">
              Le fichier contient <strong>{importEnAttente.resume.sessions} séance(s)</strong> et{' '}
              <strong>{importEnAttente.resume.measurements} point(s) de suivi</strong>
              {importEnAttente.resume.exportedAt
                ? `, exportés le ${new Date(importEnAttente.resume.exportedAt).toLocaleDateString('fr-FR')}`
                : ''}
              . La restauration <strong>fusionne par identifiant</strong> : les séances et les mesures déjà présentes
              prennent la version du fichier, même si elle est plus ancienne que celle du téléphone.
            </p>
            <div className="danger-actions">
              <button className="secondary-button" onClick={() => setImportEnAttente(null)} type="button">
                Annuler
              </button>
              <button className="danger-button" onClick={() => void confirmerImport()} type="button">
                Restaurer
              </button>
            </div>
          </div>
        )}

        {eraseConfirming && (
          <div className="danger-confirm" role="alertdialog" aria-label="Confirmation de l’effacement du profil">
            <div className="danger-confirm-head">
              <Warning size={20} />
              <strong>Effacement définitif</strong>
            </div>
            <p className="danger-lead">
              Cette action supprime le profil de <strong>{profileLabels[profile]}</strong> et{' '}
              <strong>{describeSessions(counts)}</strong>. Les photos de ce profil seront aussi supprimées. Les
              sauvegardes déjà exportées resteront dans leur dossier, sans les photos.
            </p>
            <label className="danger-word">
              <span>Écris « {ERASE_WORD} » pour confirmer</span>
              <input
                type="text"
                value={eraseWord}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                onChange={(event) => setEraseWord(event.target.value)}
                placeholder={ERASE_WORD}
              />
            </label>
            <div className="danger-actions">
              <button className="secondary-button" onClick={cancelErase} disabled={erasing} type="button">
                Annuler
              </button>
              <button
                className="danger-button"
                onClick={() => void erase()}
                disabled={!eraseConfirmed || erasing}
                type="button"
              >
                {erasing ? 'Suppression…' : 'Effacer définitivement'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ------------------------------------------------ installation iOS --- */}
      {aInstaller && (
        <section className="settings-section">
          <h2 className="settings-title">Installer l’application</h2>
          <div className="settings-list">
            <div className="settings-row">
              <span>
                <strong>Sur iPhone, l’invite automatique n’existe pas</strong>
                <small>
                  Ouvre cette page dans Safari, appuie sur Partager, puis sur « Sur l’écran d’accueil ». L’application
                  s’ouvrira ensuite en plein écran, et le point du samedi fonctionnera hors connexion.
                </small>
              </span>
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------- application -- */}
      <section className="settings-section">
        <h2 className="settings-title">Application</h2>
        <div className="device-diagnostic">
          <div className="card-heading">
            <div>
              <p className="eyebrow">Prêt pour la salle</p>
              <h3>État de l’application</h3>
            </div>
          </div>
          <div className="diagnostic-list">
            <div>
              <span>Connexion</span>
              <strong className={isOnline ? 'ok' : 'warning'}>{isOnline ? 'En ligne' : 'Hors ligne'}</strong>
            </div>
            <div>
              <span>Mode hors ligne</span>
              <strong className={apk || offlineReady || serviceWorkerReady ? 'ok' : 'warning'}>
                {statusLabel(apk || offlineReady || serviceWorkerReady, 'Prêt', 'Préparation…')}
              </strong>
            </div>
            <div>
              <span>Données locales</span>
              <strong className={persistanceAffichee.protege ? 'ok' : 'warning'}>
                {typeof indexedDB === 'undefined' ? 'Indisponibles' : persistanceAffichee.texte}
              </strong>
            </div>
            {!apk && (
              <div>
                <span>Alertes de minuteur</span>
                <strong
                  className={
                    notificationPermission === 'granted' ? 'ok' : notificationPermission === 'denied' ? 'warning' : ''
                  }
                >
                  {notificationPermission === 'unsupported'
                    ? 'Non disponibles'
                    : notificationPermission === 'granted'
                      ? 'Activées'
                      : notificationPermission === 'denied'
                        ? 'Bloquées'
                        : 'À activer'}
                </strong>
              </div>
            )}
            <div>
              <span>Version</span>
              <strong className="ok">
                {import.meta.env.MODE === 'apk' && '6.0.0 · '}
                {buildLabel()}
              </strong>
            </div>
          </div>

          {/* Une mise à jour peut être vérifiée à la demande : plus besoin
              d'attendre la vérification automatique au retour au premier plan. */}
          {!apk && (
            <button type="button" className="secondary-button full update-check-btn" onClick={onCheckUpdate}>
              Rechercher une mise à jour
            </button>
          )}

          {/* Sans serveur, une erreur attrapée était montrée puis oubliée :
              aucune trace, donc aucun diagnostic possible après coup. */}
          <div className="settings-row error-log-row">
            <span>
              <strong>
                {erreurs.length === 0
                  ? 'Aucune erreur enregistrée'
                  : `${erreurs.length} erreur${erreurs.length > 1 ? 's' : ''} enregistrée${erreurs.length > 1 ? 's' : ''}`}
              </strong>
              <small>
                {erreurs.length === 0
                  ? 'Le journal reste vide tant que tout se passe bien.'
                  : 'Conservé sur cet appareil, sans jamais quitter le téléphone.'}
              </small>
            </span>
            {erreurs.length > 0 && (
              <span className="error-log-actions">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(journalEnTexte(erreurs))
                      .then(() => onNotice('Journal copié.'))
                      .catch(() => onNotice('Copie impossible sur ce navigateur.'));
                  }}
                >
                  Copier
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    viderErreurs();
                    setErreurs([]);
                    onNotice('Journal vidé.');
                  }}
                >
                  Vider
                </button>
              </span>
            )}
          </div>

          {!apk && notificationPermission === 'default' && (
            <button className="secondary-button full" onClick={onEnableNotifications} type="button">
              <Timer size={18} /> Activer les alertes système
            </button>
          )}
          {!apk && installAvailable && (
            <button className="primary-button full" onClick={onInstall} type="button">
              <DownloadSimple size={18} /> Installer Coach sur cet appareil
            </button>
          )}
        </div>
      </section>

      <p className="settings-footnote">Coach hors ligne · tes données restent sur cet appareil.</p>
      <p className="settings-footnote">
        Illustrations d’exercices :{' '}
        <a href="https://repdb.co" target="_blank" rel="noreferrer">
          Exercise data by RepDB (repdb.co)
        </a>
        .
      </p>
    </section>
  );
}

import { type RefObject, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { WeeklyMeasurement } from '../../domain/measurements';
import { PROGRAM_WEEKS } from '../../domain/programs';
import type { ProfileId, WorkoutDay, WorkoutPlan, WorkoutSession } from '../../domain/types';
import { Daily, SessionArt } from '../../performance/Daily';
import type { SerieAssiduite } from '../../workout/assiduite';
import { personalMinutes } from '../../workout/duration';
import { journey } from '../../workout/journey';

export { estimatedMinutes } from '../../workout/duration';

import {
  sessionTimestamp,
  type WeekSlotState,
  weeklyComparison,
  weekSlots,
  workoutDayLabel,
} from '../../workout/summary';
import { WorkoutPreview } from '../modals/WorkoutPreview';
import { Barbell, ChevronRight, Clock, List, Play, Repeat, Trash } from '../ui/Icons';
import { NombreAnime } from '../ui/NombreAnime';
import { usePhoneLayout } from '../ui/usePhoneLayout';

export const profileLabels: Record<ProfileId, string> = { ottman: 'Ottman', laura: 'Laura' };

const SLOT_STATES: Record<WeekSlotState, string> = {
  done: 'Terminée',
  today: 'Suggérée',
  upcoming: 'Libre',
};

const SLOT_ACTIONS: Record<WeekSlotState, string> = {
  done: 'Refaire',
  today: 'Commencer',
  upcoming: 'Commencer',
};

/** Le volume hebdomadaire cible : chaque profil a 4 créneaux prescrits. */
const WEEKLY_TARGET = 4;

const POURCENTAGE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export type NextBestAction =
  | { kind: 'resume'; label: string; description: string }
  | { kind: 'workout'; label: string; description: string; day: WorkoutDay }
  | { kind: 'measurement'; label: string; description: string }
  | { kind: 'recovery'; label: string; description: string };

export function getNextBestAction(options: {
  program: WorkoutPlan;
  history: readonly WorkoutSession[];
  activeSession: WorkoutSession | null;
  measurements: readonly WeeklyMeasurement[];
  now?: Date;
}): NextBestAction {
  const { program, history, activeSession, measurements, now = new Date() } = options;
  if (activeSession && !activeSession.completedAt) {
    return { kind: 'resume', label: 'Reprendre la séance', description: 'Continue là où tu t’es arrêté.' };
  }
  const today = weekSlots(program.days, history, now).find((slot) => slot.state === 'today');
  if (today) {
    return { kind: 'workout', label: `Démarrer ${today.day.name}`, description: today.day.subtitle, day: today.day };
  }
  const latestMeasurement = [...measurements]
    .filter((item) => item.measuredOn)
    .sort((a, b) => Date.parse(b.measuredOn ?? '') - Date.parse(a.measuredOn ?? ''))[0];
  if (latestMeasurement && now.getTime() - Date.parse(latestMeasurement.measuredOn ?? '') >= 7 * 86_400_000) {
    return {
      kind: 'measurement',
      label: 'Faire ton point hebdomadaire',
      description: 'Mets à jour tes mesures pour suivre ta progression.',
    };
  }
  return {
    kind: 'recovery',
    label: 'Prendre un jour de récupération',
    description: 'Les créneaux sont validés. Marche, hydrate-toi et récupère.',
  };
}

interface HomeScreenProps {
  posterOrigin?: RefObject<DOMRect | null>;
  profile: ProfileId;
  program: WorkoutPlan;
  history: WorkoutSession[];
  measurements?: WeeklyMeasurement[];
  onOpenFollowup?: () => void;
  onOpenProgression?: () => void;
  /** Vrai tant que la première lecture du stockage n'est pas revenue. */
  chargement?: boolean;
  activeSession: WorkoutSession | null;
  onStart: (day: WorkoutDay) => void;
  onResume: () => void;
  /** Supprime la séance en cours (lancée par erreur). */
  onDiscard: () => void;
  /** Série de semaines complètes, calculée par l'application. */
  serie?: SerieAssiduite;
  /** Semaine de charges active, affichée dans le sous-titre. */
  programWeek?: number;
}

/**
 * Quatre segments plutôt qu'un anneau : à 390 px, « 1 sur 4 » se lit d'un coup
 * d'œil, alors qu'un arc de 56 px demandait de compter les dents. L'anneau reste
 * sur le repos et le tempo, où il porte un temps qui s'écoule.
 */
const SEGMENTS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;

function WeekBars({ done, total }: { done: number; total: number }) {
  const faits = Math.min(done, total);
  return (
    <div
      className="week-bars"
      role="img"
      aria-label={`${done} séance${done > 1 ? 's' : ''} sur ${total} cette semaine`}
    >
      {SEGMENTS.slice(0, total).map((jour, index) => (
        <i key={jour} className={index < faits ? 'fait' : undefined} />
      ))}
    </div>
  );
}

export function HomeScreen({
  posterOrigin,
  profile,
  program,
  history,
  measurements = [],
  onOpenFollowup = () => undefined,
  onOpenProgression = () => undefined,
  chargement = false,
  activeSession,
  onStart,
  onResume,
  onDiscard,
  serie,
  programWeek = 1,
}: HomeScreenProps) {
  const phone = usePhoneLayout();
  const score = useMemo(() => journey(profile, history), [profile, history]);
  const minutes = (day: WorkoutDay) => personalMinutes(day, profile, history);
  const view = useMemo(() => {
    const now = new Date();
    const comparison = weeklyComparison(history, now);
    return {
      now,
      latest: history.reduce<WorkoutSession | undefined>(
        (last, item) => (item.completedAt && (!last || sessionTimestamp(item) > sessionTimestamp(last)) ? item : last),
        undefined,
      ),
      slots: weekSlots(program.days, history, now),
      weekSessions: comparison.current.sessions,
      weekVolume: comparison.current.volumeKg,
      volumeDeltaPct: comparison.volumeDeltaPct,
      sessionsDelta: comparison.sessionsDelta,
    };
  }, [program.days, history]);

  const last = view.latest;
  const feedback =
    last &&
    [
      last.energy != null && `Énergie ${last.energy}/5`,
      last.perceivedExertion != null && `Effort ${last.perceivedExertion}/10`,
      last.pain &&
        (last.pain.toLocaleLowerCase('fr-FR') === 'aucune'
          ? 'Aucune douleur'
          : `Douleur signalée${last.painLocation ? ` (${last.painLocation})` : ''}`),
    ]
      .filter(Boolean)
      .join(' · ');
  const nextAction = useMemo(
    () => getNextBestAction({ program, history, activeSession, measurements }),
    [program, history, activeSession, measurements],
  );
  const dateLabel = view.now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const week = <WeekBars done={view.weekSessions} total={WEEKLY_TARGET} />;
  const [preview, setPreview] = useState<WorkoutDay | null>(null);
  const hero = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (chargement || !posterOrigin?.current || !hero.current) return;
    const from = posterOrigin.current;
    posterOrigin.current = null;
    if (
      !hero.current.animate ||
      document.documentElement.dataset.perf === 'bas' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const to = hero.current.getBoundingClientRect();
    if (!to.width || !to.height) return;
    const x = from.left + from.width / 2 - to.left - to.width / 2;
    const y = from.top + from.height / 2 - to.top - to.height / 2;
    hero.current.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(${from.width / to.width}, ${from.height / to.height})` },
        { transform: 'none' },
      ],
      { duration: 460, easing: 'cubic-bezier(.16,.88,.27,1)' },
    );
  }, [chargement, posterOrigin]);
  const seriesFaites = activeSession?.loggedSets.length ?? 0;
  const pluriel = seriesFaites > 1 ? 's' : '';

  // Chaque chiffre porte sa comparaison : sans elle, « 4 860 kg·rép. » ne dit
  // rien de la semaine d'avant, et « 1 séance » ne dit pas si c'est mieux.
  const volumeDelta =
    view.volumeDeltaPct === null
      ? 'première semaine mesurée'
      : `${view.volumeDeltaPct > 0 ? '+' : ''}${POURCENTAGE.format(view.volumeDeltaPct)}\u202F% sur 7 jours`;
  const sessionsDelta =
    view.sessionsDelta === 0
      ? 'comme la semaine dernière'
      : `${view.sessionsDelta > 0 ? '+' : ''}${view.sessionsDelta} sur 7 jours`;

  return (
    <section className="content home-content">
      <header className="large-title">
        <div className="home-heading">
          <h1>Aujourd’hui</h1>
          {!chargement && (
            <button type="button" className="home-xp" onClick={onOpenProgression}>
              <span className="sr-only">Voir mon rang général et mes XP</span>
              <span>{score.label}</span>
              <strong>{score.total} XP</strong>
              <ChevronRight size={16} />
            </button>
          )}
        </div>
        <p>
          {dateLabel.charAt(0).toLocaleUpperCase('fr-FR') + dateLabel.slice(1)} · Semaine {programWeek} sur{' '}
          {PROGRAM_WEEKS}
        </p>
      </header>
      {!chargement && (
        <Daily
          key={profile}
          profile={profile}
          history={history}
          resume={!!activeSession}
          next={nextAction.kind === 'workout' ? nextAction.day.id : undefined}
        />
      )}

      {/* Première lecture du stockage : une silhouette, pas une page vide.
          Le lecteur d'écran n'a rien à annoncer d'un dessin. */}
      {chargement && (
        <div className="loading-status" role="status" aria-live="polite">
          Chargement de ton accueil…
        </div>
      )}
      {chargement && (
        <div className="skeleton-card" aria-hidden="true">
          <span className="skeleton-line short" />
          <span className="skeleton-line strong" />
          <span className="skeleton-line" />
          <span className="skeleton-line half" />
        </div>
      )}

      {/* Une seule carte, une seule action dominante : ce qu'il y a à faire maintenant. */}
      {!chargement && (
        <article ref={hero} className="hero-card" aria-labelledby="hero-title">
          <SessionArt id={activeSession?.dayId ?? (nextAction.kind === 'workout' ? nextAction.day.id : 'done')} />
          <img className="hero-athlete" src={`${import.meta.env.BASE_URL}${profile}.webp`} alt="" />
          {nextAction.kind === 'resume' && (
            <>
              <p className="eyebrow">Séance en cours</p>
              <h2 id="hero-title">
                {activeSession ? workoutDayLabel(activeSession.dayId, program) : nextAction.label}
              </h2>
              <p className="hero-sub">
                {`${seriesFaites} série${pluriel} déjà validée${pluriel} · ${nextAction.description}`}
              </p>
              <div className="hero-actions">
                <button
                  className="primary-button"
                  type="button"
                  onClick={onResume}
                  aria-label="Reprendre la séance en cours"
                >
                  <Play size={18} weight="fill" /> Reprendre
                </button>
                <button type="button" className="resume-discard" onClick={onDiscard} aria-label="Supprimer la séance">
                  <Trash size={18} />
                </button>
              </div>
            </>
          )}
          {nextAction.kind === 'workout' && (
            <>
              <span className="hero-chip">{nextAction.day.subtitle}</span>
              <h2 id="hero-title">{nextAction.day.name}</h2>
              <div className="hero-spec">
                <Clock size={17} /> {minutes(nextAction.day)} min
                <Barbell size={21} /> {nextAction.day.exercises.length} mouvement
                {nextAction.day.exercises.length > 1 ? 's' : ''}
              </div>
              <div className="hero-actions">
                <button
                  className="primary-button full"
                  type="button"
                  onClick={() => onStart(nextAction.day)}
                  aria-label={`Commencer ${nextAction.day.name}, ${minutes(nextAction.day)} min`}
                >
                  <Play size={18} weight="fill" /> Commencer
                </button>
                <button type="button" className="peek" onClick={() => setPreview(nextAction.day)}>
                  <List size={19} /> Aperçu
                </button>
              </div>
            </>
          )}
          {nextAction.kind === 'measurement' && (
            <>
              <p className="eyebrow">Point hebdomadaire</p>
              <h2 id="hero-title">{nextAction.label}</h2>
              <p className="hero-sub">{nextAction.description}</p>
              <button
                className="primary-button full"
                type="button"
                onClick={onOpenFollowup}
                aria-label="Faire le point hebdomadaire"
              >
                Faire le point
              </button>
            </>
          )}
          {nextAction.kind === 'recovery' && (
            <>
              <p className="eyebrow">Semaine complète</p>
              <h2 id="hero-title">{nextAction.label}</h2>
              <p className="hero-sub">{nextAction.description}</p>
              <button className="primary-button full" type="button" onClick={onOpenProgression}>
                Voir mes progrès
              </button>
            </>
          )}
        </article>
      )}

      {phone && !chargement && last && feedback && !activeSession && (
        <aside className="phone-feedback" aria-label="Préparation de la séance">
          <h2 className="section-title">
            Ressenti du{' '}
            {new Date(sessionTimestamp(last)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}
          </h2>
          <p>{feedback}</p>
        </aside>
      )}

      {!chargement && (
        <nav className="home-section" aria-label="Séances du programme">
          <div className="session-pick-head">
            <h2 className="section-title">Cette semaine</h2>
            {nextAction.kind !== 'workout' && program.days[0] && (
              <button type="button" className="text-button" onClick={() => setPreview(program.days[0])}>
                Aperçu
              </button>
            )}
            <div className="hero-week">
              {week}
              <span>
                {view.weekSessions} sur {WEEKLY_TARGET}
              </span>
            </div>
          </div>
          <div className="session-choices">
            {view.slots.map((slot, index) => (
              <button
                key={slot.day.id}
                type="button"
                className={`session-choice ${slot.state}`}
                onClick={() => onStart(slot.day)}
              >
                <span className="session-choice-number" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="session-choice-body">
                  <span className="sr-only">{SLOT_ACTIONS[slot.state]}</span>{' '}
                  <strong className="session-choice-name">{slot.day.name}</strong>{' '}
                  <small>
                    {slot.day.exercises.length} mouvement{slot.day.exercises.length > 1 ? 's' : ''} · ≈{' '}
                    {minutes(slot.day)} min
                  </small>
                </span>{' '}
                <span className={`session-choice-state ${slot.state}`}>
                  {slot.state === 'done' ? <Repeat size={15} /> : null}
                  {SLOT_STATES[slot.state]}
                </span>
              </button>
            ))}
          </div>
        </nav>
      )}

      {/* Deux repères sur la même période, chacun avec sa comparaison. */}
      {!chargement && (
        <div className="home-metrics">
          <div className="home-metric">
            <span>Séances</span>
            <strong>
              <NombreAnime valeur={view.weekSessions} decimals={0} />
              <small> / {WEEKLY_TARGET}</small>
            </strong>
            <small className="home-metric-delta">{sessionsDelta}</small>
          </div>
          <div className="home-metric">
            <span>Volume</span>
            <strong>
              <NombreAnime valeur={view.weekVolume} decimals={0} />
              <small> kg·rép.</small>
            </strong>
            <small
              className={
                view.volumeDeltaPct !== null && view.volumeDeltaPct > 0 ? 'home-metric-delta up' : 'home-metric-delta'
              }
            >
              {volumeDelta}
            </small>
          </div>
        </div>
      )}

      {/* Série de semaines complètes : un repère de régularité, jamais un score. */}
      {!chargement && serie && serie.seancesFaites > 0 && (
        <aside className="streak-card" aria-label="Régularité">
          <strong>
            {serie.semainesConsecutives > 0
              ? `${serie.semainesConsecutives} semaine${serie.semainesConsecutives > 1 ? 's' : ''} d’affilée`
              : 'Aucune semaine complète'}
          </strong>
          <small>{serie.seancesFaites} séances sur 8 semaines</small>
          {/* Le détail est déjà écrit : ces points le répètent visuellement. */}
          <div className="streak-weeks" aria-hidden="true">
            {serie.semaines.map((semaine) => (
              <i key={semaine.decalage} className={semaine.faite ? 'fait' : ''} />
            ))}
          </div>
        </aside>
      )}
      {preview && (
        <WorkoutPreview
          day={preview}
          days={program.days}
          onSelect={setPreview}
          onClose={() => setPreview(null)}
          onStart={() => {
            setPreview(null);
            onStart(preview);
          }}
        />
      )}
    </section>
  );
}

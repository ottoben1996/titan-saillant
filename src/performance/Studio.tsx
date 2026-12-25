import { lazy, Suspense, useEffect, useState } from 'react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../components/ui/Sheet';
import { tutorials } from '../domain/tutorials';
import type { ProfileId, WorkoutDay, WorkoutPlan, WorkoutSession } from '../domain/types';
import { getWorkoutExercises } from '../workout/runner';
import '../styles/studio.css';
import Career from './Career';
import { expressPlan } from './core';
import { Machine, Photos } from './Journal';
import { change, type Option, preference, type View } from './phone';

const Atlas = lazy(() => import('./Atlas'));
const Demo = lazy(() => import('./Demo'));
const Film = lazy(() => import('./Film'));

const titles = {
  atlas: 'Muscles 3D',
  machine: 'Mes réglages',
  photos: 'Avant et après',
  options: 'En salle',
  express: 'Séance express',
  demo: 'Le mouvement',
  film: 'Ma séance',
  carriere: 'Ma carrière',
};
export type Panel = { view: View; exerciseId?: string };
type Start = (day: WorkoutDay, skipped: string[]) => void;
function Express({ program, initial, start }: { program: WorkoutPlan; initial?: string; start: Start }) {
  const [id, choose] = useState(initial ?? program.days[0].id);
  const [minutes, budget] = useState(30);
  const day = program.days.find((d) => d.id === id) ?? program.days[0];
  const plan = expressPlan(day, minutes);
  return (
    <>
      <label>
        Séance
        <select value={id} onChange={(e) => choose(e.target.value)}>
          {program.days.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <h3>Temps disponible</h3>
      <div className="six-choice">
        {[20, 30, 45, 60].map((n) => (
          <button type="button" key={n} aria-pressed={minutes === n} onClick={() => budget(n)}>
            {n} min
          </button>
        ))}
      </div>
      {plan.included.length ? (
        <>
          <h3>Environ {plan.minutes} min</h3>
          <p>Échauffement et retour au calme inclus. Ton programme reste intact.</p>
          {plan.included.map((e) => (
            <div className="six-row six-ex" key={e.id}>
              <b>{e.name}</b>
              <small>
                {e.sets.length} {e.sets.length === 1 ? 'série' : 'séries'}
              </small>
            </div>
          ))}
          {plan.skipped.length > 0 && (
            <details>
              <summary>
                {plan.skipped.length} mouvement{plan.skipped.length > 1 ? 's' : ''} de côté
              </summary>
              {day.exercises
                .filter((e) => plan.skipped.includes(e.id))
                .map((e) => (
                  <p className="six-omitted" key={e.id}>
                    {e.name}
                  </p>
                ))}
            </details>
          )}
          <button className="primary-button full" type="button" onClick={() => start(day, plan.skipped)}>
            Préparer ma séance
          </button>
        </>
      ) : (
        <p>
          Ce créneau est trop court pour conserver un bloc complet avec l’échauffement et le retour au calme. Choisis
          plus de temps ou une autre séance.
        </p>
      )}
    </>
  );
}
const labels: Record<Option, string> = {
  keep: 'Garder l’écran allumé',
  voice: 'Annonces vocales',
  rest: 'Décompte dans les notifications',
  motion: 'Réduire les animations',
  loud: 'Son distinct à la dernière série',
};
function Options({ profile }: { profile: ProfileId }) {
  const [, refresh] = useState(0);
  useEffect(() => {
    const update = () => refresh((n) => n + 1);
    const denied = () => change(profile, 'rest', false);
    window.addEventListener('coach-denied', denied);
    window.addEventListener('coach-options', update);
    return () => {
      window.removeEventListener('coach-options', update);
      window.removeEventListener('coach-denied', denied);
    };
  }, [profile]);
  const phone = window.Coach6;
  const has = phone?.hasFolder(profile);
  return (
    <>
      {(Object.keys(labels) as Option[])
        .filter((key) => (key !== 'rest' || phone) && (key !== 'voice' || phone || window.speechSynthesis))
        .map((key) => (
          <label className="six-row six-toggle" key={key}>
            {labels[key]}
            <input
              type="checkbox"
              checked={preference(profile, key)}
              onChange={(e) => {
                change(profile, key, e.target.checked);
                if (key === 'rest' && e.target.checked) phone?.notifications();
                if (key === 'voice' && !e.target.checked) {
                  phone?.say('');
                  window.speechSynthesis?.cancel();
                }
              }}
            />
          </label>
        ))}
      <p>
        Le son de la dernière série respecte le réglage sonore général. Les annonces utilisent une voix française
        disponible sur l’appareil.
      </p>
      <h3>Sauvegarde automatique</h3>
      {phone ? (
        <>
          <p>
            {has
              ? 'Activée. Après chaque bilan, Coach crée une sauvegarde datée dans le dossier choisi.'
              : 'Choisis un dossier privé sur ce téléphone. Après chaque bilan, Coach y enregistrera les séances, mesures et réglages de ce profil en JSON, sans les photos.'}
          </p>
          <button type="button" className="primary-button full" onClick={() => phone.folder(profile)}>
            {has ? 'Changer de dossier' : 'Choisir un dossier'}
          </button>
          {has && (
            <button
              type="button"
              onClick={() => {
                phone.forget(profile);
                refresh((n) => n + 1);
              }}
            >
              Désactiver les sauvegardes
            </button>
          )}
        </>
      ) : (
        <p>Le choix d’un dossier et le décompte en notification sont disponibles dans l’application Android.</p>
      )}
    </>
  );
}
export default function Studio({
  panel,
  program,
  session,
  history,
  close,
  start,
  showTutorial,
}: {
  panel: Panel;
  program: WorkoutPlan;
  session?: WorkoutSession;
  history: WorkoutSession[];
  close: () => void;
  start: Start;
  showTutorial: (id: string) => void;
}) {
  const { view, exerciseId } = panel;
  const profile = program.profileId;
  const day = program.days.find((d) => d.id === session?.dayId);
  const ex = day && getWorkoutExercises(day, session).find((e) => e.id === exerciseId);
  return (
    <Sheet
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <SheetContent className="six-sheet" onClose={close}>
        <SheetHeader>
          <SheetTitle>{titles[view]}</SheetTitle>
          <SheetDescription className="sr-only">Titan Performance · {profile}</SheetDescription>
        </SheetHeader>
        <div className="six-body">
          <Suspense fallback={<p>Chargement…</p>}>
            {view === 'options' && <Options profile={profile} />}
            {view === 'carriere' && <Career profile={profile} history={history} />}
            {view === 'express' && <Express program={program} initial={exerciseId} start={start} />}
            {view === 'photos' && <Photos profile={profile} />}
            {view === 'machine' && ex && (
              <Machine ex={ex} profile={profile} alt={!!session?.alternativesUsed?.includes(ex.id)} />
            )}
            {view === 'demo' && ex && (
              <>
                <Demo ex={ex} profile={profile} />
                {tutorials[ex.id] && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      showTutorial(ex.id);
                    }}
                  >
                    Voir la fiche technique
                  </button>
                )}
              </>
            )}
            {view === 'atlas' && (
              <Atlas program={program} session={session} history={history} exerciseId={exerciseId} />
            )}
            {view === 'film' && session && <Film session={session} history={history} />}
          </Suspense>
        </div>
      </SheetContent>
    </Sheet>
  );
}

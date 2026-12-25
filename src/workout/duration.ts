import type { ProfileId, WorkoutDay, WorkoutSession } from '../domain/types';
import { getWorkoutExercises } from './runner';
import { sessionDurationSeconds, sessionTimestamp } from './summary';

/** Forfait d'une étape sans durée prescrite, en secondes. */
const FORFAIT_ETAPE_SECONDES = 120;
/** Marge hors séance : installation, transitions, réglage des machines. */
const MARGE_HORS_SEANCE_MINUTES = 12;
/**
 * Durée annoncée d'une séance.
 *
 * Le compte se faisait sur un forfait de deux minutes par étape, quelle que soit
 * l'étape : la quatrième séance annonçait donc 28 min alors qu'elle prescrit
 * 15 min de rameur et 25 min de marche — la personne croyait y passer une
 * demi-heure, sur la plus longue séance du programme.
 *
 * On prend la PLUS GRANDE des deux valeurs, durée prescrite ou forfait, et non la
 * durée prescrite seule : le forfait de deux minutes couvre le temps réel d'une
 * série courte — exécution, récupération, réglage — et compter une planche de
 * 45 s pour 45 s ferait mentir l'annonce dans l'autre sens.
 */
export function estimatedMinutes(day: WorkoutDay) {
  const secondes = getWorkoutExercises(day).reduce(
    (total, exercise) =>
      total +
      exercise.sets.reduce(
        (somme, set) => somme + Math.max((set.durationSeconds ?? 0) * (set.perLeg ? 2 : 1), FORFAIT_ETAPE_SECONDES),
        0,
      ),
    0,
  );
  return Math.max(1, Math.round(secondes / 60) + MARGE_HORS_SEANCE_MINUTES);
}

/** Médiane des cinq dernières séances comparables, hors reprises très tardives. */
export function personalMinutes(day: WorkoutDay, profile: ProfileId, history: readonly WorkoutSession[]) {
  const planned = estimatedMinutes(day);
  const samples = history
    .filter(
      (s) =>
        s.profileId === profile &&
        s.dayId === day.id &&
        s.completedAt &&
        !s.abandonedAt &&
        !s.skippedExerciseIds?.length &&
        s.loggedSets.length > 0,
    )
    .sort((a, b) => sessionTimestamp(b) - sessionTimestamp(a))
    .map((s) => sessionDurationSeconds(s) / 60)
    .filter((m) => m >= planned * 0.45 && m <= planned * 2)
    .slice(0, 5)
    .sort((a, b) => a - b);
  if (samples.length < 2) return planned;
  const mid = Math.floor(samples.length / 2);
  const median = (samples[mid] + samples[Math.floor((samples.length - 1) / 2)]) / 2;
  const timed = getWorkoutExercises(day)
    .flatMap((ex) => ex.sets)
    .reduce((total, set) => total + (set.durationSeconds ?? 0) * (set.perLeg ? 2 : 1), 0);
  return Math.max(Math.round(median), Math.ceil(timed / 60));
}

export function finishTime(start: string, minutes: number, elapsed: number, fractionLeft: number) {
  const initial = Date.parse(start);
  if (!Number.isFinite(initial)) return null;
  // La progression tempère la prévision si la séance prend du retard ou de l'avance.
  const remaining = Math.max(60, (minutes * 60 - elapsed) * 0.5 + minutes * 30 * fractionLeft);
  return new Date(initial + (elapsed + remaining) * 1000).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

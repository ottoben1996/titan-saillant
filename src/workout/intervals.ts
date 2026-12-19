import type { ExercisePrescription, SessionTimerState, WorkoutDay, WorkoutSession } from '../domain/types';
import { getNextStep, getWorkoutExercises } from './runner';
import { restoreRemainingSeconds } from './timer';

export const CHANGE_SECONDS = 5;

export function isCircuitDay(day: WorkoutDay) {
  return day.exercises.some((exercise) => exercise.circuitId);
}

// Pendant le repos, le curseur pointe déjà vers le prochain exercice.
// On ne crée ni préparation supplémentaire ni minuterie pour les répétitions.
export function timerAfterRest(session: WorkoutSession, day: WorkoutDay): SessionTimerState | undefined {
  if (!isCircuitDay(day) || session.completedAt || session.abandonedAt) return;
  const rest = session.activeTimer;
  const next = getNextStep(session, day);
  if (rest?.kind !== 'rest' || next.exerciseIndex === undefined || next.setIndex !== rest.setIndex) return;
  const exercise = getWorkoutExercises(day, session)[next.exerciseIndex];
  if (exercise?.id !== rest.exerciseId) return;
  const set = exercise.sets[rest.setIndex];
  if (!set?.durationSeconds) return;
  return {
    kind: 'tempo',
    exerciseId: exercise.id,
    setIndex: rest.setIndex,
    phase: set.perLeg ? 'left' : 'work',
    remainingSeconds: set.durationSeconds,
    workSeconds: set.durationSeconds,
    started: true,
    paused: false,
    updatedAt: new Date().toISOString(),
  };
}

export function restoreSessionTimer(session: WorkoutSession, day?: WorkoutDay): WorkoutSession {
  const timer = session.activeTimer;
  if (!timer) return session;
  const remainingSeconds = restoreRemainingSeconds(timer);
  if (timer.kind === 'rest' && remainingSeconds === 0) {
    // Au retour, accorder tout le temps d'effort sans inventer des séries en arrière-plan.
    return { ...session, activeTimer: day && timerAfterRest(session, day), updatedAt: new Date().toISOString() };
  }
  return { ...session, activeTimer: { ...timer, remainingSeconds, updatedAt: new Date().toISOString() } };
}

export function restAfter(exercise: ExercisePrescription, setIndex: number) {
  return exercise.sets[setIndex]?.restSeconds ?? exercise.restAfterSeconds ?? 0;
}

export function timerAfterSet(session: WorkoutSession, day: WorkoutDay, rest: number): SessionTimerState | undefined {
  if (session.completedAt) return;
  const next = getNextStep(session, day);
  if (next.kind !== 'exercise' || next.exerciseIndex === undefined || next.setIndex === undefined) return;
  const exercise = getWorkoutExercises(day, session)[next.exerciseIndex];
  const target = {
    exerciseId: exercise.id,
    setIndex: next.setIndex,
    paused: false,
    updatedAt: new Date().toISOString(),
  };
  if (rest > 0) return { ...target, kind: 'rest', remainingSeconds: rest };
  return {
    ...target,
    kind: 'tempo',
    phase: 'prepare',
    started: true,
    remainingSeconds: CHANGE_SECONDS,
    workSeconds: exercise.sets[next.setIndex]?.durationSeconds,
  };
}

export function nextInterval(
  timer: SessionTimerState,
  seconds: number,
  perLeg: boolean,
): SessionTimerState | undefined {
  if (!seconds) return;
  const running = { ...timer, started: true, paused: false, workSeconds: seconds, updatedAt: new Date().toISOString() };
  if (timer.phase === 'prepare') {
    return { ...running, phase: perLeg ? 'left' : 'work', remainingSeconds: seconds };
  }
  if (timer.phase === 'switch') {
    return { ...running, phase: 'right', remainingSeconds: seconds };
  }
  if (perLeg && timer.phase !== 'right') {
    return { ...running, phase: 'switch', leftSeconds: seconds, remainingSeconds: CHANGE_SECONDS };
  }
}

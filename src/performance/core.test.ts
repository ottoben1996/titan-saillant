import { describe, expect, it } from 'vitest';
import { getProgram } from '../domain/programs';
import type { WorkoutSession } from '../domain/types';
import { createRunner, getWorkoutExercises, getWorkoutSteps } from '../workout/runner';
import { addDays } from '../workout/summary';
import { career, dayKey, expressPlan, personalBest, sessionMinutes } from './core';

const day = getProgram('laura').days[0];
const now = new Date(2026, 10, 1, 16);
function workout(weeks: number): WorkoutSession {
  const end = addDays(now, -7 * weeks).toISOString();
  return {
    ...createRunner(day, 'laura'),
    startedAt: end,
    completedAt: end,
    loggedSets: [
      { exerciseId: 'tirage-horizontal-pdf', setIndex: 0, actualLoadKg: 25, actualRepetitions: 12, completedAt: end },
    ],
  };
}
describe('Titan Performance', () => {
  it('traverse le changement d’heure et ouvre la saison suivante à huit semaines', () => {
    const rows = Array.from({ length: 9 }, (_, i) => workout(i));
    const result = career('laura', rows, now);
    expect(result).toMatchObject({ streak: 9, seasonWeek: 1, season: 2, sets: 9, volume: 2700 });
    expect(result.days.get(dayKey(now))).toBe(1);
    expect(result.trophies.find((t) => t.label === 'Régularité')?.unlocked).toBe(true);
    expect(career('laura', rows.slice(2), now).streak).toBe(0);
  });
  it('isole le profil, les séances interrompues, les variantes et les séries de préparation', () => {
    const s = workout(0),
      row = s.loggedSets[0];
    const history: WorkoutSession[] = [
      s,
      { ...s, profileId: 'ottman' },
      { ...s, abandonedAt: s.completedAt },
      { ...s, completedAt: undefined },
    ];
    expect(career('laura', history, now).sets).toBe(1);
    const ex = day.exercises.find((e) => e.id === row.exerciseId);
    if (!ex) throw Error();
    expect(
      personalBest(ex, 'laura', [...history, { ...s, loggedSets: [{ ...row, alternative: true, actualLoadKg: 100 }] }]),
    ).toEqual({ kg: 25, reps: 12 });
    const leg = day.exercises[0];
    expect(personalBest(leg, 'laura', [{ ...s, loggedSets: [{ ...row, exerciseId: leg.id }] }])).toBeNull();
  });
  it.each(['laura', 'ottman'] as const)(
    'conserve les circuits, l’échauffement et le retour au calme pour %s',
    (profile) => {
      for (const d of getProgram(profile).days) {
        const ids = d.exercises.map((e) => e.id);
        for (const minutes of [20, 30, 45, 60]) {
          const plan = expressPlan(d, minutes);
          expect(plan.minutes).toBeLessThanOrEqual(minutes);
          expect(sessionMinutes(d, plan.skipped)).toBe(plan.minutes);
          const s = { ...createRunner(d, profile), skippedExerciseIds: plan.skipped };
          const exercises = getWorkoutExercises(d, s);
          const steps = getWorkoutSteps(d, s).map((step) => exercises[step.exerciseIndex ?? -1]);
          expect(steps[0].kind).toBe('warmup');
          expect(steps.at(-1)?.kind).toBe('cooldown');
          for (const e of d.exercises) {
            expect(steps.includes(e)).toBe(plan.included.includes(e));
            if (e.circuitId)
              expect(
                d.exercises
                  .filter((other) => other.circuitId === e.circuitId)
                  .every((other) => steps.includes(other) === steps.includes(e)),
              ).toBe(true);
          }
        }
        expect(d.exercises.map((e) => e.id)).toEqual(ids);
      }
    },
  );
});

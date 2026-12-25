import { describe, expect, it } from 'vitest';
import { getProgram } from '../domain/programs';
import type { WorkoutSession } from '../domain/types';
import { estimatedMinutes, finishTime, personalMinutes } from './duration';
import { journey, recentTrend } from './journey';
import { createRunner } from './runner';

const day = getProgram('laura').days[0];
const now = new Date('2026-10-25T18:00:00Z');
function session(id: string, ago = 0, minutes = 60): WorkoutSession {
  const end = now.getTime() - ago * 86400000;
  const completedAt = new Date(end).toISOString();
  return {
    ...createRunner(day, 'laura'),
    id,
    completedAt,
    startedAt: new Date(end - minutes * 60000).toISOString(),
    loggedSets: [
      { exerciseId: 'tirage-horizontal-pdf', setIndex: 0, actualLoadKg: 25, actualRepetitions: 12, completedAt },
    ],
  };
}

describe('Progression individuelle', () => {
  it('isole les profils, les séances en cours ou abandonnées et déduplique le bilan', () => {
    const s = session('1');
    const history: WorkoutSession[] = [
      s,
      { ...s, id: '2', profileId: 'ottman' },
      { ...s, id: '3', abandonedAt: s.completedAt },
      { ...s, id: '4', completedAt: undefined },
      { ...s, id: '5', loggedSets: [] },
    ];
    expect(journey('laura', history, s, now)).toMatchObject({ total: 100, earned: 100, weekCount: 1, remaining: 150 });
    expect(journey('laura', history.slice(1))).toMatchObject({ total: 0 });
  });
  it('valorise le cardio sans charge, puis promeut une seule fois', () => {
    const cardio = getProgram('laura').days[3];
    const s = session('cardio');
    s.dayId = cardio.id;
    s.loggedSets = cardio.exercises.flatMap((ex) =>
      ex.sets.map((set, setIndex) => ({
        exerciseId: ex.id,
        setIndex,
        actualDurationSeconds: set.durationSeconds,
        completedAt: s.completedAt!,
      })),
    );
    expect(journey('laura', [{ ...s, id: 'before' }, s], s, now)).toMatchObject({
      earned: 125,
      total: 250,
      promoted: true,
      label: 'Fer II',
      weekCount: 1,
    });
  });
  it('compare seulement les trois passages récents, hors variantes et échauffements', () => {
    const visits = [session('a', 1), session('b', 10), session('c', 19), session('d', 29)];
    const result = recentTrend('laura', visits, now);
    expect(result.stable).toEqual(['Tirage horizontal machine']);
    expect(result.weeks.map((w) => w.count)).toEqual([0, 1, 1, 1]);
    visits[1].loggedSets[0].actualRepetitions = 13;
    expect(recentTrend('laura', visits, now).stable).toEqual([]);
    visits[1].loggedSets[0].alternative = true;
    expect(recentTrend('laura', visits, now).stable).toEqual([]);
  });
  it('écarte les séances trop longues ou écourtées de la durée médiane', () => {
    const base = estimatedMinutes(day);
    const visits = [
      session('a', 0, base + 5),
      session('b', 1, base + 9),
      session('c', 2, 500),
      { ...session('d', 3, base), skippedExerciseIds: ['leg-curl-pdf'] },
    ];
    expect(personalMinutes(day, 'laura', visits)).toBe(base + 7);
    expect(personalMinutes(day, 'ottman', visits)).toBe(base);
    expect(finishTime('invalid', base, 0, 1)).toBeNull();
    expect(finishTime(visits[0].startedAt, base, 0, 1)).toMatch(/^\d\d:\d\d$/);
  });
});

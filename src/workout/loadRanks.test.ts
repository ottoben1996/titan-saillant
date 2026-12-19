import { describe, expect, it } from 'vitest';
import { getProgram } from '../domain/programs';
import type { LoggedSet, ProfileId } from '../domain/types';
import { loadRanks, metals, rankFor } from './loadRanks';
import { createRunner } from './runner';

const row = 'tirage-horizontal-pdf';
const set = (actualLoadKg: number, overrides: Partial<LoggedSet> = {}): LoggedSet => ({
  exerciseId: row,
  setIndex: 0,
  actualRepetitions: 12,
  completedAt: '2026-07-01T10:00:00Z',
  actualLoadKg,
  ...overrides,
});
const session = (profile: ProfileId, ...loggedSets: LoggedSet[]) => ({
  ...createRunner(getProgram(profile).days[0], profile),
  loggedSets,
});

describe('Rangs par exercice', () => {
  it.each(['laura', 'ottman'] as const)(
    'couvre toutes les charges de %s et ancre Argent sur le programme initial',
    (profile) => {
      const exercises = getProgram(profile)
        .days.flatMap((day) => day.exercises)
        .filter((ex) => ex.sets.some((s) => s.phase !== 'warmup' && s.loadKg));
      const ranks = loadRanks(profile, []);
      expect(ranks.map((r) => r.id)).toEqual(exercises.map((ex) => ex.id));
      for (const [i, entry] of ranks.entries()) {
        expect(entry.rank).toBe(-1);
        expect(entry.thresholds[1]).toBe(exercises[i].sets.find((s) => s.phase !== 'warmup')?.loadKg);
        entry.thresholds.forEach((kg, n) => {
          expect(rankFor(kg, entry.thresholds)).toBe(n + 1);
          expect(rankFor(kg - 0.01, entry.thresholds)).toBe(n);
        });
      }
    },
  );

  it('distingue les barèmes et accepte les fractions de kilo', () => {
    const [laura, ottman] = (['laura', 'ottman'] as const).map(
      (p) => loadRanks(p, []).find((e) => e.id === row)!.thresholds,
    );
    expect(metals[rankFor(32.5, laura)]).toBe('Or');
    expect(metals[rankFor(32.5, ottman)]).toBe('Fer');
    expect(metals[rankFor(65, ottman)]).toBe('Or');
    expect(metals[rankFor(100, laura)]).toBe('Diamant');
    for (const kg of [0, -5, NaN, Infinity, 601]) expect(rankFor(kg, laura)).toBe(-1);
  });

  it('ignore les séances abandonnées, les autres profils, les échauffements et les séries non réalisées', () => {
    const ranks = loadRanks('laura', [
      session('ottman', set(65)),
      { ...session('laura', set(50)), abandonedAt: '2026-07-01T10:10:00Z' },
      session(
        'laura',
        set(50, { actualRepetitions: 0 }),
        set(60, { exerciseId: 'leg-press-incline' }),
        set(99, { setIndex: 20 }),
        set(700),
      ),
    ]);
    expect(ranks.every((e) => e.rank === -1)).toBe(true);
  });

  it('isole les variantes même après un changement de machine en pleine séance', () => {
    const ranks = loadRanks('laura', [
      { ...session('laura', set(50)), alternativesUsed: [row] },
      { ...session('laura', set(25, { alternative: false }), set(40, { alternative: true })), alternativesUsed: [row] },
    ]);
    expect(ranks.find((e) => e.id === row)?.best).toBe(25);
  });

  it('conserve le record et recalcule les promotions après correction, sans doubler la séance courante', () => {
    const previous = session('laura', set(25), set(20));
    const current = session('laura', set(32.5));
    const history = [previous, current];
    const record = (kg: number) =>
      loadRanks('laura', history, { ...current, loggedSets: [set(kg)] }).find((e) => e.id === row);
    expect(record(32.5)).toMatchObject({ best: 32.5, rank: 3, promoted: true });
    expect(record(30)).toMatchObject({ best: 30, rank: 2, promoted: false });
    expect(record(15)).toMatchObject({ best: 25, rank: 2, promoted: false });
  });

  it('demande une durée effective pour les isométries', () => {
    const exerciseId = 'leg-extension-iso-pdf';
    const current = session(
      'ottman',
      set(54, { exerciseId, actualDurationSeconds: 0 }),
      set(18, { exerciseId, actualRepetitions: undefined, actualDurationSeconds: 20 }),
    );
    expect(loadRanks('ottman', [], current).find((e) => e.id === exerciseId)).toMatchObject({
      best: 18,
      rank: 2,
      promoted: true,
    });
  });
});

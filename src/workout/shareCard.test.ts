import { describe, expect, it } from 'vitest';
import type { WorkoutSession } from '../domain/types';
import { playCelebrationArpeggio, playCountdownTick, playSetValidated, playStepTick } from './alerts';
import { collectSessionMuscles, detectSessionPRs } from './shareCard';

const makeSession = (
  id: string,
  sets: WorkoutSession['loggedSets'],
  completedAt = '2026-10-10T10:00:00.000Z',
): WorkoutSession => ({
  id,
  profileId: 'ottman',
  dayId: 'full-body-a',
  startedAt: completedAt,
  updatedAt: completedAt,
  completedAt,
  currentExerciseIndex: 0,
  currentSetIndex: 0,
  loggedSets: sets,
});

describe('records personnels et carte de partage', () => {
  it('détecte les records battus par rapport à l’historique antérieur', () => {
    const previous = makeSession('s1', [
      {
        exerciseId: 'squat-smith',
        setIndex: 0,
        actualLoadKg: 60,
        actualRepetitions: 10,
        completedAt: '2026-10-01T10:00:00Z',
      },
      {
        exerciseId: 'presse-cuisses-inclinee',
        setIndex: 0,
        actualLoadKg: 100,
        actualRepetitions: 12,
        completedAt: '2026-10-01T10:05:00Z',
      },
    ]);
    const current = makeSession('s2', [
      {
        exerciseId: 'squat-smith',
        setIndex: 0,
        actualLoadKg: 65,
        actualRepetitions: 10,
        completedAt: '2026-10-10T10:00:00Z',
      },
      {
        exerciseId: 'presse-cuisses-inclinee',
        setIndex: 0,
        actualLoadKg: 100,
        actualRepetitions: 12,
        completedAt: '2026-10-10T10:05:00Z',
      },
      {
        exerciseId: 'tirage-vertical',
        setIndex: 0,
        actualLoadKg: 45,
        actualRepetitions: 12,
        completedAt: '2026-10-10T10:10:00Z',
      },
    ]);

    const prs = detectSessionPRs(current, [previous, current], new Map([['squat-smith', 'Squat Smith']]));

    expect(prs).toHaveLength(1);
    expect(prs[0]).toMatchObject({
      exerciseId: 'squat-smith',
      name: 'Squat Smith machine',
      loadKg: 65,
      previousLoadKg: 60,
      deltaKg: 5,
    });
  });

  it('extrait les groupes musculaires sollicités dans la séance', () => {
    const current = makeSession('s3', [
      { exerciseId: 'coiffe-rotateurs', setIndex: 0, actualRepetitions: 15, completedAt: '2026-10-10T10:00:00Z' },
      { exerciseId: 'rameur', setIndex: 0, actualDurationSeconds: 300, completedAt: '2026-10-10T10:05:00Z' },
    ]);

    const muscles = collectSessionMuscles(current);
    expect(muscles).toContain('Épaules');
    expect(muscles.length).toBeGreaterThanOrEqual(2);
  });

  it('joue les nouveaux signaux sonores sans lever d’exception en jsdom', () => {
    expect(() => playStepTick()).not.toThrow();
    expect(() => playCountdownTick(false)).not.toThrow();
    expect(() => playCountdownTick(true)).not.toThrow();
    expect(() => playSetValidated()).not.toThrow();
    expect(() => playCelebrationArpeggio(false)).not.toThrow();
    expect(() => playCelebrationArpeggio(true)).not.toThrow();
  });
});

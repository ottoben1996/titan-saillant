import { getProgram } from '../domain/programs';
import type { ProfileId, WorkoutSession } from '../domain/types';

export const metals = ['Fer', 'Bronze', 'Argent', 'Or', 'Platine', 'Diamant'] as const;

// Barèmes de jeu en kg propres à chaque profil et chaque machine. Fer commence
// dès la première charge positive. Argent correspond au programme de départ.
// Les ajustements hebdomadaires ne déplacent pas les seuils déjà franchis.
type Scale = readonly [number, number, number, number, number];
const scales: Record<ProfileId, Record<string, Scale>> = {
  laura: {
    'leg-press-incline': [60, 85, 100, 120, 150],
    'leg-curl-pdf': [18, 27, 35, 42, 50],
    'tirage-horizontal-pdf': [15, 25, 32.5, 40, 50],
    'chest-press-pdf': [15, 25, 30, 37.5, 45],
    'hip-thrust-pdf': [25, 40, 55, 75, 100],
    'kick-back-pdf': [5, 7.5, 10, 12.5, 15],
    'pec-fly-pdf': [15, 25, 32.5, 40, 50],
    'tirage-vertical-pdf': [15, 25, 32.5, 40, 50],
    'kettlebell-swing-pdf': [6, 8, 12, 16, 20],
  },
  ottman: {
    'souleve-terre-roumain': [25, 40, 60, 80, 100],
    'developpe-couche-barre': [40, 65, 80, 95, 110],
    'tirage-horizontal-pdf': [35, 50, 65, 80, 95],
    'developpe-epaule-machine': [25, 40, 50, 60, 75],
    'hip-thrust-pdf': [30, 40, 60, 85, 110],
    'leg-extension-iso-pdf': [12, 18, 24, 30, 36],
    'leg-curl-iso-pdf': [18, 27, 36, 45, 54],
    'pec-fly-pdf': [35, 52, 65, 80, 95],
    'tirage-vertical-pdf': [35, 52, 65, 80, 95],
    'kettlebell-swing-pdf': [6, 8, 14, 20, 24],
  },
};

export function rankFor(kg: number, thresholds: Scale) {
  if (!Number.isFinite(kg) || kg <= 0 || kg > 600) return -1;
  return thresholds.filter((limit) => kg >= limit).length;
}

function rankedMovements(profile: ProfileId) {
  return getProgram(profile)
    .days.flatMap((day) => day.exercises)
    .filter((ex) => Object.hasOwn(scales[profile], ex.id));
}
const byProfile = { laura: rankedMovements('laura'), ottman: rankedMovements('ottman') };

export function loadRanks(profile: ProfileId, history: readonly WorkoutSession[], current?: WorkoutSession) {
  const movements = byProfile[profile];
  const records = new Map<string, number>();
  const collect = (session: WorkoutSession) => {
    if (session.profileId !== profile || session.abandonedAt) return;
    for (const set of session.loggedSets) {
      const exercise = movements.find((ex) => ex.id === set.exerciseId);
      const target = exercise?.sets[set.setIndex];
      if (
        !target ||
        target.phase === 'warmup' ||
        (set.alternative ?? session.alternativesUsed?.includes(set.exerciseId))
      )
        continue;
      const kg = set.actualLoadKg ?? 0;
      const work = target.durationSeconds ? set.actualDurationSeconds : set.actualRepetitions;
      if (!Number.isFinite(kg) || kg <= 0 || kg > 600 || !work || work <= 0 || !Number.isFinite(work)) continue;
      records.set(set.exerciseId, Math.max(kg, records.get(set.exerciseId) ?? 0));
    }
  };
  for (const session of history) if (session.id !== current?.id) collect(session);
  const previous = new Map(records);
  if (current) collect(current);
  return movements.map(({ id, name }) => {
    const thresholds = scales[profile][id];
    const best = records.get(id) ?? 0;
    const rank = rankFor(best, thresholds);
    return { id, name, thresholds, best, rank, promoted: rank > rankFor(previous.get(id) ?? 0, thresholds) };
  });
}
export type LoadRank = ReturnType<typeof loadRanks>[number];

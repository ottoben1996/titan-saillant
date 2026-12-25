import { getProgram } from '../domain/programs';
import type { ProfileId, WorkoutSession } from '../domain/types';
import { metals } from './loadRanks';
import { addDays, sessionTimestamp, startOfWeek } from './summary';

const plans = { laura: getProgram('laura'), ottman: getProgram('ottman') };
const division = 250;
const marks = ['I', 'II', 'III'];

function level(xp: number) {
  const index = Math.min(metals.length * 3 - 1, Math.floor(xp / division));
  const rank = Math.floor(index / 3);
  const max = index === metals.length * 3 - 1;
  return {
    rank,
    label: `${metals[rank]} ${marks[index % 3]}`,
    remaining: max ? 0 : (index + 1) * division - xp,
    progress: max ? 1 : (xp % division) / division,
  };
}

function credit(session: WorkoutSession) {
  if (!session.completedAt || session.abandonedAt) return 0;
  const day = plans[session.profileId].days.find((d) => d.id === session.dayId);
  if (!day) return 0;
  let completed = 0;
  let expected = 0;
  for (const ex of day.exercises) {
    for (const [i, target] of ex.sets.entries()) {
      if (target.phase === 'warmup') continue;
      expected++;
      const set = session.loggedSets.find((s) => s.exerciseId === ex.id && s.setIndex === i);
      if (set && ((set.actualRepetitions ?? 0) > 0 || (set.actualDurationSeconds ?? 0) > 0)) completed++;
    }
  }
  return !completed ? 0 : completed === expected ? 125 : 100;
}

export function journey(
  profile: ProfileId,
  history: readonly WorkoutSession[],
  current?: WorkoutSession,
  now = new Date(),
) {
  const sessions = new Map(history.filter((s) => s.profileId === profile).map((s) => [s.id, s]));
  if (current?.profileId === profile) sessions.set(current.id, current);
  const weeks = new Map<number, Set<string>>();
  const week = startOfWeek(now).getTime();
  let total = 0,
    count = 0,
    full = 0,
    earned = 0;
  for (const s of sessions.values()) {
    const xp = credit(s);
    if (!xp) continue;
    if (s.id === current?.id) earned = xp;
    total += xp;
    count++;
    if (xp === 125) full++;
    const key = startOfWeek(new Date(sessionTimestamp(s))).getTime();
    const days = weeks.get(key) ?? new Set<string>();
    days.add(s.dayId);
    weeks.set(key, days);
  }
  const achievements = [
    { name: 'Première séance', done: count >= 1 },
    { name: 'Toutes les séries de travail', done: full >= 1 },
    { name: '4 séances différentes en une semaine', done: [...weeks.values()].some((d) => d.size >= 4) },
    { name: '10 séances terminées', done: count >= 10 },
    { name: '8 semaines actives', done: weeks.size >= 8 },
  ];
  const status = level(total);
  return {
    ...status,
    total,
    earned,
    achievements,
    weekCount: weeks.get(week)?.size ?? 0,
    promoted: status.label !== level(total - earned).label,
  };
}

/** Quatre semaines glissantes et meilleur couple charge/répétitions de chaque passage. */
export function recentTrend(profile: ProfileId, history: readonly WorkoutSession[], now = new Date()) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const start = addDays(today, -27);
  const weeks = [0, 1, 2, 3].map((i) => ({ start: addDays(start, 7 * i), count: 0 }));
  const sessions = history
    .filter(
      (s) =>
        s.profileId === profile &&
        s.completedAt &&
        !s.abandonedAt &&
        sessionTimestamp(s) >= start.getTime() &&
        sessionTimestamp(s) <= now.getTime() &&
        s.loggedSets.length,
    )
    .sort((a, b) => sessionTimestamp(b) - sessionTimestamp(a));
  for (const s of sessions) {
    const bucket = weeks.find((w) => sessionTimestamp(s) < addDays(w.start, 7).getTime());
    if (bucket) bucket.count++;
  }
  const stable: string[] = [];
  for (const day of plans[profile].days)
    for (const ex of day.exercises) {
      if (!ex.sets.some((set) => set.loadKg && set.repetitions)) continue;
      const scores: string[] = [];
      for (const session of sessions) {
        if (session.dayId !== day.id) continue;
        const best = session.loggedSets
          .filter(
            (s) =>
              s.exerciseId === ex.id &&
              ex.sets[s.setIndex] &&
              ex.sets[s.setIndex].phase !== 'warmup' &&
              !(s.alternative ?? session.alternativesUsed?.includes(ex.id)) &&
              (s.actualLoadKg ?? 0) > 0 &&
              (s.actualRepetitions ?? 0) > 0,
          )
          .sort(
            (a, b) =>
              (b.actualLoadKg ?? 0) - (a.actualLoadKg ?? 0) || (b.actualRepetitions ?? 0) - (a.actualRepetitions ?? 0),
          )[0];
        if (best) scores.push(`${best.actualLoadKg}-${best.actualRepetitions}`);
        if (scores.length === 3) break;
      }
      if (scores.length === 3 && new Set(scores).size === 1) stable.push(ex.name);
    }
  return { weeks, stable };
}

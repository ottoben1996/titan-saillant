import type { ExercisePrescription, ProfileId, WorkoutDay, WorkoutSession } from '../domain/types';
import { loadRanks } from '../workout/loadRanks';
import { getWorkoutExercises } from '../workout/runner';
import { addDays, sessionDurationSeconds, sessionTimestamp, sessionVolume, startOfWeek } from '../workout/summary';

export function dayKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function career(profile: ProfileId, history: readonly WorkoutSession[], now = new Date()) {
  const sessions = history
    .filter((s) => s.profileId === profile && s.completedAt && !s.abandonedAt && s.loggedSets.length)
    .sort((a, b) => sessionTimestamp(a) - sessionTimestamp(b));
  const week = startOfWeek(now);
  const current = sessions.filter((s) => sessionTimestamp(s) >= week.getTime() && sessionTimestamp(s) <= now.getTime());
  const days = new Map<string, number>();
  const weeks = new Map<number, Set<string>>();
  let volume = 0,
    seconds = 0,
    sets = 0,
    longest = 0;
  for (const s of sessions) {
    const at = new Date(sessionTimestamp(s)),
      k = dayKey(at),
      monday = startOfWeek(at).getTime();
    days.set(k, (days.get(k) ?? 0) + 1);
    const completed = weeks.get(monday) ?? new Set<string>();
    completed.add(s.dayId);
    weeks.set(monday, completed);
    volume += sessionVolume(s);
    seconds += sessionDurationSeconds(s);
    sets += s.loggedSets.length;
  }
  let streak = 0,
    prior = 0;
  for (const monday of weeks.keys()) {
    streak = addDays(new Date(prior), 7).getTime() === monday ? streak + 1 : 1;
    prior = monday;
    longest = Math.max(longest, streak);
  }
  if (prior < addDays(week, -7).getTime()) streak = 0;
  const ranks = loadRanks(profile, sessions);
  const count = ranks.filter((r) => r.rank >= 0).length;
  const titles = [
    ['Premier pas', sessions.length, 1, 'séance'],
    ['Inarrêtable', longest, 4, 'semaines actives de suite'],
    ['Les 100 tonnes', Math.round(volume), 100000, 'kg de volume'],
    ['Collectionneur', count, ranks.length, 'mouvements classés'],
    ['Régularité', longest, 8, 'semaines actives de suite'],
    ['Titan', sessions.length, 100, 'séances'],
    ['Explorateur', Math.max(0, ...Array.from(weeks.values(), (s) => s.size)), 4, 'séances différentes en une semaine'],
    ['Fidèle au poste', sets, 500, 'séries validées'],
  ] as const;
  const trophies = titles.map(([label, progress, goal, unit], i) => ({
    label,
    progress,
    goal,
    unit,
    secret: i >= 6,
    unlocked: progress >= goal,
  }));
  const previous = sessions.filter(
    (s) => sessionTimestamp(s) >= addDays(week, -28).getTime() && sessionTimestamp(s) < week.getTime(),
  );
  const target = Math.min(4, Math.max(2, Math.ceil(previous.length / 4)));
  const missions = [
    {
      label: 'Jours actifs',
      value: new Set(current.map((s) => dayKey(new Date(sessionTimestamp(s))))).size,
      goal: target,
    },
    { label: 'Séances différentes', value: new Set(current.map((s) => s.dayId)).size, goal: Math.min(target, 3) },
    {
      label: 'Bilans renseignés',
      value: current.filter((s) => s.perceivedExertion != null || s.energy != null || s.notes?.trim()).length,
      goal: 2,
    },
  ];
  const start = startOfWeek(
    new Date(sessionTimestamp(sessions[0] ?? ({ startedAt: now.toISOString() } as WorkoutSession))),
  );
  let elapsed = 0;
  for (let d = start; d < week && elapsed < 5200; d = addDays(d, 7)) elapsed++;
  const seasonStart = addDays(week, -7 * (elapsed % 8));
  const seasonSessions = sessions.filter((s) => sessionTimestamp(s) >= seasonStart.getTime());
  return {
    sessions,
    days,
    volume,
    seconds,
    sets,
    trophies,
    missions,
    streak,
    season: 1 + Math.floor(elapsed / 8),
    seasonWeek: 1 + (elapsed % 8),
    seasonSessions,
  };
}

// Les blocs en circuit restent entiers. Le temps est indicatif, hors attente imprévue.
function cost(ex: ExercisePrescription) {
  return (
    30 +
    ex.sets.reduce(
      (sum, s) =>
        sum +
        (s.durationSeconds ? s.durationSeconds * (s.perLeg ? 2 : 1) : Math.max(25, (s.repetitions ?? 10) * 3)) +
        (s.restSeconds ?? ex.restAfterSeconds ?? 0),
      0,
    )
  );
}
export function sessionMinutes(day: WorkoutDay, omitted: string[]) {
  return Math.ceil(
    getWorkoutExercises(day)
      .filter((e) => !omitted.includes(e.id))
      .reduce((sum, e) => sum + cost(e), 0) / 60,
  );
}
export function expressPlan(day: WorkoutDay, minutes: number) {
  const exercises = getWorkoutExercises(day);
  let seconds = exercises.filter((e) => !day.exercises.includes(e)).reduce((sum, e) => sum + cost(e), 0);
  const groups = new Map<string, ExercisePrescription[]>();
  for (const ex of day.exercises) {
    const key = ex.circuitId ?? ex.id;
    groups.set(key, [...(groups.get(key) ?? []), ex]);
  }
  const included: ExercisePrescription[] = [];
  for (const group of groups.values()) {
    const duration = group.reduce((sum, e) => sum + cost(e), 0);
    if (seconds + duration <= minutes * 60) {
      included.push(...group);
      seconds += duration;
    }
  }
  return {
    included,
    minutes: Math.ceil(seconds / 60),
    skipped: day.exercises.filter((ex) => !included.includes(ex)).map((ex) => ex.id),
  };
}

export function personalBest(ex: ExercisePrescription, profile: ProfileId, history: readonly WorkoutSession[]) {
  let kg = 0,
    reps = 0;
  for (const s of history) {
    if (!s.completedAt || s.abandonedAt || s.profileId !== profile) continue;
    for (const row of s.loggedSets) {
      if (
        row.exerciseId !== ex.id ||
        !ex.sets[row.setIndex] ||
        ex.sets[row.setIndex].phase === 'warmup' ||
        (row.alternative ?? s.alternativesUsed?.includes(ex.id))
      )
        continue;
      const load = row.actualLoadKg ?? 0,
        n = row.actualRepetitions ?? 0;
      if (n > 0 && (load > kg || (load === kg && n > reps))) {
        kg = load;
        reps = n;
      }
    }
  }
  return reps ? { kg, reps } : null;
}

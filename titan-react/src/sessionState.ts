import type { Exercise, Routine, SetEntry, Settings, Workout } from './model'

export type Clock = {
  kind: 'intro' | 'rest' | 'prepare' | 'work' | 'switch'
  deadline: number
  totalMs: number
  remainingMs?: number
  side?: 1 | 2
  setIndex?: number
}

export type SetTarget = { exerciseIndex: number; setIndex: number }

type Stopwatch = { from: number | null; elapsedMs: number }
type Undo = { i: number; j: number; stopwatch: Stopwatch }

export type Live = {
  id: string
  routine: Routine
  i: number
  done: (SetEntry | null)[][]
  clock: Clock | null
  stopwatch: Stopwatch
  startedAt: number
  pausedAt: number | null
  elapsedPausedMs: number
  restartStopwatch?: boolean
  note?: string
  machine?: Record<string, string>
  readiness?: string
  undo?: Undo
  effort?: number
  lock?: 'pocket' | 'screen'
  view?: 'focus' | 'cards' | 'list'
  lightWeek?: boolean
  previous?: Record<string, SetEntry[]>
}

export function newClock(
  kind: Clock['kind'],
  seconds: number,
  at = Date.now(),
  side?: 1 | 2,
): Clock {
  const totalMs = Math.max(0, seconds) * 1000
  return { kind, totalMs, deadline: at + totalMs, side }
}

export function createLive(routine: Routine, settings: Settings, history: Workout[]): Live {
  const now = Date.now()
  const previous: Record<string, SetEntry[]> = {}
  const exercises = new Set(routine.exercises.map(exercise => exercise.id))
  const recent = [...history].sort((a, b) => b.date.localeCompare(a.date))
  for (const workout of recent) {
    for (const entry of workout.exercises) {
      if (exercises.has(entry.id) && !previous[entry.id]) previous[entry.id] = entry.sets
    }
  }
  const countdown = Math.max(0, Math.min(60, settings.countdown))
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `titan-${now}-${Math.random().toString(36).slice(2)}`,
    routine,
    done: routine.exercises.map(exercise => exercise.sets.map(() => null)),
    i: 0,
    clock: countdown ? newClock('intro', countdown, now) : null,
    stopwatch: { from: null, elapsedMs: 0 },
    view: settings.startView==='cards'||settings.startView==='list'?settings.startView:'focus',
    lightWeek:settings.lightWeek===true,
    startedAt: now + countdown * 1000,
    pausedAt: null,
    elapsedPausedMs: 0,
    previous,
  }
}

export function currentSetIndex(live: Live): number {
  const exercise = live.routine.exercises[live.i]
  return exercise?.sets.findIndex((_, index) => !live.done[live.i]?.[index]) ?? -1
}

export function startSetClock(live: Live, settings: Settings, target: SetTarget, now = Date.now()): Live {
  const { exerciseIndex, setIndex } = target
  const seconds = live.routine.exercises[exerciseIndex]?.sets[setIndex]?.sec
  if (!seconds || live.done[exerciseIndex]?.[setIndex] || live.pausedAt != null) return live
  const preparation = settings.preparation ?? 5
  return {
    ...live,
    i: exerciseIndex,
    clock: {
      ...(preparation > 0 ? newClock('prepare', preparation, now) : newClock('work', seconds, now, 1)),
      setIndex,
    },
    stopwatch: { from: null, elapsedMs: 0 },
  }
}

export const secondsLeft = (clock: Clock, time = Date.now()) =>
  Math.ceil(Math.max(0, clock.remainingMs ?? (clock.deadline - time)) / 1000)

export const elapsedSeconds = (live: Live, time = Date.now()) =>
  Math.max(0, Math.floor(((live.pausedAt ?? time) - live.startedAt - live.elapsedPausedMs) / 1000))

export const stopwatchSeconds = (live: Live, time = Date.now()) =>
  Math.max(0, Math.floor((live.stopwatch.elapsedMs + (live.stopwatch.from == null ? 0 : time - live.stopwatch.from)) / 1000))

export function adjustClock(live: Live, amount: number, now = Date.now()): Live {
  const clock = live.clock
  if (!clock || clock.kind !== 'rest') return live
  const ms = (clock.remainingMs ?? (clock.deadline - now)) + amount * 1000
  if (ms <= 0) return { ...live, clock: null }
  return {
    ...live,
    clock: { ...clock, totalMs: Math.max(clock.totalMs, ms), deadline: now + ms,
      remainingMs: clock.remainingMs == null ? undefined : ms },
  }
}

export function toggleClockPause(clock: Clock, now = Date.now()): Clock {
  return clock.remainingMs == null
    ? { ...clock, remainingMs: Math.max(0, clock.deadline - now) }
    : { ...clock, deadline: now + clock.remainingMs, remainingMs: undefined }
}

export function toggleSessionPause(live: Live, now = Date.now()): Live {
  if (live.pausedAt != null) {
    return {
      ...live,
      pausedAt: null,
      elapsedPausedMs: live.elapsedPausedMs + now - live.pausedAt,
      clock: live.clock && live.clock.remainingMs == null
        ? { ...live.clock, deadline: live.clock.deadline + now - live.pausedAt }
        : live.clock,
      stopwatch: live.restartStopwatch ? { ...live.stopwatch, from: now } : live.stopwatch,
      restartStopwatch: false,
    }
  }
  const running = live.stopwatch.from != null
  return {
    ...live,
    pausedAt: now,
    stopwatch: running ? toggleStopwatch(live, now).stopwatch : live.stopwatch,
    restartStopwatch: running,
  }
}

export function toggleStopwatch(live: Live, now = Date.now()): Live {
  const { from, elapsedMs } = live.stopwatch
  return {
    ...live,
    stopwatch: from == null ? { from: now, elapsedMs } : { from: null, elapsedMs: elapsedMs + now - from },
  }
}

export function goToExercise(live: Live, index: number): Live {
  if (index < 0 || index >= live.routine.exercises.length || index === live.i) return live
  return {
    ...live,
    i: index,
    clock: null,
    stopwatch: { from: null, elapsedMs: 0 },
  }
}

function mapExercise(live: Live, transform: (exercise: Exercise) => Exercise, exerciseIndex = live.i): Routine {
  return { ...live.routine, exercises: live.routine.exercises.map((exercise, i) => i === exerciseIndex ? transform(exercise) : exercise) }
}

export function changeSet(live: Live, j: number, update: Partial<SetEntry>, exerciseIndex = live.i): Live {
  const exercise = live.routine.exercises[exerciseIndex]
  if (!exercise?.sets[j]) return live
  return {
    ...live,
    routine: mapExercise(live, exercise => ({
      ...exercise,
      sets: exercise.sets.map((set, index) => index === j ? { ...set, ...update } : set),
    }), exerciseIndex),
    done: live.done[exerciseIndex]?.[j] ? live.done.map((sets, i) => i === exerciseIndex
      ? sets.map((set, index) => index === j && set
        ? { ...set, ...update, ...(exercise.eachSide && update.reps != null && !set.sec ? { left: update.reps, right: update.reps } : {}) }
        : set)
      : sets) : live.done,
  }
}

export function addSet(live: Live, exerciseIndex = live.i): Live {
  const exercise = live.routine.exercises[exerciseIndex]
  if (!exercise) return live
  const template = exercise.sets.at(-1) ?? { reps: 10 }
  return {
    ...live,
    routine: mapExercise(live, current => ({
      ...current, sets: [...current.sets, { ...template, rpe: undefined }],
    }), exerciseIndex),
    done: live.done.map((sets, i) => i === exerciseIndex ? [...sets, null] : sets),
  }
}

export function insertExercise(live: Live, item: Exercise, replace: number | null): Live {
  if (live.pausedAt != null || !item.sets.length) return live
  if (live.clock && !['rest', 'intro'].includes(live.clock.kind)) return live
  const exercises = [...live.routine.exercises]
  const done = [...live.done]
  if (replace != null && (!exercises[replace] || done[replace]?.some(Boolean))) return live
  const taken = new Set(exercises.filter((_, index) => index !== replace).map(exercise => exercise.id))
  const exercise = structuredClone(item)
  let suffix = 2
  while (taken.has(exercise.id)) exercise.id = `${item.id}#${suffix++}`
  const index = replace ?? exercises.length
  exercises[index] = exercise
  done[index] = exercise.sets.map(() => null)
  return {
    ...live,
    routine: { ...live.routine, exercises },
    done,
    stopwatch: replace === live.i ? { from: null, elapsedMs: 0 } : live.stopwatch,
  }
}

export function validateSet(live: Live, settings: Settings, now = Date.now(), target?: SetTarget): Live {
  const i = target?.exerciseIndex ?? live.i
  const j = target?.setIndex ?? currentSetIndex(live)
  const exercise = live.routine.exercises[i]
  if (!exercise?.sets[j] || live.done[i]?.[j]) return live
  const done = live.done.map((sets, index) => index === i
    ? exercise.sets.map((set, slot) => slot === j ? { ...set,...(exercise.eachSide && set.reps && !set.sec ? {left:set.reps,right:set.reps}:{}) } : sets[slot] ?? null)
    : sets)
  const next = done[i].every(Boolean)
    ? done.findIndex((sets, index) => index > i && sets.some(result => !result))
    : i
  const wrap = next < 0 ? done.findIndex(sets => sets.some(result => !result)) : next
  return {
    ...live,
    i: wrap < 0 ? i : wrap,
    pausedAt: wrap < 0 ? now : live.pausedAt,
    done,
    clock: settings.autoRest && wrap >= 0 && exercise.rest > 0 ? newClock('rest', exercise.rest, now) : null,
    stopwatch: { from: null, elapsedMs: 0 },
    undo: { i, j, stopwatch: i !== live.i ? { from: null, elapsedMs: 0 } : live.stopwatch.from == null ? live.stopwatch : toggleStopwatch(live, now).stopwatch },
    effort: undefined,
  }
}

export function clearSet(live: Live, { exerciseIndex, setIndex }: SetTarget): Live {
  if (!live.done[exerciseIndex]?.[setIndex]) return live
  if (live.undo?.i === exerciseIndex && live.undo.j === setIndex) return undoSet(live)
  return {
    ...live,
    done: live.done.map((sets, i) => i === exerciseIndex ? sets.map((set, j) => j === setIndex ? null : set) : sets),
  }
}

export function undoSet(live: Live): Live {
  const undo = live.undo
  if (!undo) return live
  return {
    ...live,
    i: undo.i,
    done: live.done.map((sets, index) => index === undo.i
      ? sets.map((set, j) => j === undo.j ? null : set)
      : sets),
    clock: null,
    stopwatch: undo.stopwatch,
    undo: undefined,
    effort: undefined,
  }
}

export function rateSet(live: Live, value: number): Live {
  const undo = live.undo
  if (!undo) return live
  return {
    ...live,
    done: live.done.map((sets, i) => i === undo.i
      ? sets.map((set, j) => set && j === undo.j ? { ...set, rpe: value } : set)
      : sets),
    effort: value,
  }
}

export function deferExercise(live: Live): Live {
  const exercises = [...live.routine.exercises]
  if (!exercises[live.i] || live.i + 1 >= exercises.length) return live
  const done = [...live.done]
  const [displaced] = exercises.splice(live.i, 1)
  const [sets] = done.splice(live.i, 1)
  exercises.push(displaced)
  done.push(sets)
  return {
    ...live, routine: { ...live.routine, exercises }, done, clock: null,
    stopwatch: { from: null, elapsedMs: 0 }, undo: undefined,
  }
}

export function advanceClock(live: Live, settings: Settings, now = Date.now()): Live {
  let state = live
  for (let step = 0; step < 5; step++) {
    const clock = state.clock
    if (!clock || clock.remainingMs != null || state.pausedAt != null || clock.deadline > now) break
    const deadline = clock.deadline
    const exercise = state.routine.exercises[state.i]
    const setIndex = clock.setIndex ?? currentSetIndex(state)
    const seconds = exercise?.sets[setIndex]?.sec ?? 0
    switch (clock.kind) {
      case 'intro':
      case 'rest':
        state = { ...state, clock: null }
        break
      case 'prepare':
        state = { ...state, clock: { ...newClock('work', seconds, deadline, 1), setIndex } }
        break
      case 'switch':
        state = { ...state, clock: { ...newClock('work', seconds, deadline, 2), setIndex } }
        break
      case 'work':
        state = exercise?.eachSide && clock.side === 1
          ? { ...state, clock: { ...newClock('switch', settings.preparation??5, deadline, 2), setIndex } }
          : validateSet({ ...state, clock: null }, settings, deadline, { exerciseIndex: state.i, setIndex })
        break
    }
  }
  return state
}

function setSeconds(set: SetEntry, exercise: Exercise) {
  const sideMultiplier = exercise.eachSide ? 2 : 1
  return (set.sec ?? Math.max(15, (set.reps ?? 12) * 3)) * sideMultiplier +
    Math.max(0, exercise.rest) + (set.sec && sideMultiplier === 2 ? 5 : 0)
}

export function estimatedSeconds(live: Live): number {
  return live.routine.exercises.reduce((total, exercise, i) => total + exercise.sets.reduce(
    (sum, set, j) => sum + (live.done[i]?.[j] ? 0 : setSeconds(set, exercise)), 0,
  ), 0)
}

export function expressPlan(live: Live, minutes: number): { live: Live; removed: string[]; seconds: number } {
  const exercises = live.routine.exercises.map(exercise => ({ ...exercise, sets: [...exercise.sets] }))
  const done = live.done.map(sets => [...sets])
  const removed: string[] = []
  let seconds = estimatedSeconds(live)
  for (let keep = 3; keep >= 1 && seconds > minutes * 60; keep--) {
    for (let i = exercises.length - 1; i > live.i && seconds > minutes * 60; i--) {
      const exercise = exercises[i]
      for (let j = exercise.sets.length - 1; j >= keep && seconds > minutes * 60; j--) {
        const set = exercise.sets[j]
        if (done[i][j] || set.warmup) continue
        removed.push(exercise.name)
        exercise.sets.splice(j, 1)
        done[i].splice(j, 1)
        seconds -= setSeconds(set, exercise)
      }
    }
  }
  return { live: { ...live, routine: { ...live.routine, exercises }, done }, removed, seconds }
}

export function readinessPlan(live: Live, tired: boolean, sore: boolean) {
  const changes: { name: string; before: number; after: number }[] = []
  if ((!tired && !sore) || live.readiness) return { live, changes }
  const factor = tired && sore ? .9 : .95
  const exercises = live.routine.exercises.map((exercise, i) => ({
    ...exercise,
    sets: exercise.sets.map((set, j) => {
      if (live.done[i]?.[j] || !set.kg || set.sec || !set.reps || (set.kind && !['normal', 'warmup'].includes(set.kind))) return set
      const step = /dumbbell|haltère/i.test(exercise.equipment ?? '') ? 1 : .5
      const reduced = Math.floor(set.kg * factor / step) * step
      if (reduced >= set.kg || reduced < set.kg * .8) return set
      changes.push({ name: exercise.name, before: set.kg, after: reduced })
      return { ...set, kg: reduced }
    }),
  }))
  return {
    live: { ...live, routine: { ...live.routine, exercises }, readiness: tired && sore ? 'tiredAndSore' : tired ? 'tired' : 'sore' },
    changes,
  }
}

export function toWorkout(live: Live, now = Date.now()): Workout {
  return {
    id: live.id,
    routineId: live.routine.id,
    ...(live.lightWeek?{lightWeek:true}:{}),
    name: live.routine.name,
    date: new Date(live.startedAt).toISOString(),
    duration: elapsedSeconds(live, now),
    note: live.note,
    exercises: live.routine.exercises.flatMap((exercise, i) => {
      const sets = (live.done[i] ?? []).filter((set): set is SetEntry => set != null)
      return sets.length ? [{ id: exercise.id, name: exercise.name, sets }] : []
    }),
  }
}

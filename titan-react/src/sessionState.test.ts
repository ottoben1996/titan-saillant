import { describe, expect, it } from 'vitest'
import { defaults, type Routine } from './model'
import {
  addSet, adjustClock, advanceClock, changeSet, clearSet, createLive, currentSetIndex, deferExercise, elapsedSeconds, expressPlan,
  insertExercise, newClock, rateSet, secondsLeft, startSetClock, toggleClockPause, toggleSessionPause, toggleStopwatch, toWorkout,
  undoSet, validateSet,
} from './sessionState'

const routine: Routine = {
  id: 'monday', name: 'Lundi', plan: 1, day: 1, exercises: [
    { id: 'held', name: 'Équilibre', notes: '', rest: 30, eachSide: true, sets: [{ sec: 20 }] },
    { id: ' squat', name: 'Squat', notes: '', rest: 90, sets: [{ reps: 10, kg: 22 }] },
    { id: 'run', name: 'Marche', notes: '', rest: 30, sets: [{ sec: 450 }, { sec: 450 }, { sec: 450 }, { sec: 450 }] },
  ],
}
const settings = { ...defaults, countdown: 0 }

describe('séries des vues Cartes et Liste', () => {
  it('chronomètre la deuxième série même si la première reste à faire', () => {
    const live = createLive(routine, settings, [])
    const now = live.startedAt + 1_000
    const target = { exerciseIndex: 2, setIndex: 1 }
    const timing = startSetClock(live, settings, target, now)
    expect(timing.i).toBe(2)
    const restored = JSON.parse(JSON.stringify(timing))
    const finished = advanceClock(restored, settings, now + 455_000)
    expect(finished.done[2].slice(0, 3)).toEqual([null, { sec: 450 }, null])
    expect(finished.clock?.kind).toBe('rest')
    expect(clearSet(finished, target).done[2][1]).toBeNull()
  })

  it('modifie et valide une série sans dépendre de l’exercice affiché', () => {
    const live = createLive(routine, settings, [])
    const target = { exerciseIndex: 1, setIndex: 0 }
    const completed = validateSet(changeSet(live, 0, { kg: 30 }, 1), settings, live.startedAt, target)
    const corrected = changeSet(completed, 0, { reps: 8 }, 1)
    expect(corrected.done[0][0]).toBeNull()
    expect(corrected.done[1][0]).toMatchObject({ kg: 30, reps: 8 })
    expect(addSet(corrected, 0).done[0]).toEqual([null, null])
  })

  it('protège les séries déjà validées lors du remplacement d’un exercice', () => {
    const live = createLive(routine, settings, [])
    const completed = validateSet(live, settings, live.startedAt)
    expect(insertExercise(completed, routine.exercises[2], 0)).toBe(completed)
    const added = insertExercise(completed, routine.exercises[2], null)
    expect(added.done.slice(0, 3)).toEqual(completed.done)
    expect(added.routine.exercises.at(-1)?.id).toBe('run#2')
    expect(added.done.at(-1)).toEqual([null, null, null, null])
    const replaced = insertExercise(added, routine.exercises[1], 2)
    expect(replaced.done[2]).toEqual([null])
    expect(replaced.done[0]).toEqual(completed.done[0])
  })
})

describe('séance Focus React', () => {
  it('rattrape les échéances des deux côtés et du repos après une reprise', () => {
    const live = createLive(routine, settings, [])
    const start = live.startedAt + 1000
    const ready = { ...live, clock: newClock('prepare', 5, start) }
    const switching = advanceClock(ready, settings, start + 26_000)
    expect(switching.clock?.kind).toBe('switch')
    expect(switching.clock && secondsLeft(switching.clock, start + 26_000)).toBe(4)
    const resting = advanceClock(ready, settings, start + 60_000)
    expect(resting.i).toBe(1)
    expect(resting.done[0][0]?.sec).toBe(20)
    expect(resting.clock && secondsLeft(resting.clock, start + 60_000)).toBe(20)
    expect(advanceClock(ready, settings, start + 100_000).clock).toBeNull()
  })

  it('fige la séance et le repos puis les relance avec le temps correct', () => {
    const live = createLive(routine, settings, [])
    const t0 = live.startedAt
    const running = { ...toggleStopwatch(live, t0), clock: newClock('rest', 30, t0) }
    const paused = toggleSessionPause(running, t0 + 5000)
    expect(elapsedSeconds(paused, t0 + 100_000)).toBe(5)
    expect(advanceClock(paused, settings, t0 + 100_000)).toBe(paused)
    const resumed = toggleSessionPause(paused, t0 + 100_000)
    expect(resumed.stopwatch).toEqual({ elapsedMs: 5000, from: t0 + 100_000 })
    expect(resumed.clock && secondsLeft(resumed.clock, t0 + 100_000)).toBe(25)
    expect(adjustClock(resumed, -30, t0 + 100_000).clock).toBeNull()
  })

  it('préserve une pause de chrono explicite durant la pause globale', () => {
    const live = createLive(routine, settings, [])
    const t0 = live.startedAt
    const clock = toggleClockPause(newClock('work', 20, t0), t0 + 3000)
    const paused = toggleSessionPause({ ...live, clock }, t0 + 7000)
    const resumed = toggleSessionPause(paused, t0 + 100_000)
    expect(resumed.clock).toEqual(clock)
    expect(secondsLeft(clock, t0 + 100_000)).toBe(17)
  })

  it('enregistre les séries réelles et peut annuler la validation après avancement', () => {
    const live = createLive(routine, settings, [])
    const completed = rateSet(validateSet(live, settings), 7)
    expect(completed.i).toBe(1)
    expect(toWorkout(completed).exercises).toEqual([{
      id: 'held', name: 'Équilibre', sets: [{ sec: 20, rpe: 7 }],
    }])
    const undone = undoSet(completed)
    expect(undone.i).toBe(0)
    expect(currentSetIndex(undone)).toBe(0)
    expect(undone.clock).toBeNull()
    expect(toWorkout(undone).exercises).toEqual([])
  })

  it('déplace les résultats avec leur exercice et adapte seulement la séance ouverte', () => {
    const live = createLive(routine, settings, [])
    const finished = validateSet(live, settings)
    const deferred = deferExercise(finished)
    expect(deferred.routine.exercises.map(exercise => exercise.name)).toEqual(['Équilibre', 'Marche', 'Squat'])
    expect(toWorkout(deferred).exercises[0].name).toBe('Équilibre')
    const express = expressPlan(live, 20)
    expect(express.removed).toContain('Marche')
    expect(express.live.routine.exercises[2].sets.length).toBeLessThan(4)
    expect(routine.exercises[2].sets).toHaveLength(4)
  })
})

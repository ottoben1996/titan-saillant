import type { Exercise, Routine } from './model'
import rawCatalog from './programs.catalog.json'
import rawModes from './exerciseModes.json'
import rawArt from './exerciseArt.json'

export const muscleLabels: Record<string, string> = {
  abdomen: 'Abdominaux',
  forearm: 'Avant-bras',
  biceps: 'Biceps',
  back: 'Dos',
  shoulders: 'Épaules',
  glutes: 'Fessiers',
  hamstrings: 'Ischio-jambiers',
  lowerback: 'Lombaires',
  calves: 'Mollets',
  obliques: 'Obliques',
  chest: 'Pectoraux',
  quads: 'Quadriceps',
  trapezius: 'Trapèzes',
  triceps: 'Triceps',
}

export type LibraryExercise = Exercise & { custom?: boolean }

export const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

const byName = new Intl.Collator('fr', { sensitivity: 'base' })
const artKeys = new Set(rawArt)
const modes: Record<string, string> = rawModes
const catalog: LibraryExercise[] = Object.entries(rawCatalog).map(([id, [name, muscle, equipment, art, rawMode]]) => {
  const mode = rawMode || modes[art] || modes[id]
  const timed = mode === 'time' || mode === 'cardio'
  return {
    id, name, notes: '', muscle, equipment, art: artKeys.has(art) ? art : undefined,
    rest: mode === 'cardio' ? 0 : 90,
    sets: [timed ? { sec: 30 } : { reps: 10 }],
  }
})

export function exercisesFor(customExercises?: Exercise[]): LibraryExercise[] {
  const custom = (customExercises ?? []).map((exercise) => ({ ...exercise, custom: true }))
  return [...catalog, ...custom].sort((a, b) => byName.compare(a.name, b.name))
}

export const muscleName = (id?: string) => id ? (muscleLabels[id] ?? id) : ''

export const muscleOptions = [...new Set(catalog.flatMap(({ muscle }) => muscle ? [muscle] : []))]
  .sort((a, b) => byName.compare(muscleName(a), muscleName(b)))

export const equipmentOptions = [...new Set(catalog.flatMap(({ equipment }) => equipment ? [equipment] : []))]
  .sort((a, b) => byName.compare(a, b))

export function baseExerciseId(id: string) {
  return id.replace(/#\d+$/, '')
}

export function addExercise(routine: Routine, exercise: Exercise) {
  const taken = new Set(routine.exercises.map(({ id }) => id))
  const baseId = baseExerciseId(exercise.id)
  let id = baseId
  for (let suffix = 2; taken.has(id); suffix++) id = `${baseId}#${suffix}`
  const { name, notes, rest, eachSide, sets, muscle, equipment, art } = exercise
  return { id, name, notes, rest, eachSide, sets: sets.map((set) => ({ ...set })), muscle, equipment, art }
}

export function createCustomExercise(name: string): Exercise {
  return {
    id: 'custom-' + crypto.randomUUID(), name: name.trim(), notes: '', rest: 90,
    sets: [{ reps: 10 }],
  }
}

import type { BodyReading, CustomMeasure, Exercise, Measurement, Routine, SetEntry, Settings, UserData, Workout } from './model'
import { customMeasureId, measureKinds } from './measurementData'

const number = (value: unknown, min = 0, max = 1000000): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
const text = (value: unknown, max = 250): value is string => typeof value === 'string' && value.length <= max
const date = (value: unknown): value is string => text(value, 40) && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value) && Number.isFinite(Date.parse(value))
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const textId = (value:unknown):value is string => text(value)

function every<T>(value: unknown, max: number, check: (entry: unknown) => entry is T): value is T[] {
  return Array.isArray(value) && value.length <= max && value.every(check)
}

function set(value: unknown): value is SetEntry {
  return record(value) &&
    (value.reps === undefined || number(value.reps, 0, 100000)) &&
    (value.kg === undefined || number(value.kg, 0, 100000)) &&
    (value.sec === undefined || number(value.sec, 0, 1000000)) &&
    (value.warmup === undefined || typeof value.warmup === 'boolean')
}

function workout(value: unknown): value is Workout {
  return record(value) && text(value.id) && text(value.routineId) && text(value.name) &&
    number(value.duration, 0, 8640000) && date(value.date) && (value.note === undefined || text(value.note, 5000)) &&
    every(value.exercises, 150, (item): item is Workout['exercises'][number] =>
      record(item) && text(item.id) && text(item.name) && every(item.sets, 150, set))
}

function exercise(value:unknown):value is Exercise {
  return record(value) && text(value.id) && text(value.name) && text(value.notes, 7500) && number(value.rest) &&
    (value.eachSide===undefined || typeof value.eachSide==='boolean') &&
    (value.muscle===undefined || text(value.muscle)) &&
    (value.equipment===undefined || text(value.equipment)) &&
    (value.art===undefined || text(value.art)) &&
    every(value.sets,150,set)
}

function routine(value: unknown): value is Routine {
  return record(value) && text(value.id) && text(value.name) && number(value.plan, 0, 1000) && number(value.day, 0, 7) &&
    every(value.exercises,150,exercise)
}

const measurementIds = new Set(measureKinds.map(kind=>kind.id))
function bodyReading(value:unknown):value is BodyReading {
  return record(value) && number(value.value,0,1000000) &&
    (value.left===undefined || number(value.left,0,400)) &&
    (value.right===undefined || number(value.right,0,400)) &&
    (value.low===undefined || number(value.low,0,300)) &&
    (value.pulse===undefined || number(value.pulse,0,300)) &&
    (value.note===undefined || text(value.note,200))
}

function customMeasure(value:unknown):value is CustomMeasure {
  return record(value) && text(value.id,81) && customMeasureId(value.id) &&
    text(value.name,40) && value.name.trim().length>0 && text(value.unit,8)
}

function measurement(value: unknown): value is Measurement {
  return record(value) && date(value.date) && number(value.kg, 0, 500) &&
    (value.waist === undefined || number(value.waist, 0, 400)) &&
    (value.hip === undefined || number(value.hip, 0, 400)) &&
    (value.fat === undefined || number(value.fat, 0, 100)) &&
    (value.details===undefined || (record(value.details) && Object.keys(value.details).length<=256 &&
      Object.entries(value.details).every(([key,reading])=>(measurementIds.has(key) || customMeasureId(key)) && bodyReading(reading))))
}

function settings(value: unknown): value is Settings {
  return record(value) &&
    (value.startView===undefined||['focus','cards','list'].includes(String(value.startView))) &&
    (value.lightWeek===undefined||typeof value.lightWeek==='boolean') &&
    (value.progressive===undefined||typeof value.progressive==='boolean') &&
    (value.restOverride===undefined||number(value.restOverride,0,180)) &&
    (value.increment===undefined||number(value.increment,0,5)) &&
    typeof value.sound === 'boolean' && typeof value.vibrate === 'boolean' &&
    typeof value.awake === 'boolean' && typeof value.autoRest === 'boolean' && number(value.countdown, 0, 60) &&
    (value.preparation===undefined || number(value.preparation,0,60)) &&
    (value.progressive===undefined || typeof value.progressive==='boolean') &&
    (value.lightWeek===undefined || typeof value.lightWeek==='boolean') &&
    (value.increment===undefined || number(value.increment,.1,50)) &&
    (value.restOverride===undefined || number(value.restOverride,0,3600))
}

export function parseBackup(raw: string, profile: UserData['profile']): Partial<UserData> {
  const file: unknown = JSON.parse(raw)
  if (!record(file) || file.format !== 'titan-react' || file.version !== 1 || !record(file.data)) {
    throw new Error('Choisis une sauvegarde JSON exportée depuis TITAN React.')
  }
  const { data } = file
  if (data.profile !== profile) {
    throw new Error('Cette sauvegarde appartient à un autre profil. Change de profil pour l’importer.')
  }
  if (!every(data.history, 10000, workout) || !every(data.routines, 500, routine) ||
      !every(data.measurements, 10000, measurement) || !settings(data.settings) || !number(data.plan, 0, 1000) ||
      (data.weightGoal!==undefined && !number(data.weightGoal,0,500)) ||
      (data.weeklyGoal!==undefined && (!number(data.weeklyGoal,1,7) || !Number.isInteger(data.weeklyGoal))) ||
      (data.favorites!==undefined && !every(data.favorites,10000,textId)) ||
      (data.customExercises!==undefined && !every(data.customExercises,500,exercise)) ||
      (data.customMeasures!==undefined && !every(data.customMeasures,200,customMeasure))) {
    throw new Error('Une partie de la sauvegarde est illisible. Les données actuelles sont conservées.')
  }
  const historyIds = new Set(data.history.map((item) => item.id))
  const routineIds = new Set(data.routines.map((item) => item.id))
  if (historyIds.size !== data.history.length || routineIds.size !== data.routines.length) {
    throw new Error('La sauvegarde contient des doublons de séances ou de programmes.')
  }
  const planNames: UserData['planNames'] = {}
  if (record(data.planNames)) {
    for (const [plan, name] of Object.entries(data.planNames)) {
      if (/^(?:0|[1-9]\d{0,3})$/.test(plan) && text(name)) planNames[Number(plan)] = name
    }
  }
  return {
    history: data.history, routines: data.routines, measurements: data.measurements,
    settings: data.settings, plan: data.plan, rotation: data.rotation === true, planNames,
    ...(data.weightGoal===undefined ? {} : {weightGoal:data.weightGoal}),
    ...(data.weeklyGoal===undefined ? {} : {weeklyGoal:data.weeklyGoal}),
    ...(data.favorites===undefined ? {} : {favorites:data.favorites}),
    ...(data.customExercises===undefined ? {} : {customExercises:data.customExercises}),
    ...(data.customMeasures===undefined ? {} : {customMeasures:data.customMeasures}),
  }
}

export const localDay = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
export const workshopDay = (value: string) => value.length === 10 ? value : localDay(new Date(value))
export const workSets = (workout: Workout) => workout.exercises.reduce((total, exercise) => total + exercise.sets.filter((set) => !set.warmup).length, 0)

const digits = new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 1})
export const decimal = (n: number) => digits.format(n)

export function durationLabel(seconds: number) {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return minutes + ' min'
  return Math.floor(minutes / 60) + ' h ' + String(minutes % 60).padStart(2, '0')
}

export function periods(items: Workout[], days: number, now = new Date()) {
  const day = (offset: number) => localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset))
  const end = day(1)
  const middle = day(1 - days)
  const start = day(1 - days * 2)
  return [items.filter((workout) => {
    const key = workshopDay(workout.date)
    return key >= middle && key < end
  }), items.filter((workout) => {
    const key = workshopDay(workout.date)
    return key >= start && key < middle
  })]
}

export function recordsOf(history: Workout[]) {
  const records = new Map<string, {name:string; score:number; label:string; date:string}>()
  for (const workout of history) {
    for (const exercise of workout.exercises) {
      for (const set of exercise.sets) {
        if (set.warmup) continue
        const score = ((set.kg || 0) > 0) ? (set.kg || 0) * (1 + (set.reps || 0) / 30) : (set.sec || set.reps || 0)
        if (!score || score <= (records.get(exercise.id)?.score || 0)) continue
        const label = set.sec ? set.sec + ' s' : set.kg ? decimal(set.kg) + ' kg × ' + (set.reps || 0) : (set.reps || 0) + ' rép.'
        records.set(exercise.id, {name: exercise.name, score, label, date: workout.date})
      }
    }
  }
  return Array.from(records.values()).sort((a,b) => b.date.localeCompare(a.date))
}

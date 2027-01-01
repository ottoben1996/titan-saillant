import { defaults, type BodyReading, type CustomMeasure, type Exercise, type Measurement, type Profile, type Routine, type SetEntry, type UserData, type Workout } from './model'
import { customMeasureId, measureKinds, withReading } from './measurementData'
import catalog from './programs.catalog.json'

type JsonRecord = Record<string, unknown>
const exerciseCatalog: Record<string, string[] | undefined> = catalog
const setKinds = ['normal', 'warmup', 'drop', 'failure', 'restPause', 'cluster']
const defaultSided = new Set([
  'side-plank-hold', 'cable-pallof-hold', 'cross-body-shoulder-stretch',
  'standing-quad-stretch', 'kneeling-hip-flexor-stretch', 'wall-calf-stretch',
])
const equipmentNames = Object.fromEntries([
  ['Barbell', 'Barre'], ['Dumbbell', 'Haltère'], ['Cable', 'Poulie'], ['Machine', 'Machine'],
  ['Bodyweight', 'Poids du corps'], ['Weighted', 'Lesté'], ['Band', 'Élastique'], ['Bike', 'Vélo'],
  ['Kettlebell', 'Kettlebell'], ['Rings', 'Anneaux'], ['Other', 'Autre'],
])

function record(value: unknown): JsonRecord | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : undefined
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function string(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function dayNumber(value: string): number | undefined {
  return /^[1-7]$/.test(value) ? Number(value) : undefined
}

function date(value: unknown): string {
  // Dart emits microseconds. Retain the local date and timezone while
  // making the fraction compatible with Safari's ISO parser.
  const iso = string(value).replace(/(\.\d{3})\d+(?=[Z+-]|$)/, '$1')
  return /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(iso) && Number.isFinite(Date.parse(iso)) ? iso : ''
}

function legacySet(value: unknown): SetEntry | undefined {
  const item = record(value)
  if (!item) return
  const set: SetEntry = {}
  const fields = {
    r: 'reps', rm: 'repsMax', w: 'kg', t: 'sec', km: 'km',
    e: 'rpe', p: 'watts', rl: 'left', rr: 'right',
  } as const
  for (const [from, to] of Object.entries(fields)) {
    const data = number(item[from])
    if (data !== undefined) set[to] = data
  }
  const kind = setKinds[number(item.k) ?? 0]
  if (kind && kind !== 'normal') set.kind = kind
  if (kind === 'warmup') set.warmup = true
  const note = string(item.n)
  if (note) set.note = note
  return set
}

function readSets(value: unknown): SetEntry[] {
  return array(value).map(legacySet).filter((entry): entry is SetEntry => entry !== undefined)
}

function importHistory(value: unknown): Workout[] {
  const identifiers = new Map<string, number>()
  return array(value).flatMap((raw): Workout[] => {
    const session = record(raw)
    if (!session) return []
    const when = date(session.d)
    if (!when || !Array.isArray(session.ex)) return []
    const routineId = string(session.r)
    const key = `flutter:${when}:${routineId}`
    const duplicate = identifiers.get(key) ?? 0
    identifiers.set(key, duplicate + 1)
    const exercises = session.ex.flatMap((entry) => {
      const exercise = record(entry)
      const id = string(exercise?.id)
      if (!id || !exercise) return []
      return [{ id, name: string(exercise.n) || exerciseCatalog[id]?.[0] || id, sets: readSets(exercise.s) }]
    })
    const note = string(session.note)
    return [{
      id: duplicate ? `${key}:${duplicate}` : key,
      routineId,
      name: string(session.n) || 'Séance',
      date: when,
      duration: Math.max(0, number(session.dur) ?? 0),
      exercises,
      ...(note ? { note } : {}),
    }]
  }).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
}

function importCustomMeasures(state: JsonRecord): CustomMeasure[] {
  const definitions = new Map<string,CustomMeasure>()
  for (const raw of array(state.customMeasures)) {
    const entry = record(raw)
    if (!entry || !customMeasureId(string(entry.id))) continue
    const id = string(entry.id)
    const name = string(entry.n).slice(0,40)
    if (name) definitions.set(id,{id,name,unit:entry.l===false ? string(entry.u).slice(0,8) : 'cm'})
  }
  return [...definitions.values()]
}

function importMeasurements(state: JsonRecord, definitions:CustomMeasure[]): Measurement[] {
  const rows = new Map<string, Measurement>()
  for (const raw of array(state.bodyweight)) {
    const entry = record(raw)
    const when = date(entry?.d).slice(0, 10)
    const kg = number(entry?.kg)
    if (when && kg !== undefined && kg > 0 && kg <= 500) rows.set(when, { date: when, kg })
  }
  const kinds = new Map([...measureKinds,...definitions].map(kind=>[kind.id,kind]))
  for (const raw of array(state.measures)) {
    const entry = record(raw)
    if (!entry) continue
    const key = string(entry.k)
    const kind = kinds.get(key)
    const when = key==='bp' ? date(entry.d) : date(entry.d).slice(0,10)
    const value = number(entry.v)
    const max = kind && 'max' in kind && typeof kind.max==='number' ? kind.max : kind?.unit==='cm' ? 400 : 1000000
    if (!when || !kind || key==='kg' || value===undefined || value<=0 || value>max) continue
    const reading:BodyReading = {value}
    const note = string(entry.n).slice(0,200)
    if (note) reading.note = note
    for (const [from,to] of [['l','left'],['r','right'],['lo','low'],['p','pulse']] as const) {
      const field = number(entry[from])
      if (field !== undefined && field>0 && field<=max) reading[to] = field
    }
    rows.set(when,withReading(rows.get(when) ?? {date:when,kg:0},key,reading))
  }
  return [...rows.values()].sort((a, b) => b.date.localeCompare(a.date))
}

type Slot = { day: number; plan: number }

function schedules(state: JsonRecord): { slots: Map<string, Slot>; active: number; names: Record<number, string> } {
  const slots = new Map<string, Slot>()
  const names: Record<number, string> = {}
  const activeId = string(state.planId)
  const assign = (week: unknown, extras: unknown, plan: number) => {
    for (const [day, value] of Object.entries(record(week) ?? {})) {
      const index = dayNumber(day)
      const id = string(value)
      if (index && id) slots.set(id, { day: index, plan })
    }
    for (const [day, items] of Object.entries(record(extras) ?? {})) {
      const index = dayNumber(day)
      if (!index) continue
      for (const value of array(items)) {
        const id = string(value)
        if (id) slots.set(id, { day: index, plan })
      }
    }
  }
  let custom = 4
  let active = 1
  for (const raw of array(state.savedPlans)) {
    const plan = record(raw)
    const id = string(plan?.id)
    if (!plan || !id) continue
    const number = nativePlan(id) ?? custom++
    assign(plan.w, plan.x, number)
    if (string(plan.n)) names[number] = string(plan.n)
    if (id === activeId) active = number
  }
  assign(state.weeklyPlan, state.planExtras, active)
  return { slots, active, names }
}

function nativePlan(id: string): number | undefined {
  const match = /^titan-(ottman|laura)-p([13])(?:-|$)/.exec(id)
  return match ? Number(match[2]) : undefined
}

function importRoutines(state: JsonRecord): { routines: Routine[]; plan: number; planNames: Record<number, string>; rotation: boolean } {
  const { slots, active, names } = schedules(state)
  const custom = new Map<string, JsonRecord>()
  for (const item of array(state.custom)) {
    const exercise = record(item)
    const id = string(exercise?.id)
    if (exercise && id) custom.set(id, exercise)
  }
  const sided = new Set(array(state.eachSide))
  const unsided = new Set(array(state.eachSideOff))
  const routines = array(state.routines).flatMap((raw): Routine[] => {
    const routine = record(raw)
    const id = string(routine?.id)
    if (!routine || !id || routine.a === true) return []
    const scheduled = slots.get(id)
    const seen = new Set<string>()
    const exercises = array(routine.ex).flatMap((item): Exercise[] => {
      const slot = string(item)
      if (!slot) return []
      const base = slot.split('#')[0]
      let unique = slot
      for (let index = 2; seen.has(unique); index++) unique = `${base}#${index}`
      seen.add(unique)
      const extra = custom.get(base)
      const source = exerciseCatalog[base]
      const name = string(extra?.n) || source?.[0] || base
      const count = Math.min(20, Math.max(1, Math.trunc(number(record(routine.s)?.[slot]) ?? 3)))
      const planned = readSets(record(routine.p)?.[slot])
      const explicitSide = record(routine.sd)?.[slot]
      const eachSide = typeof explicitSide === 'boolean' ? explicitSide
        : sided.has(base) || (!unsided.has(base) && defaultSided.has(base))
      const rest = number(record(routine.r)?.[slot]) ?? number(record(state.exRest)?.[base])
        ?? ((extra?.k ?? source?.[4]) === 'cardio' ? 0 : number(state.rest) ?? 90)
      const gear = string(extra?.e)
      return [{
        id: unique, name, notes: string(record(routine.notes)?.[slot]), rest, eachSide,
        muscle: string(extra?.p) || source?.[1],
        equipment: gear ? equipmentNames[gear] ?? gear : source?.[2],
        art: string(extra?.ar) || source?.[3],
        sets: planned.length ? planned : Array.from({ length: count }, () => ({})),
      }]
    })
    return [{
      id, name: string(routine.n) || 'Séance', plan: scheduled?.plan ?? nativePlan(id) ?? active,
      day: scheduled?.day ?? 0, exercises,
    }]
  })
  return { routines, plan: active, planNames: names, rotation: state.rotation === true }
}

function decode(raw: unknown): JsonRecord | undefined {
  let value = raw
  // shared_preferences_web stores strings as JSON strings. A downloaded
  // gymmane.json contains the object itself.
  for (let depth = 0; typeof value === 'string' && depth < 2; depth++) value = JSON.parse(value)
  return record(value)
}

function knownProfile(value: unknown): Profile | undefined {
  const normalized = string(value).toLowerCase()
  return normalized === 'ottman' ? 'Ottman' : normalized === 'laura' ? 'Laura' : undefined
}

export function parseLegacy(profile: Profile, raw: unknown): Partial<UserData> | null {
  try {
    const state = decode(raw)
    if (!state || (!Array.isArray(state.routines) && !Array.isArray(state.sessions) &&
      !Array.isArray(state.bodyweight) && !Array.isArray(state.measures))) {
      return null
    }
    const source = knownProfile(record(state.profile)?.name)
    if (source && source !== profile) return null
    const countdown = number(state.sessionCountdownSeconds)
    const prefs = {
      ...defaults,
      preparation: [0,3,5,10].includes(number(state.holdPreparationSeconds)??-1)?number(state.holdPreparationSeconds):5,
      sound: typeof state.workoutAlertSound === 'boolean' ? state.workoutAlertSound : state.alarmStyle !== 'vibrate',
      vibrate: typeof state.workoutAlertVibration === 'boolean' ? state.workoutAlertVibration : defaults.vibrate,
      awake: typeof state.keepAwake === 'boolean' ? state.keepAwake && state.titanPowerSaving !== true : defaults.awake,
      countdown: countdown !== undefined && [0, 3, 5, 10].includes(countdown) ? countdown : state.countdown === false ? 0 : defaults.countdown,
    }
    const favorites=Object.entries(record(state.favorites)??{}).filter(([,v])=>v===true).map(([id])=>id)
    const customExercises:Exercise[]=[]
    const ids=new Set<string>()
    for(const entry of array(state.custom)){
      const ex=record(entry),id=string(ex?.id),name=string(ex?.n)
      if(!ex||!id||!name||ids.has(id)||Object.hasOwn(exerciseCatalog,id))continue
      ids.add(id)
      const gear=string(ex.e)
      const timed=ex.k==='cardio'||ex.k==='timed'
      customExercises.push({id,name,notes:string(ex.notes),equipment:equipmentNames[gear]??gear,
        muscle:string(ex.p),art:string(ex.ar),eachSide:array(state.eachSide).includes(id),
        rest: number(record(state.exRest)?.[id])??(timed?0:90),sets:[timed?{sec:30}:{reps:10}]})
    }
    const customMeasures = importCustomMeasures(state)
    const weightGoal = number(record(state.nutrition)?.wGoal)
    const weeklyGoal = number(record(state.profile)?.goal)
    return {
      profile, legacy: true, settings: prefs,
      ...(record(state.favorites)?{favorites}:{}),
      ...(Array.isArray(state.custom)?{customExercises}:{}),
      ...(Array.isArray(state.routines) ? importRoutines(state) : {}),
      ...(Array.isArray(state.sessions) ? { history: importHistory(state.sessions) } : {}),
      ...(Array.isArray(state.bodyweight) || Array.isArray(state.measures) ? {measurements:importMeasurements(state,customMeasures)} : {}),
      ...(Array.isArray(state.customMeasures) ? {customMeasures} : {}),
      ...(weightGoal && weightGoal>0 && weightGoal<=500 ? {weightGoal} : {}),
      ...(weeklyGoal && weeklyGoal>=1 ? {weeklyGoal:Math.min(7,Math.floor(weeklyGoal))} : {}),
    }
  } catch {
    return null
  }
}

export function readLegacy(profile: Profile): Partial<UserData> | null {
  try {
    return parseLegacy(profile, localStorage.getItem(`flutter.titan_v1_${profile}`))
  } catch {
    return null
  }
}

export function readLegacyProfile(): Profile | undefined {
  try {
    const raw = localStorage.getItem('flutter.titan_active')
    return raw ? knownProfile(JSON.parse(raw)) : undefined
  } catch {
    return undefined
  }
}

export function readUnfinished(profile: Profile): boolean {
  try {
    const state = decode(localStorage.getItem(`flutter.titan_v1_${profile}`))
    const live = record(state?.live)
    return !!live && live.c !== true && array(live.ex).length > 0
  } catch {
    return false
  }
}

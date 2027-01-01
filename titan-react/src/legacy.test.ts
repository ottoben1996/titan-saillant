import { describe, expect, it, vi } from 'vitest'
import { parseLegacy, readLegacy, readLegacyProfile, readUnfinished } from './legacy'
import { getPrograms } from './programs'

const storageFixture = {
  profile: { name: 'Laura' },
  planId: 'titan-laura-p3',
  savedPlans: [{ id: 'titan-laura-p3', w: { 3: 'titan-laura-p3-s1' } }],
  weeklyPlan: { 5: 'titan-laura-p3-s1' },
  routines: [
    { id: 'titan-laura-p3-s1', n: 'Une séance', ex: ['6YUfHPL', '6YUfHPL#2'],
      p: { '6YUfHPL': [{ r: 12, rm: 15, w: 0, k: 1 }] },
      r: { '6YUfHPL': 0 }, notes: { '6YUfHPL': 'Tempo lent' }, sd: { '6YUfHPL': true } },
    { id: 'custom', n: 'Libre', ex: ['perso'] },
  ],
  custom: [{ id: 'perso', n: 'Mon exercice', p: 'back', e: 'Cable', ar: 'row' }],
  sessionCountdownSeconds: 0,
  workoutAlertSound: false,
  keepAwake: false,
  bodyweight: [{ d: '2026-12-20T08:00:00.123456', kg: 65 }, { d: 'malformée', kg: 65 }],
  measures: [
    { d: '2026-12-20T09:00:00.000', k: 'waist', v: 71 },
    { d: '2026-12-20T09:00:00.000', k: 'hips', v: 91 },
    { d: '2026-12-20T09:00:00.000', k: 'bodyfat', v: 25.5 },
  ],
  sessions: [
    null,
    { d: '2026-12-23T09:00:00.000000', r: 'titan-laura-p3-s1', n: 'Une séance', dur: 300,
      ex: [{ id: '6YUfHPL', n: 'Squat', s: [{ w: 8, r: 10, rl: 9, rr: 11, e: 7 }, { t: 60, km: 0.4, k: 2 }] }] },
  ],
  live: { ex: [{ s: [] }], c: false },
}

describe('programmes TITAN natifs', () => {
  it('garde la planification, les charges et les séries répétées de chaque profil', () => {
    for (const [profile, load] of [['Ottman', 50], ['Laura', 25]] as const) {
      const routines = getPrograms(profile)
      expect(routines).toHaveLength(8)
      expect(routines.map(({ day }) => day)).toEqual([1, 3, 5, 7, 1, 3, 5, 7])
      expect(routines.map(({ plan }) => plan)).toEqual([1, 1, 1, 1, 3, 3, 3, 3])
      const row = routines[0].exercises.find((exercise) => exercise.sets.some((set) => set.reps === 12 && set.kg === load) && exercise.rest === 105)
      expect(row?.sets).toHaveLength(3)
      expect(routines.flatMap(({ exercises }) => exercises).filter(({ eachSide }) => eachSide).length).toBeGreaterThan(0)
      for (const { exercises } of routines) {
        expect(new Set(exercises.map(({ id }) => id)).size).toBe(exercises.length)
        expect(exercises.every(({ sets }) => sets.length > 0)).toBe(true)
      }
    }
    const routines = getPrograms('Ottman')
    const [first, second] = routines[1].exercises
    expect(routines[1].exercises).toHaveLength(28)
    expect(first.sets[0]).toMatchObject({ reps: 10, kg: 4, warmup: true })
    expect(second.sets.map(({ sec }) => sec)).toEqual([20, 20, 20])
    routines[1].exercises[0].sets[0].kg = 99
    expect(getPrograms('Ottman')[1].exercises[0].sets[0].kg).toBe(4)
  })
})

describe('migration Flutter', () => {
  it('lit le stockage JSON de Flutter sans écrire et détecte la séance en cours', () => {
    const keys = new Map([
      ['flutter.titan_v1_Laura', JSON.stringify(JSON.stringify(storageFixture))],
      ['flutter.titan_active', JSON.stringify('Laura')],
    ])
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { getItem: (key: string) => keys.get(key) ?? null, setItem })
    try {
      expect(readLegacyProfile()).toBe('Laura')
      expect(readUnfinished('Laura')).toBe(true)
      expect(readUnfinished('Ottman')).toBe(false)
      expect(readLegacy('Ottman')).toBeNull()
      expect(readLegacy('Laura')).toEqual(parseLegacy('Laura', storageFixture))
      expect(setItem).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('préserve les séances, la semaine modifiée, les mesures et les réglages', () => {
    const data = parseLegacy('Laura', storageFixture)
    expect(data?.plan).toBe(3)
    expect(data?.routines?.map(({ day }) => day)).toEqual([5, 0])
    expect(data?.routines?.[0].exercises[0]).toMatchObject({
      name: 'Squat au poids du corps', notes: 'Tempo lent', rest: 0, eachSide: true,
      sets: [{ reps: 12, repsMax: 15, kg: 0, warmup: true }],
    })
    expect(data?.routines?.[1].exercises[0]).toMatchObject({ name: 'Mon exercice', notes: '', art: 'row' })
    expect(data?.settings).toMatchObject({ countdown: 0, sound: false, awake: false })
    expect(data?.measurements).toEqual([{ date: '2026-12-20', kg: 65, hip: 91, waist: 71, fat: 25.5 }])
    expect(data?.history?.[0]).toMatchObject({
      duration: 300, date: '2026-12-23T09:00:00.000', exercises: [
        { name: 'Squat', sets: [{ kg: 8, reps: 10, left: 9, right: 11, rpe: 7 }, { sec: 60, km: 0.4, kind: 'drop' }] },
      ],
    })
    expect(data).not.toHaveProperty('live')
  })

  it('refuse le profil explicite opposé et les formats invalides', () => {
    expect(parseLegacy('Ottman', storageFixture)).toBeNull()
    expect(parseLegacy('Laura', '{')).toBeNull()
    expect(parseLegacy('Laura', { unrelated: [] })).toBeNull()
  })
})

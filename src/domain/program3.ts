import type {
  ManualDurationOverrides,
  ManualLoadOverrides,
  ProfileId,
  SetPrescription,
  WorkoutDay,
  WorkoutPlan,
} from './types';
import { PROGRAM_WEEKS } from './programs';

const make = (values: Omit<import('./types').ExercisePrescription, 'sets'> & { sets: SetPrescription[] }) =>
  Object.freeze({ ...values, sets: Object.freeze(values.sets.map((set) => Object.freeze({ ...set }))) });
const repeated = (value: number) => Object.freeze(Array.from({ length: PROGRAM_WEEKS }, () => value));
const strength = (
  id: string,
  name: string,
  reps: number,
  sets: number,
  load: number,
  rest: number,
  week: number,
  loads?: ManualLoadOverrides,
) => {
  const custom = loads?.[id]?.[week - 1];
  const current = typeof custom === 'number' ? custom : load;
  return make({
    id,
    name,
    kind: 'strength',
    weeklyLoadKg: repeated(load),
    restAfterSeconds: rest,
    sets: Array.from({ length: sets }, () => ({ repetitions: reps, loadKg: current })),
  });
};
const timed = (
  id: string,
  name: string,
  seconds: number,
  sets: number,
  rest: number | undefined,
  week: number,
  durations?: ManualDurationOverrides,
  notes?: string,
) => {
  const custom = durations?.[id]?.[week - 1];
  return make({
    id,
    name,
    kind: 'timed',
    restAfterSeconds: rest,
    notes,
    sets: Array.from({ length: sets }, () => ({
      durationSeconds: typeof custom === 'number' ? custom : seconds,
      loadLabel: 'PDC',
    })),
  });
};
const circuit = (
  id: string,
  name: string,
  seconds: number,
  loadLabel: string,
  rounds: number,
  rest: number,
  week: number,
  loads?: ManualLoadOverrides,
  durations?: ManualDurationOverrides,
  loadKg?: number,
  repetitions?: number,
) => {
  const customDuration = durations?.[id]?.[week - 1];
  return make({
    id,
    name,
    kind: seconds ? 'timed' : 'strength',
    circuitId: id + '-circuit',
    restAfterSeconds: rest,
    sets: Array.from({ length: rounds }, () => ({
      durationSeconds: typeof customDuration === 'number' ? customDuration : seconds || undefined,
      repetitions,
      loadLabel,
      loadKg: typeof loads?.[id]?.[week - 1] === 'number' ? loads[id][week - 1]! : loadKg,
    })),
  });
};
const warmup = Object.freeze([
  make({
    id: 'knee-to-wall',
    name: 'Knee to wall',
    kind: 'warmup',
    sets: [{ durationSeconds: 30, perLeg: true, loadLabel: 'PDC' }],
    notes: '30 secondes par jambe · pas de pause',
  }),
  make({
    id: 'rotation-hanche',
    name: 'Rotation hanche',
    kind: 'warmup',
    sets: [{ durationSeconds: 30, loadLabel: 'PDC' }],
    notes: '30 secondes par côté · pas de pause',
  }),
  make({
    id: 'rotation-epaule',
    name: 'Rotation épaule',
    kind: 'warmup',
    sets: [{ durationSeconds: 30, loadLabel: 'PDC' }],
    notes: '30 secondes par bras · pas de pause',
  }),
  make({
    id: 'rameur-pdf',
    name: 'Rameur',
    kind: 'warmup',
    sets: [{ durationSeconds: 180, loadLabel: 'Allure modérée' }],
  }),
  make({
    id: 'coiffe-rotateurs',
    name: 'Coiffe des rotateurs',
    kind: 'warmup',
    sets: [{ repetitions: 10, loadLabel: 'Élastiques ou 4 kg à la poulie' }],
  }),
  make({
    id: 'bosu',
    name: 'Équilibre sur bosu',
    kind: 'warmup',
    sets: Array.from({ length: 3 }, () => ({ durationSeconds: 20, perLeg: true, loadLabel: 'PDC' })),
  }),
]);
const cooldown = Object.freeze({ name: 'Tapis de course', durationSeconds: 300, loadLabel: '5 minutes à 4 km/h' });
export function getProgram3(
  profile: ProfileId,
  week = 1,
  loads?: ManualLoadOverrides,
  durations?: ManualDurationOverrides,
): WorkoutPlan {
  void durations;
  const laura = profile === 'laura';
  const a = laura
    ? [
        strength('hip-thrust-pdf', 'Hip thrust machine', 12, 4, 10, 120, week, loads),
        strength('rdl-smith', 'RDL smith machine', 12, 4, 35, 120, week, loads),
        strength('tirage-vertical-pdf', 'Tirage vertical prise large', 12, 4, 32, 120, week, loads),
        circuit('gainage-commando', 'Gainage commando', 30, 'PDC', 4, 20, week, loads, durations, undefined, 12),
        circuit('jumping-jack', 'Jumping jack', 60, 'PDC', 4, 20, week, loads, durations, undefined, 40),
        circuit(
          'developpe-militaire',
          'Développé militaire haltères',
          30,
          '6 kg / bras',
          4,
          45,
          week,
          loads,
          durations,
          6,
          18,
        ),
      ]
    : [
        strength('traction-machine', 'Traction machine assistée prise pronation', 15, 4, 50, 135, week, loads),
        strength('chest-press-pdf', 'Chest press', 15, 4, 52, 135, week, loads),
        strength('souleve-terre-kettlebell', 'Soulevé de terre Kettlebell', 15, 4, 24, 135, week, loads),
        timed(
          'velo-elliptique',
          'Vélo elliptique',
          900,
          1,
          undefined,
          week,
          durations,
          '150 calories · allure modérément élevée',
        ),
      ];
  const b = laura
    ? [
        strength('fentes-bulgare', 'Fentes bulgare focus quadri', 12, 4, 10, 120, week, loads),
        strength('chest-press-pdf', 'Chest press', 12, 4, 32, 120, week, loads),
        strength('traction-australienne', 'Traction australienne', 12, 4, 0, 120, week, loads),
        circuit('kettlebell-swing-pdf', 'Kettlebell swing russe', 45, '12 kg', 4, 25, week, loads, durations, 12, 20),
        circuit('mountain-climber-pdf', 'Mountain climber', 45, 'PDC', 4, 25, week, loads, durations, undefined, 40),
        circuit('step-up-box', 'Step up alterné sur box basse', 45, 'PDC', 4, 45, week, loads, durations, undefined, 8),
      ]
    : [
        timed(
          'velo-elliptique',
          'Vélo elliptique',
          900,
          1,
          undefined,
          week,
          durations,
          '150 calories · allure modérée',
        ),
        timed(
          'marche-inclinee-legere',
          'Marche tapis incliné',
          2100,
          1,
          undefined,
          week,
          durations,
          '300 calories · 5,5 km/h · inclinaison 3',
        ),
      ];
  const c = laura
    ? [
        strength('leg-press-incline', 'Leg press inclinée', 12, 4, 90, 120, week, loads),
        strength('adducteur-machine', 'Adducteur machine', 15, 3, 25, 0, week, loads),
        strength('abducteur-machine', 'Abducteur machine', 15, 3, 50, 90, week, loads),
        strength('tirage-horizontal-pdf', 'Tirage horizontal machine', 12, 4, 32, 120, week, loads),
        circuit('goblet-squat', 'Goblet squat kettlebell', 45, '8 kg', 4, 25, week, loads, durations, 8, 20),
        circuit('pompes-box', 'Pompes sur box basse', 45, 'PDC', 4, 25, week, loads, durations, undefined, 10),
        circuit('sit-up-pdf', 'Sit-up', 45, 'PDC', 4, 45, week, loads, durations, undefined, 30),
      ]
    : [
        strength('squat-sumo', 'Squat sumo haltère', 15, 4, 24, 135, week, loads),
        strength('developpe-couche-halteres', 'Développé couché haltères', 15, 4, 18, 135, week, loads),
        strength('rowing-buste-penche', 'Rowing buste penché barre', 15, 4, 30, 135, week, loads),
        timed('climber-step', 'Climber step', 900, 1, undefined, week, durations, '150 calories · allure modérée'),
      ];
  const d = laura
    ? [
        timed(
          'velo-elliptique',
          'Vélo elliptique',
          900,
          1,
          undefined,
          week,
          durations,
          '150 calories · allure modérée',
        ),
        timed(
          'marche-inclinee-legere',
          'Marche tapis incliné',
          1200,
          1,
          undefined,
          week,
          durations,
          '200 calories · 5,5 km/h · inclinaison 3',
        ),
        timed('course-tapis', 'Course sur tapis', 900, 1, undefined, week, durations, '200 calories · 7 km/h'),
      ]
    : [
        timed(
          'climber-step',
          'Climber step échauffement',
          300,
          1,
          undefined,
          week,
          durations,
          'Montée progressive · allure aisée',
        ),
        timed(
          'climber-step-travail',
          'Climber step travail',
          600,
          1,
          undefined,
          week,
          durations,
          '130 calories · allure modérée',
        ),
        timed(
          'velo-elliptique',
          'Vélo elliptique',
          2100,
          1,
          undefined,
          week,
          durations,
          '300 calories · allure modérément élevée',
        ),
      ];
  const day = (
    id: 'full-body-a' | 'full-body-b' | 'cardio' | 'cardio-4',
    name: string,
    subtitle: string,
    exercises: any[],
  ): WorkoutDay => Object.freeze({ id, name, subtitle, exercises: Object.freeze(exercises), warmup, cooldown });
  return Object.freeze({
    profileId: profile,
    displayName: laura ? 'Laura' : 'Ottman',
    coach: 'SELVA Adrien',
    warmup,
    days: Object.freeze([
      day('full-body-a', laura ? 'Full body & CTA' : 'Full body / Cardio', 'Séance 1 · Programme 3', a),
      day('full-body-b', laura ? 'Full body & CTA' : 'Endurance fondamentale', 'Séance 2 · Programme 3', b),
      day('cardio', laura ? 'Full body & CTA' : 'Full body / Cardio', 'Séance 3 · Programme 3', c),
      day('cardio-4', laura ? 'Endurance active/soutenue' : 'Endurance active', 'Séance 4 · Programme 3', d),
    ]),
  });
}

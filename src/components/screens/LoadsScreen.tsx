import '../../styles/program.css';
import { useEffect, useState } from 'react';
import { getProgram, PROGRAM_WEEKS } from '../../domain/programs';
import type {
  ExercisePrescription,
  ManualDurationOverrides,
  ManualLoadOverrides,
  ProfileId,
  WorkoutPlan,
} from '../../domain/types';
import { formatLoadKg } from '../../workout/summary';
import { ProgramLoadCard } from '../ProgramLoadCard';
import { usePhoneLayout } from '../ui/usePhoneLayout';
import { PhoneProgram } from './PhoneProgram';

interface LoadsScreenProps {
  profile: ProfileId;
  manualLoads: ManualLoadOverrides;
  manualDurations: ManualDurationOverrides;
  /** Programme d'origine : les charges prescrites affichées en tête d'écran. */
  prescribedProgram: WorkoutPlan;
  programWeek: number;
  onProgramWeekChange: (week: number) => void;
  onNotice: (notice: string) => void;
  onSave: (loads: ManualLoadOverrides, durations: ManualDurationOverrides) => Promise<boolean>;
}

function copyValues(source: ManualLoadOverrides, from: number, to: number) {
  const next = { ...source };
  for (const [id, values] of Object.entries(source)) {
    const updated = Array.from({ length: PROGRAM_WEEKS }, (_, index) => values[index] ?? null);
    updated[to - 1] = values[from - 1] ?? null;
    if (updated.every((value) => value === null)) delete next[id];
    else next[id] = updated;
  }
  return next;
}

export function LoadsScreen({
  profile,
  manualLoads,
  manualDurations,
  prescribedProgram,
  programWeek,
  onProgramWeekChange,
  onNotice,
  onSave,
}: LoadsScreenProps) {
  const phone = usePhoneLayout();
  const [draft, setDraft] = useState<ManualLoadOverrides>(manualLoads);
  const [durationDraft, setDurationDraft] = useState<ManualDurationOverrides>(manualDurations);
  const [copyFrom, setCopyFrom] = useState(5);
  const [copyTo, setCopyTo] = useState(6);
  const weeks = Array.from({ length: PROGRAM_WEEKS }, (_, i) => i + 1);
  const allExercises = getProgram(profile).days.flatMap((day) => day.exercises);
  const exercises = [
    ...new Map(
      allExercises.filter((exercise) => exercise.kind === 'strength').map((exercise) => [exercise.id, exercise]),
    ).values(),
  ];
  const timedExercises = [
    ...new Map(
      allExercises.filter((exercise) => exercise.kind === 'timed').map((exercise) => [exercise.id, exercise]),
    ).values(),
  ];

  useEffect(() => setDraft(manualLoads), [manualLoads]);
  useEffect(() => setDurationDraft(manualDurations), [manualDurations]);

  const prescribed = (exercise: (typeof exercises)[number], weekIndex: number) => {
    const sets = exercise.weeklySetLoadsKg?.[weekIndex];
    if (sets) {
      const unique = [...new Set(sets)];
      if (unique.length === 1) return `${formatLoadKg(unique[0])} kg`;
      return `${formatLoadKg(exercise.weeklyLoadKg?.[weekIndex] ?? Math.max(...sets))} kg`;
    }
    const load = exercise.weeklyLoadKg?.[weekIndex];
    return load === undefined ? '—' : `${formatLoadKg(load)} kg`;
  };

  const update = (exerciseId: string, index: number, raw: string) => {
    const value = raw.trim() === '' ? null : Number(raw.replace(',', '.'));
    setDraft((current) => {
      const values = [...(current[exerciseId] ?? Array.from({ length: 8 }, () => null))];
      values[index] = Number.isFinite(value) && value !== null && value >= 0 ? value : null;
      const next = { ...current, [exerciseId]: values };
      if (values.every((item) => item === null)) delete next[exerciseId];
      return next;
    });
  };

  const updateDuration = (exerciseId: string, index: number, raw: string) => {
    const value = raw.trim() === '' ? null : Number(raw.replace(',', '.'));
    setDurationDraft((current) => {
      const values = [...(current[exerciseId] ?? Array.from({ length: 8 }, () => null))];
      values[index] = Number.isFinite(value) && value !== null && value >= 0 ? Math.round(value) : null;
      const next = { ...current, [exerciseId]: values };
      if (values.every((item) => item === null)) delete next[exerciseId];
      return next;
    });
  };

  const reset = (exerciseId: string) =>
    setDraft((current) => {
      const next = { ...current };
      delete next[exerciseId];
      return next;
    });

  const resetDuration = (exerciseId: string) =>
    setDurationDraft((current) => {
      const next = { ...current };
      delete next[exerciseId];
      return next;
    });

  const copyWeek = () => {
    if (copyFrom === copyTo) return;
    setDraft(copyValues(draft, copyFrom, copyTo));
    setDurationDraft(copyValues(durationDraft, copyFrom, copyTo));
    onNotice(`S${copyFrom} copiée vers S${copyTo}. Enregistre pour conserver la modification.`);
  };

  if (phone) {
    return (
      <PhoneProgram
        program={prescribedProgram}
        week={programWeek}
        onWeekChange={onProgramWeekChange}
        loads={draft}
        durations={durationDraft}
        onSave={onSave}
        weeks={weeks}
        onCopy={(from, to) => onSave(copyValues(draft, from, to), copyValues(durationDraft, from, to))}
      />
    );
  }

  const prescribedDuration = (exercise: ExercisePrescription) => exercise.sets[0]?.durationSeconds ?? 0;

  return (
    <section className="content loads-content">
      <header className="large-title">
        <h1>Programme</h1>
      </header>
      <ProgramLoadCard program={prescribedProgram} week={programWeek} onWeekChange={onProgramWeekChange} />
      <div className="program-load-head">
        <h2 className="section-title">Mes charges</h2>
        <p>
          Modifie ici les charges et les durées de chaque exercice, y compris les semaines S6 à S8. Les prescriptions
          originales et ton historique restent conservés.
        </p>
      </div>
      <div className="manual-load-card week-copy-card">
        <div className="manual-load-card-head">
          <div>
            <strong>Préparer une semaine</strong>
            <small>Copie les charges et durées personnalisées vers une autre semaine.</small>
          </div>
          <button className="secondary-button" type="button" onClick={copyWeek} disabled={copyFrom === copyTo}>
            Copier
          </button>
        </div>
        <div className="week-copy-controls">
          <label>
            <span>Depuis</span>
            <select value={copyFrom} onChange={(event) => setCopyFrom(Number(event.target.value))}>
              {weeks.map((week) => (
                <option key={`from-${week}`} value={week}>
                  S{week}
                </option>
              ))}
            </select>
          </label>
          <span aria-hidden="true">→</span>
          <label>
            <span>Vers</span>
            <select value={copyTo} onChange={(event) => setCopyTo(Number(event.target.value))}>
              {weeks.map((week) => (
                <option key={`to-${week}`} value={week}>
                  S{week}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="manual-loads-list">
        {exercises.map((exercise) => {
          const overrides = draft[exercise.id] ?? [];
          return (
            <article className="manual-load-card" key={exercise.id}>
              <div className="manual-load-card-head">
                <div>
                  <strong>{exercise.name}</strong>
                  <small>Valeur prescrite affichée comme repère</small>
                </div>
                <button
                  className="text-button"
                  type="button"
                  onClick={() => reset(exercise.id)}
                  disabled={!draft[exercise.id]}
                >
                  Réinitialiser
                </button>
              </div>
              <div className="manual-load-grid">
                {weeks.map((week, index) => (
                  <label key={`${exercise.id}-${week}`}>
                    <span>S{week}</span>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      inputMode="decimal"
                      value={overrides[index] ?? ''}
                      placeholder={prescribed(exercise, index)}
                      aria-label={`${exercise.name} semaine ${week}`}
                      onChange={(event) => update(exercise.id, index, event.target.value)}
                    />
                  </label>
                ))}
              </div>
            </article>
          );
        })}
      </div>
      <div className="manual-loads-list">
        {timedExercises.map((exercise) => {
          const overrides = durationDraft[exercise.id] ?? [];
          return (
            <article className="manual-load-card" key={`duration-${exercise.id}`}>
              <div className="manual-load-card-head">
                <div>
                  <strong>{exercise.name}</strong>
                  <small>Durée en secondes</small>
                </div>
                <button
                  className="text-button"
                  type="button"
                  onClick={() => resetDuration(exercise.id)}
                  disabled={!durationDraft[exercise.id]}
                >
                  Réinitialiser
                </button>
              </div>
              <div className="manual-load-grid">
                {weeks.map((week, index) => (
                  <label key={`${exercise.id}-duration-${week}`}>
                    <span>S{week}</span>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      inputMode="decimal"
                      value={overrides[index] === null || overrides[index] === undefined ? '' : overrides[index]}
                      placeholder={String(prescribedDuration(exercise))}
                      aria-label={`${exercise.name} durée semaine ${week} en secondes`}
                      onChange={(event) => updateDuration(exercise.id, index, event.target.value)}
                    />
                  </label>
                ))}
              </div>
            </article>
          );
        })}
      </div>
      <button className="primary-button full" type="button" onClick={() => void onSave(draft, durationDraft)}>
        Enregistrer mes charges
      </button>
    </section>
  );
}

import { useRef, useState } from 'react';
import type {
  ExercisePrescription,
  ManualDurationOverrides,
  ManualLoadOverrides,
  WorkoutPlan,
} from '../../domain/types';
import { formatWeekLoad } from '../ProgramLoadCard';
import { ChevronDown, ChevronLeft, ChevronRight } from '../ui/Icons';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../ui/Sheet';
import '../../styles/program-phone.css';

interface PhoneProgramProps {
  program: WorkoutPlan;
  weeks: number[];
  week: number;
  onWeekChange: (week: number) => void;
  loads: ManualLoadOverrides;
  durations: ManualDurationOverrides;
  onSave: (loads: ManualLoadOverrides, durations: ManualDurationOverrides) => Promise<boolean>;
  onCopy: (from: number, to: number) => Promise<boolean>;
}

function prescription(exercise: ExercisePrescription, week: number) {
  const set = exercise.sets[0];
  if (exercise.kind === 'timed') return `${set.durationSeconds} s`;
  if (exercise.weeklyLoadKg || exercise.weeklySetLoadsKg) return formatWeekLoad(exercise, week);
  return set.loadLabel === 'PDC' ? 'Poids du corps' : (set.loadLabel ?? 'Sans charge');
}

function personalValue(value: number | null | undefined, timed: boolean) {
  if (value == null) return 'Par défaut';
  return timed ? `${value} s` : `${value.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} kg`;
}

export function PhoneProgram({
  program,
  weeks,
  week,
  onWeekChange,
  loads,
  durations,
  onSave,
  onCopy,
}: PhoneProgramProps) {
  const [editor, setEditor] = useState<ExercisePrescription | 'copy' | null>(null);
  const [from, setFrom] = useState(week);
  const [to, setTo] = useState(week === weeks.length ? week - 1 : week + 1);
  const [raw, setRaw] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const exercise = editor === 'copy' ? null : editor;
  const timed = exercise?.kind === 'timed';
  const values = timed ? durations : loads;
  const number = Number(raw.trim().replace(',', '.'));
  const invalid =
    raw.trim() !== '' &&
    (timed
      ? !/^\d+$/.test(raw.trim()) || number < 1 || number > 3600
      : !/^(?:\d+(?:[.,]\d{1,2})?|[.,]\d{1,2})$/.test(raw.trim()) || number > 600);

  function open(button: HTMLButtonElement, item: ExercisePrescription | 'copy') {
    trigger.current = button;
    setFailed(false);
    setRaw(
      item === 'copy'
        ? ''
        : String((item.kind === 'timed' ? durations : loads)[item.id]?.[week - 1] ?? '').replace('.', ','),
    );
    setEditor(item);
  }

  async function submit() {
    if (saving || invalid || !editor || (editor === 'copy' && from === to)) return;
    setSaving(true);
    let ok: boolean;
    if (editor === 'copy') {
      ok = await onCopy(from, to);
    } else {
      const row = weeks.map((w) => values[editor.id]?.[w - 1] ?? null);
      row[week - 1] = raw.trim() === '' ? null : number;
      const next = { ...values, [editor.id]: row };
      if (row.every((v) => v === null)) delete next[editor.id];
      ok = timed ? await onSave(loads, next) : await onSave(next, durations);
    }
    setSaving(false);
    setFailed(!ok);
    if (ok) setEditor(null);
  }

  return (
    <section className="content loads-content phone-program">
      <header className="large-title">
        <h1>Programme</h1>
        <button
          type="button"
          className="text-button"
          aria-haspopup="dialog"
          onClick={(e) => {
            setFrom(week);
            setTo(week === weeks.length ? week - 1 : week + 1);
            open(e.currentTarget, 'copy');
          }}
        >
          Copier une semaine
        </button>
      </header>
      <div className="phone-week">
        <button
          type="button"
          aria-label="Semaine précédente"
          disabled={week === 1}
          onClick={() => onWeekChange(week - 1)}
        >
          <ChevronLeft />
        </button>
        <div className="phone-week-picker">
          <span aria-hidden="true">
            <span>
              Semaine {week} sur {weeks.length}
            </span>
            <b>
              S{week} / {weeks.length}
            </b>{' '}
            <ChevronDown size={18} />
          </span>
          <select aria-label="Semaine active" value={week} onChange={(e) => onWeekChange(Number(e.target.value))}>
            {weeks.map((w) => (
              <option key={w} value={w}>
                Semaine {w} sur {weeks.length}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          aria-label="Semaine suivante"
          disabled={week === weeks.length}
          onClick={() => onWeekChange(week + 1)}
        >
          <ChevronRight />
        </button>
      </div>
      {program.days.map((day, index) => (
        <section key={day.id} className="phone-day" aria-labelledby={day.id}>
          <h2 id={day.id}>
            <span>{String(index + 1).padStart(2, '0')}</span> {day.name}
          </h2>
          {day.exercises.map((item) => {
            const duration = item.kind === 'timed';
            const personal = (duration ? durations : loads)[item.id]?.[week - 1];
            return (
              <button
                type="button"
                className="phone-exercise"
                key={item.id}
                aria-haspopup="dialog"
                onClick={(e) => open(e.currentTarget, item)}
              >
                <strong>{item.name}</strong>
                {item.notes && <small>{item.notes}</small>}
                <span>
                  Prescription<b>{prescription(item, week)}</b>
                </span>
                <span>
                  {duration ? 'Ma durée' : 'Ma charge'}
                  <b data-custom={personal != null || undefined}>{personalValue(personal, duration)}</b>
                </span>
                <ChevronRight size={18} />
                <span className="sr-only">
                  Modifier en semaine {week} · {day.name}
                </span>
              </button>
            );
          })}
        </section>
      ))}
      <Sheet
        open={!!editor}
        onOpenChange={(visible) => {
          if (!visible && !saving) setEditor(null);
        }}
      >
        <SheetContent
          className="phone-editor"
          onClose={() => {
            if (!saving) setEditor(null);
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            trigger.current?.focus({ preventScroll: true });
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {exercise ? (
              <>
                <SheetTitle>{exercise.name}</SheetTitle>
                <SheetDescription>
                  Semaine {week} · Prescription de {prescription(exercise, week)}
                </SheetDescription>
                <label>
                  {timed ? 'Ma durée en secondes' : 'Ma charge en kg'}
                  <input
                    type="text"
                    inputMode={timed ? 'numeric' : 'decimal'}
                    value={raw}
                    placeholder="Par défaut"
                    aria-invalid={invalid}
                    aria-describedby={invalid ? 'weekly-error' : undefined}
                    onChange={(e) => setRaw(e.target.value)}
                  />
                </label>
                {invalid && (
                  <span id="weekly-error" role="alert">
                    {timed ? 'Entre 1 et 3 600 secondes entières.' : 'Entre 0 et 600 kg, avec deux décimales maximum.'}
                  </span>
                )}
                <button type="button" className="text-button" onClick={() => setRaw('')} disabled={!raw}>
                  Revenir à la prescription
                </button>
              </>
            ) : (
              <>
                <SheetTitle>Copier une semaine</SheetTitle>
                <SheetDescription>
                  Les charges et durées personnelles de S{from} remplaceront celles de S{to}. Les champs vides
                  rétabliront les prescriptions. Ton historique reste intact.
                </SheetDescription>
                <div className="week-copy-controls">
                  <label>
                    Depuis
                    <select value={from} onChange={(e) => setFrom(Number(e.target.value))}>
                      {weeks.map((w) => (
                        <option key={w} value={w}>
                          S{w}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Vers
                    <select value={to} onChange={(e) => setTo(Number(e.target.value))}>
                      {weeks.map((w) => (
                        <option key={w} value={w}>
                          S{w}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </>
            )}
            {failed && <span role="alert">Enregistrement impossible. Réessaie.</span>}
            <button
              type="submit"
              className="primary-button full"
              disabled={saving || invalid || (!exercise && from === to)}
            >
              {exercise ? `Enregistrer pour S${week}` : `Copier S${from} vers S${to}`}
            </button>
          </form>
        </SheetContent>
      </Sheet>
    </section>
  );
}

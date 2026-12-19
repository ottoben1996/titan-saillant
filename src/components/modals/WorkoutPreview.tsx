import type { ExercisePrescription, WorkoutDay } from '../../domain/types';
import { getWorkoutExercises } from '../../workout/runner';
import { formatDuration } from '../timers/RestTimer';
import { Play } from '../ui/Icons';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/Sheet';

function describeSets(exercise: ExercisePrescription) {
  const groups: { label: string; count: number }[] = [];
  for (const set of exercise.sets) {
    const label = [
      set.durationSeconds ? formatDuration(set.durationSeconds) + (set.perLeg ? ' par jambe' : '') : undefined,
      set.repetitions ? `${set.repetitions} rép.` : undefined,
      set.loadKg ? `${set.loadKg.toLocaleString('fr-FR')} kg` : set.loadLabel,
    ]
      .filter(Boolean)
      .join(' · ');
    const previous = groups.at(-1);
    if (previous?.label === label) previous.count++;
    else groups.push({ label, count: 1 });
  }
  return groups.map(({ label, count }) => (count > 1 ? `${count} × ${label}` : label)).join(' / ');
}

interface PreviewProps {
  day: WorkoutDay;
  days: readonly WorkoutDay[];
  onSelect: (day: WorkoutDay) => void;
  onClose: () => void;
  onStart: () => void;
}

export function WorkoutPreview({ day, days, onSelect, onClose, onStart }: PreviewProps) {
  const exercises = getWorkoutExercises(day);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="preview-sheet" onClose={onClose}>
        <SheetHeader>
          <SheetTitle>Aperçu des séances</SheetTitle>
          <SheetDescription>Échauffement, exercices et retour au calme</SheetDescription>
        </SheetHeader>
        <div className="preview-days">
          {days.map((item, index) => (
            <button
              type="button"
              key={item.id}
              aria-label={`Séance ${index + 1} · ${item.name}`}
              aria-pressed={day.id === item.id}
              onClick={() => onSelect(item)}
            >
              {String(index + 1).padStart(2, '0')}
            </button>
          ))}
        </div>
        <h3 aria-live="polite">{day.name}</h3>
        <ol className="preview-moves" key={day.id}>
          {exercises.map((exercise, index) => (
            <li key={exercise.id}>
              <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
              <div>
                <strong>{exercise.name}</strong>
                <small>{describeSets(exercise)}</small>
              </div>
            </li>
          ))}
        </ol>
        <button type="button" className="primary-button full" onClick={onStart}>
          <Play size={18} /> Commencer
        </button>
      </SheetContent>
    </Sheet>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { MUSCLE_LABELS } from '../domain/muscles';
import type { ExercisePrescription, WorkoutSession } from '../domain/types';
import { db } from '../storage/db';
import { exerciseMuscleIndex } from '../workout/muscleVolume';
import { formatLoadKg } from '../workout/summary';
import { personalBest } from './core';
import { announce, openView, preference } from './phone';

const zones = exerciseMuscleIndex();
export function SessionTools({
  ex,
  session,
  history,
  idx,
  load,
  resting,
  alternate,
  focused,
}: {
  ex: ExercisePrescription;
  session: WorkoutSession;
  history: WorkoutSession[];
  idx: number;
  load?: number;
  resting: boolean;
  alternate: boolean;
  focused: boolean;
}) {
  const profile = session.profileId,
    set = ex.sets[idx];
  const best = useMemo(
    () => (!alternate ? personalBest(ex, profile, history) : null),
    [ex, profile, history, alternate],
  );
  const lastVoice = useRef('');
  const [reminder, setReminder] = useState('');
  const key = `machine:${ex.id}${alternate ? ':alt' : ''}`;
  useEffect(() => {
    let alive = true;
    const refresh = () =>
      void db.preferences
        .get([profile, key])
        .then((row) => {
          if (!alive) return;
          const info = row?.value as Record<string, string> | undefined;
          setReminder(
            [
              info?.number && `N° ${info.number}`,
              info?.seat && `Siège ${info.seat}`,
              info?.back && `Dossier ${info.back}`,
              info?.note,
            ]
              .filter(Boolean)
              .join(' · '),
          );
        })
        .catch(() => {});
    refresh();
    window.addEventListener('coach-machine', refresh);
    return () => {
      alive = false;
      window.removeEventListener('coach-machine', refresh);
    };
  }, [profile, key]);
  useEffect(() => {
    if (!set || alternate || !preference(profile, 'voice')) return;
    const event = session.id + ex.id + idx;
    if (lastVoice.current === event) return;
    lastVoice.current = event;
    const work = set.repetitions
      ? `${set.repetitions} répétitions`
      : `${set.durationSeconds} secondes${set.perLeg ? ' par jambe' : ''}`;
    announce(
      [
        resting ? (idx === 0 ? 'Prochain exercice' : 'Prochaine série') : 'À toi',
        ex.name,
        idx === 0 ? ex.sets.length + (ex.sets.length === 1 ? ' série' : ' séries') : `Série ${idx + 1}`,
        work,
        load !== undefined ? `${formatLoadKg(load)} kilos` : '',
      ]
        .filter(Boolean)
        .join('. '),
    );
  }, [idx, session.id, profile, ex.id, ex.name, ex.sets.length, load, set, alternate, resting]);
  if (focused || resting) return null;
  const primary = zones.get(ex.id)?.primary[0];
  return (
    <div className="six-tools">
      <div className="six-tool-row">
        <button type="button" className={reminder ? 'six-memo' : undefined} onClick={() => openView('machine', ex.id)}>
          {reminder || 'Mes réglages'}
        </button>
        {!alternate && primary && (
          <button type="button" className="six-flash" onClick={() => openView('atlas', ex.id)}>
            {MUSCLE_LABELS[primary]}
          </button>
        )}
      </div>
      {best && set?.repetitions && (
        <small>
          Record personnel · {best.reps} rép.{best.kg > 0 ? ` à ${formatLoadKg(best.kg)} kg` : ''}
        </small>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Anatomie, Check, Clock } from '../components/ui/Icons';
import type { ProfileId, WorkoutSession } from '../domain/types';
import { journey } from '../workout/journey';
import { addDays, startOfWeek } from '../workout/summary';
import { career, dayKey } from './core';
import { openView } from './phone';

export function emblem(rank: number) {
  return (
    <svg
      viewBox="0 0 48 52"
      width="36"
      height="40"
      aria-hidden="true"
      className="six-crest"
      style={{ color: ['#ccd1dd', '#eba179', '#e0eeff', '#ffcd63', '#69ead5', '#aca3ff'][rank] }}
    >
      <path d="M24 2 45 11 42 35 24 50 6 35 3 11Z" fill="currentColor" />
      <path d="M24 6 41 13 38 33 24 45 10 33 7 13Z" fill="#12151d" />
      <path d="M24 2 45 11 42 35 24 50Z" fill="white" opacity=".14" />
      <path d="M24 11 30 18 24 25 18 18Z" fill="currentColor" />
      {[0, 1, 2].slice(0, 1 + Math.min(2, Math.floor(rank / 2))).map((n) => (
        <path
          key={n}
          d="M13 21 24 28 35 21 35 25 24 32 13 25Z"
          transform={`translate(0 ${n * 5})`}
          fill="currentColor"
        />
      ))}
    </svg>
  );
}
export function titleFor(profile: ProfileId) {
  try {
    return localStorage.getItem(`coach6-title:${profile}`);
  } catch {
    return null;
  }
}
export function SessionArt({ id }: { id: string }) {
  const motifs: Record<string, string> = {
    'full-body-a': 'M12 52H100 M18 29V75 M27 21V83 M85 21V83 M94 29V75',
    'full-body-b': 'M7 56H31L44 25 61 85 76 41 83 56H105',
    cardio: 'M22 51L55 19 88 51 M22 82L55 50 88 82',
    'cardio-4': 'M6 75Q20 15 50 48T105 23 M6 89Q20 29 50 62T105 37',
  };
  return (
    <svg viewBox="0 0 112 106" aria-hidden="true" className="six-art">
      <path
        d={motifs[id] ?? 'M20 53L46 79 92 25'}
        fill="none"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
export function Daily({
  profile,
  history,
  resume,
  next,
}: {
  profile: ProfileId;
  history: WorkoutSession[];
  resume: boolean;
  next?: string;
}) {
  const score = journey(profile, history);
  const info = career(profile, history);
  const [title, setTitle] = useState(() => titleFor(profile));
  useEffect(() => {
    const refresh = () => setTitle(titleFor(profile));
    window.addEventListener('coach-title', refresh);
    return () => window.removeEventListener('coach-title', refresh);
  }, [profile]);
  const now = new Date(),
    start = startOfWeek(now);
  const visible = info.trophies.find((t) => t.label === title && t.unlocked);
  return (
    <div className="six-dashboard">
      <div className="six-daily">
        {emblem(score.rank)}
        <span>
          <span className="six-row">
            <b>
              {profile === 'ottman' ? 'Ottman' : 'Laura'} · {visible?.label ?? `Saison ${info.season}`}
            </b>
            <small>{score.remaining ? `${score.remaining} XP avant le palier` : 'Rang maximal'}</small>
          </span>
          <i className="six-line">
            <i style={{ transform: `scaleX(${score.progress})` }} />
          </i>
        </span>
      </div>
      <nav className="six-shortcuts" aria-label="Outils d’entraînement">
        <button type="button" onClick={() => openView('carriere')}>
          Trophées
        </button>
        <button type="button" onClick={() => openView('atlas')}>
          <Anatomie size={17} />
          Muscles 3D
        </button>
        {!resume && (
          <button type="button" onClick={() => openView('express', next)}>
            <Clock size={17} />
            Express
          </button>
        )}
      </nav>
      <div role="group" className="six-days" aria-label="Jours d’entraînement de la semaine">
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((l, i) => {
          const date = addDays(start, i),
            k = dayKey(date),
            done = info.days.has(k);
          return (
            <span
              role="img"
              key={k}
              className={done ? 'done' : k === dayKey(now) ? 'today' : ''}
              aria-label={date.toLocaleDateString('fr-FR', { weekday: 'long' }) + (done ? ', séance terminée' : '')}
            >
              {done ? <Check size={17} /> : l}
            </span>
          );
        })}
      </div>
    </div>
  );
}

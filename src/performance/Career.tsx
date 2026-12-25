import { useState } from 'react';
import { Check, Lock } from '../components/ui/Icons';
import type { ProfileId, WorkoutSession } from '../domain/types';
import { journey } from '../workout/journey';
import { addDays, startOfWeek } from '../workout/summary';
import { career, dayKey } from './core';
import { emblem, titleFor } from './Daily';
export default function Career({ history, profile }: { history: WorkoutSession[]; profile: ProfileId }) {
  const c = career(profile, history),
    score = journey(profile, history);
  const [title, setTitle] = useState(() => titleFor(profile));
  const today = new Date();
  const [chosen, setChosen] = useState(dayKey(today));
  const [year, setYear] = useState(today.getFullYear());
  const jan = new Date(year, 0, 1),
    start = startOfWeek(jan);
  const calendar = Array.from({ length: 372 }, (_, i) => addDays(start, i)).filter((d) => d.getFullYear() === year);
  const [month, setMonth] = useState(today.getMonth());
  return (
    <>
      <div className="six-identity">
        {emblem(score.rank)}
        <div>
          <small>
            Saison {c.season} · Semaine {c.seasonWeek}/8
          </small>
          <h3>
            {score.label} · {score.total} XP
          </h3>
          <span>{c.seasonSessions.length} séances cette saison</span>
        </div>
      </div>
      <div className="six-stats">
        {[
          [c.sessions.length, 'Séances'],
          [c.sets, 'Séries'],
          [Math.round(c.volume).toLocaleString('fr-FR'), 'kg cumulés'],
          [Math.round(c.seconds / 360) / 10, 'Heures'],
        ].map(([value, label]) => (
          <div key={label}>
            <b>{value}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>
      <h3>Missions de la semaine</h3>
      {c.missions.map((m) => (
        <div className="six-mission" key={m.label}>
          <div className="six-row">
            {m.label}
            <b>
              {m.value}/{m.goal}
            </b>
          </div>
          <i className="six-line">
            <i style={{ transform: `scaleX(${Math.min(1, m.value / m.goal)})` }} />
          </i>
        </div>
      ))}
      <h3>
        Trophées · {c.trophies.filter((t) => t.unlocked).length}/{c.trophies.length}
      </h3>
      <p>Touche un trophée obtenu pour porter son titre sur ton accueil. Un second appui le retire.</p>
      {c.trophies.map((t, i) => (
        <button
          type="button"
          className="six-trophy"
          key={t.label}
          disabled={!t.unlocked}
          aria-pressed={title === t.label && t.unlocked}
          onClick={() => {
            const value = title === t.label ? '' : t.label;
            localStorage.setItem(`coach6-title:${profile}`, value);
            setTitle(value);
            window.dispatchEvent(new Event('coach-title'));
          }}
        >
          {t.unlocked ? emblem(Math.min(i, 5)) : <Lock size={19} />}
          <span>
            <b>{t.secret && !t.unlocked ? 'Trophée secret' : t.label}</b>
            <small>
              {t.secret && !t.unlocked
                ? 'À découvrir pendant tes séances'
                : Math.min(t.progress, t.goal).toLocaleString('fr-FR') +
                  ' / ' +
                  t.goal.toLocaleString('fr-FR') +
                  ' ' +
                  t.unit}
            </small>
          </span>
          {title === t.label && t.unlocked && <Check size={18} />}
        </button>
      ))}
      <h3>Assiduité · {c.streak} sem. de suite</h3>
      <div className="six-row">
        <button
          type="button"
          onClick={() => {
            setYear(year - 1);
            setChosen(dayKey(new Date(year - 1, month, 1)));
          }}
        >
          ← {year - 1}
        </button>
        <b>{year}</b>
        <button
          disabled={year >= today.getFullYear()}
          type="button"
          onClick={() => {
            setYear(year + 1);
            setChosen(dayKey(new Date(year + 1, month, 1)));
          }}
        >
          {year + 1} →
        </button>
      </div>
      <div role="img" className="six-calendar" aria-label={`Calendrier ${year}`}>
        {calendar.map((date, i) => {
          const key = dayKey(date);
          return (
            <i
              key={key}
              style={{ gridRow: i === 0 ? ((jan.getDay() + 6) % 7) + 1 : undefined }}
              className={c.days.has(key) ? 'done' : ''}
              title={`${key} · ${c.days.get(key) ?? 0}`}
            />
          );
        })}
      </div>
      <label>
        Mois
        <select
          value={month}
          onChange={(e) => {
            setMonth(+e.target.value);
            setChosen(dayKey(new Date(year, +e.target.value, 1)));
          }}
        >
          {Array.from({ length: 12 }, (_, i) => new Date(year, i, 1)).map((date) => (
            <option key={date.getMonth()} value={date.getMonth()}>
              {date.toLocaleDateString('fr-FR', { month: 'long' })}
            </option>
          ))}
        </select>
      </label>
      <div className="six-month">
        {calendar
          .filter((d) => d.getMonth() === month)
          .map((d) => (
            <button
              type="button"
              key={dayKey(d)}
              aria-pressed={chosen === dayKey(d)}
              className={c.days.has(dayKey(d)) ? 'done' : ''}
              onClick={() => setChosen(dayKey(d))}
            >
              {d.getDate()}
            </button>
          ))}
      </div>
      <p>
        {chosen.split('-').reverse().join('/')} · {c.days.get(chosen) ?? 0} séance(s)
      </p>
    </>
  );
}

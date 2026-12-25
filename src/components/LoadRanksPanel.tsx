import { type CSSProperties, useId, useMemo, useState } from 'react';
import type { ProfileId, WorkoutSession } from '../domain/types';
import { journey, recentTrend } from '../workout/journey';
import { type LoadRank, loadRanks, metals, rankFor } from '../workout/loadRanks';
import { ChevronRight } from './ui/Icons';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/Sheet';
import '../styles/ranks.css';
import '../styles/celebration.css';

const tones = ['#adb2bd', '#f79860', '#d2e8ff', '#ffd05b', '#64e8ca', '#9ca7ff'];
const color = (rank: number) => ({ '--metal': tones[rank] ?? '#9296a0' }) as CSSProperties;
const kgFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const weight = (kg: number) => `${kgFormat.format(kg)} kg`;

function Crest({ rank }: { rank: number }) {
  const id = useId();
  return (
    <svg className="rank-crest" style={color(rank)} viewBox="0 0 64 68" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0.35" y2="1">
          <stop stopColor="white" />
          <stop offset=".35" stopColor="currentColor" />
          <stop offset=".58" stopColor="currentColor" stopOpacity=".55" />
          <stop offset="1" stopColor="currentColor" />
        </linearGradient>
      </defs>
      <path d="M32 2 59 13 55 44 32 65 9 44 5 13Z" fill={`url(#${id})`} />
      <path d="M32 2 32 65 9 44 5 13Z" fill="#141620" opacity=".22" />
      <path d="M32 10 51 18 48 41 32 55 16 41 13 18Z" fill="#101117" />
      {rank < 0 ? (
        <path d="M22 30h20" stroke="currentColor" strokeWidth="4" />
      ) : rank === 5 ? (
        <path d="M32 15 45 29 32 47 19 29Z M32 22 26 29 32 38 38 29Z" fill="currentColor" fillRule="evenodd" />
      ) : (
        <>
          {rank >= 3 && <path d="M32 14 37 20 32 25 27 20Z" fill="currentColor" />}
          {rank === 4 && <path d="M18 20 25 23 19 26ZM46 20 39 23 45 26Z" fill="currentColor" />}
          {[0, 1, 2].slice(0, Math.min(3, rank + 1)).map((n) => (
            <path
              key={n}
              d="M20 24 32 30 44 24 43 30 32 37 21 30Z"
              transform={`translate(0 ${(n - Math.min(2, rank) / 2) * 8 + (rank >= 3 ? 5 : 0)})`}
              fill={`url(#${id})`}
            />
          ))}
        </>
      )}
    </svg>
  );
}

function Details({ entry }: { entry: LoadRank }) {
  const { rank, best, thresholds } = entry;
  const next = thresholds[rank];
  const base = thresholds[rank - 1] ?? 0;
  return (
    <div className="rank-detail" style={color(rank)}>
      {rank >= 0 && (
        <div className="rank-meter">
          <i style={{ transform: `scaleX(${next ? (best - base) / (next - base) : 1})` }} />
        </div>
      )}
      <p>
        {rank < 0
          ? 'Valide une série de travail avec une charge pour obtenir ton premier rang.'
          : next
            ? `${weight(next - best)} avant le rang ${metals[rank + 1]}`
            : 'Rang maximal atteint'}
      </p>
      <ol>
        {metals.map((name, i) => (
          <li key={name} data-current={i === rank} style={color(i)}>
            <Crest rank={i} />
            <b>{name}</b>
            <span>{i === 0 ? '> 0 kg' : weight(thresholds[i - 1])}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Journey({ profile, history, current }: Props) {
  const score = useMemo(() => journey(profile, history, current), [profile, history, current]);
  const trend = useMemo(() => (current ? null : recentTrend(profile, history)), [profile, history, current]);

  if (current && !score.earned) return null;
  return (
    <section
      data-promoted={!!current && score.promoted}
      className="journey"
      style={color(score.rank)}
      aria-label="Rang général"
    >
      <div className="rank-line">
        <Crest rank={score.rank} />
        <div>
          <small>{current && score.promoted ? 'Nouveau rang général' : 'Rang général'}</small>
          <b>{score.label}</b>
        </div>
        <div className="journey-score">
          <b>{current ? `+${score.earned}` : score.total} XP</b>
          <small>{score.remaining ? `${score.remaining} XP restants` : 'Rang maximal'}</small>
        </div>
      </div>
      <div className="rank-meter">
        <i style={{ transform: `scaleX(${score.progress})` }} />
      </div>
      {current ? (
        <p>
          {score.earned === 125
            ? '100 XP de séance et 25 XP pour toutes les séries de travail.'
            : '100 XP pour ta séance.'}
        </p>
      ) : (
        <>
          <details>
            <summary>Comment gagner des XP ?</summary>
            <p>
              100 XP par séance terminée avec au moins une série de travail, plus 25 XP pour toutes les séries de
              travail. Un palier tous les 250 XP, quelle que soit la charge.
            </p>
          </details>
          {trend && trend.weeks.some((w) => w.count) && (
            <details>
              <summary>
                Les 28 derniers jours
                <span>
                  {trend.stable.length
                    ? trend.stable.length + (trend.stable.length === 1 ? ' mouvement stable' : ' mouvements stables')
                    : 'Par semaine'}
                </span>
              </summary>
              <p>Séances terminées par période de sept jours</p>
              <ol className="journey-weeks">
                {trend.weeks.map((w) => (
                  <li key={w.start.getTime()}>
                    <strong>{w.count}</strong>
                    <i style={{ transform: `scaleX(${w.count / Math.max(1, ...trend.weeks.map((t) => t.count))})` }} />
                    <small>Du {w.start.toLocaleDateString('fr-FR', { month: '2-digit', day: '2-digit' })}</small>
                  </li>
                ))}
              </ol>
              {trend.stable.length > 0 && (
                <>
                  <p>
                    Même meilleure charge et même nombre de répétitions sur les trois derniers passages. Consulte la
                    fiche du mouvement pour comparer tes séries.
                  </p>
                  <ul>
                    {trend.stable.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </>
              )}
            </details>
          )}
        </>
      )}
    </section>
  );
}

interface Props {
  profile: ProfileId;
  history: readonly WorkoutSession[];
  current?: WorkoutSession;
  preview?: { id: string; kg: number };
}

export default function LoadRanksPanel({ profile, history, current, preview }: Props) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState('');
  const entries = useMemo(() => loadRanks(profile, history, current), [profile, history, current]);
  const earned = entries.filter((entry) => entry.rank >= 0);
  const featured = earned.reduce<LoadRank | undefined>((top, e) => (!top || e.rank > top.rank ? e : top), undefined);

  if (preview) {
    const entry = entries.find((e) => e.id === preview.id);
    if (!entry || !Number.isFinite(preview.kg) || preview.kg <= 0 || preview.kg > 600) return null;
    const rank = rankFor(preview.kg, entry.thresholds);
    const reference = Math.max(rank, entry.rank);
    const next = entry.thresholds[reference];
    return (
      <div className="rank-line rank-preview" style={color(rank)}>
        <Crest rank={rank} key={rank} />
        <div>
          <small>À {weight(preview.kg)}</small>
          <b>{metals[rank]}</b>
        </div>
        <div>
          {entry.rank >= 0 && <small>Acquis · {metals[entry.rank]}</small>}
          <span>{next ? `${metals[reference + 1]} à ${weight(next)}` : 'Rang maximal'}</span>
        </div>
      </div>
    );
  }

  if (current) {
    const promotions = earned.filter((e) => e.promoted);
    return (
      <>
        <Journey profile={profile} history={history} current={current} />
        {promotions.length > 0 && (
          <section className="rank-promotions">
            <h2>{promotions.length === 1 ? 'Nouveau rang' : 'Nouveaux rangs'}</h2>
            {promotions.map((e) => (
              <div key={e.id} className="rank-line" style={color(e.rank)}>
                <Crest rank={e.rank} />
                <div>
                  <small>{e.name}</small>
                  <b>{metals[e.rank]}</b>
                </div>
                <strong>{weight(e.best)}</strong>
              </div>
            ))}
          </section>
        )}
      </>
    );
  }

  return (
    <>
      <Journey profile={profile} history={history} />
      <button
        className="rank-line rank-open"
        type="button"
        onClick={() => {
          setExpanded(featured?.id ?? entries[0].id);
          setOpen(true);
        }}
        style={color(featured?.rank ?? 3)}
      >
        <Crest rank={featured?.rank ?? 3} />
        <div>
          <b>Rangs par exercice</b>
          <small>
            {earned.length
              ? `${earned.length} sur ${entries.length} classés · Meilleur rang ${metals[featured!.rank]}`
              : 'Découvre tes paliers de Fer à Diamant'}
          </small>
        </div>
        <ChevronRight size={18} />
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="rank-sheet">
          <SheetHeader>
            <p className="eyebrow">{profile === 'laura' ? 'Laura · Barème féminin' : 'Ottman · Barème masculin'}</p>
            <SheetTitle>Rangs par exercice</SheetTitle>
            <SheetDescription>
              Ta meilleure charge validée par mouvement, hors échauffements et variantes. Ces paliers de jeu sont
              propres à ton programme. Ils ne prescrivent aucune charge.
            </SheetDescription>
          </SheetHeader>
          {entries.map((e) => (
            <div key={e.id} className="rank-row">
              <button
                type="button"
                className="rank-line"
                style={color(e.rank)}
                aria-expanded={expanded === e.id}
                onClick={() => setExpanded(e.id === expanded ? '' : e.id)}
              >
                <Crest rank={e.rank} />
                <div>
                  <strong>{e.name}</strong>
                  <span>{metals[e.rank] ?? 'Non classé'}</span>
                </div>
                <strong>{e.best ? weight(e.best) : '—'}</strong>
                <ChevronRight size={16} />
              </button>
              {expanded === e.id && <Details entry={e} />}
            </div>
          ))}
        </SheetContent>
      </Sheet>
    </>
  );
}

import type { PointerEvent as ReactPointerEvent } from 'react';
import { useId, useMemo, useRef, useState } from 'react';
import { exerciseLabel } from '../../domain/labels';
import type { WeeklyMeasurement } from '../../domain/measurements';
import { getProgram, PROGRAM_WEEKS } from '../../domain/programs';
import type { ProfileId, WorkoutSession } from '../../domain/types';
import { playStepTick } from '../../workout/alerts';
import { type AdaptiveAdvice, getAdaptiveAdvice } from '../../workout/coaching';
import { nextTargetWeek } from '../../workout/followup';
import { muscleVolume, zoneIntensities } from '../../workout/muscleVolume';
import {
  addDays,
  formatLoadKg,
  formatMinutes,
  formatSignedInt,
  formatSignedKg,
  formatSignedPercent,
  formatVolume,
  historyTotals,
  personalRecords,
  sessionTimestamp,
  type TrendPoint,
  volumeTrendPoints,
  weeklyComparison,
} from '../../workout/summary';
import { LoadRanks } from '../LoadRanks';
import { ArrowRight, Bolt, ChartLine, ChevronRight, TrendDown, TrendUp, Warning } from '../ui/Icons';
import { type MuscleId, MuscleMap } from '../ui/MuscleMap';
import { type ProgressScreen, ProgressTabs, SegmentedControl, type SegmentedOption } from '../ui/SegmentedControl';
import { useListeAnimee } from '../ui/useListeAnimee';
import { usePhoneLayout } from '../ui/usePhoneLayout';
import { profileLabels } from './HomeScreen';

type Period = '7' | '30' | 'cycle';
const TREND_PERIODS: readonly SegmentedOption<Period>[] = [
  { value: '7', label: '7 jours' },
  { value: '30', label: '30 jours' },
  { value: 'cycle', label: `${PROGRAM_WEEKS} sem.` },
];

const DUO_OPTIONS: readonly SegmentedOption<ProfileId>[] = [
  { value: 'ottman', label: profileLabels.ottman },
  { value: 'laura', label: profileLabels.laura },
];

// ai-design-check-ignore-next-line locale-number-format -- coordonnée SVG
const px = (valeur: number) => valeur.toFixed(1);

/** Courbe de Bézier cubique lissée (Catmull-Rom) passant par tous les points. */
function buildSmoothPath(coords: readonly { x: number; y: number }[], clampMaxY: number): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${px(coords[0].x)} ${px(coords[0].y)}`;
  let d = `M ${px(coords[0].x)} ${px(coords[0].y)}`;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.min(clampMaxY, Math.max(8, p1.y + (p2.y - p0.y) / 6));
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.min(clampMaxY, Math.max(8, p2.y - (p3.y - p1.y) / 6));
    d += ` C ${px(cp1x)} ${px(cp1y)}, ${px(cp2x)} ${px(cp2y)}, ${px(p2.x)} ${px(p2.y)}`;
  }
  return d;
}

/* ------------------------------------------------------------------ graphe -- */

function VolumeTrendChart({ points, dataKey }: { points: TrendPoint[]; dataKey: 'volume' | 'sets' }) {
  const phone = usePhoneLayout();
  const gradId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const lastHapticRef = useRef<number | null>(null);

  const width = 640;
  const height = 200;
  const padding = { top: 20, right: 16, bottom: 30, left: 16 };
  const baselineY = height - padding.bottom;
  const max = Math.max(1, ...points.map((point) => point[dataKey]));
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const coords = points.map((point, index) => ({
    ...point,
    x: padding.left + (points.length === 1 ? innerWidth / 2 : (index / (points.length - 1)) * innerWidth),
    y: padding.top + innerHeight - (point[dataKey] / max) * innerHeight,
  }));

  const line = buildSmoothPath(coords, baselineY);
  const area =
    coords.length > 0
      ? `${line} L ${px(coords[coords.length - 1].x)} ${baselineY} L ${px(coords[0].x)} ${baselineY} Z`
      : '';

  const shownIndex = activeIndex ?? coords.length - 1;
  const activePoint = coords[shownIndex];
  const prevPoint = shownIndex > 0 ? coords[shownIndex - 1] : null;
  const stepDeltaPct =
    activePoint && prevPoint && prevPoint[dataKey] > 0
      ? Math.round(((activePoint[dataKey] - prevPoint[dataKey]) / prevPoint[dataKey]) * 100)
      : null;

  const snapFromClientX = (clientX: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || coords.length === 0) return;
    const relX = ((clientX - rect.left) / rect.width) * width;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i += 1) {
      const dist = Math.abs(coords[i].x - relX);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    if (best !== lastHapticRef.current) {
      lastHapticRef.current = best;
      playStepTick();
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate?.(10);
        } catch {
          /* ignorer */
        }
      }
    }
    setActiveIndex(best);
  };

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    snapFromClientX(event.clientX);
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.buttons === 0 && event.pointerType === 'mouse' && activeIndex === null) return;
    snapFromClientX(event.clientX);
  };

  const endScrub = () => {
    lastHapticRef.current = null;
    setActiveIndex(null);
  };

  return (
    <div className="trend-chart-wrap">
      {activePoint && (
        <div className={`trend-readout${activeIndex !== null ? ' scrubbing' : ''}`} aria-live="polite">
          <span className="trend-readout-date">
            {activeIndex !== null ? `Séance du ${activePoint.label}` : `Dernière séance (${activePoint.label})`}
          </span>
          <strong className="trend-readout-value">
            {dataKey === 'volume' ? `${formatVolume(activePoint.volume)} kg·rép.` : `${activePoint.sets} séries`}
          </strong>
          {stepDeltaPct !== null && (
            <span className={`trend-readout-delta${stepDeltaPct > 0 ? ' up' : stepDeltaPct < 0 ? ' down' : ''}`}>
              {stepDeltaPct > 0 ? `+${stepDeltaPct}` : stepDeltaPct}%
            </span>
          )}
        </div>
      )}
      <svg
        ref={svgRef}
        className="progress-chart scrubbable"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Évolution des ${
          dataKey === 'volume' ? 'volumes' : 'séries validées'
        } sur les ${points.length} dernières séances, du plus ancien au plus récent`}
        preserveAspectRatio="none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endScrub}
        onPointerCancel={endScrub}
        onPointerLeave={endScrub}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line
          x1={padding.left}
          y1={baselineY}
          x2={width - padding.right}
          y2={baselineY}
          stroke="rgba(255,255,255,.12)"
          strokeWidth="1"
        />
        <path d={area} fill={`url(#${gradId})`} />
        <path
          className="trend-line-draw"
          d={line}
          fill="none"
          style={{ stroke: 'var(--accent)' }}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={100}
        />
        {activePoint && activeIndex !== null && (
          <line
            className="trend-scrub-guide"
            x1={activePoint.x}
            y1={padding.top - 6}
            x2={activePoint.x}
            y2={baselineY}
          />
        )}
        {coords.map((point, index) => {
          const isFocused = index === shownIndex;
          return (
            <g key={point.sessionId}>
              {isFocused && (
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={activeIndex !== null ? '9' : '7'}
                  style={{ fill: 'rgb(var(--accent-rgb) / 0.22)' }}
                />
              )}
              <circle
                cx={point.x}
                cy={point.y}
                r={isFocused ? '4.5' : '3'}
                fill="#0B0F0E"
                style={{ stroke: 'var(--accent)' }}
                strokeWidth="2.5"
              />
              {(!phone ||
                points.length <= 6 ||
                index === points.length - 1 ||
                (index % Math.ceil((points.length - 1) / 5) === 0 && index < points.length - 2)) && (
                <text
                  x={point.x}
                  y={height - 8}
                  textAnchor="middle"
                  fill={isFocused ? '#f5f5f7' : '#78877E'}
                  fontSize="12"
                >
                  {point.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <p className="trend-scrub-hint">Glisse le doigt sur la courbe pour explorer chaque séance</p>
    </div>
  );
}

/* --------------------------------------------------------------- coaching -- */

function AdaptiveAdviceCard({ advice }: { advice: AdaptiveAdvice }) {
  const label =
    advice.recommendation === 'increase' ? 'PROGRESSER' : advice.recommendation === 'reduce' ? 'RÉDUIRE' : 'MAINTENIR';
  return (
    <div className={`adaptive-advice ${advice.safety ? 'safety' : ''}`}>
      <div>
        <p className="eyebrow">COACHING APRÈS SÉANCE · {label}</p>
        <h2>{advice.title}</h2>
        <p>{advice.message}</p>
      </div>
      <span className="adaptive-icon" aria-hidden="true">
        {advice.safety ? (
          <Warning size={22} />
        ) : advice.recommendation === 'increase' ? (
          <TrendUp size={22} />
        ) : advice.recommendation === 'reduce' ? (
          <TrendDown size={22} />
        ) : (
          <ArrowRight size={22} />
        )}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ écran -- */

interface ProgressionScreenProps {
  history: WorkoutSession[];
  profile: ProfileId;
  /** Points hebdomadaires : alimentent la carte du point du samedi. */
  measurements: readonly WeeklyMeasurement[];
  /** Bascule entre les trois vues sœurs de l'onglet Progrès. */
  onNavigate: (screen: ProgressScreen) => void;
  onOpenFollowup: () => void;
  /** Ouvre la fiche d'un mouvement depuis les records. */
  onOpenExercise: (exerciseId: string) => void;
  /** Ouvre la revue imprimable des huit dernières semaines. */
  onOpenBlock: () => void;
  onSwitchDuoProfile?: (profile: ProfileId) => void;
}

export function ProgressionScreen({
  history,
  profile,
  measurements,
  onNavigate,
  onOpenFollowup,
  onOpenExercise,
  onOpenBlock,
  onSwitchDuoProfile,
}: ProgressionScreenProps) {
  const phone = usePhoneLayout();
  const [period, setPeriod] = useState<Period>('cycle');
  const points = useMemo(() => {
    if (!phone) return volumeTrendPoints(history, 8);
    const now = new Date();
    const days = period === 'cycle' ? PROGRAM_WEEKS * 7 : Number(period);
    const start = addDays(now, 1 - days).setHours(0, 0, 0, 0);
    return volumeTrendPoints(
      history.filter((item) => {
        const at = sessionTimestamp(item);
        return at >= start && at <= now.getTime();
      }),
      history.length,
    );
  }, [history, period, phone]);

  const listeAnimee = useListeAnimee();
  const listeZones = useListeAnimee();
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleId | null>(null);

  const view = useMemo(() => {
    const now = new Date();
    const completed = history.filter((item) => item.completedAt);
    const program = getProgram(profile);
    const exerciseNames = new Map(
      program.days.flatMap((item) => item.exercises).map((exercise) => [exercise.id, exercise.name]),
    );
    const zones = muscleVolume(history, addDays(now, -7), now);
    return {
      completed,
      totals: historyTotals(history),
      week: weeklyComparison(history, now),
      records: personalRecords(history, 5).map((record) => ({
        ...record,
        name: exerciseLabel(record.exerciseId, exerciseNames.get(record.exerciseId)),
      })),
      advice: getAdaptiveAdvice(completed),
      zonesMuscles: zones,
      intensitesMuscles: zoneIntensities(zones),
    };
  }, [history, profile]);

  const { week, totals } = view;
  const hasVolume = points.some((point) => point.volume > 0);
  const volumeTrendClass =
    week.volumeDeltaPct === null ? '' : week.volumeDeltaPct > 0 ? 'up' : week.volumeDeltaPct < 0 ? 'down' : '';

  const pointTarget = nextTargetWeek(measurements);
  const dernierPoint = [...measurements]
    .sort((a, b) => (a.cycle === b.cycle ? a.week - b.week : a.cycle - b.cycle))
    .at(-1);
  const pointAJour = Boolean(
    dernierPoint && dernierPoint.cycle === pointTarget.cycle && dernierPoint.week === pointTarget.week,
  );
  const selectedZone = selectedMuscle ? view.zonesMuscles.find((z) => z.id === selectedMuscle) : undefined;

  return (
    <section className={`content progression-content progression-profile-${profile}`}>
      <header className="large-title">
        <h1>Progrès</h1>
        <p className="sr-only">Données de {profileLabels[profile]}</p>
      </header>
      <ProgressTabs current="progression" onNavigate={onNavigate} />
      {onSwitchDuoProfile && (
        <SegmentedControl
          className="progression-duo-switcher"
          label="Profil affiché"
          options={DUO_OPTIONS}
          value={profile}
          onChange={(cible) => {
            if (cible !== profile) onSwitchDuoProfile(cible);
          }}
        />
      )}

      <button type="button" className="followup-cta" onClick={onOpenFollowup}>
        <span className="followup-cta-icon">
          <TrendUp size={18} />
        </span>
        <span className="followup-cta-text">
          <strong>
            {pointAJour
              ? `Semaine ${pointTarget.week} déjà renseignée`
              : `Point du samedi — semaine ${pointTarget.week}`}
          </strong>
          <small>
            {dernierPoint
              ? `Dernier relevé : ${
                  typeof dernierPoint.weightKg === 'number'
                    ? `${formatLoadKg(dernierPoint.weightKg)} kg`
                    : 'poids non renseigné'
                }${typeof dernierPoint.waistCm === 'number' ? ` · taille ${formatLoadKg(dernierPoint.waistCm)} cm` : ''}`
              : 'Mensurations et poids, une fois par semaine'}
          </small>
        </span>
        <ChevronRight size={18} />
      </button>

      <LoadRanks key={profile} profile={profile} history={history} />
      {view.completed.length === 0 ? (
        <div className="empty-state">
          <ChartLine size={34} />
          <h2>Aucune séance terminée</h2>
          <p>Termine une première séance pour voir apparaître tes repères et ta tendance de volume.</p>
          <p className="muted-copy">Lance une séance depuis l’onglet Aujourd’hui.</p>
        </div>
      ) : (
        <>
          <div className="metric-strip">
            <div className="metric-cell">
              <span>Cette semaine</span>
              <strong>{week.current.sessions}</strong>
              <small>séance{week.current.sessions > 1 ? 's' : ''}</small>
            </div>
            <div className="metric-cell accent">
              <span>Volume total</span>
              <strong>{formatVolume(totals.volumeKg)}</strong>
              <small>kg·rép.</small>
            </div>
            <div className="metric-cell">
              <span>Meilleure charge</span>
              <strong>{totals.bestLoadKg > 0 ? formatLoadKg(totals.bestLoadKg) : '—'}</strong>
              <small>{totals.bestLoadKg > 0 ? 'kg' : 'à renseigner'}</small>
            </div>
            <div className="metric-cell">
              <span>Temps actif</span>
              <strong>{formatMinutes(totals.activeSeconds)}</strong>
              <small>temps sous tension</small>
            </div>
          </div>

          <div className="comparison-card">
            <div className="card-heading">
              <div>
                <p className="eyebrow">Semaine en cours vs précédente</p>
                <h2>Comparaison</h2>
              </div>
              <span className={`trend-chip ${volumeTrendClass}`}>
                {week.volumeDeltaPct === null ? (
                  'Première semaine'
                ) : (
                  <>
                    {week.volumeDeltaPct > 0 ? (
                      <TrendUp size={14} />
                    ) : week.volumeDeltaPct < 0 ? (
                      <TrendDown size={14} />
                    ) : (
                      <ArrowRight size={14} />
                    )}
                    {formatSignedPercent(week.volumeDeltaPct)}
                  </>
                )}
              </span>
            </div>
            <div className="comparison-grid">
              <div className="comparison-item">
                <span>Volume</span>
                <strong>
                  {week.previous.volumeKg > 0
                    ? `${formatSignedKg(week.volumeDeltaKg)} kg·rép.`
                    : `${formatVolume(week.current.volumeKg)} kg·rép.`}
                </strong>
                <small>
                  {week.previous.volumeKg > 0
                    ? `${formatVolume(week.current.volumeKg)} cette semaine vs ${formatVolume(
                        week.previous.volumeKg,
                      )} la semaine dernière`
                    : 'Rien à comparer pour l’instant'}
                </small>
              </div>
              <div className="comparison-item">
                <span>Séances</span>
                <strong>
                  {week.previous.sessions > 0 ? formatSignedInt(week.sessionsDelta) : week.current.sessions}
                </strong>
                <small>
                  {week.previous.sessions > 0
                    ? `${week.current.sessions} cette semaine vs ${week.previous.sessions} la semaine dernière`
                    : 'Rien à comparer pour l’instant'}
                </small>
              </div>
            </div>
          </div>

          {view.advice && <AdaptiveAdviceCard advice={view.advice} />}

          <div className="progression-card">
            <div className="card-heading">
              <div>
                <p className="eyebrow">Tendance</p>
                <h2>{hasVolume ? 'Volume par séance' : 'Séries validées par séance'}</h2>
              </div>
              <span>{hasVolume ? 'kg·rép.' : 'séries'}</span>
            </div>
            {phone && (
              <SegmentedControl<Period>
                className="trend-period"
                label="Période de la tendance"
                options={TREND_PERIODS}
                value={period}
                onChange={setPeriod}
              />
            )}
            {phone && !points.length && <p role="status">Aucune séance terminée sur cette période.</p>}
            {points.length > 0 && (
              <>
                {!hasVolume && (
                  <p className="muted-copy">
                    Aucune charge renseignée pour l’instant : la tendance affiche les séries validées par séance.
                  </p>
                )}
                <VolumeTrendChart
                  key={`${profile}-${period}`}
                  points={points}
                  dataKey={hasVolume ? 'volume' : 'sets'}
                />
                {phone && (
                  <details className="trend-values">
                    <summary>Valeurs par séance ({points.length})</summary>
                    <ul>
                      {points.map((point) => (
                        <li key={point.sessionId}>
                          <strong>{point.label}</strong>
                          {hasVolume && <span>{formatVolume(point.volume)} kg·rép.</span>}
                          <span>
                            {point.sets} {point.sets === 1 ? 'série' : 'séries'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            )}
          </div>

          <div className="progression-card">
            <div className="card-heading">
              <div>
                <p className="eyebrow">Records</p>
                <h2>Meilleure charge par mouvement</h2>
              </div>
              <span>
                {view.records.length} mouvement{view.records.length > 1 ? 's' : ''}
              </span>
            </div>
            {view.records.length === 0 ? (
              <p className="muted-copy">Renseigne une charge réelle pendant tes séries pour créer tes records.</p>
            ) : (
              <div className="records-list" ref={listeAnimee}>
                {view.records.map((record, index) => (
                  <button
                    type="button"
                    className="record-row record-row-action"
                    key={record.exerciseId}
                    onClick={() => onOpenExercise(record.exerciseId)}
                  >
                    <span className="record-rank">{index + 1}</span>
                    <span className="record-main">
                      <strong>
                        <span className="sr-only">Voir la fiche de</span> {record.name}
                      </strong>
                      <small>
                        {record.loadKg > 0
                          ? `${formatLoadKg(record.loadKg)} kg × ${record.repetitions} rép.`
                          : `${record.repetitions} s tenues`}
                      </small>
                    </span>
                    <span className="record-value">
                      {record.loadKg > 0 ? `${formatLoadKg(record.loadKg)} kg` : '—'}
                    </span>
                    <ChevronRight size={16} className="record-chevron" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="progression-card">
            <div className="card-heading">
              <div>
                <p className="eyebrow">Volume par zone</p>
                <h2>Sept derniers jours</h2>
              </div>
              <span>
                {view.zonesMuscles.length} zone{view.zonesMuscles.length > 1 ? 's' : ''}
              </span>
            </div>
            {view.zonesMuscles.length === 0 ? (
              <p className="muted-copy">Renseigne une charge réelle pendant tes séries pour voir où part le volume.</p>
            ) : (
              <div className="muscle-volume-body">
                <MuscleMap
                  intensite={view.intensitesMuscles}
                  titre="Répartition musculaire"
                  selectedMuscle={selectedMuscle}
                  onSelectMuscle={setSelectedMuscle}
                />
                {selectedZone && (
                  <div className="muscle-detail-pill" role="status">
                    <strong>{selectedZone.label}</strong>
                    <span>
                      {selectedZone.sets} série{selectedZone.sets > 1 ? 's' : ''} ·{' '}
                      {formatVolume(selectedZone.volumeKg)} kg·rép.
                    </span>
                  </div>
                )}
                <div className="records-list" ref={listeZones}>
                  {view.zonesMuscles.slice(0, 5).map((zone, index) => (
                    <button
                      type="button"
                      className={`record-row record-row-action${selectedMuscle === zone.id ? ' on' : ''}`}
                      key={zone.id}
                      onClick={() => setSelectedMuscle(selectedMuscle === zone.id ? null : zone.id)}
                    >
                      <span className="record-rank">{index + 1}</span>
                      <span className="record-main">
                        <strong>{zone.label}</strong>
                        <small>
                          {zone.sets} série{zone.sets > 1 ? 's' : ''} sur la zone
                        </small>
                      </span>
                      <span className="record-value">{formatVolume(zone.volumeKg)} kg·rép.</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button type="button" className="followup-cta block-review-cta" onClick={onOpenBlock}>
            <span className="followup-cta-icon">
              <ChartLine size={18} />
            </span>
            <span className="followup-cta-text">
              <strong>Revue des 8 dernières semaines</strong>
              <small>Volume par zone, meilleures charges et progression — document imprimable</small>
            </span>
            <ChevronRight size={18} />
          </button>

          <div className="coach-note">
            <div className="coach-symbol">
              <Bolt size={20} />
            </div>
            <div>
              <strong>Comment lire ces chiffres</strong>
              <p>
                Le volume (charge × répétitions) mesure le travail total. Une meilleure charge sur le même mouvement
                signale une progression réelle, même si la séance paraît plus courte.
              </p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

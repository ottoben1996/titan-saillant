import type { PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { exerciseLabel } from '../../domain/labels';
import { getProgram } from '../../domain/programs';
import type { LoadConsigne, WorkoutSession } from '../../domain/types';
import { openView } from '../../performance/phone';
import { playCelebrationArpeggio, playStepTick } from '../../workout/alerts';
import { journey } from '../../workout/journey';
import { loadRanks, metals } from '../../workout/loadRanks';
import { collectSessionMuscles, detectSessionPRs, shareSessionCard } from '../../workout/shareCard';
import {
  beatenRecords,
  formatLoadKg,
  formatMinutes,
  formatSignedInt,
  formatSignedKg,
  previousSessionFor,
  sessionBestLoadKg,
  sessionVolume,
  summarizeSession,
  totalsForWeek,
  workoutDayLabel,
} from '../../workout/summary';
import { LoadRanks } from '../LoadRanks';
import { SetCorrectionTimeline } from '../SetCorrectionTimeline';
import { ArrowRight, Bolt, Check, Clock, Share, Trophy } from '../ui/Icons';
import { NombreAnime } from '../ui/NombreAnime';

interface CompletionFeedbackProps {
  session: WorkoutSession;
  profileId?: import('../../domain/types').ProfileId;
  /** L'historique des séances terminées : référence des écarts, des records et de l'anneau. */
  history?: readonly WorkoutSession[];
  onSessionChange?: (session: WorkoutSession) => void;
  onFinish: (
    feedback?: Pick<
      WorkoutSession,
      'perceivedExertion' | 'energy' | 'pain' | 'painLocation' | 'loadConsigne' | 'notes'
    >,
  ) => Promise<void> | void;
}

const formes: readonly { label: string; energy: number }[] = Object.freeze([
  { label: "Mieux que d'habitude", energy: 5 },
  { label: "Comme d'habitude", energy: 3 },
  { label: 'Moins bien', energy: 1 },
]);

const douleurs: readonly string[] = Object.freeze(['Aucune', 'Gêne légère', 'Douleur']);

const consignes: readonly { label: string; value: LoadConsigne }[] = Object.freeze([
  { label: 'Charger plus', value: 'increase' },
  { label: 'Même charge', value: 'same' },
  { label: 'Alléger', value: 'decrease' },
]);

const RPE_VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

function rpeTone(value: number): 'doux' | 'modere' | 'fort' {
  if (value <= 5) return 'doux';
  if (value <= 8) return 'modere';
  return 'fort';
}

export function CompletionFeedback({
  session,
  profileId,
  history = [],
  onSessionChange,
  onFinish,
}: CompletionFeedbackProps) {
  const [rpe, setRpe] = useState(() => session.perceivedExertion?.toString() ?? '');
  const [scrubbingRpe, setScrubbingRpe] = useState<number | null>(null);
  const [energy, setEnergy] = useState(() => session.energy ?? 0);
  const [pain, setPain] = useState(() => session.pain ?? 'Aucune');
  const [painLocation, setPainLocation] = useState(() => session.painLocation ?? '');
  const [loadConsigne, setLoadConsigne] = useState<LoadConsigne | ''>(() => session.loadConsigne ?? '');
  const [notes, setNotes] = useState(() => session.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [shareStatus, setShareStatus] = useState('');

  const scaleRef = useRef<HTMLDivElement | null>(null);
  const draggedRpeRef = useRef(false);
  const lastScrubValueRef = useRef<number | null>(null);

  const program = useMemo(() => (profileId ? getProgram(profileId) : undefined), [profileId]);
  const exercises = useMemo(
    () => program?.days.find((item) => item.id === session.dayId)?.exercises ?? [],
    [program, session.dayId],
  );
  const noms = useMemo(() => new Map(exercises.map((item) => [item.id, item.name])), [exercises]);

  const summary = useMemo(() => summarizeSession(session), [session]);
  const comparaison = useMemo(() => {
    const precedente = previousSessionFor(history, session);
    if (!precedente) return null;
    return {
      volume: sessionVolume(session) - sessionVolume(precedente),
      charge: sessionBestLoadKg(session) - sessionBestLoadKg(precedente),
    };
  }, [history, session]);

  const records = useMemo(() => beatenRecords(session, history), [history, session]);
  const prs = useMemo(() => detectSessionPRs(session, history, noms), [session, history, noms]);
  const muscles = useMemo(() => collectSessionMuscles(session), [session]);

  const weekSessionsCount = useMemo(() => {
    const alreadyInHistory = history.some((item) => item.id === session.id && item.completedAt);
    const base = totalsForWeek(history, new Date()).sessions;
    return Math.min(4, alreadyInHistory ? base : base + 1);
  }, [history, session.id]);

  useEffect(() => {
    playCelebrationArpeggio(records.length > 0 || prs.length > 0);
  }, [records.length, prs.length]);

  const pickRpeFromPoint = (clientX: number, clientY: number): number | null => {
    const container = scaleRef.current;
    if (!container) return null;
    const buttons = container.querySelectorAll<HTMLButtonElement>('[data-rpe]');
    for (const btn of buttons) {
      const rect = btn.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        const val = Number(btn.dataset.rpe);
        if (Number.isFinite(val)) return val;
      }
    }
    return null;
  };

  const onScalePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    draggedRpeRef.current = false;
    lastScrubValueRef.current = null;
  };

  const onScalePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.buttons === 0 && event.pointerType === 'mouse') return;
    const hit = pickRpeFromPoint(event.clientX, event.clientY);
    if (hit === null) return;
    if (lastScrubValueRef.current !== null && lastScrubValueRef.current !== hit) {
      draggedRpeRef.current = true;
    }
    if (lastScrubValueRef.current !== hit) {
      lastScrubValueRef.current = hit;
      setScrubbingRpe(hit);
      setRpe(String(hit));
      playStepTick();
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate?.(12);
        } catch {
          /* ignorer */
        }
      }
    }
  };

  const endScaleScrub = () => {
    setScrubbingRpe(null);
    lastScrubValueRef.current = null;
  };

  const handleShare = async () => {
    const score = journey(session.profileId, history, session);
    const promotions = loadRanks(session.profileId, history, session)
      .filter((e) => e.promoted)
      .map((e) => `${e.name} · ${metals[e.rank]}`);
    const result = await shareSessionCard({ session, profileId, summary, prs, muscles, score, promotions });
    if (result === 'shared') setShareStatus('Carte partagée.');
    else if (result === 'downloaded') setShareStatus('Carte enregistrée en image PNG.');
    else setShareStatus('Partage indisponible sur cet appareil.');
    window.setTimeout(() => setShareStatus(''), 3500);
  };

  const submit = async (skip = false) => {
    if (saving) return;
    setSaving(true);
    try {
      await onFinish(
        skip
          ? undefined
          : {
              perceivedExertion: rpe ? Number(rpe) : undefined,
              energy: energy > 0 ? energy : undefined,
              pain: pain || undefined,
              painLocation: pain !== 'Aucune' ? painLocation.trim() || undefined : undefined,
              loadConsigne: loadConsigne || undefined,
              notes: notes.trim() || undefined,
            },
      );
    } finally {
      setSaving(false);
    }
  };

  const rpeNumber = rpe ? Number(rpe) : 0;
  const ringRadius = 19;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringSegLen = ringCirc / 4 - 6;

  return (
    <section className="content completion-screen">
      <div className="completion-head completion-reveal" style={{ '--reveal-order': 0 } as React.CSSProperties}>
        <div className="completion-icon" aria-hidden="true">
          <Check size={30} weight="bold" className="check-trace" />
        </div>
        <div className="completion-head-copy">
          <p className="eyebrow">Séance terminée</p>
          <h1>Bilan de {workoutDayLabel(summary.dayId, program)}</h1>
        </div>
        <span
          className="completion-week-ring"
          role="img"
          aria-label={`${weekSessionsCount} séance${weekSessionsCount > 1 ? 's' : ''} sur 4 cette semaine`}
        >
          <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
            {['s1', 's2', 's3', 's4'].map((segId, idx) => (
              <circle
                key={segId}
                cx="24"
                cy="24"
                r={ringRadius}
                className={`week-ring-seg ${idx < weekSessionsCount ? 'done' : 'upcoming'}`}
                strokeDasharray={`${ringSegLen} ${ringCirc - ringSegLen}`}
                strokeDashoffset={-(idx * (ringCirc / 4)) - 3}
              />
            ))}
          </svg>
          <b aria-hidden="true">{weekSessionsCount}/4</b>
        </span>
      </div>

      <button type="button" className="six-replay" onClick={() => openView('film')}>
        <span aria-hidden="true">▶</span> Revoir ma séance
      </button>
      <LoadRanks profile={session.profileId} current={session} history={history} />
      {/* Records personnels battus pendant cette séance */}
      {records.length > 0 && (
        <aside
          className="pr-celebration-card completion-reveal"
          style={{ '--reveal-order': 1 } as React.CSSProperties}
          aria-label="Nouveaux records personnels"
        >
          <div className="pr-celebration-head">
            <span className="pr-trophy-badge" aria-hidden="true">
              <Trophy size={18} />
            </span>
            <div>
              <p className="eyebrow">
                {records.length > 1 ? `${records.length} records personnels` : 'Nouveau record personnel'}
              </p>
              <strong>Tu as dépassé tes meilleures charges</strong>
            </div>
          </div>
          {records.slice(0, 3).map((record) => (
            <p className="bilan-record" key={record.exerciseId}>
              <Bolt size={15} />
              <span>
                Record battu — {exerciseLabel(record.exerciseId, noms.get(record.exerciseId))}
                {'\u00a0'}: <b>{formatLoadKg(record.loadKg)} kg</b>{' '}
                <small>(avant {formatLoadKg(record.previousLoadKg)} kg)</small>
              </span>
            </p>
          ))}
        </aside>
      )}

      {/* 1. Le factuel : ce qui a réellement été accompli. */}
      <div className="bilan-grid completion-reveal" style={{ '--reveal-order': 2 } as React.CSSProperties}>
        <div className="bilan-cell">
          <span>
            <Clock size={14} /> Durée
          </span>
          <strong>{formatMinutes(summary.durationSeconds)}</strong>
        </div>
        <div className="bilan-cell">
          <span>Séries validées</span>
          <strong>
            <NombreAnime valeur={summary.sets} decimals={0} />
          </strong>
        </div>
        <div className="bilan-cell accent">
          <span>Volume</span>
          <strong>
            {summary.volumeKg > 0 ? (
              <NombreAnime valeur={summary.volumeKg} decimals={0} suffixe="kg·rép." />
            ) : (
              'PDC / cardio'
            )}
          </strong>
          {comparaison && summary.volumeKg > 0 && (
            <small className="bilan-delta">{formatSignedInt(comparaison.volume)} kg·rép. vs ta dernière fois</small>
          )}
        </div>
        <div className="bilan-cell">
          <span>Meilleure charge</span>
          <strong>
            {summary.bestLoadKg > 0 ? (
              <NombreAnime valeur={summary.bestLoadKg} decimals={1} minDecimals={0} suffixe="kg" />
            ) : (
              '—'
            )}
          </strong>
          {comparaison && summary.bestLoadKg > 0 && (
            <small className="bilan-delta">{formatSignedKg(comparaison.charge)} kg vs ta dernière fois</small>
          )}
        </div>
      </div>

      <p className="muted-copy">
        Séries et volume comptent l’échauffement et le retour au calme : c’est le travail réellement effectué, pas
        seulement les séries de travail.
      </p>
      {onSessionChange && (
        <SetCorrectionTimeline
          sets={session.loggedSets}
          exercises={exercises}
          onChange={(loggedSets) => onSessionChange({ ...session, loggedSets, updatedAt: new Date().toISOString() })}
        />
      )}
      <div className="feedback-card completion-reveal" style={{ '--reveal-order': 3 } as React.CSSProperties}>
        <div className="feedback-heading">
          <p className="eyebrow">Ton ressenti</p>
          <p className="muted-copy">
            Quatre réponses rapides. Elles partent dans ton bilan du samedi et ajustent la prochaine séance.
          </p>
        </div>

        <div className="quiz-question">
          <div className="quiz-label-row">
            <span className="quiz-label" id="quiz-rpe">
              Effort ressenti
            </span>
            {rpeNumber > 0 && (
              <span className={`quiz-rpe-pill ${rpeTone(rpeNumber)}${scrubbingRpe !== null ? ' active' : ''}`}>
                {rpeNumber}/10
              </span>
            )}
          </div>
          <div
            ref={scaleRef}
            className={`quiz-scale${scrubbingRpe !== null ? ' scrubbing' : ''}`}
            role="group"
            aria-labelledby="quiz-rpe"
            onPointerDown={onScalePointerDown}
            onPointerMove={onScalePointerMove}
            onPointerUp={endScaleScrub}
            onPointerCancel={endScaleScrub}
          >
            {RPE_VALUES.map((value) => {
              const selected = rpe === String(value);
              return (
                <button
                  key={value}
                  type="button"
                  data-rpe={value}
                  className={`quiz-chip ${rpeTone(value)}${selected ? ' on' : ''}${scrubbingRpe === value ? ' magnified' : ''}`}
                  aria-pressed={selected}
                  onClick={() => {
                    if (draggedRpeRef.current) {
                      draggedRpeRef.current = false;
                      return;
                    }
                    playStepTick();
                    setRpe(selected ? '' : String(value));
                  }}
                >
                  {value}
                </button>
              );
            })}
          </div>
          <small className="quiz-help">
            {rpe ? `${rpe}/10 · glisse ou touche pour ajuster` : '1 = très facile, 10 = effort maximal'}
          </small>
        </div>

        <div className="quiz-question">
          <span className="quiz-label" id="quiz-forme">
            Forme du jour
          </span>
          <div className="quiz-choices" role="group" aria-labelledby="quiz-forme">
            {formes.map((forme) => (
              <button
                key={forme.energy}
                type="button"
                className={`quiz-choice${energy === forme.energy ? ' on' : ''}`}
                aria-pressed={energy === forme.energy}
                onClick={() => setEnergy(energy === forme.energy ? 0 : forme.energy)}
              >
                {forme.label}
              </button>
            ))}
          </div>
        </div>

        <div className="quiz-question">
          <span className="quiz-label" id="quiz-gene">
            Gêne ou douleur
          </span>
          <div className="quiz-choices" role="group" aria-labelledby="quiz-gene">
            {douleurs.map((option) => (
              <button
                key={option}
                type="button"
                className={`quiz-choice${pain === option ? ' on' : ''}`}
                aria-pressed={pain === option}
                onClick={() => setPain(option)}
              >
                {option}
              </button>
            ))}
          </div>
          {pain !== 'Aucune' && (
            <input
              className="quiz-input"
              value={painLocation}
              onChange={(event) => setPainLocation(event.target.value)}
              placeholder="Où ? Ex. épaule droite, genou gauche…"
              aria-label="Où se situe la gêne"
            />
          )}
        </div>

        <div className="quiz-question">
          <span className="quiz-label" id="quiz-consigne">
            Prochaine fois
          </span>
          <div className="quiz-choices" role="group" aria-labelledby="quiz-consigne">
            {consignes.map((consigne) => (
              <button
                key={consigne.value}
                type="button"
                className={`quiz-choice${loadConsigne === consigne.value ? ' on' : ''}`}
                aria-pressed={loadConsigne === consigne.value}
                onClick={() => setLoadConsigne(loadConsigne === consigne.value ? '' : consigne.value)}
              >
                {consigne.label}
              </button>
            ))}
          </div>
        </div>

        <label className="quiz-notes">
          <span>Note personnelle (facultatif)</span>
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Ex. bonne forme, machine occupée…"
            rows={2}
          />
        </label>
      </div>

      {/* 3. L'appel à l'action final. */}
      <div className="bilan-actions completion-reveal" style={{ '--reveal-order': 4 } as React.CSSProperties}>
        <button className="primary-button full" onClick={() => void submit()} disabled={saving} type="button">
          {saving ? 'Enregistrement…' : 'Enregistrer et terminer'} <ArrowRight size={19} />
        </button>
        <button className="secondary-button full share-card-btn" onClick={() => void handleShare()} type="button">
          <Share size={18} /> Partager ma séance
        </button>
        {shareStatus && (
          <p className="muted-copy share-status" role="status">
            {shareStatus}
          </p>
        )}
        <button className="secondary-button full" onClick={() => void submit(true)} disabled={saving} type="button">
          Terminer sans renseigner le ressenti
        </button>
      </div>
    </section>
  );
}

import { useEffect, useRef, useState } from 'react';
import type { SessionTimerState } from '../../domain/types';
import { playCountdownTick } from '../../workout/alerts';
import { type CountdownController, createCountdown } from '../../workout/timer';
import { getTimerAnnouncement } from '../../workout/timerAnnouncements';
import { Pause, Play, Repeat, X } from '../ui/Icons';
import { type CircuitInfo, CircuitProgress, TimerDial } from './CircuitDial';
import { formatDuration } from './RestTimer';

interface ExerciseTimerProps {
  exerciseId: string;
  setIndex: number;
  durationSeconds: number;
  initialState?: SessionTimerState;
  suspended: boolean;
  onStateChange: (state: SessionTimerState | null) => void;
  /** Retourner true si le parent a déjà lancé l’étape suivante. */
  onDone: (skipped: boolean) => boolean | void;
  nextLabel?: string;
  circuit?: CircuitInfo;
  perLeg?: boolean;
  workSeconds?: number;
  setCount?: number;
  onSkip?: () => void;
  restartNonce?: number;
}

export function ExerciseTimer({
  exerciseId,
  setIndex,
  durationSeconds,
  initialState,
  suspended,
  onStateChange,
  onDone,
  nextLabel,
  circuit,
  perLeg,
  workSeconds = durationSeconds,
  setCount,
  onSkip,
  restartNonce = 0,
}: ExerciseTimerProps) {
  const controller = useRef<CountdownController | null>(null);
  const onTickRef = useRef<(remaining: number) => void>(() => undefined);
  const onStateChangeRef = useRef(onStateChange);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const phase = initialState?.phase ?? (perLeg ? 'left' : 'work');
  const preparing = phase === 'prepare' || phase === 'switch';
  const [remaining, setRemaining] = useState(initialState?.remainingSeconds ?? durationSeconds);
  const [paused, setPaused] = useState(initialState?.paused ?? false);
  const [started, setStarted] = useState(initialState ? initialState.started !== false : false);
  const [running, setRunning] = useState(true);
  const [resetNonce, setResetNonce] = useState(0);
  const initialNonce = useRef(restartNonce);
  const autoPausedRef = useRef(false);
  const lastPublishedRef = useRef<number | null>(null);
  const lastPausedRef = useRef<boolean | null>(null);
  const startedRef = useRef(started);

  onTickRef.current = setRemaining;
  onStateChangeRef.current = onStateChange;
  startedRef.current = started;

  const publish = (value: number, isPaused: boolean, isStarted = startedRef.current) => {
    // Le dédoublonnage ne doit pas avaler un CHANGEMENT DE PAUSE. À la reprise,
    // la valeur est identique à celle publiée à la pause : l'ancien garde sortait
    // donc sans rien publier, et l'état enregistré restait « en pause ». Un
    // rechargement dans cette fenêtre faisait rendre la valeur figée au lieu de
    // suivre l'horloge — le chrono reculait.
    if (lastPublishedRef.current === value && lastPausedRef.current === isPaused && isStarted === startedRef.current) {
      return;
    }
    lastPublishedRef.current = value;
    lastPausedRef.current = isPaused;
    onStateChangeRef.current({
      kind: 'tempo',
      phase,
      workSeconds,
      leftSeconds: initialState?.leftSeconds,
      exerciseId,
      setIndex,
      remainingSeconds: value,
      paused: isPaused,
      started: isStarted,
      updatedAt: new Date().toISOString(),
    });
  };

  useEffect(() => {
    controller.current?.cancel();
    lastPublishedRef.current = null;
    lastPausedRef.current = null;
    const isReset = resetNonce > 0 || restartNonce !== initialNonce.current;
    const start = isReset ? durationSeconds : (initialState?.remainingSeconds ?? durationSeconds);
    const initialStarted = isReset ? preparing : initialState ? initialState.started !== false : false;
    const initialPaused = !initialStarted || (!isReset && (initialState?.paused ?? false));
    autoPausedRef.current = false;
    setRemaining(start);
    setPaused(initialPaused);
    setStarted(initialStarted);
    startedRef.current = initialStarted;
    setRunning(true);

    const timer = createCountdown(
      start,
      (value) => {
        onTickRef.current(value);
        // Le chiffre affiché est local (onTickRef) : la publication à
        // l'application ne sert qu'à retrouver le bon restant après un arrêt
        // forcé. Or l'état publié est horodaté — publier toutes les 5 s ne coûte
        // donc aucune exactitude, alors que publier chaque seconde re-rendait
        // tout l'arbre de l'application pendant toute la série.
        if (value > 0 && value !== start && (value <= 5 || value % 5 === 0)) publish(value, false);
      },
      () => {
        setRunning(false);
        setRemaining(0);
        if (!onDoneRef.current(false)) publish(0, true);
      },
    );

    controller.current = timer;
    if (initialPaused) {
      timer.pause();
      if (start <= 0) setRunning(false);
      publish(Math.max(0, start), true, initialStarted);
    } else if (start > 0) {
      publish(start, false, initialStarted);
    }
    // À la réouverture, laisser le premier tick terminer une phase déjà
    // écoulée. La séance doit d'abord restaurer la charge et la durée.

    return () => timer.cancel();
  }, [durationSeconds, resetNonce, restartNonce]);

  useEffect(() => {
    if (!controller.current || !running) return;
    if (suspended && !paused) {
      controller.current.pause();
      const value = controller.current.getRemaining();
      setRemaining(value);
      publish(value, true);
      setPaused(true);
      autoPausedRef.current = true;
    } else if (!suspended && paused && autoPausedRef.current) {
      controller.current.resume();
      setPaused(false);
      autoPausedRef.current = false;
      publish(controller.current.getRemaining(), false);
    }
  }, [suspended, paused, running]);

  /**
   * Retour au premier plan : le navigateur a pu geler les minuteries pendant que
   * l'application était en arrière-plan. On recolle immédiatement le décompte à
   * l'horloge réelle — le temps continue de s'écouler quand on quitte l'app.
   */
  useEffect(() => {
    const syncToClock = () => {
      if (document.visibilityState === 'visible') controller.current?.refresh();
    };
    document.addEventListener('visibilitychange', syncToClock);
    window.addEventListener('pageshow', syncToClock);
    return () => {
      document.removeEventListener('visibilitychange', syncToClock);
      window.removeEventListener('pageshow', syncToClock);
    };
  }, []);

  const handleSkip = () => {
    controller.current?.cancel();
    if (preparing) {
      onDone(true);
      return;
    }
    setRunning(false);
    setRemaining(0);
    setPaused(false);
    publish(0, true, true);
    onSkip?.();
    onDone(true);
  };

  const toggle = () => {
    if (!controller.current || !running) return;
    if (!started) {
      controller.current.resume();
      setStarted(true);
      startedRef.current = true;
      setPaused(false);
      publish(controller.current.getRemaining(), false, true);
    } else if (paused) {
      controller.current.resume();
      setPaused(false);
      publish(controller.current.getRemaining(), false, true);
    } else {
      controller.current.pause();
      const value = controller.current.getRemaining();
      setRemaining(value);
      setPaused(true);
      publish(value, true, true);
    }
  };

  // Anneau à la manière du minuteur d'iOS : il se vide à 60 fps avec le temps restant.
  const part = durationSeconds > 0 ? Math.min(1, Math.max(0, remaining / durationSeconds)) : 0;
  const enCours = started && !paused && remaining > 0;
  const [smoothPart, setSmoothPart] = useState(part);
  const lastTickedRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enCours || suspended || remaining <= 0 || remaining > 3) return;
    if (lastTickedRef.current === remaining) return;
    lastTickedRef.current = remaining;
    playCountdownTick(remaining === 1);
  }, [remaining, enCours, suspended]);

  useEffect(() => {
    setSmoothPart(part);
    const reduced =
      typeof window !== 'undefined' &&
      (document.documentElement.hasAttribute('data-still') ||
        document.documentElement.dataset.perf === 'bas' ||
        (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches));
    if (!enCours || suspended || durationSeconds <= 0 || reduced || typeof requestAnimationFrame !== 'function') return;

    const startTime = performance.now();
    const startPart = part;
    const targetPart = Math.max(0, (remaining - 1) / durationSeconds);
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = Math.min(1, (now - startTime) / 1000);
      setSmoothPart(startPart + (targetPart - startPart) * elapsed);
      if (elapsed < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [remaining, durationSeconds, part, enCours, suspended]);

  const isAlert = enCours && remaining <= 5;
  const side = phase === 'right' || phase === 'switch' ? 'Jambe droite' : 'Jambe gauche';
  const title =
    phase === 'switch' ? 'Change de jambe' : preparing ? 'Prépare-toi' : perLeg ? side : circuit ? 'Effort' : 'Tempo';
  const upcoming = phase === 'left' ? 'jambe droite' : nextLabel;

  return (
    <div
      data-phase={phase}
      className={`exercise-timer${remaining === 0 ? ' complete' : ''}${isAlert ? ' tempo-alert' : ''}`}
    >
      <span className="sr-only" role="status" aria-live="polite">
        {remaining === durationSeconds ? `${title} · ${remaining} secondes` : (getTimerAnnouncement(remaining) ?? '')}
      </span>
      {circuit && <CircuitProgress {...circuit} />}
      {perLeg && (
        <div className="leg-sequence">
          <span>
            Série {setIndex + 1} / {setCount}
          </span>
          <span data-current={phase !== 'right' && phase !== 'switch'}>Gauche</span>
          <span data-current={phase === 'right' || phase === 'switch'}>Droite</span>
        </div>
      )}
      <TimerDial progress={smoothPart}>
        <span className="eyebrow">{title}</span>
        <strong key={preparing || (circuit && isAlert) ? remaining : 'work'}>{formatDuration(remaining)}</strong>
        <small>
          {remaining === 0
            ? 'Temps terminé'
            : suspended
              ? 'En pause · écran masqué'
              : !started
                ? 'Prêt à démarrer'
                : paused
                  ? 'En pause'
                  : preparing
                    ? `${perLeg ? side : 'Départ'}${workSeconds ? ` · ${workSeconds} s` : ''}`
                    : upcoming
                      ? `Puis ${upcoming}`
                      : 'En cours'}
        </small>
      </TimerDial>
      <div className={`timer-actions${remaining === 0 ? ' finished' : ''}`}>
        {remaining > 0 && (
          <button
            type="button"
            onClick={handleSkip}
            disabled={suspended}
            className="tempo-rond skip-tempo-btn"
            aria-label={preparing ? 'Démarrer maintenant' : 'Passer le tempo'}
          >
            {preparing ? <Play size={22} /> : <X size={22} />}
            <span>{preparing ? 'Démarrer' : 'Passer'}</span>
          </button>
        )}
        {remaining > 0 && (
          <button
            type="button"
            className={`tempo-rond tempo-rond-principal${enCours ? ' en-cours' : ''}`}
            onClick={toggle}
            disabled={!running || suspended}
          >
            {enCours ? <Pause size={22} /> : <Play size={22} />}
            <span>{!started ? 'Démarrer' : paused ? 'Reprendre' : 'Pause'}</span>
          </button>
        )}
        <button
          type="button"
          className="text-button tempo-recommencer"
          onClick={() => setResetNonce((value) => value + 1)}
          disabled={suspended}
        >
          <Repeat size={21} /> Recommencer
        </button>
      </div>
    </div>
  );
}

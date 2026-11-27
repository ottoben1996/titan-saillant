import { useEffect, useRef, useState } from 'react';
import type { SessionTimerState } from '../../domain/types';
import { playCountdownTick, playStepTick } from '../../workout/alerts';
import {
  type AddRestPreset,
  applyRestPreset,
  REST_PRESETS,
  REST_SKIP_PRESET,
  restProgressRatio,
} from '../../workout/restPresets';
import { type CountdownController, createCountdown } from '../../workout/timer';
import { getTimerAnnouncement } from '../../workout/timerAnnouncements';
import { Pause, Play, X } from '../ui/Icons';

export const formatDuration = (seconds: number) =>
  `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0')}:${Math.max(0, seconds % 60)
    .toString()
    .padStart(2, '0')}`;

interface RestTimerProps {
  exerciseId: string;
  setIndex: number;
  seconds: number;
  initialState?: SessionTimerState;
  suspended: boolean;
  onStateChange: (state: SessionTimerState | null) => void;
  /**
   * `manuel` vaut vrai quand la personne écourte elle-même le repos : l'alerte
   * d'expiration (son, vibration longue, notification) ne doit alors pas partir.
   */
  onDone: (manuel?: boolean) => void;
}

export function RestTimer({
  exerciseId,
  setIndex,
  seconds,
  initialState,
  suspended,
  onStateChange,
  onDone,
}: RestTimerProps) {
  const controller = useRef<CountdownController | null>(null);
  const onStateChangeRef = useRef(onStateChange);
  const [remaining, setRemaining] = useState(initialState?.remainingSeconds ?? seconds);
  const [totalDuration, setTotalDuration] = useState(Math.max(seconds, initialState?.remainingSeconds ?? seconds));
  const [paused, setPaused] = useState(initialState?.paused ?? false);
  const autoPausedRef = useRef(false);
  const lastPublishedRef = useRef<number | null>(null);
  const lastPausedRef = useRef<boolean | null>(null);

  /**
   * La durée prescrite, lue par référence.
   *
   * L'application tient cette prop de l'état de repos publié par ce composant :
   * elle change donc à chaque publication. En dépendance, elle recréait le
   * décompte à chaque publication — onze intervalles pour un repos de 90 s, et la
   * couronne de progression repartait à plein à chaque fois. Avec une gigue de
   * minuterie, ce que fait un appareil bridé, la recréation transformait la
   * gigue en dérive permanente : 90 s duraient 92,0 s, et 5 s duraient 5,75 s.
   */
  const secondsRef = useRef(seconds);
  secondsRef.current = seconds;

  onStateChangeRef.current = onStateChange;

  const triggerHaptic = (ms = 25) => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate?.(ms);
      } catch {
        /* ignorer */
      }
    }
  };

  const publish = (value: number, isPaused: boolean) => {
    // Un changement de pause doit toujours être publié, même à valeur égale :
    // sinon l'état enregistré reste « en pause » après une reprise, et un
    // rechargement dans cette fenêtre rend une valeur figée.
    if (lastPublishedRef.current === value && lastPausedRef.current === isPaused) return;
    lastPublishedRef.current = value;
    lastPausedRef.current = isPaused;
    onStateChangeRef.current({
      kind: 'rest',
      exerciseId,
      setIndex,
      remainingSeconds: value,
      paused: isPaused,
      updatedAt: new Date().toISOString(),
    });
  };

  useEffect(() => {
    controller.current?.cancel();
    lastPublishedRef.current = null;
    lastPausedRef.current = null;
    const duree = secondsRef.current;
    const start = initialState?.remainingSeconds ?? duree;
    const initialPaused = initialState?.paused ?? false;
    setRemaining(start);
    setTotalDuration(Math.max(duree, start));
    setPaused(initialPaused);

    const timer = createCountdown(
      start,
      (value) => {
        setRemaining(value);
        // Sauvegarde périodique (toutes les 15s ou <= 5s) pour découpler le root React
        if (value === 0 || value <= 5 || value % 15 === 0) {
          publish(value, false);
        }
      },
      () => {
        setRemaining(0);
        setPaused(false);
        onStateChangeRef.current(null);
        onDone(false);
      },
    );

    controller.current = timer;
    if (initialPaused) {
      timer.pause();
    } else {
      publish(start, false);
    }

    return () => timer.cancel();
    // Dépendances volontairement réduites : voir `secondsRef` plus haut. La durée
    // ne doit relancer le décompte que si l'étape change, jamais parce que
    // l'application a republié le restant.
  }, [initialState?.exerciseId, initialState?.setIndex]);

  useEffect(() => {
    if (!controller.current) return;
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
  }, [suspended, paused]);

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

  const handleAddPreset = (preset: AddRestPreset) => {
    triggerHaptic(25);
    playStepTick();
    const next = applyRestPreset({ remainingSeconds: remaining, totalSeconds: totalDuration }, preset);
    setRemaining(next.remainingSeconds);
    setTotalDuration(next.totalSeconds);
    controller.current?.cancel();
    lastPublishedRef.current = null;
    const timer = createCountdown(
      next.remainingSeconds,
      (value) => {
        setRemaining(value);
        if (value === 0 || value <= 5 || value % 15 === 0) {
          publish(value, false);
        }
      },
      () => {
        setRemaining(0);
        setPaused(false);
        onStateChangeRef.current(null);
        onDone(false);
      },
    );
    controller.current = timer;
    if (paused) {
      timer.pause();
      publish(next.remainingSeconds, true);
    } else {
      publish(next.remainingSeconds, false);
    }
  };

  const handleAdjustSeconds = (delta: number) => {
    triggerHaptic(25);
    playStepTick();
    const wasPaused = paused;
    const nextRemaining = Math.max(0, remaining + delta);
    const nextTotal = Math.max(totalDuration, nextRemaining);
    controller.current?.cancel();
    setRemaining(nextRemaining);
    setTotalDuration(nextTotal);
    setPaused(false);
    if (nextRemaining === 0) {
      onStateChangeRef.current(null);
      onDone(true);
      return;
    }
    const timer = createCountdown(
      nextRemaining,
      (value) => {
        setRemaining(value);
        if (value === 0 || value <= 5 || value % 15 === 0) {
          publish(value, false);
        }
      },
      () => {
        setRemaining(0);
        setPaused(false);
        onStateChangeRef.current(null);
        onDone(false);
      },
    );
    controller.current = timer;
    if (wasPaused) {
      timer.pause();
      publish(nextRemaining, true);
    } else {
      publish(nextRemaining, false);
    }
  };

  const handleSkip = () => {
    triggerHaptic(30);
    const next = applyRestPreset({ remainingSeconds: remaining, totalSeconds: totalDuration }, REST_SKIP_PRESET);
    controller.current?.cancel();
    setRemaining(next.remainingSeconds);
    setTotalDuration(next.totalSeconds);
    setPaused(false);
    onStateChangeRef.current(null);
    onDone(true);
  };

  const toggle = () => {
    if (!controller.current) return;
    triggerHaptic(20);
    if (paused) {
      controller.current.resume();
      setPaused(false);
      publish(controller.current.getRemaining(), false);
    } else {
      controller.current.pause();
      const value = controller.current.getRemaining();
      setRemaining(value);
      setPaused(true);
      publish(value, true);
    }
  };

  const progressTotal = totalDuration > 0 ? totalDuration : seconds > 0 ? seconds : 60;
  // Le cercle est dessiné à sa taille d'affichage : 232 unités pour 232 px, donc
  // un trait de 6 unités fait exactement 6 px, sans mise à l'échelle floue.
  const radius = 110;
  const circumference = 2 * Math.PI * radius;
  const discreteRatio = restProgressRatio({ remainingSeconds: remaining, totalSeconds: progressTotal });
  const [smoothRatio, setSmoothRatio] = useState(discreteRatio);
  const lastTickedSecondRef = useRef<number | null>(null);

  // Micro-tick sonore discret sur 3 · 2 · 1 secondes restantes.
  useEffect(() => {
    if (paused || suspended || remaining <= 0 || remaining > 3) return;
    if (lastTickedSecondRef.current === remaining) return;
    lastTickedSecondRef.current = remaining;
    playCountdownTick(remaining === 1);
  }, [remaining, paused, suspended]);

  // Interpolation fluide 60 fps de l'arc entre deux secondes (coupée sur appareil bridé ou mouvement réduit).
  useEffect(() => {
    setSmoothRatio(discreteRatio);
    const reduced =
      typeof window !== 'undefined' &&
      (document.documentElement.dataset.perf === 'bas' ||
        (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches));
    if (paused || suspended || remaining <= 0 || reduced || typeof requestAnimationFrame !== 'function') return;

    const startTime = performance.now();
    const startRatio = discreteRatio;
    const targetRatio = Math.max(0, (remaining - 1) / progressTotal);
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = Math.min(1, (now - startTime) / 1000);
      setSmoothRatio(startRatio + (targetRatio - startRatio) * elapsed);
      if (elapsed < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [remaining, progressTotal, discreteRatio, paused, suspended]);

  const strokeDashoffset = circumference * (1 - smoothRatio);
  const headAngle = smoothRatio * 2 * Math.PI;
  const headX = 60 + radius * Math.cos(headAngle);
  const headY = 60 + radius * Math.sin(headAngle);
  const isAlert = remaining <= 5 && remaining > 0;

  return (
    <div className="rest-card">
      <span className="sr-only" role="status" aria-live="polite">
        {getTimerAnnouncement(remaining) ?? ''}
      </span>
      <div className={`rest-orbit-svg-container ${isAlert ? 'rest-circle-alert' : ''}`}>
        <svg className="rest-circle-svg" viewBox="0 0 232 232" aria-hidden="true">
          <circle className="rest-circle-bg" cx="116" cy="116" r={radius} />
          <circle
            className="rest-circle-progress"
            cx="116"
            cy="116"
            r={radius}
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
          />
          {smoothRatio > 0.01 && <circle className="orbit-head-dot" cx={headX} cy={headY} r="4.5" />}
        </svg>
        <div className="rest-orbit-content">
          <strong>{formatDuration(remaining)}</strong>
          <span>{paused ? 'en pause' : 'avant la série suivante'}</span>
        </div>
      </div>
      <p>Récupère vraiment. La prochaine série sera plus solide.</p>
      <div className="rest-actions">
        <button type="button" className="rest-skip-button" onClick={handleSkip}>
          <X size={18} /> Passer le repos
        </button>
        <button type="button" onClick={toggle} disabled={suspended} aria-label={paused ? 'Reprendre' : 'Pause'}>
          {paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Reprendre' : 'Pause'}
        </button>
      </div>
      <div className="rest-presets" role="group" aria-label="Ajuster le repos">
        <button
          type="button"
          className="rest-preset-btn"
          onClick={() => handleAdjustSeconds(-15)}
          aria-label="Retirer 15 secondes de repos"
        >
          −15 s
        </button>
        {/* Les trois paliers d'ajout sont exposés, pas seulement le premier : pour
            allonger de 30 s, il fallait appuyer deux fois, à une main. La cellule
            libérée par « Marquer la série » — qui ne marquait rien, voir plus bas
            — porte maintenant le palier de 30 s. */}
        {REST_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="rest-preset-btn"
            onClick={() => handleAddPreset(preset)}
            aria-label={preset.ariaLabel}
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
}

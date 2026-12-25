import '../../styles/training.css';
import '../../styles/workout-phone.css';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { equipmentAlternatives } from '../../domain/alternatives';
import { tutorials } from '../../domain/tutorials';
import type { ProfileId, SessionTimerState, WorkoutDay, WorkoutSession } from '../../domain/types';
import { sessionMinutes } from '../../performance/core';
import { openView, preference } from '../../performance/phone';
import { SessionTools } from '../../performance/SessionTools';
import { playCelebrationArpeggio, playSetValidated, playStepTick, playTimerChime } from '../../workout/alerts';
import { getExerciseRecommendation } from '../../workout/coaching';
import { finishTime, personalMinutes } from '../../workout/duration';
import { CHANGE_SECONDS, isCircuitDay, nextInterval, restAfter } from '../../workout/intervals';
import { journey } from '../../workout/journey';
import { etiquettePalier, paliersDeCharge } from '../../workout/loadSteps';
import { computeProgressiveOverload, demandeAllegement } from '../../workout/progressionEngine';
import { estReporte, getNextStep, getWorkoutExercises, getWorkoutSteps } from '../../workout/runner';
import { parseSafeFloat, parseSafeInt } from '../../workout/sanitizer';
import { formatLoadKg } from '../../workout/summary';
import { generateWarmupRamp } from '../../workout/warmupRamp';
import { LoadRanks } from '../LoadRanks';
import { ImpossibleSheet } from '../modals/ImpossibleSheet';
import { SessionPlanSheet } from '../modals/SessionPlanSheet';
import { CircuitProgress } from '../timers/CircuitDial';
import { ExerciseTimer } from '../timers/ExerciseTimer';
import { formatDuration, RestTimer } from '../timers/RestTimer';
import {
  ArrowRight,
  Barbell,
  Bolt,
  ChartLine,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Ellipsis,
  List,
  Minus,
  Plus,
  Repeat,
  Timer,
  Undo,
  Video,
} from '../ui/Icons';
import { NombreAnime } from '../ui/NombreAnime';
import { PlateBadge } from '../ui/PlateBadge';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/Sheet';
import { useAppuiMaintenu } from '../ui/useAppuiMaintenu';
import { usePhoneLayout } from '../ui/usePhoneLayout';
import { CompletionFeedback } from './CompletionFeedback';

/** Libellés des circuits du programme, écrits une fois plutôt que dérivés d'un identifiant. */
const CIRCUITS: Record<string, string> = {
  'renfo-lower': 'Renfo bas',
  'renfo-upper': 'Renfo haut',
  'abdo-posture': 'Abdos posture',
  'abdo-cardio': 'Abdos cardio',
};

function findGhostPerformance(
  history: WorkoutSession[],
  exerciseId: string,
  setIndex: number,
): { loadKg?: number; repetitions?: number; durationSeconds?: number } | null {
  if (!history || history.length === 0) return null;
  const sorted = [...history].sort(
    (a, b) => Date.parse(b.completedAt ?? b.startedAt) - Date.parse(a.completedAt ?? a.startedAt),
  );
  for (const s of sorted) {
    // Seules les séances TERMINÉES servent de repère : la séance en cours est
    // dans l'historique, rafraîchie après chaque série. Sans ce filtre, la série
    // faite cinq minutes plus tôt dans la même séance s'affichait comme « la
    // dernière fois », et l'athlète se comparait à lui-même.
    if (!s.completedAt) continue;
    const matching = s.loggedSets.find((set) => set.exerciseId === exerciseId && set.setIndex === setIndex);
    if (
      matching &&
      ((matching.actualLoadKg !== undefined && Number.isFinite(matching.actualLoadKg)) ||
        (matching.actualRepetitions !== undefined && Number.isFinite(matching.actualRepetitions)) ||
        (matching.actualDurationSeconds !== undefined && Number.isFinite(matching.actualDurationSeconds)))
    ) {
      return {
        loadKg: Number.isFinite(matching.actualLoadKg) ? matching.actualLoadKg : undefined,
        repetitions: Number.isFinite(matching.actualRepetitions) ? matching.actualRepetitions : undefined,
        durationSeconds: Number.isFinite(matching.actualDurationSeconds) ? matching.actualDurationSeconds : undefined,
      };
    }
    const anyMatching = s.loggedSets.filter((set) => set.exerciseId === exerciseId).pop();
    if (
      anyMatching &&
      ((anyMatching.actualLoadKg !== undefined && Number.isFinite(anyMatching.actualLoadKg)) ||
        (anyMatching.actualRepetitions !== undefined && Number.isFinite(anyMatching.actualRepetitions)) ||
        (anyMatching.actualDurationSeconds !== undefined && Number.isFinite(anyMatching.actualDurationSeconds)))
    ) {
      return {
        loadKg: Number.isFinite(anyMatching.actualLoadKg) ? anyMatching.actualLoadKg : undefined,
        repetitions: Number.isFinite(anyMatching.actualRepetitions) ? anyMatching.actualRepetitions : undefined,
        durationSeconds: Number.isFinite(anyMatching.actualDurationSeconds)
          ? anyMatching.actualDurationSeconds
          : undefined,
      };
    }
  }
  return null;
}

const NOMBRE_FR = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/** Formate un nombre en français : `20` → « 20 », `2.5` → « 2,5 ». */
function formatFrenchNumber(value: number): string {
  return NOMBRE_FR.format(Math.round(value * 100) / 100);
}

/** Résumé lisible d'une performance passée : « 20 kg × 10 », « 45 s », « 12 répétitions ». */
function formatGhostPerformance(ghost: { loadKg?: number; repetitions?: number; durationSeconds?: number }): string {
  if (ghost.durationSeconds !== undefined) {
    return ghost.loadKg !== undefined
      ? `${formatFrenchNumber(ghost.loadKg)} kg × ${ghost.durationSeconds} s`
      : `${ghost.durationSeconds} s`;
  }
  if (ghost.repetitions !== undefined) {
    return ghost.loadKg !== undefined
      ? `${formatFrenchNumber(ghost.loadKg)} kg × ${ghost.repetitions}`
      : `${ghost.repetitions} répétitions`;
  }
  return ghost.loadKg !== undefined ? `${formatFrenchNumber(ghost.loadKg)} kg` : '';
}

/**
 * Écart entre la charge saisie et celle de la dernière fois.
 * Renvoie `null` quand la comparaison n'a pas de sens (aucune charge saisie ou
 * aucune charge de référence) ; « identique » quand les deux charges sont égales.
 */
function formatGhostDelta(currentLoadKg: number, ghostLoadKg: number): { label: string; atParity: boolean } | null {
  if (!Number.isFinite(currentLoadKg) || !Number.isFinite(ghostLoadKg) || ghostLoadKg <= 0) return null;
  const diff = Math.round((currentLoadKg - ghostLoadKg) * 100) / 100;
  if (diff === 0) return { label: 'identique', atParity: true };
  const sign = diff > 0 ? '+' : '-';
  return { label: `${sign}${formatFrenchNumber(Math.abs(diff))} kg vs la dernière fois`, atParity: false };
}

interface WorkoutScreenProps {
  renderTopBar?: (children?: ReactNode) => ReactNode;
  profile?: ProfileId;
  day: WorkoutDay;
  session: WorkoutSession;
  history?: WorkoutSession[];
  resting: boolean;
  restSeconds: number;
  restMultiplier?: number;
  timerSuspended: boolean;
  modalOpen?: boolean;
  onTimerStateChange: (state: SessionTimerState | null) => void;
  onTimerDone: (kind?: 'rest' | 'tempo', manuel?: boolean) => void;
  onCompleteSet: (values: { repetitions?: number; durationSeconds?: number; loadKg?: number }) => Promise<void>;
  onTutorial: (id: string) => void;
  /** Ouvre la fiche de progression du mouvement en cours. */
  onOpenExercise: (id: string) => void;
  onAlternative: (id: string) => void;
  /** Passe l'exercice en cours sans rien enregistrer (machine occupée, pas d'alternative). */
  onSkipExercise: () => void;
  /** Annule la dernière série validée : le seul moyen de rattraper un appui de trop. */
  onUndoSet: () => void;
  /** Reporte l'exercice en cours à plus tard (machine occupée), sans rien abandonner. */
  onDeferExercise: () => void;
  /** Va directement à un exercice choisi dans la liste — le retour sur un reporté. */
  onJumpToExercise: (exerciseId: string) => void;
  onSessionChange?: (session: WorkoutSession) => void;
  onRevertAlternative?: (id: string) => void;
  // Les réglages détaillés restent disponibles via un panneau repliable.
  onFinish: (
    feedback?: Pick<
      WorkoutSession,
      'perceivedExertion' | 'energy' | 'pain' | 'painLocation' | 'loadConsigne' | 'notes'
    >,
  ) => Promise<void>;
}

export function WorkoutScreen({
  renderTopBar = (children) => children,
  profile,
  day,
  session,
  history = [],
  resting,
  restSeconds,
  restMultiplier = 1,
  timerSuspended,
  modalOpen,
  onTimerStateChange,
  onTimerDone,
  onCompleteSet,
  onTutorial,
  onOpenExercise,
  onAlternative,
  onSkipExercise,
  onUndoSet,
  onDeferExercise,
  onJumpToExercise,
  onSessionChange,
  onRevertAlternative,
  onFinish,
}: WorkoutScreenProps) {
  const phone = usePhoneLayout();
  const steps = getWorkoutSteps(day, session);
  const exercises = getWorkoutExercises(day, session);
  const step = getNextStep(session, day);
  const exercise = step.kind === 'exercise' && step.exerciseIndex !== undefined ? exercises[step.exerciseIndex] : null;
  const prescription = exercise && step.setIndex !== undefined ? exercise.sets[step.setIndex] : null;

  /** Paliers du mouvement en cours : larges sur les jambes, fins sur le haut du corps. */
  const paliers = paliersDeCharge(exercise?.id ?? '');

  const isAlternativeActive = Boolean(exercise && session.alternativesUsed?.includes(exercise.id));
  const activeAlternative = isAlternativeActive && exercise ? equipmentAlternatives[exercise.id] : null;

  const [reps, setReps] = useState(() => prescription?.repetitions?.toString() ?? '');
  const [load, setLoad] = useState('');
  const [duration, setDuration] = useState('');
  const [recommendationDismissed, setRecommendationDismissed] = useState(false);
  const [timerRestartNonce, setTimerRestartNonce] = useState(0);
  const [loadDirty, setLoadDirty] = useState(false);
  const [editedStep, setEditedStep] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  /** Courte célébration visuelle sur le bouton et la carte à chaque série validée. */
  const [justValidated, setJustValidated] = useState(false);
  /** Pilule de repos compacte affichée quand le cockpit sort de l'écran ou qu'une feuille s'ouvre. */
  const [restOutOfView, setRestOutOfView] = useState(false);
  const restAnchorRef = useRef<HTMLDivElement | null>(null);
  // Le chemin rapide d'abord : les paliers fins restent derrière « Réglages fins ».
  const [advancedInputsOpen, setAdvancedInputsOpen] = useState(false);
  /** Série tout juste validée, annulable quelques secondes depuis la pastille. */
  const [annulable, setAnnulable] = useState<{ numero: number; id: number } | null>(null);

  const isComplete = step.kind === 'complete';
  const [elapsedSeconds, setElapsedSeconds] = useState(() =>
    Math.max(0, Math.floor((Date.now() - Date.parse(session.startedAt)) / 1000)),
  );

  const stepKey = `${exercise?.id ?? 'none'}-${step.setIndex ?? 0}`;
  const workoutPanel = useRef<HTMLElement>(null);
  const activeTimer = session.activeTimer;
  const matchingTimer =
    activeTimer && activeTimer.exerciseId === exercise?.id && activeTimer.setIndex === step.setIndex
      ? activeTimer
      : undefined;
  const tempo = matchingTimer?.kind === 'tempo' ? matchingTimer : undefined;
  const preparing = tempo?.phase === 'prepare' || tempo?.phase === 'switch';
  const durationDirty = editedStep === stepKey;
  const workSeconds =
    durationDirty && duration.trim() !== ''
      ? parseSafeInt(duration, prescription?.durationSeconds ?? 0, 0, 3600)
      : (tempo?.workSeconds ?? prescription?.durationSeconds ?? 0);

  /**
   * La charge telle qu'elle doit s'afficher : convertie si une alternative est
   * active.
   *
   * La carte de repos lisait la charge de la machine d'origine — les ratios de
   * conversion vont de ×0,25 à ×1,5 — au moment précis où l'on va charger les
   * disques. Le repère « Dernière fois » et la carte principale convertissaient
   * déjà ; seule la carte de préparation avait été oubliée.
   */
  const chargeAffichee = activeAlternative?.suggestedLoadKg?.(prescription?.loadKg) ?? prescription?.loadKg;

  /**
   * L'exercice en cours avait-il été reporté plus tôt ?
   *
   * Oui veut dire : la machine était prise, on y revient maintenant. Le dire à
   * l'écran évite l'impression de refaire un mouvement déjà fait.
   */
  const reporte = estReporte(session, day);

  useEffect(() => {
    if (workoutPanel.current) workoutPanel.current.scrollTop = 0;
  }, [stepKey, resting]);

  useEffect(() => {
    setAdvancedInputsOpen(false);
    setReps(prescription?.repetitions?.toString() ?? '');
    const suggestedAltLoad = activeAlternative?.suggestedLoadKg?.(prescription?.loadKg);
    setLoad(suggestedAltLoad ? suggestedAltLoad.toString() : (prescription?.loadKg?.toString() ?? ''));
    setDuration((tempo?.workSeconds ?? prescription?.durationSeconds)?.toString() ?? '');
    setLoadDirty(false);
    setEditedStep(null);
    setTimerRestartNonce(0);
  }, [stepKey, activeAlternative]);

  useEffect(() => {
    if (isComplete) return;
    const update = () =>
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - Date.parse(session.startedAt)) / 1000)));
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [isComplete, session.startedAt]);

  useEffect(() => {
    if (!annulable) return;
    const minuterie = window.setTimeout(() => setAnnulable(null), 5000);
    return () => window.clearTimeout(minuterie);
  }, [annulable]);

  useEffect(() => {
    if (!resting) {
      setRestOutOfView(false);
      return;
    }
    const target = restAnchorRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setRestOutOfView(!entry.isIntersecting);
      },
      { threshold: 0.2 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [resting]);

  const phaseLabel =
    exercise?.kind === 'warmup'
      ? 'Échauffement'
      : exercise?.kind === 'cooldown'
        ? 'Retour au calme'
        : prescription?.phase === 'warmup'
          ? 'Série d’échauffement'
          : ((exercise?.circuitId ? CIRCUITS[exercise.circuitId] : undefined) ?? 'Série de travail');

  // Haptique légère à chaque ajustement
  const triggerHaptic = (ms = 25) => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate?.(ms);
      } catch {
        /* ignorer */
      }
    }
  };

  const handleAdjustLoad = (delta: number) => {
    triggerHaptic(20);
    playStepTick();
    setLoad((prev) => {
      const current = parseSafeFloat(prev, 0, 0, 600);
      const nextVal = Math.min(600, Math.max(0, Math.round((current + delta) * 100) / 100));
      return nextVal.toString();
    });
    setLoadDirty(true);
  };

  const handleAdjustReps = (delta: number) => {
    triggerHaptic(20);
    playStepTick();
    setReps((prev) => {
      const current = parseSafeInt(prev, 0);
      return Math.min(200, Math.max(0, current + delta)).toString();
    });
  };

  const handleAdjustDuration = (delta: number) => {
    triggerHaptic(20);
    playStepTick();
    setDuration((prev) => {
      const current = parseSafeInt(prev, 0, 0, 3600);
      return Math.min(3600, Math.max(0, current + delta)).toString();
    });
    setEditedStep(stepKey);
    setTimerRestartNonce((value) => value + 1);
  };

  const holdDurationMinus = useAppuiMaintenu(() => handleAdjustDuration(-5));
  const holdDurationPlus = useAppuiMaintenu(() => handleAdjustDuration(+5));
  const holdRepsMinus = useAppuiMaintenu(() => handleAdjustReps(-1));
  const holdRepsPlus = useAppuiMaintenu(() => handleAdjustReps(+1));
  const holdLoadGrandMinus = useAppuiMaintenu(() => handleAdjustLoad(-paliers.grand));
  const holdLoadGrandPlus = useAppuiMaintenu(() => handleAdjustLoad(+paliers.grand));
  const holdLoadFinMinus = useAppuiMaintenu(() => handleAdjustLoad(-paliers.fin));
  const holdLoadFinPlus = useAppuiMaintenu(() => handleAdjustLoad(+paliers.fin));

  const isSubmittingRef = useRef(false);

  const invalidReps = prescription?.repetitions !== undefined && (!/^\d{1,3}$/.test(reps) || Number(reps) > 200);
  const invalidLoad =
    prescription?.loadKg !== undefined &&
    (!/^(?:\d+(?:[.,]\d{1,2})?|[.,]\d{1,2})$/.test(load.trim()) || Number(load.replace(',', '.')) > 600);
  const invalidDuration =
    prescription?.durationSeconds !== undefined && (!/^\d+$/.test(duration.trim()) || Number(duration) > 3600);
  const inputError = invalidReps
    ? 'Répétitions attendues de 0 à 200'
    : invalidLoad
      ? 'Charge attendue de 0 à 600 kg, avec deux décimales maximum'
      : invalidDuration
        ? 'Durée attendue de 0 à 3 600 secondes'
        : '';
  const handleCompleteSet = async () => {
    if (isSubmittingRef.current || isSubmitting || inputError) return;
    if (reps.trim() !== '' && Number.isNaN(parseSafeInt(reps, Number.NaN, 0, 200))) return;
    if (load.trim() !== '' && Number.isNaN(parseSafeFloat(load, Number.NaN, 0, 600))) return;
    if (duration.trim() !== '' && Number.isNaN(parseSafeInt(duration, Number.NaN, 0, 3600))) return;
    const numeroValide = (step.setIndex ?? 0) + 1;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setJustValidated(true);
    triggerHaptic(45);
    if (exercise && numeroValide === exercise.sets.length && preference(session.profileId, 'loud'))
      playCelebrationArpeggio(false);
    else playSetValidated();
    try {
      await onCompleteSet({
        repetitions: reps.trim() !== '' ? parseSafeInt(reps, undefined, 0, 200) : undefined,
        durationSeconds:
          duration.trim() === ''
            ? undefined
            : workSeconds + (prescription?.perLeg ? (tempo?.leftSeconds ?? workSeconds) : 0),
        loadKg: load.trim() !== '' ? parseSafeFloat(load, undefined, 0, 600) : undefined,
      });
      setAnnulable({ numero: numeroValide, id: Date.now() });
    } finally {
      window.setTimeout(() => {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
        setJustValidated(false);
      }, 350);
    }
  };

  const completedInDay = session.loggedSets.length;
  const totalSets = steps.length;
  const progress = Math.min(100, Math.round((completedInDay / Math.max(1, totalSets)) * 100));
  const followingIndex = (step.sequenceIndex ?? completedInDay) + 1;
  const nextStep = steps[followingIndex];
  const followingExercise =
    phone && exercise
      ? steps
          .slice(followingIndex)
          .find((item) => item.exerciseIndex !== undefined && item.exerciseIndex !== step.exerciseIndex)
      : undefined;
  const followingName =
    followingExercise?.exerciseIndex === undefined ? undefined : exercises[followingExercise.exerciseIndex]?.name;
  const nextExercise = nextStep?.exerciseIndex === undefined ? null : exercises[nextStep.exerciseIndex];
  // Même mouvement à l'étape suivante (bosu ×3) : nommer l'exercice qu'on fait
  // déjà se lisait comme une erreur. On annonce alors la série qui vient.
  const nextLabel =
    nextStep && nextStep.exerciseIndex === step.exerciseIndex && nextStep.setIndex !== undefined
      ? `série ${nextStep.setIndex + 1}`
      : (nextExercise?.name ?? 'fin de séance');
  const tempoReady = !prescription?.durationSeconds || tempo?.remainingSeconds === 0;
  const circuitDay = isCircuitDay(day);
  useEffect(() => {
    if (circuitDay) void import('../../styles/circuit.css');
  }, [circuitDay]);
  const group = exercise?.circuitId ? exercises.filter((item) => item.circuitId === exercise.circuitId) : [];
  const circuit = exercise?.circuitId
    ? {
        round: (step.setIndex ?? 0) + 1,
        rounds: exercise.sets.length,
        position: group.indexOf(exercise),
        movements: group.map((item) => item.id),
        completed: new Set(session.loggedSets.map((set) => `${set.exerciseId}-${set.setIndex}`)),
      }
    : undefined;
  const target = prescription?.durationSeconds
    ? `${workSeconds} s d’effort`
    : `${prescription?.repetitions} répétitions`;
  const equipment =
    exercise?.circuitId && prescription?.loadKg
      ? `${formatLoadKg(loadDirty ? parseSafeFloat(load, prescription.loadKg, 0, 600) : prescription.loadKg)} kg`
      : prescription?.loadLabel === 'PDC'
        ? 'Poids du corps'
        : prescription?.loadLabel;
  const scheduledRest = exercise && Math.round(restAfter(exercise, step.setIndex ?? 0) * restMultiplier);
  const circuitRunning = circuit && prescription?.durationSeconds && tempo?.started && !tempo.paused && !tempoReady;
  const autoAdvance = Boolean(
    exercise && (circuitDay || (nextExercise && restAfter(exercise, step.setIndex ?? 0) === 0)),
  );
  const finishInterval = (skipped: boolean) => {
    if (skipped && !preparing) {
      return false;
    }
    if (tempo) {
      const next = nextInterval(tempo, workSeconds, Boolean(prescription?.perLeg));
      if (next || preparing) {
        if (preparing) playTimerChime('tempo');
        else playStepTick();
        triggerHaptic(40);
        onTimerStateChange(next ?? null);
        return true;
      }
    }
    if (autoAdvance && !skipped && duration.trim() !== '') {
      void handleCompleteSet();
      return true;
    }
    onTimerDone('tempo');
    return false;
  };

  // Calcul de la surcharge progressive & performance précédente (Ghost Data) - mémoïsé
  const progression = useMemo(
    () => (exercise ? computeProgressiveOverload(exercise, history) : null),
    [exercise?.id, history],
  );
  /** L'athlète a demandé d'alléger à son dernier passage sur ce mouvement. */
  const allegementDemande = useMemo(
    () => (exercise ? demandeAllegement(exercise, history) : false),
    [exercise?.id, history],
  );
  const ghostPerf = useMemo(
    () => (exercise && step.setIndex !== undefined ? findGhostPerformance(history, exercise.id, step.setIndex) : null),
    [exercise?.id, step.setIndex, history],
  );
  const recommendation = useMemo(
    () =>
      exercise && !activeAlternative ? getExerciseRecommendation(exercise, history, { profileId: profile }) : null,
    [exercise, history, profile, activeAlternative],
  );
  useEffect(() => {
    setRecommendationDismissed(false);
  }, [stepKey]);
  const currentLoadVal = parseSafeFloat(load, 0, 0, 600);
  const ghostSummary = ghostPerf ? formatGhostPerformance(ghostPerf) : '';
  const ghostDelta =
    ghostPerf && ghostPerf.loadKg !== undefined && load.trim() !== ''
      ? formatGhostDelta(currentLoadVal, ghostPerf.loadKg)
      : null;
  // Séries restantes pour l'exercice à venir (la série affichée comprise).
  const remainingForExercise =
    step.kind === 'exercise' && step.exerciseIndex !== undefined
      ? steps.filter(
          (candidate) =>
            candidate.kind === 'exercise' &&
            candidate.exerciseIndex === step.exerciseIndex &&
            (candidate.sequenceIndex ?? 0) >= (step.sequenceIndex ?? 0),
        ).length
      : 0;
  const warmupSteps = useMemo(
    () => (prescription?.loadKg ? generateWarmupRamp(prescription.loadKg, exercise?.id) : []),
    [prescription?.loadKg, exercise?.id],
  );
  const [showWarmupRamp, setShowWarmupRamp] = useState(false);
  // Liste des exercices consultable à tout moment pendant la séance.
  const [planOpen, setPlanOpen] = useState(false);
  /** Ouverte par « Je ne peux pas faire cet exercice » : les trois issues. */
  const [impossibleOpen, setImpossibleOpen] = useState(false);
  /** Menu « Plus d'options » : les actions secondaires, hors de la trajectoire du pouce. */
  const [menuOpen, setMenuOpen] = useState(false);
  // Le menu se referme avant d'agir : l'action ouvre une autre feuille ou change d'écran.
  const choisirOption = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };

  const score = useMemo(() => journey(session.profileId, history), [session.profileId, history]);
  const lastSet = resting ? session.loggedSets.at(-1) : undefined;
  const [focused, setFocused] = useState(false);
  const plannedMinutes = useMemo(
    () =>
      session.skippedExerciseIds?.length
        ? sessionMinutes(day, session.skippedExerciseIds)
        : personalMinutes(day, session.profileId, history),
    [day, session.profileId, history, session.skippedExerciseIds],
  );
  const plannedExercises = exercises.filter(
    (e) => !session.skippedExerciseIds?.includes(e.id) || session.loggedSets.some((row) => row.exerciseId === e.id),
  );
  const finish = finishTime(session.startedAt, plannedMinutes, elapsedSeconds, 1 - progress / 100);

  // Retour anticipé placé APRÈS tous les hooks : un retour avant un hook faisait
  // varier le nombre de hooks appelés en fin de séance (React : « Rendered fewer
  // hooks than expected »), ce qui cassait l'écran de bilan.
  if (isComplete)
    return (
      <>
        {renderTopBar()}
        <CompletionFeedback
          session={session}
          profileId={profile}
          history={history}
          onSessionChange={onSessionChange}
          onFinish={onFinish}
        />
      </>
    );

  const showRestIsland = resting && restSeconds > 0 && (restOutOfView || planOpen);

  const sessionHeader = (
    <div className="workout-heading-ligne">
      {annulable ? (
        <div className="serie-validee" key={annulable.id}>
          <span role="status">Série {annulable.numero} validée</span>
          <button
            type="button"
            aria-label={`Annuler la série ${annulable.numero}`}
            onClick={() => {
              setAnnulable(null);
              onUndoSet();
            }}
          >
            Annuler
          </button>
        </div>
      ) : (
        <div className="session-info">
          <p className="eyebrow">{phaseLabel}</p>
          <span className="session-elapsed">
            <Clock size={13} />
            <span className="sr-only">Durée de la séance</span>
            {formatDuration(elapsedSeconds)}
          </span>
        </div>
      )}
      <button
        type="button"
        className="icon-button workout-menu-btn"
        aria-label="Plus d’options"
        onClick={() => setMenuOpen(true)}
      >
        <Ellipsis size={22} />
      </button>
    </div>
  );

  const controls = (
    <section
      className="content workout-content"
      data-focused={focused || undefined}
      ref={workoutPanel}
      data-circuit={circuit ? (resting ? 'rest' : 'active') : undefined}
    >
      {showRestIsland && (
        <button
          type="button"
          className={`rest-island verre${restSeconds <= 5 ? ' alerte' : ''}`}
          onClick={() => {
            setPlanOpen(false);
            restAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }}
        >
          <span className="rest-island-dot" aria-hidden="true" />
          <Timer size={15} />
          <strong>{formatDuration(restSeconds)}</strong>
          <span>repos</span>
          <span className="sr-only">Revenir au chrono</span>
        </button>
      )}
      <div className="workout-heading">
        <h1 key={exercise?.id}>{activeAlternative ? activeAlternative.name : exercise?.name}</h1>
        {activeAlternative && (
          <p className="alternative-active-badge">{`Alternative active · original\u00a0: ${exercise?.name ?? ''}`}</p>
        )}
        <div className="workout-forecast">
          <span>{finish && `Fin estimée à ${finish}`}</span>
          <strong className="session-xp">
            {score.label} · {score.total} XP
          </strong>
          {focused && (
            <button type="button" onClick={() => setFocused(false)}>
              Quitter le mode concentration
            </button>
          )}
        </div>
        <div className="training-tools">
          <button type="button" className="workout-progress" onClick={() => setPlanOpen(true)}>
            <span className="workout-progress-texte">
              Exercice {exercise ? plannedExercises.indexOf(exercise) + 1 : plannedExercises.length} sur{' '}
              {plannedExercises.length}
              {phone && exercise && step.setIndex !== undefined && (
                <span>
                  Série {step.setIndex + 1}/{exercise.sets.length}
                </span>
              )}
              <span className="sr-only"> · voir la liste des exercices</span>
              <b aria-hidden="true">{progress} %</b>
            </span>
            <span className="progress-track" aria-hidden="true">
              <i style={{ transform: `scaleX(${progress / 100})` }} />
            </span>
            {followingName && <span className="workout-following">Puis · {followingName}</span>}
          </button>
          {exercise && !activeAlternative && !resting && !focused && (
            <button type="button" className="technique" onClick={() => openView('demo', exercise.id)}>
              <Video size={18} /> Technique
            </button>
          )}
        </div>
      </div>

      {exercise && prescription && (
        <>
          {/* Le tempo défile avec la page. Figé en haut, son anneau et ses deux
              boutons occupaient environ 330 px sur 844, en plus de la barre de
              validation : la consigne passait dessous, à moitié cachée. Il est
              en tête de colonne, donc visible dès l'arrivée sur la série. */}
          {circuit && !resting && !preparing && !prescription.durationSeconds && <CircuitProgress {...circuit} />}
          {(prescription.durationSeconds || preparing) && !resting ? (
            <ExerciseTimer
              circuit={circuit}
              key={`${stepKey}-${tempo?.phase ?? (prescription.perLeg ? 'left' : 'work')}`}
              exerciseId={exercise.id}
              setIndex={step.setIndex!}
              durationSeconds={preparing ? CHANGE_SECONDS : workSeconds}
              workSeconds={workSeconds}
              nextLabel={circuit && scheduledRest ? `${scheduledRest} s de repos` : autoAdvance ? nextLabel : undefined}
              perLeg={prescription.perLeg}
              setCount={exercise.sets.length}
              initialState={tempo}
              suspended={timerSuspended || planOpen || menuOpen || impossibleOpen}
              onStateChange={onTimerStateChange}
              onDone={finishInterval}
              restartNonce={preparing || !durationDirty ? 0 : timerRestartNonce}
            />
          ) : null}
          {circuit && prescription.durationSeconds && !resting && !tempoReady && (
            <div className="circuit-cue" key={stepKey}>
              <ArrowRight size={22} />
              <div>
                <span>{[target, equipment].filter(Boolean).join(' · ')}</span>
                <strong>Ensuite · {nextLabel}</strong>
              </div>
            </div>
          )}

          {circuit && (resting || (prescription.durationSeconds && !tempoReady)) ? null : (
            <div className={`prescription-card compact${resting ? ' repose' : ''}${justValidated ? ' validee' : ''}`}>
              {/* Décision A du 6 octobre : pendant le repos, la carte de la série
                terminée se réduit à cette seule ligne. Ce qui reste à l'écran est
                ce qui sert — le compte à rebours, ses boutons, et ce qu'il faut
                préparer pour la suite. */}
              {lastSet && (
                <p className="repose-line">
                  <span>
                    Série {lastSet.setIndex + 1} validée
                    {reporte && <span className="report-chip">Reprise</span>}
                  </span>
                  <strong>
                    {[
                      lastSet.actualRepetitions !== undefined ? `${lastSet.actualRepetitions} répétitions` : undefined,
                      lastSet.actualDurationSeconds !== undefined ? `${lastSet.actualDurationSeconds} s` : undefined,
                      lastSet.actualLoadKg !== undefined ? `${formatLoadKg(lastSet.actualLoadKg)} kg` : undefined,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </strong>
                </p>
              )}
              <span className="eyebrow">
                {phaseLabel} · série {step.setIndex! + 1}
                <span>/{exercise.sets.length}</span>
                {reporte && <span className="report-chip">Reprise</span>}
              </span>
              <div className="prescription-main">
                {prescription.durationSeconds ? (
                  <>
                    <strong>{prescription.durationSeconds}</strong>
                    <span>{prescription.perLeg ? 's par jambe' : 'secondes'}</span>
                  </>
                ) : (
                  <>
                    <strong>{prescription.repetitions ?? '—'}</strong>
                    <span>répétitions</span>
                  </>
                )}
                {chargeAffichee !== undefined && <b>{formatLoadKg(chargeAffichee)} kg</b>}
              </div>

              {/* Calculateur de disques par côté avec tare automatique */}
              {prescription.loadKg !== undefined && prescription.loadKg >= 20 && !activeAlternative && (
                <PlateBadge totalLoadKg={currentLoadVal || prescription.loadKg} exerciseId={exercise.id} />
              )}

              {/* Rendue seulement quand elle propose un changement : « garder la
                prescription » prenait 180 px pour ne rien proposer. */}
              {recommendation &&
                recommendation.action !== 'maintain' &&
                prescription.phase !== 'warmup' &&
                !recommendationDismissed && (
                  <div className="coaching-recommendation" role="region" aria-label="Recommandation du coach">
                    <div className="coaching-recommendation-copy">
                      <strong>
                        {recommendation.action === 'increase'
                          ? 'Progression possible'
                          : recommendation.action === 'reduce'
                            ? 'Priorité à la sécurité'
                            : 'Prescription à conserver'}
                      </strong>
                      <span>{recommendation.reason}</span>
                      <small>
                        Confiance{'\u00a0'}:{' '}
                        {recommendation.confidence === 'high'
                          ? 'élevée'
                          : recommendation.confidence === 'medium'
                            ? 'moyenne'
                            : 'prudente'}
                      </small>
                    </div>
                    <div className="coaching-recommendation-actions">
                      {recommendation.action === 'increase' &&
                        (recommendation.suggestedLoadKg !== undefined ||
                          recommendation.suggestedDurationSeconds !== undefined) && (
                          <button
                            type="button"
                            className="coaching-apply-btn"
                            onClick={() => {
                              if (recommendation.suggestedLoadKg !== undefined && !loadDirty)
                                setLoad(String(recommendation.suggestedLoadKg));
                              if (recommendation.suggestedDurationSeconds !== undefined && !durationDirty) {
                                setDuration(String(recommendation.suggestedDurationSeconds));
                                // La durée conseillée remplace la prescription : le
                                // chrono la prend, sinon il garderait l'ancienne.
                                setEditedStep(stepKey);
                                setTimerRestartNonce((value) => value + 1);
                              }
                            }}
                          >
                            Appliquer à cette séance
                          </button>
                        )}
                      <button
                        type="button"
                        className="coaching-keep-btn"
                        onClick={() => setRecommendationDismissed(true)}
                      >
                        Garder la prescription
                      </button>
                    </div>
                  </div>
                )}

              {/* Surcharge progressive conseillée : par l'aisance, ou parce qu'elle a été demandée */}
              {progression && prescription.phase !== 'warmup' && !recommendation && (
                <div className="progression-hint-banner">
                  <span className="prog-pill">{progression.source === 'demande' ? 'Ta consigne' : 'Défi coach'}</span>
                  <span>
                    {progression.source === 'demande' ? (
                      <>
                        Tu avais demandé à charger plus : <strong>{progression.suggestedLoadKg} kg</strong> (+
                        {progression.incrementKg} kg)
                      </>
                    ) : (
                      <>
                        Objectif suggéré : <strong>{progression.suggestedLoadKg} kg</strong> (+{progression.incrementKg}{' '}
                        kg)
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    className="prog-apply-btn"
                    onClick={() => {
                      setLoad(progression.suggestedLoadKg.toString());
                      setLoadDirty(true);
                    }}
                  >
                    Appliquer
                  </button>
                </div>
              )}

              {/* Demande d'allègement : la charge prescrite ne bouge pas, mais on le dit */}
              {allegementDemande && prescription.phase !== 'warmup' && (
                <p className="progression-allgement">
                  Tu as demandé d’alléger la dernière fois. La charge reste celle du coach : soigne la technique et
                  arrête la série dès que l’effort dépasse 8 sur 10.
                </p>
              )}

              {/* Montée en gamme conseillée (Warm-up Ramp-up) */}
              {warmupSteps.length > 0 && prescription.phase !== 'warmup' && step.setIndex === 0 && (
                <div className="warmup-ramp-wrapper">
                  <button
                    type="button"
                    className="warmup-ramp-toggle"
                    onClick={() => setShowWarmupRamp((v) => !v)}
                    aria-expanded={showWarmupRamp}
                  >
                    <span>
                      <Bolt size={16} /> Montée en gamme conseillée ({warmupSteps.length} paliers)
                    </span>
                    <small>{showWarmupRamp ? 'Masquer' : 'Afficher'}</small>
                  </button>
                  {showWarmupRamp && (
                    <div className="warmup-ramp-list">
                      {warmupSteps.map((ws) => (
                        <div key={ws.stepIndex} className="warmup-ramp-step">
                          <div className="warmup-ramp-info">
                            <span className="warmup-ramp-badge">
                              Palier {ws.stepIndex} · {ws.percentage}%
                            </span>
                            <strong>
                              {formatLoadKg(ws.loadKg)} kg × {ws.repetitions} réps
                            </strong>
                            <small>
                              {ws.purpose} · Repos {ws.restSeconds}s
                            </small>
                          </div>
                          <button
                            type="button"
                            className="warmup-ramp-apply-btn"
                            onClick={() => {
                              setLoad(ws.loadKg.toString());
                              setLoadDirty(true);
                            }}
                            title="Charger ce palier"
                          >
                            Tester
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {(exercise.notes || equipment) && <p>{exercise.notes ?? equipment}</p>}
              {recommendation?.action === 'maintain' &&
                exercise.kind !== 'warmup' &&
                exercise.kind !== 'cooldown' &&
                !recommendation.signals.includes('missing-history') &&
                prescription.phase !== 'warmup' &&
                !resting &&
                !focused && (
                  <details className="coach-reason" key={stepKey}>
                    <summary>Pourquoi garder cet objectif ?</summary>
                    <p>{recommendation.reason}</p>
                  </details>
                )}
            </div>
          )}

          {/* Pendant le repos, le compte à rebours passe en tête (décision du
              6 octobre). Sa place mesurée était à 804 px sur un écran de 844, et
              il disparaissait entièrement sous la ligne de flottaison en 390 × 620.
              Il monte dans le DOM, pas seulement à l'écran : un `order` CSS donne
              le bon dessin et laisse l'ordre de lecture faux. */}
          {resting && exercise ? (
            <div ref={restAnchorRef} className="rest-cockpit-container">
              <RestTimer
                circuit={circuit}
                target={prescription.durationSeconds ? 'Départ auto' : 'Récupération'}
                exerciseId={exercise.id}
                setIndex={step.setIndex!}
                seconds={restSeconds}
                initialState={matchingTimer?.kind === 'rest' ? matchingTimer : undefined}
                suspended={circuitDay ? timerSuspended || planOpen || menuOpen || impossibleOpen : Boolean(modalOpen)}
                onStateChange={onTimerStateChange}
                onDone={(manuel) => onTimerDone('rest', manuel)}
              />

              {!circuit && exercise && prescription && (
                <div className="rest-next-preview-card" role="group" aria-label="À préparer pendant ton repos">
                  <div className="rest-next-header">
                    <span className="rest-next-badge">Prochaine série</span>
                    <span className="rest-next-series">Série {(step.setIndex ?? 0) + 1}</span>
                  </div>
                  <div className="rest-next-name">{exercise.name}</div>
                  <div className="rest-next-meta">
                    <span className="rest-next-remaining">
                      {remainingForExercise > 1
                        ? `${remainingForExercise} séries restantes`
                        : remainingForExercise === 1
                          ? 'Dernière série de l’exercice'
                          : ''}
                    </span>
                    <span className="rest-next-target">
                      {prescription.durationSeconds !== undefined
                        ? `${prescription.durationSeconds} s${prescription.perLeg ? ' par jambe' : ''}`
                        : prescription.repetitions !== undefined
                          ? `${prescription.repetitions} répétitions`
                          : (prescription.loadLabel ?? '')}
                    </span>
                  </div>
                  {chargeAffichee !== undefined && (
                    <div className="rest-next-prep">
                      <span className="rest-next-load">
                        Charge prévue :{' '}
                        <strong>
                          <NombreAnime
                            valeur={chargeAffichee}
                            decimals={Number.isInteger(chargeAffichee) ? 0 : 1}
                            suffixe="kg"
                          />
                        </strong>
                      </span>
                      <PlateBadge totalLoadKg={chargeAffichee} exerciseId={exercise.id} />
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : circuitRunning ? (
            <div className="circuit-auto">
              <span aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              Enchaînement automatique
            </div>
          ) : (
            <div className="log-card compact">
              <div className="log-card-heading">
                <span>Ta performance</span>
                <small>
                  {autoAdvance && tempo?.started && !tempoReady
                    ? 'Enchaînement automatique'
                    : prescription.durationSeconds && !tempoReady
                      ? 'Lance le chrono, ou valide directement'
                      : 'Ajuste si besoin, puis valide'}
                </small>
              </div>

              {/* Repère de la dernière fois : visible juste au-dessus du champ,
                  avec l'écart par rapport à la charge saisie. */}
              {ghostPerf && ghostSummary && (
                <div className="ghost-perf-strip">
                  <Repeat size={14} className="ghost-icon" />
                  <span className="ghost-perf-text">
                    Dernière fois{'\u00a0'}: <strong>{ghostSummary}</strong>
                  </span>
                  {ghostDelta && (
                    <span className={`ghost-delta${ghostDelta.atParity ? ' at-parity' : ''}`}>{ghostDelta.label}</span>
                  )}
                </div>
              )}

              {/* Chemin rapide : la valeur principale et la charge, chacune avec
                  deux grands boutons ronds. Les paliers fins sont repliés. */}
              <div className="stepper-rapide">
                {prescription.durationSeconds ? (
                  <div className="stepper-group">
                    <span className="stepper-label">
                      {prescription.perLeg ? 'Durée par jambe (secondes)' : 'Durée (secondes)'}
                    </span>
                    <div className="stepper-controls">
                      <button type="button" className="step-btn" aria-label="Retirer 5 secondes" {...holdDurationMinus}>
                        <Minus size={22} />
                      </button>
                      <input
                        aria-label={prescription.perLeg ? 'Durée par jambe (secondes)' : 'Durée (secondes)'}
                        inputMode="numeric"
                        className="stepper-input"
                        value={duration}
                        aria-invalid={invalidDuration}
                        onChange={(e) => {
                          setDuration(e.target.value);
                          setEditedStep(stepKey);
                          setTimerRestartNonce((value) => value + 1);
                        }}
                      />
                      <button type="button" className="step-btn" aria-label="Ajouter 5 secondes" {...holdDurationPlus}>
                        <Plus size={22} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="stepper-group">
                    <span className="stepper-label">Répétitions</span>
                    <div className="stepper-controls">
                      <button type="button" className="step-btn" aria-label="Retirer une répétition" {...holdRepsMinus}>
                        <Minus size={22} />
                      </button>
                      <input
                        aria-label="Répétitions réalisées"
                        inputMode="numeric"
                        className="stepper-input"
                        value={reps}
                        maxLength={3}
                        aria-invalid={invalidReps}
                        placeholder="0–200"
                        onChange={(e) => setReps(e.target.value)}
                      />
                      <button type="button" className="step-btn" aria-label="Ajouter une répétition" {...holdRepsPlus}>
                        <Plus size={22} />
                      </button>
                    </div>
                  </div>
                )}

                {prescription.loadKg !== undefined && (
                  <div className="stepper-group">
                    <span className="stepper-label">Charge (kg)</span>
                    <div className="stepper-controls">
                      <button
                        type="button"
                        className="step-btn pas-grand"
                        aria-label={`Diminuer la charge de ${etiquettePalier(paliers.grand)} kg`}
                        {...holdLoadGrandMinus}
                      >
                        −{etiquettePalier(paliers.grand)}
                      </button>
                      <input
                        aria-label="Charge (kg)"
                        inputMode="decimal"
                        className="stepper-input"
                        value={load}
                        aria-invalid={invalidLoad}
                        onChange={(e) => {
                          setLoad(e.target.value);
                          setLoadDirty(true);
                        }}
                      />
                      <button
                        type="button"
                        className="step-btn pas-grand"
                        aria-label={`Augmenter la charge de ${etiquettePalier(paliers.grand)} kg`}
                        {...holdLoadGrandPlus}
                      >
                        +{etiquettePalier(paliers.grand)}
                      </button>
                    </div>
                    {!isAlternativeActive && prescription.phase !== 'warmup' && (
                      <LoadRanks
                        profile={session.profileId}
                        history={history}
                        current={session}
                        preview={{ id: exercise.id, kg: currentLoadVal }}
                      />
                    )}
                  </div>
                )}
              </div>

              {prescription.loadKg !== undefined && (
                <>
                  <button
                    type="button"
                    className="reglages-fins-toggle"
                    aria-expanded={advancedInputsOpen}
                    aria-controls="workout-advanced-inputs"
                    onClick={() => setAdvancedInputsOpen((open) => !open)}
                  >
                    Réglages fins
                    <ChevronDown size={18} />
                  </button>
                  <div id="workout-advanced-inputs" className="reglages-fins" hidden={!advancedInputsOpen}>
                    <span className="stepper-label">Palier fin</span>
                    <div className="reglages-fins-pas">
                      <button
                        type="button"
                        className="step-btn pas-fin"
                        aria-label={`Diminuer la charge de ${etiquettePalier(paliers.fin)} kg`}
                        {...holdLoadFinMinus}
                      >
                        −{etiquettePalier(paliers.fin)} kg
                      </button>
                      <button
                        type="button"
                        className="step-btn pas-fin"
                        aria-label={`Augmenter la charge de ${etiquettePalier(paliers.fin)} kg`}
                        {...holdLoadFinPlus}
                      >
                        +{etiquettePalier(paliers.fin)} kg
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
          {exercise && prescription && (
            <SessionTools
              key={`tools-${exercise.id}`}
              ex={exercise}
              session={session}
              history={history}
              idx={step.setIndex ?? 0}
              load={chargeAffichee}
              resting={resting}
              alternate={isAlternativeActive}
              focused={focused}
            />
          )}
        </>
      )}

      {/* Pendant le repos, la carte « PROCHAINE SÉRIE » dit déjà ce qui vient, et
          de plus près : deux repères simultanés pour la même question, c'est un
          de trop — c'est exactement là que la lecture décroche. */}
      {circuit && resting && (
        <div className="circuit-cue" key={`${stepKey}-${resting}`}>
          <ArrowRight size={22} />
          <div>
            <span>À préparer</span>
            <strong>{[target, equipment].filter(Boolean).join(' · ')}</strong>
          </div>
        </div>
      )}
      {resting || followingName === nextLabel || (circuit && prescription?.durationSeconds && !tempoReady) ? null : (
        <div className="next-hint">
          <ArrowRight size={16} /> Ensuite{'\u00a0'}: {nextLabel}
        </div>
      )}

      {/* Le seul élément collé de l'écran : la barre de verre de validation.
          Tant que le chrono du tempo n'est pas écoulé, c'est lui l'action
          principale ; la validation reste possible, en second plan. */}
      {exercise && prescription && !resting && !circuitRunning && (
        <div className="barre-validation verre">
          {inputError && (
            <span role="alert" className="input-error">
              {inputError}
            </span>
          )}
          <button
            type="button"
            className={`primary-button full action-bar${prescription.durationSeconds && !tempoReady ? ' en-attente' : ''}${justValidated ? ' validee' : ''}`}
            onClick={() => void handleCompleteSet()}
            disabled={isSubmitting || !!inputError}
          >
            <Check size={20} weight="bold" className={justValidated ? 'check-trace' : undefined} />{' '}
            {justValidated
              ? 'Série validée'
              : isSubmitting
                ? 'Enregistrement…'
                : autoAdvance && tempo?.started && !tempoReady
                  ? 'Valider la série manuellement'
                  : 'Valider la série'}
            {!justValidated && !isSubmitting && !prescription.durationSeconds && !invalidReps && reps.trim() !== '' && (
              <span aria-hidden="true" className="validated-reps">
                · {reps} rép.
              </span>
            )}
          </button>
        </div>
      )}

      <ImpossibleSheet
        open={impossibleOpen}
        onOpenChange={setImpossibleOpen}
        exerciseName={activeAlternative ? activeAlternative.name : (exercise?.name ?? '')}
        alternativeDisponible={Boolean(exercise && equipmentAlternatives[exercise.id] && !activeAlternative)}
        onDefer={onDeferExercise}
        onAlternative={() => {
          if (exercise) onAlternative(exercise.id);
        }}
        onSkip={onSkipExercise}
      />

      <SessionPlanSheet
        open={planOpen}
        onOpenChange={setPlanOpen}
        dayName={day.name}
        exercises={plannedExercises}
        loggedSets={session.loggedSets}
        currentExerciseIndex={exercise ? plannedExercises.indexOf(exercise) : undefined}
        deferredIds={session.deferredExerciseIds}
        onJumpToExercise={(identifiant) => {
          onJumpToExercise(identifiant);
          setPlanOpen(false);
        }}
        onSessionChange={(loggedSets) =>
          onSessionChange?.({ ...session, loggedSets, updatedAt: new Date().toISOString() })
        }
      />

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent className="action-sheet" onClose={() => setMenuOpen(false)}>
          <SheetHeader>
            <SheetTitle>{activeAlternative ? activeAlternative.name : (exercise?.name ?? 'Séance')}</SheetTitle>
            <SheetDescription>Options de l’exercice en cours</SheetDescription>
          </SheetHeader>
          <div className="liste-groupee">
            <button
              type="button"
              className="liste-ligne"
              aria-pressed={focused}
              onClick={choisirOption(() => setFocused(!focused))}
            >
              <Bolt size={20} />
              <span>Mode concentration</span>
              {focused && <Check size={18} />}
            </button>
            {exercise && tutorials[exercise.id] && (
              <button type="button" className="liste-ligne" onClick={choisirOption(() => onTutorial(exercise.id))}>
                <Video size={20} />
                <span>Tutoriel</span>
                <ChevronRight size={16} className="liste-chevron" />
              </button>
            )}
            {exercise && (
              <button type="button" className="liste-ligne" onClick={choisirOption(() => onOpenExercise(exercise.id))}>
                <ChartLine size={20} />
                <span>Fiche du mouvement</span>
                <ChevronRight size={16} className="liste-chevron" />
              </button>
            )}
            {exercise && exercise.kind !== 'cooldown' && (
              <button type="button" className="liste-ligne" onClick={choisirOption(() => setImpossibleOpen(true))}>
                <Barbell size={20} />
                <span>Je ne peux pas faire cet exercice</span>
                <ChevronRight size={16} className="liste-chevron" />
              </button>
            )}
            {session.loggedSets.length > 0 && (
              <button type="button" className="liste-ligne" onClick={choisirOption(onUndoSet)}>
                <Undo size={20} />
                <span>Annuler la dernière série</span>
                <ChevronRight size={16} className="liste-chevron" />
              </button>
            )}
            {exercise && activeAlternative && onRevertAlternative && (
              <button
                type="button"
                className="liste-ligne"
                onClick={choisirOption(() => onRevertAlternative(exercise.id))}
              >
                <Repeat size={20} />
                <span>Revenir à la machine</span>
                <ChevronRight size={16} className="liste-chevron" />
              </button>
            )}
            <button type="button" className="liste-ligne" onClick={choisirOption(() => setPlanOpen(true))}>
              <List size={20} />
              <span>Voir le plan de séance</span>
              <ChevronRight size={16} className="liste-chevron" />
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
  return (
    <>
      {renderTopBar(sessionHeader)}
      <aside className="training-meter" aria-hidden="true">
        <span>{day.subtitle}</span>
        <strong>{day.name}</strong>
        <div className="training-gauge">
          <svg viewBox="0 0 200 200" fill="none" stroke="currentColor" aria-hidden="true">
            <circle cx="100" cy="100" r="95" pathLength="300" strokeDasharray="1 4" strokeWidth="5" />
            <circle cx="100" cy="100" r="84" strokeWidth="9" />
            <circle
              cx="100"
              cy="100"
              r="84"
              strokeWidth="9"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={100 - progress}
            />
          </svg>
          <b>
            <NombreAnime valeur={progress} decimals={0} />
             %
          </b>
          <span>
            {completedInDay} / {totalSets} séries
          </span>
        </div>
      </aside>
      {controls}
    </>
  );
}

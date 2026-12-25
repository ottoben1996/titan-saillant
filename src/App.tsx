import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { BottomNav, type Screen } from './components/layout/BottomNav';
import { TopBar } from './components/layout/TopBar';
import { AlternativeModal } from './components/modals/AlternativeModal';
import { EnergyCheckinModal, type EnergyLevel } from './components/modals/EnergyCheckinModal';
import { ExerciseSheet } from './components/modals/ExerciseSheet';
import { ExitWorkoutDialog } from './components/modals/ExitWorkoutDialog';
import { TutorialModal } from './components/modals/TutorialModal';
import { FollowupScreen } from './components/screens/FollowupScreen';
import { HistoryScreen } from './components/screens/HistoryScreen';
import { HomeScreen, profileLabels } from './components/screens/HomeScreen';
import { ProfileChooser } from './components/screens/ProfileChooser';
import { ProgressionScreen } from './components/screens/ProgressionScreen';
import { SettingsScreen } from './components/screens/SettingsScreen';

import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { Check } from './components/ui/Icons';
import { useSensEcran } from './components/ui/transitionEcran';
import { useEnTeteReplie } from './components/ui/useEnTeteReplie';
import { useRetourAuBord } from './components/ui/useRetourAuBord';
import { lancerTransitionVue } from './components/ui/viewTransition';
import { equipmentAlternatives } from './domain/alternatives';
import type { WeeklyMeasurement } from './domain/measurements';
import type { AccentId } from './domain/palettes';
import { getProgram as getProgram1 } from './domain/programs';
import { getProgram3 } from './domain/program3';
import { tutorials } from './domain/tutorials';
import type {
  ManualDurationOverrides,
  ManualLoadOverrides,
  ProfileId,
  SessionTimerState,
  WorkoutDay,
  WorkoutSession,
} from './domain/types';
import { preference, saveAutomatically } from './performance/phone';
import type { Panel } from './performance/Studio';
import { enregistrerAccent, lireAccent } from './storage/accentPreference';
import { telechargerSauvegarde } from './storage/backupFile';
import { etatSauvegarde, reporterSauvegarde } from './storage/backupReminder';
import { db } from './storage/db';
import {
  readLocalStorage,
  removeLocalStorage,
  STORAGE_UNAVAILABLE_MESSAGE,
  withStorageGuard,
  writeLocalStorage,
} from './storage/guard';
import { enregistrerDureesPersonnalisees, lireDureesPersonnalisees } from './storage/manualDurations';
import { enregistrerChargesPersonnalisees, lireChargesPersonnalisees } from './storage/manualLoads';
import { listMeasurements, saveMeasurement, seedMeasurementsIfEmpty } from './storage/measurementRepository';
import { demanderPersistance } from './storage/persistance';
import { enregistrerSemaineProgramme, lireSemaineProgramme } from './storage/programWeek';
import { enregistrerProgrammeEdition, lireProgrammeEdition, type ProgramEdition } from './storage/programSelection';
import { deleteSession, getActiveSession, listSessions, saveSession } from './storage/sessionRepository';
import { playTimerChime, timerTitle, vibrateCourt, vibrateTimer } from './workout/alerts';
import { serieAssiduite } from './workout/assiduite';
import { restAfter, restoreSessionTimer, timerAfterRest, timerAfterSet } from './workout/intervals';
import {
  completeSet,
  createRunner,
  deferExercise,
  getNextStep,
  getWorkoutExercises,
  jumpToExercise,
  skipExercise,
  undoLastSet,
} from './workout/runner';
import { totalsForWeek } from './workout/summary';

const LoadsScreen = lazy(async () => ({ default: (await import('./components/screens/LoadsScreen')).LoadsScreen }));
const WorkoutScreen = lazy(async () => ({
  default: (await import('./components/screens/WorkoutScreen')).WorkoutScreen,
}));
const Studio = lazy(() => import('./performance/Studio'));
const profileKey = 'coach-active-profile';
const BilanScreen = lazy(async () => ({ default: (await import('./components/screens/BilanScreen')).BilanScreen }));
const BlockReviewScreen = lazy(async () => ({
  default: (await import('./components/screens/BlockReviewScreen')).BlockReviewScreen,
}));
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export default function App() {
  const [profile, setProfile] = useState<ProfileId | null>(() => {
    const saved = readLocalStorage(profileKey, () => undefined);
    return saved === 'ottman' || saved === 'laura' ? saved : null;
  });
  const [programEdition, setProgramEdition] = useState<ProgramEdition>(() =>
    profile ? lireProgrammeEdition(profile) : 1,
  );
  const getSelectedProgram = (
    id: ProfileId,
    week = 1,
    loads?: ManualLoadOverrides,
    durations?: ManualDurationOverrides,
  ) => (programEdition === 3 ? getProgram3(id, week, loads, durations) : getProgram1(id, week, loads, durations));

  /**
   * L'accent de l'application suit le profil actif : corail pour Ottman, lilas
   * pastel pour Laura. Tout passe par l'attribut `data-profile` sur <html> et
   * les variables CSS — les composants n'ont rien à savoir du profil.
   * La couleur de la barre système suit aussi, sinon le navigateur garderait
   * le corail au-dessus d'une interface lilas.
   */
  /** Couleur d'affichage du profil actif, choisie dans les réglages. */
  const [accent, setAccent] = useState<AccentId>(() => (profile ? lireAccent(profile) : 'corail'));

  useEffect(() => {
    const root = document.documentElement;
    if (profile) {
      root.dataset.profile = profile;
      // La couleur choisie dans les réglages prend le pas sur celle du profil.
      root.dataset.accent = accent;
    } else {
      delete root.dataset.profile;
      delete root.dataset.accent;
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const accentApplique = getComputedStyle(root).getPropertyValue('--accent').trim();
      if (accentApplique) meta.setAttribute('content', accentApplique);
    }
  }, [profile, accent]);

  /** À chaque changement de profil, on reprend la couleur que ce profil a choisie. */
  useEffect(() => {
    if (profile) {
      setAccent(lireAccent(profile));
      setProgramEdition(lireProgrammeEdition(profile));
    }
  }, [profile]);

  const changerAccent = (choisi: AccentId) => {
    lancerTransitionVue(
      () => {
        setAccent(choisi);
        if (profile) enregistrerAccent(profile, choisi);
      },
      { onde: true },
    );
  };

  const [screen, setScreen] = useState<Screen>('home');
  /** Points hebdomadaires du profil actif, du plus ancien au plus récent. */
  const [measurements, setMeasurements] = useState<WeeklyMeasurement[]>([]);
  /** Semaine ouverte dans le bilan imprimable. */
  const [bilanTarget, setBilanTarget] = useState<WeeklyMeasurement | null>(null);
  const [selectedDay, setSelectedDay] = useState<WorkoutDay | null>(null);
  const [panel, showPanel] = useState<Panel | null>(null);
  const [omitted, omit] = useState<string[]>([]);
  const [pendingDay, setPendingDay] = useState<WorkoutDay | null>(null);
  const [restMultiplier, setRestMultiplier] = useState<number>(1.0);
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const [history, setHistory] = useState<WorkoutSession[]>([]);
  /** Semaine de charges choisie pour les prochaines séances du profil. */
  const [programWeek, setProgramWeek] = useState(1);
  /** Surcharges de charges du profil actif, séparées des séances enregistrées. */
  const [manualLoads, setManualLoads] = useState<ManualLoadOverrides>({});
  const [manualDurations, setManualDurations] = useState<ManualDurationOverrides>({});
  const [manualLoadsProfile, setManualLoadsProfile] = useState<ProfileId | null>(null);

  /**
   * Faut-il proposer une sauvegarde ? La décision appartient au module de
   * rappel : huit séances minimum, une fois par mois, et une semaine de silence
   * après un « plus tard ».
   */
  useEffect(() => {
    if (!profile) {
      setRappelSauvegarde({ proposer: false });
      return;
    }
    const terminees = history.filter((item) => item.completedAt).length;
    setRappelSauvegarde(etatSauvegarde(profile, terminees));
  }, [profile, history]);

  const exporterSauvegarde = async () => {
    if (!profile) return;
    const lance = await telechargerSauvegarde(profile);
    if (!lance) {
      // Le rappel reste armé : mieux vaut relancer la personne que la laisser
      // croire couverte par un fichier qui n'existe pas.
      setNotice('Export impossible sur ce navigateur. Réessaie depuis Safari ou Chrome.');
      window.setTimeout(() => setNotice(''), 5000);
      return;
    }
    setRappelSauvegarde({ proposer: false });
    setNotice('Sauvegarde exportée.');
    window.setTimeout(() => setNotice(''), 3500);
  };

  const reporterSauvegardePlusTard = () => {
    if (!profile) return;
    reporterSauvegarde(profile);
    setRappelSauvegarde({ proposer: false });
  };

  const [tutorialId, setTutorialId] = useState<string | null>(null);
  const [alternativeId, setAlternativeId] = useState<string | null>(null);
  /** Fiche de progression ouverte : un mouvement, son historique, sa courbe. */
  const [exerciseSheetId, setExerciseSheetId] = useState<string | null>(null);
  const [restSeconds, setRestSeconds] = useState(0);
  const [isResting, setIsResting] = useState(false);
  const [notice, setNotice] = useState('');
  /** Rappel de sauvegarde : proposé seulement quand les données valent la peine. */
  /** Faux jusqu'à la première lecture de l'historique. */
  const [historiqueCharge, setHistoriqueCharge] = useState(false);
  const [rappelSauvegarde, setRappelSauvegarde] = useState<{ proposer: boolean; joursDepuisExport?: number }>({
    proposer: false,
  });
  const [exitPromptOpen, setExitPromptOpen] = useState(false);

  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [offlineReady, setOfflineReady] = useState(false);
  const [serviceWorkerReady, setServiceWorkerReady] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  );

  const [storageMessage, setStorageMessage] = useState('');
  const profileGeneration = useRef(0);
  const [updateReady, setUpdateReady] = useState(false);
  const [confirmSwitchOpen, setConfirmSwitchOpen] = useState(false);
  const [abandonOpen, setAbandonOpen] = useState(false);
  const [sessionToDelete, setSessionToDelete] = useState<string | null>(null);
  const [deletedSession, setDeletedSession] = useState<WorkoutSession | null>(null);

  const onStorageFailure = () => setStorageMessage(STORAGE_UNAVAILABLE_MESSAGE);

  // La barre du haut se pose et le grand titre s'efface : tout est du CSS,
  // piloté par un attribut sur la racine.
  useEnTeteReplie();

  /** Ce qu'un lecteur d'écran annonce quand on change d'écran. */
  const libellesEcran: Record<Screen, string> = {
    home: 'Aujourd’hui',
    workout: 'Séance en cours',
    history: 'Historique',
    progression: 'Tendances',
    followup: 'Points du samedi',
    bilan: 'Bilan de la semaine',
    block: 'Revue de bloc',
    settings: 'Profil',
    loads: 'Programme',
  };
  const libelleEcran = `${profile === 'laura' ? 'Espace de Laura' : profile === 'ottman' ? 'Espace d\u2019Ottman' : 'Choix du profil'}, ${libellesEcran[screen] ?? ''}`;

  const persist = (sessionToSave: WorkoutSession) =>
    void withStorageGuard(saveSession(sessionToSave), onStorageFailure, undefined);

  const restoreWorkout = (active: WorkoutSession, day?: WorkoutDay) => {
    const restored = restoreSessionTimer(active, day);
    const rest = restored.activeTimer?.kind === 'rest' ? restored.activeTimer.remainingSeconds : 0;
    setSession(restored);
    setRestSeconds(rest);
    setIsResting(rest > 0);
    if (active.activeTimer?.kind === 'rest' && restored.activeTimer?.kind !== 'rest') persist(restored);
    if (day) {
      setSelectedDay(day);
      setScreen('workout');
    }
  };

  const refreshHistory = async (id: ProfileId, generation = profileGeneration.current) => {
    const nextHistory = await withStorageGuard(listSessions(id), onStorageFailure, []);
    if (generation !== profileGeneration.current) return;
    setHistory(nextHistory);
    setHistoriqueCharge(true);
  };

  useEffect(() => {
    const generation = ++profileGeneration.current;
    if (!profile) {
      setManualLoads({});
      setManualDurations({});
      setManualLoadsProfile(null);
      setSelectedDay(null);
      return;
    }
    setManualLoads({});
    setManualDurations({});
    setManualLoadsProfile(null);
    setSelectedDay(null);
    const week = lireSemaineProgramme(profile);
    setProgramWeek(week);
    setHistoriqueCharge(false);
    void refreshHistory(profile, generation);
    void (async () => {
      const loads = await withStorageGuard(lireChargesPersonnalisees(profile), onStorageFailure, {});
      const durations = await withStorageGuard(lireDureesPersonnalisees(profile), onStorageFailure, {});
      const nextMeasurements = await withStorageGuard(
        seedMeasurementsIfEmpty(profile).then(() => listMeasurements(profile)),
        onStorageFailure,
        [],
      );
      const active = await withStorageGuard(getActiveSession(profile), onStorageFailure, undefined);
      if (generation !== profileGeneration.current) return;
      setManualLoads(loads);
      setManualLoadsProfile(profile);
      setManualDurations(durations);
      setMeasurements(nextMeasurements);
      if (!active) {
        setSession(null);
        return;
      }
      if (active.completedAt || active.abandonedAt) {
        setSession(null);
        return;
      }
      const prog = getSelectedProgram(profile, active.programWeek ?? week, loads, durations);
      const day = prog.days.find((item) => item.id === active.dayId);
      restoreWorkout(active, day);
    })();
  }, [profile]);

  useEffect(() => {
    const onOfflineReady = () => setOfflineReady(true);
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('coach-offline-ready', onOfflineReady);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready.then(() => setServiceWorkerReady(true));
    }
    return () => {
      window.removeEventListener('coach-offline-ready', onOfflineReady);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  useEffect(() => {
    // L'application signale au service worker qu'une séance est en cours :
    // une mise à jour attend alors au lieu de recharger l'écran.
    document.documentElement.dataset.coachBusy = screen === 'workout' ? 'true' : 'false';
  }, [screen]);

  useEffect(() => {
    const root = document.documentElement;
    if (screen === 'workout' && isResting) {
      root.dataset.ambiance = 'repos';
    } else if (profile && screen !== 'workout' && totalsForWeek(history, new Date()).sessions >= 4) {
      root.dataset.ambiance = 'complet';
    } else {
      delete root.dataset.ambiance;
    }
  }, [screen, isResting, profile, history]);

  useEffect(() => {
    const onUpdatePending = () => setUpdateReady(true);
    window.addEventListener('coach-update-pending', onUpdatePending);
    return () => window.removeEventListener('coach-update-pending', onUpdatePending);
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  /**
   * La séance courante et la sauvegarde, lues par référence.
   *
   * L'effet `pagehide` avait `session` en dépendance — or `session` est remplacé à
   * chaque publication du chrono : l'abonnement était donc défait puis refait une
   * fois par seconde pendant toute la séance, pour rien.
   */
  const sessionRef = useRef<WorkoutSession | null>(null);
  sessionRef.current = session;
  const persistRef = useRef(persist);
  persistRef.current = persist;

  useEffect(() => {
    const persistBeforePageHide = () => {
      const courante = sessionRef.current;
      if (courante) persistRef.current({ ...courante, updatedAt: new Date().toISOString() });
    };
    window.addEventListener('pagehide', persistBeforePageHide);
    return () => window.removeEventListener('pagehide', persistBeforePageHide);
  }, []);

  const [options, changed] = useState(0);
  const keepAwake = profile && preference(profile, 'keep') && screen === 'workout' && !session?.completedAt;
  useEffect(() => {
    const refresh = () => changed((n) => n + 1);
    const open = (e: Event) => showPanel((e as CustomEvent<Panel>).detail);
    const message = (e: Event) => {
      setNotice((e as CustomEvent<string>).detail);
      window.setTimeout(() => setNotice(''), 4000);
    };
    window.addEventListener('coach-options', refresh);
    window.addEventListener('coach-studio', open);
    window.addEventListener('coach-message', message);
    return () => {
      window.removeEventListener('coach-options', refresh);
      window.removeEventListener('coach-studio', open);
      window.removeEventListener('coach-message', message);
    };
  }, []);
  useEffect(() => {
    document.documentElement.toggleAttribute('data-still', !!profile && preference(profile, 'motion'));
  }, [profile, options]);
  useEffect(() => {
    window.Coach6?.awake(Boolean(keepAwake));
    return () => window.Coach6?.awake(false);
  }, [keepAwake]);
  const timer = session?.activeTimer;
  useEffect(() => {
    const notify =
      profile &&
      screen === 'workout' &&
      preference(profile, 'rest') &&
      timer?.kind === 'rest' &&
      !timer.paused &&
      !panel;
    window.Coach6?.rest(notify ? timer.remainingSeconds : 0);
  }, [profile, screen, timer, panel, options]);
  // Wake Lock résilient avec ré-acquisition automatique
  useEffect(() => {
    if (!keepAwake || window.Coach6) return;
    let released = false;
    let sentinel: {
      release: () => Promise<void>;
      addEventListener?: (type: string, listener: () => void) => void;
      removeEventListener?: (type: string, listener: () => void) => void;
    } | null = null;

    const requestWakeLock = async () => {
      const wakeLock = (
        navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<typeof sentinel> };
        }
      ).wakeLock;

      if (!wakeLock || document.visibilityState !== 'visible' || released) return;
      try {
        sentinel = await wakeLock.request('screen');
        if (released) {
          await sentinel?.release();
          return;
        }
        sentinel?.addEventListener?.('release', () => {
          sentinel = null;
          if (!released && document.visibilityState === 'visible') {
            void requestWakeLock();
          }
        });
      } catch {
        /* économie d'énergie */
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void requestWakeLock();
    };

    void requestWakeLock();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onVisibility);

    return () => {
      released = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onVisibility);
      const current = sentinel;
      sentinel = null;
      if (current) void current.release();
    };
  }, [keepAwake]);

  /**
   * Enregistrement d'un point hebdomadaire.
   *
   * L'état est mis à jour tout de suite, l'écriture en base suit : une semaine
   * revalidée remplace la précédente, jamais ne la duplique.
   */
  const saveFollowup = (measurement: WeeklyMeasurement) => {
    setMeasurements((current) =>
      [...current.filter((item) => item.id !== measurement.id), measurement].sort((a, b) =>
        a.cycle === b.cycle ? a.week - b.week : a.cycle - b.cycle,
      ),
    );
    void withStorageGuard(saveMeasurement(measurement), onStorageFailure, undefined);
  };

  const posterOrigin = useRef<DOMRect | null>(null);
  const chooseProfile = (next: ProfileId, origin: DOMRect) => {
    writeLocalStorage(profileKey, next, onStorageFailure);
    posterOrigin.current = origin;
    setAccent(lireAccent(next));
    setProfile(next);
    setScreen('home');
    setSession(null);
    setExerciseSheetId(null);
    // Demande faite ici, depuis un geste : hors geste, le navigateur refuse sans
    // le dire. Sans cette demande, l'origine reste évictable, et les mois
    // d'entraînement ne tiennent qu'à la clémence du navigateur.
    void demanderPersistance();
  };

  /**
   * Après une restauration, tout doit être relu : la base et l'écran divergent
   * sinon, et la personne croit l'import raté — puis ressaisit ou écrase ses
   * points. `refreshHistory` ne relit que l'historique.
   */
  const rechargerApresImport = async (id: ProfileId) => {
    const generation = ++profileGeneration.current;
    await refreshHistory(id, generation);
    if (generation !== profileGeneration.current) return;
    const week = lireSemaineProgramme(id);
    const [loads, durations, measurements, active] = await Promise.all([
      withStorageGuard(lireChargesPersonnalisees(id), onStorageFailure, {}),
      withStorageGuard(lireDureesPersonnalisees(id), onStorageFailure, {}),
      withStorageGuard(listMeasurements(id), onStorageFailure, []),
      withStorageGuard(getActiveSession(id), onStorageFailure, undefined),
    ]);
    if (generation !== profileGeneration.current) return;
    setProgramWeek(week);
    setManualLoads(loads);
    setManualDurations(durations);
    setMeasurements(measurements);
    setManualLoadsProfile(id);
    if (!active || active.completedAt || active.abandonedAt) {
      setSession(null);
      setSelectedDay(null);
      setRestSeconds(0);
      setIsResting(false);
      return;
    }
    const program = getSelectedProgram(id, active.programWeek ?? week, loads, durations);
    const day = program.days.find((item) => item.id === active.dayId);
    restoreWorkout(active, day);
  };

  const leaveProfile = () => {
    removeLocalStorage(profileKey, onStorageFailure);
    setProfile(null);
    setSession(null);
    setHistory([]);
    setExerciseSheetId(null);
  };

  const switchDuoProfile = async (target: ProfileId, fallbackScreen: Screen = 'home') => {
    if (target === profile) return;
    if (session) {
      await withStorageGuard(
        saveSession({ ...session, updatedAt: new Date().toISOString() }),
        onStorageFailure,
        undefined,
      );
    }
    writeLocalStorage(profileKey, target, onStorageFailure);
    lancerTransitionVue(() => setProfile(target), { onde: true });
    const targetWeek = lireSemaineProgramme(target);
    const [targetHistory, targetLoads, targetDurations, active] = await Promise.all([
      withStorageGuard(listSessions(target), onStorageFailure, []),
      withStorageGuard(lireChargesPersonnalisees(target), onStorageFailure, {}),
      withStorageGuard(lireDureesPersonnalisees(target), onStorageFailure, {}),
      withStorageGuard(getActiveSession(target), onStorageFailure, undefined),
    ]);
    // State is committed; profile hydration for target will run and sync any remainder.
    setProgramWeek(targetWeek);
    setManualLoads(targetLoads);
    setManualLoadsProfile(target);
    setManualDurations(targetDurations);
    setHistory(targetHistory);
    setExerciseSheetId(null);
    if (active) {
      const targetProgram = getSelectedProgram(target, active.programWeek ?? targetWeek, targetLoads, targetDurations);
      restoreWorkout(
        active,
        targetProgram.days.find((item) => item.id === active.dayId),
      );
    } else {
      setSession(null);
      setSelectedDay(null);
      setScreen(fallbackScreen);
      setExerciseSheetId(null);
      setNotice(`Session ${target === 'ottman' ? 'Ottman' : 'Laura'} : choisis ta seance.`);
      window.setTimeout(() => setNotice(''), 3000);
    }
  };

  // Sens du passage entre écrans : iOS commute net entre onglets, mais fait
  // venir un écran ouvert depuis la droite. Le geste de retour au bord, lui,
  // agit exactement comme le bouton de la barre du haut.
  const sensEcran = useSensEcran(screen);
  const retourBord = useRetourAuBord({
    actif: screen === 'workout' || screen === 'bilan' || screen === 'block',
    onRetour: handleTopbarBack,
  });

  if (!profile) return <ProfileChooser onChoose={chooseProfile} />;

  const effectiveManualLoads = manualLoadsProfile === profile ? manualLoads : undefined;
  const program = getSelectedProgram(profile, programWeek, effectiveManualLoads, manualDurations);

  const changeProgramWeek = (week: number) => {
    if (session && !session.completedAt) {
      setNotice('Termine ou mets en pause la séance avant de changer de semaine.');
      window.setTimeout(() => setNotice(''), 3500);
      return;
    }
    setProgramWeek(week);
    enregistrerSemaineProgramme(profile, week);
  };

  const handleInitiateStart = (day: WorkoutDay) => {
    omit([]);
    setPendingDay(day);
  };

  const saveProgram = async (loads: ManualLoadOverrides, durations: ManualDurationOverrides) => {
    if (!profile || manualLoadsProfile !== profile) return false;
    const generation = profileGeneration.current;
    try {
      await db.transaction('rw', db.preferences, async () => {
        await enregistrerChargesPersonnalisees(profile, loads);
        await enregistrerDureesPersonnalisees(profile, durations);
      });
      if (generation !== profileGeneration.current) return false;
      setManualLoads(loads);
      setManualDurations(durations);
      setNotice('Charges et durées personnalisées enregistrées. L’historique reste inchangé.');
      window.setTimeout(() => setNotice(''), 4000);
      return true;
    } catch {
      onStorageFailure();
      return false;
    }
  };

  const confirmWorkoutStart = async (energy: EnergyLevel, multiplier: number) => {
    if (!pendingDay) return;

    // Une seule séance peut rester en cours. Sans cette clôture, démarrer un autre
    // créneau laissait deux séances « en cours » : la première devenait impossible
    // à terminer ou à supprimer depuis l'interface. Ses séries validées, elles,
    // sont réelles et restent dans l'historique.
    if (session && !session.completedAt) {
      const closed: WorkoutSession = {
        ...session,
        abandonedAt: new Date().toISOString(),
        completedAt: undefined,
        activeTimer: undefined,
        updatedAt: new Date().toISOString(),
      };
      void withStorageGuard(saveSession(closed), onStorageFailure, undefined);
      setNotice('Séance précédente clôturée. Ses séries validées restent dans l’historique.');
      window.setTimeout(() => setNotice(''), 4000);
    }

    const fresh = createRunner(pendingDay, profile, programWeek);
    if (omitted.length) fresh.skippedExerciseIds = omitted;
    setSelectedDay(pendingDay);
    setRestMultiplier(multiplier);
    setSession(fresh);
    persist(fresh);
    setPendingDay(null);
    setScreen('workout');

    if (energy === 'low') {
      setNotice('Mode Récupération actif : repos allongés (+20%).');
      window.setTimeout(() => setNotice(''), 3500);
    }
  };

  const resumeWorkout = () => {
    if (!session) return;
    const sessionProgram = getSelectedProgram(
      profile,
      session.programWeek ?? programWeek,
      effectiveManualLoads,
      manualDurations,
    );
    const day = sessionProgram.days.find((item) => item.id === session.dayId);
    if (!day) return;
    restoreWorkout(session, day);
  };

  const pauseWorkout = () => {
    if (!session) return;
    persist(session);
    setExitPromptOpen(false);
    setScreen('home');
    setSelectedDay(null);
    setIsResting(false);
    setNotice('Séance mise en pause. Tu peux la reprendre quand tu veux.');
    window.setTimeout(() => setNotice(''), 3500);
  };

  /**
   * Annule la séance en cours : elle a souvent été lancée par erreur, ou la
   * journée ne s'y prête plus. Ses séries validées sont supprimées et elle ne
   * rejoint ni l'historique ni la progression — contrairement à la mise en
   * pause, qui conserve tout pour reprendre plus tard.
   */
  const abandonWorkout = async () => {
    const target = session;
    setAbandonOpen(false);
    setExitPromptOpen(false);
    setSession(null);
    setSelectedDay(null);
    setIsResting(false);
    setScreen('home');
    if (target) {
      await withStorageGuard(deleteSession(target.id), onStorageFailure, undefined);
      if (profile) await refreshHistory(profile);
    }
    setNotice('Séance annulée. Elle n’apparaîtra ni dans l’historique ni dans ta progression.');
    window.setTimeout(() => setNotice(''), 4000);
  };

  /** Retire une séance de l'historique (lancée par erreur, doublon, séance abandonnée). */
  const removeSession = async (sessionId: string) => {
    setSessionToDelete(null);
    const removed = history.find((item) => item.id === sessionId) ?? null;
    await withStorageGuard(deleteSession(sessionId), onStorageFailure, undefined);
    setDeletedSession(removed);
    if (session?.id === sessionId) {
      setSession(null);
      setSelectedDay(null);
      setScreen('home');
    }
    if (profile) await refreshHistory(profile);
    setNotice(removed ? 'Séance supprimée. Annuler ?' : 'Séance supprimée.');
    window.setTimeout(() => setNotice(''), 3500);
  };

  const restoreDeletedSession = async () => {
    if (!deletedSession) return;
    await withStorageGuard(saveSession(deletedSession), onStorageFailure, undefined);
    if (profile) await refreshHistory(profile);
    setDeletedSession(null);
    setNotice('Séance restaurée dans l’historique.');
    window.setTimeout(() => setNotice(''), 3500);
  };

  /**
   * Recherche une mise à jour à la demande, depuis Réglages : un geste
   * explicite quand on veut vérifier au lieu d'attendre la vérification
   * automatique (au retour au premier plan).
   */
  const checkForUpdate = () => {
    if (!('serviceWorker' in navigator)) {
      setNotice('Mise à jour indisponible dans ce navigateur.');
      window.setTimeout(() => setNotice(''), 3500);
      return;
    }
    const show = (message: string) => {
      setNotice(message);
      window.setTimeout(() => setNotice(''), 4500);
    };

    void (async () => {
      try {
        // Comparaison directe avec la version publiée : le manifeste du service
        // worker en ligne nomme le lot de code attendu. Plus fiable que le cycle
        // d'installation, qui peut rester bloqué sur un vieux cache.
        const running = performance
          .getEntriesByType('resource')
          .map((entry) => entry.name)
          .find((name) => /assets\/index-[A-Za-z0-9_-]+\.js/.test(name));
        const swSource = await (await fetch(`${import.meta.env.BASE_URL}sw.js`, { cache: 'no-store' })).text();
        const published = swSource.match(/assets\/index-[A-Za-z0-9_-]+\.js/)?.[0];

        if (published && running && !running.includes(published)) {
          show('Nouvelle version trouvée : rechargement…');
          window.setTimeout(() => window.dispatchEvent(new Event('coach-force-update')), 700);
          return;
        }

        const registration = await navigator.serviceWorker.getRegistration();
        await registration?.update();
        show('Application à jour.');
      } catch {
        show('Recherche impossible (connexion indisponible).');
      }
    })();
  };

  /**
   * Passe l'exercice en cours sans rien enregistrer.
   *
   * Aucune série n'est ajoutée : l'exercice est laissé de côté, et le carnet reste
   * honnête — c'est tout l'intérêt par rapport à « saisir de fausses séries pour
   * pouvoir avancer ».
   */
  const passerExercice = async () => {
    if (!session || !selectedDay) return;
    const updated = skipExercise(session, selectedDay);
    if (updated === session) return;
    setSession(updated);
    setIsResting(false);
    setRestSeconds(0);
    await withStorageGuard(saveSession(updated), onStorageFailure, undefined);
  };

  /** Rattrape un appui de trop sur « Valider la série », sans perdre le reste. */
  const annulerDerniereSerie = async () => {
    if (!session || !selectedDay) return;
    const updated = undoLastSet(session, selectedDay);
    if (updated === session) return;
    setSession(updated);
    setIsResting(false);
    setRestSeconds(0);
    await withStorageGuard(saveSession(updated), onStorageFailure, undefined);
    setNotice('Dernière série annulée.');
    window.setTimeout(() => setNotice(''), 3000);
  };

  /**
   * Met l'exercice en cours de côté : la machine est prise, on y revient après le
   * reste du travail.
   *
   * La différence avec « Passer cet exercice » : ici rien n'est abandonné. Les
   * séries restantes repartent après le bloc de travail, avant le retour au
   * calme, et l'exercice compte comme fait une fois qu'il est refait.
   */
  const reporterExercice = async () => {
    if (!session || !selectedDay) return;
    const updated = deferExercise(session, selectedDay);
    if (updated === session) return;
    setSession(updated);
    setIsResting(false);
    setRestSeconds(0);
    await withStorageGuard(saveSession(updated), onStorageFailure, undefined);
    setNotice('Exercice reporté : tu le retrouves après les autres mouvements.');
    window.setTimeout(() => setNotice(''), 4000);
  };

  /**
   * Va directement à un exercice choisi dans la liste de la séance.
   *
   * C'est le chemin de retour sur un exercice reporté : la machine s'est libérée,
   * ou on a simplement changé d'avis — on n'attend pas que l'ordre le ramène.
   */
  const allerAExercice = async (identifiant: string) => {
    if (!session || !selectedDay) return;
    const updated = jumpToExercise(session, selectedDay, identifiant);
    if (updated === session) return;
    setSession(updated);
    setIsResting(false);
    setRestSeconds(0);
    await withStorageGuard(saveSession(updated), onStorageFailure, undefined);
  };

  const finishSet = async (values: { repetitions?: number; durationSeconds?: number; loadKg?: number }) => {
    if (!session || !selectedDay) return;
    const step = getNextStep(session, selectedDay);
    if (step.kind !== 'exercise' || step.exerciseIndex === undefined || step.setIndex === undefined) return;
    const exercise = getWorkoutExercises(selectedDay, session)[step.exerciseIndex];
    const updated = completeSet(session, selectedDay, {
      exerciseId: exercise.id,
      setIndex: step.setIndex,
      actualRepetitions: values.repetitions,
      actualDurationSeconds: values.durationSeconds,
      actualLoadKg: values.loadKg,
    });
    if (updated === session) return;
    const rest = Math.round(restAfter(exercise, step.setIndex) * restMultiplier);
    updated.activeTimer = timerAfterSet(updated, selectedDay, rest);
    setRestSeconds(updated.activeTimer?.kind === 'rest' ? rest : 0);
    setIsResting(updated.activeTimer?.kind === 'rest');
    setSession(updated);
    await withStorageGuard(saveSession(updated), onStorageFailure, undefined);
    await refreshHistory(profile);
  };

  const markAlternativeUsed = (alternativeExerciseId: string, suggestedLoadKg?: number) => {
    if (!session) return;
    const used = session.alternativesUsed ?? [];
    if (used.includes(alternativeExerciseId)) return;
    const updated: WorkoutSession = {
      ...session,
      alternativesUsed: [...used, alternativeExerciseId],
      updatedAt: new Date().toISOString(),
    };
    setSession(updated);
    persist(updated);
    if (suggestedLoadKg) {
      setNotice(`Alternative activée (charge suggérée : ${suggestedLoadKg} kg)`);
      window.setTimeout(() => setNotice(''), 3500);
    }
  };
  const revertAlternative = (exerciseId: string) => {
    if (!session) return;
    const used = (session.alternativesUsed ?? []).filter((id) => id !== exerciseId);
    const updated: WorkoutSession = {
      ...session,
      alternativesUsed: used,
      updatedAt: new Date().toISOString(),
    };
    setSession(updated);
    persist(updated);
    setNotice('Retour au mouvement original.');
    window.setTimeout(() => setNotice(''), 3000);
  };

  const handleTimerStateChange = (state: SessionTimerState | null) => {
    if (!session) return;
    if (!state && session.activeTimer?.kind === 'rest' && selectedDay) {
      state = timerAfterRest(session, selectedDay) ?? null;
    }
    const previousRemaining = session.activeTimer?.remainingSeconds ?? 0;
    const isStateTransition =
      !state ||
      session.activeTimer?.paused !== state.paused ||
      session.activeTimer?.kind !== state.kind ||
      session.activeTimer?.phase !== state.phase ||
      session.activeTimer?.workSeconds !== state.workSeconds ||
      (state.kind === 'rest' && state.remainingSeconds !== previousRemaining) ||
      state.remainingSeconds === 0 ||
      (Boolean(session.activeTimer) && state.remainingSeconds > previousRemaining);

    const updated = { ...session, activeTimer: state ?? undefined, updatedAt: new Date().toISOString() };
    setSession(updated);

    if (isStateTransition) {
      persist(updated);
    }

    if (state?.kind !== 'rest' || state.remainingSeconds <= 0) {
      setIsResting(false);
      setRestSeconds(0);
    } else {
      setRestSeconds(state.remainingSeconds);
    }
  };

  /**
   * `manuel` : la personne a écourté le repos elle-même.
   *
   * Ce n'est pas une échéance, c'est une décision — donc pas de son, pas de
   * notification, pas de titre de document, et seulement un retour bref. L'ancien
   * comportement déclenchait l'alerte complète de fin de repos (près d'une seconde
   * de vibration) sur le geste volontaire, et la personne croyait avoir manqué
   * quelque chose.
   */
  const notifyTimerDone = (kind: 'rest' | 'tempo' = 'rest', manuel = false) => {
    if (manuel) {
      vibrateCourt();
      return;
    }

    const message =
      kind === 'tempo'
        ? 'Temps terminé. Tu peux valider la série.'
        : 'Repos terminé. Tu peux reprendre la prochaine série.';

    vibrateTimer(kind);
    playTimerChime(kind);

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(kind === 'tempo' ? 'Coach · tempo terminé' : 'Coach · repos terminé', {
          body: message,
          icon: `${import.meta.env.BASE_URL}icon.svg`,
          tag: 'coach-timer',
        });
      } catch {
        /* notifications */
      }
    }

    const previousTitle = document.title;
    const alertTitle = timerTitle(kind);
    document.title = alertTitle;
    window.setTimeout(() => {
      if (document.title === alertTitle) {
        document.title = previousTitle;
      }
    }, 3500);
  };

  const installApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setNotificationPermission('unsupported');
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    setNotice(permission === 'granted' ? 'Alertes activées.' : 'Alertes non activées.');
    window.setTimeout(() => setNotice(''), 3500);
  };

  const correctCompletedSession = async (updated: WorkoutSession) => {
    setSession(updated);
    await withStorageGuard(saveSession(updated), onStorageFailure, undefined);
    if (profile) await refreshHistory(profile);
  };

  const finishWorkout = async (
    feedback?: Pick<
      WorkoutSession,
      'perceivedExertion' | 'energy' | 'pain' | 'painLocation' | 'loadConsigne' | 'notes'
    >,
  ) => {
    if (session) {
      const updated: WorkoutSession = {
        ...session,
        ...feedback,
        activeTimer: undefined,
        updatedAt: new Date().toISOString(),
      };
      setSession(updated);
      await withStorageGuard(saveSession(updated), onStorageFailure, undefined);
      await refreshHistory(profile);
      void saveAutomatically(updated);
    }
    setExitPromptOpen(false);
    setScreen('home');
    setSelectedDay(null);
    setSession(null);
    setIsResting(false);
    setNotice(feedback ? 'Bilan enregistré. Beau travail.' : 'Séance enregistrée. Beau travail.');
    window.setTimeout(() => setNotice(''), 3500);
  };

  // Déclaration hissée, et non constante : les hooks qui suivent l'appellent,
  // et ils doivent être appelés avant le retour anticipé du choix de profil.
  function handleTopbarBack() {
    // Le dernier panneau ouvert se ferme le premier : la technique s'ouvre
    // par-dessus la fiche, et la refermer doit rendre la fiche, pas la séance.
    if (tutorialId) return setTutorialId(null);
    if (alternativeId) return setAlternativeId(null);
    if (exerciseSheetId) return setExerciseSheetId(null);
    if (screen === 'workout') {
      // L'écran de fin de séance porte le MÊME `screen` que la séance : sans
      // cette distinction, la flèche de retour y ouvrait la boîte « Annuler la
      // séance », dont le troisième bouton supprime définitivement les séries
      // tout juste validées — un appui malheureux, une main, en fin de séance.
      if (session?.completedAt) {
        setScreen('home');
        return;
      }
      return setExitPromptOpen(true);
    }
    if (screen === 'bilan') setScreen('followup');
    if (screen === 'block') setScreen('progression');
  }

  const topbarLabel =
    tutorialId || alternativeId
      ? exerciseSheetId
        ? 'Retour à la fiche'
        : 'Retour à la séance'
      : exerciseSheetId
        ? 'Fermer la fiche'
        : screen === 'workout'
          ? // Sur l'écran de fin, la séance n'est plus « en cours » : la croix ne
            // quitte rien, elle rentre à l'accueil. Garder « Quitter la séance »
            // laissait croire qu'un appui restait dangereux à la fin.
            session?.completedAt
            ? 'Retour à l’accueil'
            : 'Quitter la séance'
          : screen === 'block'
            ? 'Retour aux progrès'
            : 'Retour aux points du samedi';
  const modeBarre = screen === 'workout' ? 'fermer' : screen === 'bilan' || screen === 'block' ? 'retour' : 'onglet';

  const currentExerciseForAlternative =
    alternativeId && selectedDay && session
      ? getWorkoutExercises(selectedDay, session).find((e) => e.id === alternativeId)
      : null;

  const renderTopBar = (children?: ReactNode) => (
    <TopBar
      mode={modeBarre}
      onBack={handleTopbarBack}
      backLabel={topbarLabel}
      isOnline={isOnline}
      titre={libellesEcran[screen]}
      initiale={profile === 'laura' ? 'L' : 'O'}
      onChangerProfil={() => setConfirmSwitchOpen(true)}
    >
      {children}
    </TopBar>
  );

  return (
    <main
      className={`app-shell ${screen === 'workout' ? 'workout-shell' : ''}`}
      data-sens={sensEcran}
      {...retourBord.props}
      style={retourBord.decalage ? { translate: `${retourBord.decalage}px` } : undefined}
    >
      {/* Un lecteur d'écran ne voit pas un changement de page : il faut le dire.
          `polite` attend la fin de la phrase en cours, `role="status"` évite
          d'interrompre une saisie. */}
      <p className="sr-only" role="status" aria-live="polite">
        {libelleEcran}
      </p>
      {screen !== 'workout' && renderTopBar()}

      {updateReady && screen !== 'workout' && (
        <div className="update-banner" role="status">
          <span>Une version plus récente est prête.</span>
          <button type="button" onClick={() => window.dispatchEvent(new Event('coach-force-update'))}>
            Mettre à jour
          </button>
        </div>
      )}

      {storageMessage && (
        <div className="storage-alert" role="alert">
          {storageMessage}
        </div>
      )}

      {notice && (
        <div className="toast" role="status">
          <Check size={18} /> {notice}
          {deletedSession && notice.startsWith('Séance supprimée') && (
            <button type="button" className="text-button" onClick={() => void restoreDeletedSession()}>
              Annuler
            </button>
          )}
        </div>
      )}

      {screen === 'home' && (
        <HomeScreen
          posterOrigin={posterOrigin}
          profile={profile}
          program={program}
          history={history}
          measurements={measurements}
          onOpenFollowup={() => setScreen('followup')}
          onOpenProgression={() => setScreen('progression')}
          chargement={!historiqueCharge}
          activeSession={session}
          onStart={handleInitiateStart}
          onResume={resumeWorkout}
          onDiscard={() => setAbandonOpen(true)}
          serie={serieAssiduite(history, program, new Date())}
          programWeek={programWeek}
        />
      )}

      {screen === 'workout' && selectedDay && session && (
        <Suspense fallback={<p role="status">Chargement de la séance…</p>}>
          <WorkoutScreen
            renderTopBar={renderTopBar}
            restMultiplier={restMultiplier}
            profile={profile}
            day={selectedDay}
            session={session}
            history={history}
            resting={isResting}
            restSeconds={restSeconds}
            /* Seuls les panneaux ouverts dans l'application suspendent le chrono.
             Le passage en arrière-plan, lui, ne l'arrête plus : le temps réel
             continue de s'écouler (voir ExerciseTimer et RestTimer). */
            timerSuspended={Boolean(
              panel || tutorialId || alternativeId || exerciseSheetId || exitPromptOpen || abandonOpen,
            )}
            modalOpen={Boolean(panel || tutorialId || alternativeId || exerciseSheetId)}
            onTimerStateChange={handleTimerStateChange}
            onTimerDone={notifyTimerDone}
            onCompleteSet={finishSet}
            onTutorial={setTutorialId}
            onOpenExercise={setExerciseSheetId}
            onAlternative={setAlternativeId}
            onSkipExercise={() => void passerExercice()}
            onDeferExercise={() => void reporterExercice()}
            onRevertAlternative={revertAlternative}
            onJumpToExercise={(identifiant) => void allerAExercice(identifiant)}
            onUndoSet={() => void annulerDerniereSerie()}
            onSessionChange={(updated) => void correctCompletedSession(updated)}
            onFinish={finishWorkout}
          />
        </Suspense>
      )}

      {screen === 'history' && (
        <HistoryScreen
          history={history}
          program={program}
          onNavigate={setScreen}
          onDelete={(sessionId) => setSessionToDelete(sessionId)}
        />
      )}

      {screen === 'progression' && (
        <ProgressionScreen
          history={history}
          profile={profile}
          measurements={measurements}
          onNavigate={setScreen}
          onOpenFollowup={() => setScreen('followup')}
          onOpenExercise={setExerciseSheetId}
          onOpenBlock={() => setScreen('block')}
          onSwitchDuoProfile={(target) => switchDuoProfile(target, 'progression')}
        />
      )}
      {screen === 'followup' && profile && (
        <FollowupScreen
          profileId={profile}
          measurements={measurements}
          // Le compte de la semaine, pas le total de l'historique : « toutes les
          // séances terminées » s'affichait comme « séances cette semaine » à
          // l'écran du samedi ET dans le bilan remis au coach.
          sessionsThisWeek={totalsForWeek(history, new Date()).sessions}
          onSave={saveFollowup}
          onOpenBilan={(measurement) => {
            setBilanTarget(measurement);
            setScreen('bilan');
          }}
          onNavigate={setScreen}
          programWeek={programWeek}
          onAlignProgramWeek={changeProgramWeek}
        />
      )}
      <Suspense fallback={<p role="status">Chargement du bilan…</p>}>
        {screen === 'bilan' && profile && bilanTarget && (
          <BilanScreen
            profileId={profile}
            measurements={measurements}
            current={bilanTarget}
            sessions={history}
            onBack={() => setScreen('followup')}
          />
        )}
        {screen === 'block' && profile && (
          <BlockReviewScreen profileId={profile} history={history} measurements={measurements} />
        )}
      </Suspense>

      {screen === 'settings' && (
        <SettingsScreen
          profile={profile}
          programEdition={programEdition}
          onProgramEditionChange={(edition) => {
            setProgramEdition(edition);
            enregistrerProgrammeEdition(profile, edition);
          }}
          accent={accent}
          onAccentChange={changerAccent}
          sauvegarde={
            rappelSauvegarde.proposer
              ? {
                  sessions: history.filter((item) => item.completedAt).length,
                  joursDepuisExport: rappelSauvegarde.joursDepuisExport,
                  onExport: () => void exporterSauvegarde(),
                  onLater: reporterSauvegardePlusTard,
                }
              : undefined
          }
          onSwitch={leaveProfile}
          onNotice={setNotice}
          onImported={() => void rechargerApresImport(profile)}
          isOnline={isOnline}
          offlineReady={offlineReady}
          serviceWorkerReady={serviceWorkerReady}
          installAvailable={Boolean(installPrompt)}
          onInstall={() => void installApp()}
          notificationPermission={notificationPermission}
          onEnableNotifications={() => void enableNotifications()}
          onCheckUpdate={checkForUpdate}
        />
      )}
      {screen === 'loads' && profile && (
        <Suspense fallback={<p role="status">Chargement du programme…</p>}>
          <LoadsScreen
            profile={profile}
            manualLoads={manualLoadsProfile === profile ? manualLoads : {}}
            manualDurations={manualDurations}
            prescribedProgram={getSelectedProgram(profile, programWeek)}
            programWeek={programWeek}
            onProgramWeekChange={changeProgramWeek}
            onNotice={setNotice}
            onSave={saveProgram}
          />
        </Suspense>
      )}

      {/* Le bilan et la revue de bloc sont des documents : aucune navigation ne doit apparaître dessus. */}
      {screen !== 'workout' && screen !== 'bilan' && screen !== 'block' && (
        <BottomNav currentScreen={screen} onNavigate={setScreen} badges={{ settings: rappelSauvegarde.proposer }} />
      )}

      {exerciseSheetId && (
        <ExerciseSheet
          exerciseId={exerciseSheetId}
          history={history}
          program={program}
          onClose={() => setExerciseSheetId(null)}
          onTutorial={setTutorialId}
        />
      )}

      {tutorialId && tutorials[tutorialId] && (
        <TutorialModal
          tutorial={tutorials[tutorialId]}
          onClose={() => setTutorialId(null)}
          backLabel={exerciseSheetId ? 'Retour à la fiche' : undefined}
        />
      )}

      {alternativeId && selectedDay && session && equipmentAlternatives[alternativeId] && (
        <AlternativeModal
          exerciseId={alternativeId}
          exerciseName={currentExerciseForAlternative?.name ?? 'Cet exercice'}
          prescribedLoadKg={currentExerciseForAlternative?.sets[0]?.loadKg}
          alternative={equipmentAlternatives[alternativeId]}
          onClose={() => setAlternativeId(null)}
          onUse={markAlternativeUsed}
        />
      )}

      {exitPromptOpen && (
        <ExitWorkoutDialog
          onCancel={() => setExitPromptOpen(false)}
          onPause={pauseWorkout}
          onAbandon={() => {
            setExitPromptOpen(false);
            setAbandonOpen(true);
          }}
        />
      )}

      {abandonOpen && (
        <ConfirmDialog
          eyebrow="SÉANCE EN COURS"
          title="Annuler cette séance ?"
          description="Les séries déjà validées seront supprimées : la séance ne figurera ni dans l’historique ni dans ta progression. Pour la reprendre plus tard, choisis plutôt « mettre en pause »."
          confirmLabel="Annuler la séance"
          cancelLabel="Garder la séance"
          onConfirm={() => void abandonWorkout()}
          onCancel={() => setAbandonOpen(false)}
        />
      )}

      {sessionToDelete && (
        <ConfirmDialog
          eyebrow="HISTORIQUE"
          title="Supprimer cette séance ?"
          description="Elle disparaîtra de l’historique et de tes statistiques. Les autres séances ne sont pas touchées."
          confirmLabel="Supprimer"
          cancelLabel="Conserver"
          onConfirm={() => void removeSession(sessionToDelete)}
          onCancel={() => setSessionToDelete(null)}
        />
      )}

      {confirmSwitchOpen && (
        <ConfirmDialog
          eyebrow="ESPACE PERSONNEL"
          title="Changer de profil ?"
          description="Tes données resteront séparées : chaque profil garde son historique sur cet appareil."
          confirmLabel="Changer de profil"
          cancelLabel="Rester ici"
          onConfirm={() => {
            setConfirmSwitchOpen(false);
            leaveProfile();
          }}
          onCancel={() => setConfirmSwitchOpen(false)}
        />
      )}

      {panel && (
        <Suspense fallback={<div className="toast">Chargement…</div>}>
          <Studio
            key={profile}
            panel={panel}
            showTutorial={setTutorialId}
            program={program}
            history={history}
            session={screen === 'workout' ? (session ?? undefined) : undefined}
            close={() => showPanel(null)}
            start={(day, skipped) => {
              showPanel(null);
              omit(skipped);
              setPendingDay(day);
            }}
          />
        </Suspense>
      )}
      {pendingDay && (
        <EnergyCheckinModal
          day={pendingDay}
          profileName={profileLabels[profile]}
          onConfirm={confirmWorkoutStart}
          onSkip={() => confirmWorkoutStart('normal', 1.0)}
        />
      )}
    </main>
  );
}

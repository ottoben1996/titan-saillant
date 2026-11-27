/**
 * Alertes et design sonore synthétisé (Web Audio pur, aucun fichier MP3) +
 * retour haptique. Toutes les API sont facultatives : en cas d'absence ou de
 * refus (jsdom, navigateur sans Web Audio, mode silencieux), chaque fonction
 * reste silencieuse et ne lève jamais d'exception.
 */

export type AlertKind = 'rest' | 'tempo';

const SOUND_KEY = 'coach-sound-enabled';

export function isSoundEnabled(): boolean {
  if (typeof localStorage === 'undefined') return true;
  return localStorage.getItem(SOUND_KEY) !== 'off';
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off');
}

type AudioContextCtor = new () => AudioContext;

/** Contexte unique réutilisé entre les gestes : évite le blocage iOS Safari. */
let sharedContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedContext && sharedContext.state !== 'closed') {
    if (sharedContext.state === 'suspended') {
      void sharedContext.resume().catch(() => undefined);
    }
    return sharedContext;
  }
  const ctor =
    (window as Window & { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor }).AudioContext ??
    (window as Window & { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  if (!ctor) return null;
  try {
    sharedContext = new ctor();
    if (sharedContext.state === 'suspended') {
      void sharedContext.resume().catch(() => undefined);
    }
    return sharedContext;
  } catch {
    return null;
  }
}

/** Joue une note douce filtrée passe-bas (sonorité bois/verre, jamais stridente). */
function playSoftTone(
  context: AudioContext,
  options: {
    freq: number;
    endFreq?: number;
    startAt: number;
    duration: number;
    gainPeak: number;
    type?: OscillatorType;
    cutoffHz?: number;
  },
): void {
  const { freq, endFreq, startAt, duration, gainPeak, type = 'sine', cutoffHz = 2400 } = options;
  const osc = context.createOscillator();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startAt + duration);
  }

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoffHz, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(gainPeak, startAt + Math.min(0.015, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  osc.connect(filter).connect(gain).connect(context.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.02);
}

/** Accord chaud filtré (fondamentale + quinte) à la fin du tempo ou du repos. */
export function playTimerChime(kind: AlertKind): void {
  if (!isSoundEnabled()) return;
  const context = getAudioContext();
  if (!context) return;

  try {
    const start = context.currentTime;
    const notes = kind === 'tempo' ? [587.33, 880, 1174.66] : [440, 659.25, 880];
    notes.forEach((frequency, index) => {
      playSoftTone(context, {
        freq: frequency,
        startAt: start + index * 0.13,
        duration: 0.28,
        gainPeak: 0.16,
        type: 'triangle',
        cutoffHz: 2100,
      });
    });
  } catch {
    /* le son est un confort, jamais un blocage */
  }
}

/** Micro-clic mécanique discret pour les crans de charge et le scrubbing tactile. */
export function playStepTick(): void {
  if (!isSoundEnabled()) return;
  const context = getAudioContext();
  if (!context) return;

  try {
    playSoftTone(context, {
      freq: 460,
      endFreq: 190,
      startAt: context.currentTime,
      duration: 0.022,
      gainPeak: 0.045,
      type: 'triangle',
      cutoffHz: 1400,
    });
  } catch {
    /* ignorer */
  }
}

/** Impulsion douce des trois dernières secondes (3 · 2 · 1). */
export function playCountdownTick(final = false): void {
  if (!isSoundEnabled()) return;
  const context = getAudioContext();
  if (!context) return;

  try {
    playSoftTone(context, {
      freq: final ? 880 : 620,
      startAt: context.currentTime,
      duration: final ? 0.09 : 0.055,
      gainPeak: final ? 0.09 : 0.055,
      type: 'sine',
      cutoffHz: 1800,
    });
  } catch {
    /* ignorer */
  }
}

/** Confirmation mécanique chaleureuse à la validation d'une série. */
export function playSetValidated(): void {
  if (!isSoundEnabled()) return;
  const context = getAudioContext();
  if (!context) return;

  try {
    const now = context.currentTime;
    // Grave court (« thock ») + quinte claire
    playSoftTone(context, {
      freq: 220,
      endFreq: 130,
      startAt: now,
      duration: 0.055,
      gainPeak: 0.09,
      type: 'sine',
      cutoffHz: 900,
    });
    playSoftTone(context, {
      freq: 523.25,
      startAt: now + 0.04,
      duration: 0.18,
      gainPeak: 0.11,
      type: 'triangle',
      cutoffHz: 2200,
    });
  } catch {
    /* ignorer */
  }
}

/** Arpège cristallin discret en fin de séance (enrichi si record personnel). */
export function playCelebrationArpeggio(hasPR = false): void {
  if (!isSoundEnabled()) return;
  const context = getAudioContext();
  if (!context) return;

  try {
    const now = context.currentTime;
    const notes = hasPR ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.forEach((freq, index) => {
      playSoftTone(context, {
        freq,
        startAt: now + index * 0.095,
        duration: 0.34,
        gainPeak: 0.12,
        type: 'triangle',
        cutoffHz: 2600,
      });
    });
  } catch {
    /* ignorer */
  }
}

export function vibrateTimer(kind: AlertKind): void {
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  try {
    navigator.vibrate?.(kind === 'tempo' ? [140, 90, 140] : [200, 120, 200, 120, 320]);
  } catch {
    /* identique : jamais bloquant */
  }
}

/**
 * Retour bref, pour un geste volontaire.
 *
 * Écourter un repos n'est pas une fin de repos : l'alerte complète — près d'une
 * seconde de vibration, le son et la notification — est réservée à l'expiration.
 * Sinon l'application annonce bruyamment ce que la personne vient de décider.
 */
export function vibrateCourt(): void {
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  try {
    navigator.vibrate?.(30);
  } catch {
    /* identique : jamais bloquant */
  }
}

export function timerTitle(kind: AlertKind): string {
  return kind === 'tempo' ? 'Tempo terminé · Coach' : 'Repos terminé · Coach';
}

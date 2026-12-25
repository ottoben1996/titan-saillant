import { MUSCLE_LABELS, normalizeMuscle } from '../components/ui/MuscleMap';
import { exerciseLabel } from '../domain/labels';
import { tutorials } from '../domain/tutorials';
import type { ProfileId, WorkoutSession } from '../domain/types';
import { formatLoadKg, formatMinutes, formatVolume, type SessionSummary, workoutDayLabel } from './summary';

export interface SessionPR {
  exerciseId: string;
  name: string;
  loadKg: number;
  previousLoadKg: number;
  deltaKg: number;
}

/**
 * Détecte les records personnels de charge battus pendant cette séance par
 * rapport aux séances terminées antérieures de l'historique.
 */
export function detectSessionPRs(
  session: WorkoutSession,
  history: readonly WorkoutSession[],
  exerciseNames: ReadonlyMap<string, string>,
): SessionPR[] {
  const priorBest = new Map<string, number>();
  for (const prev of history) {
    if (!prev.completedAt || prev.id === session.id) continue;
    for (const set of prev.loggedSets) {
      const load = set.actualLoadKg ?? 0;
      if (load > (priorBest.get(set.exerciseId) ?? 0)) {
        priorBest.set(set.exerciseId, load);
      }
    }
  }

  const currentBest = new Map<string, number>();
  for (const set of session.loggedSets) {
    const load = set.actualLoadKg ?? 0;
    if (load > (currentBest.get(set.exerciseId) ?? 0)) {
      currentBest.set(set.exerciseId, load);
    }
  }

  const prs: SessionPR[] = [];
  for (const [exerciseId, loadKg] of currentBest.entries()) {
    const previousLoadKg = priorBest.get(exerciseId) ?? 0;
    // Un vrai record bat une charge précédente déjà connue (évite d'annoncer 8 PR à la toute première séance).
    if (previousLoadKg > 0 && loadKg > previousLoadKg) {
      prs.push({
        exerciseId,
        name: exerciseLabel(exerciseId, exerciseNames.get(exerciseId)),
        loadKg,
        previousLoadKg,
        deltaKg: Math.round((loadKg - previousLoadKg) * 10) / 10,
      });
    }
  }

  return prs.sort((a, b) => b.deltaKg - a.deltaKg || b.loadKg - a.loadKg);
}

/** Liste les principaux groupes musculaires sollicités pendant la séance. */
export function collectSessionMuscles(session: WorkoutSession): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const set of session.loggedSets) {
    const tut = tutorials[set.exerciseId];
    if (!tut) continue;
    for (const raw of tut.primaryMuscles ?? tut.muscles) {
      const id = normalizeMuscle(raw);
      if (!id) continue;
      const label = MUSCLE_LABELS[id];
      if (!seen.has(label)) {
        seen.add(label);
        labels.push(label);
      }
    }
  }
  return labels.slice(0, 5);
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Génère une carte bilan 9:16 sombre (1080 × 1920) prête à partager sur
 * WhatsApp ou au coach, en utilisant l'accent actif de l'interface.
 */
export async function shareSessionCard(options: {
  session: WorkoutSession;
  profileId?: ProfileId;
  summary: SessionSummary;
  prs: readonly SessionPR[];
  muscles: readonly string[];
  score?: { earned: number; label: string };
  promotions?: readonly string[];
}): Promise<'shared' | 'downloaded' | 'unavailable'> {
  if (typeof document === 'undefined') return 'unavailable';
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx) return 'unavailable';

  const rootStyle = getComputedStyle(document.documentElement);
  const accent = rootStyle.getPropertyValue('--accent').trim() || '#a8f04a';
  const accentInk = rootStyle.getPropertyValue('--accent-ink').trim() || '#0e1a05';
  const profileName = options.profileId === 'laura' ? 'Laura' : options.profileId === 'ottman' ? 'Ottman' : 'Coach';
  const dateStr = new Date(options.session.completedAt ?? options.session.updatedAt).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  // 1. Fond OLED profond + lueur ambiante de l'accent
  ctx.fillStyle = '#08090b';
  ctx.fillRect(0, 0, 1080, 1920);

  const glowTop = ctx.createRadialGradient(140, 120, 40, 140, 120, 820);
  glowTop.addColorStop(0, `${accent}36`);
  glowTop.addColorStop(1, 'rgba(8, 9, 11, 0)');
  ctx.fillStyle = glowTop;
  ctx.fillRect(0, 0, 1080, 1920);

  const glowBottom = ctx.createRadialGradient(960, 1520, 40, 960, 1520, 680);
  glowBottom.addColorStop(0, `${accent}1e`);
  glowBottom.addColorStop(1, 'rgba(8, 9, 11, 0)');
  ctx.fillStyle = glowBottom;
  ctx.fillRect(0, 0, 1080, 1920);

  // 2. En-tête de marque
  ctx.fillStyle = '#98989f';
  ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif';
  ctx.fillText('SÉANCE TERMINÉE', 88, 170);

  // Pastille profil
  drawRoundedRect(ctx, 88, 212, 220, 56, 28);
  ctx.fillStyle = `${accent}24`;
  ctx.fill();
  ctx.strokeStyle = `${accent}66`;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif';
  ctx.fillText(profileName.toUpperCase(), 120, 250);

  // Titre séance
  ctx.fillStyle = '#f5f5f7';
  ctx.font = '800 84px -apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif';
  ctx.fillText(workoutDayLabel(options.summary.dayId), 88, 376);

  ctx.fillStyle = '#aeaeb5';
  ctx.font = '500 34px -apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif';
  ctx.fillText(dateStr.charAt(0).toUpperCase() + dateStr.slice(1), 88, 434);

  // 3. Grille 2×2 des KPIs
  const cards = [
    { label: 'DURÉE', value: formatMinutes(options.summary.durationSeconds), highlight: false },
    { label: 'SÉRIES VALIDÉES', value: String(options.summary.sets), highlight: false },
    {
      label: 'VOLUME TOTAL',
      value: options.summary.volumeKg > 0 ? `${formatVolume(options.summary.volumeKg)} kg` : 'PDC / cardio',
      highlight: true,
    },
    {
      label: 'MEILLEURE CHARGE',
      value: options.summary.bestLoadKg > 0 ? `${formatLoadKg(options.summary.bestLoadKg)} kg` : '—',
      highlight: false,
    },
  ];

  cards.forEach((card, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = 88 + col * 468;
    const y = 520 + row * 280;
    const w = 436;
    const h = 248;

    drawRoundedRect(ctx, x, y, w, h, 40);
    ctx.fillStyle = card.highlight ? `${accent}1a` : 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = card.highlight ? `${accent}66` : 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#98989f';
    ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif';
    ctx.fillText(card.label, x + 36, y + 66);

    ctx.fillStyle = card.highlight ? accent : '#f5f5f7';
    ctx.font = '800 58px ui-rounded, -apple-system, "Inter Variable", system-ui, sans-serif';
    ctx.fillText(card.value, x + 36, y + 174, w - 72);
  });

  // 4. Records personnels (si battus)
  let cursorY = 1130;
  if (options.prs.length > 0) {
    drawRoundedRect(ctx, 88, cursorY, 904, 196, 40);
    ctx.fillStyle = accent;
    ctx.fill();

    ctx.fillStyle = accentInk;
    ctx.font = '800 26px -apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif';
    ctx.fillText(
      options.prs.length > 1 ? `${options.prs.length} NOUVEAUX RECORDS PERSONNELS` : 'NOUVEAU RECORD PERSONNEL',
      128,
      cursorY + 64,
    );

    const top = options.prs[0];
    ctx.font = '800 44px -apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif';
    ctx.fillText(
      `${top.name.slice(0, 26)} · ${formatLoadKg(top.loadKg)} kg (+${formatLoadKg(top.deltaKg)} kg)`,
      128,
      cursorY + 138,
      824,
    );
    cursorY += 248;
  }

  if (options.score?.earned) {
    ctx.fillStyle = accent;
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillText(`+${options.score.earned} XP   ·   Rang général ${options.score.label}`, 88, cursorY + 44, 904);
    cursorY += 80;
    if (options.promotions?.length) {
      ctx.fillStyle = '#f5f5f7';
      ctx.font = '600 30px system-ui, sans-serif';
      ctx.fillText(
        options.promotions[0] + (options.promotions.length > 1 ? `   +${options.promotions.length - 1} autre(s)` : ''),
        88,
        cursorY + 30,
        904,
      );
      cursorY += 68;
    }
  }

  // 5. Muscles sollicités
  if (options.muscles.length > 0) {
    ctx.fillStyle = '#98989f';
    ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif';
    ctx.fillText('ZONES SOLLICITÉES', 88, cursorY + 34);

    let pillX = 88;
    let pillY = cursorY + 66;
    ctx.font = '600 28px -apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif';
    for (const muscle of options.muscles) {
      const textW = ctx.measureText(muscle).width;
      const pillW = textW + 52;
      if (pillX + pillW > 992) {
        pillX = 88;
        pillY += 74;
      }
      if (pillY + 56 > 1760) break;
      drawRoundedRect(ctx, pillX, pillY, pillW, 56, 28);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
      ctx.fillStyle = '#f5f5f7';
      ctx.fillText(muscle, pillX + 26, pillY + 38);
      pillX += pillW + 18;
    }
  }

  // 6. Signature discrète en pied de carte
  ctx.fillStyle = '#6f737a';
  ctx.font = '600 26px -apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif';
  ctx.fillText('Coach Ottman & Laura · suivi hors ligne', 88, 1810);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return 'unavailable';

  const fileName = `seance-${options.summary.dayId}.png`;
  const file = typeof File !== 'undefined' ? new File([blob], fileName, { type: 'image/png' }) : null;

  if (
    file &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: `Bilan ${workoutDayLabel(options.summary.dayId)}`,
        text: `${workoutDayLabel(options.summary.dayId)} terminée — ${options.summary.sets} séries.`,
        files: [file],
      });
      return 'shared';
    } catch {
      // L'utilisateur a fermé la feuille de partage ou le navigateur refuse le fichier : on tente le téléchargement.
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'downloaded';
  } catch {
    return 'unavailable';
  }
}

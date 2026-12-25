import { useEffect, useRef, useState } from 'react';
import { MUSCLE_LABELS, type MuscleId } from '../domain/muscles';
import type { WorkoutPlan, WorkoutSession } from '../domain/types';
import { exerciseMuscleIndex } from '../workout/muscleVolume';
import { addDays, sessionTimestamp, startOfWeek } from '../workout/summary';

type Part = [MuscleId | null, number, number, number, number, number, number, number?];
const muscles = Object.keys(MUSCLE_LABELS) as MuscleId[];
const index = exerciseMuscleIndex();
// Volumes ellipsoïdaux en coordonnées du corps. Y descend, Z pointe vers la caméra.
const model: Part[] = [
  [null, 0, 24, 0, 17, 22, 17],
  [null, 0, 34, 4, 13, 13, 14],
  [null, 0, 51, -1, 11, 16, 11],
  [null, 0, 94, 0, 39, 39, 21],
  [null, 0, 129, 0, 29, 39, 19],
  [null, 0, 163, 0, 33, 23, 20],
];
for (const s of [-1, 1]) {
  const pair = (zone: MuscleId | null, x: number, y: number, z: number, a: number, b: number, c: number, tilt = 0) =>
    model.push([zone, x * s, y, z, a, b, c, tilt * s]);
  pair(null, 16, 27, 0, 3, 6, 3);
  pair(null, 23, 112, 4, 13, 25, 14, -0.24);
  pair('traps', 16, 64, -6, 9, 23, 10, 1.12);
  pair('traps', 11, 86, -16, 11, 28, 6, 0.22);
  pair('lats', 28, 101, -9, 12, 34, 11, -0.33);
  pair('lower-back', 10, 136, -15, 10, 26, 6, 0.13);
  pair('chest', 19, 83, 15, 20, 16, 10, 0.12);
  pair('shoulders', 43, 78, 0, 15, 19, 17, 0.4);
  pair(null, 52, 103, 0, 11, 29, 12, 0.31);
  pair('biceps', 52, 103, 7, 10, 22, 10, 0.29);
  pair('triceps', 54, 103, -7, 11, 24, 9, 0.29);
  pair(null, 59, 126, 0, 9, 10, 10);
  pair('forearms', 66, 146, 4, 9, 26, 11, 0.34);
  pair(null, 71, 161, 7, 6, 17, 8, 0.35);
  pair(null, 78, 182, 11, 8, 15, 10, 0.18);
  pair(null, 72, 177, 17, 4, 8, 4, 0.54);
  pair('abs', 20, 132, 13, 8, 24, 6, 0.16);
  for (let i = 0; i < 4; i++) pair('abs', 7, 106 + i * 13, 19 - i * 0.8, 6.8, i === 3 ? 10 : 6.8, 5);
  pair('glutes', 16, 165, -13, 17, 20, 13, 0.08);
  pair(null, 20, 203, 0, 16, 45, 17, 0.07);
  pair('quads', 13, 214, 11, 9, 31, 9, 0.14);
  pair('quads', 25, 202, 9, 11, 41, 12, 0.03);
  pair('quads', 18, 198, 16, 8, 35, 7, 0.13);
  pair('hamstrings', 21, 208, -11, 15, 36, 11, 0.06);
  pair(null, 22, 245, 2, 11, 12, 12);
  pair(null, 23, 279, 0, 10, 35, 11, 0.02);
  pair('calves', 22, 272, -9, 12, 27, 12, 0.04);
  pair(null, 24, 302, 0, 7, 22, 8, 0.02);
  pair(null, 24, 325, 8, 10, 8, 19);
  pair(null, 24, 320, 0, 8, 10, 11);
}

// Projection orthographique avec profondeur par pixel et sélection par surface visible.
function paint(
  canvas: HTMLCanvasElement,
  yaw: number,
  selected: MuscleId,
  counts: Map<MuscleId, number>,
  pulse: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const scale = canvas.height / 340,
    w = canvas.width,
    h = canvas.height;
  const pixels = ctx.createImageData(w, h),
    depth = new Float32Array(w * h).fill(-999),
    pick = new Int8Array(w * h).fill(-1);
  const co = Math.cos(yaw),
    si = Math.sin(yaw),
    max = Math.max(1, ...counts.values());
  const accent = getComputedStyle(canvas).getPropertyValue('--accent-rgb').trim().split(/[, ]+/).map(Number);
  for (const [zone, x, y, z, rx, ry, rz, a = 0] of model) {
    const u = Math.cos(a),
      v = Math.sin(a);
    const i = 1 / (rx * rx),
      j = 1 / (ry * ry),
      k = 1 / (rz * rz);
    const xx = i * u * u + j * v * v,
      xy = (j - i) * u * v,
      yy = i * v * v + j * u * u;
    const A = xx * co * co + k * si * si,
      B = xy * co,
      C = (k - xx) * si * co,
      D = yy,
      E = -xy * si,
      F = xx * si * si + k * co * co;
    const cx = w / 2 + scale * (x * co + z * si),
      cy = scale * y,
      cz = z * co - x * si;
    const rw = Math.ceil(scale * Math.hypot(rx * u * co, ry * v * co, rz * si)),
      rh = Math.ceil(scale * Math.hypot(rx * v, ry * u));
    const power =
      zone === selected
        ? pulse
        : zone && counts.get(zone)?.valueOf()
          ? 0.25 + (0.56 * (counts.get(zone) ?? 0)) / max
          : 0;
    const base = [85, 92, 106].map((n, t) => (zone ? n : n * 0.6) * (1 - power) + (accent[t] ?? 205) * power);
    for (let py = Math.max(0, Math.floor(cy - rh)); py < Math.min(h, cy + rh); py++) {
      const dy = (py - cy) / scale;
      for (let px = Math.max(0, Math.floor(cx - rw)); px < Math.min(w, cx + rw); px++) {
        const dx = (px - cx) / scale,
          b = C * dx + E * dy,
          c = A * dx * dx + 2 * B * dx * dy + D * dy * dy - 1,
          disc = b * b - F * c;
        if (disc < 0) continue;
        const dz = (Math.sqrt(disc) - b) / F,
          at = py * w + px;
        if (cz + dz < depth[at]) continue;
        depth[at] = cz + dz;
        pick[at] = zone ? muscles.indexOf(zone) : -1;
        const nx = A * dx + B * dy + C * dz,
          ny = B * dx + D * dy + E * dz,
          nz = C * dx + E * dy + F * dz,
          L = Math.sqrt(nx * nx + ny * ny + nz * nz);
        const shade = 0.32 + 0.76 * Math.max(0, (-0.52 * nx - 0.5 * ny + 0.69 * nz) / L);
        const rim = 35 * (1 - nz / L) ** 3 + 22 * Math.max(0, (0.72 * nz - 0.55 * nx - 0.36 * ny) / L) ** 15;
        for (let t = 0; t < 3; t++) pixels.data[at * 4 + t] = base[t] * shade + rim;
        pixels.data[at * 4 + 3] = 255;
      }
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return pick;
}
const back = new Set(['traps', 'lats', 'triceps', 'glutes', 'hamstrings', 'calves', 'lower-back']);
export default function Atlas({
  program,
  history,
  exerciseId,
  session,
}: {
  program: WorkoutPlan;
  history: WorkoutSession[];
  exerciseId?: string;
  session?: WorkoutSession;
}) {
  const initial = (exerciseId && index.get(exerciseId)?.primary[0]) || 'chest';
  const [zone, setZone] = useState<MuscleId>(initial);
  const [yaw, setYaw] = useState(back.has(initial) ? Math.PI : 0);
  const ref = useRef<HTMLCanvasElement>(null),
    pick = useRef<Int8Array | undefined>(undefined),
    drag = useRef({ x: 0, angle: 0 });
  const [period, setPeriod] = useState(session ? 'session' : 'week');
  const week = startOfWeek(new Date());
  function counts(offset: number) {
    const start = addDays(week, -7 * offset),
      end = addDays(start, 7);
    const sessions =
      period === 'session' && session && offset === 0
        ? [session]
        : history.filter(
            (s) =>
              s.profileId === program.profileId &&
              s.completedAt &&
              !s.abandonedAt &&
              sessionTimestamp(s) >= +start &&
              sessionTimestamp(s) < +end,
          );
    const result = new Map<MuscleId, number>();
    for (const s of sessions)
      for (const set of s.loggedSets) {
        const zones = index.get(set.exerciseId);
        if (!zones || (set.alternative ?? s.alternativesUsed?.includes(set.exerciseId))) continue;
        for (const id of [...zones.primary, ...zones.secondary]) result.set(id, (result.get(id) ?? 0) + 1);
      }
    return result;
  }
  const current = counts(0),
    last = counts(1);
  useEffect(() => {
    if (!ref.current) return;
    pick.current = paint(ref.current, yaw, zone, current, 1);
  }, [yaw, zone, period, history, session]);
  function select(z: MuscleId) {
    setZone(z);
    setYaw(back.has(z) ? Math.PI : 0);
  }
  const exercises = program.days
    .flatMap((d) => d.exercises)
    .filter((e, i, list) => {
      if (list.findIndex((item) => item.id === e.id) !== i) return false;
      const z = index.get(e.id);
      return z?.primary.includes(zone) || z?.secondary.includes(zone);
    });
  return (
    <>
      {session && (
        <div className="six-choice">
          <button type="button" aria-pressed={period === 'session'} onClick={() => setPeriod('session')}>
            Séance
          </button>
          <button type="button" aria-pressed={period === 'week'} onClick={() => setPeriod('week')}>
            Semaine
          </button>
        </div>
      )}
      <div className="six-stage">
        <canvas
          width="400"
          height="680"
          ref={ref}
          aria-label="Silhouette 3D à faire pivoter"
          onPointerDown={(e) => {
            drag.current = { x: e.clientX, angle: yaw };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              setYaw(drag.current.angle + (e.clientX - drag.current.x) * 0.02);
          }}
          onPointerUp={(e) => {
            if (Math.abs(e.clientX - drag.current.x) > 6) return;
            const box = e.currentTarget.getBoundingClientRect();
            const id =
              pick.current?.[
                Math.floor(((e.clientY - box.top) * 680) / box.height) * 400 +
                  Math.floor(((e.clientX - box.left) * 400) / box.width)
              ];
            if (id != null && id >= 0) setZone(muscles[id]);
          }}
        />
        <button type="button" onClick={() => setYaw(yaw - Math.PI / 4)} aria-label="Tourner à gauche">
          ←
        </button>
        <button type="button" onClick={() => setYaw(yaw + Math.PI / 4)} aria-label="Tourner à droite">
          →
        </button>
      </div>
      <label>
        Muscle
        <select value={zone} onChange={(e) => select(e.target.value as MuscleId)}>
          {muscles.map((z) => (
            <option key={z} value={z}>
              {MUSCLE_LABELS[z]}
            </option>
          ))}
        </select>
      </label>
      <h3 aria-live="polite" key={zone} className="six-flash">
        {MUSCLE_LABELS[zone]} · {current.get(zone) ?? 0} séries
      </h3>
      <p>
        {period === 'week' && `Semaine précédente · ${last.get(zone) ?? 0} séries. `}Séries enregistrées, muscles
        principaux et secondaires inclus.
      </p>
      {exercises.map((e) => (
        <div key={e.id} className="six-row six-ex">
          <b>{e.name}</b>
          <small>{index.get(e.id)?.primary.includes(zone) ? 'Principal' : 'Secondaire'}</small>
        </div>
      ))}
      {!exercises.length && <p>Aucun mouvement associé dans ce programme.</p>}
    </>
  );
}

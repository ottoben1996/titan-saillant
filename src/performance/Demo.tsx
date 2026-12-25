import { useEffect, useState } from 'react';
import { exerciseMedia } from '../domain/media';
import type { ExercisePrescription, ProfileId } from '../domain/types';
import { preference } from './phone';

const media: Record<string, string> = {
  'coiffe-rotateurs': 'coiffe-rotateurs',
  'leg-press-incline': 'presse-cuisses-inclinee',
  'tirage-horizontal-pdf': 'tirage-horizontal',
  'tirage-vertical-pdf': 'tirage-vertical',
  'leg-extension-iso-pdf': 'leg-extension',
  'chest-press-pdf': 'chest-press',
  'rameur-pdf': 'rameur',
  'mountain-climber-lower': 'mountain-climber',
  'mountain-climber-pdf': 'mountain-climber',
};

const TALKTOFIT_CATALOG = 'https://cihataykas.github.io/talktofit-3d-exercises/';
type Point = [number, number];
// Chaîne articulée en vue latérale. Angles mesurés depuis la verticale descendante.
function link([x, y]: Point, length: number, degrees: number): Point {
  const a = (degrees * Math.PI) / 180;
  return [x + length * Math.sin(a), y + length * Math.cos(a)];
}
function Figure({ id, t }: { id: string; t: number }) {
  const swing = id.includes('swing'),
    hinge = id.includes('roumain') || swing;
  const squat = id.includes('squat'),
    bridge = id.includes('pont') || id.includes('hip-thrust');
  const core = id.includes('sit-up') || id.includes('croises'),
    push = id.includes('pompes'),
    plank = id.includes('planche');
  const press = id.includes('epaule'),
    bench = id.includes('couche'),
    fly = id.includes('fly'),
    curl = id.includes('curl');
  const kick = id.includes('kick'),
    bosu = id === 'bosu',
    bike = id === 'velo' || id.includes('elliptique');
  const walk = id.startsWith('marche') || id.startsWith('cooldown');
  const stride = Math.sin(2 * Math.PI * t);
  const n = (1 - Math.cos(2 * Math.PI * t)) / 2;
  let foot: Point = [104, 173],
    knee = link(foot, 36, 180),
    hip = link(knee, 39, 180),
    spine = 180,
    arm = 3,
    lower = 0;
  if (squat || hinge || kick) {
    knee = link(foot, 36, 180 - (squat ? 24 * n : 6 * n));
    hip = link(knee, 39, 180 + (squat ? 82 * n : 20 * n));
    spine = 180 - (kick ? 58 : squat ? 32 * n : 67 * n);
    arm = swing ? 90 - 110 * n : squat ? 90 : kick ? -31 : 0;
    lower = kick ? 25 - 56 * n : arm;
  } else if (bridge || core) {
    foot = [163, 173];
    knee = [155, 136];
    hip = link(knee, 44, -42 - (bridge ? 47 * n : 0));
    spine = bridge ? -90 + 38 * n : -92 - 62 * n;
    arm = core ? 115 : 70;
    lower = arm;
  } else if (plank || push) {
    foot = [40, 173];
    const angle = plank ? 104 : 117 - 13 * n;
    knee = link(foot, 36, angle);
    hip = link(knee, 39, angle);
    spine = angle;
    arm = plank ? 0 : -9 - 50 * n;
    lower = plank ? 90 : -arm;
  } else if (bench) {
    hip = [108, 114];
    knee = [145, 123];
    foot = [150, 159];
    spine = -90;
    arm = 85 + 92 * n;
    lower = 180;
  } else if (curl || press || fly || bike) {
    hip = [91, 114];
    spine = bike ? 157 : 180;
    knee = [130, 110];
    foot = link(knee, 36, curl ? 80 - 95 * n : 0);
    arm = press ? 90 + 85 * n : fly ? 18 + 68 * n : bike ? 54 : 15;
    lower = press ? 180 : fly ? 45 + 44 * n : bike ? 31 : 60;
  } else if (walk) {
    arm = 27 * stride;
    lower = arm + 35;
  }
  const shoulder = link(hip, 51, spine),
    head = link(shoulder, 21, spine);
  const elbow = link(shoulder, 29, arm),
    hand = link(elbow, 29, lower);
  function limb(points: Point[], color: string, width: number) {
    return (
      <polyline
        points={points.map((p) => p.join(',')).join(' ')}
        stroke={color}
        fill="none"
        strokeWidth={width}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }
  function leg(side: number) {
    let k = knee,
      f = foot;
    if (walk || (bosu && side === 1)) {
      k = link(hip, 39, walk ? side * 28 * stride : 38);
      f = link(k, 36, walk ? side * 24 * stride - 15 * (1 + Math.cos(2 * Math.PI * t) * side) : -48);
    } else if (bike) {
      f = link([117, 147], 17, 360 * t + (side === 1 ? 180 : 0));
      const dx = f[0] - hip[0],
        dy = f[1] - hip[1];
      const a = Math.atan2(dx, dy) + Math.acos(Math.min(1, Math.hypot(dx, dy) / 76));
      k = link(hip, 38, (a * 180) / Math.PI);
    }
    return limb([hip, k, f, [f[0] + 12, f[1]]], side === 1 ? 'var(--accent)' : '#535764', 13);
  }
  return (
    <svg className="six-figure" viewBox="0 -15 220 217" aria-hidden="true">
      <path d="M12 182H208" stroke="#525259" strokeWidth="2" />
      {(bench || curl || press || fly || bike) && (
        <path
          d={bench ? 'M40 128H125M66 128V180M112 128V180' : 'M70 116H103M86 116V180'}
          fill="none"
          stroke="#696975"
          strokeWidth="8"
        />
      )}
      {bosu && <path d="M72 184Q105 159 137 184" fill="#656778" />}
      {leg(-1)}
      {limb([hip, shoulder, head], '#a2a4ad', 14)}
      {limb([hip, shoulder], '#d9dce6', 23)}
      <circle cx={head[0]} cy={head[1]} r="12" fill="#e9ebf2" />
      {leg(1)}
      {limb([shoulder, elbow, hand], press || bench || fly || kick || push ? 'var(--accent)' : '#9095a6', 11)}
      {(bench || hinge || press) && (
        <circle cx={hand[0]} cy={hand[1]} r="11" stroke="var(--accent)" strokeWidth="4" fill="#212127" />
      )}
    </svg>
  );
}
export default function Demo({ ex, profile }: { ex: ExercisePrescription; profile: ProfileId }) {
  const hold = ex.id.includes('-iso-') || ex.id.includes('planche') || ex.id === 'bosu';
  const [playing, play] = useState(
    () => !hold && !preference(profile, 'motion') && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const [t, seek] = useState(hold ? 40 : 0);
  const photos = exerciseMedia[media[ex.id]];
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => seek((p) => (p + 1) % 80), 50);
    return () => clearInterval(timer);
  }, [playing]);
  const peak = t >= 20 && t < 60;
  return (
    <>
      <h3>{ex.name}</h3>
      <a
        className="talktofit-link"
        href={TALKTOFIT_CATALOG}
        target="_blank"
        rel="noreferrer"
        aria-label={`Ouvrir le catalogue 3D TalktoFit pour ${ex.name}`}
      >
        Voir le catalogue 3D TalktoFit
      </a>
      {photos ? (
        <>
          <img
            className="six-demo"
            src={peak ? photos.peak : photos.start}
            alt={hold ? 'Maintien' : peak ? 'Fin du mouvement' : 'Position de départ'}
          />
          <small>
            {photos.credit} · {hold ? 'Position indicative' : peak ? 'Fin du mouvement' : 'Départ'}
          </small>
        </>
      ) : (
        <>
          <Figure id={ex.id} t={t / 80} />
          <small>Vue schématique · mouvement indicatif</small>
        </>
      )}
      {hold ? (
        <p>
          Maintien · {ex.sets[0]?.durationSeconds} s{ex.sets[0]?.perLeg ? ' par jambe' : ''}
        </p>
      ) : (
        <>
          {!photos && (
            <input
              type="range"
              aria-label="Position dans le mouvement"
              min="0"
              max="79"
              value={t}
              onChange={(e) => {
                play(false);
                seek(+e.target.value);
              }}
            />
          )}
          <div className="six-choice">
            <button type="button" onClick={() => play(!playing)}>
              {playing ? 'Pause' : 'Lecture'}
            </button>
            <button
              type="button"
              onClick={() => {
                play(false);
                seek(peak ? 0 : 40);
              }}
            >
              {peak ? 'Départ' : 'Autre position'}
            </button>
          </div>
        </>
      )}
      {ex.notes && <p>{ex.notes}</p>}
    </>
  );
}

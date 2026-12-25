import { useEffect, useMemo, useRef, useState } from 'react';
import { MUSCLE_LABELS } from '../domain/muscles';
import type { WorkoutSession } from '../domain/types';
import { journey } from '../workout/journey';
import { loadRanks, metals } from '../workout/loadRanks';
import { exerciseMuscleIndex } from '../workout/muscleVolume';
import { beatenRecords, formatMinutes, formatVolume, sessionDurationSeconds, sessionVolume } from '../workout/summary';
import { preference, sendBlob } from './phone';

const beat = 1550;
export default function Film({ session, history }: { session: WorkoutSession; history: WorkoutSession[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<'play' | 'record' | 'pause'>(() =>
    preference(session.profileId, 'motion') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? 'pause'
      : 'play',
  );
  const [error, setError] = useState('');
  const [page, go] = useState(0);
  const index = useRef(0);
  const data = useMemo(() => {
    const score = journey(session.profileId, history, session),
      map = exerciseMuscleIndex();
    const zones = new Set(
      session.loggedSets.flatMap((s) =>
        (s.alternative ?? session.alternativesUsed?.includes(s.exerciseId))
          ? []
          : (map.get(s.exerciseId)?.primary ?? []),
      ),
    );
    const promotions = loadRanks(session.profileId, history, session).filter((r) => r.promoted);
    return {
      score,
      frames: [
        [
          'Temps en salle',
          formatMinutes(sessionDurationSeconds(session)),
          `${session.loggedSets.length} séries enregistrées`,
        ],
        ['Volume soulevé', `${formatVolume(sessionVolume(session))} kg`, 'Charge × répétitions'],
        ['Muscles ciblés', `${zones.size} zones`, [...zones].map((z) => MUSCLE_LABELS[z]).join(' · ')],
        ['Records de charge', String(beatenRecords(session, history).length), 'Sur cette séance'],
        ['Expérience', `+${score.earned} XP`, `${score.total} XP au total`],
        [
          score.promoted ? 'Nouveau rang' : 'Rang général',
          score.label,
          promotions.length
            ? promotions.map((p) => `${p.name} · ${metals[p.rank]}`).join(' / ')
            : 'Aucun nouveau rang de charge',
        ],
      ],
    };
  }, [session, history]);
  const still = mode === 'pause' ? page : -1;
  const canRecord =
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
    MediaRecorder.isTypeSupported('video/webm');
  useEffect(() => {
    const c = canvas.current,
      ctx = c?.getContext('2d');
    if (!ctx || !c) return;
    const accent = session.profileId === 'laura' ? '#bd8aff' : '#ff795b';
    const started = performance.now();
    let handle = 0,
      alive = true;
    let record: MediaRecorder | undefined;
    const fail = () => {
      setError('Vidéo indisponible sur cet appareil. Tu peux toujours partager la carte en image.');
      setMode('pause');
    };
    if (mode === 'record') {
      try {
        const parts: Blob[] = [];
        record = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm', videoBitsPerSecond: 2300000 });
        record.ondataavailable = (e) => {
          if (e.data.size) parts.push(e.data);
        };
        record.onerror = fail;
        record.onstop = () => {
          if (!alive) return;
          if (!parts.length) {
            fail();
            return;
          }
          sendBlob(new Blob(parts, { type: 'video/webm' }), `Coach-${session.startedAt.slice(0, 10)}.webm`);
          setMode('pause');
        };
        record.start();
      } catch {
        fail();
        return;
      }
    }
    function draw(now: number) {
      if (!ctx) return;
      const elapsed = Math.max(0, now - started),
        i = mode === 'pause' ? still : Math.min(data.frames.length - 1, Math.floor(elapsed / beat));
      if (index.current !== i) {
        index.current = i;
        go(i);
      }
      const t = mode === 'pause' ? 1 : Math.min(1, (elapsed - i * beat) / beat),
        p = 1 - (1 - Math.min(1, t * 2)) ** 4;
      const [label, value, detail] = data.frames[i];
      ctx.fillStyle = '#101014';
      ctx.fillRect(0, 0, 720, 1280);
      ctx.fillStyle = accent;
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(`TITAN   /   ${session.profileId.toUpperCase()}`, 54, 104);
      for (let j = 0; j < data.frames.length; j++) {
        ctx.fillStyle = j <= i ? accent : '#38383e';
        ctx.fillRect(54 + 104 * j, 147, 94, 6);
      }
      ctx.save();
      ctx.translate(360, 550);
      ctx.rotate(-0.16);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.19;
      ctx.lineWidth = 7;
      for (let j = 0; j < 6; j++) {
        ctx.beginPath();
        ctx.arc(0, 0, 205 + 22 * j, -Math.PI / 2, Math.PI * (p * 1.95 - 0.5) - 0.12 * j);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 38px sans-serif';
      ctx.fillText(label, 360, 485);
      ctx.font = '135px Anton, sans-serif';
      ctx.fillStyle = accent;
      ctx.fillText(i === 4 ? `+${Math.round(data.score.earned * p)} XP` : value, 360, 668 + 36 * (1 - p), 630);
      ctx.font = 'bold 32px sans-serif';
      ctx.fillStyle = '#ecedf2';
      let line = '',
        y = 932;
      for (const word of detail.split(' ')) {
        if (ctx.measureText(`${line} ${word}`).width > 600) {
          ctx.fillText(line, 360, y);
          line = '';
          y += 43;
        }
        line = `${line} ${word}`.trim();
      }
      ctx.fillText(line, 360, y);
      ctx.textAlign = 'left';
      ctx.fillStyle = accent;
      ctx.fillRect(54, 1180, 612 * ((i + t) / data.frames.length), 7);
      if (mode === 'pause') return;
      if (elapsed < beat * data.frames.length) handle = requestAnimationFrame(draw);
      else if (record?.state === 'recording') record.stop();
      else setMode('pause');
    }
    draw(started);
    return () => {
      alive = false;
      cancelAnimationFrame(handle);
      if (record?.state === 'recording') record.stop();
      record?.stream.getTracks().forEach((track) => {
        track.stop();
      });
    };
  }, [data, mode, session, still]);
  return (
    <>
      <canvas className="six-film" ref={canvas} width="720" height="1280" aria-label={data.frames[page].join(' · ')} />
      <div className="six-choice">
        <button type="button" onClick={() => setMode(mode === 'pause' ? 'play' : 'pause')}>
          {mode === 'record' ? 'Annuler' : mode === 'pause' ? 'Rejouer' : 'Pause'}
        </button>
        {mode !== 'record' && (
          <button
            type="button"
            onClick={() => {
              index.current = (page + 1) % data.frames.length;
              go(index.current);
              setMode('pause');
            }}
          >
            Suivant
          </button>
        )}
      </div>
      {canRecord && (
        <button
          className="primary-button full"
          type="button"
          disabled={mode === 'record'}
          onClick={() => {
            setError('');
            setMode('record');
          }}
        >
          {mode === 'record' ? 'Création de la vidéo…' : 'Enregistrer la vidéo · WebM'}
        </button>
      )}
      {error && <p role="status">{error}</p>}
    </>
  );
}

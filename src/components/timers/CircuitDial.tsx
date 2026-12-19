import { memo, type ReactNode } from 'react';

export interface CircuitInfo {
  round: number;
  rounds: number;
  position: number;
  movements: string[];
  completed: Set<string>;
}

export const CircuitProgress = memo(function CircuitProgress({
  round,
  rounds,
  position,
  movements,
  completed,
}: CircuitInfo) {
  return (
    <div className="circuit-round">
      <b>
        Tour {round} / {rounds}
      </b>
      <span className="circuit-bars" aria-hidden="true">
        {Array.from({ length: rounds }, (_, index) => index + 1).map((r) => (
          <span key={r}>
            {movements.map((id, i) => (
              <i
                key={id}
                data-state={
                  r === round && i === position ? 'active' : completed.has(`${id}-${r - 1}`) ? 'done' : undefined
                }
              />
            ))}
          </span>
        ))}
      </span>
      <span>
        Mouvement {position + 1}/{movements.length}
      </span>
    </div>
  );
});

export function TimerDial({ progress, children }: { progress: number; children: ReactNode }) {
  const angle = progress * 2 * Math.PI;
  const length = 100 * Math.PI;
  return (
    <div className="tempo-anneau">
      <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <circle className="tempo-ticks" cx="60" cy="60" r="58" pathLength="300" strokeDasharray="1 4" />
        <circle className="tempo-anneau-fond" cx="60" cy="60" r="50" />
        <circle
          className="tempo-anneau-trace"
          cx="60"
          cy="60"
          r="50"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - progress)}
        />
        {progress > 0.01 && (
          <circle className="orbit-head-dot" cx={60 + 50 * Math.cos(angle)} cy={60 + 50 * Math.sin(angle)} r="4" />
        )}
      </svg>
      <div className="tempo-anneau-texte">{children}</div>
    </div>
  );
}

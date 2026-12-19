import { useEffect, useState } from 'react';
import { Expand, Shrink } from './Icons';

export function FullScreenButton() {
  const [active, setActive] = useState(Boolean(document.fullscreenElement));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const sync = () => setActive(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  if (!document.fullscreenEnabled || failed) return null;
  const label = active ? 'Quitter le plein écran' : 'Plein écran';
  return (
    <button
      type="button"
      className="screen-toggle"
      title={label}
      aria-label={label}
      onClick={() => {
        const change = active ? document.exitFullscreen() : document.documentElement.requestFullscreen();
        void change.catch(() => setFailed(true));
      }}
    >
      {active ? <Shrink /> : <Expand />}
    </button>
  );
}

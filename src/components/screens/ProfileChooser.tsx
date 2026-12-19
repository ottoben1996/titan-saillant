import { useEffect, useState } from 'react';
import type { ProfileId } from '../../domain/types';
import { listSessions } from '../../storage/sessionRepository';
import { totalsForWeek } from '../../workout/summary';
import { FullScreenButton } from '../ui/FullScreenButton';
import { ArrowRight, Barbell, Bolt, Calendar, Lock } from '../ui/Icons';
import { LogoMark } from '../ui/LogoMark';

const PROFILES: ReadonlyArray<{ id: ProfileId; name: string; description: string }> = [
  { id: 'ottman', name: 'Ottman', description: 'Force & cardio' },
  { id: 'laura', name: 'Laura', description: 'Tonique & cardio' },
];

interface ProfileChooserProps {
  onChoose: (profile: ProfileId, origin: DOMRect) => void;
}

type ProfileLoadState =
  | { status: 'loading' }
  | { status: 'ready'; counts: Record<ProfileId, number> }
  | { status: 'error' };

function weekStatusLabel(count: number): string {
  if (count === 0) return 'Aucune séance cette semaine';
  return `${count} séance${count > 1 ? 's' : ''} cette semaine`;
}

export function ProfileChooser({ onChoose }: ProfileChooserProps) {
  const [profileLoad, setProfileLoad] = useState<ProfileLoadState>({ status: 'loading' });
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const now = new Date();
    void retryToken;
    const load = async () => {
      try {
        const entries = await Promise.all(
          PROFILES.map(async (profile) => {
            const sessions = await listSessions(profile.id);
            return [profile.id, totalsForWeek(sessions, now).sessions] as const;
          }),
        );
        if (!cancelled)
          setProfileLoad({ status: 'ready', counts: Object.fromEntries(entries) as Record<ProfileId, number> });
      } catch {
        if (!cancelled) setProfileLoad({ status: 'error' });
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [retryToken]);

  return (
    <main className="app-shell studio">
      <header className="studio-bar">
        <span className="coach-logo">
          <LogoMark size={30} />
          Coach<span className="sr-only"> Ottman et Laura</span>
        </span>
        <span className="studio-date">
          <Calendar size={17} />
          {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
        </span>
        <FullScreenButton />
      </header>
      <section className="studio-picker">
        <h1>
          Qui s’entraîne ?<span className="sr-only"> Choisis ton profil</span>
        </h1>
        <p aria-hidden="true">Choisis ton profil pour accéder à ton programme.</p>
        {profileLoad.status === 'loading' && (
          <p className="sr-only" role="status" aria-live="polite">
            Chargement des séances…
          </p>
        )}
        {profileLoad.status === 'error' && (
          <div className="profile-load" role="alert">
            <p>Impossible de charger les séances.</p>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setProfileLoad({ status: 'loading' });
                setRetryToken((token) => token + 1);
              }}
            >
              Réessayer
            </button>
          </div>
        )}
        <div className="posters">
          {PROFILES.map((profile) => (
            <button
              className={`poster poster-${profile.id}`}
              type="button"
              key={profile.id}
              onClick={(event) => onChoose(profile.id, event.currentTarget.getBoundingClientRect())}
            >
              <img src={`${import.meta.env.BASE_URL}${profile.id}.webp`} alt="" draggable={false} />
              <span className="poster-info">
                <strong>{profile.name}</strong>
                <span className="poster-plan">
                  {profile.id === 'ottman' ? <Barbell size={23} strokeWidth={2.25} /> : <Bolt size={19} />}
                  {profile.description}
                </span>
              </span>
              <span className="poster-week">
                <Calendar size={16} />
                <span>
                  {profileLoad.status === 'ready' ? weekStatusLabel(profileLoad.counts[profile.id]) : '\u00A0'}
                </span>
                <span className="poster-arrow">
                  <ArrowRight size={24} strokeWidth={2.2} />
                </span>
              </span>
            </button>
          ))}
        </div>
        <p className="studio-privacy">
          <Lock size={15} />
          Tes données restent sur cet appareil.
        </p>
      </section>
    </main>
  );
}

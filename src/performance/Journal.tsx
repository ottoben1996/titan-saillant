import { useEffect, useState } from 'react';
import type { ExercisePrescription, ProfileId } from '../domain/types';
import { db } from '../storage/db';
import { gallery } from '../storage/localPhotos';

async function convert(file: File) {
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1050 / Math.max(image.width, image.height));
    const c = document.createElement('canvas');
    c.width = Math.round(image.width * scale);
    c.height = Math.round(image.height * scale);
    const ctx = c.getContext('2d');
    if (!ctx) throw Error();
    ctx.drawImage(image, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.84);
  } finally {
    image.close();
  }
}
function Photo({ id, label }: { id: string; label: string }) {
  const [image, setImage] = useState<{ data: string; date: string }>();
  const [error, setError] = useState('');
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let mounted = true;
    gallery
      .get(id)
      .then((v) => {
        if (mounted) setImage(v);
      })
      .catch(() => setError('Stockage indisponible.'));
    return () => {
      mounted = false;
    };
  }, [id]);
  async function choose(file?: File) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const data = await convert(file);
      const row = { id, data, date: new Date().toLocaleDateString('fr-FR') };
      await gallery.put(row);
      setImage(row);
      setAsk(false);
    } catch {
      setError('Impossible de conserver cette image. Essaie une photo JPEG.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="six-photo">
      <b>{label}</b>
      {image && (
        <>
          <img src={image.data} alt={label} />
          <small>{image.date}</small>
        </>
      )}
      <label>
        {busy ? 'Enregistrement…' : image ? 'Remplacer' : 'Ajouter une photo'}
        <input
          type="file"
          accept="image/*"
          disabled={busy}
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
      {image && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (!ask) {
              setAsk(true);
              return;
            }
            void gallery
              .delete(id)
              .then(() => {
                setImage(undefined);
                setAsk(false);
              })
              .catch(() => setError('Suppression impossible.'));
          }}
        >
          {ask ? 'Confirmer la suppression' : 'Retirer'}
        </button>
      )}
      {ask && (
        <button type="button" onClick={() => setAsk(false)}>
          Annuler
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function Photos({ profile }: { profile: ProfileId }) {
  return (
    <>
      <p>
        Choisis deux photos à comparer. Elles restent dans cette application sur ce téléphone. Elles sont exclues des
        exports et des sauvegardes.
      </p>
      <div className="six-pair">
        {['Avant', 'Après'].map((slot) => (
          <Photo key={profile + slot} id={`${profile}:${slot}`} label={slot} />
        ))}
      </div>
    </>
  );
}
export function Machine({ ex, profile, alt }: { ex: ExercisePrescription; profile: ProfileId; alt: boolean }) {
  const key = `machine:${ex.id}${alt ? ':alt' : ''}`;
  const [data, setData] = useState({ seat: '', back: '', number: '', note: '' });
  const [ready, setReady] = useState(false),
    [message, status] = useState('');
  useEffect(() => {
    let mounted = true;
    db.preferences
      .get([profile, key])
      .then((row) => {
        if (!mounted) return;
        const v = row?.value as Record<string, unknown> | null;
        const field = (k: string) => (typeof v?.[k] === 'string' ? v[k] : '');
        setData({ seat: field('seat'), back: field('back'), number: field('number'), note: field('note') });
        setReady(true);
      })
      .catch(() => status('Stockage indisponible.'));
    return () => {
      mounted = false;
    };
  }, [key, profile]);
  async function save() {
    try {
      await db.preferences.put({ profileId: profile, key, value: data });
      window.dispatchEvent(new Event('coach-machine'));
      status('Réglages enregistrés.');
    } catch {
      status('Enregistrement impossible.');
    }
  }
  return (
    <>
      <h3>
        {ex.name}
        {alt ? ' · Variante' : ''}
      </h3>
      <div className="six-setup">
        {(
          [
            ['number', 'Machine n°'],
            ['seat', 'Siège'],
            ['back', 'Dossier'],
          ] as const
        ).map(([field, label]) => (
          <label key={field}>
            {label}
            <input
              disabled={!ready}
              value={data[field]}
              maxLength={25}
              onChange={(e) => {
                setData({ ...data, [field]: e.target.value });
                status('');
              }}
            />
          </label>
        ))}
      </div>
      <label>
        Notes pour la prochaine séance
        <textarea
          disabled={!ready}
          value={data.note}
          maxLength={400}
          rows={3}
          onChange={(e) => {
            setData({ ...data, note: e.target.value });
            status('');
          }}
        />
      </label>
      <button type="button" disabled={!ready} className="primary-button full" onClick={() => void save()}>
        Enregistrer mes réglages
      </button>
      <p role="status">{message}</p>
      <Photo key={profile + key} id={`${profile}:${key}`} label="Photo de la machine" />
      <p>La photo reste sur l’appareil. Les réglages et notes sont inclus dans la sauvegarde du profil.</p>
    </>
  );
}

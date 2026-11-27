import { useId } from 'react';
import { MUSCLE_LABELS, type MuscleId, muscleIds } from '../../domain/muscles';

export { MUSCLE_LABELS, type MuscleId, normalizeMuscle } from '../../domain/muscles';

interface MuscleMapProps {
  primaryMuscles?: readonly string[];
  secondaryMuscles?: readonly string[];
  /**
   * Mode volume : niveau de 0 à 1 par zone, déjà rapporté au maximum de la
   * période. Les zones absentes du relevé restent éteintes, et les muscles
   * principaux ou synergistes ne pilotent plus la couleur.
   */
  intensite?: Readonly<Partial<Record<MuscleId, number>>>;
  /** Zone actuellement mise en évidence (mode interactif). */
  selectedMuscle?: MuscleId | null;
  onSelectMuscle?: (muscle: MuscleId | null) => void;
  /** Rendu encre sur papier : le bilan imprimé, sans accent de thème. */
  monochrome?: boolean;
  /** Titre affiché et nom accessible du schéma. */
  titre?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function MuscleMap({
  primaryMuscles = [],
  secondaryMuscles = [],
  intensite,
  selectedMuscle = null,
  onSelectMuscle,
  monochrome = false,
  titre = 'Muscles sollicités',
  size = 'md',
  className = '',
}: MuscleMapProps) {
  const titleId = useId();
  const descId = useId();

  const primaryIds = muscleIds(primaryMuscles);
  const secondaryIds = muscleIds(secondaryMuscles).filter((id) => !primaryIds.includes(id));
  const primaries = new Set(primaryIds);
  const secondaries = new Set(secondaryIds);

  const enVolume = intensite !== undefined;
  const interactive = Boolean(enVolume && onSelectMuscle);

  const scale = size === 'sm' ? 0.75 : size === 'lg' ? 1.25 : 1.0;
  const width = Math.round(220 * scale);
  const height = Math.round(180 * scale);

  const primaryText = primaryIds.map((id) => MUSCLE_LABELS[id]).join(', ');
  const secondaryText = secondaryIds.map((id) => MUSCLE_LABELS[id]).join(', ');
  const motNiveau = (niveau: number): string => (niveau >= 0.6 ? 'élevé' : niveau >= 0.3 ? 'moyen' : 'faible');
  const zonesTexte = enVolume
    ? (Object.entries(intensite ?? {}) as [MuscleId, number][])
        .sort((a, b) => b[1] - a[1])
        .map(([id, niveau]) => `${MUSCLE_LABELS[id]}\u00a0: volume ${motNiveau(niveau)}`)
    : [];
  const altText = enVolume
    ? zonesTexte.length === 0
      ? 'Aucun volume musculaire sur la période.'
      : `Volume par zone — ${zonesTexte.join(', ')}.`
    : primaryIds.length === 0 && secondaryIds.length === 0
      ? 'Aucun muscle renseigné pour cet exercice.'
      : [
          primaryIds.length > 0 ? `Muscles principaux\u00a0: ${primaryText}.` : null,
          secondaryIds.length > 0 ? `Muscles synergistes\u00a0: ${secondaryText}.` : null,
        ]
          .filter(Boolean)
          .join(' ');

  const zoneActive = monochrome ? '#24312a' : 'var(--accent)';
  const zoneEteinte = monochrome ? '#d9dedb' : 'var(--accent-3)';

  const getColor = (id: MuscleId): string => {
    if (enVolume) return intensite?.[id] !== undefined ? zoneActive : zoneEteinte;
    if (primaries.has(id)) return zoneActive;
    if (secondaries.has(id)) return monochrome ? '#6b7a71' : 'var(--accent-2)';
    return zoneEteinte;
  };

  const getOpacity = (id: MuscleId): number => {
    if (enVolume) {
      const niveau = intensite?.[id];
      if (niveau === undefined) return 1;
      const borne = Math.max(0, Math.min(1, niveau));
      return Math.round((0.18 + 0.82 * borne) * 100) / 100;
    }
    if (primaries.has(id)) return 1;
    if (secondaries.has(id)) return 0.95;
    return 1;
  };

  const muscleProps = (id: MuscleId) => {
    const active = enVolume ? intensite?.[id] !== undefined : primaries.has(id) || secondaries.has(id);
    return {
      className: `muscle-zone${active ? ' active' : ''}${selectedMuscle === id ? ' selected' : ''}`,
      style: {
        fill: getColor(id),
        stroke: selectedMuscle === id ? 'var(--text-1)' : monochrome ? '#b5bfb9' : 'rgb(255 255 255 / 0.14)',
        strokeWidth: selectedMuscle === id ? 1.4 : 0.6,
        cursor: interactive && active ? 'pointer' : undefined,
      },
      opacity: getOpacity(id),
      onClick: interactive && active ? () => onSelectMuscle?.(selectedMuscle === id ? null : id) : undefined,
    };
  };

  const silhouetteStyle = monochrome ? { fill: '#eef1ef', stroke: '#c6cec9' } : undefined;

  return (
    <div
      className={`muscle-map-wrapper${enVolume ? ' is-heatmap' : ''} ${className}`.trim()}
      role="img"
      aria-labelledby={titleId}
      aria-describedby={descId}
    >
      <p id={titleId} className="muscle-map-title">
        {titre}
      </p>
      <p id={descId} className="visually-hidden">
        {altText}
      </p>

      <div className="muscle-map-views" aria-hidden={interactive ? undefined : 'true'}>
        {/* VUE ANTÉRIEURE (FACE) */}
        <div className="muscle-figure">
          <span className="figure-label">FACE</span>
          <svg viewBox="0 0 100 164" className="muscle-svg" width={width / 2} height={height} role="img">
            <title>Vue de face des muscles sollicités</title>
            <path
              className="muscle-silhouette"
              style={silhouetteStyle}
              d="M50 5 C54.5 5 57.5 8.5 57.5 13 C57.5 16.5 55.5 19.5 53.5 20.5 L54 24 C60 24.5 66.5 26 70 29 C73.5 32 75 38 75.5 46 L77 65 L78.5 79 C78.5 81 76 82 74.5 80 L71.5 67 L68.5 52 L65.5 48 L63.5 64 C65.5 73 66 86 64.5 104 L64 114 C65.5 123 64.5 137 62 149 L63.5 156 C63.5 158 58 158.5 57 156 L56 146 L54.5 114 L52 75 L48 75 L45.5 114 L44 146 L43 156 C42 158.5 36.5 158 36.5 156 L38 149 C35.5 137 34.5 123 36 114 L35.5 104 C34 86 34.5 73 36.5 64 L34.5 48 L31.5 52 L28.5 67 L25.5 80 C24 82 21.5 81 21.5 79 L23 65 L24.5 46 C25 38 26.5 32 30 29 C33.5 26 40 24.5 46 24 L46.5 20.5 C44.5 19.5 42.5 16.5 42.5 13 C42.5 8.5 45.5 5 50 5 Z"
            />

            <path d="M36 26 C31 27 27.5 32 28.5 39 C31.5 39 35.5 35 37 29 Z" {...muscleProps('shoulders')} />
            <path d="M64 26 C69 27 72.5 32 71.5 39 C68.5 39 64.5 35 63 29 Z" {...muscleProps('shoulders')} />

            <path
              d="M38 27 C43 26.5 49 28.5 49.2 38.5 C43.5 40.5 37 38.5 35.5 34 C35.5 30.5 36.5 27.5 38 27 Z"
              {...muscleProps('chest')}
            />
            <path
              d="M62 27 C57 26.5 51 28.5 50.8 38.5 C56.5 40.5 63 38.5 64.5 34 C64.5 30.5 63.5 27.5 62 27 Z"
              {...muscleProps('chest')}
            />

            <path d="M27.5 40 C25.5 45.5 25.5 52.5 28 57.5 C31 56 32.5 49.5 31.5 41.5 Z" {...muscleProps('biceps')} />
            <path d="M72.5 40 C74.5 45.5 74.5 52.5 72 57.5 C69 56 67.5 49.5 68.5 41.5 Z" {...muscleProps('biceps')} />

            <path d="M26.5 58.5 C24 65 23.5 73 25.5 79 C28 77.5 29.8 70.5 29.5 60 Z" {...muscleProps('forearms')} />
            <path d="M73.5 58.5 C76 65 76.5 73 74.5 79 C72 77.5 70.2 70.5 70.5 60 Z" {...muscleProps('forearms')} />

            <path
              d="M43 41.5 L57 41.5 C57 50 56 59 54.5 66.5 L45.5 66.5 C44 59 43 50 43 41.5 Z"
              {...muscleProps('abs')}
            />

            <path
              d="M38 69 C35.5 79 35.5 96 38.5 110 C42.5 110 46 99 47.2 81 C47.2 73 43.8 69 38 69 Z"
              {...muscleProps('quads')}
            />
            <path
              d="M62 69 C64.5 79 64.5 96 61.5 110 C57.5 110 54 99 52.8 81 C52.8 73 56.2 69 62 69 Z"
              {...muscleProps('quads')}
            />

            <path
              d="M37.5 116 C36 124 36.8 137 39.2 147 C42.2 146.5 43.5 137 43.2 125 C43.2 119 41 116 37.5 116 Z"
              {...muscleProps('calves')}
            />
            <path
              d="M62.5 116 C64 124 63.2 137 60.8 147 C57.8 146.5 56.5 137 56.8 125 C56.8 119 59 116 62.5 116 Z"
              {...muscleProps('calves')}
            />
          </svg>
        </div>

        {/* VUE POSTÉRIEURE (DOS) */}
        <div className="muscle-figure">
          <span className="figure-label">DOS</span>
          <svg viewBox="0 0 100 164" className="muscle-svg" width={width / 2} height={height} role="img">
            <title>Vue de dos des muscles sollicités</title>
            <path
              className="muscle-silhouette"
              style={silhouetteStyle}
              d="M50 5 C54.5 5 57.5 8.5 57.5 13 C57.5 16.5 55.5 19.5 53.5 20.5 L54 24 C60 24.5 66.5 26 70 29 C73.5 32 75 38 75.5 46 L77 65 L78.5 79 C78.5 81 76 82 74.5 80 L71.5 67 L68.5 52 L65.5 48 L63.5 64 C65.5 73 66 86 64.5 104 L64 114 C65.5 123 64.5 137 62 149 L63.5 156 C63.5 158 58 158.5 57 156 L56 146 L54.5 114 L52 75 L48 75 L45.5 114 L44 146 L43 156 C42 158.5 36.5 158 36.5 156 L38 149 C35.5 137 34.5 123 36 114 L35.5 104 C34 86 34.5 73 36.5 64 L34.5 48 L31.5 52 L28.5 67 L25.5 80 C24 82 21.5 81 21.5 79 L23 65 L24.5 46 C25 38 26.5 32 30 29 C33.5 26 40 24.5 46 24 L46.5 20.5 C44.5 19.5 42.5 16.5 42.5 13 C42.5 8.5 45.5 5 50 5 Z"
            />

            <path d="M44 23.5 L56 23.5 L63 30.5 L50 40 L37 30.5 Z" {...muscleProps('traps')} />
            <path d="M35.5 27 C31 28.5 28.5 34.5 31 40 C34 39 36.8 34 37.2 29 Z" {...muscleProps('shoulders')} />
            <path d="M64.5 27 C69 28.5 71.5 34.5 69 40 C66 39 63.2 34 62.8 29 Z" {...muscleProps('shoulders')} />

            <path d="M37.5 33 C42.5 36.5 48 40 48.5 55 C42 54.5 37.5 49 35 41 Z" {...muscleProps('lats')} />
            <path d="M62.5 33 C57.5 36.5 52 40 51.5 55 C58 54.5 62.5 49 65 41 Z" {...muscleProps('lats')} />

            <path
              d="M28 39.5 C26.5 46.5 26.5 53.5 29 58.5 C31.5 56.5 32.5 49.5 31.5 41 Z"
              {...muscleProps('triceps')}
            />
            <path
              d="M72 39.5 C73.5 46.5 73.5 53.5 71 58.5 C68.5 56.5 67.5 49.5 68.5 41 Z"
              {...muscleProps('triceps')}
            />

            <path d="M44.5 55.5 L55.5 55.5 L54.2 66.5 L45.8 66.5 Z" {...muscleProps('lower-back')} />

            <path d="M37.5 67.5 C43.5 66.5 48.5 69.5 49.2 81 C43.8 84 37.5 82.5 35 76 Z" {...muscleProps('glutes')} />
            <path d="M62.5 67.5 C56.5 66.5 51.5 69.5 50.8 81 C56.2 84 62.5 82.5 65 76 Z" {...muscleProps('glutes')} />

            <path d="M37.5 83 C40.5 83 47.2 85 46.5 106 C42 108 37.8 104.5 37 94 Z" {...muscleProps('hamstrings')} />
            <path d="M62.5 83 C59.5 83 52.8 85 53.5 106 C58 108 62.2 104.5 63 94 Z" {...muscleProps('hamstrings')} />

            <path
              d="M37.5 114 C35.5 122 36.2 137 39.2 147 C42.5 146.5 44.2 135 44 123.5 C44 117.5 41.2 114 37.5 114 Z"
              {...muscleProps('calves')}
            />
            <path
              d="M62.5 114 C64.5 122 63.8 137 60.8 147 C57.5 146.5 55.8 135 56 123.5 C56 117.5 58.8 114 62.5 114 Z"
              {...muscleProps('calves')}
            />
          </svg>
        </div>
      </div>

      {enVolume ? (
        <div className="muscle-map-legend">
          {[
            { opacite: 0.34, libelle: 'Peu' },
            { opacite: 0.67, libelle: 'Moyen' },
            { opacite: 1, libelle: 'Beaucoup' },
          ].map((palier) => (
            <div className="legend-item" key={palier.libelle}>
              <span
                className="legend-dot"
                style={{ background: zoneActive, opacity: palier.opacite }}
                aria-hidden="true"
              />
              <span>{palier.libelle}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="muscle-map-legend">
          <div className="legend-item">
            <span className="legend-dot primary" aria-hidden="true" />
            <span>Moteur principal</span>
          </div>
          {secondaries.size > 0 && (
            <div className="legend-item">
              <span className="legend-dot secondary" aria-hidden="true" />
              <span>Synergiste / stabilisateur</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

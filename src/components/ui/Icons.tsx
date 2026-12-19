import type { ReactNode } from 'react';

/** Épaisseur et taille de la signature iconographique Titan. */
export const ICON_STROKE_WIDTH = 1.65;
export const ICON_DEFAULT_SIZE = 20;

const PREMIUM_ICON_CLASS = 'premium-icon';

export type IconProps = {
  size?: number;
  /** @deprecated conservé pour compatibilité ; l'épaisseur se règle via strokeWidth. */
  weight?: string;
  strokeWidth?: number;
  className?: string;
};

export const Icon = ({
  children,
  size = ICON_DEFAULT_SIZE,
  strokeWidth = ICON_STROKE_WIDTH,
  className,
}: IconProps & { children: ReactNode }) => (
  <svg
    aria-hidden="true"
    focusable="false"
    width={size}
    height={size}
    className={[PREMIUM_ICON_CLASS, className].filter(Boolean).join(' ')}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    shapeRendering="geometricPrecision"
    vectorEffect="non-scaling-stroke"
  >
    <path d={String(children)} />
  </svg>
);

/** Buste et deux repères : l'onglet « Anatomie & Repères » du tutoriel. */
export const Anatomie = (p: IconProps) => (
  <Icon {...p}>
    M14.4 6.2a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0ZM12 8.6v2.8M8.6 21v-5.2c0-2.5 1.5-4.4 3.4-4.4s3.4 1.9 3.4
    4.4V21h-6.8ZM10.7 17h.01M13.3 17h.01
  </Icon>
);
export const ArrowLeft = (p: IconProps) => <Icon {...p}>M19 12H5m7 7-7-7 7-7</Icon>;
export const ArrowRight = (p: IconProps) => <Icon {...p}>M5 12h14m-7-7 7 7-7 7</Icon>;
export const Lock = (p: IconProps) => (
  <Icon {...p}>M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM7 10V7a5 5 0 0 1 10 0v3M12 14v3</Icon>
);
export const Expand = (p: IconProps) => <Icon {...p}>M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5</Icon>;
export const Shrink = (p: IconProps) => <Icon {...p}>M9 4v5H4m11-5v5h5M4 15h5v5m6 0v-5h5</Icon>;
export const ArrowUpRight = (p: IconProps) => <Icon {...p}>M7 17 17 7M8 7h9v9</Icon>;
export const Barbell = (p: IconProps) => <Icon {...p}>M6 9v6m12-6v6M3 10v4m18-4v4M6 12h12M3 12h3m12 0h3</Icon>;
export const Bolt = (p: IconProps) => <Icon {...p}>m13 2-9 12h7l-1 8 9-12h-7l1-8Z</Icon>;
export const Check = (p: IconProps) => <Icon {...p}>m5 12 4 4L19 6</Icon>;
export const ChevronRight = (p: IconProps) => <Icon {...p}>m9 5 7 7-7 7</Icon>;
export const Clock = (p: IconProps) => <Icon {...p}>M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z</Icon>;
export const DownloadSimple = (p: IconProps) => <Icon {...p}>M12 3v12m0 0 4-4m-4 4-4-4M5 21h14</Icon>;
export const Feather = (p: IconProps) => (
  <Icon {...p}>M20 4C12 3 5 7 5 14c0 3 2 5 5 5 7 0 8-8 8-15M4 20l8-8m-4 4h5</Icon>
);
export const Gear = (p: IconProps) => (
  <Icon {...p}>
    M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm8 4-2 .7-.3 1.3 1.2 1.7-1.7 1.7-1.7-1.2-1.3.3-.7 2h-2.4l-.7-2-1.3-.3-1.7
    1.2-1.7-1.7L6.9 14l-.3-1.3-2-.7v-2l2-.7.3-1.3-1.2-1.7 1.7-1.7 1.7 1.2 1.3-.3.7-2h2.4l.7 2 1.3.3 1.7 1.2 1.7-1.7L17.1
    8l.3 1.3 2 .7v2Z
  </Icon>
);
export const Leaf = (p: IconProps) => (
  <Icon {...p}>M20 4C10 4 4 8 4 15c0 3 2 5 5 5 7 0 11-6 11-16ZM4 20c2-5 6-8 11-10</Icon>
);
export const List = (p: IconProps) => <Icon {...p}>M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01</Icon>;
export const Minus = (p: IconProps) => <Icon {...p}>M5 12h14</Icon>;
export const Person = (p: IconProps) => <Icon {...p}>M20 21a8 8 0 0 0-16 0m12-11a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z</Icon>;
export const Play = (p: IconProps) => <Icon {...p}>m8 5 11 7-11 7V5Z</Icon>;
export const Plus = (p: IconProps) => <Icon {...p}>M12 5v14m-7-7h14</Icon>;
export const Repeat = (p: IconProps) => (
  <Icon {...p}>M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3</Icon>
);
export const Timer = (p: IconProps) => <Icon {...p}>M9 2h6M12 6v6l3 2m5-2a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z</Icon>;
export const Trash = (p: IconProps) => <Icon {...p}>M4 7h16m-10 4v6m4-6v6M9 7V4h6v3m-9 0 1 14h10l1-14</Icon>;
export const TrendDown = (p: IconProps) => <Icon {...p}>M4 7l6 6 4-4 6 6m-5 0h5v-5</Icon>;
export const TrendUp = (p: IconProps) => <Icon {...p}>M4 17l6-6 4 4 6-6m-5 0h5v5</Icon>;
export const Undo = (p: IconProps) => <Icon {...p}>M3 10h10a5 5 0 0 1 5 5v2m-15-7 4-4m-4 4 4 4</Icon>;
export const UserCircle = (p: IconProps) => <Person {...p} />;
export const Video = (p: IconProps) => <Icon {...p}>m4 5 12 7-12 7V5Zm12 4 4-2v10l-4-2</Icon>;
export const Warning = (p: IconProps) => <Icon {...p}>m12 3 10 18H2L12 3Zm0 6v5m0 3h.01</Icon>;
export const X = (p: IconProps) => <Icon {...p}>M6 6l12 12M18 6 6 18</Icon>;
export const ChartLine = (p: IconProps) => <Icon {...p}>M4 19V5m0 14h16M7 15l3-4 3 2 5-7</Icon>;
export const Battery = (p: IconProps) => (
  <Icon {...p}>M4 8h13a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Zm17 3v2M6 11v2m3-2v2</Icon>
);
export const Calendar = (p: IconProps) => (
  <Icon {...p}>M8 3v3m8-3v3M4 10h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z</Icon>
);
export const ChevronDown = (p: IconProps) => <Icon {...p}>m5 9 7 7 7-7</Icon>;
export const ChevronLeft = (p: IconProps) => <Icon {...p}>m15 5-7 7 7 7</Icon>;
/** Trois points du menu « Plus d'options » : le trait épais en fait des pastilles. */
export const Ellipsis = (p: IconProps) => (
  <Icon strokeWidth={3} {...p}>
    M6 12h.01M12 12h.01M18 12h.01
  </Icon>
);
export const Moon = (p: IconProps) => <Icon {...p}>M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z</Icon>;
/** Deux anneaux concentriques : l'onglet « Aujourd'hui », comme le résumé d'Activité. */
export const Rings = (p: IconProps) => (
  <Icon {...p}>M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z</Icon>
);
/** Deux barres : le minuteur en cours se met en pause. */
export const Pause = (p: IconProps) => <Icon {...p}>M8 5v14M16 5v14</Icon>;
/** Partage natif : flèche sortant d'un cadre ouvert. */
export const Share = (p: IconProps) => (
  <Icon {...p}>M12 15V4m0 0-4 4m4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5</Icon>
);
/** Trophée minimal : record personnel battu. */
export const Trophy = (p: IconProps) => (
  <Icon {...p}>M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4v2a3 3 0 0 0 3 3m10-5h3v2a3 3 0 0 1-3 3</Icon>
);

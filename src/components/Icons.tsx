// Icônes SVG inline (pas d'emoji).
import type { SoundIconKind } from "../audio/sounds";

type P = { size?: number };
const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

/** Logo : cadran de cadenas stylisé. */
export function Logo({ size = 26 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="var(--accent)" strokeWidth="2" />
      <g stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round">
        <path d="M12 3.8v2.4M12 17.8v2.4M3.8 12h2.4M17.8 12h2.4" />
        <path d="M6.2 6.2l1.2 1.2M16.6 16.6l1.2 1.2M17.8 6.2l-1.2 1.2M7.4 16.6l-1.2 1.2" opacity="0.55" />
      </g>
      <circle cx="12" cy="12" r="3.2" fill="var(--accent)" />
      <path d="M12 12l0-5" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Métronome (bouton « Clic seul »). */
export const IconMetronome = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M9 3h6l4 18H5z" />
    <path d="M12 16l5-9" />
    <path d="M7.5 14h9" opacity="0.5" />
  </svg>
);

export const IconPlay = ({ size = 20 }: P) => (
  <svg {...base(size)} fill="currentColor" stroke="none">
    <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z" />
  </svg>
);
export const IconPause = ({ size = 20 }: P) => (
  <svg {...base(size)} fill="currentColor" stroke="none">
    <rect x="6" y="4.5" width="4.2" height="15" rx="1.2" />
    <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2" />
  </svg>
);
export const IconUp = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M6 15l6-6 6 6" />
  </svg>
);
export const IconDown = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M6 9l6 6 6-6" />
  </svg>
);
export const IconLeft = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M15 6l-6 6 6 6" />
  </svg>
);
export const IconRight = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M9 6l6 6-6 6" />
  </svg>
);
export const IconMinus = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M5 12h14" />
  </svg>
);
export const IconPlus = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);
export const IconChain = ({ size = 16 }: P) => (
  <svg {...base(size)}>
    <path d="M10 13.5a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.2 1.2" />
    <path d="M14 10.5a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.2-1.2" />
  </svg>
);
export const IconShuffle = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
  </svg>
);
export const IconTap = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3v2M12 19v2M3 12h2M19 12h2" opacity="0.6" />
  </svg>
);
export const IconClick = ({ on, size = 20 }: P & { on: boolean }) => (
  <svg {...base(size)}>
    <path d="M4 9v6h4l5 4V5L8 9H4z" />
    {on ? <path d="M16.5 8.5a5 5 0 0 1 0 7" /> : <path d="M17 9l4 6M21 9l-4 6" />}
  </svg>
);

/** Petite icône de chaque son du carrousel. */
export function SoundIcon({ id, size = 28 }: { id: SoundIconKind; size?: number }) {
  const p = base(size);
  switch (id) {
    case "bip":
      return (
        <svg {...p}>
          <path d="M8 21h8l-2.5-17h-3z" />
          <path d="M12 16l5-9" />
          <path d="M6 21h12" />
        </svg>
      );
    case "caisse":
      return (
        <svg {...p}>
          <ellipse cx="12" cy="9" rx="8" ry="3" />
          <path d="M4 9v6c0 1.7 3.6 3 8 3s8-1.3 8-3V9" />
          <path d="M8 4l3 4M18 3l-4 5" />
        </svg>
      );
    case "cercle":
      return (
        <svg {...p}>
          <ellipse cx="12" cy="11" rx="8" ry="3" />
          <path d="M4 11v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5" />
          <path d="M6 10.5L21 4" />
        </svg>
      );
    case "claves":
      return (
        <svg {...p}>
          <path d="M3 17L17 7" strokeWidth="3" />
          <path d="M7 4l14 11" strokeWidth="3" />
        </svg>
      );
    case "woodblock":
      return (
        <svg {...p}>
          <rect x="3" y="9" width="18" height="8" rx="2.5" />
          <path d="M6 13h12" />
          <path d="M14 3l-3 6" />
        </svg>
      );
    case "charleston":
      return (
        <svg {...p}>
          <path d="M4 8c2.5-2 13.5-2 16 0" />
          <path d="M4 11c2.5 2 13.5 2 16 0" />
          <path d="M12 5v16M9 21h6" />
        </svg>
      );
    case "cloche":
      return (
        <svg {...p}>
          <path d="M8 4h8l3 15H5z" />
          <path d="M10 4V2h4v2" />
          <path d="M8 11h8" />
        </svg>
      );
    case "mains":
      return (
        <svg {...p}>
          <path d="M9 21l-4-6V9a1.5 1.5 0 0 1 3 0v3" />
          <path d="M8 12V6a1.5 1.5 0 0 1 3 0v6M11 11V5a1.5 1.5 0 0 1 3 0v6M14 11V7a1.5 1.5 0 0 1 3 0v8l-2 6" />
          <path d="M19 3l1.5-1.5M21 7h1.5" />
        </svg>
      );
    case "grosse":
      return (
        <svg {...p}>
          <circle cx="12" cy="13" r="8" />
          <circle cx="12" cy="13" r="3.5" />
          <path d="M4 21h16" />
        </svg>
      );
  }
}

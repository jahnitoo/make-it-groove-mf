// Modèle rythmique : une mesure à 4/4, 1 temps = 24 ticks (divisible par 2, 3 et 8).
// Fonctions pures, aucune dépendance à l'interface.

export const BEAT = 24;
export const BEATS = 4;
export const MEASURE = BEAT * BEATS; // 96

/**
 * Un morceau de figure à l'intérieur d'un temps. Une durée de 8 ticks est une croche de triolet,
 * une durée de 4 ticks une double croche de sextolet.
 */
export interface Piece {
  dur: number;
  rest: boolean;
}

export type FaceId =
  | "noire"
  | "soupir"
  | "2c"
  | "c-ds"
  | "ds-c"
  | "2ds"
  | "4d"
  | "c-2d"
  | "2d-c"
  | "d-c-d"
  | "cp-d"
  | "d-cp"
  | "triolet"
  | "swing"
  | "triolet-trou"
  | "sextolet"
  | "8t"
  | "2t-silence"
  | "tenu"
  | "blanche"
  | "blanche-pointee"
  | "ronde";

export interface Face {
  id: FaceId;
  /** Nom affiché sous la figure. */
  name: string;
  /** "beat" : remplit un temps ; "tenu" : prolonge la note précédente ; "long" : figure de plusieurs temps. */
  kind: "beat" | "tenu" | "long";
  /** Nombre de temps couverts (1 sauf figures longues). */
  span: number;
  /** Morceaux du temps, pour kind = "beat". */
  pieces: Piece[];
}

const n = (dur: number): Piece => ({ dur, rest: false });
const r = (dur: number): Piece => ({ dur, rest: true });

/** Ordre des faces sur chaque molette (identique pour les 4, comme un vrai cadenas). */
export const FACES: Face[] = [
  { id: "noire", name: "Noire", kind: "beat", span: 1, pieces: [n(24)] },
  { id: "soupir", name: "Soupir", kind: "beat", span: 1, pieces: [r(24)] },
  { id: "2c", name: "2 croches", kind: "beat", span: 1, pieces: [n(12), n(12)] },
  { id: "c-ds", name: "Croche + demi-soupir", kind: "beat", span: 1, pieces: [n(12), r(12)] },
  { id: "ds-c", name: "Demi-soupir + croche", kind: "beat", span: 1, pieces: [r(12), n(12)] },
  { id: "2ds", name: "2 demi-soupirs", kind: "beat", span: 1, pieces: [r(12), r(12)] },
  { id: "4d", name: "4 doubles croches", kind: "beat", span: 1, pieces: [n(6), n(6), n(6), n(6)] },
  { id: "c-2d", name: "Croche + 2 doubles", kind: "beat", span: 1, pieces: [n(12), n(6), n(6)] },
  { id: "2d-c", name: "2 doubles + croche", kind: "beat", span: 1, pieces: [n(6), n(6), n(12)] },
  { id: "d-c-d", name: "Double + croche + double", kind: "beat", span: 1, pieces: [n(6), n(12), n(6)] },
  { id: "cp-d", name: "Croche pointée + double", kind: "beat", span: 1, pieces: [n(18), n(6)] },
  { id: "d-cp", name: "Double + croche pointée", kind: "beat", span: 1, pieces: [n(6), n(18)] },
  { id: "triolet", name: "Triolet de croches", kind: "beat", span: 1, pieces: [n(8), n(8), n(8)] },
  // Croches swing : le triolet sans la note du milieu, tenu (noire + croche) ou remplacé par un silence.
  { id: "swing", name: "Swing : noire + croche (triolet)", kind: "beat", span: 1, pieces: [n(16), n(8)] },
  { id: "triolet-trou", name: "Triolet sans la note du milieu", kind: "beat", span: 1, pieces: [n(8), r(8), n(8)] },
  // Sextolet : 6 doubles croches dans le temps (au lieu de 4), 4 ticks chacune.
  { id: "sextolet", name: "Sextolet de doubles", kind: "beat", span: 1, pieces: Array.from({ length: 6 }, () => n(4)) },
  { id: "8t", name: "8 triples croches", kind: "beat", span: 1, pieces: Array.from({ length: 8 }, () => n(3)) },
  // Deux triples croches au début du temps, puis silence (quart de soupir + demi-soupir).
  { id: "2t-silence", name: "2 triples + silence", kind: "beat", span: 1, pieces: [n(3), n(3), r(6), r(12)] },
  { id: "tenu", name: "Tenu", kind: "tenu", span: 1, pieces: [] },
  { id: "blanche", name: "Blanche", kind: "long", span: 2, pieces: [] },
  { id: "blanche-pointee", name: "Blanche pointée", kind: "long", span: 3, pieces: [] },
  { id: "ronde", name: "Ronde", kind: "long", span: 4, pieces: [] },
];

export const FACE_BY_ID: Record<FaceId, Face> = Object.fromEntries(FACES.map((f) => [f.id, f])) as Record<FaceId, Face>;

/**
 * Symbole écrit sur la portée.
 * - tie : la note est liée au symbole suivant ;
 * - dur 8 (ou un multiple impair de 8) : croche de triolet ; dur 4 : double croche de sextolet.
 */
export interface Sym {
  start: number;
  dur: number;
  rest: boolean;
  tie?: boolean;
}

/** Événement rythmique : ce que l'on entend (une attaque et sa durée, ou un silence). */
export interface RhythmEvent {
  start: number;
  dur: number;
  rest: boolean;
}

/** Durée irrégulière (triolet, sextolet) : ne tombe pas sur la grille binaire de 3 ticks. */
export const isTriplet = (dur: number) => dur % 3 !== 0;
/** Double croche de sextolet. */
export const isSextuplet = (dur: number) => dur === 4;

/** Nom d'un symbole en français (pour les explications). */
export function symName(s: Sym): string {
  if (s.rest) {
    if (s.dur === MEASURE) return "pause";
    if (s.dur === 48) return "demi-pause";
    if (s.dur === 24) return "soupir";
    if (s.dur === 12) return "demi-soupir";
    if (s.dur === 6) return "quart de soupir";
    if (s.dur === 8) return "demi-soupir de triolet";
    return "silence";
  }
  switch (s.dur) {
    case 96:
      return "ronde";
    case 72:
      return "blanche pointée";
    case 48:
      return "blanche";
    case 24:
      return "noire";
    case 18:
      return "croche pointée";
    case 12:
      return "croche";
    case 16:
      return "noire de triolet";
    case 8:
      return "croche de triolet";
    case 4:
      return "double croche de sextolet";
    case 6:
      return "double croche";
    case 3:
      return "triple croche";
  }
  return "note";
}

/** Numéro de temps (1 à 4) d'une position en ticks. */
export const beatNumber = (tick: number) => Math.floor(tick / BEAT) + 1;

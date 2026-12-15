// Préférences persistées dans localStorage (modèle : src/lib/prefs.ts de Holy Pitch).
import type { SoundId } from "../audio/sounds";
import { SOUNDS } from "../audio/sounds";
import { DEFAULT_COMBO, isValidCombo, type Combo } from "../theory/combination";

export interface Prefs {
  bpm: number;
  sound: SoundId;
  combo: Combo;
  accent: boolean;
  backingClick: boolean;
  countIn: boolean;
  /** Petit « clic » à chaque cran de molette. */
  detentClicks: boolean;
  /** Équilibre clic du métronome (0) / son du rythme (1). Le volume général reste à fond. */
  balance: number;
  /** Synchro image / son : correction en ms ajoutée à la latence annoncée par le navigateur (voir GrooveSettings). */
  avOffsetMs: number;
  /** Version de la liste des sons (2 : échantillons réels ajoutés, v1.4.0). */
  soundSet: number;
}

/** Passage à la v1.4.0 : un son synthétisé choisi avant l'arrivée des vrais sons devient son équivalent réel. */
const TO_REAL: Partial<Record<SoundId, SoundId>> = {
  caisse: "caisse-reelle",
  charleston: "charleston-reel",
  cloche: "cloche-reelle",
  grosse: "grosse-reelle",
};

export const DEFAULT_PREFS: Prefs = {
  bpm: 90,
  sound: "caisse-reelle",
  combo: DEFAULT_COMBO,
  accent: true,
  backingClick: false,
  countIn: true,
  detentClicks: true,
  balance: 0.5,
  avOffsetMs: 0,
  soundSet: 2,
};

export const PREFS_KEY = "makeitgroove.prefs.v1";

export const BPM_MIN = 30;
export const BPM_MAX = 240;
export const AV_MIN = -200;
export const AV_MAX = 600;

const clamp = (v: unknown, lo: number, hi: number, dflt: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : dflt;

/** Relit les préférences ; toute valeur abîmée est remplacée par sa valeur par défaut. */
export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<Prefs>;
    // v1.6.0 : plus de face « Ronde » ; une ronde enregistrée devient blanche + tenu + tenu (même rythme).
    if (Array.isArray(p.combo) && (p.combo as string[])[0] === "ronde") p.combo = ["blanche", "tenu", "tenu", "tenu"];
    if (p.soundSet !== 2 && p.sound && TO_REAL[p.sound]) p.sound = TO_REAL[p.sound];
    const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
    return {
      bpm: Math.round(clamp(p.bpm, BPM_MIN, BPM_MAX, DEFAULT_PREFS.bpm)),
      sound: SOUNDS.some((s) => s.id === p.sound) ? (p.sound as SoundId) : DEFAULT_PREFS.sound,
      combo: isValidCombo(p.combo) ? p.combo : DEFAULT_PREFS.combo,
      accent: bool(p.accent, DEFAULT_PREFS.accent),
      backingClick: bool(p.backingClick, DEFAULT_PREFS.backingClick),
      countIn: bool(p.countIn, DEFAULT_PREFS.countIn),
      detentClicks: bool(p.detentClicks, DEFAULT_PREFS.detentClicks),
      balance: clamp(p.balance, 0, 1, DEFAULT_PREFS.balance),
      avOffsetMs: Math.round(clamp(p.avOffsetMs, AV_MIN, AV_MAX, DEFAULT_PREFS.avOffsetMs)),
      soundSet: 2,
    };
  } catch {
    /* stockage indisponible ou illisible */
  }
  return DEFAULT_PREFS;
}

export function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* stockage indisponible */
  }
}

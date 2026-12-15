// Combinaison des 4 molettes : validité, verrouillage des figures longues, écriture littérale.
import { BEAT, BEATS, FACE_BY_ID, FACES, MEASURE, type FaceId, type RhythmEvent, type Sym } from "./model";

/** Une face par molette. Une molette verrouillée par une figure longue vaut "tenu". */
export type Combo = FaceId[];

export const DEFAULT_COMBO: Combo = ["noire", "2c", "noire", "2c"];

/**
 * Pour chaque molette : l'indice de la molette dont la figure longue la verrouille, ou -1.
 */
export function lockedBy(combo: Combo): number[] {
  const out = new Array<number>(BEATS).fill(-1);
  let owner = -1;
  let until = 0;
  for (let i = 0; i < BEATS; i++) {
    if (i < until) {
      out[i] = owner;
      continue;
    }
    const f = FACE_BY_ID[combo[i]];
    if (f.kind === "long") {
      owner = i;
      until = i + f.span;
    }
  }
  return out;
}

/** La molette i se termine-t-elle sur une note (et non sur un silence) ? */
function endsWithNote(combo: Combo, i: number): boolean {
  const f = FACE_BY_ID[combo[i]];
  if (f.kind !== "beat") return true; // tenu ou figure longue : c'est une note
  return !f.pieces[f.pieces.length - 1].rest;
}

/** Pourquoi une face n'est pas disponible sur la molette i (ou null si elle l'est). */
export function faceUnavailable(combo: Combo, i: number, id: FaceId): string | null {
  const f = FACE_BY_ID[id];
  if (f.kind === "long" && i + f.span > BEATS) {
    return `Une ${f.name.toLowerCase()} dure ${f.span} temps : elle ne tient pas à partir du temps ${i + 1}.`;
  }
  if (f.kind === "tenu") {
    if (i === 0) return "Le premier temps ne peut pas prolonger une note : il n'y en a pas avant.";
    const lb = lockedBy(combo);
    // Ce qui précède : la fin de la figure qui couvre le temps i-1.
    const prev = lb[i - 1] >= 0 ? lb[i - 1] : i - 1;
    if (!endsWithNote(combo, prev)) return "« Tenu » prolonge une note : impossible après un silence.";
  }
  return null;
}

export function isValidCombo(combo: unknown): combo is Combo {
  if (!Array.isArray(combo) || combo.length !== BEATS) return false;
  if (!combo.every((id) => typeof id === "string" && id in FACE_BY_ID)) return false;
  const c = combo as Combo;
  const lb = lockedBy(c);
  for (let i = 0; i < BEATS; i++) {
    if (lb[i] >= 0) {
      if (c[i] !== "tenu") return false;
      continue;
    }
    if (faceUnavailable(c, i, c[i])) return false;
  }
  return true;
}

/** Pour chaque molette verrouillée : la face qu'elle avait avant, à lui rendre quand elle est libérée. */
export type Hidden = (FaceId | null)[];

export const NO_HIDDEN: Hidden = [null, null, null, null];

export interface SetResult {
  combo: Combo;
  /** Phrases expliquant les molettes modifiées automatiquement. */
  notes: string[];
  /** Faces mises de côté sous un verrouillage. */
  hidden: Hidden;
}

/**
 * Pose la face `id` sur la molette i et répare le reste :
 * - une figure longue verrouille les molettes suivantes sur « Tenu », en gardant de côté leur face ;
 * - une molette libérée retrouve sa face d'avant (on peut passer sur une blanche pointée en faisant
 *   défiler la molette 1 sans perdre les temps 2 et 3) ; si elle n'est plus possible, « Noire » ;
 * - un « Tenu » devenu impossible repasse sur « Noire ».
 */
export function setWheel(combo: Combo, i: number, id: FaceId, hidden: Hidden = NO_HIDDEN): SetResult {
  const oldLocks = lockedBy(combo);
  if (oldLocks[i] >= 0) return { combo, notes: [], hidden };
  if (faceUnavailable(combo, i, id)) return { combo, notes: [], hidden };
  const next = combo.slice();
  const keep: Hidden = hidden.slice();
  next[i] = id;
  const notes: string[] = [];
  let until = 0;
  for (let k = 0; k < BEATS; k++) {
    if (k < until) {
      if (oldLocks[k] < 0) keep[k] = combo[k];
      next[k] = "tenu";
      continue;
    }
    const f = FACE_BY_ID[next[k]];
    if (f.kind === "long") {
      until = k + f.span;
      continue;
    }
    if (oldLocks[k] >= 0 && k !== i) {
      const back = keep[k];
      keep[k] = null;
      if (back && FACE_BY_ID[back].kind !== "long" && !faceUnavailable(next, k, back)) {
        next[k] = back;
        continue;
      }
      next[k] = "noire";
      notes.push(`Molette ${k + 1} libérée : elle repasse sur « Noire ».`);
      continue;
    }
    if (f.kind === "tenu" && faceUnavailable(next, k, "tenu")) {
      next[k] = "noire";
      if (k !== i) notes.push(`Molette ${k + 1} : « Tenu » est impossible après un silence, elle repasse sur « Noire ».`);
    }
  }
  return { combo: next, notes, hidden: keep };
}

/** Écriture littérale des molettes : un « Tenu » est une noire liée à la note précédente. */
export function literalSyms(combo: Combo): Sym[] {
  const syms: Sym[] = [];
  const lb = lockedBy(combo);
  for (let i = 0; i < BEATS; i++) {
    if (lb[i] >= 0) continue;
    const f = FACE_BY_ID[combo[i]];
    const start = i * BEAT;
    if (f.kind === "long") {
      syms.push({ start, dur: f.span * BEAT, rest: false });
    } else if (f.kind === "tenu") {
      const prev = syms[syms.length - 1];
      if (prev && !prev.rest) prev.tie = true;
      syms.push({ start, dur: BEAT, rest: false });
    } else {
      let t = start;
      for (const p of f.pieces) {
        syms.push({ start: t, dur: p.dur, rest: p.rest });
        t += p.dur;
      }
    }
  }
  return syms;
}

/**
 * Normalisation : fusionne les notes liées en une seule durée, puis les silences consécutifs.
 * Le résultat est ce qu'on entend : attaques et durées.
 */
export function normalize(syms: Sym[]): RhythmEvent[] {
  const out: RhythmEvent[] = [];
  let tieOpen = false;
  for (const s of syms) {
    const last = out[out.length - 1];
    if (!s.rest && tieOpen && last && !last.rest) {
      last.dur += s.dur;
    } else if (s.rest && last && last.rest) {
      last.dur += s.dur;
    } else {
      out.push({ start: s.start, dur: s.dur, rest: s.rest });
    }
    tieOpen = !s.rest && !!s.tie;
  }
  return out;
}

/** Toutes les combinaisons valides des molettes (quelques dizaines de milliers). */
export function allCombos(): Combo[] {
  const out: Combo[] = [];
  const rec = (i: number, cur: Combo) => {
    if (i >= BEATS) {
      out.push(cur.slice());
      return;
    }
    for (const f of FACES) {
      if (faceUnavailable(cur.concat(new Array(BEATS - cur.length).fill("noire")), i, f.id)) continue;
      if (f.kind === "long") {
        const next = cur.concat([f.id], new Array(f.span - 1).fill("tenu"));
        rec(i + f.span, next);
      } else {
        rec(i + 1, cur.concat([f.id]));
      }
    }
  };
  rec(0, []);
  return out;
}

/** Tirage au hasard d'une combinaison valide. Les figures longues sont rares, comme sur un vrai cadenas. */
export function randomCombo(rand: () => number = Math.random): Combo {
  let combo: Combo = ["noire", "noire", "noire", "noire"];
  for (let i = 0; i < BEATS; i++) {
    if (lockedBy(combo)[i] >= 0) continue;
    const options = FACES.filter((f) => !faceUnavailable(combo, i, f.id));
    const weighted = options.flatMap((f) => (f.kind === "beat" ? [f, f, f] : [f]));
    const pick = weighted[Math.floor(rand() * weighted.length)];
    combo = setWheel(combo, i, pick.id).combo;
  }
  return combo;
}

export const totalDur = (xs: { dur: number }[]) => xs.reduce((a, x) => a + x.dur, 0);
export { MEASURE };

// Écriture recommandée : réécrit un rythme selon les règles d'écriture du 4/4.
// Fonctions pures, aucune dépendance à l'interface.
import { literalSyms, normalize, type Combo } from "./combination";
import { BEAT, BEATS, MEASURE, beatNumber, isTriplet, symName, type RhythmEvent, type Sym } from "./model";

/** Découpe une durée partielle (à l'intérieur d'un temps). Les silences sont découpés en morceaux binaires alignés. */
function splitPartial(start: number, dur: number, allowDotted: boolean): { start: number; dur: number }[] {
  const out: { start: number; dur: number }[] = [];
  let t = start;
  let left = dur;
  while (left > 0) {
    const off = t % BEAT;
    // Une note garde sa figure à l'intérieur du temps (croche pointée, croche décalée, triolet…).
    if (allowDotted && [3, 4, 6, 8, 12, 16, 18, 24].includes(left)) {
      out.push({ start: t, dur: left });
      break;
    }
    if (left % 3 !== 0) {
      out.push({ start: t, dur: left });
      break;
    }
    let p = 24;
    while (p > 3 && (p > left || off % p !== 0)) p /= 2;
    out.push({ start: t, dur: p });
    t += p;
    left -= p;
  }
  return out;
}

/** Durées (en ticks) des blocs de temps entiers [b, b+k). `attacked` : la note commence sur le temps b. */
function groupWholeBeats(b: number, k: number, rest: boolean, attacked: boolean): { start: number; dur: number }[] {
  const out: { start: number; dur: number }[] = [];
  if (k <= 0) return out;
  if (b === 0 && k === BEATS && (rest || attacked)) return [{ start: 0, dur: MEASURE }];
  if (!rest && attacked && b === 0 && k === 3) return [{ start: 0, dur: 72 }];
  if (!rest && attacked && b === 1 && k === 2) return [{ start: BEAT, dur: 2 * BEAT }]; // syncope
  let x = b;
  while (x < b + k) {
    // Demi-pause ou blanche seulement sur les temps 1-2 ou 3-4 : jamais à cheval sur le milieu.
    if (x % 2 === 0 && x + 1 < b + k) {
      out.push({ start: x * BEAT, dur: 2 * BEAT });
      x += 2;
    } else {
      out.push({ start: x * BEAT, dur: BEAT });
      x += 1;
    }
  }
  return out;
}

/** Écrit un événement (note ou silence) en symboles, liaisons comprises. */
function engraveEvent(e: RhythmEvent): Sym[] {
  const s = e.start;
  const end = e.start + e.dur;
  const firstBeatEnd = (Math.floor(s / BEAT) + 1) * BEAT;
  const parts: { start: number; dur: number }[] = [];
  if (end <= firstBeatEnd) {
    // Tient dans un seul temps.
    if (e.rest) parts.push(...splitPartial(s, e.dur, false));
    else parts.push(...splitPartial(s, e.dur, true));
  } else {
    const attacked = s % BEAT === 0;
    if (!attacked) parts.push(...splitPartial(s, firstBeatEnd - s, !e.rest));
    const b = Math.ceil(s / BEAT);
    const lastFull = Math.floor(end / BEAT);
    parts.push(...groupWholeBeats(b, lastFull - b, e.rest, attacked));
    const tailStart = lastFull * BEAT;
    if (end > tailStart) parts.push(...splitPartial(tailStart, end - tailStart, !e.rest));
  }
  return parts.map((p, i) => {
    const sym: Sym = { start: p.start, dur: p.dur, rest: e.rest };
    if (!e.rest && i < parts.length - 1) sym.tie = true;
    return sym;
  });
}

/** Écriture canonique d'un rythme. */
export function engrave(events: RhythmEvent[]): Sym[] {
  return events.flatMap(engraveEvent);
}

/** Simplification d'une écriture : normaliser puis réécrire. */
export const simplify = (syms: Sym[]): Sym[] => engrave(normalize(syms));

/**
 * Ligatures : croches et plus courtes regroupées par temps (un silence coupe la ligature).
 * Avec `mergeHalves`, deux temps de « 2 croches » sur les temps 1-2 (ou 3-4) partagent une ligature,
 * jamais à travers le milieu de la mesure.
 */
export function beamGroups(syms: Sym[], mergeHalves: boolean): number[][] {
  const groups: number[][] = [];
  const perBeat: number[][][] = Array.from({ length: BEATS }, () => []);
  let cur: number[] = [];
  let curBeat = -1;
  const flush = () => {
    if (cur.length >= 2) perBeat[curBeat].push(cur);
    cur = [];
  };
  syms.forEach((s, i) => {
    const beat = Math.floor(s.start / BEAT);
    const inBeat = s.start + s.dur <= (beat + 1) * BEAT;
    // Valeur écrite : une noire de triolet (16 ticks) est une noire, elle ne se ligature pas.
    const written = isTriplet(s.dur) ? (s.dur * 3) / 2 : s.dur;
    const beamable = !s.rest && written < BEAT && inBeat;
    if (!beamable || beat !== curBeat) flush();
    if (beamable) {
      curBeat = beat;
      cur.push(i);
    }
  });
  flush();
  const isTwoEighths = (b: number) =>
    perBeat[b].length === 1 &&
    perBeat[b][0].length === 2 &&
    perBeat[b][0].every((i) => syms[i].dur === 12) &&
    !syms[perBeat[b][0][1]].tie;
  for (let b = 0; b < BEATS; b++) {
    if (mergeHalves && b % 2 === 0 && isTwoEighths(b) && isTwoEighths(b + 1)) {
      groups.push([...perBeat[b][0], ...perBeat[b + 1][0]]);
      b++;
      continue;
    }
    groups.push(...perBeat[b]);
  }
  return groups;
}

/** Forme « au métronome » : un son bref ne s'entend qu'à l'attaque, les silences qui suivent une note s'y fondent. */
export function attackForm(events: RhythmEvent[]): RhythmEvent[] {
  const out: RhythmEvent[] = [];
  for (const e of events) {
    const last = out[out.length - 1];
    if (e.rest && last && !last.rest) last.dur += e.dur;
    else out.push({ ...e });
  }
  return out;
}

/** Texte lisible d'une suite de symboles : « croche liée à noire – soupir ». */
export function describe(syms: Sym[]): string {
  let out = "";
  syms.forEach((s, i) => {
    if (i > 0) out += syms[i - 1].tie ? " liée à " : " – ";
    out += symName(s);
  });
  return out;
}

const key = (s: Sym) => `${s.start}:${s.dur}:${s.rest ? "r" : "n"}:${s.tie ? "t" : ""}`;

export interface Analysis {
  literal: Sym[];
  literalBeams: number[][];
  recommended: Sym[];
  recommendedBeams: number[][];
  /** Écriture recommandée : une phrase par simplification (rythme strictement identique). */
  explanations: string[];
  /** Remarques d'écriture qui ne changent rien (variante, règle respectée). */
  remarks: string[];
  /** Même rendu au métronome (attaques seules), si c'est plus simple. */
  metronome: { syms: Sym[]; text: string } | null;
  changedLiteral: boolean[];
  changedRecommended: boolean[];
}

const inRange = (syms: Sym[], a: number, b: number) => syms.filter((s) => s.start >= a && s.start < b);

export function analyze(combo: Combo): Analysis {
  const literal = literalSyms(combo);
  const events = normalize(literal);
  const recommended = engrave(events);
  const literalBeams = beamGroups(literal, false);
  const recommendedBeams = beamGroups(recommended, true);

  const explanations: string[] = [];
  const remarks: string[] = [];

  for (const e of events) {
    const lit = inRange(literal, e.start, e.start + e.dur);
    const rec = inRange(recommended, e.start, e.start + e.dur);
    if (lit.map(key).join() === rec.map(key).join()) continue;
    const litKeys = new Set(lit.map(key));
    const added = rec.filter((s) => !litKeys.has(key(s)));
    if (e.rest) {
      for (const s of added) {
        if (s.dur === MEASURE) explanations.push("Une mesure entièrement silencieuse s'écrit avec une pause.");
        else if (s.dur === 48)
          explanations.push(
            `Deux temps de silence sur les temps ${s.start === 0 ? "1-2" : "3-4"} s'écrivent avec une demi-pause.`,
          );
        else if (s.dur === BEAT) {
          const halves = lit.filter((x) => x.start >= s.start && x.start < s.start + BEAT && x.dur === 12).length;
          explanations.push(
            halves === 2
              ? `Deux demi-soupirs dans le même temps (temps ${beatNumber(s.start)}) s'écrivent avec un soupir.`
              : `Le silence du temps ${beatNumber(s.start)} s'écrit avec un soupir.`,
          );
        } else explanations.push(`Les silences du temps ${beatNumber(s.start)} sont regroupés.`);
      }
      continue;
    }
    if (lit.some((s) => s.dur === 72 && s.start === BEAT)) {
      explanations.push(
        "Une blanche pointée sur le temps 2 masquerait le milieu de la mesure : on l'écrit noire liée à blanche.",
      );
      continue;
    }
    let said = false;
    rec.forEach((s, idx) => {
      if (litKeys.has(key(s))) return;
      const tiedFrom = idx > 0 && rec[idx - 1].tie;
      if (s.dur === MEASURE) explanations.push("Une note tenue toute la mesure s'écrit avec une ronde.");
      else if (s.dur === 72) explanations.push("Une note tenue sur les temps 1 à 3 s'écrit avec une blanche pointée.");
      else if (s.dur === 48 && s.start === BEAT)
        explanations.push(
          "Une note attaquée sur le temps 2 et tenue deux temps s'écrit noire – blanche – noire : c'est la syncope classique, la blanche peut chevaucher le milieu de la mesure.",
        );
      else if (s.dur === 48 && tiedFrom)
        explanations.push(
          `La fin de la note, tenue sur les temps ${s.start === 0 ? "1-2" : "3-4"}, s'écrit avec une blanche liée.`,
        );
      else if (s.dur === 48)
        explanations.push(`Une note tenue sur les temps ${s.start === 0 ? "1-2" : "3-4"} s'écrit avec une blanche.`);
      else if (!said) explanations.push("Les notes liées sont regroupées en une figure plus longue.");
      else return;
      said = true;
    });
  }

  // Ligatures sur deux temps.
  for (const g of recommendedBeams) {
    if (g.length === 4 && recommended[g[0]].dur === 12) {
      const b = beatNumber(recommended[g[0]].start);
      explanations.push(
        `Les 4 croches des temps ${b}-${b + 1} peuvent partager une seule ligature (jamais à travers le milieu de la mesure).`,
      );
    }
  }

  // Remarques.
  if (recommended.some((s) => !s.rest && s.start === BEAT && s.dur === 48)) {
    remarks.push("Variante tout aussi juste : noire liée à noire sur les temps 2 et 3, qui laisse voir le milieu de la mesure.");
  }
  const restAt = (t: number) => recommended.some((s) => s.rest && s.start === t && s.dur === BEAT);
  if (restAt(BEAT) && restAt(2 * BEAT)) {
    remarks.push("Pas de demi-pause sur les temps 2-3 : elle masquerait le milieu de la mesure. On garde deux soupirs.");
  }

  // Même rendu au métronome.
  let metronome: Analysis["metronome"] = null;
  const att = engrave(attackForm(events));
  if (att.length < recommended.length) {
    metronome = { syms: att, text: describe(att) };
  }

  const recKeys = new Set(recommended.map(key));
  const litKeys = new Set(literal.map(key));
  const beamOf = (groups: number[][], syms: Sym[]) => {
    const m = new Map<string, string>();
    groups.forEach((g) => g.forEach((i) => m.set(key(syms[i]), g.map((j) => key(syms[j])).join("|"))));
    return m;
  };
  const litBeam = beamOf(literalBeams, literal);
  const recBeam = beamOf(recommendedBeams, recommended);
  const changedRecommended = recommended.map((s) => !litKeys.has(key(s)) || litBeam.get(key(s)) !== recBeam.get(key(s)));
  const changedLiteral = literal.map((s) => !recKeys.has(key(s)) || litBeam.get(key(s)) !== recBeam.get(key(s)));

  return {
    literal,
    literalBeams,
    recommended,
    recommendedBeams,
    explanations,
    remarks,
    metronome,
    changedLiteral,
    changedRecommended,
  };
}

export const ALREADY_SIMPLEST = "✓ C'est déjà l'écriture la plus simple.";

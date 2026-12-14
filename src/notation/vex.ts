// Dessin VexFlow : une mesure sur une portée de percussion à une ligne, en couleurs claires sur fond sombre.
import { Beam, Dot, Formatter, Renderer, Stave, StaveNote, StaveTie, Tuplet, Voice } from "vexflow/bravura";
import { BEAT, MEASURE, isSextuplet, isTriplet, type Sym } from "../theory/model";

export const INK = "#dfe7f0";
export const MUTED = "#8494a8";
export const CYAN = "#46d2ff";

const KEY = "b/4"; // ligne du milieu : la seule visible

function duration(s: Sym): { code: string; dots: number } {
  const d = isTriplet(s.dur) ? (s.dur * 3) / 2 : s.dur; // croche de triolet = croche
  const table: Record<number, [string, number]> = {
    96: ["w", 0],
    72: ["h", 1],
    48: ["h", 0],
    36: ["q", 1],
    24: ["q", 0],
    18: ["8", 1],
    12: ["8", 0],
    9: ["16", 1],
    6: ["16", 0],
    3: ["32", 0],
  };
  const [code, dots] = table[d] ?? ["q", 0];
  return { code, dots };
}

export interface DrawOptions {
  width: number;
  height: number;
  /** Dessiner la portée (ligne, clé, chiffrage, barres). Faux pour les faces de molettes. */
  staff: boolean;
  beams: number[][];
  /** Symboles surlignés (différences). */
  changed?: boolean[];
  /** Couleur des symboles surlignés. */
  changedColor?: string;
  /** Bande de surlignage derrière les différences. */
  band?: string;
  scale?: number;
  /** Une liaison qui arrive de la gauche sur le premier symbole (face « Tenu »). */
  tieIn?: boolean;
}

export interface Drawn {
  svg: SVGSVGElement;
  /** Élément SVG de chaque symbole, pour l'éclairer pendant la lecture. */
  elements: (SVGElement | undefined)[];
}

/** Dessine `syms` (une mesure ou un morceau) dans `host`. */
export function drawSyms(host: HTMLElement, syms: Sym[], o: DrawOptions): Drawn {
  host.innerHTML = "";
  const renderer = new Renderer(host as HTMLDivElement, Renderer.Backends.SVG);
  renderer.resize(o.width, o.height);
  const ctx = renderer.getContext();
  ctx.setFillStyle(INK);
  ctx.setStrokeStyle(INK);
  const scale = o.scale ?? 1;
  ctx.scale(scale, scale);
  const w = o.width / scale;
  const h = o.height / scale;

  const stave = new Stave(o.staff ? 4 : -20, (h - 80) / 2 - 8, o.staff ? w - 8 : w + 40);
  stave.setConfigForLines([0, 1, 2, 3, 4].map((i) => ({ visible: o.staff && i === 2 })));
  if (o.staff) {
    stave.addClef("percussion").addTimeSignature("4/4");
    stave.setStyle({ fillStyle: INK, strokeStyle: MUTED });
    stave.setContext(ctx).draw();
  } else {
    stave.setBegBarType(0 as never).setEndBarType(0 as never);
    stave.setContext(ctx);
  }

  const notes = syms.map((s, i) => {
    const { code, dots } = duration(s);
    const wholeRest = s.rest && s.dur === MEASURE;
    const n = new StaveNote({
      keys: [KEY],
      duration: code + (s.rest ? "r" : ""),
      stem_direction: 1,
      align_center: wholeRest && o.staff,
      dots,
    } as never);
    if (dots) Dot.buildAndAttach([n], { all: true });
    if (o.changed?.[i] && o.changedColor) n.setStyle({ fillStyle: o.changedColor, strokeStyle: o.changedColor });
    else n.setStyle({ fillStyle: INK, strokeStyle: INK });
    return n;
  });

  // Triolets (3 pour 2) et sextolets (6 pour 4), par temps.
  const tuplets: Tuplet[] = [];
  for (let b = 0; b < 4; b++) {
    const idx = syms.map((s, i) => [s, i] as const).filter(([s]) => isTriplet(s.dur) && Math.floor(s.start / BEAT) === b);
    if (idx.length >= 2) {
      // Crochet visible quand le triolet n'est pas entièrement sous une ligature (swing, silence au milieu).
      const ids = idx.map(([, i]) => i);
      const beamed = o.beams.some((g) => ids.every((i) => g.includes(i)));
      const six = idx.some(([s]) => isSextuplet(s.dur));
      tuplets.push(
        new Tuplet(
          ids.map((i) => notes[i]),
          { num_notes: six ? 6 : 3, notes_occupied: six ? 4 : 2, bracketed: !beamed, ratioed: false } as never,
        ),
      );
    }
  }

  const voice = new Voice({ num_beats: 4, beat_value: 4 }).setMode(Voice.Mode.SOFT);
  voice.addTickables(notes);
  const beams = o.beams.map((g) => {
    const b = new Beam(g.map((i) => notes[i]));
    const colored = g.some((i) => o.changed?.[i]) && o.changedColor;
    b.setStyle({ fillStyle: colored ? o.changedColor : INK, strokeStyle: colored ? o.changedColor : INK });
    return b;
  });
  const startX = o.staff ? stave.getNoteStartX() + 6 : 2;
  const avail = (o.staff ? stave.getX() + stave.getWidth() : w) - startX - (o.staff ? 12 : 4);
  new Formatter().joinVoices([voice]).format([voice], Math.max(10, avail));
  // Position horizontale : décale tout le monde au début de la zone de notes.
  notes.forEach((n) => n.setStave(stave));
  if (!o.staff) notes.forEach((n) => n.setXShift(startX - stave.getNoteStartX()));
  voice.draw(ctx, stave);
  beams.forEach((b) => b.setContext(ctx).draw());
  tuplets.forEach((t) => {
    t.setStyle({ fillStyle: MUTED, strokeStyle: MUTED });
    t.setContext(ctx).draw();
  });
  syms.forEach((s, i) => {
    if (!s.tie || !notes[i + 1]) return;
    const tie = new StaveTie({ first_note: notes[i], last_note: notes[i + 1], first_indices: [0], last_indices: [0] });
    const colored = (o.changed?.[i] || o.changed?.[i + 1]) && o.changedColor;
    tie.setStyle({ fillStyle: colored ? o.changedColor : INK, strokeStyle: colored ? o.changedColor : INK });
    tie.setContext(ctx).draw();
  });
  if (o.tieIn && notes[0]) {
    const tie = new StaveTie({ last_note: notes[0], last_indices: [0] } as never);
    tie.setStyle({ fillStyle: INK, strokeStyle: INK });
    tie.setContext(ctx).draw();
  }

  const svg = host.querySelector("svg") as SVGSVGElement;
  svg.setAttribute("viewBox", `0 0 ${o.width} ${o.height}`);
  svg.removeAttribute("width");
  svg.removeAttribute("height");
  svg.style.width = "100%";
  svg.style.height = "auto";
  svg.setAttribute("aria-hidden", "true");

  // Bandes de surlignage, derrière les symboles modifiés.
  if (o.band && o.changed) {
    const ns = "http://www.w3.org/2000/svg";
    const first = svg.firstChild;
    // Une bande par suite de symboles modifiés consécutifs.
    let i = 0;
    while (i < notes.length) {
      if (!o.changed[i]) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < notes.length && o.changed[j + 1]) j++;
      const x0 = notes[i].getAbsoluteX() - 5;
      const last = notes[j];
      const x1 = last.getAbsoluteX() + last.getGlyphWidth() + 6 + (syms[j].dur >= 72 ? 4 : 0);
      const r = document.createElementNS(ns, "rect");
      r.setAttribute("x", String(x0 * scale));
      r.setAttribute("y", "6");
      r.setAttribute("width", String(Math.max(10, (x1 - x0) * scale)));
      r.setAttribute("height", String(o.height - 12));
      r.setAttribute("rx", "6");
      r.setAttribute("fill", o.band);
      r.setAttribute("class", "diff-band");
      svg.insertBefore(r, first);
      i = j + 1;
    }
  }

  return { svg, elements: notes.map((n) => n.getSVGElement()) };
}

/** SVG (en texte) d'une figure de molette, mis en cache. */
const faceCache = new Map<string, string>();
export function figureSvg(syms: Sym[], beams: number[][], tieIn = false): string {
  const key = JSON.stringify([syms, beams, tieIn]);
  const hit = faceCache.get(key);
  if (hit !== undefined) return hit;
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-9999px;top:0;visibility:hidden";
  document.body.appendChild(host);
  const width = syms.length > 4 ? 150 : syms.length > 2 ? 110 : tieIn ? 80 : 74;
  const { svg: el } = drawSyms(host, syms, { width, height: 96, staff: false, beams, tieIn, scale: 1 });
  // Cadrage : même bande verticale pour toutes les faces (mêmes proportions d'une face à l'autre),
  // largeur ajustée au dessin.
  const bb = el.getBBox();
  el.setAttribute("viewBox", `${Math.floor(bb.x) - 3} 6 ${Math.ceil(bb.width) + 6} 68`);
  const svg = host.innerHTML;
  host.remove();
  faceCache.set(key, svg);
  return svg;
}

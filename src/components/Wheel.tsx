// Molette de cadenas : un tambour vertical en 3D CSS, arrêt net sur chaque cran.
// - glisser (souris ou doigt), molette de souris, flèches ▲▼, clavier ↑ ↓ ;
// - touch-action: none sur le tambour SEULEMENT : le reste de la page défile normalement ;
// - prefers-reduced-motion : pas d'animation, la molette saute au cran.
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { beamGroups } from "../theory/engrave";
import { FACES, type FaceId, type Sym } from "../theory/model";
import { figureSvg } from "../notation/vex";
import { IconChain, IconDown, IconUp } from "./Icons";

const N = FACES.length; // 18 faces, 20° chacune
const STEP_DEG = 360 / N;

export function faceSyms(id: FaceId): { syms: Sym[]; tieIn: boolean } {
  const f = FACES.find((x) => x.id === id)!;
  if (f.kind === "tenu") return { syms: [{ start: 0, dur: 24, rest: false }], tieIn: true };
  if (f.kind === "long") return { syms: [{ start: 0, dur: f.span * 24, rest: false }], tieIn: false };
  let t = 0;
  return {
    syms: f.pieces.map((p) => {
      const s = { start: t, dur: p.dur, rest: p.rest };
      t += p.dur;
      return s;
    }),
    tieIn: false,
  };
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

export interface WheelHandle {
  focus: () => void;
  step: (dir: 1 | -1) => void;
}

interface Props {
  index: number;
  value: FaceId;
  locked: boolean;
  /** Raison de l'indisponibilité d'une face sur cette molette, ou null. */
  unavailable: (id: FaceId) => string | null;
  onChange: (id: FaceId) => void;
  onLockedTouch: () => void;
  onDetent: () => void;
  /** Appelé au début d'un geste (pointerdown), pour créer le contexte audio. */
  onUserGesture: () => void;
  onFocusSibling: (dir: 1 | -1) => void;
  /** Change à chaque « Brouiller » : la molette fait un tour complet en plus, avec un délai. */
  spin: number;
  playing: boolean;
  reducedMotion: boolean;
  faceHeight: number;
}

export const Wheel = forwardRef<WheelHandle, Props>(function Wheel(p, ref) {
  const idx = FACES.findIndex((f) => f.id === p.value);
  const [rot, setRot] = useState(idx);
  const [drag, setDrag] = useState<number | null>(null); // rotation en cours de geste
  const [spinning, setSpinning] = useState(false);
  const drum = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; y0: number; rot0: number; last: number; moved: boolean; live: number } | null>(null);
  const wheelAcc = useRef(0);
  const lastSpin = useRef(p.spin);
  const radius = p.faceHeight / 2 / Math.tan(Math.PI / N);

  // Valeur imposée de l'extérieur (verrouillage, tirage, préférences) : chemin le plus court,
  // ou un tour complet en plus si c'est un « Brouiller ».
  useEffect(() => {
    const spin = p.spin !== lastSpin.current;
    lastSpin.current = p.spin;
    setRot((r) => {
      const delta = mod(idx - r + N / 2, N) - N / 2;
      if (spin && !p.reducedMotion) return r + delta + N;
      return delta === 0 ? r : r + delta;
    });
    if (spin && !p.reducedMotion) {
      setSpinning(true);
      const t = window.setTimeout(() => setSpinning(false), 900 + p.index * 220);
      return () => clearTimeout(t);
    }
  }, [idx, p.spin]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Prochaine face disponible dans la direction `dir`, à partir de la position `from`. */
  const nextAvailable = (from: number, dir: 1 | -1): number => {
    let r = from;
    for (let k = 0; k < N; k++) {
      if (!p.unavailable(FACES[mod(r, N)].id)) return r;
      r += dir;
    }
    return from;
  };

  const commit = (r: number) => {
    setRot(r);
    const id = FACES[mod(r, N)].id;
    if (id !== p.value) p.onChange(id);
  };

  const step = (dir: 1 | -1) => {
    if (p.locked) {
      p.onLockedTouch();
      return;
    }
    const r = nextAvailable(rot + dir, dir);
    if (r !== rot) p.onDetent();
    commit(r);
  };

  useImperativeHandle(ref, () => ({ focus: () => drum.current?.focus(), step }));

  // Molette de la souris : listener non passif pour empêcher la page de défiler.
  useEffect(() => {
    const el = drum.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      wheelAcc.current += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      if (Math.abs(wheelAcc.current) >= 40) {
        stepRef.current(wheelAcc.current > 0 ? 1 : -1);
        wheelAcc.current = 0;
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  const stepRef = useRef(step);
  stepRef.current = step;

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    p.onUserGesture(); // crée le contexte audio dans le geste lui-même (clics des crans)
    drum.current?.focus({ preventScroll: true });
    if (p.locked) {
      p.onLockedTouch();
      return;
    }
    gesture.current = { id: e.pointerId, y0: e.clientY, rot0: rot, last: rot, moved: false, live: rot };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dy = e.clientY - g.y0;
    if (!g.moved && Math.abs(dy) < 4) return;
    g.moved = true;
    const live = g.rot0 - dy / p.faceHeight;
    g.live = live;
    setDrag(live);
    const notch = Math.round(live);
    if (notch !== g.last) {
      g.last = notch;
      p.onDetent();
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    if (!g.moved) {
      setDrag(null);
      return;
    }
    const target = Math.round(g.live);
    const dir: 1 | -1 = target >= g.rot0 ? 1 : -1;
    const r = nextAvailable(target, dir);
    setDrag(null);
    commit(r);
  };
  const onPointerCancel = () => {
    gesture.current = null;
    setDrag(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowUp") step(-1);
    else if (e.key === "ArrowDown") step(1);
    else if (e.key === "ArrowLeft") p.onFocusSibling(-1);
    else if (e.key === "ArrowRight") p.onFocusSibling(1);
    else return;
    e.preventDefault();
  };

  const faces = useMemo(
    () =>
      FACES.map((f) => {
        const { syms, tieIn } = faceSyms(f.id);
        return { f, svg: figureSvg(syms, beamGroups(syms, false), tieIn) };
      }),
    [],
  );

  const shown = drag ?? rot;
  const transition =
    drag !== null || p.reducedMotion
      ? "none"
      : spinning
        ? `transform ${700 + p.index * 150}ms cubic-bezier(.2,.75,.25,1) ${p.index * 90}ms`
        : "transform 150ms cubic-bezier(.25,1,.5,1)";
  const face = FACES[idx];

  return (
    <div className={`wheel${p.locked ? " locked" : ""}${p.playing ? " playing" : ""}`}>
      <button
        type="button"
        className="wheel-arrow"
        aria-label={`Temps ${p.index + 1} : figure précédente`}
        tabIndex={-1}
        aria-disabled={p.locked}
        onClick={() => step(-1)}
      >
        <IconUp />
      </button>
      <div
        ref={drum}
        className="drum-window"
        style={{ height: Math.round(p.faceHeight * 2.1), ["--face-h" as string]: `${p.faceHeight}px` }}
        role="spinbutton"
        tabIndex={0}
        aria-label={`Temps ${p.index + 1}`}
        aria-valuetext={p.locked ? `${face.name}, verrouillée` : face.name}
        aria-valuenow={idx}
        aria-valuemin={0}
        aria-valuemax={N - 1}
        aria-disabled={p.locked}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={onKeyDown}
      >
        <div
          className="drum"
          style={{
            transform: `translateZ(${-radius}px) rotateX(${shown * STEP_DEG}deg)`,
            transition,
          }}
        >
          {faces.map(({ f, svg }, i) => (
            <div
              key={f.id}
              className={`face${p.unavailable(f.id) && !(p.locked && f.id === "tenu") ? " off" : ""}${i === idx ? " current" : ""}`}
              style={{
                height: p.faceHeight,
                marginTop: -p.faceHeight / 2,
                transform: `rotateX(${-i * STEP_DEG}deg) translateZ(${radius}px)`,
              }}
              aria-hidden="true"
            >
              <div className="face-fig" dangerouslySetInnerHTML={{ __html: svg }} />
              <div className="face-name">{f.name}</div>
            </div>
          ))}
        </div>
        <div className="drum-shade" aria-hidden="true" />
        <div className="drum-read" aria-hidden="true" />
        {p.locked && (
          <span className="drum-chain" aria-hidden="true">
            <IconChain />
          </span>
        )}
      </div>
      <button
        type="button"
        className="wheel-arrow"
        aria-label={`Temps ${p.index + 1} : figure suivante`}
        tabIndex={-1}
        aria-disabled={p.locked}
        onClick={() => step(1)}
      >
        <IconDown />
      </button>
    </div>
  );
});

// Portée VexFlow d'une mesure, avec la note jouée éclairée pendant la lecture.
import { useLayoutEffect, useRef } from "react";
import { drawSyms } from "../notation/vex";
import type { Sym } from "../theory/model";

interface Props {
  syms: Sym[];
  beams: number[][];
  changed: boolean[];
  changedColor?: string;
  band: string;
  /** Tick en cours dans la mesure (null hors lecture). */
  tick: number | null;
  label: string;
}

export const STAFF_W = 440;
export const STAFF_H = 112;

export function Staff({ syms, beams, changed, changedColor, band, tick, label }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const els = useRef<(SVGElement | undefined)[]>([]);
  const key = JSON.stringify([syms, beams, changed, changedColor, band]);

  useLayoutEffect(() => {
    const d = drawSyms(host.current!, syms, {
      width: STAFF_W,
      height: STAFF_H,
      staff: true,
      beams,
      changed,
      changedColor,
      band,
    });
    els.current = d.elements;
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const playing = tick === null ? -1 : syms.findIndex((s) => tick >= s.start && tick < s.start + s.dur);
  useLayoutEffect(() => {
    els.current.forEach((el, i) => el?.classList.toggle("playing", i === playing));
  }, [playing, key]);

  return <div className="staff" ref={host} role="img" aria-label={label} />;
}

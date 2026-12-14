// Tempo : grand chiffre, −/+ (appui long = défilement rapide), curseur SafeSlider, Tap tempo.
import { useEffect, useRef, useState } from "react";
import { BPM_MAX, BPM_MIN } from "../lib/prefs";
import { TapTempo } from "../lib/tapTempo";
import { IconMinus, IconPlus, IconTap } from "./Icons";
import { SafeSlider } from "./SafeSlider";

interface Props {
  bpm: number;
  onChange: (bpm: number) => void;
}

const clamp = (v: number) => Math.max(BPM_MIN, Math.min(BPM_MAX, Math.round(v)));

/** Bouton −/+ : un pas au toucher, puis répétition de plus en plus rapide tant qu'on appuie. */
function RepeatButton({ dir, onStep, label }: { dir: 1 | -1; onStep: (d: number) => void; label: string }) {
  const timer = useRef<number | null>(null);
  const count = useRef(0);
  const stop = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const start = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    count.current = 0;
    onStep(dir);
    const loop = (delay: number) => {
      timer.current = window.setTimeout(() => {
        count.current++;
        onStep(dir * (count.current > 20 ? 5 : 1));
        loop(count.current > 6 ? 45 : 90);
      }, delay);
    };
    loop(420);
  };
  return (
    <button
      type="button"
      className="icon-btn tempo-step"
      aria-label={label}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onStep(dir);
        }
      }}
    >
      {dir > 0 ? <IconPlus /> : <IconMinus />}
    </button>
  );
}

export function Tempo({ bpm, onChange }: Props) {
  const tap = useRef(new TapTempo(BPM_MIN, BPM_MAX));
  const [taps, setTaps] = useState(0);
  const [flash, setFlash] = useState(false);
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const step = (d: number) => onChange(clamp(bpmRef.current + d));

  const onTap = (e: React.PointerEvent | React.KeyboardEvent) => {
    if ("button" in e && e.button !== 0) return;
    const r = tap.current.tap(performance.now());
    setTaps(tap.current.count);
    setFlash(true);
    window.setTimeout(() => setFlash(false), 90);
    if (r !== null) onChange(r);
  };
  // Le compteur de taps revient à zéro après 2 s sans tap.
  useEffect(() => {
    if (!taps) return;
    const t = window.setTimeout(() => setTaps(0), 2000);
    return () => clearTimeout(t);
  }, [taps, flash]);

  return (
    <div className="tempo">
      <div className="tempo-row">
        <RepeatButton dir={-1} onStep={step} label="Tempo plus lent" />
        <div className="tempo-display">
          <span className="tempo-big" aria-live="off">
            {String(bpm).padStart(3, " ")}
          </span>
          <span className="tempo-unit">BPM</span>
        </div>
        <RepeatButton dir={1} onStep={step} label="Tempo plus rapide" />
        <button
          type="button"
          className={`pill tap-btn${flash ? " flash" : ""}`}
          onPointerDown={onTap}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onTap(e);
            }
          }}
          aria-label="Tap tempo : tapez au moins trois fois en rythme"
        >
          <IconTap size={16} />
          <span>Tap</span>
          <span className="tap-count" aria-hidden="true">
            {taps > 0 ? `×${Math.min(taps, 9)}` : "  "}
          </span>
        </button>
      </div>
      <SafeSlider
        value={bpm}
        min={BPM_MIN}
        max={BPM_MAX}
        step={1}
        onChange={(v) => onChange(clamp(v))}
        ariaLabel="Tempo"
        valueText={`${bpm} BPM`}
      />
    </div>
  );
}

// Sélecteur de son en carrousel horizontal : ◀ ▶, glissement latéral animé, swipe sur mobile.
// Le swipe ne prend la main que si le geste part à l'horizontale (comme SafeSlider) : la page défile sinon.
import { useRef, useState } from "react";
import { SOUNDS, type SoundId } from "../audio/sounds";
import { IconLeft, IconRight, SoundIcon } from "./Icons";

interface Props {
  value: SoundId;
  onChange: (id: SoundId) => void;
  reducedMotion: boolean;
}

const INTENT_PX = 8;
const SWIPE_PX = 40;

export function SoundCarousel({ value, onChange, reducedMotion }: Props) {
  const idx = Math.max(0, SOUNDS.findIndex((s) => s.id === value));
  const [dx, setDx] = useState(0);
  const g = useRef<{ id: number; x0: number; y0: number; active: boolean } | null>(null);
  const viewport = useRef<HTMLDivElement>(null);

  const go = (k: number) => {
    const n = Math.max(0, Math.min(SOUNDS.length - 1, k));
    if (n !== idx) onChange(SOUNDS[n].id);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    g.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, active: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = g.current;
    if (!s || s.id !== e.pointerId) return;
    const mx = e.clientX - s.x0;
    const my = e.clientY - s.y0;
    if (!s.active) {
      if (Math.abs(my) > Math.abs(mx)) {
        g.current = null; // geste vertical : la page défile
        return;
      }
      if (Math.abs(mx) < INTENT_PX) return;
      s.active = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    setDx(mx);
  };
  const end = (e: React.PointerEvent) => {
    const s = g.current;
    g.current = null;
    if (s?.active) {
      const mx = e.clientX - s.x0;
      if (mx <= -SWIPE_PX) go(idx + 1);
      else if (mx >= SWIPE_PX) go(idx - 1);
    }
    setDx(0);
  };

  return (
    <div className="carousel" role="group" aria-label="Son">
      <button type="button" className="icon-btn" aria-label="Son précédent" disabled={idx === 0} onClick={() => go(idx - 1)}>
        <IconLeft />
      </button>
      <div
        className="carousel-viewport"
        ref={viewport}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        aria-live="polite"
      >
        <div
          className="carousel-track"
          style={{
            transform: `translateX(calc(${-idx * 100}% + ${dx}px))`,
            transition: dx !== 0 || reducedMotion ? "none" : "transform 220ms cubic-bezier(.25,1,.5,1)",
          }}
        >
          {SOUNDS.map((s, i) => (
            <div key={s.id} className={`carousel-item${i === idx ? " on" : ""}`} aria-hidden={i !== idx}>
              <SoundIcon id={s.icon} />
              <span>{s.name}</span>
            </div>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="icon-btn"
        aria-label="Son suivant"
        disabled={idx === SOUNDS.length - 1}
        onClick={() => go(idx + 1)}
      >
        <IconRight />
      </button>
    </div>
  );
}

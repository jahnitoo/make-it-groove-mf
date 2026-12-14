// Test de synchro image / son par taps, adapté de Holy Pitch (src/components/LatencyTest.tsx, test « image »).
// Un métronome joue sur l'horloge audio de l'app ; on tape à chaque clic ENTENDU. La médiane des écarts
// tap - clic est le retard du son ; on en déduit le réglage, moins la latence déjà compensée.
// Pas de repère visuel du clic : on doit taper sur ce qu'on entend, pas sur ce qu'on voit.
import { useEffect, useRef, useState } from "react";
import type { GroovePlayer } from "../audio/groove";
import { AV_MAX, AV_MIN } from "../lib/prefs";
import { MAX_EVENTS, WARMUP, WINDOW, offsetFromDelay, syncStats, tapDelay } from "../lib/tapSync";
import { IconPlay } from "./Icons";

interface Props {
  player: GroovePlayer;
  onApply: (ms: number) => void;
  onClose: () => void;
}

type Phase = "intro" | "running" | "done";

export function SyncTest({ player, onApply, onClose }: Props) {
  const [bpm, setBpm] = useState(100);
  const [phase, setPhase] = useState<Phase>("intro");
  const [delays, setDelays] = useState<number[]>([]);
  const [hit, setHit] = useState(0);
  const [autoMs, setAutoMs] = useState(0);
  const clicksRef = useRef<number[]>([]);
  const delaysRef = useRef<number[]>([]);
  const phaseRef = useRef<Phase>("intro");
  phaseRef.current = phase;
  const closeRef = useRef<HTMLButtonElement>(null);

  const interval = 60000 / bpm;
  const stats = syncStats(delays);
  const result = stats.estimate === null ? null : offsetFromDelay(stats.estimate, autoMs, AV_MIN, AV_MAX);

  const finish = () => {
    player.stopCalibration();
    setAutoMs(Math.round(player.outputLatency * 1000));
    setPhase("done");
  };

  const register = (t: number) => {
    if (phaseRef.current !== "running") return;
    setHit((h) => h + 1);
    const d = tapDelay(t, clicksRef.current, interval);
    if (d === null) return;
    delaysRef.current = [...delaysRef.current, d];
    setDelays(delaysRef.current);
    const s = syncStats(delaysRef.current);
    if (s.stable || delaysRef.current.length >= MAX_EVENTS + WARMUP) finish();
  };

  const start = () => {
    clicksRef.current = [];
    delaysRef.current = [];
    setDelays([]);
    // Contexte audio créé ici, dans le clic.
    player.startCalibration(bpm, (perf) => {
      clicksRef.current.push(perf);
      if (clicksRef.current.length > 64) clicksRef.current.shift();
    });
    setAutoMs(Math.round(player.outputLatency * 1000));
    setPhase("running");
  };

  // Barre d'espace / Entrée = tap, en plus du gros bouton. Échap ferme.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (phaseRef.current !== "running") return;
      if (e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) register(performance.now());
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bpm]);

  useEffect(() => {
    closeRef.current?.focus();
    return () => player.stopCalibration();
  }, [player]);

  const progress = Math.min(1, stats.count / WINDOW);

  return (
    <div className="test-screen" role="dialog" aria-modal="true" aria-label="Test de synchro image / son">
      <header className="test-head">
        <h2>Test de synchro image / son</h2>
        <button ref={closeRef} type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      {phase === "intro" && (
        <div className="test-body">
          <p>
            Mettez le casque ou les enceintes que vous utilisez pour jouer. Un métronome va battre : à chaque clic que vous
            <strong> entendez</strong>, tapez sur le gros bouton (ou la barre d'espace). Restez régulier : le test s'arrête
            tout seul quand la mesure est fiable.
          </p>
          <div className="field">
            <span>Tempo du métronome</span>
            <div className="seg">
              {[100, 60].map((b) => (
                <button key={b} type="button" className={bpm === b ? "on" : ""} aria-pressed={bpm === b} onClick={() => setBpm(b)}>
                  {b} BPM
                </button>
              ))}
            </div>
            <span className="setting-help">
              À 100 BPM on mesure jusqu'à {Math.round(60000 / 100 - 150)} ms de retard. Avec un casque Bluetooth très lent, ou
              si le résultat semble faux, refaites à 60 BPM (jusqu'à {Math.round(60000 / 60 - 150)} ms).
            </span>
          </div>
          <button type="button" className="play-btn test-start" onClick={start}>
            <IconPlay />
            <span>Démarrer</span>
          </button>
        </div>
      )}

      {phase === "running" && (
        <div className="test-body">
          <button
            type="button"
            className="tap-pad"
            onPointerDown={(e) => {
              e.preventDefault();
              register(performance.now());
            }}
            aria-label="Taper sur chaque clic entendu"
          >
            <span key={hit} className="tap-pulse">
              TAP
            </span>
          </button>
          <div className="test-stats">
            <div>
              <span className="key-caption">Taps</span>
              <span className="meta-num">
                {String(stats.count).padStart(2, " ")}
                <small> / {WINDOW} min.</small>
              </span>
            </div>
            <div>
              <span className="key-caption">Retard</span>
              <span className="meta-num">
                {stats.estimate !== null ? String(stats.estimate).padStart(3, " ") : "  …"}
                <small> ms</small>
              </span>
            </div>
            <div>
              <span className="key-caption">Régularité</span>
              <span className="meta-num">
                {stats.spread !== null ? `±${String(stats.spread).padStart(2, " ")}` : "  …"}
                <small> ms</small>
              </span>
            </div>
          </div>
          <div className="test-progress" aria-hidden="true">
            <span style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="setting-help test-hint">
            {delays.length < WARMUP
              ? `Calage sur le métronome… (encore ${WARMUP - delays.length})`
              : stats.stable
                ? "Mesure fiable."
                : "Continuez, la mesure se stabilise."}
          </p>
          <button type="button" className="pill" onClick={finish}>
            Arrêter
          </button>
        </div>
      )}

      {phase === "done" && (
        <div className="test-body">
          {result === null || stats.estimate === null ? (
            <p className="error">Pas assez de taps pour mesurer. Recommencez.</p>
          ) : (
            <>
              <span className="key-caption">Retard du son mesuré</span>
              <span className="test-big">
                {stats.estimate}
                <small> ms</small>
              </span>
              <p className="setting-help">
                {stats.count} mesures, régularité ±{stats.spread} ms. {!stats.stable && "Mesure irrégulière : à refaire si possible. "}
                Le navigateur annonce déjà {autoMs} ms de latence, compensés automatiquement : le réglage devient{" "}
                <strong>
                  {result > 0 ? "+" : ""}
                  {result}{"\u00a0"}ms
                </strong>
                .
              </p>
              <button
                type="button"
                className="pill toggle on"
                onClick={() => {
                  onApply(result);
                  onClose();
                }}
              >
                Appliquer {result > 0 ? "+" : ""}
                {result} ms
              </button>
            </>
          )}
          <button type="button" className="pill" onClick={() => setPhase("intro")}>
            Recommencer
          </button>
        </div>
      )}
    </div>
  );
}

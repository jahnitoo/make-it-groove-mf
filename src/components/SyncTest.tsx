// Test de synchro image / son, en deux temps.
// 1. Taps (adapté de Holy Pitch, test « image ») : un métronome joue sur l'horloge audio ; on tape à chaque clic
//    ENTENDU. La médiane des écarts tap − clic est le retard du son. Pas de repère visuel pendant les taps.
// 2. Vérification à l'œil : le métronome continue et des points s'allument exactement comme l'affichage de la
//    lecture le ferait avec le réglage essayé. Point de départ : retard mesuré moins ~2 images d'écran (le temps
//    qu'une image calculée met à s'afficher, que les taps ne voient pas) ; on ajuste par pas de 10 ms à l'œil.
import { useEffect, useRef, useState } from "react";
import type { GroovePlayer } from "../audio/groove";
import { AV_MAX, AV_MIN } from "../lib/prefs";
import { MAX_EVENTS, WARMUP, WINDOW, clickOrigin, median, offsetFromDelay, minDelay, syncStats, tapDelays } from "../lib/tapSync";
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
  const [trial, setTrial] = useState<number | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const clicksRef = useRef<{ n: number; perf: number }[]>([]);
  const tapsRef = useRef<number[]>([]);
  const framesRef = useRef<number[]>([]);
  const phaseRef = useRef<Phase>("intro");
  phaseRef.current = phase;
  const closeRef = useRef<HTMLButtonElement>(null);

  const interval = 60000 / bpm;
  const stats = syncStats(delays);
  const result = stats.estimate === null ? null : offsetFromDelay(stats.estimate, autoMs, AV_MIN, AV_MAX);

  const tryOffset = (ms: number) => {
    const v = Math.max(AV_MIN, Math.min(AV_MAX, ms));
    setTrial(v);
    player.setCalibrationFlash(v);
  };

  const finish = () => {
    const auto = Math.round(player.outputLatency * 1000);
    setAutoMs(auto);
    setPhase("done");
    const s = syncStats(computeDelays());
    if (s.estimate === null) {
      player.stopCalibration();
      return;
    }
    // Le métronome continue : vérification à l'œil, en partant du retard mesuré moins ~2 images d'écran.
    const frame = framesRef.current.length ? median(framesRef.current) : 1000 / 60;
    tryOffset(offsetFromDelay(s.estimate - 2 * frame, auto, AV_MIN, AV_MAX));
  };

  /** Retards de tous les taps, recalculés à chaque tap (le centre de phase s'affine). */
  const computeDelays = () => {
    const origin = clickOrigin(clicksRef.current, interval);
    if (origin === null) return [];
    return tapDelays(tapsRef.current, origin, interval, minDelay(player.outputLatency * 1000, interval));
  };

  const register = (t: number) => {
    if (phaseRef.current !== "running" || !clicksRef.current.length) return;
    setHit((h) => h + 1);
    tapsRef.current = [...tapsRef.current, t];
    const d = computeDelays();
    setDelays(d);
    const s = syncStats(d);
    if (s.stable || d.length >= MAX_EVENTS + WARMUP) finish();
  };

  /** Heure du tap : celle de l'événement (plus juste que l'heure de traitement), sinon maintenant. */
  const tapTime = (e: { timeStamp: number }) => {
    const now = performance.now();
    return e.timeStamp > 0 && e.timeStamp <= now && now - e.timeStamp < 500 ? e.timeStamp : now;
  };

  const start = () => {
    clicksRef.current = [];
    tapsRef.current = [];
    framesRef.current = [];
    setDelays([]);
    setTrial(null);
    setFlash(null);
    // Contexte audio créé ici, dans le clic.
    player.startCalibration(
      bpm,
      (n, perf) => {
        clicksRef.current.push({ n, perf });
        if (clicksRef.current.length > 64) clicksRef.current.shift();
      },
      (n) => setFlash(n),
    );
    setAutoMs(Math.round(player.outputLatency * 1000));
    setPhase("running");
  };

  // Durée d'une image d'écran (60, 90, 120 Hz…), mesurée pendant les taps.
  useEffect(() => {
    if (phase !== "running") return;
    let raf = 0;
    let last = 0;
    const loop = (ts: number) => {
      if (last) {
        framesRef.current.push(ts - last);
        if (framesRef.current.length > 120) framesRef.current.shift();
      }
      last = ts;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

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
        if (!e.repeat) register(tapTime(e));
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
              register(tapTime(e));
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
          {result === null || stats.estimate === null || trial === null ? (
            <p className="error">Pas assez de taps pour mesurer. Recommencez.</p>
          ) : (
            <>
              <p className="setting-help">
                Retard du son mesuré : <strong>{stats.estimate}{"\u00a0"}ms</strong> ({stats.count} mesures, régularité ±
                {stats.spread}{"\u00a0"}ms{!stats.stable && ", irrégulier : à refaire si possible"}). Le navigateur en annonce
                déjà {autoMs}{"\u00a0"}ms.
              </p>
              <span className="key-caption">Vérifiez à l'œil</span>
              <div className="sync-dots" aria-hidden="true">
                {[0, 1, 2, 3].map((b) => (
                  <span key={b} className={`sync-dot${b === 0 ? " one" : ""}${flash !== null && flash % 4 === b ? " on" : ""}`} />
                ))}
              </div>
              <p className="setting-help">
                Chaque point doit s'allumer pile avec le clic. S'il s'allume après le son : « Image plus tôt ». S'il s'allume
                avant : « Image plus tard ».
              </p>
              <div className="sync-adjust">
                <button type="button" className="pill" disabled={trial <= AV_MIN} onClick={() => tryOffset(trial - 10)}>
                  Image plus tôt
                </button>
                <span className="meta-num" aria-live="polite">
                  {(trial > 0 ? "+" : trial < 0 ? "−" : "\u2007") + String(Math.abs(trial)).padStart(3, "\u2007")}
                  <small> ms</small>
                </span>
                <button type="button" className="pill" disabled={trial >= AV_MAX} onClick={() => tryOffset(trial + 10)}>
                  Image plus tard
                </button>
              </div>
              <button
                type="button"
                className="pill toggle on"
                onClick={() => {
                  onApply(trial);
                  onClose();
                }}
              >
                Appliquer {trial > 0 ? "+" : ""}
                {trial} ms
              </button>
            </>
          )}
          <button
            type="button"
            className="pill"
            onClick={() => {
              player.stopCalibration();
              setPhase("intro");
            }}
          >
            Recommencer
          </button>
        </div>
      )}
    </div>
  );
}

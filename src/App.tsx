import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GroovePlayer, mixGains, type Position } from "./audio/groove";
import { SOUNDS, type SoundId } from "./audio/sounds";
import { Logo, IconChain, IconMetronome, IconPause, IconPlay, IconShuffle } from "./components/Icons";
import { SafeSlider } from "./components/SafeSlider";
import { SoundCarousel } from "./components/SoundCarousel";
import { Staff } from "./components/Staff";
import { SyncTest } from "./components/SyncTest";
import { Tempo } from "./components/Tempo";
import { Wheel, type WheelHandle } from "./components/Wheel";
import { AV_MAX, AV_MIN, loadPrefs, savePrefs, type Prefs } from "./lib/prefs";
import { useWakeLock } from "./lib/wakeLock";
import { CYAN } from "./notation/vex";
import { NO_HIDDEN, faceUnavailable, lockedBy, normalize, randomCombo, setWheel, type Hidden } from "./theory/combination";
import { ALREADY_SIMPLEST, analyze } from "./theory/engrave";
import { FACE_BY_ID, type FaceId } from "./theory/model";

const HINT = "Glissez une molette, utilisez la molette de la souris, les flèches ▲ ▼ ou le clavier (↑ ↓, ← →).";

function useReducedMotion(): boolean {
  const q = typeof window !== "undefined" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const [v, setV] = useState(!!q?.matches);
  useEffect(() => {
    if (!q) return;
    const on = () => setV(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, [q]);
  return v;
}

/** Hauteur d'une face de molette selon la largeur d'écran. */
function useFaceHeight(): number {
  const get = () => (window.innerWidth < 420 ? 74 : window.innerWidth < 900 ? 76 : 84);
  const [h, setH] = useState(get);
  useEffect(() => {
    const on = () => setH(get());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return h;
}

export function App() {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState<Position | null>(null);
  const [message, setMessage] = useState<string>(HINT);
  const [spin, setSpin] = useState(0);
  const [syncTest, setSyncTest] = useState(false);
  /** « Clic seul » : figures coupées, le métronome joue seul (non mémorisé d'une visite à l'autre). */
  const [clickOnly, setClickOnly] = useState(false);
  /** Faces mises de côté sous une figure longue, rendues quand la molette est libérée. */
  const hidden = useRef<Hidden>(NO_HIDDEN);
  const reducedMotion = useReducedMotion();
  const faceHeight = useFaceHeight();
  const wheels = useRef<(WheelHandle | null)[]>([]);

  const player = useMemo(
    () =>
      new GroovePlayer({
        bpm: prefs.bpm,
        sound: prefs.sound,
        accent: prefs.accent,
        backingClick: prefs.backingClick,
        countIn: prefs.countIn,
        balance: prefs.balance,
        avOffsetMs: prefs.avOffsetMs,
      }),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => savePrefs(prefs), [prefs]);
  useEffect(() => {
    player.update({
      bpm: prefs.bpm,
      sound: prefs.sound,
      accent: prefs.accent,
      backingClick: prefs.backingClick,
      countIn: prefs.countIn,
      balance: prefs.balance,
      avOffsetMs: prefs.avOffsetMs,
      rhythmMuted: clickOnly,
    });
  }, [player, prefs, clickOnly]);

  // Accès pour les vérifications par script (journal du séquenceur en mode test).
  useEffect(() => {
    player.onPosition = setPos;
    const w = window as unknown as Record<string, unknown>;
    w.__mig = { player, setPrefs };
    if (new URLSearchParams(location.search).has("test")) player.log = [];
    return () => player.stop();
  }, [player]);

  useWakeLock(playing);

  const analysis = useMemo(() => analyze(prefs.combo), [prefs.combo]);
  const locks = useMemo(() => lockedBy(prefs.combo), [prefs.combo]);

  // Le rythme joué : les attaques de la combinaison ; l'affichage change au début de chaque symbole.
  useEffect(() => {
    const attacks = normalize(analysis.literal)
      .filter((e) => !e.rest)
      .map((e) => e.start);
    const marks = [...analysis.literal, ...analysis.recommended].map((s) => s.start);
    player.setPattern({ attacks, marks });
  }, [player, analysis]);

  const set = <K extends keyof Prefs>(k: K, v: Prefs[K]) => setPrefs((p) => ({ ...p, [k]: v }));

  const togglePlay = () => {
    // Le contexte audio est créé et relancé ICI, dans le clic, avant tout await.
    if (player.running) {
      player.stop();
      setPlaying(false);
    } else {
      player.start();
      setPlaying(true);
    }
  };

  const detent = useCallback(() => {
    if (prefs.detentClicks) player.detent();
  }, [player, prefs.detentClicks]);
  const gesture = useCallback(() => player.ensureContext(), [player]);

  const changeWheel = (i: number, id: FaceId) => {
    const r = setWheel(prefs.combo, i, id, hidden.current);
    if (r.combo === prefs.combo) return;
    hidden.current = r.hidden;
    set("combo", r.combo);
    const f = FACE_BY_ID[id];
    setMessage(
      r.notes.length
        ? r.notes.join(" ")
        : f.kind === "long"
          ? `${f.name} : ${f.span - 1 === 1 ? "la molette suivante est verrouillée" : `les ${f.span - 1} molettes suivantes sont verrouillées`} sur « Tenu ».`
          : HINT,
    );
  };

  const lockedTouch = (i: number) => {
    const owner = locks[i];
    const f = FACE_BY_ID[prefs.combo[owner]];
    setMessage(
      `Molette ${i + 1} verrouillée : la ${f.name.toLowerCase()} de la molette ${owner + 1} dure ${f.span} temps. Changez la molette ${owner + 1} pour la libérer.`,
    );
  };

  const shuffle = () => {
    player.ensureContext();
    // Toujours une combinaison différente de l'actuelle.
    let next = randomCombo();
    for (let k = 0; k < 20 && next.join() === prefs.combo.join(); k++) next = randomCombo();
    set("combo", next);
    hidden.current = NO_HIDDEN;
    setSpin((s) => s + 1);
    setMessage(HINT);
    if (prefs.detentClicks && !reducedMotion) {
      // Un clic à l'arrêt de chaque molette (son d'interface, pas de la musique).
      for (let i = 0; i < 4; i++) window.setTimeout(() => player.detent(), 700 + i * 240);
    } else if (prefs.detentClicks) player.detent();
  };

  const chooseSound = (id: SoundId) => {
    set("sound", id);
    player.update({ sound: id });
    player.preview(id);
  };

  const curBeat = pos && !pos.countIn ? Math.floor(pos.tick / 24) : -1;
  const curTick = pos && !pos.countIn ? pos.tick : null;
  const countBeat = pos && pos.countIn ? Math.floor((pos.abs + 96) / 24) : -1;
  const latencyMs = Math.round(player.outputLatency * 1000);
  const soundName = SOUNDS.find((s) => s.id === prefs.sound)?.name ?? "";
  const mix = mixGains(prefs.balance);
  const pct = (x: number) => String(Math.round(x * 100)).padStart(3, "\u2007");
  const balanceText = `Clic ${pct(mix.click)} % · Rythme ${pct(mix.rhythm)} %`;

  const simplest = analysis.explanations.length === 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo />
          <span>Make it groove MF</span>
          <span className="version" title={`Commit ${__COMMIT__}`}>
            v{__APP_VERSION__} · {__BUILD_DATE__}
          </span>
        </div>
        <button
          type="button"
          className={`pill toggle click-only${clickOnly ? " on" : ""}`}
          aria-pressed={clickOnly}
          aria-label="Clic seul : couper les figures pour n'écouter que le métronome"
          title="Couper les figures pour n'écouter que le métronome"
          onClick={() => setClickOnly((m) => !m)}
        >
          <IconMetronome />
          <span>Clic seul</span>
        </button>
      </header>

      <main className="layout">
        <section className="stage" aria-label="Cadenas rythmique">
          <div className="stage-top">
            <div className="lock">
              <div className={`lock-well${clickOnly ? " muted" : ""}`}>
                <div className="lock-wheels">
                  {prefs.combo.map((id, i) => (
                    <Wheel
                      key={i}
                      ref={(h) => (wheels.current[i] = h)}
                      index={i}
                      value={id}
                      locked={locks[i] >= 0}
                      unavailable={(f) => faceUnavailable(prefs.combo, i, f)}
                      onChange={(f) => changeWheel(i, f)}
                      onLockedTouch={() => lockedTouch(i)}
                      onDetent={detent}
                      onUserGesture={gesture}
                      onFocusSibling={(d) => wheels.current[Math.max(0, Math.min(3, i + d))]?.focus()}
                      spin={spin}
                      playing={curBeat === i}
                      reducedMotion={reducedMotion}
                      faceHeight={faceHeight}
                    />
                  ))}
                </div>
                <div className="lock-beats" aria-hidden="true">
                  {[0, 1, 2, 3].map((i) => (
                    <span key={i} className={curBeat === i ? "on" : countBeat === i ? "count" : ""}>
                      {locks[i] >= 0 ? <IconChain size={12} /> : null}
                      {i + 1}
                    </span>
                  ))}
                </div>
              </div>
              <p className="lock-msg" aria-live="polite">
                {countBeat >= 0 ? `Décompte : ${countBeat + 1}…` : message}
              </p>
            </div>

            <div className="transport">
              <div className="transport-main">
                <button
                  type="button"
                  className={`play-btn${playing ? " on" : ""}`}
                  onClick={togglePlay}
                  aria-label={playing ? "Pause" : "Lecture"}
                >
                  {playing ? <IconPause /> : <IconPlay />}
                  <span>{playing ? "Pause" : "Lecture"}</span>
                </button>
                <button type="button" className="pill shuffle" onClick={shuffle}>
                  <IconShuffle size={16} />
                  Brouiller
                </button>
              </div>
              <Tempo bpm={prefs.bpm} onChange={(b) => set("bpm", b)} />
              <div className="transport-pills">
                <button type="button" className={`pill toggle${prefs.countIn ? " on" : ""}`} aria-pressed={prefs.countIn} onClick={() => set("countIn", !prefs.countIn)}>
                  Décompte
                </button>
                <button type="button" className={`pill toggle${prefs.accent ? " on" : ""}`} aria-pressed={prefs.accent} onClick={() => set("accent", !prefs.accent)}>
                  Accent temps 1
                </button>
                <button
                  type="button"
                  className={`pill toggle${prefs.backingClick || clickOnly ? " on" : ""}`}
                  aria-pressed={prefs.backingClick || clickOnly}
                  disabled={clickOnly}
                  title={clickOnly ? "« Clic seul » est actif : le métronome joue toujours" : "Métronome en fond : un clic discret sur chaque temps"}
                  onClick={() => set("backingClick", !prefs.backingClick)}
                >
                  Métronome
                </button>
              </div>
            </div>
          </div>

          <div className="notation">
            <div className="score-card recommended">
              <h2 className="eyebrow cyan">Écriture recommandée</h2>
              <Staff
                syms={analysis.recommended}
                beams={analysis.recommendedBeams}
                changed={analysis.changedRecommended}
                changedColor={CYAN}
                band="rgba(70, 210, 255, 0.13)"
                tick={curTick}
                label="Portée : écriture recommandée"
              />
              <div className="explain" aria-live="polite">
                {simplest ? (
                  <p className="simplest">{ALREADY_SIMPLEST}</p>
                ) : (
                  <ul>
                    {analysis.explanations.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="score-card literal">
              <h2 className="eyebrow">Votre combinaison</h2>
              <Staff
                syms={analysis.literal}
                beams={analysis.literalBeams}
                changed={analysis.changedLiteral}
                band="rgba(70, 210, 255, 0.07)"
                tick={curTick}
                label="Portée : votre combinaison, telle que les molettes l'écrivent"
              />
              <div className="aside-notes">
                {analysis.metronome && (
                  <p>
                    <strong>Même rendu au métronome :</strong> avec un son bref (clic, caisse claire), on n'entend que les
                    attaques, et cette mesure sonne comme <em>{analysis.metronome.text}</em>. Ce n'est pas la même chose pour un
                    instrument qui tient le son (voix, violon, orgue) : un silence y coupe la note.
                  </p>
                )}
                {analysis.remarks.map((r, i) => (
                  <p key={i}>{r}</p>
                ))}
              </div>
            </div>
          </div>
        </section>

        <aside className="settings panel" aria-label="Réglages">
          <h2 className="eyebrow">Réglages</h2>
          <div className="setting">
            <div className="setting-title">
              Son<span className="setting-val">{soundName}</span>
            </div>
            <SoundCarousel value={prefs.sound} onChange={chooseSound} reducedMotion={reducedMotion} />
            <p className="setting-help">Sons enregistrés sur une vraie batterie, ou synthétisés (« synthé »). Un aperçu est joué à chaque changement.</p>
          </div>
          <div className="setting">
            <div className="setting-title">
              Équilibre clic / rythme
              <span className="setting-val">{balanceText}</span>
            </div>
            <div className="balance">
              <span className="balance-end">Clic</span>
              <SafeSlider
                value={prefs.balance}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => set("balance", v)}
                ariaLabel="Équilibre entre le clic du métronome et le son du rythme"
                valueText={balanceText}
              />
              <span className="balance-end right">Rythme</span>
            </div>
            <p className="setting-help">
              Tout à gauche, le clic du métronome seul (option « Métronome ») ; tout à droite, le son du rythme seul ; au
              centre, 50 / 50.
              Le volume général se règle avec le téléphone.
            </p>
            <div className="setting-actions">
              <button type="button" className="pill" disabled={prefs.balance === 0.5} onClick={() => set("balance", 0.5)}>
                Centrer
              </button>
            </div>
          </div>
          <div className="setting">
            <div className="setting-title">
              Synchro image / son
              <span className="setting-val">
                {prefs.avOffsetMs > 0 ? "+" : ""}
                {prefs.avOffsetMs} ms
              </span>
            </div>
            <SafeSlider
              value={prefs.avOffsetMs}
              min={AV_MIN}
              max={AV_MAX}
              step={5}
              onChange={(v) => set("avOffsetMs", v)}
              ariaLabel="Synchro image / son"
              valueText={`${prefs.avOffsetMs} millisecondes`}
            />
            <p className="setting-help">
              L'éclairage suit ce que vous entendez : il est déjà retardé de la latence de sortie annoncée par le navigateur,
              ici <span className="mono">{player.audioContext ? String(latencyMs).padStart(3, "\u2007") : "\u2007\u2007–"} ms</span>.
              Le plus simple : « Tester » (taps sur chaque clic entendu, puis vérification à l'œil). Sinon, à la main : si
              la lumière arrive avant le son (casque Bluetooth), augmentez ; si elle arrive après, diminuez.
            </p>
            <div className="setting-actions">
              <button
                type="button"
                className="pill toggle on"
                onClick={() => {
                  player.stop();
                  setPlaying(false);
                  setSyncTest(true);
                }}
              >
                Tester
              </button>
              <button type="button" className="pill" disabled={prefs.avOffsetMs === 0} onClick={() => set("avOffsetMs", 0)}>
                Remettre à 0
              </button>
            </div>
          </div>
          <div className="setting">
            <div className="setting-title">Clic des crans</div>
            <button
              type="button"
              className={`pill toggle${prefs.detentClicks ? " on" : ""}`}
              aria-pressed={prefs.detentClicks}
              onClick={() => set("detentClicks", !prefs.detentClicks)}
            >
              {prefs.detentClicks ? "Activé" : "Désactivé"}
            </button>
            <p className="setting-help">Un petit clic à chaque cran, comme un vrai cadenas.</p>
          </div>
        </aside>
      </main>

      {syncTest && <SyncTest player={player} onApply={(ms) => set("avOffsetMs", ms)} onClose={() => setSyncTest(false)} />}
    </div>
  );
}

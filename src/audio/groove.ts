// Séquenceur à anticipation (lookahead) sur l'horloge Web Audio, adapté de Holy Pitch (src/audio/player.ts).
// - Jamais de setTimeout pour jouer : le minuteur ne fait que planifier les sons à l'avance sur l'horloge audio.
// - L'affichage suit en requestAnimationFrame l'heure audio, retardée de la latence de sortie
//   (outputLatency + baseLatency) et du réglage manuel « Synchro image / son » (mesurable par taps).
// - Changer de tempo ré-ancre l'horloge musicale sur le dernier événement planifié : ni trou ni saut.
import { BEAT, MEASURE } from "../theory/model";
import { playDetent, playSound, playTick, warmSamples, type SoundId } from "./sounds";

const LOOKAHEAD_S = 0.12;
const TIMER_MS = 25;
const START_DELAY_S = 0.08;

export interface GrooveSettings {
  bpm: number;
  sound: SoundId;
  /** Accent sur le temps 1. */
  accent: boolean;
  /** Clic discret sur chaque temps, en plus du rythme. */
  backingClick: boolean;
  /** Une mesure de décompte avant de démarrer. */
  countIn: boolean;
  /**
   * Équilibre entre le clic du métronome (0) et le son du rythme (1). Au centre, les deux sont à fond ;
   * en allant vers un côté, l'autre baisse jusqu'au silence. Le volume général, lui, reste à fond :
   * on le règle avec le téléphone.
   */
  balance: number;
  /**
   * Correction ajoutée à la latence annoncée par le navigateur, en ms. > 0 : l'image attend davantage
   * (son en retard, Bluetooth). < 0 : moins ; si le total devient négatif, c'est le son qu'on retarde.
   */
  avOffsetMs: number;
  /** « Clic seul » : les figures se taisent, le clic du métronome joue seul, à 100 %. */
  rhythmMuted?: boolean;
}

export interface GroovePattern {
  /** Attaques (ticks 0 à 95). */
  attacks: number[];
  /** Positions où l'affichage doit changer (débuts de symboles), en plus des temps. */
  marks: number[];
}

/** Position affichée : tick dans la mesure, ou décompte (tick négatif dans la mesure de décompte). */
export interface Position {
  /** Tick absolu depuis le début de la boucle (négatif pendant le décompte). */
  abs: number;
  /** Tick dans la mesure (0 à 95). */
  tick: number;
  countIn: boolean;
}

export interface LogEntry {
  time: number;
  tick: number;
  kind: "hit" | "click" | "count" | "tempo";
  bpm: number;
}

interface Point {
  local: number;
  hit: boolean;
  click: boolean;
}

/**
 * Gains du clic et du rythme pour un équilibre donné : la somme fait toujours 100 %.
 * 0 = clic 100 %, 0,5 = 50 / 50, 1 = rythme 100 %.
 */
export function mixGains(balance: number): { click: number; rhythm: number } {
  const b = Math.max(0, Math.min(1, balance));
  return { click: 1 - b, rhythm: b };
}

export class GroovePlayer {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private bus: GainNode | null = null;
  private rhythmGain: GainNode | null = null;
  private clickGain: GainNode | null = null;
  private timer: number | null = null;
  private raf = 0;
  private pattern: GroovePattern = { attacks: [], marks: [] };
  private anchorTime = 0;
  private anchorTick = 0;
  private nextTick = 0;
  private lastTime = -1;
  private lastTick = 0;
  private pending: { time: number; pos: Position }[] = [];
  private firstTick = 0;

  running = false;
  onPosition: (p: Position | null) => void = () => {};
  /** Journal des sons planifiés (vérification par script). */
  log: LogEntry[] | null = null;

  constructor(private s: GrooveSettings) {}

  /** À appeler DIRECTEMENT dans un gestionnaire de clic ou de toucher, avant tout await. */
  ensureContext(): AudioContext {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor({ latencyHint: "interactive" });
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 4;
      comp.attack.value = 0.002;
      this.master = ctx.createGain();
      this.master.gain.value = 1;
      this.master.connect(comp).connect(ctx.destination);
      this.ctx = ctx;
      warmSamples(ctx);
    }
    if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  get audioContext(): AudioContext | null {
    return this.ctx;
  }

  /** Latence de sortie estimée par le navigateur, en secondes (importante en Bluetooth). */
  get outputLatency(): number {
    const c = this.ctx as (AudioContext & { outputLatency?: number }) | null;
    if (!c) return 0;
    const out = Number.isFinite(c.outputLatency) ? (c.outputLatency as number) : 0;
    const base = Number.isFinite(c.baseLatency) ? c.baseLatency : 0;
    return Math.max(0, out) + Math.max(0, base);
  }

  /**
   * Retard total de l'image sur l'horloge audio : latence annoncée + réglage manuel.
   * Positif : l'affichage attend le son. Négatif : c'est le son qu'on retarde.
   */
  private get totalShift(): number {
    return this.outputLatency + this.s.avOffsetMs / 1000;
  }

  private get uiShift(): number {
    return Math.max(0, this.totalShift);
  }

  private get audioShift(): number {
    return Math.max(0, -this.totalShift);
  }

  /** Gains du clic et du rythme : l'équilibre, ou le clic seul à 100 %. */
  private gains(): { click: number; rhythm: number } {
    return this.s.rhythmMuted ? { click: 1, rhythm: 0 } : mixGains(this.s.balance);
  }

  /** Secondes par tick. */
  private get spt(): number {
    return 60 / this.s.bpm / BEAT;
  }

  private tickToTime(tick: number): number {
    return this.anchorTime + (tick - this.anchorTick) * this.spt;
  }

  private timeToTick(time: number): number {
    return this.anchorTick + (time - this.anchorTime) / this.spt;
  }

  update(patch: Partial<GrooveSettings>): void {
    if (patch.bpm !== undefined && patch.bpm !== this.s.bpm && this.ctx && this.running) {
      // Ré-ancrage avec l'ancien tempo : sur le dernier son planifié s'il est encore à venir,
      // sinon sur l'instant présent. La vitesse change sans trou ni saut.
      const now = this.ctx.currentTime;
      if (this.lastTime >= now) {
        this.anchorTime = this.lastTime;
        this.anchorTick = this.lastTick;
      } else {
        const t = Math.max(now, this.anchorTime);
        this.anchorTick = this.timeToTick(t);
        this.anchorTime = t;
      }
    }
    const tempoChanged = patch.bpm !== undefined && patch.bpm !== this.s.bpm;
    this.s = { ...this.s, ...patch };
    if (tempoChanged && this.running) this.record(this.anchorTime, this.anchorTick, "tempo");
    if (this.ctx && this.rhythmGain && this.clickGain) {
      const g = this.gains();
      this.rhythmGain.gain.setTargetAtTime(g.rhythm, this.ctx.currentTime, 0.02);
      this.clickGain.gain.setTargetAtTime(g.click, this.ctx.currentTime, 0.02);
    }
  }

  setPattern(p: GroovePattern): void {
    this.pattern = p;
  }

  start(): void {
    const ctx = this.ensureContext();
    this.stopScheduling();
    this.bus = ctx.createGain();
    this.bus.connect(this.master);
    const g = this.gains();
    this.rhythmGain = ctx.createGain();
    this.rhythmGain.gain.value = g.rhythm;
    this.rhythmGain.connect(this.bus);
    this.clickGain = ctx.createGain();
    this.clickGain.gain.value = g.click;
    this.clickGain.connect(this.bus);
    this.firstTick = this.s.countIn ? -MEASURE : 0;
    this.anchorTime = ctx.currentTime + START_DELAY_S;
    this.anchorTick = this.firstTick;
    this.nextTick = this.firstTick;
    this.lastTime = -1;
    this.pending = [];
    if (this.log) this.log.length = 0;
    this.running = true;
    this.timer = window.setInterval(() => this.schedule(), TIMER_MS);
    this.schedule();
    this.raf = requestAnimationFrame(this.dispatch);
  }

  stop(): void {
    this.stopScheduling();
    this.running = false;
    this.pending = [];
    this.onPosition(null);
  }

  private stopScheduling(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    cancelAnimationFrame(this.raf);
    // Coupe aussi les sons déjà planifiés dans la fenêtre d'anticipation.
    if (this.bus && this.ctx) {
      const bus = this.bus;
      bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.004);
      window.setTimeout(() => bus.disconnect(), 200);
    }
    this.bus = null;
  }

  private points(measure: number): Point[] {
    if (measure < 0) return [0, 1, 2, 3].map((b) => ({ local: b * BEAT, hit: false, click: true }));
    const map = new Map<number, Point>();
    const get = (local: number) => {
      let p = map.get(local);
      if (!p) map.set(local, (p = { local, hit: false, click: false }));
      return p;
    };
    for (const a of this.pattern.attacks) get(a).hit = true;
    for (let b = 0; b < 4; b++) get(b * BEAT).click = this.s.backingClick || !!this.s.rhythmMuted;
    for (const m of this.pattern.marks) get(m);
    return [...map.values()].sort((a, b) => a.local - b.local);
  }

  private schedule = (): void => {
    const ctx = this.ctx;
    if (!ctx || !this.running || !this.bus) return;
    const horizon = ctx.currentTime + LOOKAHEAD_S;
    for (let guard = 0; guard < 512; guard++) {
      const m = Math.floor(this.nextTick / MEASURE);
      const base = m * MEASURE;
      const p = this.points(m).find((x) => base + x.local >= this.nextTick);
      if (!p) {
        this.nextTick = base + MEASURE;
        continue;
      }
      const abs = base + p.local;
      const t = this.tickToTime(abs);
      if (t > horizon) break;
      const at = t + this.audioShift;
      const countIn = m < 0;
      if (countIn) {
        playTick(ctx, this.bus, at, 0.9, p.local === 0);
        this.record(t, abs, "count");
      } else {
        if (p.hit && !this.s.rhythmMuted) {
          const accent = this.s.accent && p.local === 0;
          playSound(ctx, this.rhythmGain!, this.s.sound, at, accent ? 1 : 0.62, accent);
          this.record(t, abs, "hit");
        }
        if (p.click) {
          playTick(ctx, this.clickGain!, at, p.local === 0 ? 1 : 0.8, p.local === 0);
          this.record(t, abs, "click");
        }
      }
      this.pending.push({ time: t + this.uiShift, pos: { abs, tick: ((abs % MEASURE) + MEASURE) % MEASURE, countIn } });
      this.lastTime = t;
      this.lastTick = abs;
      this.nextTick = abs + 1;
    }
  };

  private record(time: number, tick: number, kind: LogEntry["kind"]): void {
    if (!this.log) return;
    this.log.push({ time, tick, kind, bpm: this.s.bpm });
    if (this.log.length > 20000) this.log.splice(0, 10000);
  }

  /** Boucle d'affichage : délivre les positions dont l'heure (son entendu) est passée. */
  private dispatch = (): void => {
    const ctx = this.ctx;
    if (!ctx || !this.running) return;
    const now = ctx.currentTime;
    let last: Position | null = null;
    while (this.pending.length && this.pending[0].time <= now) last = this.pending.shift()!.pos;
    if (last) this.onPosition(last);
    this.raf = requestAnimationFrame(this.dispatch);
  };

  // ---------- Test de synchro image / son (taps sur un métronome, puis vérification à l'œil) ----------
  private calibTimer: number | null = null;
  private calibBus: GainNode | null = null;
  private calibRaf = 0;
  /** Réglage essayé pendant la vérification à l'œil ; null = pas de flash (phase des taps). */
  private calibOffsetMs: number | null = null;
  private calibPending: { time: number; n: number }[] = [];

  /**
   * Joue un clic à `bpm` sur l'horloge audio. Pour chaque clic n, `onClick(n, perfTime)` donne son heure en
   * performance.now() (l'heure où le moteur audio le traite, la même référence que l'affichage en lecture).
   * Avec setCalibrationFlash(ms), `onFlash(n)` est appelé exactement comme l'affichage de la lecture le serait
   * avec ce réglage (même décalage, même boucle requestAnimationFrame sur currentTime).
   * À appeler dans un gestionnaire de clic (crée le contexte audio).
   */
  startCalibration(bpm: number, onClick: (n: number, perfTime: number) => void, onFlash?: (n: number) => void): void {
    this.stop();
    this.stopCalibration();
    const ctx = this.ensureContext();
    const bus = ctx.createGain();
    bus.connect(this.master);
    const interval = 60 / bpm;
    let next = ctx.currentTime + 0.4;
    let n = 0;
    this.calibPending = [];
    const schedule = () => {
      while (next < ctx.currentTime + LOOKAHEAD_S) {
        const flash = this.calibOffsetMs !== null;
        const total = this.outputLatency + (this.calibOffsetMs ?? 0) / 1000;
        const at = next + (flash ? Math.max(0, -total) : 0);
        playSound(ctx, bus, "bip", at, n % 4 === 0 ? 0.95 : 0.7, n % 4 === 0);
        onClick(n, performance.now() + (next - ctx.currentTime) * 1000);
        if (flash) this.calibPending.push({ time: next + Math.max(0, total), n });
        next += interval;
        n++;
      }
    };
    this.calibTimer = window.setInterval(schedule, TIMER_MS);
    schedule();
    this.calibBus = bus;
    const loop = () => {
      const now = ctx.currentTime;
      let last: number | null = null;
      while (this.calibPending.length && this.calibPending[0].time <= now) last = this.calibPending.shift()!.n;
      if (last !== null && onFlash) onFlash(last);
      this.calibRaf = requestAnimationFrame(loop);
    };
    this.calibRaf = requestAnimationFrame(loop);
  }

  /** Active (ou change) le réglage essayé à l'œil. Les clics déjà planifiés gardent l'ancien. */
  setCalibrationFlash(ms: number | null): void {
    this.calibOffsetMs = ms;
    if (ms === null) this.calibPending = [];
  }

  stopCalibration(): void {
    if (this.calibTimer !== null) clearInterval(this.calibTimer);
    this.calibTimer = null;
    cancelAnimationFrame(this.calibRaf);
    this.calibOffsetMs = null;
    this.calibPending = [];
    if (this.calibBus && this.ctx) {
      const bus = this.calibBus;
      bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.004);
      window.setTimeout(() => bus.disconnect(), 200);
    }
    this.calibBus = null;
  }

  /** Aperçu d'un son (carrousel). */
  preview(sound: SoundId): void {
    const ctx = this.ensureContext();
    playSound(ctx, this.master, sound, ctx.currentTime + 0.02, 0.85, false);
  }

  /** Clic d'un cran de molette. */
  detent(): void {
    const ctx = this.ensureContext();
    playDetent(ctx, this.master, ctx.currentTime + 0.005);
  }
}

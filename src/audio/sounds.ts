// Sons de percussion : échantillons réels (Virtuosity Drums, CC0, embarqués en mu-law dans samples.ts)
// et sons synthétisés en Web Audio. Pas de fichier à charger : tout est dans le bundle, et les
// échantillons sont décodés de façon synchrone, donc jouables dès le premier clic.
// Chaque son se joue sur n'importe quel BaseAudioContext, y compris OfflineAudioContext (tests).
import { SAMPLE_DATA, SAMPLE_RATE } from "./samples";

export type SoundId =
  | "caisse-reelle"
  | "rimshot"
  | "cercle"
  | "charleston-reel"
  | "grosse-reelle"
  | "cloche-reelle"
  | "claves"
  | "bip"
  | "caisse"
  | "woodblock"
  | "charleston"
  | "cloche"
  | "mains"
  | "grosse";

export type SoundIconKind = "bip" | "caisse" | "cercle" | "woodblock" | "charleston" | "cloche" | "mains" | "grosse" | "claves";

export interface SoundDef {
  id: SoundId;
  name: string;
  icon: SoundIconKind;
  /** Enregistrement réel (sinon synthèse). */
  real: boolean;
}

export const SOUNDS: SoundDef[] = [
  { id: "caisse-reelle", name: "Caisse claire", icon: "caisse", real: true },
  { id: "rimshot", name: "Rimshot", icon: "caisse", real: true },
  { id: "cercle", name: "Coup de cercle (cross-stick)", icon: "cercle", real: true },
  { id: "charleston-reel", name: "Charleston fermé", icon: "charleston", real: true },
  { id: "grosse-reelle", name: "Grosse caisse", icon: "grosse", real: true },
  { id: "cloche-reelle", name: "Cloche (cowbell)", icon: "cloche", real: true },
  { id: "claves", name: "Claves", icon: "claves", real: true },
  { id: "bip", name: "Bip de métronome", icon: "bip", real: false },
  { id: "caisse", name: "Caisse claire (synthé)", icon: "caisse", real: false },
  { id: "woodblock", name: "Woodblock (synthé)", icon: "woodblock", real: false },
  { id: "charleston", name: "Charleston (synthé)", icon: "charleston", real: false },
  { id: "cloche", name: "Cloche (synthé)", icon: "cloche", real: false },
  { id: "mains", name: "Claquement de mains (synthé)", icon: "mains", real: false },
  { id: "grosse", name: "Grosse caisse (synthé)", icon: "grosse", real: false },
];

// ---------- Échantillons ----------
let MULAW: Float32Array | null = null;

function mulawTable(): Float32Array {
  if (!MULAW) {
    MULAW = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const y = (i / 255) * 2 - 1;
      MULAW[i] = (Math.sign(y) * (Math.pow(256, Math.abs(y)) - 1)) / 255;
    }
  }
  return MULAW;
}

/** Décode une couche mu-law base64 en échantillons flottants. */
export function decodeMulaw(b64: string): Float32Array {
  const bin = atob(b64);
  const t = mulawTable();
  const out = new Float32Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = t[bin.charCodeAt(i)];
  return out;
}

const sampleCache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer[]>>();

function sampleBuffers(ctx: BaseAudioContext, id: string): AudioBuffer[] | null {
  const data = SAMPLE_DATA[id];
  if (!data) return null;
  let m = sampleCache.get(ctx);
  if (!m) sampleCache.set(ctx, (m = new Map()));
  let bufs = m.get(id);
  if (!bufs) {
    bufs = data.layers.map((b64) => {
      const pcm = decodeMulaw(b64);
      const buf = ctx.createBuffer(1, pcm.length, SAMPLE_RATE);
      buf.getChannelData(0).set(pcm);
      return buf;
    });
    m.set(id, bufs);
  }
  return bufs;
}

/** Décode d'avance tous les échantillons (quelques ms), pour ne pas le faire au premier coup. */
export function warmSamples(ctx: BaseAudioContext): void {
  for (const id of Object.keys(SAMPLE_DATA)) sampleBuffers(ctx, id);
}

function playSample(ctx: BaseAudioContext, dest: AudioNode, id: string, t: number, v: number, accent: boolean): boolean {
  const bufs = sampleBuffers(ctx, id);
  if (!bufs) return false;
  const src = ctx.createBufferSource();
  src.buffer = bufs[accent ? 1 : 0];
  const g = ctx.createGain();
  g.gain.value = SAMPLE_DATA[id].gain * v;
  src.connect(g).connect(dest);
  src.start(t);
  return true;
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function noise(ctx: BaseAudioContext): AudioBuffer {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    const len = Math.floor(ctx.sampleRate * 0.5);
    buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    // Bruit pseudo-aléatoire déterministe : rendu identique d'une fois sur l'autre.
    let s = 12345;
    for (let i = 0; i < len; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (s / 0x3fffffff - 1) * 0.9;
    }
    noiseCache.set(ctx, buf);
  }
  return buf;
}

/** Enveloppe percussive : attaque très brève puis décroissance exponentielle. */
function env(ctx: BaseAudioContext, t: number, peak: number, decay: number, attack = 0.001): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

function noiseSource(ctx: BaseAudioContext, t: number, dur: number): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  src.start(t);
  src.stop(t + dur);
  return src;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, freq: number, t: number, dur: number): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.start(t);
  o.stop(t + dur);
  return o;
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

/**
 * Joue un son à l'instant t (horloge du contexte).
 * vel : 0 à 1 ; accent : temps fort (un peu plus aigu ou plus brillant selon le son).
 */
export function playSound(ctx: BaseAudioContext, dest: AudioNode, id: SoundId, t: number, vel = 0.8, accent = false): void {
  const v = Math.max(0.05, Math.min(1, vel));
  if (playSample(ctx, dest, id, t, v, accent)) return;
  switch (id) {
    case "bip": {
      const o = osc(ctx, "square", accent ? 1760 : 1320, t, 0.08);
      const lp = filter(ctx, "lowpass", 5000);
      o.connect(lp).connect(env(ctx, t, 0.32 * v, 0.06)).connect(dest);
      break;
    }
    case "caisse": {
      const n = noiseSource(ctx, t, 0.25);
      n.connect(filter(ctx, "highpass", accent ? 1400 : 1100))
        .connect(env(ctx, t, 0.55 * v, 0.17))
        .connect(dest);
      const body = osc(ctx, "triangle", 190, t, 0.12);
      body.frequency.exponentialRampToValueAtTime(140, t + 0.1);
      body.connect(env(ctx, t, 0.45 * v, 0.09)).connect(dest);
      break;
    }
    case "woodblock": {
      const f = accent ? 1250 : 1000;
      const o = osc(ctx, "sine", f, t, 0.1);
      const o2 = osc(ctx, "sine", f * 2.7, t, 0.04);
      o.connect(env(ctx, t, 0.6 * v, 0.07)).connect(dest);
      o2.connect(env(ctx, t, 0.15 * v, 0.02)).connect(dest);
      break;
    }
    case "charleston": {
      const n = noiseSource(ctx, t, 0.12);
      n.connect(filter(ctx, "highpass", 7000))
        .connect(filter(ctx, "peaking", accent ? 11000 : 9500, 1.2))
        .connect(env(ctx, t, 0.5 * v, accent ? 0.08 : 0.05))
        .connect(dest);
      break;
    }
    case "cloche": {
      const bp = filter(ctx, "bandpass", 800, 1.4);
      const g = env(ctx, t, 0.45 * v, accent ? 0.35 : 0.28, 0.002);
      osc(ctx, "square", 587, t, 0.45).connect(bp);
      osc(ctx, "square", 845, t, 0.45).connect(bp);
      bp.connect(g).connect(dest);
      break;
    }
    case "mains": {
      const bp = filter(ctx, "bandpass", accent ? 1300 : 1100, 1.1);
      const out = ctx.createGain();
      out.gain.value = 1;
      bp.connect(out).connect(dest);
      // Trois claquements rapprochés puis une queue : le « flam » d'une main sur l'autre.
      [0, 0.011, 0.022].forEach((dt, i) => {
        noiseSource(ctx, t + dt, 0.03).connect(env(ctx, t + dt, (i === 2 ? 0.9 : 0.6) * v, 0.012)).connect(bp);
      });
      noiseSource(ctx, t + 0.022, 0.2).connect(env(ctx, t + 0.022, 0.35 * v, 0.14)).connect(bp);
      break;
    }
    case "grosse": {
      const o = osc(ctx, "sine", accent ? 160 : 140, t, 0.45);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.13);
      o.connect(env(ctx, t, 0.9 * v, 0.38, 0.002)).connect(dest);
      const click = noiseSource(ctx, t, 0.01);
      click.connect(filter(ctx, "lowpass", 3000)).connect(env(ctx, t, 0.2 * v, 0.006)).connect(dest);
      break;
    }
  }
}

/** Clic discret du métronome de fond (et du décompte). */
export function playTick(ctx: BaseAudioContext, dest: AudioNode, t: number, vel = 0.5, accent = false): void {
  const o = osc(ctx, "sine", accent ? 2400 : 1900, t, 0.04);
  o.connect(env(ctx, t, 0.5 * vel, 0.025)).connect(dest);
}

/** « Clic » mécanique d'un cran de molette. */
export function playDetent(ctx: BaseAudioContext, dest: AudioNode, t: number): void {
  noiseSource(ctx, t, 0.02)
    .connect(filter(ctx, "bandpass", 3200, 2.5))
    .connect(env(ctx, t, 0.35, 0.008))
    .connect(dest);
  osc(ctx, "triangle", 2200, t, 0.015).connect(env(ctx, t, 0.08, 0.006)).connect(dest);
}

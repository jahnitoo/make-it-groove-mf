// Mesure de la synchro image / son par taps, reprise de Holy Pitch (src/lib/tapSync.ts) :
// on compare chaque tap au clic de métronome qui l'a provoqué.

export interface SyncStats {
  /** Nombre de taps exploités (hors échauffement). */
  count: number;
  /** Retard estimé en ms (médiane). */
  estimate: number | null;
  /** Dispersion en ms (écart absolu médian) : plus c'est bas, plus c'est fiable. */
  spread: number | null;
  stable: boolean;
}

/** Taps ignorés au début, le temps de se caler sur le métronome. */
export const WARMUP = 4;
/** Fenêtre de taps sur laquelle on juge la stabilité. */
export const WINDOW = 8;
/** Dispersion max (ms) pour déclarer la mesure fiable. */
export const MAX_SPREAD = 25;
/** Au-delà, on arrête et on donne le résultat même s'il reste irrégulier. */
export const MAX_EVENTS = 40;

export function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

const mod = (x: number, m: number) => ((x % m) + m) % m;

/** Moyenne circulaire de phases dans [0, période) : insensible au passage d'un bord à l'autre. */
export function circularMean(phases: number[], period: number): number {
  let x = 0;
  let y = 0;
  for (const p of phases) {
    const a = (p / period) * 2 * Math.PI;
    x += Math.cos(a);
    y += Math.sin(a);
  }
  return mod((Math.atan2(y, x) / (2 * Math.PI)) * period, period);
}

/**
 * Heure (performance.now) du clic n° 0, déduite de tous les clics : médiane de (heure du clic n − n × intervalle).
 * Les clics sont réguliers sur l'horloge audio ; la médiane gomme le bruit de conversion vers performance.now.
 */
export function clickOrigin(clicks: { n: number; perf: number }[], intervalMs: number): number | null {
  if (!clicks.length) return null;
  return median(clicks.map((c) => c.perf - c.n * intervalMs));
}

/**
 * Plus petit retard plausible : un tap ne précède guère le son (100 ms au plus). Si le navigateur annonce une grosse
 * latence (Bluetooth), la plage d'une période est centrée sur elle (+30 ms de geste).
 * À 100 BPM sans latence annoncée : retards de -100 à +500 ms ; à 60 BPM : de -100 à +900 ms.
 */
export function minDelay(autoLatencyMs: number, intervalMs: number): number {
  return Math.max(-100, autoLatencyMs + 30 - intervalMs / 2);
}

/**
 * Retard de chaque tap sur le clic qui l'a provoqué.
 * On ne cherche plus le clic dans une fenêtre fixe (à 100 BPM, un retard proche du bord faisait basculer les taps
 * d'un clic à l'autre : +440 ms puis -160 ms, mesure inutilisable). On prend la phase des taps sur la grille des clics,
 * leur centre circulaire (sur les taps après l'échauffement), placé dans [minMs, minMs + période) ; chaque tap est
 * ensuite compté au plus près de ce centre, à ± une demi-période : aucun basculement d'un tap à l'autre.
 */
export function tapDelays(taps: number[], origin: number, intervalMs: number, minMs: number): number[] {
  if (!taps.length) return [];
  const phases = taps.map((t) => mod(t - origin, intervalMs));
  const ref = phases.length > WARMUP ? phases.slice(WARMUP) : phases;
  let center = circularMean(ref, intervalMs);
  center = minMs + mod(center - minMs, intervalMs);
  return phases.map((p) => center + mod(p - center + intervalMs / 2, intervalMs) - intervalMs / 2);
}

export function syncStats(delays: number[]): SyncStats {
  const used = delays.slice(WARMUP);
  if (!used.length) return { count: 0, estimate: null, spread: null, stable: false };
  const recent = used.slice(-WINDOW);
  const m = median(recent);
  const spread = median(recent.map((d) => Math.abs(d - m)));
  return {
    count: used.length,
    estimate: Math.round(m),
    spread: Math.round(spread),
    stable: recent.length >= WINDOW && spread <= MAX_SPREAD,
  };
}

/**
 * Réglage « Synchro image / son » à appliquer : le retard mesuré, moins la latence que l'app compense
 * déjà automatiquement, arrondi à 5 ms et borné.
 */
export function offsetFromDelay(delayMs: number, autoLatencyMs: number, min: number, max: number): number {
  const v = Math.round((delayMs - autoLatencyMs) / 5) * 5;
  return Math.max(min, Math.min(max, v));
}

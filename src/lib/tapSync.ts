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

/**
 * Retard d'un tap par rapport au clic qui l'a déclenché.
 * Un tap ne peut pas précéder de beaucoup le clic : on cherche le clic dans [tap - interval + 150, tap + 150].
 * À 100 BPM (600 ms), on mesure donc de -150 à +450 ms ; à 60 BPM, de -150 à +850 ms.
 */
export function tapDelay(tap: number, clicks: number[], intervalMs: number, lead = 150): number | null {
  let best: number | null = null;
  for (const c of clicks) {
    const d = tap - c;
    if (d >= -lead && d < intervalMs - lead) best = d;
  }
  return best;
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

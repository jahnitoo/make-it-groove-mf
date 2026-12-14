// Tap tempo : médiane glissante des derniers intervalles, intervalles aberrants ignorés.
// - premier tap : aucun effet sur le tempo ;
// - 2e tap : première estimation ; dès le 3e tap la médiane converge ;
// - un intervalle qui s'écarte de plus de 25 % de la médiane est ignoré ;
//   deux écarts de suite cohérents entre eux = changement de tempo voulu, on repart d'eux ;
// - remise à zéro après 2 s sans tap.

export const TAP_RESET_MS = 2000;
export const TAP_WINDOW = 4;
export const TAP_OUTLIER = 0.25;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export class TapTempo {
  private last: number | null = null;
  private intervals: number[] = [];
  private outliers: number[] = [];

  constructor(
    private min = 30,
    private max = 240,
  ) {}

  /** Nombre de taps pris en compte depuis la dernière remise à zéro. */
  count = 0;

  reset(): void {
    this.last = null;
    this.intervals = [];
    this.outliers = [];
    this.count = 0;
  }

  /** Enregistre un tap à l'instant `now` (ms). Renvoie le tempo estimé, ou null s'il n'y en a pas encore. */
  tap(now: number): number | null {
    if (this.last === null || now - this.last > TAP_RESET_MS) {
      this.reset();
      this.last = now;
      this.count = 1;
      return null;
    }
    const iv = now - this.last;
    this.last = now;
    this.count++;
    if (this.intervals.length === 0) {
      this.intervals.push(iv);
    } else {
      const med = median(this.intervals);
      if (Math.abs(iv - med) / med > TAP_OUTLIER) {
        const prev = this.outliers[this.outliers.length - 1];
        if (this.intervals.length === 1 || (prev !== undefined && Math.abs(iv - prev) / prev <= TAP_OUTLIER)) {
          // Une seule mesure de référence, ou deux écarts concordants : le tempo a changé.
          this.intervals = prev !== undefined && this.intervals.length > 1 ? [prev, iv] : [iv];
          this.outliers = [];
        } else {
          this.outliers.push(iv);
          return this.bpm();
        }
      } else {
        this.outliers = [];
        this.intervals.push(iv);
        if (this.intervals.length > TAP_WINDOW) this.intervals.shift();
      }
    }
    return this.bpm();
  }

  private bpm(): number {
    const b = Math.round(60000 / median(this.intervals));
    return Math.max(this.min, Math.min(this.max, b));
  }
}

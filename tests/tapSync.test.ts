import { describe, expect, it } from "vitest";
import { MAX_SPREAD, WARMUP, WINDOW, offsetFromDelay, syncStats, tapDelay } from "../src/lib/tapSync";

describe("synchro image / son par taps", () => {
  const clicks = [0, 600, 1200, 1800, 2400];

  it("associe chaque tap au clic qui l'a provoqué", () => {
    expect(tapDelay(680, clicks, 600)).toBe(80);
    expect(tapDelay(1150, clicks, 600)).toBe(-50); // un peu en avance sur le clic de 1200
    expect(tapDelay(1300, clicks, 600)).toBe(100);
  });

  it("ignore l'échauffement, puis donne la médiane et la dispersion", () => {
    const warm = [300, -100, 250, 10];
    const steady = [80, 85, 75, 90, 80, 70, 82, 400]; // un tap aberrant
    const s = syncStats([...warm, ...steady]);
    expect(warm.length).toBe(WARMUP);
    expect(s.count).toBe(WINDOW);
    expect(s.estimate).toBe(81);
    expect(s.spread).toBeLessThanOrEqual(MAX_SPREAD);
    expect(s.stable).toBe(true);
  });

  it("irrégulier : pas de mesure fiable", () => {
    const s = syncStats([0, 0, 0, 0, 0, 200, 40, 300, 10, 250, 60, 150]);
    expect(s.stable).toBe(false);
  });

  it("le réglage déduit la latence déjà compensée, arrondi à 5 ms et borné", () => {
    expect(offsetFromDelay(182, 40, -200, 600)).toBe(140);
    expect(offsetFromDelay(20, 40, -200, 600)).toBe(-20);
    expect(offsetFromDelay(2000, 0, -200, 600)).toBe(600);
  });
});

import { describe, expect, it } from "vitest";
import {
  MAX_SPREAD,
  WARMUP,
  WINDOW,
  circularMean,
  clickOrigin,
  offsetFromDelay,
  minDelay,
  syncStats,
  tapDelays,
} from "../src/lib/tapSync";

// Taps simulés : un tap par clic, retard + bruit déterministe.
const simulate = (delay: number, interval: number, count: number, jitter = 20) =>
  Array.from({ length: count }, (_, n) => n * interval + delay + Math.round(Math.sin(n * 2.3) * jitter));

describe("synchro image / son par taps", () => {
  it("moyenne circulaire : 590 et 10 sur 600 ms donnent 0, pas 300", () => {
    expect(Math.min(circularMean([590, 10], 600), 600 - circularMean([590, 10], 600))).toBeLessThan(1e-6);
  });

  it("origine des clics : médiane, insensible à un clic mal daté", () => {
    const clicks = [0, 1, 2, 3, 4].map((n) => ({ n, perf: 1000 + n * 600 + (n === 2 ? 25 : 0) }));
    expect(clickOrigin(clicks, 600)).toBe(1000);
  });

  it.each([
    [100, 80],
    [100, 300],
    [100, 450], // au bord de l'ancienne fenêtre fixe : les taps basculaient d'un clic à l'autre
    [100, 480],
    [60, 80],
    [100, -60], // tap un peu en avance sur un son quasi immédiat
    [60, 700],
    [60, 850],
  ])("à %i BPM, un retard de %i ms est retrouvé et stable", (bpm, delay) => {
    const interval = 60000 / bpm;
    const d = tapDelays(simulate(delay, interval, 16), 0, interval, minDelay(0, interval));
    const s = syncStats(d);
    expect(Math.abs((s.estimate ?? 0) - delay)).toBeLessThanOrEqual(10);
    expect(s.stable).toBe(true);
  });

  it("grosse latence annoncée (Bluetooth) : la plage suit", () => {
    const d = tapDelays(simulate(650, 600, 16), 0, 600, minDelay(580, 600));
    expect(Math.abs((syncStats(d).estimate ?? 0) - 650)).toBeLessThanOrEqual(10);
  });

  it("un tap un peu en avance reste attribué au bon clic", () => {
    const d = tapDelays([0, 600, 1200, 1800, 2400, 3000, 3600 - 40, 4200 + 30], 0, 600, -100);
    expect(d.slice(-2)).toEqual([-40, 30]);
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

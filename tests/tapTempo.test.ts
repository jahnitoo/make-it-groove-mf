import { describe, expect, it } from "vitest";
import { TapTempo } from "../src/lib/tapTempo";

const run = (times: number[]) => {
  const t = new TapTempo();
  return times.map((x) => t.tap(x));
};

describe("tap tempo", () => {
  it("premier tap sans effet, estimation au 2e, convergence dès le 3e", () => {
    const r = run([0, 500, 1000]);
    expect(r[0]).toBeNull();
    expect(r[1]).toBe(120);
    expect(r[2]).toBe(120);
  });

  it("médiane glissante : un tap irrégulier ne déplace presque rien", () => {
    const r = run([0, 500, 1000, 1520, 2000, 2500]);
    expect(r[5]).toBe(120);
  });

  it("un intervalle aberrant (> 25 %) est ignoré", () => {
    const r = run([0, 500, 1000, 1500, 1800, 2300]);
    expect(r[4]).toBe(120); // 300 ms au lieu de 500 : ignoré
    expect(r[5]).toBe(120);
  });

  it("deux écarts concordants : nouveau tempo adopté", () => {
    const r = run([0, 500, 1000, 1500, 1800, 2100, 2400]);
    expect(r[5]).toBe(200);
    expect(r[6]).toBe(200);
  });

  it("remise à zéro après 2 s sans tap", () => {
    const t = new TapTempo();
    [0, 500, 1000].forEach((x) => t.tap(x));
    expect(t.tap(3200)).toBeNull();
    expect(t.tap(3800)).toBe(100);
  });

  it("borné entre 30 et 240 BPM", () => {
    expect(run([0, 100, 200])[2]).toBe(240);
    expect(run([0, 1990, 3980])[2]).toBe(30);
  });
});

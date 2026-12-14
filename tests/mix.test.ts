import { describe, expect, it } from "vitest";
import { mixGains } from "../src/audio/groove";

describe("équilibre clic / rythme (somme toujours à 100 %)", () => {
  it("au centre, 50 / 50", () => expect(mixGains(0.5)).toEqual({ click: 0.5, rhythm: 0.5 }));
  it("à gauche, le clic à 100 %", () => expect(mixGains(0)).toEqual({ click: 1, rhythm: 0 }));
  it("à droite, le rythme à 100 %", () => expect(mixGains(1)).toEqual({ click: 0, rhythm: 1 }));
  it("partout, clic + rythme = 100 %", () => {
    for (let b = 0; b <= 1; b += 0.05) {
      const g = mixGains(b);
      expect(g.click + g.rhythm).toBeCloseTo(1, 10);
    }
    expect(mixGains(0.75)).toEqual({ click: 0.25, rhythm: 0.75 });
  });
});

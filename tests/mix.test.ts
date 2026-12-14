import { describe, expect, it } from "vitest";
import { mixGains } from "../src/audio/groove";

describe("équilibre clic / rythme", () => {
  it("au centre, les deux à fond", () => expect(mixGains(0.5)).toEqual({ click: 1, rhythm: 1 }));
  it("à gauche, le clic seul", () => expect(mixGains(0)).toEqual({ click: 1, rhythm: 0 }));
  it("à droite, le rythme seul", () => expect(mixGains(1)).toEqual({ click: 0, rhythm: 1 }));
  it("entre les deux, seul le côté opposé baisse", () => {
    expect(mixGains(0.75)).toEqual({ click: 0.5, rhythm: 1 });
    expect(mixGains(0.25)).toEqual({ click: 1, rhythm: 0.5 });
  });
});

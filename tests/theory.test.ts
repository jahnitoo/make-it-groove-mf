import { describe as group, expect, it } from "vitest";
import {
  allCombos,
  faceUnavailable,
  isValidCombo,
  literalSyms,
  lockedBy,
  NO_HIDDEN,
  normalize,
  randomCombo,
  setWheel,
  totalDur,
  type Combo,
} from "../src/theory/combination";
import { ALREADY_SIMPLEST, analyze, describe, simplify } from "../src/theory/engrave";
import { FACES, MEASURE, type Sym } from "../src/theory/model";

/** Écriture compacte : « n24 r48 n24~ » (n = note, r = silence, ~ = liée à la suivante). */
const fmt = (syms: Sym[]) => syms.map((s) => `${s.rest ? "r" : "n"}${s.dur}${s.tie ? "~" : ""}`).join(" ");
const rec = (c: Combo) => fmt(analyze(c).recommended);

group("cas nommés", () => {
  it("4 soupirs → pause", () => {
    const a = analyze(["soupir", "soupir", "soupir", "soupir"]);
    expect(fmt(a.recommended)).toBe("r96");
    expect(a.explanations).toEqual(["Une mesure entièrement silencieuse s'écrit avec une pause."]);
  });

  it("soupir + soupir + noire + noire → demi-pause + 2 noires", () => {
    const a = analyze(["soupir", "soupir", "noire", "noire"]);
    expect(fmt(a.recommended)).toBe("r48 n24 n24");
    expect(a.explanations[0]).toMatch(/temps 1-2 s'écrivent avec une demi-pause/);
  });

  it("noire + soupir + soupir + noire → inchangé (pas de demi-pause au milieu)", () => {
    const a = analyze(["noire", "soupir", "soupir", "noire"]);
    expect(fmt(a.recommended)).toBe("n24 r24 r24 n24");
    expect(a.explanations).toEqual([]);
    expect(a.remarks.join()).toMatch(/Pas de demi-pause sur les temps 2-3/);
  });

  it("noire + tenu ×3 → ronde", () => {
    const a = analyze(["noire", "tenu", "tenu", "tenu"]);
    expect(fmt(a.recommended)).toBe("n96");
    expect(a.explanations[0]).toMatch(/ronde/);
  });

  it("noire + tenu + noire + noire → blanche + 2 noires", () => {
    expect(rec(["noire", "tenu", "noire", "noire"])).toBe("n48 n24 n24");
  });

  it("noire + tenu ×2 + noire → blanche pointée + noire", () => {
    expect(rec(["noire", "tenu", "tenu", "noire"])).toBe("n72 n24");
  });

  it("noire + noire + tenu + noire → syncope acceptée, variante liée mentionnée", () => {
    const a = analyze(["noire", "noire", "tenu", "noire"]);
    expect(fmt(a.recommended)).toBe("n24 n48 n24");
    expect(a.explanations[0]).toMatch(/syncope/);
    expect(a.remarks.join()).toMatch(/noire liée à noire/);
  });

  it("2 demi-soupirs → soupir", () => {
    const a = analyze(["noire", "2ds", "noire", "noire"]);
    expect(fmt(a.recommended)).toBe("n24 r24 n24 n24");
    expect(a.explanations).toEqual(["Deux demi-soupirs dans le même temps (temps 2) s'écrivent avec un soupir."]);
  });

  it("croche + demi-soupir → « même rendu » au métronome, mais pas de réécriture stricte", () => {
    const a = analyze(["c-ds", "noire", "noire", "noire"]);
    expect(fmt(a.recommended)).toBe("n12 r12 n24 n24 n24");
    expect(a.explanations).toEqual([]);
    expect(a.metronome?.text).toBe("noire – noire – noire – noire");
  });

  it("triolet inchangé", () => {
    const a = analyze(["triolet", "noire", "triolet", "noire"]);
    expect(fmt(a.recommended)).toBe(fmt(a.literal));
    expect(a.explanations).toEqual([]);
    expect(a.recommendedBeams).toEqual([
      [0, 1, 2],
      [4, 5, 6],
    ]);
  });

  it("triolet tenu : la liaison reste, pas de fusion avec le binaire", () => {
    expect(rec(["triolet", "tenu", "noire", "noire"])).toBe("n8 n8 n8~ n24 n24 n24");
  });

  it("2 croches + 2 croches → une ligature possible sur 1-2", () => {
    const a = analyze(["2c", "2c", "noire", "noire"]);
    expect(a.recommendedBeams).toEqual([[0, 1, 2, 3]]);
    expect(a.literalBeams).toEqual([
      [0, 1],
      [2, 3],
    ]);
    expect(a.explanations[0]).toMatch(/temps 1-2 peuvent partager une seule ligature/);
  });

  it("jamais de ligature à travers le milieu (temps 2-3)", () => {
    const a = analyze(["noire", "2c", "2c", "noire"]);
    expect(a.recommendedBeams).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  it("blanche choisie directement : affichée telle quelle des deux côtés", () => {
    const a = analyze(["blanche", "tenu", "noire", "noire"]);
    expect(fmt(a.literal)).toBe("n48 n24 n24");
    expect(fmt(a.recommended)).toBe("n48 n24 n24");
    expect(a.explanations).toEqual([]);
  });

  it("blanche pointée sur le temps 2 → noire liée à blanche", () => {
    const a = analyze(["noire", "blanche-pointee", "tenu", "tenu"]);
    expect(fmt(a.recommended)).toBe("n24 n24~ n48");
    expect(a.explanations[0]).toMatch(/milieu de la mesure/);
  });

  it("note attaquée sur le temps 2 tenue 3 temps → noire liée à blanche", () => {
    expect(rec(["noire", "noire", "tenu", "tenu"])).toBe("n24 n24~ n48");
  });

  it("croche tenue jusqu'à la fin → croche liée à noire liée à blanche", () => {
    expect(rec(["ds-c", "tenu", "tenu", "tenu"])).toBe("r12 n12~ n24~ n48");
  });

  it("silences sur 1-3 → demi-pause + soupir ; sur 2-4 → soupir + demi-pause", () => {
    expect(rec(["soupir", "soupir", "soupir", "noire"])).toBe("r48 r24 n24");
    expect(rec(["noire", "soupir", "soupir", "soupir"])).toBe("n24 r24 r48");
  });

  it("silence qui chevauche deux temps : demi-soupir + soupir, jamais pointé", () => {
    expect(rec(["c-ds", "soupir", "noire", "noire"])).toBe("n12 r12 r24 n24 n24");
  });

  it("swing (noire + croche en triolet) : inchangé, sans ligature, crochet de triolet", () => {
    const a = analyze(["swing", "swing", "swing", "swing"]);
    expect(fmt(a.recommended)).toBe("n16 n8 n16 n8 n16 n8 n16 n8");
    expect(a.explanations).toEqual([]);
    expect(a.recommendedBeams).toEqual([]);
    expect(a.metronome).toBeNull();
  });

  it("triolet sans la note du milieu : inchangé, mais même rendu que le swing au métronome", () => {
    const a = analyze(["triolet-trou", "noire", "noire", "noire"]);
    expect(fmt(a.recommended)).toBe("n8 r8 n8 n24 n24 n24");
    expect(a.explanations).toEqual([]);
    expect(a.metronome?.text).toBe("noire de triolet – croche de triolet – noire – noire – noire");
  });

  it("sextolet : inchangé, 6 doubles sous une ligature", () => {
    const a = analyze(["sextolet", "noire", "sextolet", "noire"]);
    expect(fmt(a.recommended)).toBe("n4 n4 n4 n4 n4 n4 n24 n4 n4 n4 n4 n4 n4 n24");
    expect(fmt(a.recommended)).toBe(fmt(a.literal));
    expect(a.recommendedBeams).toEqual([
      [0, 1, 2, 3, 4, 5],
      [7, 8, 9, 10, 11, 12],
    ]);
    expect(describe(a.recommended)).toContain("double croche de sextolet");
  });

  it("sextolet tenu : la dernière double de sextolet reste liée, jamais fusionnée au binaire", () => {
    expect(rec(["sextolet", "tenu", "noire", "noire"])).toBe("n4 n4 n4 n4 n4 n4~ n24 n24 n24");
  });

  it("2 triples croches + silence : quart de soupir puis demi-soupir, déjà la plus simple", () => {
    const a = analyze(["2t-silence", "noire", "2t-silence", "soupir"]);
    expect(fmt(a.recommended)).toBe("n3 n3 r6 r12 n24 n3 n3 r6 r12 r24");
    expect(a.explanations).toEqual([]);
    expect(a.recommendedBeams).toEqual([
      [0, 1],
      [5, 6],
    ]);
    // Au métronome, le silence se fond dans la seconde triple croche.
    expect(fmt(a.metronome!.syms)).toBe("n3 n3~ n18 n24 n3 n3~ n18~ n24");
  });

  it("swing tenu : la croche de triolet reste liée, jamais fusionnée au binaire", () => {
    expect(rec(["swing", "tenu", "noire", "noire"])).toBe("n16 n8~ n24 n24 n24");
  });

  it("déjà la plus simple : aucune explication", () => {
    const a = analyze(["noire", "2c", "noire", "4d"]);
    expect(a.explanations).toEqual([]);
    expect(ALREADY_SIMPLEST).toMatch(/^✓/);
  });

  it("texte lisible avec liaisons", () => {
    expect(describe([{ start: 0, dur: 12, rest: false, tie: true }, { start: 12, dur: 24, rest: false }])).toBe(
      "croche liée à noire",
    );
  });
});

group("molettes", () => {
  it("« Tenu » impossible sur la molette 1 et après un silence", () => {
    expect(faceUnavailable(["noire", "noire", "noire", "noire"], 0, "tenu")).not.toBeNull();
    expect(faceUnavailable(["c-ds", "noire", "noire", "noire"], 1, "tenu")).not.toBeNull();
    expect(faceUnavailable(["ds-c", "noire", "noire", "noire"], 1, "tenu")).toBeNull();
  });

  it("figures longues : pas de blanche sur la 4, pas de blanche pointée sur la 3, plus de face « Ronde »", () => {
    expect(faceUnavailable(["noire", "noire", "noire", "noire"], 3, "blanche")).not.toBeNull();
    expect(faceUnavailable(["noire", "noire", "noire", "noire"], 2, "blanche")).toBeNull();
    expect(faceUnavailable(["noire", "noire", "noire", "noire"], 2, "blanche-pointee")).not.toBeNull();
    expect(FACES.some((f) => (f.id as string) === "ronde")).toBe(false);
  });

  it("une figure longue verrouille les molettes suivantes ; libérées, elles retrouvent leur figure", () => {
    const start: Combo = ["noire", "2c", "soupir", "4d"];
    const r = setWheel(start, 0, "blanche-pointee");
    expect(r.combo).toEqual(["blanche-pointee", "tenu", "tenu", "4d"]);
    expect(lockedBy(r.combo)).toEqual([-1, 0, 0, -1]);
    // Une molette verrouillée ne se règle pas.
    expect(setWheel(r.combo, 2, "noire", r.hidden).combo).toEqual(r.combo);
    // On continue de faire défiler la molette 1 : blanche (libère la 3), puis triolet (libère la 2).
    const b = setWheel(r.combo, 0, "blanche", r.hidden);
    expect(b.combo).toEqual(["blanche", "tenu", "soupir", "4d"]);
    expect(b.notes).toEqual([]);
    const t = setWheel(b.combo, 0, "triolet", b.hidden);
    expect(t.combo).toEqual(["triolet", "2c", "soupir", "4d"]);
    expect(t.notes).toEqual([]);
  });

  it("défiler toute la molette 1 ne touche jamais aux temps 3 et 4", () => {
    let combo: Combo = ["noire", "2c", "cp-d", "sextolet"];
    let hidden = NO_HIDDEN;
    for (const f of [...FACES, ...FACES.slice().reverse()]) {
      const r = setWheel(combo, 0, f.id, hidden);
      combo = r.combo;
      hidden = r.hidden;
      if (lockedBy(combo)[2] < 0) expect(combo[2]).toBe("cp-d");
      expect(combo[3]).toBe("sextolet");
    }
    expect(setWheel(combo, 0, "noire", hidden).combo).toEqual(["noire", "2c", "cp-d", "sextolet"]);
  });

  it("une face gardée devenue impossible repasse sur « Noire »", () => {
    // « Tenu » gardé sur la 3 ; à la libération, la 2 finit par un silence : impossible.
    const r = setWheel(["noire", "2c", "tenu", "noire"], 1, "blanche");
    expect(r.combo).toEqual(["noire", "blanche", "tenu", "noire"]);
    expect(r.hidden[2]).toBe("tenu");
    const back = setWheel(r.combo, 1, "soupir", r.hidden);
    expect(back.combo).toEqual(["noire", "soupir", "noire", "noire"]);
    expect(back.notes.length).toBe(1);
  });

  it("un « Tenu » devenu impossible repasse sur « Noire »", () => {
    const r = setWheel(["noire", "noire", "tenu", "noire"], 1, "soupir");
    expect(r.combo).toEqual(["noire", "soupir", "noire", "noire"]);
    expect(r.notes[0]).toMatch(/Molette 3/);
  });

  it("le tirage au hasard donne toujours une combinaison valide", () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2000; i++) expect(isValidCombo(randomCombo(rand))).toBe(true);
  });
});

group("parcours exhaustif de toutes les combinaisons", () => {
  const combos = allCombos();

  it("il y en a quelques dizaines de milliers, toutes valides", () => {
    expect(combos.length).toBeGreaterThan(20000);
    expect(combos.every(isValidCombo)).toBe(true);
  });

  it("invariants de l'écriture recommandée", () => {
    const failures: string[] = [];
    const check = (ok: boolean, what: string, ctx: string) => {
      if (!ok && failures.length < 20) failures.push(`${ctx} : ${what}`);
    };
    for (const c of combos) {
      const lit = literalSyms(c);
      const a = analyze(c);
      const recd = a.recommended;
      const ctx = c.join(",");
      // Durée totale = 4 temps, symboles contigus.
      check(totalDur(lit) === MEASURE, "durée littérale", ctx);
      check(totalDur(recd) === MEASURE, "durée recommandée", ctx);
      let t = 0;
      for (const s of recd) {
        check(s.start === t, "symboles contigus", ctx);
        t += s.dur;
      }
      // Mêmes attaques et mêmes durées.
      check(JSON.stringify(normalize(recd)) === JSON.stringify(normalize(lit)), "mêmes attaques et durées", ctx);
      // Idempotence.
      check(JSON.stringify(simplify(recd)) === JSON.stringify(recd), "idempotence", ctx);
      // Jamais plus de symboles, sauf la blanche pointée du temps 2 qui doit être liée.
      const dottedOn2 = lit.some((s) => !s.rest && s.dur === 72 && s.start === 24);
      check(recd.length <= lit.length + (dottedOn2 ? 1 : 0), "pas plus de symboles", ctx);
      // Aucune demi-pause sur les temps 2-3, aucun silence pointé.
      check(!recd.some((s) => s.rest && s.dur === 48 && s.start === 24), "demi-pause sur 2-3", ctx);
      check(!recd.some((s) => s.rest && ![96, 48, 24, 12, 8, 6, 3].includes(s.dur)), "silence pointé", ctx);
      // Aucune liaison orpheline : une liaison part d'une note vers une note qui la suit directement.
      for (const syms of [lit, recd]) {
        syms.forEach((s, i) => {
          if (!s.tie) return;
          check(!s.rest, "liaison depuis un silence", ctx);
          const nx = syms[i + 1];
          check(!!nx && !nx.rest && nx.start === s.start + s.dur, "liaison orpheline", ctx);
        });
      }
      // Aucune blanche ni demi-pause à cheval sur le milieu, sauf la syncope attaquée sur le temps 2.
      recd.forEach((s, i) => {
        const crosses = s.start < 48 && s.start + s.dur > 48 && s.dur < MEASURE;
        if (!crosses) return;
        const syncope = !s.rest && s.start === 24 && s.dur === 48 && !(i > 0 && recd[i - 1].tie);
        const dottedHalf = !s.rest && s.start === 0 && s.dur === 72;
        check(syncope || dottedHalf, "figure à cheval sur le milieu", ctx);
      });
      // La forme « métronome » garde les mêmes attaques.
      if (a.metronome) {
        const onsets = (xs: Sym[]) => normalize(xs).filter((e) => !e.rest).map((e) => e.start);
        check(onsets(a.metronome.syms).join() === onsets(lit).join(), "attaques au métronome", ctx);
      }
      // « Déjà la plus simple » cohérent avec la comparaison des écritures.
      const same = JSON.stringify(recd) === JSON.stringify(lit) && JSON.stringify(a.recommendedBeams) === JSON.stringify(a.literalBeams);
      check((a.explanations.length === 0) === same, "explications cohérentes", ctx);
    }
    expect(failures).toEqual([]);
  });
});

// Vérification de l'interface dans Chromium headless, sans oreilles.
// Lancer après « npm run build » et « npx vite preview --port 4173 » :
//   node tests/browser/ui.mjs [url] [dossier-captures]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";

const { chromium, devices } = createRequire(import.meta.url)("playwright");
const URL_ = process.argv[2] ?? "http://localhost:4173/";
const SHOTS = process.argv[3] ?? "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "OK  " : "ÉCHEC"} ${msg}`);
  if (!cond) failures++;
};
const shot = async (page, name, full = false) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full });
};

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });

/** Ouvre l'app dans un contexte propre. */
async function open(opts = {}) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !/fonts\.g/.test(m.text()) && errors.push(m.text()));
  await page.goto(URL_ + "?test");
  await page.waitForSelector(".staff svg");
  await page.waitForTimeout(400);
  return { ctx, page, errors };
}

const setCombo = (page, combo) =>
  page.evaluate((c) => window.__mig.setPrefs((p) => ({ ...p, combo: c })), combo);
const rects = (page, sels) =>
  page.evaluate(
    (ss) =>
      ss.map((s) => {
        const r = document.querySelector(s)?.getBoundingClientRect();
        return r ? [s, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)].join(" ") : s + " absent";
      }),
    sels,
  );
const BLOCKS = [".lock", ".lock-well", ".lock-msg", ".transport", ".play-btn", ".tempo", ".transport-pills", ".score-card.recommended", ".score-card.literal", ".explain", ".aside-notes", ".settings"];

// ---------------------------------------------------------------- Mise en page mobile
for (const [w, h] of [
  [412, 780],
  [375, 780],
]) {
  const { ctx, page, errors } = await open({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await setCombo(page, ["noire", "2c", "noire", "2c"]);
  await page.waitForTimeout(300);
  await shot(page, `mobile-${w}`);
  await shot(page, `mobile-${w}-page`, true);
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  ok(m.sw <= m.iw, `${w} px : pas de défilement horizontal (scrollWidth ${m.sw} ≤ ${m.iw})`);
  // Premier écran : molettes, lecture, tempo et portée recommandée visibles sans défiler.
  const fold = await page.evaluate(() =>
    [".lock-well", ".play-btn", ".tempo", ".score-card.recommended .staff"].map((s) => {
      const r = document.querySelector(s).getBoundingClientRect();
      return [s, Math.round(r.bottom)];
    }),
  );
  for (const [s, bottom] of fold) ok(bottom <= h, `${w} px : ${s} dans le premier écran (bas à ${bottom} px ≤ ${h})`);
  // Cibles tactiles.
  const small = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll("button, [role=slider], [role=spinbutton]")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      if (r.width < 44 || r.height < 44) out.push(`${el.className || el.getAttribute("role")} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return out;
  });
  ok(small.length === 0, `${w} px : toutes les cibles tactiles ≥ 44 px ${small.length ? "(" + small.join(", ") + ")" : ""}`);
  // Les 4 molettes tiennent dans la largeur.
  const wheels = await page.evaluate(() => [...document.querySelectorAll(".drum-window")].map((d) => Math.round(d.getBoundingClientRect().right)));
  ok(wheels.length === 4 && Math.max(...wheels) <= w, `${w} px : 4 molettes visibles (bord droit ${Math.max(...wheels)} px)`);
  ok(errors.length === 0, `${w} px : aucune erreur JavaScript ${errors.join(" | ")}`);

  if (w === 412) {
    // -------- Geste tactile simulé sur une molette : la molette tourne, la page ne défile pas.
    const cdp = await ctx.newCDPSession(page);
    const touch = async (x, y0, y1) => {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
      const steps = 12;
      for (let i = 1; i <= steps; i++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / steps }] });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(400);
    };
    const drum = await page.evaluate(() => {
      const r = document.querySelectorAll(".drum-window")[1].getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const before = await page.evaluate(() => ({ y: scrollY, v: window.__mig ? JSON.parse(localStorage.getItem("makeitgroove.prefs.v1")).combo[1] : null }));
    await touch(drum.x, drum.y + 40, drum.y - 60); // vers le haut : faces suivantes
    const after = await page.evaluate(() => ({ y: scrollY, v: JSON.parse(localStorage.getItem("makeitgroove.prefs.v1")).combo[1] }));
    ok(after.y === before.y, `geste vertical sur une molette : la page ne défile pas (scrollY ${before.y} → ${after.y})`);
    ok(after.v !== before.v, `geste vertical sur une molette : la molette tourne (${before.v} → ${after.v})`);
    await touch(drum.x, drum.y - 40, drum.y + 60); // vers le bas : retour
    const back = await page.evaluate(() => JSON.parse(localStorage.getItem("makeitgroove.prefs.v1")).combo[1]);
    ok(back !== after.v, `geste inverse : la molette revient (${after.v} → ${back})`);
    // Hors des molettes (texte d'aide, sous le cadenas) : la page défile.
    const free = await page.evaluate(() => {
      const r = document.querySelector(".lock-msg").getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await touch(free.x, free.y + 150, free.y - 150);
    const scrolled = await page.evaluate(() => scrollY);
    ok(scrolled > 50, `geste vertical hors des molettes : la page défile (scrollY ${scrolled})`);
    await page.evaluate(() => scrollTo(0, 0));
    // Marge libre : bande à gauche et à droite du cadenas, et zones entre blocs.
    const margin = await page.evaluate(() => {
      const r = document.querySelector(".lock-well").getBoundingClientRect();
      return Math.round(r.left);
    });
    ok(margin >= 24, `marge libre de ${margin} px à gauche du cadenas pour faire défiler la page`);
  }
  await ctx.close();
}

// ---------------------------------------------------------------- Ordinateur
{
  const { ctx, page, errors } = await open({ viewport: { width: 1440, height: 900 } });
  await setCombo(page, ["noire", "noire", "tenu", "noire"]);
  await page.waitForTimeout(300);
  await shot(page, "desktop-1440");
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  ok(m.sw <= m.iw, `1440 px : pas de défilement horizontal`);
  const side = await page.evaluate(() => {
    const a = document.querySelector(".score-card.literal").getBoundingClientRect();
    const b = document.querySelector(".score-card.recommended").getBoundingClientRect();
    return Math.abs(a.top - b.top) < 2 && a.left < b.left;
  });
  ok(side, "ordinateur : « Votre combinaison » et « Écriture recommandée » côte à côte");

  // -------- Rien ne bouge quand un état change.
  const r0 = await rects(page, BLOCKS);
  await setCombo(page, ["soupir", "soupir", "soupir", "soupir"]);
  await page.waitForTimeout(250);
  const r1 = await rects(page, BLOCKS);
  ok(JSON.stringify(r0) === JSON.stringify(r1), "changer de combinaison (explications courtes → longues) ne déplace aucun bloc");
  await setCombo(page, ["c-ds", "2c", "2c", "noire"]);
  await page.waitForTimeout(250);
  const r1b = await rects(page, BLOCKS);
  ok(JSON.stringify(r0) === JSON.stringify(r1b), "note « même rendu au métronome » affichée sans rien déplacer");
  await page.click(".play-btn");
  await page.waitForTimeout(1200);
  const r2 = await rects(page, BLOCKS);
  ok(JSON.stringify(r0) === JSON.stringify(r2), "Lecture → Pause : aucun bloc ne bouge");
  for (const label of ["Décompte", "Accent temps 1", "Métronome"]) await page.getByRole("button", { name: label, exact: true }).click();
  const r3 = await rects(page, BLOCKS);
  ok(JSON.stringify(r0) === JSON.stringify(r3), "activer / désactiver les options : aucun bloc ne bouge");
  await page.click(".play-btn");
  await page.waitForTimeout(200);
  const r4 = await rects(page, BLOCKS);
  ok(JSON.stringify(r0) === JSON.stringify(r4), "Pause → Lecture : aucun bloc ne bouge");
  if (JSON.stringify(r0) !== JSON.stringify(r4)) console.log(r0, r4);
  for (const label of ["Décompte", "Accent temps 1", "Métronome"]) await page.getByRole("button", { name: label, exact: true }).click();

  // -------- « Clic seul » dans le header, équilibre clic / rythme.
  const rc = await rects(page, BLOCKS);
  const clickOnly = page.locator("header").getByRole("button", { name: /Clic seul/ });
  ok((await page.locator("header button").count()) === 1, "le header n'a qu'un bouton : « Clic seul »");
  await clickOnly.click();
  await page.waitForTimeout(150);
  const co = await page.evaluate(() => ({
    pressed: document.querySelector("header button").getAttribute("aria-pressed"),
    grey: document.querySelector(".lock-well").classList.contains("muted"),
    metro: document.querySelector(".transport-pills button:last-child").disabled,
    muted: window.__mig.player.s.rhythmMuted,
  }));
  ok(
    co.pressed === "true" && co.grey && co.metro && co.muted === true,
    `« Clic seul » : figures coupées, molettes grisées, « Métronome » forcé (${JSON.stringify(co)})`,
  );
  ok(JSON.stringify(rc) === JSON.stringify(await rects(page, BLOCKS)), "« Clic seul » ne déplace aucun bloc");
  await shot(page, "clic-seul");
  await clickOnly.click();
  await page.waitForTimeout(100);
  ok((await page.locator(".lock-well.muted").count()) === 0, "« Clic seul » désactivé : molettes de nouveau en couleur");
  const rb = await rects(page, BLOCKS);
  const fader = page.getByRole("slider", { name: /Équilibre entre le clic/ });
  await fader.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(150);
  const bal = await page.evaluate(() => JSON.parse(localStorage.getItem("makeitgroove.prefs.v1")).balance);
  const label = await page.locator(".setting", { hasText: "Équilibre clic" }).locator(".setting-val").textContent();
  ok(Math.abs(bal - 0.7) < 1e-6 && /Clic\s+30 % · Rythme\s+70 %/.test(label), `fader : 0,5 → ${bal}, « ${label.trim()} »`);
  ok(JSON.stringify(rb) === JSON.stringify(await rects(page, BLOCKS)), "bouger le fader ne déplace aucun bloc");
  await page.getByRole("button", { name: "Centrer" }).click();

  // -------- Clavier : ↑ ↓ sur la molette qui a le focus, ← → pour changer de molette.
  await setCombo(page, ["noire", "noire", "noire", "noire"]);
  await page.waitForTimeout(200);
  await page.locator(".drum-window").nth(0).focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(250);
  let combo = await page.evaluate(() => JSON.parse(localStorage.getItem("makeitgroove.prefs.v1")).combo);
  ok(combo[0] === "soupir" && combo[1] === "2c", `clavier : ↓ sur la molette 1, → puis ↓↓ sur la molette 2 (${combo.join(", ")})`);
  const focusRing = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  ok(focusRing === "solid", `focus clavier visible sur la molette (outline ${focusRing})`);
  await shot(page, "desktop-focus");

  // -------- Molette de la souris.
  const box = await page.locator(".drum-window").nth(2).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const sy = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(250);
  combo = await page.evaluate(() => JSON.parse(localStorage.getItem("makeitgroove.prefs.v1")).combo);
  ok(combo[2] === "soupir" && (await page.evaluate(() => scrollY)) === sy, `molette de souris : la molette 3 tourne, la page ne défile pas (${combo[2]})`);

  // -------- Glisser à la souris.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 170, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  combo = await page.evaluate(() => JSON.parse(localStorage.getItem("makeitgroove.prefs.v1")).combo);
  ok(combo[2] !== "soupir", `glisser à la souris : la molette 3 tourne de plusieurs crans (${combo[2]})`);

  // -------- Figures longues et verrouillage.
  await setCombo(page, ["noire", "2c", "cp-d", "sextolet"]);
  await page.waitForTimeout(200);
  await page.locator(".drum-window").nth(0).focus();
  await page.keyboard.press("ArrowUp"); // noire → blanche pointée (face précédente, plus de ronde)
  await page.waitForTimeout(250);
  combo = await page.evaluate(() => JSON.parse(localStorage.getItem("makeitgroove.prefs.v1")).combo);
  ok(
    combo.join() === "blanche-pointee,tenu,tenu,sextolet",
    `blanche pointée sur la molette 1 : les 2 suivantes sur « Tenu », la 4 intacte (${combo.join(", ")})`,
  );
  const locked = await page.locator(".wheel.locked").count();
  ok(locked === 2, `2 molettes verrouillées avec l'icône de chaîne (${await page.locator(".drum-chain").count()} icônes)`);
  await page.locator(".drum-window").nth(2).click({ force: true });
  const msg = await page.textContent(".lock-msg");
  ok(/verrouillée/.test(msg) && /molette 1/.test(msg), `toucher une molette verrouillée explique pourquoi : « ${msg} »`);
  await shot(page, "desktop-blanche-pointee");
  await page.locator(".drum-window").nth(0).focus();
  await page.keyboard.press("ArrowDown"); // retour sur « Noire »
  await page.waitForTimeout(250);
  combo = await page.evaluate(() => JSON.parse(localStorage.getItem("makeitgroove.prefs.v1")).combo);
  ok(combo.join() === "noire,2c,cp-d,sextolet", `molette 1 repassée sur « Noire » : les temps 2 et 3 retrouvent leurs figures (${combo.join(", ")})`);
  // Faces impossibles grisées : sur la molette 4, pas de blanche.
  const off = await page.evaluate(() => {
    const w = document.querySelectorAll(".wheel")[3];
    return [...w.querySelectorAll(".face.off .face-name")].map((n) => n.textContent);
  });
  ok(off.includes("Blanche") && off.includes("Blanche pointée") && !off.includes("Ronde"), `molette 4 : blanche et blanche pointée indisponibles (${off.join(", ")})`);

  // -------- Brouiller.
  await page.getByRole("button", { name: "Brouiller" }).click();
  await page.waitForTimeout(1500);
  combo = await page.evaluate(() => JSON.parse(localStorage.getItem("makeitgroove.prefs.v1")).combo);
  ok(combo.join() !== "noire,2c,cp-d,sextolet", `Brouiller tire une nouvelle combinaison (${combo.join(", ")})`);

  // -------- Carrousel de sons.
  const name0 = await page.textContent(".carousel-item.on");
  await page.getByRole("button", { name: "Son suivant" }).click();
  await page.waitForTimeout(300);
  const name1 = await page.textContent(".carousel-item.on");
  ok(name0 !== name1, `carrousel : ▶ passe de « ${name0} » à « ${name1} »`);
  await page.getByRole("button", { name: "Son précédent" }).click();
  ok(errors.length === 0, `ordinateur : aucune erreur JavaScript ${errors.join(" | ")}`);
  await ctx.close();
}

// ---------------------------------------------------------------- Cas de test de la théorie, affichés
{
  const { ctx, page } = await open({ viewport: { width: 1280, height: 900 } });
  const cases = [
    ["4 soupirs → pause", ["soupir", "soupir", "soupir", "soupir"], /pause/],
    ["soupir+soupir+noire+noire → demi-pause", ["soupir", "soupir", "noire", "noire"], /demi-pause/],
    ["noire+soupir+soupir+noire → inchangé", ["noire", "soupir", "soupir", "noire"], /déjà l'écriture la plus simple/],
    ["noire+tenu×3 → ronde", ["noire", "tenu", "tenu", "tenu"], /ronde/],
    ["noire+tenu+noire+noire → blanche", ["noire", "tenu", "noire", "noire"], /blanche/],
    ["noire+noire+tenu+noire → syncope", ["noire", "noire", "tenu", "noire"], /syncope/],
    ["2 demi-soupirs → soupir", ["noire", "2ds", "noire", "noire"], /soupir/],
    ["croche+demi-soupir → même rendu", ["c-ds", "noire", "noire", "noire"], /déjà l'écriture la plus simple/],
    ["triolet inchangé", ["triolet", "noire", "triolet", "noire"], /déjà l'écriture la plus simple/],
    ["2 croches + 2 croches → ligature", ["2c", "2c", "noire", "noire"], /ligature/],
  ];
  for (const [i, [label, combo, re]] of cases.entries()) {
    await setCombo(page, combo);
    await page.waitForTimeout(250);
    const explain = await page.textContent(".explain");
    const aside = await page.textContent(".aside-notes");
    const notes = await page.locator(".score-card.recommended .vf-stavenote").count();
    let extra = true;
    if (label.includes("même rendu")) extra = /Même rendu au métronome/.test(aside);
    if (label.includes("inchangé") && combo[1] === "soupir") extra = /Pas de demi-pause/.test(aside);
    ok(re.test(explain) && extra, `affiché : ${label} (${notes} symboles) — « ${explain.trim().slice(0, 90)} »`);
    if (SHOTS) await page.locator(".notation").screenshot({ path: `${SHOTS}/cas-${String(i + 1).padStart(2, "0")}.png` });
  }
  await ctx.close();
}

// ---------------------------------------------------------------- Lecture : 60 puis 180 BPM, changement en direct
{
  const { ctx, page, errors } = await open({ viewport: { width: 1280, height: 900 } });
  await page.evaluate(() => window.__mig.setPrefs((p) => ({ ...p, bpm: 60, countIn: false, combo: ["2c", "noire", "triolet", "cp-d"] })));
  await page.waitForTimeout(200);
  await page.click(".play-btn");
  // Éclairage : molette et note en cours.
  await page.waitForTimeout(1300);
  const lit = await page.evaluate(() => ({
    wheel: [...document.querySelectorAll(".wheel")].findIndex((w) => w.classList.contains("playing")),
    notes: document.querySelectorAll(".vf-stavenote.playing").length,
    state: window.__mig.player.audioContext.state,
  }));
  ok(lit.state === "running", `AudioContext créé dans le clic et en marche (${lit.state})`);
  ok(lit.wheel === 1, `à 60 BPM, après ~1,2 s : la molette 2 est éclairée (molette ${lit.wheel + 1})`);
  ok(lit.notes === 2, `une note éclairée sur chacune des deux portées (${lit.notes})`);
  await shot(page, "lecture-60");
  await page.waitForTimeout(3000);
  // Passe à 180 en pleine lecture, par le bouton + maintenu.
  await page.evaluate(() => window.__mig.setPrefs((p) => ({ ...p, bpm: 180 })));
  await page.waitForTimeout(2500);
  const log = await page.evaluate(() => window.__mig.player.log.slice());
  await page.click(".play-btn");
  const anchors = log.filter((e) => e.kind === "tempo");
  const pts = [];
  for (const e of log) if (e.kind !== "tempo" && (!pts.length || pts[pts.length - 1].tick !== e.tick)) pts.push(e);
  let bad = 0;
  let maxGap = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    let t = a.time;
    let tick = a.tick;
    let bpm = a.bpm;
    for (const an of anchors) {
      if (an.tick > a.tick && an.tick < b.tick) {
        t += ((an.tick - tick) * 60) / bpm / 24;
        tick = an.tick;
        bpm = an.bpm;
      } else if (an.tick >= a.tick && an.tick < b.tick) bpm = an.bpm;
    }
    t += ((b.tick - tick) * 60) / bpm / 24;
    if (Math.abs(t - b.time) > 1e-6) bad++;
    maxGap = Math.max(maxGap, b.time - a.time);
  }
  const at60 = pts.filter((p) => p.bpm === 60);
  const at180 = pts.filter((p) => p.bpm === 180);
  ok(anchors.length === 1 && at60.length >= 8 && at180.length >= 10, `journal : ${at60.length} positions à 60 BPM, ${at180.length} à 180 BPM`);
  ok(bad === 0, `lecture depuis l'interface : intervalles = 60/BPM/24 par tick, changement de tempo sans trou ni saut (${bad} écart)`);
  // Sans trou : jamais plus d'un temps entre deux sons (la noire du temps 2), quel que soit le tempo.
  ok(maxGap <= 1.0 + 1e-6, `plus grand écart entre deux sons : ${(maxGap * 1000).toFixed(0)} ms (≤ 1 temps à 60 BPM)`);
  ok(errors.length === 0, `lecture : aucune erreur JavaScript ${errors.join(" | ")}`);
  await ctx.close();
}

// ---------------------------------------------------------------- Test de synchro image / son par taps
{
  const { ctx, page, errors } = await open({ viewport: { width: 412, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await page.getByRole("button", { name: "Tester", exact: true }).click();
  await shot(page, "synchro-intro");
  // Taps simulés 450 ms après chaque clic (heure du moteur audio), à 100 BPM : au bord de l'ancienne fenêtre fixe,
  // là où les taps basculaient d'un clic à l'autre (v1.3.0). On note aussi l'heure de chaque clic et de chaque flash.
  const DELAY = 450;
  await page.evaluate((delay) => {
    const p = window.__mig.player;
    const orig = p.startCalibration.bind(p);
    window.__clicks = new Map();
    window.__flashes = [];
    p.startCalibration = (bpm, cb, flash) =>
      orig(
        bpm,
        (n, t) => {
          cb(n, t);
          window.__clicks.set(n, t);
          if (!window.__stopTaps)
            setTimeout(
              () => window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " " })),
              Math.max(0, t + delay - performance.now()),
            );
        },
        (n) => {
          window.__flashes.push({ n, at: performance.now() });
          flash(n);
        },
      );
  }, DELAY);
  await page.getByRole("button", { name: "Démarrer" }).click();
  await page.waitForTimeout(2500);
  await shot(page, "synchro-taps");
  await page.waitForSelector(".sync-dots", { timeout: 30000 });
  await page.evaluate(() => (window.__stopTaps = true));
  const body = await page.textContent(".test-body");
  const measured = Number(/Retard du son mesuré : (-?\d+)/.exec(body)[1]);
  const auto = await page.evaluate(() => Math.round(window.__mig.player.outputLatency * 1000));
  ok(Math.abs(measured - DELAY) <= 15, `100 BPM : retard mesuré par taps ${measured} ms pour ${DELAY} ms simulés`);
  const trialOf = async () => Number((await page.textContent(".sync-adjust .meta-num")).replace("−", "-").replace(/[^0-9-]/g, ""));
  const t0 = await trialOf();
  ok(t0 <= measured - auto && t0 >= measured - auto - 60, `vérification à l'œil : départ ${t0} ms (mesuré − latence annoncée − ~2 images)`);
  await page.getByRole("button", { name: "Image plus tard" }).click();
  const t1 = await trialOf();
  ok(t1 === t0 + 10, `« Image plus tard » : ${t0} → ${t1} ms`);
  // Les flashs tombent à l'heure du clic + latence annoncée + réglage essayé (à une image près).
  await page.evaluate(() => (window.__flashes.length = 0));
  await page.waitForTimeout(2600);
  await shot(page, "synchro-resultat");
  // Le premier flash peut encore porter l'ancien réglage (déjà planifié dans la fenêtre d'anticipation).
  const lags = await page.evaluate(() => window.__flashes.slice(1).map((f) => f.at - window.__clicks.get(f.n)));
  const want = Math.max(0, t1 + auto); // réglage négatif : c'est le son qu'on retarde
  const offBy = lags.map((l) => l - want);
  ok(
    lags.length >= 3 && offBy.every((d) => d >= -2 && d <= 40),
    `flashs : ${lags.length}, décalés de ${lags.map((l) => Math.round(l)).join(", ")} ms pour ${want} ms voulus (une image de marge)`,
  );
  ok((await page.locator(".sync-dot.on").count()) === 1, "un seul point allumé à la fois");
  const applyLabel = await page.getByRole("button", { name: /^Appliquer/ }).textContent();
  await page.getByRole("button", { name: /^Appliquer/ }).click();
  await page.waitForTimeout(200);
  const av = await page.evaluate(() => JSON.parse(localStorage.getItem("makeitgroove.prefs.v1")).avOffsetMs);
  ok(av === t1 && applyLabel.includes(String(av)), `réglage appliqué : ${av} ms (celui vérifié à l'œil)`);
  ok((await page.locator(".test-screen").count()) === 0, "l'écran de test se ferme après « Appliquer »");
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  ok(m.sw <= m.iw && errors.length === 0, `synchro : pas de défilement horizontal, aucune erreur ${errors.join(" | ")}`);
  await ctx.close();
}

// ---------------------------------------------------------------- prefers-reduced-motion
{
  const { ctx, page } = await open({ viewport: { width: 412, height: 780 }, reducedMotion: "reduce" });
  await page.locator(".drum-window").nth(0).focus();
  await page.keyboard.press("ArrowDown");
  const tr = await page.evaluate(() => getComputedStyle(document.querySelector(".drum")).transitionDuration);
  ok(/^0s/.test(tr), `prefers-reduced-motion : pas d'animation de rotation (transition ${tr})`);
  await ctx.close();
}

await browser.close();
if (failures) {
  console.log(`${failures} échec(s)`);
  process.exit(1);
}
console.log("Tout est bon.");

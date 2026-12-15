// Vérification sans oreilles du son et du séquenceur, dans Chromium headless.
// - chaque son rendu en OfflineAudioContext : pas silencieux, pas saturé, décroissant, attaque à l'heure
//   (≤ 4 ms : les échantillons réels sont calés sur leur attaque) ;
// - séquenceur : intervalles = 60 / BPM / 24 par tick à 60 puis 180 BPM, et changement de
//   tempo en pleine lecture sans trou ni saut.
// Lancer : node tests/browser/audio.mjs
import { build } from "esbuild";
import { createRequire } from "node:module";
// Playwright est installé globalement dans la session (pas en dépendance du projet).
const { chromium } = createRequire(import.meta.url)("playwright");
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("./audio_entry.ts", import.meta.url));
const bundle = await build({ entryPoints: [entry], bundle: true, write: false, format: "iife", target: "es2020" });
const code = bundle.outputFiles[0].text;

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.setContent("<html><body></body></html>");
await page.addScriptTag({ content: code });
let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? "OK  " : "ÉCHEC"} ${msg}`);
  if (!cond) failures++;
};

// ---- Sons ----
const sounds = await page.evaluate(async () => {
  const { SOUNDS, playSound, playTick, playDetent } = window.__audio;
  const render = async (fn) => {
    const ctx = new OfflineAudioContext(1, 44100 * 0.6, 44100);
    fn(ctx);
    const buf = await ctx.startRendering();
    const d = buf.getChannelData(0);
    let peak = 0;
    for (const x of d) peak = Math.max(peak, Math.abs(x));
    const rms = (a, b) => {
      let s = 0;
      for (let i = a; i < b; i++) s += d[i] * d[i];
      return Math.sqrt(s / (b - a));
    };
    const n = d.length;
    // Attaque : premier échantillon à 10 % de la crête (le son doit tomber sur l'heure planifiée).
    let onset = 0;
    while (onset < n && Math.abs(d[onset]) < 0.1 * peak) onset++;
    // Énergie sur les 50 premières ms et sur la fin du rendu.
    return { peak, onset: (onset / 44100) * 1000, early: rms(0, 2205), late: rms(n - 4410, n), total: rms(0, n) };
  };
  const out = {};
  for (const s of SOUNDS) {
    out[s.name] = await render((c) => playSound(c, c.destination, s.id, 0, 1, false));
    out[s.name + " (accent)"] = await render((c) => playSound(c, c.destination, s.id, 0, 1, true));
  }
  out["Clic de fond"] = await render((c) => playTick(c, c.destination, 0, 1, true));
  out["Cran de molette"] = await render((c) => playDetent(c, c.destination, 0));
  return out;
});
for (const [name, r] of Object.entries(sounds)) {
  ok(
    r.peak > 0.02 && r.peak <= 1 && r.late < r.early / 20 && r.onset <= 4,
    `${name} : crête ${r.peak.toFixed(3)}, attaque ${r.onset.toFixed(1)} ms, RMS début ${r.early.toFixed(4)}, fin ${r.late.toExponential(1)}`,
  );
}

// ---- Séquenceur ----
const seq = await page.evaluate(async () => {
  const { GroovePlayer } = window.__audio;
  const p = new GroovePlayer({ bpm: 60, sound: "caisse-reelle", accent: true, backingClick: true, countIn: true, balance: 0.5, avOffsetMs: 0 });
  p.log = [];
  // 2 croches, noire, croche pointée + double, triolet : attaques variées.
  p.setPattern({ attacks: [0, 12, 24, 48, 66, 72, 80, 88], marks: [] });
  p.start();
  const ctx = p.audioContext;
  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  await wait(6.2); // décompte (4 s) + un peu plus d'une mesure à 60
  const t60 = p.log.slice();
  p.update({ bpm: 180 });
  const changeAt = ctx.currentTime;
  await wait(3);
  const all = p.log.slice();
  p.stop();
  return { t60, all, changeAt, state: ctx.state };
});
ok(seq.state === "running", `AudioContext en marche (${seq.state})`);

// « Clic seul » : métronome de fond éteint dans les réglages, figures coupées → seulement les clics des temps.
const solo = await page.evaluate(async () => {
  const { GroovePlayer } = window.__audio;
  const p = new GroovePlayer({ bpm: 240, sound: "caisse-reelle", accent: true, backingClick: false, countIn: false, balance: 0.5, avOffsetMs: 0, rhythmMuted: true });
  p.log = [];
  p.setPattern({ attacks: [0, 12, 24, 48, 66, 72, 80, 88], marks: [] });
  p.start();
  await new Promise((r) => setTimeout(r, 1300));
  const log = p.log.slice();
  p.update({ rhythmMuted: false });
  await new Promise((r) => setTimeout(r, 1200));
  const after = p.log.slice(log.length);
  p.stop();
  return { log, after };
});
ok(
  solo.log.length >= 4 && solo.log.every((e) => e.kind === "click" && e.tick % 24 === 0),
  `« Clic seul » : ${solo.log.length} sons, tous des clics sur les temps, aucune figure`,
);
ok(solo.after.some((e) => e.kind === "hit"), "« Clic seul » coupé en pleine lecture : les figures reviennent");
const near = (a, b) => Math.abs(a - b) < 1e-6;
// Horloge musicale attendue, par morceaux : chaque entrée « tempo » est un point d'ancrage (heure, tick, nouveau BPM).
const checkIntervals = (log, label) => {
  const anchors = log.filter((e) => e.kind === "tempo");
  const sounds = log.filter((e) => e.kind !== "tempo");
  const pts = [];
  for (const e of sounds) if (!pts.length || pts[pts.length - 1].tick !== e.tick) pts.push(e);
  let bad = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (b.tick <= a.tick) bad++;
    // Heure attendue de b : depuis a au tempo de a, en passant par les ancrages intermédiaires.
    let t = a.time;
    let tick = a.tick;
    let bpm = a.bpm;
    for (const an of anchors) {
      if (an.tick > a.tick && an.tick < b.tick) {
        t += ((an.tick - tick) * 60) / bpm / 24;
        tick = an.tick;
        bpm = an.bpm;
      } else if (an.tick >= a.tick && an.tick < b.tick) {
        bpm = an.bpm;
      }
    }
    t += ((b.tick - tick) * 60) / bpm / 24;
    if (!near(t, b.time)) bad++;
  }
  ok(bad === 0 && pts.length > 5, `${label} : ${pts.length} positions, ${bad} intervalle(s) faux`);
  return pts;
};
const p60 = checkIntervals(seq.t60, "60 BPM, intervalle = 60/60/24 = 41,667 ms par tick");
const count = seq.t60.filter((e) => e.kind === "count");
ok(count.length === 4 && count.every((e, i) => e.tick === -96 + 24 * i), "décompte : 4 clics avant la mesure");
const sameTick = seq.t60.filter((e) => e.tick >= 0 && e.tick % 24 === 0);
ok(sameTick.some((e) => e.kind === "click"), "métronome de fond : clics sur les temps");
const after = seq.all.filter((e) => e.bpm === 180 && e.kind !== "tempo");
const pts180 = checkIntervals(after, "180 BPM, intervalle = 60/180/24 = 13,889 ms par tick");
// Changement de tempo : la suite complète (60 puis 180) n'a ni trou ni saut ni doublon.
const pAll = checkIntervals(seq.all, "Changement 60 → 180 en pleine lecture");
const ticks = pAll.map((e) => e.tick);
ok(new Set(ticks).size === ticks.length, "aucun tick planifié deux fois");
const anchor = seq.all.find((e) => e.kind === "tempo");
ok(!!anchor && anchor.time >= seq.changeAt - 0.02 && anchor.time <= seq.changeAt + 0.13, `ré-ancrage au moment du changement (${anchor && anchor.time.toFixed(3)} s pour un changement à ${seq.changeAt.toFixed(3)} s)`);
// Toutes les attaques attendues sont présentes, mesure après mesure.
const hits = seq.all.filter((e) => e.kind === "hit").map((e) => e.tick);
const lastMeasure = Math.floor(hits[hits.length - 1] / 96);
let missing = 0;
for (let m = 0; m < lastMeasure; m++) for (const a of [0, 12, 24, 48, 66, 72, 80, 88]) if (!hits.includes(m * 96 + a)) missing++;
ok(missing === 0, `aucune attaque manquante sur ${lastMeasure} mesure(s) complètes`);
console.log(`(dernier son à 60 BPM : tick ${p60[p60.length - 1].tick} ; premier à 180 : tick ${pts180[0]?.tick})`);
await browser.close();
if (failures) {
  console.log(`${failures} échec(s)`);
  process.exit(1);
}
console.log("Tout est bon.");

# Make it groove MF

Cadenas rythmique : une mesure à 4/4 représentée par 4 molettes, comme celles d'un cadenas à code. Chaque molette est un temps ; on la fait tourner pour choisir la figure rythmique de ce temps. L'app écrit la mesure sur une portée de percussion, montre **l'écriture recommandée** (et explique pourquoi), puis la joue en boucle au tempo et avec le son choisis.

Petite sœur de [Holy Pitch!](https://github.com/jahnitoo/octavia) : même outillage, même thème, même déploiement.

En ligne : https://jahnitoo.github.io/make-it-groove-mf/

## Lancer

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # théorie (dont les 120 374 combinaisons) et tap tempo
npm run build    # dist/index.html, un seul fichier autonome
```

Vérifications dans Chromium headless (Playwright installé à part) :

```bash
npm run test:audio                     # sons rendus hors ligne, journal du séquenceur
npx vite preview --port 4173 &         # après npm run build
npm run test:ui                        # mise en page, gestes tactiles, lecture, cas de test
```

Ne pas ouvrir le HTML en `file://` : l'app doit être servie (GitHub Pages en production, via `.github/workflows/pages.yml`, qui lance `npm test` avant le build).

## Structure

```
src/
  theory/         moteur d'écriture (fonctions pures, sans interface)
    model.ts        1 temps = 24 ticks, les 22 faces des molettes
    combination.ts  validité, verrouillage des figures longues, écriture littérale, normalisation
    engrave.ts      écriture recommandée, ligatures, explications, « même rendu au métronome »
  audio/
    sounds.ts       7 sons réels (échantillons) et 7 sons synthétisés en Web Audio
    samples.ts      échantillons embarqués (généré par scripts/make-samples.py)
    groove.ts       séquenceur à anticipation, décompte, accent, métronome de fond, équilibre clic / rythme
  notation/vex.ts   dessin VexFlow 4.2.5 (portée à une ligne, couleurs claires)
  components/       Wheel (molette 3D), Staff, Tempo, SoundCarousel, SafeSlider, Icons
  lib/              prefs (localStorage « makeitgroove. »), tapTempo, tapSync (test de synchro), wakeLock
tests/
  theory.test.ts, tapTempo.test.ts, tapSync.test.ts, mix.test.ts   vitest
  browser/audio.mjs, browser/ui.mjs  Playwright
```

## Sons

Les sons réels (caisse claire, rimshot, coup de cercle, charleston, grosse caisse, cloche, claves) viennent de
[Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums), sous licence CC0 1.0. Ils sont calés sur
leur attaque, raccourcis et embarqués dans le bundle (mono, 22 050 Hz, mu-law 8 bits) : aucun fichier à charger.
Pour les régénérer : `python3 scripts/make-samples.py <clone de virtuosity_drums>` (ffmpeg et numpy requis).

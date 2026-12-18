# Make it groove MF : notes pour Claude

Interface 100 % en français, au vouvoiement. Le nom « Make it groove MF » s'écrit tel quel.
Ne jamais modifier le dépôt jahnitoo/octavia (Holy Pitch) : on y copie, on n'en dépend pas.

## Choix techniques
- Vite 5 + React 18 + TypeScript, vite-plugin-singlefile (un seul dist/index.html), base « ./ ».
  Version, date de build (heure de Paris) et commit injectés par `define` dans vite.config.ts.
- Théorie dans src/theory/, fonctions pures testées avant toute interface. 1 temps = 24 ticks.
  Deux niveaux : « écriture recommandée » (durées strictement identiques) et « même rendu au
  métronome » (seules les attaques comptent), toujours distingués dans l'interface.
- Règles de 4/4 : pause pour une mesure muette ; demi-pause sur 1-2 ou 3-4, jamais 2-3 ;
  blanche / blanche pointée (temps 1) / ronde ; syncope noire-blanche-noire acceptée sur le
  temps 2 ; sinon liaison au milieu de la mesure ; triolets jamais fusionnés au binaire ;
  ligature de 4 croches possible sur 1-2 ou 3-4.
- Croches swing : « Swing : noire + croche (triolet) » et « Triolet sans la note du milieu »
  (croche, demi-soupir de triolet, croche). La seconde n'est pas réécrite (durées différentes),
  mais elle a le même rendu au métronome que la première.
- Sextolet de doubles (6 × 4 ticks, chiffre 6, jamais fusionné au binaire) et « 2 triples croches
  + silence » (le silence s'écrit quart de soupir + demi-soupir, déjà dans la face).
- Exception assumée à « jamais plus de symboles » : une blanche pointée choisie sur la molette 2
  devient noire liée à blanche (2 symboles au lieu d'1), pour ne pas masquer le milieu de la mesure.
- Plus de face « Ronde » (v1.6.0) : en faisant défiler la molette 1, elle écrasait les 3 autres. Une
  note de 4 temps reste possible (blanche + tenu + tenu, écrite ronde). Une ronde enregistrée devient
  blanche + tenu + tenu.
- Une molette verrouillée par une figure longue garde de côté sa face (Hidden, état de l'App, non
  mémorisé) et la retrouve quand elle est libérée : passer sur une blanche pointée en faisant défiler
  ne casse rien. Si la face gardée n'est plus possible, ou après « Brouiller », « Noire » avec un message.
  Un « Tenu » devenu impossible repasse aussi sur « Noire ».
- VexFlow figé à 4.2.5 (entrée `vexflow/bravura` seulement). Le bundle fait ~965 ko (~350 ko gzip) :
  la police Bravura de VexFlow et les échantillons (~185 ko).
- Sons : 7 réels (Virtuosity Drums, CC0 ; scripts/make-samples.py, deux couches normal / accent, attaque
  calée à 0, mu-law 8 bits décodé de façon synchrone) puis 7 synthétisés, gardés. Défaut : caisse claire
  réelle ; les préférences d'avant la v1.4.0 passent du son synthétisé à son équivalent réel (soundSet 2).
- Pas de réglage de volume : le volume général reste à fond (on le règle avec le téléphone). Un fader
  « Équilibre clic / rythme » dont la somme fait toujours 100 % : tout à gauche le clic seul à 100 %,
  au centre 50 / 50, tout à droite le rythme seul à 100 % (mixGains dans src/audio/groove.ts).
  Le décompte reste à plein volume.
- Header : marque, version et « Clic seul » (le bouton haut-parleur, doublon de « Clic des crans », a été
  retiré en v1.3.0). « Clic seul » coupe les figures (rhythmMuted) : le clic joue seul à 100 % sur les temps,
  « Métronome » est forcé et grisé, les molettes sont grisées (toujours réglables). Non mémorisé.
- Molettes : 21 faces identiques sur les 4 molettes (comme un vrai cadenas) ; les faces
  impossibles sont grisées et sautées. `touch-action: none` sur le tambour seulement.

## Leçons de Holy Pitch et Tune That Drum (à respecter)
- Séquenceur à anticipation sur l'horloge AudioContext ; jamais de setTimeout pour jouer une
  note. L'affichage suit en requestAnimationFrame `audioContext.currentTime`.
- Changement de tempo : ré-ancrer l'horloge musicale (sur le dernier son planifié s'il est à
  venir, sinon sur l'instant présent) : ni trou ni saut. Le journal `player.log` (URL `?test`)
  sert à le vérifier.
- Créer l'AudioContext DIRECTEMENT dans le gestionnaire du clic, avant tout await, et resume().
- Image / son : retard total = outputLatency + baseLatency + réglage avOffsetMs. Positif : l'image
  attend le son ; négatif : c'est le son qu'on retarde. Le bouton « Tester » fait deux choses :
  1. taps sur le clic ENTENDU (sans repère visuel) : médiane tap − clic après 4 taps d'échauffement,
     fiable à ±25 ms sur 8 taps. Heure du tap = event.timeStamp. Chaque tap est compté par sa phase
     sur la grille des clics, autour du centre circulaire, dans [-100 ms, -100 ms + période) : plus de
     fenêtre fixe (à 100 BPM, un retard proche de 450 ms basculait d'un clic à l'autre, v1.3.0) ;
  2. vérification à l'œil : le métronome continue, 4 points s'allument par le même chemin que
     l'affichage de la lecture (rAF sur currentTime, même décalage). Départ : retard mesuré − latence
     annoncée − 2 images d'écran (les taps ne voient pas le temps d'affichage, d'où l'impression d'un
     son en avance en v1.3.0) ; « Image plus tôt / plus tard » par 10 ms ; on applique ce qu'on a vu.
- Jamais de livraison en fichier HTML à télécharger (file:// mal géré par Chrome et Opera).
- Curseurs : SafeSlider (intention horizontale). Pour les tambours verticaux, l'intention ne
  marche pas : on bloque le tambour seulement et on laisse des marges pour défiler.
- Rien ne bouge au changement d'état : largeurs fixes, chiffres tabulaires, hauteurs réservées,
  boutons grisés plutôt que masqués.
- github.io peut ne pas être joignable depuis la session : valider le déploiement par le run
  GitHub Actions (build ET deploy).
- Une version semver par livraison ; commits en français (ce qui change, comment c'est testé).

## Expérience partagée
Document commun à toutes mes applications : « XP pour création d'application digitale »,
https://claude.ai/artifact/SDq6oKBZjYrccqHAzviH3i (document Claude Docs : le lire et le modifier avec les
outils Claude Docs, read / update, jamais par un téléchargement web).
- Au début de chaque session : lire ce document en entier (en particulier son « Mode d'emploi ») avant de
  proposer quoi que ce soit.
- À la fin de chaque livraison, ou quand je dis « capitalise » : y ajouter ce qui a été appris, en suivant
  son Mode d'emploi :
  - ajouter sans rien effacer ni réécrire (une information devenue fausse se corrige par une ligne datée) ;
  - dans la bonne section (un piège va dans « Pièges rencontrés », avec problème, cause et solution) ;
  - chaque ajout préfixé par [Make it groove MF] ;
  - seulement ce qui servira à une autre app : décision, pattern réutilisable, piège avec cause et
    solution, chiffre mesuré. Pas de récit de session ;
  - mettre à jour la fiche de l'app dans « Portefeuille » (statut, version, adresse) ;
  - ajouter une ligne en haut du « Journal des contributions ».
- Relire le document juste avant d'écrire : une autre session a pu le modifier entre-temps.
- Aucun secret dans le document : ni mot de passe, ni clé d'API, ni jeton.
- Si les outils Claude Docs ne sont pas disponibles : donner le texte à ajouter, section par section, prêt
  à coller.

## Pistes non décidées (ne pas coder sans accord)
- Autres mesures (3/4, 6/8) ou plusieurs mesures enchaînées.
- Faire jouer à l'écoute la forme « même rendu au métronome », ou un son tenu (pour entendre la
  différence avec les silences).
- Mode exercice : l'app joue un rythme, on retrouve la combinaison.
- Partage d'une combinaison par lien.
- Réduire le poids du bundle (police VexFlow) ou dessiner les faces sans VexFlow.

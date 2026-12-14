"""Génère src/audio/samples.ts à partir de Virtuosity Drums (CC0, github.com/sfzinstruments/virtuosity_drums).

Usage : python3 scripts/make-samples.py <dossier du clone virtuosity_drums>
Chaque son : mono, 22 050 Hz, attaque calée à l'échantillon 0 (le son tombe pile sur l'heure planifiée),
coupé avec un fondu, deux couches (normal, accent) normalisées chacune, avec un gain de jeu qui égalise le volume perçu,
encodées en mu-law 8 bits (comme les boîtes à rythmes à échantillons des années 80), puis en base64.
Pas lancé par le build : le fichier généré est versionné.
"""
import base64, subprocess, sys
import numpy as np

SR = 22050
TARGET_RMS = 0.16
# La grosse caisse paraît plus faible que son RMS (graves, haut-parleurs de téléphone).
GAIN_FLOOR = {"grosse-reelle": 0.75}
ROOT = sys.argv[1]
SETS = {
    # id: (durée gardée en s, couche normale, couche accent)
    "caisse-reelle": (0.65, "Samples/mid/snare/mid_snare_center_vl24.flac", "Samples/mid/snare/mid_snare_center_vl34.flac"),
    "rimshot": (0.6, "Samples/mid/snare/mid_snare_rimshot_vl8.flac", "Samples/mid/snare/mid_snare_rimshot_vl12.flac"),
    "cercle": (0.35, "Samples/mid/snare/mid_snare_crossstick_vl11.flac", "Samples/mid/snare/mid_snare_crossstick_vl16.flac"),
    "charleston-reel": (0.3, "Samples/mid/hh/mid_hh_closed_vl3_rr1.flac", "Samples/mid/hh/mid_hh_closed_vl4_rr1.flac"),
    "grosse-reelle": (0.5, "Samples/mid/kick/mid_kick_snon_vl3_rr1.flac", "Samples/mid/kick/mid_kick_snon_vl4_rr1.flac"),
    "cloche-reelle": (0.45, "Samples/perc/mid/cowbell/Cowbell1_Normal_v2_rr1_Mid.wav", "Samples/perc/mid/cowbell/Cowbell1_Normal_v3_rr1_Mid.wav"),
    "claves": (0.3, "Samples/perc/mid/claves/Claves1_Hit_v2_rr1_Mid.wav", "Samples/perc/mid/claves/Claves1_Hit_v3_rr1_Mid.wav"),
}


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f"{ROOT}/{path}", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def trim(x, dur):
    # Début : premier échantillon au-dessus de 3 % de la crête, moins 1 ms de marge.
    peak = np.max(np.abs(x))
    start = max(0, int(np.argmax(np.abs(x) > 0.03 * peak)) - int(0.001 * SR))
    y = x[start:start + int(dur * SR)].copy()
    fade = int(0.06 * SR)
    y[-fade:] *= np.linspace(1, 0, fade) ** 2
    y[: int(0.001 * SR)] *= np.linspace(0, 1, int(0.001 * SR))
    return y


def mulaw(x):
    mu = 255.0
    y = np.sign(x) * np.log1p(mu * np.abs(x)) / np.log1p(mu)
    return np.clip(np.round((y + 1) / 2 * 255), 0, 255).astype(np.uint8)


out = ["// Généré par scripts/make-samples.py : ne pas modifier à la main.",
       "// Échantillons Virtuosity Drums (Versilian / Virtuosity Musical Instruments), licence CC0 1.0.",
       "// Mono, %d Hz, mu-law 8 bits, base64. Deux couches par son : [normal, accent], chacune normalisée ; gain : volume de jeu." % SR,
       "", "export const SAMPLE_RATE = %d;" % SR, "", "export const SAMPLE_DATA: Record<string, { gain: number; layers: [string, string] }> = {"]
total = 0
for sid, (dur, normal, accent) in SETS.items():
    a, b = trim(load(normal), dur), trim(load(accent), dur)
    # Chaque couche normalisée à sa crête (meilleure résolution mu-law) ; la nuance vient du gain au jeu.
    a, b = a * 0.95 / np.max(np.abs(a)), b * 0.95 / np.max(np.abs(b))
    enc = [base64.b64encode(mulaw(v).tobytes()).decode() for v in (a, b)]
    total += sum(len(e) for e in enc)
    # Gain de jeu : volume perçu comparable d'un son à l'autre (RMS des 120 premières ms de l'accent).
    rms = np.sqrt(np.mean(b[: int(0.12 * SR)] ** 2))
    gain = max(GAIN_FLOOR.get(sid, 0), min(1.0, TARGET_RMS / rms))
    print(sid, "rms %.3f gain %.2f" % (rms, gain), file=sys.stderr)
    out.append('  "%s": { gain: %.2f, layers: [\n    "%s",\n    "%s",\n  ] },' % (sid, gain, enc[0], enc[1]))
out.append("};")
open("src/audio/samples.ts", "w").write("\n".join(out) + "\n")
print("total base64 %d octets" % total, file=sys.stderr)

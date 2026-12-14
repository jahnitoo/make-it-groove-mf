// Point d'entrée de test : expose les sons et le séquenceur dans une page vierge.
import { GroovePlayer } from "../../src/audio/groove";
import { SOUNDS, playSound, playTick, playDetent } from "../../src/audio/sounds";
(window as unknown as Record<string, unknown>).__audio = { GroovePlayer, SOUNDS, playSound, playTick, playDetent };

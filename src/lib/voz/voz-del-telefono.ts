type Voz = Pick<SpeechSynthesisVoice, "name" | "lang" | "default"> & { voiceURI?: string };

/** From nearest to farthest for someone in Costa Rica. */
const ORDEN = { es: ["es-CR", "es-419", "es-US", "es-MX", "es-CO", "es", "es-ES"], en: ["en-US", "en"] } as const;
/** Apple's joke and compact character voices: they sound like a robot. */
const DE_BROMA = /^(?:eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|fred|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox)\b/i;
const NATURAL = /natural|neural|premium|enhanced|mejorada|online|siri/i;

/** The most natural voice this phone has in the language: first the good ones, then the nearest accent. */
export function vozDelTelefono<V extends Voz>(voces: readonly V[], lang: "es" | "en"): V | undefined {
  const cerca = (v: V) => {
    const suyo = v.lang.replace("_", "-");
    const exacto = ORDEN[lang].findIndex((l) => l === suyo);
    return exacto >= 0 ? exacto : ORDEN[lang].findIndex((l) => l === lang);
  };
  const nota = (v: V) => (DE_BROMA.test(v.name) ? 100 : 0) + (v.lang.replace("_", "-") === "es-ES" ? 40 : 0) + (NATURAL.test(`${v.name} ${v.voiceURI ?? ""}`) ? 0 : 20) + cerca(v) * 2 + (v.default ? 0 : 1);
  return voces.filter((v) => v.lang.toLowerCase().split(/[-_]/)[0] === lang).sort((a, b) => nota(a) - nota(b))[0];
}

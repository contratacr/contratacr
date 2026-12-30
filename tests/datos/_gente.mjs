// The invented accounts and profiles that foreign keys ask for in Postgres: AJENAS of the areas that need them. LUIS and EVA have a professional profile.
import { ANA, EVA, LUIS } from "./_llamadas.mjs";
import { uid } from "./_motor.mjs";
export const PRO = uid(201), PRO2 = uid(202);
export const GENTE = {
  profiles: [[ANA, "Ana Prueba", "ana"], [LUIS, "Luis Prueba", "luis"], [EVA, "Eva Prueba", "eva"]].map(([id, full_name, n]) => ({ id, full_name, email: `${n}@ensayo.invalid` })),
  professionals: [[PRO, LUIS, "luis-prueba"], [PRO2, EVA, "eva-prueba"]].map(([id, profile_id, slug]) => ({ id, profile_id, slug, whatsapp: "00000000" })),
};
/** Text that Postgres does not keep: the character zero, and half of a letter alone. */
export const NO_SE_GUARDA = { "carácter cero": "a\u0000b", "media letra": "a\ud83d" };
/** Postgres names that character with its code, which the check of the texts of the site takes for a broken accent: here it is said in words. */
export const enPalabras = (r) => (r.error?.details ? { ...r, error: { ...r.error, details: r.error.details.replace(/\\u0{4}/, "<cero>") } } : r);

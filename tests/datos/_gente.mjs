// What the areas of the publications share in their tests. LUIS and EVA have these professional profiles (PERSONAS).
import { uid } from "./_motor.mjs";
export const PRO = uid(300), PRO2 = uid(302);
/** Text that Postgres does not keep: the character zero, and half of a letter alone. */
export const NO_SE_GUARDA = { "carácter cero": "a\u0000b", "media letra": "a\ud83d" };
/** Postgres names that character with its code, which the check of the texts of the site takes for a broken accent: here it is said in words. */
export const enPalabras = (r) => (r.error?.details ? { ...r, error: { ...r.error, details: r.error.details.replace(/\\u0{4}/, "<cero>") } } : r);
/** A job, whole: somebody else's area sows it, and D1 puts nothing by itself. */
export const empleo = (id, mas) => ({ id, employer_id: PRO, title: "Empleo ñ inventado", description: "Un empleo inventado para estas pruebas, nada más", responsibilities: [], requirements: ["Uno, con coma", "Otro \"entre comillas\""], benefits: [], employment_type: "full_time", workplace_type: "remote", salary_period: "monthly", currency: "CRC", show_salary: true, openings: 1, status: "published", created_at: "2026-07-01T10:00:00+00:00", updated_at: "2026-07-01T10:00:00+00:00", experience_level: "any", screening_questions: [], employer_profile_id: null, ...mas });

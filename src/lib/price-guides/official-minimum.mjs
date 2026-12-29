// When the estimated price of a job starts below the official minimum for it, no estimate is shown: only the official figure
// with its link. Used by the screens, the assistant (guides.ts) and the build of the light list (guide-rules.mjs).

/** The units of an official figure that measure the same as the unit of a job. */
const SAME_UNIT = { hora: /^por hora/, sesion: /^por (sesión|consulta)/, visita: /^por (visita|sesión|consulta)/, tramite: /^por trámite/, mes: /^(por|al) mes/ };
/** Jobs whose own minimum is known by its name: the others of the same unit are of other work. */
const SAME_WORK = {
  sociedad: 'Constituir una sociedad',
  // The dental fee schedule names each procedure: a visit, a cleaning and an extraction have their own minimum.
  'limpieza-dental': 'Limpieza profiláctica con flúor',
  'resina-dental': 'Resina simple',
  'consulta-dental': 'Consulta odontológica específica',
  'consulta-ortodoncia': 'Consulta odontológica específica',
  'blanqueamiento-dental': 'Blanqueamiento en sillón dental',
  'cordal-cirugia': 'Cirugía de cordal impactada o mal ubicada',
  'cordal-simple': 'Extracción simple',
  'extraccion-dental': 'Extracción simple',
  'corona-zirconio': 'Corona de zirconio o porcelana',
  'nervio-muela': 'Endodoncia simple de una molar',
};

/**
 * The official minimum that the estimate starts below, or undefined. Of several of the same unit (areas, at home) the
 * lowest is taken, so an estimate is only hidden when it is below every one of them.
 * @template {{ kind: string, es: string, low: number, unitEs: string }} T
 * @param {readonly T[]} official
 * @param {{ id?: string, unit: string, currency: string }} job
 * @param {number} low The lower amount of the estimated price.
 * @returns {T | undefined}
 */
export function officialMinimumOver(official, job, low) {
  if (job.currency !== 'CRC') return undefined;
  const work = SAME_WORK[/** @type {keyof typeof SAME_WORK} */ (job.id)], unit = SAME_UNIT[/** @type {keyof typeof SAME_UNIT} */ (job.unit)];
  const minimum = official.filter((o) => o.kind === 'minimo' && (work ? o.es === work : unit?.test(o.unitEs))).sort((a, b) => a.low - b.low)[0];
  return minimum && low < minimum.low ? minimum : undefined;
}

// Dates of an official figure. data.json is static, so they are checked again when it is read, not only when it is built.
/** The date in Costa Rica (UTC-6 all year), YYYY-MM-DD. */
export const crDay = (now = Date.now()) => new Date(now - 6 * 3600_000).toISOString().slice(0, 10);
/**
 * The official figures that have not expired on `today`, including those approved that start later (the guide says from when).
 * @template {{ validTo?: string }} T
 * @param {readonly T[]} official
 * @param {string} [today] YYYY-MM-DD
 * @returns {T[]}
 */
export const notExpired = (official, today = crDay()) => official.filter((o) => !(o.validTo && o.validTo < today));
/**
 * The ones that apply on `today`: not expired and already started.
 * @template {{ validFrom?: string, validTo?: string }} T
 * @param {readonly T[]} official
 * @param {string} [today] YYYY-MM-DD
 * @returns {T[]}
 */
export const inForceOn = (official, today = crDay()) => notExpired(official, today).filter((o) => !(o.validFrom && o.validFrom > today));

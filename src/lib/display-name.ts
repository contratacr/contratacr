const BUSINESS_NAME_HINTS = new Set([
  "barberia",
  "peluqueria",
  "salon",
  "spa",
  "taller",
  "constructora",
  "construccion",
  "ferreteria",
  "clinica",
  "consultorio",
  "estudio",
  "servicio",
  "servicios",
  "soluciones",
  "empresa",
  "grupo",
  "agencia",
  "tienda",
  "academia",
]);

function normalizeDisplayName(value?: string) {
  return (value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9&+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function looksLikeBusinessName(name?: string) {
  const normalized = normalizeDisplayName(name);
  if (!normalized) return false;
  const words = normalized.split(" ").filter(Boolean);
  if (words.some((word) => BUSINESS_NAME_HINTS.has(word))) return true;
  if (words.includes("y") && words.length >= 3) return true;
  return /[&+]/.test(name ?? "");
}

const LOWERCASE_NAME_PARTICLES = new Set(["de", "del", "la", "las", "los", "y", "e", "van", "von", "da", "dos", "di"]);
const NAME_PARTICLES = new Set(["de", "del", "la", "las", "los", "van", "von", "da", "dos", "di"]);
const COMPOUND_GIVEN_NAMES = new Set(["maria jose", "jose maria", "juan pablo", "juan carlos", "luis miguel", "ana maria"]);
/** Acronyms that have vowels, kept in capitals inside an all-caps business name («ICE», «MOPT»). Words without vowels
 * («CCSS», «SG», «SRL») and words with dots («S.A.») are always kept. */
const BUSINESS_ACRONYMS = new Map([["ICE", "ICE"], ["INS", "INS"], ["UCR", "UCR"], ["MOPT", "MOPT"], ["INA", "INA"],
  ["CNFL", "CNFL"], ["RECOPE", "RECOPE"], ["AYA", "AyA"], ["BAC", "BAC"], ["TEC", "TEC"], ["SA", "S.A."], ["RL", "RL"], ["TV", "TV"], ["OCR", "OCR"], ["CR", "CR"], ["SRL", "SRL"]]);

const lower = (value: string) => value.toLocaleLowerCase("es");
const upper = (value: string) => value.toLocaleUpperCase("es");
const hasLetters = (value: string) => /\p{L}/u.test(value);
const capital = (word: string) => upper(word[0]) + word.slice(1);

/** Title case of an all-caps or all-lowercase text, word by word (accents, hyphens and apostrophes kept: «Pérez-Gómez»,
 * «O'Neill»); the particles stay in lower case except at the start. Mixed casing («McDonald», «iPhone») is kept as written. */
function titleCase(text: string, keep: (token: string) => string | null = () => null) {
  if (!hasLetters(text) || (text !== upper(text) && text !== lower(text))) return text;
  let first = true;
  return text.split(/(\s+)/u).map((token) => {
    if (!token.trim()) return token;
    const kept = keep(token);
    const wasFirst = first;
    first = false;
    if (kept != null) return kept;
    return lower(token).replace(/\p{L}[\p{L}\p{M}]*/gu, (word, offset: number) =>
      (!wasFirst || offset > 0) && LOWERCASE_NAME_PARTICLES.has(word) ? word : capital(word));
  }).join("");
}

/** Presentation only: official all-uppercase names stay unchanged in storage. */
function personNameCase(name: string) {
  return titleCase(name);
}

/** A business name is never shortened; it only changes case when it is written all in capitals, keeping its acronyms. */
export function formatBusinessName(name?: string | null) {
  const clean = (name ?? "").trim().replace(/\s+/gu, " ");
  if (!hasLetters(clean) || clean !== upper(clean)) return clean;
  return titleCase(clean, (token) => {
    const core = token.replace(/[^\p{L}]/gu, "");
    if (!core) return token;
    if (token.includes(".")) return token;
    const known = BUSINESS_ACRONYMS.get(core);
    if (known) return token.replace(core, known);
    if (core.length >= 2 && !/[AEIOUÁÉÍÓÚÜ]/u.test(core) && !LOWERCASE_NAME_PARTICLES.has(lower(core))) return token;
    return null;
  });
}

// Preserve ambiguous structures (particles, compound given names and longer names).
// Identity/verification always retains the original full_name.
export function formatFullPersonName(name?: string | null) {
  const clean = (name ?? "").trim().replace(/\s+/gu, " ");
  return looksLikeBusinessName(clean) ? formatBusinessName(clean) : personNameCase(clean);
}

/**
 * Public name of a person on CARDS and LISTS (owner 2026-12-21): the first name and the first surname, «Mateo Herrera»
 * (a compound given name stays whole, «Juan Pablo Pérez»; a surname with particles too, «João da Silva»). Profiles show
 * the full name (formatFullPersonName). Business-looking names are only case-normalized, never shortened.
 */
export function formatPersonDisplayName(name?: string | null, _mode: "desktop" | "mobile" = "desktop") {
  void _mode; // Kept for existing callers; naming is identical on every viewport.
  return personName(name, false);
}

/**
 * The person's OWN name (menu, Mi panel, profile; owner 2026-12-31): first name and both surnames, the middle names out,
 * «Isaac Alberto Sánchez Monge» → «Isaac Sánchez Monge». Where it does not fit one line the screen shows
 * formatPersonDisplayName. Forms, quotes, invoices, verification and admin keep formatFullPersonName.
 */
export function formatPersonSurnamesName(name?: string | null) {
  return personName(name, true);
}

function personName(name: string | null | undefined, bothSurnames: boolean) {
  const raw = (name ?? "").trim().replace(/\s+/gu, " ");
  if (looksLikeBusinessName(raw)) return formatBusinessName(raw);
  const clean = personNameCase(raw);
  const parts = clean.split(" ");
  if (parts.length <= 2 || parts.some((part) => !/^[\p{L}\p{M}'’.-]+$/u.test(part))) return clean;
  const key = (part: string) => normalizeDisplayName(part);
  const isParticle = (part?: string) => !!part && NAME_PARTICLES.has(key(part));
  const compound = COMPOUND_GIVEN_NAMES.has(`${key(parts[0])} ${key(parts[1])}`);
  const given = compound ? `${parts[0]} ${parts[1]}` : parts[0];
  let start = compound ? 2 : 1;
  // Costa Rican names end in two surnames: with no particles, the first surname is the second to last word.
  if (!compound && parts.length >= 4 && !parts.some(isParticle)) start = parts.length - 2;
  // «María de los Ángeles Pérez Soto», «Ana del Carmen O'Neill»: the particle phrase belongs to the given name when
  // surnames still follow it (two after «de»/«de la», one after «del», «de los», «de las»).
  if (isParticle(parts[start])) {
    let end = start;
    while (end < parts.length && isParticle(parts[end])) end++;
    const phrase = parts.slice(start, end).map(key).join(" ");
    const after = parts.length - (end + 1);
    if (after >= 2 || (after >= 1 && ["del", "de los", "de las"].includes(phrase))) start = end + 1;
  }
  let stop = start;
  while (stop < parts.length && isParticle(parts[stop])) stop++;
  const surname = parts.slice(start, bothSurnames ? parts.length : stop + 1).join(" ");
  return surname ? `${given} ${surname}` : clean;
}

/** Card name and full name of a professional: the business name when there is one (case-normalized), else the person. */
export function nombreVisible(fullName?: string | null, businessName?: string | null, lugar: "tarjeta" | "perfil" = "tarjeta") {
  const business = formatBusinessName(businessName);
  if (business) return business;
  return lugar === "perfil" ? formatFullPersonName(fullName) : formatPersonDisplayName(fullName);
}

const REVIEWER_PARTICLES = new Set(["de", "del", "la", "las", "los", "van", "von", "da", "dos", "di"]);
const REVIEWER_COMPOUND_GIVEN = new Set(["maria jose", "jose maria", "juan pablo", "juan carlos", "luis miguel", "ana maria"]);

/**
 * Public name of a review author (directory on, owner 2026-12-10, Yelp style): first name plus the initial of the first
 * surname, «María R.». Presentation only: the stored name is not changed. Business names, single words («Cliente») and
 * anything that does not look like a person's name are shown as they are.
 */
export function formatReviewerName(name?: string | null) {
  const clean = formatFullPersonName(name);
  if (!clean || looksLikeBusinessName(clean)) return clean;
  const parts = clean.split(" ");
  if (parts.length < 2 || parts.some((part) => !/^[\p{L}'’.-]+$/u.test(part))) return clean;
  const key = (part: string) => normalizeDisplayName(part);
  let given = 1;
  if (parts.length >= 3 && REVIEWER_COMPOUND_GIVEN.has(`${key(parts[0])} ${key(parts[1])}`)) given = 2;
  else if (parts.length === 4 && !parts.some((part) => REVIEWER_PARTICLES.has(key(part)))) given = 2;
  let start = given;
  // «María de los Ángeles Pérez Soto»: the particle phrase belongs to the given name when two surnames still follow it.
  if (REVIEWER_PARTICLES.has(key(parts[start] ?? ""))) {
    let end = start;
    while (end < parts.length && REVIEWER_PARTICLES.has(key(parts[end]))) end++;
    if (parts.length - (end + 1) >= 2) start = end + 1;
  }
  while (start < parts.length && REVIEWER_PARTICLES.has(key(parts[start]))) start++;
  const surname = parts[start];
  const shown = given === 2 && REVIEWER_COMPOUND_GIVEN.has(`${key(parts[0])} ${key(parts[1])}`) ? `${parts[0]} ${parts[1]}` : parts[0];
  if (!surname) return shown;
  const initial = surname.replace(/^[^\p{L}]+/u, "").charAt(0).toLocaleUpperCase("es");
  return initial ? `${shown} ${initial}.` : shown;
}

export function getProfessionalDisplayName(fullName: string, businessName?: string | null) {
  const person = formatPersonDisplayName(fullName);
  const personFull = formatFullPersonName(fullName);
  const personOwn = formatPersonSurnamesName(fullName);
  const business = formatBusinessName(businessName);
  return {
    primaryMobile: business || person,
    primaryDesktop: business || person,
    /** Profile header and menu: first name and both surnames (or the business name). */
    primaryFull: business || personOwn,
    personMobile: person,
    personDesktop: person,
    personFull,
  };
}

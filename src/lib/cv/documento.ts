import { normalizeCv, sameCvEntry, type CvEntry } from "./model";
import { parseCvDates } from "./dates";
import { PLACEHOLDER } from "./por-completar";
import type { Diseno } from "./diseno";
import { sinVineta, textoPlano } from "./texto-rico";
import type { DatosSueltos } from "./datos-sueltos";

/**
 * GENERADOR DE CV Y CARTA DE PRESENTACIÓN (panel → «Mi CV»).
 *
 * Un CV que lea bien un filtro automático (ATS) y una persona (13-nov-2026):
 *  - Una sola columna, títulos estándar, sin tablas, íconos ni gráficos.
 *  - El contacto va en el CUERPO del documento: muchos ATS no leen el
 *    encabezado ni el pie de página.
 *  - Fechas iguales en todo el documento (MM/AAAA – Actualidad) y lo más
 *    reciente primero.
 *  - El PDF lleva texto de verdad (seleccionable), nunca una imagen.
 * Nada aquí promete «pasar los filtros»: asegura un formato legible por ellos
 * y señala lo que suele hacer que un CV se descarte.
 *
 * El idioma del DOCUMENTO es aparte del de la app: cambia títulos, fechas y
 * las frases de la plantilla; lo que la persona escribió no se traduce solo.
 */

export type Idioma = "es" | "en";
// «Moderna» se quitó del editor (18-nov-2026): solo cambiaba un color y a un
// filtro automático le da igual. Queda el tipo para leer borradores viejos.
export type Plantilla = "clasica" | "moderna";
/** Quien puede dar referencias: nombre, cargo y empresa, y cómo contactarle. */
export type Referencia = { nombre: string; cargo: string; contacto: string };
/** Una sección con nombre propio (Voluntariado, Publicaciones…), como en FlowCV. */
export type SeccionLibre = { titulo: string; texto: string };
/** «Declaro que los datos son verdaderos», con lugar y fecha, como en FlowCV. */
/** `firma`: la firma dibujada a mano (PNG en data URL, opcional; 20-nov-2026). */
export type Declaracion = { texto: string; lugarFecha: string; firma?: string };

/**
 * LAS SECCIONES, EN EL ORDEN QUE ELIJA LA PERSONA (19-nov-2026). Cada una se
 * puede subir, bajar, ocultar o renombrar; la vista previa, el texto y el PDF
 * salen de la misma lista (`bloquesDelCv`), así nunca difieren. «libres» es el
 * lugar de las secciones con nombre propio.
 */
export type SeccionId =
  | "resumen" | "experiencia" | "proyectos" | "educacion" | "certificaciones" | "cursos" | "habilidades" | "idiomas"
  | "premios" | "voluntariado" | "publicaciones" | "intereses" | "libres" | "referencias" | "declaracion";
export const ORDEN_BASE: SeccionId[] = ["resumen", "experiencia", "proyectos", "educacion", "certificaciones", "cursos", "habilidades", "idiomas", "premios", "voluntariado", "publicaciones", "intereses", "libres", "referencias", "declaracion"];

export type CvDocumento = {
  idioma: Idioma;
  plantilla: Plantilla;
  nombre: string;
  titular: string; // «Electricista residencial», «Desarrollador web»
  correo: string;
  telefono: string;
  ubicacion: string;
  enlace: string; // perfil de ContrataCR, portafolio o LinkedIn
  resumen: string;
  experiencia: CvEntry[];
  educacion: CvEntry[];
  habilidades: string[]; // las que salen en el CV: de 6 a 10
  sugeridas: string[]; // el resto del perfil, para sumar con un toque
  idiomas: string[];
  certificaciones: string[];
  // Secciones opcionales (18-nov-2026). Opcionales también en el tipo: los
  // borradores guardados antes no las traen.
  proyectos?: CvEntry[];
  referencias?: Referencia[];
  secciones?: SeccionLibre[];
  // Más secciones y su orden (19-nov-2026). También opcionales.
  cursos?: CvEntry[];
  premios?: CvEntry[];
  voluntariado?: CvEntry[];
  publicaciones?: CvEntry[];
  intereses?: string[];
  declaracion?: Declaracion;
  orden?: SeccionId[];
  ocultas?: SeccionId[];
  titulosPropios?: Partial<Record<SeccionId, string>>;
  // Diseño (19-nov-2026): sin él, se ve como siempre. Ver lib/cv/diseno.
  diseno?: Partial<Diseno>;
  /** Nivel de 1 a 5 por habilidad, para mostrarlas con puntos. */
  niveles?: Record<string, number>;
};

export type Carta = {
  destinatario: string; // «Equipo de selección» si no se sabe
  empresa: string;
  puesto: string;
  apertura: string;
  porQueEncajo: string;
  porQueLaEmpresa: string;
  cierre: string;
  // La carta completa, como la de FlowCV (20-nov-2026). Todo opcional: las
  // cartas guardadas antes no lo traen y se ven igual que siempre.
  /** Cargo de quien la recibe («Jefa de Recursos Humanos»). */
  cargo?: string;
  /** Dirección de la empresa, si la piden. */
  direccion?: string;
  /** AAAA-MM-DD. Vacía: la fecha del día en que se descarga. */
  fecha?: string;
  /** Vacío: «Postulación al puesto de …». */
  asunto?: string;
  /** Vacío: «Estimado equipo de selección» o el nombre de quien la recibe. */
  saludo?: string;
  /** Vacía: «Saludos cordiales,». */
  despedida?: string;
  /** La firma dibujada a mano (PNG en data URL). */
  firma?: string;
};

/** Tope de una firma dibujada (data URL): unos 60 KB. */
export const MAX_FIRMA = 60_000;
export const esFirmaValida = (v: unknown): v is string => typeof v === "string" && v.length <= MAX_FIRMA && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v);

export const LIMITES = { resumen: 600, carta: 2200, entradas: 12, habilidades: 10, porDefecto: 8, sugeridas: 30 };

export const TITULOS: Record<Idioma, Record<Exclude<SeccionId, "libres"> | "contacto", string>> = {
  es: { resumen: "Resumen profesional", experiencia: "Experiencia", educacion: "Educación", habilidades: "Habilidades", idiomas: "Idiomas", certificaciones: "Certificaciones", contacto: "Contacto", proyectos: "Proyectos", referencias: "Referencias", cursos: "Cursos", premios: "Premios", voluntariado: "Voluntariado y organizaciones", publicaciones: "Publicaciones", intereses: "Intereses", declaracion: "Declaración" },
  en: { resumen: "Professional summary", experiencia: "Experience", educacion: "Education", habilidades: "Skills", idiomas: "Languages", certificaciones: "Certifications", contacto: "Contact", proyectos: "Projects", referencias: "References", cursos: "Courses", premios: "Awards", voluntariado: "Volunteering & organizations", publicaciones: "Publications", intereses: "Interests", declaracion: "Declaration" },
};

/** El orden guardado, con las secciones que falten en su lugar de siempre. */
export function ordenDeSecciones(cv: Pick<CvDocumento, "orden">): SeccionId[] {
  const guardado = [...new Set((cv.orden ?? []).filter((id) => ORDEN_BASE.includes(id)))];
  for (const [i, id] of ORDEN_BASE.entries()) {
    if (guardado.includes(id)) continue;
    // Va detrás de la sección que la precede normalmente, si está.
    const antes = ORDEN_BASE.slice(0, i).reverse().find((x) => guardado.includes(x));
    guardado.splice(antes ? guardado.indexOf(antes) + 1 : 0, 0, id);
  }
  return guardado;
}
/** El nombre que sale en el documento: el propio, si la persona lo cambió. */
export function tituloDeSeccion(cv: Pick<CvDocumento, "idioma" | "titulosPropios">, id: Exclude<SeccionId, "libres">): string {
  return cv.titulosPropios?.[id]?.trim() || TITULOS[cv.idioma][id];
}

export type Bloque = { id: SeccionId; clave: string; titulo: string } & (
  | { tipo: "texto"; texto: string }
  | { tipo: "entradas"; entradas: CvEntry[] }
  | { tipo: "lineas"; lineas: string[] }
  | { tipo: "comas"; items: string[] }
  | { tipo: "referencias"; referencias: Referencia[] }
  | { tipo: "declaracion"; texto: string; lugarFecha: string; firma?: string }
);
const visibles = (lista: CvEntry[] | undefined) => (lista ?? []).filter((e) => !e.hidden && (e.title.trim() || e.organization.trim()));

/**
 * Lo que sale en el documento, en orden: sin secciones ocultas, vacías ni
 * entradas ocultas. La vista previa, el texto y el PDF salen de aquí.
 */
export function bloquesDelCv(cv: CvDocumento): Bloque[] {
  const ocultas = new Set(cv.ocultas ?? []);
  const extra = opcionales(cv);
  const salida: Bloque[] = [];
  for (const id of ordenDeSecciones(cv)) {
    if (ocultas.has(id)) continue;
    if (id === "libres") {
      extra.secciones.forEach((x, i) => salida.push({ id, clave: `libre-${i}`, titulo: x.titulo.trim(), tipo: "texto", texto: x.texto.trim() }));
      continue;
    }
    const base = { id, clave: id, titulo: tituloDeSeccion(cv, id) };
    if (id === "resumen") { if (cv.resumen.trim()) salida.push({ ...base, tipo: "texto", texto: cv.resumen.trim() }); continue; }
    if (id === "certificaciones") { if (cv.certificaciones.length) salida.push({ ...base, tipo: "lineas", lineas: cv.certificaciones }); continue; }
    if (id === "habilidades" || id === "idiomas" || id === "intereses") {
      const items = (id === "intereses" ? cv.intereses ?? [] : cv[id]).filter((x) => x.trim());
      if (items.length) salida.push({ ...base, tipo: "comas", items });
      continue;
    }
    if (id === "referencias") { if (extra.referencias.length) salida.push({ ...base, tipo: "referencias", referencias: extra.referencias }); continue; }
    if (id === "declaracion") {
      const d = cv.declaracion;
      if (d?.texto.trim()) salida.push({ ...base, tipo: "declaracion", texto: d.texto.trim(), lugarFecha: d.lugarFecha.trim(), ...(esFirmaValida(d.firma) ? { firma: d.firma } : {}) });
      continue;
    }
    const entradas = visibles(cv[id]);
    if (entradas.length) salida.push({ ...base, tipo: "entradas", entradas });
  }
  return salida;
}
/** ¿Tiene algo que mostrar esta sección (aunque esté oculta)? Para el organizador. */
export function seccionConContenido(cv: CvDocumento, id: SeccionId): boolean {
  return bloquesDelCv({ ...cv, ocultas: [], orden: [id] }).some((b) => b.id === id);
}

/** «Electricista — Hotel Atenas, Heredia»: la ubicación va pegada a la empresa. */
export function encabezadoDeEntrada(e: CvEntry): string {
  const lugar = [e.organization, e.location ?? ""].map((v) => v.trim()).filter(Boolean).join(", ");
  return [e.title.trim(), lugar].filter(Boolean).join(" — ");
}
/** «Ana Mora — Gerente, Hotel Atenas» y debajo cómo contactarla. */
export const lineasDeReferencia = (r: Referencia) => [[r.nombre.trim(), r.cargo.trim()].filter(Boolean).join(" — "), r.contacto.trim()].filter(Boolean);
/** Las secciones opcionales con contenido, sin las que quedaron en blanco. */
export function opcionales(cv: CvDocumento) {
  return {
    proyectos: (cv.proyectos ?? []).filter((e) => e.title.trim()),
    referencias: (cv.referencias ?? []).filter((r) => r.nombre.trim()),
    secciones: (cv.secciones ?? []).filter((s) => s.titulo.trim() && s.texto.trim()),
  };
}

/** «88887777» is read as «8888-7777»; any other way of writing it stays as the person typed it. */
export const telefonoEscrito = (t: string) => t.trim().replace(/^(\+?506[ -]?)?(\d{4})(\d{4})$/, (_, pais, a, b) => `${pais ? "+506 " : ""}${a}-${b}`);

const MESES_CORTOS = { es: ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"], en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] };
/**
 * «03/2021 – Actualidad»: el formato que los ATS leen sin dudas, igual en todo
 * el CV. El diseño puede mostrarlo como «Mar 2021» o solo «2021»; el texto
 * para pegar en un formulario siempre va con números.
 */
export function fechasAts(periodo: string, idioma: Idioma, formato: Diseno["formatoFecha"] = "numero"): string {
  const d = parseCvDates(periodo);
  if (!d || !(d.startYear || d.endYear)) return periodo.trim();
  const parte = (anio: string, mes: string) => !anio ? ""
    : formato === "anio" || !mes ? anio
    : formato === "mes" ? `${MESES_CORTOS[idioma][Number(mes) - 1] ?? ""} ${anio}`.trim()
    : `${mes.padStart(2, "0")}/${anio}`;
  const fin = d.current ? (idioma === "en" ? "Present" : "Actualidad") : parte(d.endYear, d.endMonth);
  const inicio = parte(d.startYear, d.startMonth);
  // «2019 – 2019» con solo años se lee raro: queda «2019».
  return [inicio, fin === inicio ? "" : fin].filter(Boolean).join(" – ");
}

/** Para ordenar: lo actual y lo más reciente primero. */
function clave(periodo: string): number {
  // «Hasta 2022»: se ordena por el año de salida.
  const d = parseCvDates(typeof periodo === "string" ? periodo.replace(/^(?:hasta|until)\s+/i, "") : periodo);
  if (!d || !(d.startYear || d.endYear)) return 0;
  if (d.current) return 999_999;
  const anio = Number(d.endYear || d.startYear), mes = Number(d.endMonth || d.startMonth || 0);
  return anio * 12 + mes;
}
export const masRecientePrimero = (entradas: CvEntry[]) => [...entradas].sort((a, b) => clave(b.period) - clave(a.period));

export type DatosDelPerfil = {
  nombre?: string | null;
  correo?: string | null;
  telefono?: string | null;
  ubicacion?: string | null;
  enlace?: string | null;
  bio?: string | null;
  servicios?: string[];
  aniosExperiencia?: number | null;
  cv?: unknown;
  idiomas?: string[];
  certificaciones?: { name: string; institution?: string; year?: string }[];
};

/**
 * ¿Título o certificación? En el perfil, «Certificaciones» guarda de todo:
 * «Ingeniero de Software · ULACIT» es un TÍTULO y va en Educación (como ya lo
 * muestra el perfil público). Solo queda en Certificaciones lo que suena a
 * certificado, curso corto o licencia.
 */
const ES_CERTIFICACION = /\b(certific|certified|curso|course|licencia|license|taller|workshop|seminario|istqb|aws|azure|scrum|pmp|itil|cisco|ccna|google|microsoft|oracle|comptia|toefl|ielts|rcp|cpr|primeros auxilios|first aid|manipulaci[oó]n de alimentos|alturas)\b/i;
const ES_TITULO = /\b(bachiller|bachelor|licenciatura|licenciad|ingenier|maestr[ií]a|master|m[aá]ster|doctorado|phd|t[eé]cnico|diplomado|universidad|university|colegio|school|grado|degree)\b/i;
export function esCertificacion(nombre: string, institucion = ""): boolean {
  const texto = `${nombre} ${institucion}`;
  return ES_CERTIFICACION.test(texto) && !ES_TITULO.test(nombre);
}

const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const unicas = (lista: string[]) => [...new Map(lista.map((h) => h.trim()).filter(Boolean).map((h) => [plano(h), h])).values()];

/** Lo que ya está en el perfil, listo para editar. Nada se inventa. */
/**
 * SUMAR LO QUE SE LEYÓ DE UN CV EN ARCHIVO (PDF o Word). No borra nada de lo
 * que la persona ya tiene: agrega las entradas que faltan, separa los
 * certificados de los títulos y completa las habilidades hasta las esenciales;
 * el resto queda como sugerencia para sumar con un toque.
 */
export function sumarDesdeArchivo(actual: CvDocumento, leido: unknown): { cv: CvDocumento; agregadas: number } {
  const cv = normalizeCv(leido);
  const sueltos = ((leido as { sueltos?: DatosSueltos } | null)?.sueltos ?? {}) as DatosSueltos;
  const falta = { telefono: !actual.telefono.trim() && sueltos.telefono, ubicacion: !actual.ubicacion.trim() && sueltos.ubicacion, resumen: !actual.resumen.trim() && sueltos.resumen, idiomas: !actual.idiomas.length && sueltos.idiomas };
  const nuevas = (base: CvEntry[], extra: CvEntry[]) => extra.filter((e, i) => e.title.trim() && !base.some((x) => sameCvEntry(x, e)) && !extra.slice(0, i).some((x) => sameCvEntry(x, e)));
  const experiencia = nuevas(actual.experiencia, cv.experience);
  const estudios = cv.education.filter((e) => !esCertificacion(e.title, e.organization));
  const educacion = nuevas(actual.educacion, estudios);
  const certificaciones = cv.education.filter((e) => esCertificacion(e.title, e.organization))
    .map((e) => [e.title.trim(), e.organization.trim(), e.period.trim()].filter(Boolean).join(" · "))
    .filter((c) => !actual.certificaciones.some((x) => plano(x) === plano(c)));
  const yaEstan = new Set([...actual.habilidades, ...actual.sugeridas].map(plano));
  const habilidadesNuevas = unicas(cv.skills).filter((h) => !yaEstan.has(plano(h)));
  const espacio = Math.max(0, LIMITES.porDefecto - actual.habilidades.length);
  const todasExp = masRecientePrimero([...actual.experiencia, ...experiencia]).slice(0, LIMITES.entradas);
  return {
    cv: {
      ...actual,
      ...Object.fromEntries(Object.entries(falta).filter(([, v]) => v)),
      titular: actual.titular.trim() || todasExp[0]?.title || "",
      experiencia: todasExp,
      educacion: masRecientePrimero([...actual.educacion, ...educacion]).slice(0, LIMITES.entradas),
      certificaciones: [...actual.certificaciones, ...certificaciones],
      habilidades: [...actual.habilidades, ...habilidadesNuevas.slice(0, espacio)],
      sugeridas: unicas([...habilidadesNuevas.slice(espacio), ...actual.sugeridas]).slice(0, LIMITES.sugeridas),
    },
    agregadas: experiencia.length + educacion.length + certificaciones.length + habilidadesNuevas.length + Object.values(falta).filter(Boolean).length,
  };
}

export function prellenar(datos: DatosDelPerfil, idioma: Idioma): CvDocumento {
  const cv = normalizeCv(datos.cv);
  const servicios = (datos.servicios ?? []).map((s) => s.trim()).filter(Boolean);
  const certs = (datos.certificaciones ?? []).filter((c) => c.name?.trim());
  const comoEstudio = certs.filter((c) => !esCertificacion(c.name, c.institution))
    .map((c): CvEntry => ({ title: c.name.trim(), organization: c.institution?.trim() ?? "", period: String(c.year ?? "").trim(), description: "" }));
  const educacion = [...cv.education, ...comoEstudio.filter((e, i) => !cv.education.some((x) => sameCvEntry(x, e)) && !comoEstudio.slice(0, i).some((x) => sameCvEntry(x, e)))];
  const certificaciones = certs.filter((c) => esCertificacion(c.name, c.institution))
    .map((c) => [c.name.trim(), c.institution?.trim(), String(c.year ?? "").trim()].filter(Boolean).join(" · "));
  // Habilidades: de 6 a 10, las primeras de su propio CV. Los nombres de los
  // servicios («Desarrollo web») no son habilidades: quedan como sugerencia.
  const propias = unicas(cv.skills);
  const habilidades = propias.slice(0, LIMITES.porDefecto);
  const sugeridas = unicas([...propias.slice(LIMITES.porDefecto), ...servicios]).filter((s) => !habilidades.some((h) => plano(h) === plano(s))).slice(0, LIMITES.sugeridas);
  return {
    idioma,
    plantilla: "clasica",
    nombre: datos.nombre?.trim() ?? "",
    titular: cv.experience.length ? masRecientePrimero(cv.experience)[0].title : servicios[0] ?? "",
    correo: datos.correo?.trim() ?? "",
    telefono: datos.telefono?.trim() ?? "",
    ubicacion: datos.ubicacion?.trim() ?? "",
    enlace: datos.enlace?.trim() ?? "",
    resumen: (datos.bio ?? "").trim().slice(0, LIMITES.resumen),
    experiencia: masRecientePrimero(cv.experience).slice(0, LIMITES.entradas),
    educacion: masRecientePrimero(educacion).slice(0, LIMITES.entradas),
    habilidades: habilidades.length ? habilidades : servicios.slice(0, 4),
    sugeridas: habilidades.length ? sugeridas : sugeridas.filter((s) => !servicios.slice(0, 4).includes(s)),
    idiomas: (datos.idiomas ?? []).filter(Boolean),
    certificaciones,
  };
}

/** Desde una vacante: suben primero las habilidades que pide, hasta el tope. */
export function ajustarAVacante(cv: CvDocumento, vacante: string): CvDocumento {
  const texto = plano(vacante);
  if (!texto.trim()) return cv;
  // Palabra completa: «Java» no debe calzar dentro de «JavaScript».
  const pide = (h: string) => new RegExp(`(^|[^\\p{L}\\p{N}+#])${plano(h).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}+#])`, "u").test(texto);
  const todas = [...cv.habilidades, ...cv.sugeridas];
  const elegidas = unicas([...todas.filter(pide), ...cv.habilidades]).slice(0, LIMITES.habilidades);
  // Dentro de cada puesto, los logros que más se parecen a la vacante van
  // primero. Solo cambia el orden: ninguna frase se reescribe ni se inventa.
  const terminos = [...terminosDeVacante(vacante).keys()];
  const peso = (linea: string) => { const l = plano(linea); return terminos.filter((t) => l.includes(t)).length; };
  const experiencia = cv.experiencia.map((e) => {
    const lineas = e.description.split("\n");
    if (lineas.length < 2) return e;
    const ordenadas = lineas.map((l, i) => ({ l, i, w: peso(l) })).sort((x, y) => y.w - x.w || x.i - y.i).map((x) => x.l);
    return ordenadas.join("\n") === e.description ? e : { ...e, description: ordenadas.join("\n") };
  });
  return { ...cv, experiencia, habilidades: elegidas, sugeridas: unicas(todas).filter((h) => !elegidas.some((e) => plano(e) === plano(h))) };
}
/** A skill inside a sentence: «Atención al cliente» goes in lower case; a single word may be a name («Playwright», «Excel»). */
export function habilidadEnFrase(h: string): string {
  const x = h.trim();
  if (/\s/.test(x)) return aMediaFrase(x);
  return /(?:ción|sión|dad|aje|ería|eza|miento|ura|és|ismo)$|^(?:ventas|inventarios?|cocina|costura|compras|caja|redacción|liderazgo|español|alemán)$/i.test(x) ? aMediaFrase(x) : x;
}

/** "a, b y c", as a person writes it. */
export function enLista(partes: string[], idioma: Idioma): string {
  if (partes.length < 2) return partes[0] ?? "";
  const ultima = partes[partes.length - 1];
  const union = idioma === "en" ? "and" : /^h?i(?![aeiouáéíóú])/i.test(ultima) ? "e" : "y";
  return `${partes.slice(0, -1).join(", ")} ${union} ${ultima}`;
}

export function cartaInicial(cv: CvDocumento, vacante: { puesto?: string; empresa?: string } = {}): Carta {
  const en = cv.idioma === "en";
  const puesto = vacante.puesto?.trim() || cv.titular;
  const empresa = vacante.empresa?.trim() ?? "";
  const logro = cv.experiencia[0];
  return {
    destinatario: en ? "Hiring team" : "Equipo de selección",
    empresa,
    puesto,
    apertura: en
      ? `I am writing to apply for the ${puesto || "[position]"} position${empresa ? ` at ${empresa.replace(/\.$/, "")}` : ""}.`
      : `Les escribo para postularme al puesto de ${puesto || "[puesto]"}${empresa ? ` en ${empresa.replace(/\.$/, "")}` : ""}.`,
    porQueEncajo: logro
      ? (en
        ? `In my role as ${logro.title}${logro.organization ? (porCuentaPropia(logro.organization) ? " (self-employed)" : ` at ${logro.organization}`) : ""}, I [main achievement, ideally with a number]. ${cv.habilidades.slice(0, 3).length ? `I also have experience with ${enLista(cv.habilidades.slice(0, 3), "en")}.` : ""}`
        : `Como ${aMediaFrase(logro.title)}${logro.organization ? (porCuentaPropia(logro.organization) ? " por cuenta propia" : ` en ${logro.organization}`) : ""}, [su logro principal, idealmente con un número]. ${cv.habilidades.slice(0, 3).length ? `También tengo experiencia en ${enLista(cv.habilidades.slice(0, 3).map(habilidadEnFrase), "es")}.` : ""}`).trim()
      : (en ? "[Two or three achievements that show you can do this job, ideally with numbers.]" : "[Dos o tres logros que muestren que puede hacer este trabajo, idealmente con números.]"),
    porQueLaEmpresa: en
      ? `[Why this company: something specific about what they do and how you would contribute.]`
      : `[Por qué esta empresa: algo concreto de lo que hacen y cómo aportaría.]`,
    cierre: en
      ? "I am available for an interview whenever it suits you. Thank you for your time."
      : "Puedo asistir a una entrevista cuando les quede bien. Gracias por su tiempo.",
  };
}

// ── REVISIÓN ── lo que suele hacer que un CV se descarte, dicho en simple.
export type Aviso = { id: string; nivel: "falta" | "mejora"; texto: Record<Idioma, string> };

const VERBOS = /^(?:[•\-–]\s*)?(instal|lider|dirig|gestion|coordin|desarroll|dise[nñ]|implement|cre[eé]|logr|aument|reduj|mejor|atend|repar|constru|vend|capacit|organic|supervis|administr|optimic|negoci|plane|install|led|manag|coordinat|develop|design|implement|creat|achiev|increas|reduc|improv|serv|repair|built|sold|train|organiz|supervis|administer|optimiz|negotiat|plann|integrat|defin|expand|set ?up|partner|migrat|automat|launch|deliver|defin[ií]|integr[eé]|ampli[eé]|automatic[eé]|migr[eé]|lanc[eé])/i;

export function revisarCv(cv: CvDocumento): Aviso[] {
  const avisos: Aviso[] = [];
  const add = (id: string, nivel: Aviso["nivel"], es: string, en: string) => avisos.push({ id, nivel, texto: { es, en } });
  if (!cv.nombre.trim()) add("nombre", "falta", "Falta su nombre completo.", "Your full name is missing.");
  if (!cv.correo.trim() && !cv.telefono.trim()) add("contacto", "falta", "Agregue un correo o un teléfono para que puedan comunicarse con usted.", "Add an email or phone so they can reach you.");
  if (cv.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cv.correo.trim())) add("correo", "falta", "El correo no parece válido.", "The email doesn't look valid.");
  if (!cv.titular.trim()) add("titular", "mejora", "Ponga un título corto arriba (por ejemplo \"Electricista residencial\"): es lo primero que lee el reclutador.", "Add a short headline (for example \"Residential electrician\"): it is the first thing a recruiter reads.");
  if (cv.resumen.trim().length < 80) add("resumen", "mejora", "Escriba un perfil profesional de 2 o 3 líneas: qué hace, cuánta experiencia tiene y en qué es fuerte.", "Write a 2–3 line summary: what you do, how much experience you have and what you're strong at.");
  if (!cv.experiencia.length) add("experiencia", "falta", "Agregue al menos una experiencia, aunque sea por cuenta propia.", "Add at least one job, even if self-employed.");
  const sinDescripcion = cv.experiencia.filter((e) => !e.description.trim());
  if (sinDescripcion.length) add("logros", "mejora", `${sinDescripcion.length === 1 ? "Una experiencia no tiene" : `${sinDescripcion.length} experiencias no tienen`} logros: cuente en 2 o 3 viñetas qué hizo.`, `${sinDescripcion.length === 1 ? "One job has" : `${sinDescripcion.length} jobs have`} no achievements: add 2–3 bullet points.`);
  const descripciones = cv.experiencia.map((e) => e.description).join("\n");
  // «Liderazgo: Definí…» también empieza con un verbo: la etiqueta corta del
  // principio no cuenta.
  const sinEtiqueta = (l: string) => textoPlano(l.trim().replace(/^[•\-–]\s*/, "")).replace(/^[^:]{1,40}:\s*/, "");
  if (descripciones.trim() && !descripciones.split("\n").some((l) => VERBOS.test(sinEtiqueta(l)))) add("verbos", "mejora", "Empiece cada logro con un verbo de acción: Instalé, Lideré, Reduje…", "Start each achievement with an action verb: Installed, Led, Reduced…");
  if (descripciones.trim() && !/\d/.test(descripciones)) add("numeros", "mejora", "Agregue números a sus logros (30 clientes, 15 %, 2 años): hacen el CV más creíble.", "Add numbers to your achievements (30 clients, 15%, 2 years): they make your CV more credible.");
  if (cv.experiencia.some((e) => !parseCvDates(e.period)?.startYear)) add("fechas", "mejora", "Ponga fecha de inicio (mes y año) en cada experiencia.", "Add a start date (month and year) to every job.");
  if (cv.habilidades.length < 4) add("habilidades", "mejora", "Agregue al menos 4 habilidades: los filtros buscan esas palabras.", "Add at least 4 skills: screening filters look for those words.");
  if (cv.habilidades.length > LIMITES.habilidades) add("demasiadas", "mejora", `Deje ${LIMITES.habilidades} habilidades como máximo, las que más pide el puesto: una lista larga se lee como relleno.`, `Keep ${LIMITES.habilidades} skills at most, the ones the job asks for: a long list reads as filler.`);
  // Unos 2.900 caracteres por página carta con esta plantilla.
  if (cvComoTexto(cv).length > 5800) add("largo", "mejora", "Pasa de unas 2 páginas: deje solo lo más relevante para el puesto.", "It runs past about 2 pages: keep only what matters most for the job.");
  if ([cv.resumen, ...cv.experiencia.map((e) => e.description), ...(cv.proyectos ?? []).map((e) => e.description), ...(cv.secciones ?? []).map((x) => x.texto), ...[cv.cursos, cv.premios, cv.voluntariado, cv.publicaciones].flatMap((l) => (l ?? []).map((e) => e.description)), cv.declaracion?.texto ?? ""].some((t) => PLACEHOLDER.test(t))) add("corchetes", "falta", "Quedó texto entre [corchetes] por completar.", "There is [bracketed] text left to fill in.");
  return avisos;
}

export function revisarCarta(carta: Carta): Aviso[] {
  const avisos: Aviso[] = [];
  const cuerpo = [carta.apertura, carta.porQueEncajo, carta.porQueLaEmpresa, carta.cierre].join(" ");
  if (PLACEHOLDER.test(cuerpo)) avisos.push({ id: "corchetes", nivel: "falta", texto: { es: "Complete lo que está entre [corchetes] antes de enviarla.", en: "Fill in the [bracketed] text before sending it." } });
  if (!carta.puesto.trim()) avisos.push({ id: "puesto", nivel: "falta", texto: { es: "Indique a qué puesto se postula.", en: "Say which position you are applying for." } });
  const palabras = cuerpo.trim().split(/\s+/).filter(Boolean).length;
  if (palabras > 400) avisos.push({ id: "larga", nivel: "mejora", texto: { es: "Está larga: una carta de presentación se lee mejor con menos de 400 palabras.", en: "It's long: a cover letter reads best under 400 words." } });
  return avisos;
}

/** Palabras de la vacante que aparecen (o no) en el CV: lo que miran los filtros. */
const VACIAS = new Set("para con por los las una unos unas del que como sus este esta entre sobre desde hasta tener experiencia trabajo puesto empresa and the for with you your our are will have from this that years work job buscamos ofrecemos persona personas equipo requisitos requisito deseable indispensable conocimientos conocimiento disponibilidad horario salario beneficios incorporacion tiempo completo jornada nuestra nuestro nuestros nuestras estamos buscando responsabilidades funciones principales area areas dentro cada todas todos tambien ademas manejo capacidad habilidades excelente buen buena bueno nivel minimo minima mas menos mayor menor anos seras ser estar hacer realizar apoyo apoyar gran grandes importante importantes junto cargo vacante oferta empleo contrato contratar contratamos busca buscan contrata requiere necesita solicita estabilidad alimentacion transporte uniforme crecimiento oportunidad hiring seeks position role company team looking seeking candidate candidates ability strong excellent good must should including etc about their they them who what when where which while within across also more than into other such being been were over under join opportunity benefits salary full time part time required requirements preferred knowledge skills responsibilities".split(" "));
const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** «Hotel Atenas busca…» → «Hotel Atenas». Vacío si el anuncio no lo dice. */
export function empresaDeLaVacante(vacante: string): string {
  const primera = vacante.trim().split(/\n|(?<=\.)\s/)[0] ?? "";
  const m = /^(.{2,60}?)\s+(?:busca|contrata|requiere|necesita|solicita|is hiring|is looking|seeks)\b/i.exec(primera);
  const empresa = m ? m[1].replace(/^(?:la|el|en)\s+/i, "").trim() : "";
  // «Se busca…», «Empresa de logística busca…», «We are hiring…»: no dicen el nombre.
  return /^(?:se|empresa|compañía|importante|we|our|company)\b/i.test(empresa) ? "" : empresa;
}
/** Palabras que pide la vacante, sin relleno, las más repetidas primero. El nombre de la empresa no es una palabra clave. */
export function terminosDeVacante(vacante: string): Map<string, string> {
  const vistas = new Map<string, string>();
  const veces = new Map<string, number>();
  const deLaEmpresa = new Set(norm(empresaDeLaVacante(vacante)).split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  for (const palabra of vacante.split(/[^\p{L}\p{N}+#.]+/u)) {
    const limpia = palabra.replace(/^[.]+|[.]+$/g, "");
    const n = norm(limpia);
    if (n.length < 4 || VACIAS.has(n) || deLaEmpresa.has(n) || /^\d+$/.test(n)) continue;
    if (!vistas.has(n)) vistas.set(n, limpia);
    veces.set(n, (veces.get(n) ?? 0) + 1);
  }
  const orden = [...vistas.entries()].sort((a, b) => (veces.get(b[0]) ?? 0) - (veces.get(a[0]) ?? 0) || b[0].length - a[0].length).slice(0, 24);
  return new Map(orden);
}
export function palabrasClave(vacante: string, cv: CvDocumento): { estan: string[]; faltan: string[]; puntaje: number } {
  const texto = norm([cv.titular, cv.resumen, ...cv.habilidades, ...cv.idiomas, ...cv.educacion.flatMap((e) => [e.title, e.organization, e.description]), ...cv.experiencia.flatMap((e) => [e.title, e.description]), ...(cv.proyectos ?? []).flatMap((e) => [e.title, e.description]), ...cv.certificaciones, ...(cv.secciones ?? []).map((x) => x.texto), ...[cv.cursos, cv.premios, cv.voluntariado, cv.publicaciones].flatMap((l) => (l ?? []).flatMap((e) => [e.title, e.description])), ...(cv.intereses ?? [])].join(" "));
  const estan: string[] = [], faltan: string[] = [];
  for (const [n, original] of terminosDeVacante(vacante)) (texto.includes(n) ? estan : faltan).push(original);
  const total = estan.length + faltan.length;
  return { estan: estan.slice(0, 20), faltan: faltan.slice(0, 20), puntaje: total ? Math.round((estan.length / total) * 100) : 0 };
}

// ── TEXTO ── el mismo contenido que el PDF, para pegar en un formulario.
export function cvComoTexto(cv: CvDocumento): string {
  const contacto = [cv.correo, telefonoEscrito(cv.telefono), cv.ubicacion, cv.enlace].filter((v) => v.trim()).join(" | ");
  const bloque = (titulo: string, lineas: string[]) => lineas.length ? [`${titulo.toUpperCase()}`, ...lineas, ""] : [];
  const entrada = (e: CvEntry) => [
    encabezadoDeEntrada(e) + (e.period ? ` (${fechasAts(e.period, cv.idioma)})` : ""),
    ...e.description.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => `- ${textoPlano(sinVineta(l))}`),
  ];
  const lineas = (b: Bloque): string[] => {
    switch (b.tipo) {
      case "texto": return [b.texto.split("\n").map((l) => textoPlano(l)).join("\n")];
      case "entradas": return b.entradas.flatMap(entrada);
      case "lineas": return b.lineas;
      case "comas": return [b.items.join(", ")];
      case "referencias": return b.referencias.flatMap(lineasDeReferencia);
      case "declaracion": return [textoPlano(b.texto), ...(b.lugarFecha ? [b.lugarFecha] : []), cv.nombre].filter((l) => l.trim());
    }
  };
  return [
    cv.nombre, cv.titular, contacto, "",
    ...bloquesDelCv(cv).flatMap((b) => bloque(b.titulo, lineas(b))),
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n").trim();
}

/** «Por cuenta propia», «Independiente», «Freelance»: no es el nombre de una empresa. */
export const porCuentaPropia = (org: string) => /^(por cuenta propia|cuenta propia|independiente|freelance|aut[oó]nomo|self[- ]employed)$/i.test(org.trim());
/** «Electricista» → «electricista» a media frase; siglas y nombres propios («INA», «AutoCAD») quedan igual. */
export const aMediaFrase = (t: string) => {
  const x = t.trim();
  return /^\p{Lu}\p{Ll}/u.test(x) && !/\p{Lu}/u.test(x.slice(1)) ? x.charAt(0).toLowerCase() + x.slice(1) : x;
};

// «Estimado equipo de selección», en minúscula a media frase; un nombre propio queda igual.
function saludo(destinatario: string, en: boolean) {
  const d = destinatario.trim() || (en ? "Hiring team" : "Equipo de selección");
  return /^(equipo de selecci[oó]n|hiring team)$/i.test(d) ? d.charAt(0).toLowerCase() + d.slice(1) : d;
}

/** La fecha de la carta en el idioma del documento: la elegida o la de hoy. */
export function fechaDeLaCarta(carta: Pick<Carta, "fecha">, idioma: Idioma, hoy = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(carta.fecha?.trim() ?? "");
  const dia = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : hoy;
  return dia.toLocaleDateString(idioma === "en" ? "en-US" : "es-CR", { day: "numeric", month: "long", year: "numeric" });
}
/**
 * Saludo de siempre: «Estimado equipo de selección» o, con un nombre, «Buen
 * día, <nombre>»: el género no se adivina por el nombre (19-nov-2026);
 * «Estimada» y «Estimado» quedan a un toque en las sugerencias.
 */
export function saludoPorDefecto(carta: Pick<Carta, "destinatario">, idioma: Idioma): string {
  const en = idioma === "en";
  const d = saludo(carta.destinatario, en);
  if (en) return `Dear ${d}:`;
  return /^equipo de selecci[oó]n$/i.test(d) ? `Estimado ${d}:` : `Buen día, ${d.replace(/^(?:Don|Doña|Señora?|Señorita)(?=\s)/, (w) => w.toLowerCase())}:`;
}
/** Otras formas de saludar, para elegir con un toque. */
export function saludosSugeridos(carta: Pick<Carta, "destinatario" | "empresa">, idioma: Idioma): string[] {
  const en = idioma === "en";
  const d = carta.destinatario.trim();
  const generico = !d || /^(equipo de selecci[oó]n|hiring team)$/i.test(d);
  const empresa = carta.empresa.trim();
  const lista = en
    ? [saludoPorDefecto(carta, idioma), ...(empresa ? [`Dear ${empresa} team:`] : []), ...(!generico ? [`Hello ${d},`] : []), "Dear Hiring Manager:"]
    : [saludoPorDefecto(carta, idioma), ...(!generico ? [`Estimada ${d}:`, `Estimado ${d}:`] : []), ...(empresa ? [`Estimado equipo de ${empresa}:`] : []), "Estimados señores:"];
  return [...new Set(lista)];
}
export const asuntoPorDefecto = (carta: Pick<Carta, "puesto">, idioma: Idioma) =>
  carta.puesto.trim() ? `${idioma === "en" ? "Application for" : "Postulación al puesto de"} ${carta.puesto.trim()}` : "";
export const despedidaPorDefecto = (idioma: Idioma) => (idioma === "en" ? "Sincerely," : "Saludos cordiales,");

export type PartesDeLaCarta = {
  fecha: string;
  /** Quien la recibe, línea por línea. Vacío si no hay más que el genérico. */
  destinatario: string[];
  asunto: string;
  saludo: string;
  /** Con formato (**negrita**, [enlace](url)). */
  parrafos: string[];
  despedida: string;
  nombre: string;
  firma?: string;
};
/** Las partes de la carta en orden: de aquí salen el PDF, la vista previa y el texto. */
export function partesDeLaCarta(cv: CvDocumento, carta: Carta, hoy = new Date()): PartesDeLaCarta {
  // El bloque del destinatario solo cuando hay empresa, cargo o dirección: sin
  // ellos repetía el saludo.
  const datos = [carta.cargo ?? "", carta.empresa, carta.direccion ?? ""].map((v) => v.trim());
  return {
    fecha: fechaDeLaCarta(carta, cv.idioma, hoy),
    destinatario: datos.some(Boolean) ? [carta.destinatario.trim(), ...datos].filter(Boolean) : [],
    // La línea de asunto, como en FlowCV y en una carta formal (18-nov-2026):
    // quien la recibe sabe a qué puesto va antes de leer el saludo.
    asunto: carta.asunto?.trim() || asuntoPorDefecto(carta, cv.idioma),
    saludo: carta.saludo?.trim() || saludoPorDefecto(carta, cv.idioma),
    parrafos: [carta.apertura, carta.porQueEncajo, carta.porQueLaEmpresa, carta.cierre].map((p) => p.trim()).filter(Boolean),
    despedida: carta.despedida?.trim() || despedidaPorDefecto(cv.idioma),
    nombre: cv.nombre,
    ...(esFirmaValida(carta.firma) ? { firma: carta.firma } : {}),
  };
}

/** Desde la fecha hasta la firma: lo mismo en el PDF y en el texto copiado. */
export function cuerpoDeLaCarta(cv: CvDocumento, carta: Carta, hoy = new Date()): string {
  const p = partesDeLaCarta(cv, carta, hoy);
  const plano = (t: string) => t.split("\n").map((l) => textoPlano(l)).join("\n");
  return [
    p.fecha, "",
    p.destinatario.join("\n"), "",
    p.asunto, "",
    p.saludo, "",
    ...p.parrafos.flatMap((x) => [plano(x), ""]),
    p.despedida, p.nombre,
  ].filter((l, i, a) => !(l === "" && (i === 0 || a[i - 1] === ""))).join("\n").trim();
}

export function cartaComoTexto(cv: CvDocumento, carta: Carta, hoy = new Date()): string {
  const contacto = [cv.correo, telefonoEscrito(cv.telefono), cv.ubicacion].filter((v) => v.trim()).join(" | ");
  return [cv.nombre, contacto, "", cuerpoDeLaCarta(cv, carta, hoy)].filter((l) => l !== undefined).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** «Ana-Mora-CV.pdf»: un nombre de archivo que el reclutador encuentra. */
export function nombreDeArchivo(nombre: string, tipo: "CV" | "Carta", idioma: Idioma) {
  const base = nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || (idioma === "en" ? "Resume" : "CV");
  const sufijo = tipo === "CV" ? (idioma === "en" ? "Resume" : "CV") : (idioma === "en" ? "Cover-Letter" : "Carta-de-presentacion");
  return `${base}-${sufijo}.pdf`;
}

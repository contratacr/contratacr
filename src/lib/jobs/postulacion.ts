/**
 * POSTULARSE CON CV Y PREGUNTAS CORTAS (30-nov-2026). Lo comparten el
 * formulario del empleo, la página «Postularme», la API y el panel del
 * empleador. Sin dependencias de servidor: se usa en el navegador también.
 *
 * - Quien publica elige hasta 3 preguntas (sí/no, opciones o texto corto).
 * - Cada respuesta se guarda CON el texto de su pregunta: si después el
 *   empleador cambia las preguntas, las respuestas viejas se siguen leyendo.
 * - La base valida la forma (migración 660, valid_job_screening_questions).
 */

export type TipoPregunta = "si_no" | "opciones" | "texto";
export type PreguntaFiltro = { id: string; tipo: TipoPregunta; texto: string; opciones?: string[]; obligatoria: boolean };
export type RespuestaFiltro = { id: string; pregunta: string; tipo: TipoPregunta; respuesta: string };

export const MAX_PREGUNTAS = 3;
export const MAX_TEXTO_RESPUESTA = 300;
export const MAX_NOTA = 600;

/** Las sugeridas para elegir con un toque. El texto queda en el idioma de quien publica. */
export function preguntasSugeridas(en: boolean): PreguntaFiltro[] {
  return en
    ? [
        { id: "inicio", tipo: "opciones", texto: "When can you start?", opciones: ["Right away", "In one week", "In two weeks", "In a month or more"], obligatoria: true },
        { id: "experiencia", tipo: "opciones", texto: "How many years of experience do you have in this role?", opciones: ["Less than 1 year", "1 to 2 years", "3 to 5 years", "More than 5 years"], obligatoria: true },
        { id: "transporte", tipo: "si_no", texto: "Do you have your own transport?", obligatoria: true },
        { id: "licencia", tipo: "si_no", texto: "Do you have a valid driver's license?", obligatoria: true },
        { id: "salario", tipo: "texto", texto: "What is your salary expectation?", obligatoria: false },
      ]
    : [
        { id: "inicio", tipo: "opciones", texto: "¿Cuándo puede empezar?", opciones: ["De inmediato", "En una semana", "En dos semanas", "En un mes o más"], obligatoria: true },
        { id: "experiencia", tipo: "opciones", texto: "¿Cuántos años de experiencia tiene en este puesto?", opciones: ["Menos de 1 año", "1 a 2 años", "3 a 5 años", "Más de 5 años"], obligatoria: true },
        { id: "transporte", tipo: "si_no", texto: "¿Tiene transporte propio?", obligatoria: true },
        { id: "licencia", tipo: "si_no", texto: "¿Tiene licencia de conducir vigente?", obligatoria: true },
        { id: "salario", tipo: "texto", texto: "¿Cuál es su expectativa salarial?", obligatoria: false },
      ];
}

const limpio = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Deja solo preguntas válidas (las mismas reglas de la base). */
export function normalizarPreguntas(valor: unknown): PreguntaFiltro[] {
  if (!Array.isArray(valor)) return [];
  const vistas = new Set<string>();
  const salida: PreguntaFiltro[] = [];
  for (const crudo of valor) {
    if (salida.length >= MAX_PREGUNTAS) break;
    const q = crudo as Partial<PreguntaFiltro> | null;
    if (!q || typeof q !== "object") continue;
    const id = limpio(q.id, 40).replace(/[^a-z0-9_-]/gi, "") || `p${salida.length + 1}`;
    const tipo = q.tipo === "si_no" || q.tipo === "opciones" || q.tipo === "texto" ? q.tipo : null;
    const texto = limpio(q.texto, 200);
    if (!tipo || texto.length < 3 || vistas.has(id)) continue;
    const pregunta: PreguntaFiltro = { id, tipo, texto, obligatoria: q.obligatoria !== false };
    if (tipo === "opciones") {
      const opciones = [...new Set((Array.isArray(q.opciones) ? q.opciones : []).map((o) => limpio(o, 80)).filter(Boolean))].slice(0, 6);
      if (opciones.length < 2) continue;
      pregunta.opciones = opciones;
    }
    vistas.add(id);
    salida.push(pregunta);
  }
  return salida;
}

/** Las respuestas contra las preguntas del empleo. Devuelve el error a mostrar o las respuestas limpias. */
export function validarRespuestas(preguntas: PreguntaFiltro[], valor: unknown, en = false): { ok: true; respuestas: RespuestaFiltro[] } | { ok: false; error: string; preguntaId: string } {
  const dadas = new Map<string, string>();
  if (Array.isArray(valor)) {
    for (const r of valor as Array<Partial<RespuestaFiltro>>) {
      if (r && typeof r.id === "string" && typeof r.respuesta === "string") dadas.set(r.id, r.respuesta);
    }
  } else if (valor && typeof valor === "object") {
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) if (typeof v === "string") dadas.set(k, v);
  }
  const respuestas: RespuestaFiltro[] = [];
  for (const p of preguntas) {
    const r = limpio(dadas.get(p.id), MAX_TEXTO_RESPUESTA);
    if (!r) {
      if (p.obligatoria) return { ok: false, preguntaId: p.id, error: en ? `Answer: ${p.texto}` : `Responda: ${p.texto}` };
      continue;
    }
    if (p.tipo === "si_no" && r !== "si" && r !== "no") return { ok: false, preguntaId: p.id, error: en ? `Choose yes or no: ${p.texto}` : `Elija sí o no: ${p.texto}` };
    if (p.tipo === "opciones" && !(p.opciones ?? []).includes(r)) return { ok: false, preguntaId: p.id, error: en ? `Choose an option: ${p.texto}` : `Elija una opción: ${p.texto}` };
    respuestas.push({ id: p.id, pregunta: p.texto, tipo: p.tipo, respuesta: r });
  }
  return { ok: true, respuestas };
}

/** Cómo se lee una respuesta («si» se guarda así y se lee «Sí»). */
export function textoDeRespuesta(r: Pick<RespuestaFiltro, "tipo" | "respuesta">, en = false) {
  if (r.tipo === "si_no") return r.respuesta === "si" ? (en ? "Yes" : "Sí") : "No";
  return r.respuesta;
}

export const ESTADOS_POSTULACION = ["submitted", "reviewing", "shortlisted", "rejected", "hired"] as const;
export type EstadoPostulacion = (typeof ESTADOS_POSTULACION)[number] | "withdrawn";

export function etiquetaDeEstado(estado: string, en = false) {
  const es: Record<string, string> = { submitted: "Recibida", reviewing: "En revisión", shortlisted: "Preseleccionada", rejected: "Descartada", hired: "Contratada", withdrawn: "Retirada" };
  const eng: Record<string, string> = { submitted: "Received", reviewing: "In review", shortlisted: "Shortlisted", rejected: "Not selected", hired: "Hired", withdrawn: "Withdrawn" };
  return (en ? eng : es)[estado] ?? (en ? "Received" : "Recibida");
}

/** La tarjeta que llega a Mensajes. Lo justo para leer la postulación sin salir del chat. */
export type TarjetaPostulacion = {
  type: "job_application";
  applicationId: string;
  jobId: string;
  jobTitle: string;
  answers: Array<{ pregunta: string; respuesta: string }>;
  note: string | null;
  cv: { label: string };
  letter: { label: string } | null;
};

/**
 * EL TEXTO DE WHATSAPP, YA ESCRITO. Nada se manda solo: la persona lo ve en
 * WhatsApp y toca enviar. Nunca lleva cédula, teléfono ni correo; solo lo que
 * la persona contestó, su nota y, si tiene, el enlace a su CV público.
 */
export function textoDeWhatsApp({ en, saludo, puesto, respuestas, nota, enlaceCv }: { en: boolean; saludo?: string | null; puesto: string; respuestas: RespuestaFiltro[]; nota?: string | null; enlaceCv?: string | null }) {
  const lineas: string[] = [];
  const nombre = saludo?.trim();
  lineas.push(en
    ? `Hi${nombre ? ` ${nombre}` : ""}, I would like to apply for the "${puesto}" opening you posted on ContrataCR.`
    : `Hola${nombre ? ` ${nombre}` : ""}, me quiero postular a la vacante de "${puesto}" que publicó en ContrataCR.`);
  if (respuestas.length) {
    lineas.push("");
    for (const r of respuestas) lineas.push(`${r.pregunta} ${textoDeRespuesta(r, en)}`);
  }
  const n = nota?.trim();
  if (n) { lineas.push(""); lineas.push(n); }
  if (enlaceCv) { lineas.push(""); lineas.push(en ? `My resume: ${enlaceCv}` : `Mi currículum: ${enlaceCv}`); }
  return lineas.join("\n").slice(0, 1500);
}

/** El borrador que se guarda mientras la persona va al generador y vuelve. */
export type BorradorPostulacion = {
  respuestas?: Record<string, string>;
  nota?: string;
  cv?: string; // "doc:<id>" | "archivo" | ""
  carta?: string; // "doc:<id>" | "archivo" | "ninguna" | ""
  /** Adónde se fue: al volver se elige el documento más reciente de ese tipo. */
  fueA?: "cv" | "carta" | null;
};

export function normalizarBorrador(valor: unknown): BorradorPostulacion {
  const b = (valor && typeof valor === "object" ? valor : {}) as Record<string, unknown>;
  const respuestas: Record<string, string> = {};
  if (b.respuestas && typeof b.respuestas === "object") {
    for (const [k, v] of Object.entries(b.respuestas as Record<string, unknown>).slice(0, MAX_PREGUNTAS)) {
      if (typeof v === "string") respuestas[k.slice(0, 40)] = v.slice(0, MAX_TEXTO_RESPUESTA);
    }
  }
  const sel = (v: unknown) => (typeof v === "string" && /^(doc:[0-9a-f-]{36}|archivo|ninguna|)$/i.test(v) ? v : "");
  return {
    respuestas,
    nota: typeof b.nota === "string" ? b.nota.slice(0, MAX_NOTA) : "",
    cv: sel(b.cv),
    carta: sel(b.carta),
    fueA: b.fueA === "cv" || b.fueA === "carta" ? b.fueA : null,
  };
}

/** La página de la postulación de un empleo. El regreso desde el generador cae aquí. */
export const rutaPostular = (jobId: string) => `/empleos/${jobId}/postular`;
/** El generador con la vuelta a la postulación ya puesta. */
export const rutaGenerador = (tipo: "cv" | "carta", jobId: string) => `/dashboard/profesional?tab=${tipo}&postulacion=${jobId}`;

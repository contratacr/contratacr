import "server-only";
import { duenoDeEmpleo } from "@/lib/jobs/empleador";
import { isInternalCampaignRecipient } from "@/lib/email/campaign-policy";
import { camposDeEmpleo, hilosDePublicaciones, mensajesDe, porVencer, propuestasEnEspera, type Seccion } from "@/lib/publications/asuntos";
import { enPartes, todas, type Db } from "@/lib/publications/registro";
import { DIA, LIMITES, quienDebeContestar } from "@/lib/publications/ronda-reglas";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { contarRespuestas, juntarPendientes, VENTANA_DIAS, type CifrasDeSeccion, type Contacto, type Publicacion, type SinContestar, type ToqueDeWhatsapp } from "./publication-answers-tally";

// What Analítica says about the answers in Solicitudes, Empleos and Promociones. Only reads, with the client of the reports. Each part fails by itself: null is
// "could not be read", never a zero.
export type SinFecha = { seccion: Seccion; ref: string; titulo: string; ruta: string; desde: string };
export type RondaEnCifras = { instalada: boolean; reglas: { regla: string; desde: string | null }[]; hechos: { regla: string; accion: string; correo: number; aviso: number; ninguno: number }[]; ultima: string | null };
export type PublicationAnswers = { secciones: Record<Seccion, CifrasDeSeccion> | null; pendientes: SinContestar[] | null; sinFecha: SinFecha[] | null; ronda: RondaEnCifras | null };
export const NADA_LEIDO: PublicationAnswers = { secciones: null, pendientes: null, sinFecha: null, ronda: null };

const iso = (ms: number) => new Date(ms).toISOString(), uno = <T>(x: unknown): T | null => ((Array.isArray(x) ? x[0] : x) ?? null) as T | null;
const titulo = (x: unknown) => repairVisibleText(String(x ?? "")).trim() || "Sin título";
const RUTA: Record<Seccion, (id: string) => string> = { requests: (id) => `/solicitudes/${id}`, jobs: (id) => `/empleos/${id}`, offers: (id) => `/promociones/${id}` };
const DE_PRUEBA = /\.(test|invalid|example|localhost|local)$/i;
const INACTIVA = 90 * DIA;

type Empleo = Parameters<typeof duenoDeEmpleo>[0] & { id: string; title: string | null; created_at?: string; application_deadline: string | null };

/** Of these accounts, the ones that are not counted: administrators, the team and the test ones. */
async function cuentasFuera(db: Db, personas: readonly string[]): Promise<Set<string>> {
  const partes = await Promise.all(enPartes(personas).map((ids) => todas<{ id: string; role: string | null; email: string | null }>((a, b) => db.from("profiles").select("id,role,email").in("id", ids).order("id").range(a, b))));
  return new Set(partes.flat().filter((p) => isInternalCampaignRecipient(p.email ?? "", p.role) || DE_PRUEBA.test((p.email ?? "").trim())).map((p) => p.id));
}

const CON_TARJETA = new Set(["proposal", "job_application"]);
/** The first message of each conversation, by whoever did not publish, and the first answer after it. */
function deHilo(mensajes: readonly { sender: string; at: string; card?: string | null }[], dueno: string, otra: string): { at: number; respuesta: number | null } | null {
  const primero = mensajes.find((m) => m.sender === otra && !CON_TARJETA.has(m.card ?? ""));
  if (!primero) return null;
  const at = Date.parse(primero.at), luego = mensajes.find((m) => m.sender === dueno && Date.parse(m.at) >= at);
  return { at, respuesta: luego ? Date.parse(luego.at) : null };
}

/** What both the figures and the list need, read once. */
async function leer(db: Db, ahora: number) {
  const desde = ahora - VENTANA_DIAS * DIA, hilos = await hilosDePublicaciones(db, desde);
  return { desde, hilos, mensajes: await mensajesDe(db, hilos.map((x) => x.h.id), iso(desde)) };
}
type Leido = Awaited<ReturnType<typeof leer>>;

async function cifras(db: Db, { desde, hilos, mensajes }: Leido, ahora: number): Promise<Record<Seccion, CifrasDeSeccion>> {
  const campos = `${await camposDeEmpleo()},created_at` as "*", d = iso(desde);
  const [solicitudes, empleos, promociones, propuestas, postulaciones, clics] = await Promise.all([
    todas<{ id: string; client_id: string }>((a, b) => db.from("projects").select("id,client_id").is("target_professional_id", null).gte("created_at", d).order("created_at").order("id").range(a, b)),
    todas<Empleo>((a, b) => db.from("job_posts").select(campos).neq("status", "draft").gte("created_at", d).order("created_at").order("id").range(a, b)),
    todas<{ id: string; professionals: unknown }>((a, b) => db.from("professional_offers").select("id,professionals!inner(profile_id)").neq("status", "draft").gte("created_at", d).order("created_at").order("id").range(a, b)),
    todas<{ id: string; project_id: string; professional_id: string; status: string; created_at: string; updated_at: string | null; projects: unknown; professionals: unknown }>((a, b) => db.from("proposals")
      .select("id,project_id,professional_id,status,created_at,updated_at,projects!inner(client_id,target_professional_id),professionals!inner(profile_id)").is("withdrawn_at", null).gte("created_at", d).order("created_at").order("id").range(a, b)),
    todas<{ id: string; job_id: string; applicant_id: string; status: string; created_at: string; updated_at: string | null; conversation_id: string | null; job_posts: unknown }>((a, b) => db.from("job_applications")
      .select("id,job_id,applicant_id,status,created_at,updated_at,conversation_id").neq("status", "withdrawn").gte("created_at", d).order("created_at").order("id").range(a, b)),
    Promise.all((["jobId", "offerId", "project_id"] as const).map((campo) => todas<{ id: string; viewer_user_id: string | null; metadata: Record<string, unknown> | null }>((a, b) => db.from("interaction_events")
      .select("id,viewer_user_id,metadata").eq("event_type", campo === "project_id" ? "project_lead_whatsapp" : "whatsapp_click").not(`metadata->>${campo}`, "is", null).gte("created_at", d).order("id").range(a, b), 20_000)
      .then((filas) => filas.map((f): ToqueDeWhatsapp => ({ seccion: campo === "jobId" ? "jobs" : campo === "offerId" ? "offers" : "requests", ref: String(f.metadata![campo]), persona: f.viewer_user_id }))))).then((x) => x.flat()),
  ]);
  const autor = new Map(empleos.map((j) => [j.id, duenoDeEmpleo(j).profileId ?? null])), faltan = postulaciones.map((p) => p.job_id).filter((id) => !autor.has(id));
  for (const ids of enPartes(faltan)) for (const j of await todas<Empleo>((a, b) => db.from("job_posts").select(campos).in("id", ids).order("id").range(a, b))) autor.set(j.id, duenoDeEmpleo(j).profileId ?? null);

  const publicaciones: Publicacion[] = [
    ...solicitudes.map((s) => ({ id: s.id, seccion: "requests" as const, persona: s.client_id })), ...empleos.map((j) => ({ id: j.id, seccion: "jobs" as const, persona: autor.get(j.id) ?? null })),
    ...promociones.map((o) => ({ id: o.id, seccion: "offers" as const, persona: uno<{ profile_id: string }>(o.professionals)?.profile_id ?? null })),
  ];
  const porPar = new Map(hilos.map(({ h }) => [`${h.client_id}|${h.professional_id}`, h.id]));
  // Whatever comes first: a message of whoever published, or their decision.
  const primera = (hilo: string | null | undefined, dueno: string, at: number, decidio: string | null) => {
    const escribio = (mensajes.get(hilo ?? "") ?? []).filter((m) => m.sender === dueno).map((m) => Date.parse(m.at)).filter((t) => t >= at), fin = Date.parse(decidio ?? "");
    const todo = Number.isFinite(fin) ? [...escribio, fin] : escribio;
    return todo.length ? Math.min(...todo) : null;
  };
  const contactos: Contacto[] = [];
  for (const p of propuestas) {
    const s = uno<{ client_id: string; target_professional_id: string | null }>(p.projects), pro = uno<{ profile_id: string }>(p.professionals);
    if (!s || !pro || s.target_professional_id) continue;
    const at = Date.parse(p.created_at);
    contactos.push({ seccion: "requests", ref: p.project_id, persona: pro.profile_id, dueno: s.client_id, at, tipo: "propuesta", respuesta: primera(porPar.get(`${s.client_id}|${p.professional_id}`), s.client_id, at, ["accepted", "declined"].includes(p.status) ? p.updated_at : null) });
  }
  for (const p of postulaciones) {
    const dueno = autor.get(p.job_id), at = Date.parse(p.created_at);
    if (dueno) contactos.push({ seccion: "jobs", ref: p.job_id, persona: p.applicant_id, dueno, at, tipo: "postulacion", respuesta: primera(p.conversation_id, dueno, at, p.status === "submitted" ? null : p.updated_at) });
  }
  const conPropuesta = new Set(propuestas.map((p) => `${uno<{ client_id: string }>(p.projects)?.client_id}|${p.professional_id}`)), conPostulacion = new Set(postulaciones.map((p) => p.conversation_id));
  for (const { h, seccion, ref } of hilos) {
    // A conversation that came with a proposal or an application is already counted, and one from before these days is not new.
    if (Date.parse(h.created_at) < desde || conPostulacion.has(h.id) || (seccion === "requests" && (h.proposal_id || conPropuesta.has(`${h.client_id}|${h.professional_id}`)))) continue;
    const [dueno, persona] = seccion === "requests" ? [h.client_id, h.professional_profile_id] : [h.professional_profile_id, h.client_id], m = deHilo(mensajes.get(h.id) ?? [], dueno, persona);
    if (m) contactos.push({ seccion, ref, persona, dueno, ...m, tipo: "mensaje" });
  }
  const conversaciones = hilos.filter(({ h }) => (mensajes.get(h.id) ?? []).some((m) => !CON_TARJETA.has(m.card ?? ""))).map(({ h, seccion }) => ({ seccion, cliente: h.client_id, profesional: h.professional_profile_id }));
  const fuera = await cuentasFuera(db, [...publicaciones.map((p) => p.persona), ...contactos.flatMap((c) => [c.persona, c.dueno]), ...clics.map((c) => c.persona), ...conversaciones.flatMap((c) => [c.cliente, c.profesional])].filter((x): x is string => !!x));
  return contarRespuestas({ publicaciones, contactos, toques: clics, conversaciones, fuera, ahora });
}

/** What waits for an answer today since two days ago or more. */
async function sinContestarHoy(db: Db, { desde, hilos, mensajes }: Leido, ahora: number): Promise<SinContestar[]> {
  const antes = ahora - LIMITES.respuesta, filas: (Omit<SinContestar, "cuantos"> & { personas: string[] })[] = [];
  const [propuestas, postulaciones, campos] = await Promise.all([
    propuestasEnEspera(db, ahora - 90 * DIA, antes),
    todas<{ job_id: string; applicant_id: string; created_at: string; conversation_id: string | null }>((a, b) => db.from("job_applications").select("job_id,applicant_id,created_at,conversation_id,job_posts!inner(status)")
      .eq("status", "submitted").eq("job_posts.status", "published").gte("created_at", iso(ahora - 90 * DIA)).lte("created_at", iso(antes)).order("created_at").range(a, b)),
    camposDeEmpleo(),
  ]);
  const poner = (seccion: Seccion, ref: string, nombre: unknown, at: string, tipo: Contacto["tipo"], personas: string[]) => filas.push({ seccion, ref, titulo: titulo(nombre), ruta: RUTA[seccion](ref), desde: at, tipo, personas });
  const pros = new Map<string, string>();
  for (const ids of enPartes(propuestas.map((p) => p.professional_id))) for (const p of await todas<{ id: string; profile_id: string }>((a, b) => db.from("professionals").select("id,profile_id").in("id", ids).order("id").range(a, b))) pros.set(p.id, p.profile_id);
  for (const p of propuestas) poner("requests", p.project_id, p.projects.title, p.created_at, "propuesta", [p.projects.client_id, pros.get(p.professional_id) ?? ""]);
  const empleos = new Map<string, Empleo>();
  for (const ids of enPartes(postulaciones.map((p) => p.job_id))) for (const j of await todas<Empleo>((a, b) => db.from("job_posts").select(campos).in("id", ids).order("id").range(a, b))) empleos.set(j.id, j);
  for (const p of postulaciones) {
    const j = empleos.get(p.job_id), dueno = j && duenoDeEmpleo(j).profileId;
    if (!j || !dueno || !porVencer(j.application_deadline, ahora) || (mensajes.get(p.conversation_id ?? "") ?? []).some((m) => m.sender === dueno)) continue;
    poner("jobs", j.id, j.title, p.created_at, "postulacion", [dueno, p.applicant_id]);
  }
  for (const { h, seccion, ref } of hilos) {
    const suyos = mensajes.get(h.id) ?? [], debe = ref && quienDebeContestar({ cliente: h.client_id, profesional: h.professional_profile_id, sinLeerCliente: h.client_unread_count ?? 0, sinLeerProfesional: h.professional_unread_count ?? 0 }, suyos, desde, ahora);
    // Read, in a conversation from before these days: whether they had ever answered is not known.
    if (!ref || !debe || (debe.leido && Date.parse(h.created_at) < desde)) continue;
    let i = suyos.length - 1;
    while (i > 0 && suyos[i - 1].sender === suyos.at(-1)!.sender) i--;
    poner(seccion, ref, h.subject, suyos[i].at, "mensaje", [h.client_id, h.professional_profile_id]);
  }
  const fuera = await cuentasFuera(db, filas.flatMap((f) => f.personas).filter(Boolean));
  return juntarPendientes(filas.filter((f) => !f.personas.some((p) => fuera.has(p))).map((f) => ({ seccion: f.seccion, ref: f.ref, titulo: f.titulo, ruta: f.ruta, desde: f.desde, tipo: f.tipo })));
}

/** Published without a last day, unchanged for three months, by an account that in that time neither opened the app nor wrote. The round never touches them. */
async function sinFechaNiActividad(db: Db, ahora: number): Promise<SinFecha[]> {
  const antes = iso(ahora - INACTIVA), campos = `${await camposDeEmpleo()},created_at` as "*";
  const [empleos, promociones] = await Promise.all([
    todas<Empleo & { updated_at: string }>((a, b) => db.from("job_posts").select(campos).eq("status", "published").is("application_deadline", null).lt("updated_at", antes).order("id").range(a, b)),
    todas<{ id: string; title: string; updated_at: string; professionals: unknown }>((a, b) => db.from("professional_offers").select("id,title,updated_at,professionals!inner(profile_id)").eq("status", "published").is("valid_until", null).lt("updated_at", antes).order("id").range(a, b)),
  ]);
  const todo = [...empleos.map((j) => ({ seccion: "jobs" as const, persona: duenoDeEmpleo(j).profileId, f: j })), ...promociones.map((o) => ({ seccion: "offers" as const, persona: uno<{ profile_id: string }>(o.professionals)?.profile_id, f: o }))].filter((x) => x.persona);
  const personas = todo.map((x) => x.persona!), activas = new Set<string>();
  for (const ids of enPartes(personas)) {
    const [abrio, escribio] = await Promise.all([
      todas<{ user_id: string }>((a, b) => db.from("user_push_tokens").select("user_id").in("user_id", ids).gte("last_seen_at", antes).order("user_id").range(a, b)),
      todas<{ sender_id: string }>((a, b) => db.from("direct_messages").select("sender_id").in("sender_id", ids).gte("created_at", antes).order("id").range(a, b)),
    ]);
    for (const x of abrio) activas.add(x.user_id);
    for (const x of escribio) activas.add(x.sender_id);
  }
  const fuera = await cuentasFuera(db, personas);
  return todo.filter((x) => !activas.has(x.persona!) && !fuera.has(x.persona!)).map(({ seccion, f }) => ({ seccion, ref: f.id, titulo: titulo(f.title), ruta: RUTA[seccion](f.id), desde: f.updated_at })).sort((a, b) => a.desde.localeCompare(b.desde));
}

/** Which rules are on, and what the round sent and paused. */
async function laRonda(db: Db, ahora: number): Promise<RondaEnCifras> {
  const falta = (error: { code?: string } | null) => error?.code === "PGRST205" || error?.code === "42P01";
  const { data, error } = await db.from("publication_rules").select("rule,state,since").order("rule");
  if (error && !falta(error)) throw error;
  const reglas = ((data ?? []) as { rule: string; state: string; since: string | null }[]).map((r) => ({ regla: r.rule, desde: r.state === "on" ? r.since : null }));
  let filas: { rule: string; action: string; via: "correo" | "aviso" | "ninguno"; at: string }[];
  try {
    filas = await todas((a, b) => db.from("publication_round_log").select("rule,action,via,at").gte("at", iso(ahora - VENTANA_DIAS * DIA)).order("at").range(a, b));
  } catch (e) {
    if (!falta(e as { code?: string })) throw e;
    return { instalada: false, reglas, hechos: [], ultima: null };
  }
  const por = new Map<string, RondaEnCifras["hechos"][number]>();
  for (const f of filas) {
    const k = `${f.rule}|${f.action}`, h = por.get(k) ?? { regla: f.rule, accion: f.action, correo: 0, aviso: 0, ninguno: 0 };
    h[f.via]++; por.set(k, h);
  }
  return { instalada: !error, reglas, hechos: [...por.values()], ultima: filas.at(-1)?.at ?? null };
}

/** The caller has already checked the administrator. Never throws. */
export async function getPublicationAnswers(db: Db, ahora = Date.now()): Promise<PublicationAnswers> {
  const parte = async <T>(que: string, hacer: () => Promise<T>): Promise<T | null> => { try { return await hacer(); } catch (error) { console.error(`[analytics] answers ${que}`, (error as { message?: string })?.message ?? "failed"); return null; } };
  const leido = await parte("conversations", () => leer(db, ahora));
  const [secciones, pendientes, sinFecha, ronda] = await Promise.all([
    leido && parte("figures", () => cifras(db, leido, ahora)), leido && parte("waiting", () => sinContestarHoy(db, leido, ahora)), parte("undated", () => sinFechaNiActividad(db, ahora)), parte("round", () => laRonda(db, ahora)),
  ]);
  return { secciones, pendientes, sinFecha, ronda };
}

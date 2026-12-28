import "server-only";
import { duenoDeEmpleo, autorNoDisponible } from "@/lib/jobs/empleador";
import { embedEmpleadorCliente } from "@/lib/jobs/empleador-server";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { respaldoDeWhatsapp } from "@/lib/projects/respaldo-whatsapp";
import { avisoDeRegla, type AvisoDeRegla } from "./avisos-texto";
import { enPartes, hechos, todas, type Db } from "./registro";
import { DIA, diaCR, LIMITES, preguntarPorEmpleo, quienDebeContestar, vencioHaceNada, type Asunto, type Mensaje, type Postulacion } from "./ronda-reglas";

// What each rule finds in the database: only reads. Who is told, when and how is decided in ronda.ts.
const iso = (ms: number) => new Date(ms).toISOString();
const uno = <T>(x: unknown): T | null => ((Array.isArray(x) ? x[0] : x) ?? null) as T | null;
const titulo = (x: unknown, si = "su publicación") => repairVisibleText(String(x ?? "")).trim() || si;

export const avisoDe = (que: AvisoDeRegla, nombre: string, ruta: string, data: Record<string, unknown> = {}, type = "job_application_status"): NonNullable<Asunto["aviso"]> => {
  const { title, message } = avisoDeRegla(que, nombre);
  return { type, title, message, data: { ...data, link: ruta, regla: que, nombre } };
};
export const panelDeEmpleo = (id: string, pro: boolean) => `${pro ? "/dashboard/profesional?mode=offer&tab=jobs&job=" : "/empleos/mis-empleos?job="}${id}`;

/** The messages of these conversations since a moment, in order. */
export async function mensajesDe(db: Db, hilos: readonly string[], desde: string): Promise<Map<string, Mensaje[]>> {
  const por = new Map<string, Mensaje[]>();
  for (const ids of enPartes(hilos, 40)) {
    const filas = await todas<{ conversation_id: string; sender_id: string; created_at: string; card: { type?: string } | null }>((a, b) =>
      db.from("direct_messages").select("conversation_id,sender_id,created_at,card").in("conversation_id", ids).gte("created_at", desde).order("created_at").order("id").range(a, b), 20_000);
    for (const m of filas) por.set(m.conversation_id, [...(por.get(m.conversation_id) ?? []), { sender: m.sender_id, at: m.created_at, card: m.card?.type ?? null }]);
  }
  return por;
}
const par = (cliente: string, pro: string) => `${cliente}|${pro}`;

export type PropuestaEnEspera = { id: string; project_id: string; professional_id: string; created_at: string; projects: { id: string; client_id: string; title: string | null } };
/** Proposals that wait for an answer in an open request: nobody chosen, not withdrawn, and the client has not written to that professional since. */
export async function propuestasEnEspera(db: Db, desde: number, antesDe: number): Promise<PropuestaEnEspera[]> {
  if (antesDe < desde) return [];
  const filas = (await todas<PropuestaEnEspera & { projects: unknown }>((a, b) => db.from("proposals")
    .select("id,project_id,professional_id,created_at,projects!inner(id,client_id,title,status,contact_mode,profiles:client_id(is_disabled))")
    .eq("status", "pending").is("withdrawn_at", null).eq("projects.status", "open").eq("projects.contact_mode", "proposals")
    .gte("created_at", iso(desde)).lte("created_at", iso(antesDe)).order("created_at").range(a, b)))
    .map((p) => ({ ...p, projects: uno<PropuestaEnEspera["projects"] & { profiles?: unknown }>(p.projects)! }))
    .filter((p) => p.projects && !uno<{ is_disabled?: boolean }>(p.projects.profiles)?.is_disabled);
  if (!filas.length) return [];
  const hilos = new Map<string, string>();
  for (const clientes of enPartes(filas.map((p) => p.projects.client_id))) {
    const pros = filas.filter((p) => clientes.includes(p.projects.client_id)).map((p) => p.professional_id);
    for (const algunos of enPartes(pros)) {
      const data = await todas<{ id: string; client_id: string; professional_id: string }>((a, b) => db.from("direct_conversations").select("id,client_id,professional_id").in("client_id", clientes).in("professional_id", algunos).order("id").range(a, b));
      for (const c of data) hilos.set(c.id, par(c.client_id, c.professional_id));
    }
  }
  const escritos = await mensajesDe(db, [...hilos.keys()], filas[0].created_at), ultimo = new Map<string, number>();
  for (const [id, lista] of escritos) {
    const de = hilos.get(id)!, cliente = de.split("|")[0];
    ultimo.set(de, Math.max(ultimo.get(de) ?? 0, ...lista.filter((m) => m.sender === cliente).map((m) => Date.parse(m.at))));
  }
  return filas.filter((p) => !((ultimo.get(par(p.projects.client_id, p.professional_id)) ?? 0) > Date.parse(p.created_at)));
}

export async function solicitudesSinContestar(db: Db, desde: number, ahora: number): Promise<Asunto[]> {
  const por = new Map<string, PropuestaEnEspera[]>();
  // Older than a month the request is already closed.
  for (const p of await propuestasEnEspera(db, Math.max(desde, ahora - 30 * DIA), ahora - LIMITES.respuesta)) por.set(p.project_id, [...(por.get(p.project_id) ?? []), p]);
  return [...por.values()].map((propuestas) => {
    const s = propuestas[0].projects, n = propuestas.length, de = titulo(s.title, "su solicitud");
    return {
      rule: "proposals", action: "sin_contestar", ref: s.id, episodio: "", persona: s.client_id,
      frase: n === 1 ? `Una propuesta para "${de}" espera su respuesta.` : `${n} propuestas para "${de}" esperan su respuesta.`,
      boton: n === 1 ? "Ver la propuesta" : "Ver las propuestas", ruta: `/solicitudes/${s.id}`,
    };
  });
}

type Empleo = Parameters<typeof duenoDeEmpleo>[0] & { id: string; title: string | null; status: string; updated_at: string | null; application_deadline: string | null };
export const camposDeEmpleo = async () => `id,title,status,updated_at,application_deadline,professionals!job_posts_employer_id_fkey(profile_id,is_banned,profiles(is_disabled))${await embedEmpleadorCliente("cuenta")}` as "*";
export const porVencer = (dia: string | null | undefined, ahora: number) => !dia || String(dia).slice(0, 10) >= diaCR(ahora);

/** Jobs with applications that nobody reviewed for a week. */
export async function empleosSinRevisar(db: Db, desde: number, ahora: number): Promise<Asunto[]> {
  if (ahora - LIMITES.empleo < desde) return [];
  const viejas = await todas<{ job_id: string }>((a, b) => db.from("job_applications").select("job_id,job_posts!inner(status)").eq("status", "submitted").eq("job_posts.status", "published")
    .gte("created_at", iso(desde)).lte("created_at", iso(ahora - LIMITES.empleo)).order("created_at").range(a, b));
  const asuntos: Asunto[] = [], campos = await camposDeEmpleo();
  for (const ids of enPartes(viejas.map((v) => v.job_id), 50)) {
    const [{ data: empleos, error }, postulaciones] = await Promise.all([
      db.from("job_posts").select(campos).in("id", ids),
      todas<Postulacion & { job_id: string; conversation_id: string | null }>((a, b) => db.from("job_applications").select("id,job_id,status,created_at,updated_at,conversation_id").in("job_id", ids).order("id").range(a, b)),
    ]);
    if (error) throw error;
    const mensajes = await mensajesDe(db, postulaciones.flatMap((p) => (p.conversation_id ? [p.conversation_id] : [])), iso(desde));
    for (const j of (empleos ?? []) as unknown as Empleo[]) {
      const dueno = duenoDeEmpleo(j), suyas = postulaciones.filter((p) => p.job_id === j.id);
      if (!dueno.profileId || autorNoDisponible(j) || j.status !== "published" || !porVencer(j.application_deadline, ahora)) continue;
      const escribio = suyas.flatMap((p) => (mensajes.get(p.conversation_id ?? "") ?? []).filter((m) => m.sender === dueno.profileId).map((m) => m.at));
      if (!preguntarPorEmpleo(suyas, [j.updated_at, ...escribio], desde, ahora)) continue;
      const nombre = titulo(j.title, "su empleo"), ruta = `/empleos/${j.id}/disponible`;
      asuntos.push({ rule: "jobs", action: "sigue_disponible", ref: j.id, episodio: "", persona: dueno.profileId, frase: `¿Sigue disponible "${nombre}"? Tiene postulaciones sin revisar hace una semana. Si no responde en 7 días, lo ponemos en pausa.`, boton: "Responder", ruta, aviso: avisoDe("empleo_disponible", nombre, ruta, { job_id: j.id }) });
    }
  }
  return asuntos;
}

/** Jobs and promotions whose last day passed since the last days. They already left the boards by their date: nothing of them is changed. */
export async function recienVencidas(db: Db, desde: number, ahora: number): Promise<Asunto[]> {
  const de = diaCR(ahora - 5 * DIA), hoy = diaCR(ahora);
  const [empleos, promociones] = await Promise.all([
    camposDeEmpleo().then((campos) => todas<Empleo>((a, b) => db.from("job_posts").select(campos).eq("status", "published").gte("application_deadline", de).lt("application_deadline", hoy).order("id").range(a, b))),
    todas<{ id: string; title: string; valid_until: string; professionals: unknown }>((a, b) => db.from("professional_offers").select("id,title,valid_until,professionals!inner(profile_id,is_banned,profiles(is_disabled))").eq("status", "published").gte("valid_until", de).lt("valid_until", hoy).order("id").range(a, b)),
  ]);
  const asuntos: Asunto[] = [];
  const poner = (ref: string, ultimo: string, persona: string, que: AvisoDeRegla, nombre: string, ruta: string, data: Record<string, unknown>, type?: string) => {
    const t = avisoDeRegla(que, nombre);
    asuntos.push({ rule: "expired", action: "vencido", ref, episodio: ultimo.slice(0, 10), persona, frase: `${t.title}. ${t.message}`, boton: t.boton, ruta, aviso: avisoDe(que, nombre, ruta, data, type) });
  };
  for (const j of empleos) {
    const dueno = duenoDeEmpleo(j);
    if (dueno.profileId && !autorNoDisponible(j) && vencioHaceNada(j.application_deadline, desde, ahora)) poner(j.id, j.application_deadline!, dueno.profileId, "empleo_vencido", titulo(j.title, "su empleo"), `/empleos/${j.id}/disponible`, { job_id: j.id });
  }
  for (const o of promociones) {
    const persona = uno<{ profile_id?: string }>(o.professionals)?.profile_id;
    if (persona && !autorNoDisponible(o) && vencioHaceNada(o.valid_until, desde, ahora)) poner(o.id, o.valid_until, persona, "promocion_vencida", titulo(o.title, "su promoción"), `/dashboard/profesional?mode=offer&tab=offers&etapa=cerradas&offer=${o.id}`, { offer_id: o.id }, "followed_professional_activity");
  }
  return asuntos;
}

/** Whoever sent a proposal three days ago and may already write by WhatsApp hears it, once. */
export async function whatsappAbiertos(db: Db, desde: number, ahora: number): Promise<Asunto[]> {
  const esperan = await propuestasEnEspera(db, Math.max(desde, ahora - 30 * DIA), ahora - LIMITES.whatsapp), asuntos: Asunto[] = [];
  if (!esperan.length) return asuntos;
  const nacieron = new Set((await Promise.all(enPartes(esperan.map((p) => p.project_id)).map((ids) => todas<{ project_id: string }>((a, b) => db.from("request_whatsapp_backup").select("project_id").in("project_id", ids).order("project_id").range(a, b))))).flat().map((f) => f.project_id));
  const suyas = esperan.filter((p) => nacieron.has(p.project_id)), dueno = new Map<string, string>();
  for (const ids of enPartes(suyas.map((p) => p.professional_id))) {
    const { data, error } = await db.from("professionals").select("id,profile_id").in("id", ids);
    if (error) throw error;
    for (const f of data ?? []) dueno.set(f.id, f.profile_id);
  }
  const ya = new Set((await hechos(db, "whatsapp_backup", suyas.map((p) => p.project_id))).map((h) => `${h.ref_id}|${h.person_id}`));
  for (const p of suyas) {
    const persona = dueno.get(p.professional_id);
    if (!persona || ya.has(`${p.project_id}|${persona}`) || await respaldoDeWhatsapp(db, { projectId: p.project_id, proId: p.professional_id, profileId: persona }, ahora) !== "puede") continue;
    const nombre = titulo(p.projects.title, "su solicitud"), ruta = `/solicitudes/${p.project_id}`, t = avisoDeRegla("whatsapp_abierto", nombre);
    asuntos.push({ rule: "whatsapp_backup", action: "whatsapp_abierto", ref: p.project_id, episodio: "", persona, frase: t.message, boton: t.boton, ruta, aviso: avisoDe("whatsapp_abierto", nombre, ruta, { project_id: p.project_id, project_title: nombre }, "proposal_received") });
  }
  return asuntos;
}

type Conversacion = { id: string; client_id: string; professional_id: string; professional_profile_id: string; project_id: string | null; proposal_id: string | null; subject: string | null; client_unread_count: number | null; professional_unread_count: number | null; client_deleted_at: string | null; professional_deleted_at: string | null; created_at: string };
const normal = (x: unknown) => String(x ?? "").trim().toLowerCase();
export type Seccion = "requests" | "jobs" | "offers";
export type HiloDePublicacion = { h: Conversacion; seccion: Seccion; ref: string | null };
/** The open conversations about a request, a job or a promotion with something since `ventana`. The rest of Mensajes is not looked at. */
export async function hilosDePublicaciones(db: Db, ventana: number): Promise<HiloDePublicacion[]> {
  const hilos = await todas<Conversacion>((a, b) => db.from("direct_conversations")
    .select("id,client_id,professional_id,professional_profile_id,project_id,proposal_id,subject,client_unread_count,professional_unread_count,client_deleted_at,professional_deleted_at,created_at")
    .eq("status", "open").gte("last_message_at", iso(ventana)).order("last_message_at", { ascending: false }).range(a, b), 2_000);
  const sinSolicitud = hilos.filter((h) => !h.project_id && !h.proposal_id), deEmpleo = new Map<string, string>(), titulos = new Map<string, { seccion: Seccion; ref: string }>();
  await Promise.all([
    ...enPartes(sinSolicitud.map((h) => h.id)).map(async (ids) => { for (const p of await todas<{ conversation_id: string; job_id: string }>((a, b) => db.from("job_applications").select("id,job_id,conversation_id").in("conversation_id", ids).order("id").range(a, b))) deEmpleo.set(p.conversation_id, p.job_id); }),
    // Written from a job or a promotion: the subject is its title.
    ...enPartes(sinSolicitud.map((h) => h.professional_id)).flatMap((ids) => ([["job_posts", "employer_id", "jobs"], ["professional_offers", "professional_id", "offers"]] as const).map(async ([tabla, de, seccion]) => {
      for (const f of await todas<Record<string, string>>((a, b) => db.from(tabla).select(`id,title,${de}`).in(de, ids).order("id").range(a, b))) titulos.set(`${f[de]}|${normal(f.title)}`, { seccion, ref: f.id });
    })),
  ]);
  return hilos.flatMap((h): HiloDePublicacion[] => {
    if (h.project_id || h.proposal_id) return [{ h, seccion: "requests", ref: h.project_id }];
    const empleo = deEmpleo.get(h.id), escrito = titulos.get(`${h.professional_id}|${normal(h.subject)}`);
    return empleo ? [{ h, seccion: "jobs", ref: empleo }] : escrito ? [{ h, ...escrito }] : [];
  });
}

/** Conversations about a request, a job or a promotion where somebody waits for an answer. */
export async function mensajesSinContestar(db: Db, desde: number, ahora: number): Promise<Asunto[]> {
  const ventana = Math.max(desde, ahora - 14 * DIA);
  if (ahora - LIMITES.respuesta < ventana) return [];
  const suyos = (await hilosDePublicaciones(db, ventana)).map((x) => x.h);
  const mensajes = await mensajesDe(db, suyos.map((h) => h.id), iso(ventana)), asuntos: Asunto[] = [], leidos: { h: Conversacion; persona: string }[] = [];
  const poner = (h: Conversacion, persona: string, leido: boolean) => {
    const de = titulo(h.subject, "una publicación");
    asuntos.push({ rule: "messages", action: "sin_contestar", ref: h.id, episodio: h.project_id ?? normal(h.subject).slice(0, 160), persona, frase: leido ? `Tiene un mensaje sin contestar sobre "${de}".` : `Tiene un mensaje sin leer sobre "${de}".`, boton: "Abrir la conversación", ruta: `/mensajes?conversation=${h.id}` });
  };
  for (const h of suyos) {
    const debe = quienDebeContestar({ cliente: h.client_id, profesional: h.professional_profile_id, sinLeerCliente: h.client_unread_count ?? 0, sinLeerProfesional: h.professional_unread_count ?? 0 }, mensajes.get(h.id) ?? [], ventana, ahora);
    if (!debe || (debe.persona === h.client_id ? h.client_deleted_at : h.professional_deleted_at)) continue;
    if (debe.leido) leidos.push({ h, persona: debe.persona }); else poner(h, debe.persona, false);
  }
  // Read and never answered: also looking at what is older than these days.
  for (const { h, persona } of leidos) {
    const { data, error } = await db.from("direct_messages").select("id").eq("conversation_id", h.id).eq("sender_id", persona).limit(1);
    if (error) throw error;
    if (!data?.length) poner(h, persona, true);
  }
  return asuntos;
}

/** Jobs paused in the last days: the e-mail to whoever published them. The notice was given with the pause (ronda-empleos.ts). */
export async function empleosPausados(db: Db, ahora: number): Promise<Asunto[]> {
  const pausas = await todas<{ ref_id: string; person_id: string; episode: string }>((a, b) => db.from("publication_round_log").select("ref_id,person_id,episode").eq("rule", "jobs").eq("action", "pausado").gte("at", iso(ahora - 4 * DIA)).order("at").range(a, b));
  const asuntos: Asunto[] = [], ya = new Set((await hechos(db, "jobs", pausas.map((p) => p.ref_id), ["confirmado"])).map((h) => h.ref_id));
  for (const ids of enPartes(pausas.map((p) => p.ref_id))) {
    const { data, error } = await db.from("job_posts").select("id,title,status").in("id", ids);
    if (error) throw error;
    for (const j of (data ?? []) as { id: string; title: string; status: string }[]) {
      if (j.status !== "paused" || ya.has(j.id)) continue;
      const nombre = titulo(j.title, "su empleo"), t = avisoDeRegla("empleo_pausado", nombre);
      asuntos.push({ rule: "jobs", action: "aviso_de_pausa", ref: j.id, episodio: "", persona: pausas.find((p) => p.ref_id === j.id)!.person_id, frase: `${t.title}. ${t.message}`, boton: t.boton, ruta: `/empleos/${j.id}/disponible` });
    }
  }
  return asuntos;
}

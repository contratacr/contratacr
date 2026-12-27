import { randomUUID } from "node:crypto";
import { TEXTO_MENSAJE_ELIMINADO } from "@/lib/direct-chat/deleted-message";
import { localizedNotificationCopy } from "@/lib/localized-notification";
import { alObjeto, enlaceDePush } from "@/lib/push/cola-enlace";
import { EN_OBJETO, esDirecto } from "@/lib/push/cola-reglas";
import { getFirebaseMessaging } from "@/lib/push/firebase-admin";
import { classifyFirebaseFailure, isPushDeliveryEnabled, pushRetryAt } from "@/lib/push/retry";
import { CHAT_TYPES, chunkPushItems, defaultRepository, defaultSender, PushWorkerError, type PushMulticastSender, type PushOutboxJob } from "@/lib/push/worker";
import { createAdminClient } from "@/lib/supabase/admin";

// The site's side of the push queue in Durable Objects (docs/infra/push-do.md). The database still notes every push in the
// same transaction as its notice, whoever writes it. What changes hands is each row, one by one, and it has one owner at a time:
//   1. reserve it, as always (claim: nobody else can take it);  2. offer it to the object, which does not send it yet;
//   3. close it in the database with EN_OBJETO;                  4. tell the object that it is now its own.
// Step 3 is the only moment that matters. Before it the database owns the push and may send it; after it, only the object.
const RESERVA_S = 300;
/** Older than any request can live, and less than the reservation: nobody takes one of these before it is set aside. */
const COLGADO_MS = 240_000;
const PRESUPUESTO_MS = 45_000;
const POR_TANDA = 25;
type Db = ReturnType<typeof createAdminClient>;
type Resumen = { claimed: number; delivered: number; suppressed: number; retried: number; failed: number };

/** Takes what is waiting in the database to the objects. null: this Worker has no binding, so the queue of always goes on. */
export async function entregarALosObjetos(tope: number): Promise<Resumen | null> {
  const enlace = await enlaceDePush();
  if (!enlace) return null;
  const db = createAdminClient(), reserva = `objeto-${randomUUID()}`, inicio = Date.now();
  const resumen: Resumen = { claimed: 0, delivered: 0, suppressed: 0, retried: 0, failed: 0 };
  await apartarColgados(db);

  const cerrar = async (job: PushOutboxJob, resultado: "delivered" | "suppressed" | "retry" | "failed", motivo: string | null) => {
    const { data, error } = await db.rpc("finish_notification_push_outbox", {
      p_outbox_id: job.id, p_worker_id: reserva, p_outcome: resultado, p_deliveries: [], p_error: motivo,
      p_available_at: resultado === "retry" ? pushRetryAt(job.attempts) : null,
    });
    if (error) throw new PushWorkerError("push_outbox_finish_failed");
    return data === true;
  };
  const otraVez = async (job: PushOutboxJob, motivo: string) => {
    const agotado = job.attempts >= job.max_attempts;
    resumen[agotado ? "failed" : "retried"] += 1;
    await cerrar(job, agotado ? "failed" : "retry", motivo);
  };

  while (resumen.claimed < tope && Date.now() - inicio < PRESUPUESTO_MS) {
    const { data, error } = await db.rpc("claim_notification_push_outbox", { p_worker_id: reserva, p_limit: Math.min(POR_TANDA, tope - resumen.claimed), p_lease_seconds: RESERVA_S });
    if (error) throw new PushWorkerError("push_outbox_claim_failed");
    const jobs = (data ?? []) as PushOutboxJob[];
    if (!jobs.length) break;
    resumen.claimed += jobs.length;
    // Most accounts have no phone registered: their object is never woken.
    const [telefonos, filas] = await Promise.all([
      db.from("user_push_tokens").select("user_id").in("user_id", [...new Set(jobs.map((j) => j.user_id))]).eq("transport", "fcm").eq("is_active", true),
      db.from("notification_push_outbox").select("id,created_at").in("id", jobs.map((j) => j.id)),
    ]);
    const conTelefono = new Set((telefonos.data ?? []).map((t) => t.user_id as string));
    const nacio = new Map((filas.data ?? []).map((f) => [f.id as string, Date.parse(f.created_at as string)]));
    await Promise.all(jobs.map(async (job) => {
      const nacida = nacio.get(job.id);
      if (telefonos.error || filas.error) return otraVez(job, "push_tokens_read_failed");
      if (!nacida || !job.notification_id || !conTelefono.has(job.user_id)) { resumen.suppressed += 1; await cerrar(job, "suppressed", null); return; }
      const push = { envio: job.id, aviso: job.notification_id, persona: job.user_id, nacio: nacida };
      // Offering again is harmless: one slow answer (an object just waking up) must not cost the half minute of a retry and the next run.
      const ofrecer = () => alObjeto(enlace, job.user_id, (objeto) => objeto.ofrecer(push));
      try { await ofrecer().catch(ofrecer); } catch { return otraVez(job, "objeto_sin_respuesta"); }
      // False: the reservation was lost and somebody else owns the row. The object forgets the offer when it asks.
      if (!(await cerrar(job, "delivered", EN_OBJETO))) return;
      resumen.delivered += 1;
      // If this call is lost, the object asks a minute later.
      await alObjeto(enlace, job.user_id, (objeto) => objeto.confirmar(job.id)).catch(() => {});
    }));
  }
  return resumen;
}

/** Reserved by the queue of always and never finished: it may have been sent, so nobody sends it again. */
async function apartarColgados(db: Db) {
  const antes = new Date(Date.now() - COLGADO_MS).toISOString();
  const { data, error } = await db.from("notification_push_outbox").select("id,locked_by").eq("status", "processing").lt("locked_at", antes).not("locked_by", "like", "objeto-%").limit(100);
  if (error) throw new PushWorkerError("push_outbox_claim_failed");
  for (const fila of data ?? []) {
    const ahora = new Date().toISOString();
    const { error: fallo } = await db.from("notification_push_outbox").update({ status: "failed", last_error: "dudoso", locked_at: null, locked_by: null, completed_at: ahora, updated_at: ahora })
      .eq("id", fila.id).eq("status", "processing").eq("locked_by", fila.locked_by as string);
    if (fallo) throw new PushWorkerError("push_outbox_claim_failed");
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Pedido = { accion?: unknown; envio?: unknown; aviso?: unknown; persona?: unknown; saltar?: unknown; estado?: unknown };

/** What an object asks, behind the secret of the queue. The answers carry identifiers and states: never a token or a text. */
export async function atenderObjeto(pedido: Pedido, enviarATelefonos: PushMulticastSender = defaultSender): Promise<Record<string, unknown>> {
  const id = (x: unknown) => (typeof x === "string" && UUID.test(x) ? x : null);
  const envio = id(pedido.envio), db = createAdminClient();
  if (!envio) return {};
  if (pedido.accion === "consultar") {
    const { data, error } = await db.from("notification_push_outbox").select("status,last_error").eq("id", envio).maybeSingle();
    return { dueno: error || data?.status === "processing" ? null : data?.status === "delivered" && data.last_error === EN_OBJETO };
  }
  if (pedido.accion === "anotar") {
    const estado = String(pedido.estado);
    if (["dudoso", "fallido", "caducado"].includes(estado)) await anotar(db, envio, estado === "caducado" ? "suppressed" : "failed", estado);
    return { anotado: true };
  }
  const aviso = id(pedido.aviso), persona = id(pedido.persona);
  if (pedido.accion !== "enviar" || !aviso || !persona) return {};
  if (!isPushDeliveryEnabled()) return { sinAtender: true };
  return enviar(db, { envio, aviso, persona, saltar: new Set(Array.isArray(pedido.saltar) ? pedido.saltar : []) }, enviarATelefonos);
}

/** For the panel (Salud): what the object ended without reaching anybody. */
async function anotar(db: Db, envio: string, status: "suppressed" | "failed", motivo: string) {
  await db.from("notification_push_outbox").update({ status, last_error: motivo, updated_at: new Date().toISOString() }).eq("id", envio).eq("last_error", EN_OBJETO);
}

/** Nobody knows whether these reached the phone: they are not repeated. */
const SIN_SABER = new Set(["messaging/app/network-timeout", "messaging/app/network-error", "messaging/unknown-error", "messaging/internal-error"]);

type Telefono = { id: string; token: string; locale?: string | null };
type Noticia = { type: string; title: string; message: string; data: Record<string, unknown> | null; read: boolean };
type Leido = { noticia: Noticia | null; cuenta: { role: string | null; is_disabled: boolean | null } | null; registrados: Telefono[]; foto(actor: unknown): Promise<string | null> };

async function leerPorPartes(db: Db, aviso: string, persona: string, repositorio: ReturnType<typeof defaultRepository>): Promise<Leido | "fallo"> {
  const [leido, cuenta, registrados] = await Promise.all([
    db.from("notifications").select("type,title,message,data,read").eq("id", aviso).eq("user_id", persona).maybeSingle(),
    db.from("profiles").select("role,is_disabled").eq("id", persona).maybeSingle(),
    repositorio.activeFcmTokens(persona),
  ]);
  if (leido.error || cuenta.error) return "fallo";
  return { noticia: leido.data as Noticia | null, cuenta: cuenta.data, registrados, foto: async (actor) => {
    if (typeof actor !== "string") return null;
    const { data } = await db.from("profiles").select("avatar_url").eq("id", actor).maybeSingle();
    return (data?.avatar_url as string | null | undefined) ?? null;
  } };
}
/** The same in one question (923), for a push that D1 gave to its object. It also says whether it is really of the object: `ajeno`, the queue has it, or its notice is gone. */
async function preguntar(db: Db, { envio, aviso, persona }: { envio: string; aviso: string; persona: string }): Promise<Leido | "fallo" | "ajeno" | "sin_funcion"> {
  const { data, error } = await db.rpc("push_ask", { p_push: envio, p_notice: aviso, p_person: persona });
  if (error) return ["PGRST202", "42883"].includes(error.code ?? "") ? "sin_funcion" : "fallo";
  const r = data as { own?: boolean; role: string | null; closed: boolean; notice: Noticia; photo: string | null; phones: Telefono[] } | null;
  if (typeof r?.own !== "boolean") return "fallo";
  if (!r.own) return "ajeno";
  return { noticia: r.notice, cuenta: { role: r.role, is_disabled: r.closed }, registrados: r.phones.filter((t) => typeof t.token === "string" && t.token.length > 10), foto: async () => r.photo };
}

async function enviar(db: Db, { envio, aviso, persona, saltar }: { envio: string; aviso: string; persona: string; saltar: Set<unknown> }, enviarATelefonos: PushMulticastSender) {
  const repositorio = defaultRepository();
  const callar = async (motivo: string) => { await anotar(db, envio, "suppressed", motivo).catch(() => {}); return { suprimido: motivo }; };
  let telefonos, noticia, foto: string | null = null;
  try {
    if (enviarATelefonos === defaultSender) getFirebaseMessaging(); // without its credentials nothing leaves: say so before starting
    const leido = esDirecto(envio) ? await preguntar(db, { envio, aviso, persona }) : await leerPorPartes(db, aviso, persona, repositorio);
    if (typeof leido === "string") return leido === "ajeno" ? { suprimido: "de_la_cola" } : leido === "sin_funcion" ? { sinAtender: true } : { antes: true };
    noticia = leido.noticia;
    const datos = (noticia?.data ?? null) as Record<string, unknown> | null;
    // Everything the queue of always looked at, and the account. A chat that was read or deleted takes its notice with it (806).
    if (!noticia) return callar("sin_aviso");
    if (!leido.cuenta || leido.cuenta.is_disabled) return callar("cuenta_cerrada");
    if (datos?.admin_attention === true && leido.cuenta.role !== "admin") return callar("sin_permiso");
    if (CHAT_TYPES.has(noticia.type) && (noticia.read === true || noticia.message === TEXTO_MENSAJE_ELIMINADO)) return callar("ya_no_aplica");
    telefonos = leido.registrados.filter((t) => !saltar.has(t.id));
    if (!telefonos.length) return callar("sin_telefono");
    foto = await leido.foto(datos?.actor_profile_id);
  } catch { return { antes: true }; }

  const resultado: { id: string; como: "llego" | "duda" | "reintentar" | "rechazado" }[] = [], bajas: string[] = [];
  for (const locale of ["es", "en"] as const) for (const tanda of chunkPushItems(telefonos.filter((t) => (t.locale === "en") === (locale === "en")))) {
    const copia = localizedNotificationCopy({ type: noticia.type, title: noticia.title, message: noticia.message, data: noticia.data }, locale);
    const respuestas = await enviarATelefonos({ tokens: tanda.map((t) => t.token), title: copia.title, body: copia.message, data: noticia.data, notificationId: aviso, type: noticia.type, locale, imageUrl: foto }).catch(() => []);
    tanda.forEach((telefono, i) => {
      const respuesta = respuestas[i];
      if (respuesta?.success) { resultado.push({ id: telefono.id, como: "llego" }); return; }
      const fallo = classifyFirebaseFailure(respuesta?.errorCode);
      if (fallo.invalidToken) bajas.push(telefono.id);
      resultado.push({ id: telefono.id, como: SIN_SABER.has(fallo.code) ? "duda" : fallo.retryable ? "reintentar" : "rechazado" });
    });
  }
  await repositorio.deactivateTokens(bajas).catch(() => {});
  return { telefonos: resultado };
}

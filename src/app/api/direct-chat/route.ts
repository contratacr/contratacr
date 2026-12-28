import { cuentaCerrada } from "@/lib/direct-chat/cuenta-cerrada";
import { fileBucket } from "@/lib/files";
import { attachmentUrl, CHAT_BUCKET as ATTACHMENT_BUCKET } from "@/lib/files/access";
import { CONTACT_PAUSED_TEXT } from "@/lib/contact/no-response";
import { contactPaused } from "@/lib/contact/no-response-server";
import { contactAvailability, copiedAvailability, onlyBlocked, requestArrivesInMessages, writesFromTheWeb } from "@/lib/direct-chat/availability";
import { duracionValida, llaveEsDeLaConversacion, vistaPreviaVoz } from "@/lib/direct-chat/voz";
import { borrarNotasDeVoz, hostDelProyecto } from "@/lib/direct-chat/voz-r2";
import { NextResponse } from "next/server";
import { idiomaDeLaPeticion, mensajeDeError } from "@/lib/api-errors";
import { respuestaDeFallo } from "@/lib/api-failure";
import { businessNameOnly } from "@/lib/professionals/public-name";
import { projectForProfessional } from "@/lib/projects/project-access-server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { livePerson } from "@/lib/session/gateway";
import { createAdminClient } from "@/lib/supabase/admin";
import { limitTrimmedText } from "@/lib/text-limits";
import { keyOfAnotherMessage, sendDirectMessage, sendKey, surelyNotSaved } from "@/lib/direct-chat/envio";
import { anotarBloqueo, quitarBloqueo } from "@/lib/direct-chat/bloqueo";
import { bloquearEnObjeto, compararConObjeto } from "@/lib/direct-chat/objeto";
import { cambiarPrimeroEnObjeto, conLoQueEspera, conversacionConLoQueEspera, loQueEspera, objetoPrimero, vaciar } from "@/lib/direct-chat/buzon";
import { trasEnviar } from "@/lib/direct-chat/tras-enviar";
import { conversacionesSinLeer, sumarMensajesSinLeer } from "@/lib/direct-chat/unread-count";
import { bandejaDeLaCopia, COLUMNS, copiaPedida, cuentaQueNoLee, hiloDeLaCopia } from "@/lib/direct-chat/copia";
import { porMarcar, relecturaCorta, sinFila, visibles as losVisibles } from "@/lib/direct-chat/relectura";
import { listaDeLaCopia, type ListaDeLaCopia } from "@/lib/direct-chat/lista-copia";
import { bloqueadasConLoQueEspera, bloqueadasEnCamino, compararLista, esperaEnLista, listaConLoQueEspera, masAbajo } from "@/lib/direct-chat/lista-en-espera";
import { anunciarCambio, cambiandoHilo, hiloDelObjeto, hilosEnObjeto } from "@/lib/direct-chat/hilo-objeto";
import { quienesConfirman } from "@/lib/direct-chat/objeto-reglas";
import { conversacionParaEscribir } from "@/lib/direct-chat/permiso-copia";
import { avisarCambio, cambioHecho, sinLeerDeLaCopia, type Aviso } from "@/lib/direct-chat/sin-leer-copia";
import { refreshAreas, writeArea } from "@/lib/data-d1";
import { validateDirectMessage } from "@/lib/moderation/messages";
import { quarantinedPaths } from "@/lib/moderation/files";

// Web and native share moderation, conversations and recipient-based alerts.

import { usersWithFreshPush } from "@/lib/direct-chat/outside-app-notify";
import { despuesDeResponder } from "@/lib/after-response";
import { areaEncendida } from "@/lib/realtime/areas-server";
import { avisar, avisarBandeja, avisarMensaje } from "@/lib/realtime/emitir";
import { invitarAResenaAhora } from "@/lib/notifications/invitar-ahora";
import { autorNoDisponible } from "@/lib/jobs/empleador";

type ConversationRow = {
  id: string;
  client_id: string;
  professional_id: string;
  professional_profile_id: string;
  project_id?: string | null;
  proposal_id?: string | null;
  subject?: string | null;
  status?: "open" | "archived" | "blocked";
  client_archived_at?: string | null;
  professional_archived_at?: string | null;
  client_deleted_at?: string | null;
  professional_deleted_at?: string | null;
  [key: string]: unknown;
};
type DirectAttachment = {
  path: string;
  name: string;
  type: string;
  size: number;
  url?: string | null;
};
type DirectMessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  attachment_urls?: unknown;
  read_at?: string | null;
  created_at: string;
  edited_at?: string | null;
  deleted_at?: string | null;
  reply_to_id?: string | null;
  card?: Record<string, unknown> | null;
  message_type?: string | null;
  voice_key?: string | null;
  voice_duration_ms?: number | null;
};

const MAX_ATTACHMENTS = 3;
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const ALLOWED_ATTACHMENT_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

const NO_SE_ENVIO = { es: "No se pudo enviar el mensaje. Inténtelo de nuevo.", en: "The message could not be sent. Please try again." };

/** A retry gives back a message that may have been read since: whether that is shown is only for the reading of the conversation. */
const sinVisto = (m: DirectMessageRow) => ("read_at" in m ? { ...m, read_at: null } : m);

// CONFIRMACIONES DE LECTURA, recíprocas (migración 226). Quien las apagó no marca «visto» lo que lee, y quien habla con
// alguien que las apagó —o las apagó él— no ve el «visto» de sus mensajes. Si no se sabe de los dos (`seSabe`), ni se marca ni se muestra
// en esta respuesta, y nada de eso se guarda: la próxima lectura lo vuelve a preguntar.
async function confirmaciones(db: ReturnType<typeof createAdminClient>, userId: string, otraParte: string) {
  const partes = [userId, otraParte] as const;
  const { data, error } = await db.from("profiles").select("id, confirmaciones_de_lectura").in("id", [...partes]);
  const confirman = error ? null : quienesConfirman(data, partes);
  const [marcoVisto, otraConfirma] = confirman ?? [false, false];
  return { seSabe: confirman !== null, marcoVisto, otraConfirma, veoVistos: marcoVisto && otraConfirma };
}

// The copy in D1 learns of a send right after the answer; it never delays nor fails it (docs/infra/chat-d1.md).
// `aviso`: who had been told that their unread number was about to change (docs/infra/sin-leer-d1.md).
const copiarChat = (aviso: Aviso = null) => despuesDeResponder(aviso ? cambioHecho(aviso, true) : refreshAreas("chat"), "direct-chat:copia");

async function currentUser() {
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  return user && !(await cuentaCerrada(user)) ? user : null;
}

/** The conversation to which this person writes. `copiada`: D1 said that it is theirs and open; whoever does not go on through its object reads it again (`enVivo`). */
async function paraEscribir(db: ReturnType<typeof createAdminClient>, id: string, userId: string) {
  const enVivo = async () => (await db.from("direct_conversations").select("*").eq("id", id).maybeSingle()).data as ConversationRow | null;
  return { ...await conversacionParaEscribir(id, userId, enVivo), enVivo };
}

function participant(row: ConversationRow, userId: string) {
  return row.client_id === userId || row.professional_profile_id === userId;
}

function normalizeAttachments(value: unknown, conversationId: string, senderId: string): DirectAttachment[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MAX_ATTACHMENTS).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const path = typeof raw.path === "string" ? raw.path : "";
    const name = typeof raw.name === "string" ? raw.name.slice(0, 120) : "archivo";
    const type = typeof raw.type === "string" ? raw.type : "";
    const size = typeof raw.size === "number" ? raw.size : Number(raw.size ?? 0);
    const expectedPrefix = `${conversationId}/${senderId}/`;
    if (!path.startsWith(expectedPrefix) || !ALLOWED_ATTACHMENT_TYPES.has(type) || !Number.isFinite(size) || size <= 0 || size > MAX_ATTACHMENT_BYTES) return [];
    return [{ path, name, type, size }];
  });
}

/** `deUnaVez` (relectura.ts): the files held back are asked once for the whole conversation, not once per message. Same answer. */
async function signMessageAttachments(db: ReturnType<typeof createAdminClient>, rows: DirectMessageRow[], deUnaVez = false) {
  const porFila = rows.map((row) => normalizeAttachments(row.attachment_urls, row.conversation_id, row.sender_id));
  let retenidos: Set<string> | null = null;
  if (deUnaVez) {
    const rutas = [...new Set(porFila.flat().map((a) => a.path))];
    retenidos = new Set();
    for (let i = 0; i < rutas.length; i += 100) for (const ruta of await quarantinedPaths(db, ATTACHMENT_BUCKET, rutas.slice(i, i + 100))) retenidos.add(ruta);
  }
  return Promise.all(rows.map(async (row, i) => {
    const refs = porFila[i]!;
    if (!refs.length) return { ...row, attachment_urls: [] };
    const quarantined = retenidos ?? await quarantinedPaths(db,ATTACHMENT_BUCKET,refs.map(a=>a.path));
    const signed = await Promise.all(refs.map(async (attachment) => {
      if(quarantined.has(attachment.path)) return { ...attachment,url:null };
      const own = attachmentUrl(ATTACHMENT_BUCKET, attachment.path);
      if (own) return { ...attachment, url: own };
      const { data } = await fileBucket(db, ATTACHMENT_BUCKET).createSignedUrl(attachment.path, 60 * 60);
      return { ...attachment, url: data?.signedUrl ?? null };
    }));
    return { ...row, attachment_urls: signed };
  }));
}

// La columna `contexts` llega con la migración 188: hasta que esté aplicada, el
// chat sigue funcionando sin ella y simplemente no acumula orígenes.
function missingContextsColumn(error: { code?: string; message?: string } | null | undefined) {
  const message = error?.message ?? "";
  return error?.code === "42703" || message.includes("contexts");
}

function missingParticipantDeleteColumns(error: { code?: string; message?: string } | null | undefined) {
  const message = error?.message ?? "";
  return error?.code === "42703" || message.includes("client_deleted_at") || message.includes("professional_deleted_at");
}

/** `copiado`: what it would ask, already read from the copy with the list (lista-copia.ts). */
async function enrichConversations(db: ReturnType<typeof createAdminClient>, rows: ConversationRow[], copiado?: Omit<ListaDeLaCopia, "sinRecibir">) {
  if (!rows.length) return [];
  const clientIds = [...new Set(rows.map((row) => row.client_id))];
  // Un hilo puede arrastrar varios orígenes (una solicitud, luego un proyecto…).
  const listaContextos = (row: ConversationRow) => (Array.isArray(row.contexts) ? row.contexts as Array<Record<string, unknown>> : []);
  const projectIds = [...new Set(rows.flatMap((row) => [
    ...(row.project_id ? [row.project_id] : []),
    ...listaContextos(row).flatMap((ctx) => (ctx.projectId ? [String(ctx.projectId)] : [])),
  ]))];
  const proposalIds = [...new Set(rows.flatMap((row) => [
    ...(row.proposal_id ? [row.proposal_id] : []),
    ...listaContextos(row).flatMap((ctx) => (ctx.proposalId ? [String(ctx.proposalId)] : [])),
  ]))];
  const [clientsResult, projectsResult, proposalsResult] = copiado ? [{ data: copiado.clientes }, { data: copiado.solicitudes }, { data: copiado.propuestas }] : await Promise.all([
    db.from("profiles").select("id, full_name, avatar_url").in("id", clientIds),
    projectIds.length ? db.from("projects").select("id, title, status").in("id", projectIds) : Promise.resolve({ data: [] }),
    proposalIds.length ? db.from("proposals").select("id, status").in("id", proposalIds) : Promise.resolve({ data: [] }),
  ]);
  const clients = new Map((clientsResult.data ?? []).map((row) => [row.id, row]));
  const projects = new Map((projectsResult.data ?? []).map((row) => [row.id, row]));
  const proposals = new Map((proposalsResult.data ?? []).map((row) => [row.id, row]));
  const withPush = copiado?.conApp ?? await usersWithFreshPush(db, rows.flatMap((row) => [row.client_id, row.professional_profile_id]));
  return rows.map((row) => {
    const professionalHasApp = withPush.has(row.professional_profile_id);
    const joined = row.professionals as { whatsapp?: string | null; is_banned?: boolean | null; business_name?: string | null; public_business_name_only?: boolean | null; profiles?: { full_name?: string | null; avatar_url?: string | null; is_disabled?: boolean | null } | null } | null | undefined;
    const suspended = autorNoDisponible({ professionals: joined });
    const { whatsapp, is_banned: _suspended, public_business_name_only: _businessOnly, ...professionalPublic } = joined ?? {};
    void _businessOnly; void _suspended;
    // Whether the account is closed stays in the server.
    if (professionalPublic.profiles) { const { is_disabled: _closed, ...person } = professionalPublic.profiles; void _closed; professionalPublic.profiles = person; }
    // "Show only the business name": the other side of the chat receives that name, not the person's.
    const onlyBusiness = businessNameOnly(joined);
    if (onlyBusiness && professionalPublic.profiles) professionalPublic.profiles = { ...professionalPublic.profiles, full_name: onlyBusiness };
    return {
    ...row,
    professionals: joined ? professionalPublic : row.professionals,
    client_has_app: withPush.has(row.client_id),
    professional_has_app: professionalHasApp,
    // The client can always follow up on WhatsApp (owner 2026-12-23); the web already gives this number to whoever asks.
    // Never in a blocked conversation, nor the one of a professional who is suspended or closed their account (/api/contact/whatsapp-link).
    professional_whatsapp: row.status === "blocked" || suspended ? null : (whatsapp ?? null),
    client_profile: clients.get(row.client_id) ?? null,
    context: row.project_id
      ? { type: row.proposal_id ? "proposal" : "project", ...(projects.get(row.project_id) ?? {}), proposal_status: row.proposal_id ? proposals.get(row.proposal_id)?.status : null }
      : { type: "profile", title: row.subject ?? null, status: "open" },
    contexts: listaContextos(row).map((ctx) => {
      const projectId = ctx.projectId ? String(ctx.projectId) : null;
      const proposalId = ctx.proposalId ? String(ctx.proposalId) : null;
      const project = projectId ? projects.get(projectId) : null;
      return {
        type: proposalId ? "proposal" : projectId ? "project" : "profile",
        projectId,
        proposalId,
        title: (project?.title as string | undefined)
          || (ctx.title ? String(ctx.title) : null),
        status: (project?.status as string | undefined) || null,
        at: ctx.at ? String(ctx.at) : null,
      };
    }),
    };
  });
}

/** Not the ones that this person does not see any more. */
const siguen = (ids: string[], filas: readonly { id: string }[]) => ids.filter((id) => filas.some((c) => c.id === id));
function marcarRecibidos(db: ReturnType<typeof createAdminClient>, userId: string, conversationIds: string[]) {
  if (!conversationIds.length) return;
  const ahora = Date.now();
  const marcar = db.from("direct_messages")
    .update({ delivered_at: new Date(ahora).toISOString() })
    .in("conversation_id", conversationIds)
    .neq("sender_id", userId)
    .is("delivered_at", null);
  // Whose messages were just delivered, only to tell them (docs/infra/tiempo-real-do.md).
  // And whose object keeps them still without that tick: only the conversations where one was really marked.
  despuesDeResponder(areaEncendida("chat") || hilosEnObjeto() ? Promise.resolve(marcar.select("conversation_id, sender_id")).then(async ({ data }) => {
    const de = new Map((data ?? []).map((m) => [String(m.conversation_id), String(m.sender_id)]));
    await Promise.all([...de.keys()].map(async (c) => (await anunciarCambio(c))()));
    for (const [c, persona] of de) avisar(persona, { tema: "chat", que: "recibido", c, a: ahora });
  }) : Promise.resolve(marcar), "direct-chat:recibido");
}

type Leido = DirectMessageRow & { delivered_at?: string | null };
/** What opening a conversation says: to whom, only of what really changed (this route also runs because of a signal, and must not answer it with another); and up to which
 * message, the last one that this person was given. `todos`, also the ones they hid. */
function alAbrir(c: ConversationRow, userId: string, todos: Leido[], visibles: Leido[], sinLeer: unknown, veoVistos: boolean) {
  const nuevos = visibles.filter((m) => m.sender_id !== userId), visto = veoVistos && nuevos.some((m) => !m.read_at);
  return {
    avisa: { otra: visto ? "visto" as const : nuevos.some((m) => !m.delivered_at) ? "recibido" as const : undefined, suya: Number(sinLeer ?? 0) > 0 },
    hasta: todos.at(-1)?.created_at ?? (c.last_message_at as string | null) ?? new Date().toISOString(),
  };
}

export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const db = createAdminClient();
  const searchParams = new URL(req.url).searchParams;
  // ¿QUÉ PROFESIONALES TIENEN LA APP? De eso depende el botón de contacto en la
  // app: «Mensaje» (el chat) si el profesional la tiene, «WhatsApp» si no. Al
  // lanzar casi nadie la tiene, y mandar al cliente a un chat que el otro no
  // abre era la peor primera experiencia. Se pregunta por varios a la vez: una
  // búsqueda pinta muchas tarjetas y cada una necesita saberlo antes de pintar
  // su botón, no al tocarlo.
  //
  // EL BLOQUEO MANDA ANTES QUE LA SALIDA A WHATSAPP. Si esta persona tiene una
  // conversación bloqueada con el profesional, el botón es el chat, tenga o no
  // la app el otro: ahí está la explicación y el botón de deshacerlo. Mandarla a
  // WhatsApp sería esquivar el bloqueo por otra puerta.
  const conApp = searchParams.get("conApp");
  if (conApp) {
    const ids = [...new Set(conApp.split(",").map((v) => v.trim()).filter(Boolean))].slice(0, 60);
    // From a request, a job or a promotion: whoever only uses the web writes by WhatsApp (reglas-de-publicaciones.md).
    if (searchParams.get("en") === "publicacion") {
      try {
        if (await writesFromTheWeb(user.id)) return NextResponse.json({ conApp: await onlyBlocked(user.id, ids) }, { headers: { "Cache-Control": "private, no-store" } });
      } catch { return NextResponse.json({ error: "contact-availability-unavailable" }, { status: 503 }); }
    }
    const copiado = await copiedAvailability(user.id, ids);
    if (copiado) return NextResponse.json({ conApp: copiado }, { headers: { "Cache-Control": "private, no-store" } });
    const { data: filas, error } = await db.from("professionals").select("id, profile_id").in("id", ids);
    try {
      if (error) throw error;
      const recipients = ids.map(id => ({ id, profileId: filas?.find(row => row.id === id)?.profile_id }));
      return NextResponse.json({ conApp: await contactAvailability(user.id, recipients) }, { headers: { "Cache-Control": "private, no-store" } });
    } catch {
      return NextResponse.json({ error: "contact-availability-unavailable" }, { status: 503 });
    }
  }
  // «Solicitar cotización»: ¿llega a Mensajes o se abre WhatsApp? Solo un sí o un no.
  const cotizar = searchParams.get("cotizar");
  if (cotizar) {
    if (!/^[0-9a-f-]{36}$/i.test(cotizar)) return NextResponse.json({ error: "invalid-professional" }, { status: 400 });
    try {
      return NextResponse.json({ mensajes: await requestArrivesInMessages(user.id, cotizar) }, { headers: { "Cache-Control": "private, no-store" } });
    } catch {
      return NextResponse.json({ error: "contact-availability-unavailable" }, { status: 503 });
    }
  }
  // With the copy on (CHAT_D1_READ), a closed account or a missing second factor reads nothing, from either place.
  const rechazo = await cuentaQueNoLee(req);
  if (rechazo) return rechazo;
  const porCopia = copiaPedida(searchParams);
  const id = searchParams.get("id");
  if (id) {
    // Asked beside the first read, so it adds no wait; it is only looked at after the permission below (docs/infra/mensajes-relectura.md).
    const cortaPedida = relecturaCorta();
    // Only the messages of a conversation that is already on screen: from its object while nobody has changed it (docs/infra/mensajes-do.md, section 11).
    // First, so that one that reaches Supabase meanwhile is in one of the two places.
    const espera = await loQueEspera(db, id, user.id);
    const hilo = sinFila(searchParams) && await cortaPedida ? await hiloDelObjeto(id, user.id) : null;
    if (hilo?.mensajes) {
      const vistos = hilo.vistos === true;
      const visibles = (hilo.mensajes as unknown as DirectMessageRow[]).map((m) => (!vistos && m.sender_id === user.id ? { ...m, read_at: null } : m));
      return NextResponse.json({ messages: await signMessageAttachments(db, conLoQueEspera(visibles, espera, user.id), true), vistos });
    }
    // With something new, from the copy too: what was read goes first to its object (docs/infra/mensajes-do.md, section 18).
    const abrir = process.env.CHAT_CHECK_D1 === "1" && objetoPrimero() ? await import("@/lib/direct-chat/abrir-copia") : null;
    const copia = await abrir?.abrirDeLaCopia(db, id, user.id, !(await cortaPedida && sinFila(searchParams)));
    let sinObjeto = false;
    if (copia?.modo === "on") {
      const suya = conversacionConLoQueEspera(copia.conversacion as ConversationRow, espera, user.id);
      if (suya?.status === "open" && participant(suya, user.id)) {
        const { seSabe, marcoVisto, veoVistos } = await confirmaciones(db, user.id, suya.client_id === user.id ? suya.professional_profile_id : suya.client_id);
        const todos = copia.mensajes as Leido[], suyos = losVisibles(todos, user.id) as Leido[];
        const { avisa, hasta } = alAbrir(suya, user.id, todos, suyos, suya.client_id === user.id ? suya.client_unread_count : suya.professional_unread_count, veoVistos);
        const primero = !seSabe ? undefined : await cambiarPrimeroEnObjeto(db, suya, user.id, { tipo: "leido", datos: { visto: marcoVisto, avisa, hasta } });
        if (primero && !primero.error) {
          const visibles = suyos.map((m) => ({ ...Object.fromEntries(COLUMNS.map((k) => [k, m[k as keyof Leido]])), ...(!veoVistos && m.sender_id === user.id ? { read_at: null } : {}) }) as Leido);
          return NextResponse.json({ conversation: copia.lista ? (await enrichConversations(db, [suya], copia.lista))[0] : undefined, messages: await signMessageAttachments(db, conLoQueEspera(visibles, espera, user.id), true), vistos: veoVistos });
        }
        // Not through its object: all of it as always, without waiting for the object again.
        sinObjeto = primero === null;
      }
    }
    const { data } = await db.from("direct_conversations")
      .select("*, professionals(id, slug, business_name, public_business_name_only, whatsapp, is_banned, profiles(full_name, avatar_url, is_disabled))")
      .eq("id", id).maybeSingle();
    const corta = await cortaPedida;
    const conversation = data ? conversacionConLoQueEspera(data as ConversationRow, espera, user.id) : null;
    const deletedForParticipant = conversation && (conversation.client_id === user.id
      ? conversation.client_deleted_at
      : conversation.professional_deleted_at);
    if (deletedForParticipant) return NextResponse.json({ error: mensajeDeError(req, { es: "Conversación no encontrada", en: "Conversation not found" }) }, { status: 404 });
    if (!conversation || !participant(conversation, user.id)) return NextResponse.json({ error: mensajeDeError(req, { es: "Conversación no encontrada", en: "Conversation not found" }) }, { status: 404 });
    const otraParte = conversation.client_id === user.id ? conversation.professional_profile_id : conversation.client_id;
    // The browser has this row in its list and asks only for the messages: the names and the notices of the row are not asked again.
    const conFila = !(corta && sinFila(searchParams));
    const fila = async () => (conFila ? (await enrichConversations(db, [conversation]))[0] : undefined);
    // The history from the copy: only when opening it would mark nothing, so this answer writes nothing (chat-d1.md).
    if (porCopia && !hilo?.llenar) {
      const { seSabe, marcoVisto, veoVistos } = await confirmaciones(db, user.id, otraParte);
      const copiados = seSabe ? await hiloDeLaCopia(conversation, user.id, marcoVisto, veoVistos) : null;
      if (copiados) {
        const enriched = await fila();
        const visibles = (copiados as unknown as DirectMessageRow[]).map((m) => (!veoVistos && m.sender_id === user.id ? { ...m, read_at: null } : m));
        return NextResponse.json({ conversation: enriched, messages: await signMessageAttachments(db, conLoQueEspera(visibles, espera, user.id), corta), vistos: veoVistos });
      }
    }
    // reply_to_id (migración 228): sin la columna se piden los mensajes sin
    // cita, en vez de dejar el chat entero sin cargar.
    const COLUMNAS = "id, conversation_id, sender_id, body, attachment_urls, read_at, delivered_at, created_at, edited_at, deleted_at";
    const pedirMensajes = (columnas: string) => {
      // Lo que esta persona eliminó «para mí» no le vuelve a llegar. `corta`: they are read too, only to know what is left to mark, and
      // taken out below; who hid each one never leaves the server.
      const consulta = db.from("direct_messages").select(corta ? `${columnas}, hidden_for` : columnas).eq("conversation_id", id);
      return (corta ? consulta : consulta.not("hidden_for", "cs", `{${user.id}}`)).order("created_at", { ascending: true });
    };
    // card (migración 660): las tarjetas de postulación y de cotización. Sin la
    // columna se piden los mensajes sin tarjeta.
    // Notas de voz (migración 776): sin las columnas, el chat carga como antes.
    let { data: messages, error } = await pedirMensajes(`${COLUMNAS}, reply_to_id, card, message_type, voice_duration_ms`);
    if (error && /message_type|voice_duration_ms/.test(error.message)) ({ data: messages, error } = await pedirMensajes(`${COLUMNAS}, reply_to_id, card`));
    if (error && /card/.test(error.message)) ({ data: messages, error } = await pedirMensajes(`${COLUMNAS}, reply_to_id`));
    if (error && /reply_to_id/.test(error.message)) ({ data: messages, error } = await pedirMensajes(COLUMNAS));
    if (error) return respuestaDeFallo(req, "direct-chat", error);
    // An update that would change no row is not sent: it is decided with every message of the conversation, also the hidden ones.
    const sinLeer = conversation.client_id === user.id ? conversation.client_unread_count : conversation.professional_unread_count;
    const falta = corta ? porMarcar((messages ?? []) as unknown as Record<string, unknown>[], user.id, sinLeer) : { leer: true, recibir: true, contar: true };
    const todos = messages;
    if (corta) messages = losVisibles((messages ?? []) as unknown as Record<string, unknown>[], user.id) as unknown as typeof messages;
    const { seSabe, marcoVisto, veoVistos, otraConfirma } = await confirmaciones(db, user.id, otraParte);
    const escribe = falta.contar || falta.recibir || (marcoVisto && falta.leer);
    if (!escribe && seSabe) hilo?.llenar?.({ conversacion: conversation, confirma: { [user.id]: marcoVisto, [otraParte]: otraConfirma }, mensajes: (todos ?? []) as unknown as Record<string, unknown>[] });
    const { avisa, hasta } = alAbrir(conversation, user.id, (todos ?? []) as unknown as Leido[], (messages ?? []) as unknown as Leido[], sinLeer, veoVistos);
    if (copia?.modo === "compare") abrir!.compararAbierta(id, user.id, copia, { conversacion: data, mensajes: (messages ?? []) as unknown as Record<string, unknown>[] }, async () => {
      const [c, m] = await Promise.all([db.from("direct_conversations").select("*").eq("id", id).maybeSingle(), db.from("direct_messages").select("*").eq("conversation_id", id).order("created_at", { ascending: true })]);
      return c.error || m.error ? null : { conversacion: c.data, mensajes: m.data };
    });
    // First in its object (docs/infra/mensajes-do.md, section 13): up to the last message that this person was given, and from there it is told.
    const primero = escribe && !sinObjeto && objetoPrimero() ? await cambiarPrimeroEnObjeto(db, conversation, user.id, { tipo: "leido", datos: { visto: marcoVisto, avisa, hasta } }) : null;
    if (primero?.error) return respuestaDeFallo(req, "direct-chat", primero.error);
    if (!primero) {
      const terminado = escribe ? await anunciarCambio(id) : null;
      // Its number is about to become 0. The copy of the minute takes it: until then the database answers this person.
      const aviso = falta.contar && Number(sinLeer ?? 0) !== 0 ? await avisarCambio([user.id]) : null;
      const readAt = new Date().toISOString();
      const [{ error: readError }, , { error: unreadError }] = await Promise.all([
        marcoVisto && falta.leer
          ? db.from("direct_messages")
            .update({ read_at: readAt })
            .eq("conversation_id", id)
            .neq("sender_id", user.id)
            .is("read_at", null)
          : Promise.resolve({ error: null }),
        // Visto implica recibido: si nunca pasó por «recibido» (quien lee desde
        // un aviso sin haber abierto antes la app), se marca a la vez.
        falta.recibir
          ? db.from("direct_messages")
            .update({ delivered_at: readAt })
            .eq("conversation_id", id)
            .neq("sender_id", user.id)
            .is("delivered_at", null)
          : Promise.resolve({ error: null }),
        falta.contar
          ? db.from("direct_conversations").update(conversation.client_id === user.id
            ? { client_unread_count: 0 }
            : { professional_unread_count: 0 }).eq("id", id)
          : Promise.resolve({ error: null }),
      ]);
      terminado?.();
      if (aviso) despuesDeResponder(cambioHecho(aviso, false), "direct-chat:copia");
      if (readError || unreadError) {
        return respuestaDeFallo(req, "direct-chat", readError ?? unreadError);
      }
      if (avisa.otra) avisar(otraParte, { tema: "chat", que: avisa.otra, c: id, a: Date.parse(readAt) });
      if (avisa.suya) avisarBandeja(user.id, id);
    }
    compararConObjeto(conversation, user.id, (messages ?? []) as unknown as Record<string, unknown>[]);
    const enriched = await fila();
    const visibles = ((messages ?? []) as unknown as DirectMessageRow[]).map((m) => (
      !veoVistos && m.sender_id === user.id ? { ...m, read_at: null } : m
    ));
    return NextResponse.json({ conversation: enriched, messages: await signMessageAttachments(db, conLoQueEspera(visibles, espera, user.id), corta), vistos: veoVistos });
  }
  // El globo de Mensajes: una lectura. Marca «recibido» igual que la lista, porque la app de esta persona ya se enteró.
  if (searchParams.get("conteo")) {
    // From the copy, only while it is as good as the database for this person; it also knows whether anything is left to mark.
    // And before, what waits and is already done for this person (docs/infra/mensajes-do.md, section 22).
    const espera = await esperaEnLista(user.id);
    const copiadas = await sinLeerDeLaCopia(user.id);
    if (copiadas) {
      const filas = listaConLoQueEspera(copiadas.filas, espera, user.id);
      marcarRecibidos(db, user.id, siguen(copiadas.sinRecibir, filas));
      return NextResponse.json({ unread: sumarMensajesSinLeer(filas, user.id) }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const filas = await conversacionesSinLeer(db, user.id, espera);
    if (!filas) return NextResponse.json({ error: "unread-unavailable" }, { status: 503 });
    marcarRecibidos(db, user.id, filas.flatMap((c) => (c.id ? [c.id] : [])));
    return NextResponse.json({ unread: sumarMensajesSinLeer(filas, user.id) }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const estado = searchParams.get("status");
  const archived = estado === "archived";
  // First, so that what reaches Supabase meanwhile is in one of the two places (docs/infra/mensajes-do.md, section 22). Null: nothing waits.
  const espera = await esperaEnLista(user.id, estado !== "blocked");

  // LA BANDEJA DE BLOQUEADOS ES «LOS QUE YO BLOQUEÉ», no «los bloqueados». Se
  // filtra por `blocked_by` a propósito: si listara todas las bloqueadas, la
  // persona bloqueada vería una bandeja nueva apareciendo de la nada y sabría
  // que la bloquearon. Para ella la conversación simplemente ya no está.
  if (estado === "blocked") {
    const COLUMNAS = "*, professionals(id, slug, business_name, public_business_name_only, whatsapp, is_banned, profiles(full_name, avatar_url, is_disabled))";
    const { data, error } = await db.from("direct_conversations")
      .select(COLUMNAS)
      .or(`client_id.eq.${user.id},professional_profile_id.eq.${user.id}`)
      .eq("status", "blocked")
      .eq("blocked_by", user.id)
      .order("updated_at", { ascending: false })
      .limit(50);
    // Sin la columna todavía en la base, la bandeja sale vacía en vez de romperse.
    if (error) return NextResponse.json({ conversations: [] });
    const enCamino = bloqueadasEnCamino(espera, user.id).filter((id) => !(data ?? []).some((c) => c.id === id));
    const { data: porBloquear } = enCamino.length ? await db.from("direct_conversations").select(COLUMNAS).in("id", enCamino).or(`client_id.eq.${user.id},professional_profile_id.eq.${user.id}`) : { data: null };
    return NextResponse.json({ conversations: await enrichConversations(db, [...(espera ? bloqueadasConLoQueEspera((porBloquear ?? []) as ConversationRow[], espera, user.id) : []), ...(data ?? []) as ConversationRow[]]) });
  }

  // From the copy, only while it is as good as the database for this person (docs/infra/lista-mensajes-d1.md).
  const copiada = await listaDeLaCopia(db, user.id, archived, searchParams.get("nombres"));
  if (copiada && !masAbajo(copiada.conversaciones, espera).length) {
    const filas = listaConLoQueEspera(copiada.conversaciones as ConversationRow[], espera, user.id);
    compararLista(db, copiada.conversaciones, espera, user.id);
    marcarRecibidos(db, user.id, siguen(copiada.sinRecibir, filas));
    // The names are not in D1: whoever says which ones they hold, and still are, is not given them again (nombres-cliente.ts).
    return NextResponse.json({ conversations: await enrichConversations(db, filas, copiada), nombres: copiada.marca, mismos: copiada.mismos || undefined });
  }

  const buildConversationsQuery = (filterDeleted: boolean, ids?: string[]) => {
    let conversationsQuery = db.from("direct_conversations")
      .select("*, professionals(id, slug, business_name, public_business_name_only, whatsapp, is_banned, profiles(full_name, avatar_url, is_disabled))")
      .or(`client_id.eq.${user.id},professional_profile_id.eq.${user.id}`)
      .neq("status", "blocked");
    if (ids) conversationsQuery = conversationsQuery.in("id", ids);
    conversationsQuery = archived
      ? conversationsQuery.or(`and(client_id.eq.${user.id},client_archived_at.not.is.null),and(professional_profile_id.eq.${user.id},professional_archived_at.not.is.null)`)
      : conversationsQuery.or(`and(client_id.eq.${user.id},client_archived_at.is.null),and(professional_profile_id.eq.${user.id},professional_archived_at.is.null)`);
    if (filterDeleted) {
      conversationsQuery = conversationsQuery
        .or(`and(client_id.eq.${user.id},client_deleted_at.is.null),and(professional_profile_id.eq.${user.id},professional_deleted_at.is.null)`);
    }
    return conversationsQuery
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(50);
  };
  let data: unknown[] | null = porCopia ? await bandejaDeLaCopia(db, user.id, archived) : null;
  if (!data) {
    let consulta = await buildConversationsQuery(true);
    if (missingParticipantDeleteColumns(consulta.error)) consulta = await buildConversationsQuery(false);
    if (consulta.error) return respuestaDeFallo(req, "direct-chat", consulta.error);
    data = consulta.data;
  }
  const abajo = masAbajo((data ?? []) as ConversationRow[], espera);
  if (abajo.length) data = [...data ?? [], ...(await buildConversationsQuery(true, abajo)).data ?? []];
  compararLista(db, (data ?? []) as ConversationRow[], espera, user.id);
  const filas = listaConLoQueEspera((data ?? []) as ConversationRow[], espera, user.id);
  // RECIBIDO (✓✓): la app de esta persona acaba de cargar sus conversaciones,
  // así que lo que le escribieron ya le llegó, tanto en web como en la app.
  // Solo donde tiene algo sin leer. Va después de responder:
  // la lista no espera por esto.
  {
    const conPendientes = filas
      .filter((c) => Number(c.client_id === user.id ? c.client_unread_count : c.professional_unread_count) > 0)
      .map((c) => c.id);
    marcarRecibidos(db, user.id, conPendientes);
  }
  return NextResponse.json({ conversations: await enrichConversations(db, filas) });
}

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "Inicie sesión para usar el chat.", en: "Sign in to use chat." }) }, { status: 401 });
  // Per account and generous: a fast conversation never reaches it, a loop does.
  const limited = await enforceRateLimit(req, `direct-chat-${user.id}`, 60, 60_000);
  if (limited) return limited;
  const body = await req.json().catch(() => ({}));
  const professionalId = String(body.professionalId ?? "");
  const conversationId = String(body.conversationId ?? "");
  const projectId = String(body.projectId ?? "");
  const contextTitle = limitTrimmedText(body.contextTitle, 160);
  const message = limitTrimmedText(body.message, 2000);
  {
    const moderation = validateDirectMessage(message, idiomaDeLaPeticion(req));
    if (!moderation.ok) return NextResponse.json({ error: moderation.error }, { status: 422 });
  }
  const initialMessage = limitTrimmedText(body.initialMessage, 2000);
  const openConversation = body.openConversation === true;
  const hasRawAttachments = Array.isArray(body.attachmentUrls) && body.attachmentUrls.length > 0;
  const rawVoice = body.voice && typeof body.voice === "object" ? body.voice as { key?: unknown; durationMs?: unknown } : null;
  if (!message && !hasRawAttachments && !rawVoice && !openConversation) return NextResponse.json({ error: mensajeDeError(req, { es: "Escriba un mensaje o adjunte un archivo.", en: "Write a message or attach a file." }) }, { status: 400 });
  const db = createAdminClient();
  let conversation: ConversationRow | null = null;
  let conversationCreated = false;
  let aviso: Aviso = null;

  let otraVez: (() => Promise<ConversationRow | null>) | null = null;
  if (conversationId) {
    const { fila, copiada, enVivo } = await paraEscribir(db, conversationId, user.id);
    conversation = fila;
    if (copiada) otraVez = enVivo;
  } else {
    let clientId = user.id;
    const resolvedProfessionalId = professionalId;
    let resolvedProjectId: string | null = null;
    let subject = contextTitle || "Conversación desde un perfil";

    // Abrir un chat DESDE una propuesta ya no existe: no hay propuestas, y las
    // citas se borraron (8-oct-2026). Las conversaciones que nacieron así se
    // siguen leyendo; lo que se retira es la puerta para crear nuevas.
    if (projectId && professionalId) {
      const { data: project } = await db.from("projects").select("id, client_id, title").eq("id", projectId).maybeSingle();
      if (!project) return NextResponse.json({ error: mensajeDeError(req, { es: "Solicitud no encontrada.", en: "Request not found." }) }, { status: 404 });
      clientId = project.client_id; resolvedProjectId = project.id; subject = project.title;
    }

    const { data: professional } = await db.from("professionals").select("id, profile_id, business_name, profiles(full_name)").eq("id", resolvedProfessionalId).maybeSingle();
    if (!professional) return NextResponse.json({ error: mensajeDeError(req, { es: "Profesional no encontrado.", en: "Professional not found." }) }, { status: 404 });
    const professionalProfileId = professional.profile_id as string;
    if (clientId === professionalProfileId) return NextResponse.json({ error: mensajeDeError(req, { es: "No puede abrir un chat con usted mismo.", en: "You cannot open a chat with yourself." }) }, { status: 400 });
    if (user.id !== clientId && user.id !== professionalProfileId) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Not authorized" }) }, { status: 403 });
    // The client opens the chat of their own request with whoever they want. A professional only on a request they
    // reach: chosen, sent to them, open on the board, or one the two already talk about (project-access.ts).
    if (resolvedProjectId && user.id !== clientId) {
      let reached;
      try { reached = await projectForProfessional(db, resolvedProjectId, resolvedProfessionalId); }
      catch (error) { return respuestaDeFallo(req, "direct-chat", error, { status: 503 }); }
      if (!reached?.allowed) return NextResponse.json({ error: mensajeDeError(req, { es: "Solicitud no encontrada.", en: "Request not found." }) }, { status: 404 });
    }

    const { data: existing } = await db.from("direct_conversations")
      .select("*")
      .eq("client_id", clientId)
      .eq("professional_id", resolvedProfessionalId)
      .eq("status", "open")
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    conversation = existing as ConversationRow | null;
    // One that was deleted on some side comes back with whatever it had unread.
    if (conversation) aviso = await avisarCambio([clientId, professionalProfileId]);
    if (conversation && contextTitle && !resolvedProjectId) {
      let { error: subjectError } = await db.from("direct_conversations")
        .update({
          subject: contextTitle,
          client_deleted_at: null,
          professional_deleted_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", conversation.id);
      if (missingParticipantDeleteColumns(subjectError)) {
        ({ error: subjectError } = await db.from("direct_conversations")
          .update({ subject: contextTitle, updated_at: new Date().toISOString() })
          .eq("id", conversation.id));
      }
      if (subjectError) return respuestaDeFallo(req, "direct-chat", subjectError);
      conversation.subject = contextTitle;
      conversation.client_deleted_at = null;
      conversation.professional_deleted_at = null;
    } else if (conversation) {
      const { error: reopenDeletedError } = await db.from("direct_conversations")
        .update({ client_deleted_at: null, professional_deleted_at: null, updated_at: new Date().toISOString() })
        .eq("id", conversation.id);
      if (reopenDeletedError && !missingParticipantDeleteColumns(reopenDeletedError)) {
        return respuestaDeFallo(req, "direct-chat", reopenDeletedError);
      }
      conversation.client_deleted_at = null;
      conversation.professional_deleted_at = null;
    }
    const nuevoOrigen = resolvedProjectId
      ? {
        type: "project",
        projectId: resolvedProjectId,
        title: subject,
        at: new Date().toISOString(),
      }
      : null;

    // UN BLOQUEO QUE SE PUEDE ESQUIVAR NO ES UN BLOQUEO. La búsqueda de arriba
    // solo mira las conversaciones `open`, así que la bloqueada no aparecía y el
    // código seguía de largo hasta crear una NUEVA: tocar «Mensaje» en la ficha
    // deshacía el bloqueo en silencio, sin que ninguna de las dos partes lo
    // decidiera. Se corta antes de crear nada, y vale para los dos lados: ni
    // quien bloqueó ni el bloqueado reabren el canal por su cuenta.
    if (!conversation) {
      const { data: bloqueada } = await db.from("direct_conversations")
        .select("id")
        .eq("client_id", clientId)
        .eq("professional_id", resolvedProfessionalId)
        .eq("status", "blocked")
        .limit(1)
        .maybeSingle();
      // No se devuelve un error: se devuelve LA CONVERSACIÓN. Un aviso suelto
      // deja a la persona sin saber qué pasó ni dónde arreglarlo; el chat
      // abierto muestra el bloqueo en su sitio y, a quien bloqueó, el botón para
      // deshacerlo. El mensaje que venía escrito no se guarda: bloqueada es
      // bloqueada hasta que alguien decida lo contrario.
      if (bloqueada) {
        return NextResponse.json({ ok: true, conversationId: bloqueada.id, blocked: true });
      }
    }

    // The contact rests (no-response.ts): no NEW chat from a client, also from a page left open. The ones already open go on,
    // and the professional can always write.
    if (!conversation && user.id === clientId && await contactPaused(resolvedProfessionalId)) {
      return NextResponse.json({ error: mensajeDeError(req, CONTACT_PAUSED_TEXT), paused: true }, { status: 409 });
    }

    if (!conversation) {
      // The list of both is about to have one more.
      aviso = await avisarCambio([clientId, professionalProfileId]);
      const base = {
        client_id: clientId, professional_id: resolvedProfessionalId, professional_profile_id: professionalProfileId,
        project_id: resolvedProjectId, subject,
      };
      let { data: inserted, error } = await db.from("direct_conversations")
        .insert({ ...base, contexts: nuevoOrigen ? [nuevoOrigen] : [] })
        .select("*").single();
      conversationCreated = !error;
      if (error && missingContextsColumn(error)) {
        ({ data: inserted, error } = await db.from("direct_conversations").insert(base).select("*").single());
        conversationCreated = !error;
      }
      // The first message sent twice at once: the other call opened the conversation a moment ago. There is one per pair.
      if (error?.code === "23505") {
        ({ data: inserted, error } = await db.from("direct_conversations").select("*").eq("client_id", clientId).eq("professional_id", resolvedProfessionalId).single());
      }
      if (error) return respuestaDeFallo(req, "direct-chat", error);
      conversation = inserted as ConversationRow;
    } else if (nuevoOrigen) {
      // El origen se agrega al frente y sin repetir: la barra fijada muestra el
      // más reciente y detrás quedan los anteriores.
      const previos = Array.isArray(conversation.contexts) ? conversation.contexts : [];
      const mismaClave = (item: Record<string, unknown>) =>
        (item.projectId ?? null) === nuevoOrigen.projectId;
      if (!previos.some((item) => mismaClave(item as Record<string, unknown>))) {
        const siguientes = [nuevoOrigen, ...previos].slice(0, 12);
        const { error: ctxError } = await db.from("direct_conversations")
          .update({
            contexts: siguientes,
            project_id: resolvedProjectId ?? conversation.project_id,
            subject,
            updated_at: new Date().toISOString(),
          })
          .eq("id", conversation.id);
        if (ctxError && !missingContextsColumn(ctxError)) {
          return respuestaDeFallo(req, "direct-chat", ctxError);
        }
        conversation.contexts = siguientes;
        conversation.subject = subject;
        conversation.project_id = resolvedProjectId ?? conversation.project_id;
      }
    }
  }

  if (!conversation || !participant(conversation, user.id)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (conversation.status === "blocked") return NextResponse.json({ error: mensajeDeError(req, { es: "Esta conversación está bloqueada.", en: "This conversation is blocked." }) }, { status: 403 });
  // Opening the composer is not permission to deliver a suggested greeting.
  if (openConversation) {
    avisarBandeja([conversation.client_id, conversation.professional_profile_id], conversation.id);
    copiarChat(aviso);
    return NextResponse.json({ ok: true, conversationId: conversation.id, created: conversationCreated });
  }
  // Nota de voz: ya subida por /api/direct-chat/voz (aux) con una llave de ESTA conversación. El texto del mensaje es
  // la vista previa «Nota de voz (0:23)», que sirve tal cual para la bandeja, el push y el correo.
  const voice = rawVoice
    ? (llaveEsDeLaConversacion(rawVoice.key, hostDelProyecto(), conversation.id) && duracionValida(rawVoice.durationMs) !== null
      ? { key: rawVoice.key as string, durationMs: duracionValida(rawVoice.durationMs)! }
      : "invalida" as const)
    : null;
  if (voice === "invalida") return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo validar la nota de voz.", en: "The voice note could not be validated." }) }, { status: 400 });
  const messageToSend = voice ? vistaPreviaVoz(voice.durationMs) : message || initialMessage || (hasRawAttachments ? "Archivo adjunto" : "");
  const attachmentUrls = voice ? [] : normalizeAttachments(body.attachmentUrls, conversation.id, user.id);
  if (hasRawAttachments && !voice && !attachmentUrls.length) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudieron validar los adjuntos.", en: "The attachments could not be validated." }) }, { status: 400 });
  }
  aviso ??= await avisarCambio([conversation.client_id, conversation.professional_profile_id]);
  // The key of the send (docs/infra/envio-una-vez.md): a second call with it gets the message of the first one.
  const replyToId = typeof body.replyToId === "string" && /^[0-9a-f-]{36}$/i.test(body.replyToId) ? body.replyToId : null;
  const { message: msg, replayed, error: msgError, porObjeto, seCopia } = await sendDirectMessage(db, {
    conversationId: conversation.id, senderId: user.id, body: messageToSend, key: sendKey(body.sendKey), attachments: attachmentUrls, voice,
    primero: { conversacion: conversation, responde: replyToId, req, aviso, ...(otraVez ? { enVivo: async () => {
      const ahora = await otraVez();
      if (!ahora || !participant(ahora, user.id) || ahora.status === "blocked") return false;
      conversation = ahora;
      return true;
    } } : {}) },
  });
  if (keyOfAnotherMessage(msgError)) return NextResponse.json({ error: mensajeDeError(req, NO_SE_ENVIO), code: "send-key-reused" }, { status: 409 });
  if (msgError && voice) {
    // Without an answer of the database the note may be saved: its audio stays, and the retry finds it.
    if (surelyNotSaved(msgError) && !msgError.conservar) await borrarNotasDeVoz([voice.key]);
    const sinMigracion = /send_direct_voice_message_atomic|schema cache/i.test(msgError.message ?? "");
    return respuestaDeFallo(req, "direct-chat", msgError, sinMigracion
      ? { status: 503, textos: { es: "Las notas de voz todavía no están disponibles.", en: "Voice notes are not available yet." } }
      : { textos: NO_SE_ENVIO });
  }
  if (msgError) return respuestaDeFallo(req, "direct-chat", msgError, { textos: NO_SE_ENVIO });
  if (!msg) return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo guardar el mensaje.", en: "The message could not be saved." }) }, { status: 500 });
  // The retry uploaded the note again: the one that was saved has its own audio.
  if ((replayed || porObjeto) && voice && msg.voice_key !== voice.key) despuesDeResponder(borrarNotasDeVoz([voice.key]), "direct-chat:voz-repetida");
  // Its object saved it first (docs/infra/mensajes-do.md, section 12): the quote went with it, and the other person hears from there.
  if (porObjeto) {
    if (!seCopia) copiarChat(aviso);
    await invitarAResenaAhora(user.id);
    const [firmado] = attachmentUrls.length ? await signMessageAttachments(db, [msg as DirectMessageRow]) : [msg];
    return NextResponse.json({ ok: true, conversationId: conversation.id, message: sinVisto(firmado as DirectMessageRow), created: conversationCreated });
  }
  // RESPONDER CITANDO (migración 228). Solo se acepta citar un mensaje de esta
  // misma conversación. Si algo falla —la columna aún no existe, el citado no
  // es de aquí— el mensaje ya salió y sale sin cita: nunca se pierde por eso.
  if (replyToId) {
    const { data: citado } = await db.from("direct_messages").select("id, conversation_id").eq("id", replyToId).maybeSingle();
    if (citado && (citado as { conversation_id: string }).conversation_id === conversation.id) {
      const { error: citaError } = await cambiandoHilo(conversation.id, () => db.from("direct_messages").update({ reply_to_id: replyToId }).eq("id", msg.id));
      if (!citaError) msg.reply_to_id = replyToId;
    }
  }
  avisarMensaje(conversation, user.id);
  copiarChat(aviso);
  const paraProfesional = conversation.client_id === user.id;
  await trasEnviar(db, conversation, {
    id: msg.id, senderId: user.id, text: messageToSend, replayed, req,
    unread: Number((paraProfesional ? conversation.professional_unread_count : conversation.client_unread_count) ?? 0),
  });
  const [signedMessage] = await signMessageAttachments(db, [msg as DirectMessageRow]);
  await invitarAResenaAhora(user.id);
  return NextResponse.json({ ok: true, conversationId: conversation.id, message: sinVisto(signedMessage), created: conversationCreated });
}

export async function PATCH(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const conversationId = String(body.conversationId ?? "");
  const action = body.action === "block_and_report" || body.action === "unblock" ? body.action : null;

  // DESBLOQUEAR LO PUEDE HACER SOLO QUIEN BLOQUEÓ. Si pudiera cualquiera de las
  // dos partes, el botón quedaría en manos de la persona de la que alguien se
  // quiso proteger y el bloqueo dejaría de servir para lo único que sirve.
  //
  // El reporte NO se retira: que dos personas vuelvan a hablar no borra lo que
  // pasó, y moderación decide aparte.
  if (conversationId && action === "unblock") {
    const db = createAdminClient();
    const leer = async () => (await db.from("direct_conversations").select("*").eq("id", conversationId).maybeSingle()).data as (ConversationRow & { blocked_by?: string | null }) | null;
    let conversation = await leer();
    if (!conversation || !participant(conversation, user.id)) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Conversación no encontrada", en: "Conversation not found" }) }, { status: 404 });
    }
    // The block may still be waiting in the object: it has to arrive before it is taken away, never after.
    if (objetoPrimero()) {
      if (!await vaciar(db, conversationId, true)) return respuestaDeFallo(req, "direct-chat", "earlier changes are still waiting");
      conversation = await leer() ?? conversation;
    }
    if (conversation.status !== "blocked" || conversation.blocked_by !== user.id) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Solo quien bloqueó puede desbloquear.", en: "Only whoever blocked can unblock." }) }, { status: 403 });
    }
    const error = await cambiandoHilo(conversationId, () => writeArea("chat", () => quitarBloqueo(db, user.id, conversation.client_id === user.id ? conversation.professional_profile_id : conversation.client_id, conversationId)));
    if (error) return respuestaDeFallo(req, "direct-chat", error);
    bloquearEnObjeto(db, user.id, { id: conversationId }, false);
    avisarBandeja([conversation.client_id, conversation.professional_profile_id], conversationId);
    return NextResponse.json({ ok: true, unblocked: true });
  }

  const reportReason = limitTrimmedText(body.reason, 1000);
  if (conversationId && action) {
    const db = createAdminClient();
    const { fila, copiada, enVivo } = await paraEscribir(db, conversationId, user.id);
    let conversation = fila;
    if (!conversation || !participant(conversation, user.id)) return NextResponse.json({ error: mensajeDeError(req, { es: "Conversación no encontrada", en: "Conversation not found" }) }, { status: 404 });
    if (reportReason.length < 3) return NextResponse.json({ error: mensajeDeError(req, { es: "Explique brevemente el motivo del reporte.", en: "Briefly explain why you are reporting." }) }, { status: 400 });

    const reportingAsClient = conversation.client_id === user.id;
    let reportedMessageId:string|null=null;
    if(typeof body.messageId==="string") {
      const {data:m,error:me}=await db.from("direct_messages").select("id").eq("id",body.messageId).eq("conversation_id",conversation.id).maybeSingle();
      if(me||!m)return NextResponse.json({error:mensajeDeError(req,{es:"Mensaje no encontrado en esta conversación.",en:"Message not found in this conversation."})},{status:400});
      reportedMessageId=m.id;
    }
    // First in its object: from here on neither of the two writes to the other, also if Supabase cannot save it now. The report goes only to Supabase, because it
    // carries an e-mail address and what somebody says of another person.
    const primero = await cambiarPrimeroEnObjeto(db, conversation, user.id, { tipo: "bloquear", datos: {} }), bloqueada = !!primero && !primero.error;
    if (copiada && !bloqueada) conversation = await enVivo();
    if (!conversation || !participant(conversation, user.id)) return NextResponse.json({ error: mensajeDeError(req, { es: "Conversación no encontrada", en: "Conversation not found" }) }, { status: 404 });
    const { error: reportError } = await db.from("reports").insert({
      professional_id: reportingAsClient ? conversation.professional_id ?? null : null,
      reported_client_id: reportingAsClient ? null : conversation.client_id,
      reporter_professional_id: reportingAsClient ? null : conversation.professional_id ?? null,
      reporter_email: (await livePerson(await createClient()))?.email ?? null,
      reporter_id: user.id,
      conversation_id: conversation.id,
      message_id:reportedMessageId,
      target_type: "account",
      target_id: reportingAsClient ? conversation.professional_profile_id : conversation.client_id,
      subject_user_id: reportingAsClient ? conversation.professional_profile_id : conversation.client_id,
      priority: "high",
      reason: `[Mensaje directo] ${reportReason}`,
      status: "open",
    });
    if (reportError) return respuestaDeFallo(req, "direct-chat", reportError, bloqueada ? { status: 503, textos: { es: "La conversación ya quedó bloqueada, pero no se pudo enviar el reporte. Inténtelo de nuevo.", en: "The conversation is already blocked, but the report could not be sent. Please try again." } } : {});
    const now = new Date().toISOString();
    // Se guarda QUIÉN bloqueó: es lo que permite ofrecer «Desbloquear» solo a
    // esa persona. Si la columna todavía no existe en la base, el bloqueo no se
    // pierde: se reintenta sin ella y esa conversación simplemente no ofrecerá
    // desbloqueo.
    // El bloqueo desde el chat es el MISMO bloqueo que desde la ficha (6-oct-2026):
    // la otra persona deja de verse también en búsqueda y tableros. Va antes que la conversación (bloqueo.ts).
    const otro = conversation.client_id === user.id ? conversation.professional_profile_id : conversation.client_id;
    if (otro) await writeArea("chat", () => anotarBloqueo(db, user.id, otro, reportReason, !bloqueada && !(conversation.status === "blocked" && conversation.blocked_by === user.id)));
    // Hidden from the copy before it is written: the blocked person must not keep reading a list from it.
    const blockError = bloqueada ? null : await cambiandoHilo(conversationId, () => writeArea("chat", async () => {
      let { error } = await db.from("direct_conversations")
        .update({ status: "blocked", blocked_by: user.id, updated_at: now })
        .eq("id", conversationId)
        // Whoever blocked first is the one who may take it away: a second block does not put it in other hands.
        .neq("status", "blocked");
      if (error && /blocked_by/.test(error.message)) {
        ({ error } = await db.from("direct_conversations")
          .update({ status: "blocked", updated_at: now })
          .eq("id", conversationId));
      }
      return error;
    }));
    if (blockError) return respuestaDeFallo(req, "direct-chat", blockError);
    if (!bloqueada) bloquearEnObjeto(db, user.id, { id: conversationId }, true);
    // Also while it waits: the conversation already shows it to the two.
    avisarBandeja([conversation.client_id, conversation.professional_profile_id], conversationId);
    // Aquí salía un correo a soporte para que un humano viera el reporte dentro
    // de la ventana de 24 horas que promete la pantalla. Se quitó porque el
    // panel ya lo muestra en «Reportes abiertos», dentro de «Necesitan
    // atención», y esa bandeja se revisa todos los días: el correo repetía el
    // aviso sin agregar nada. Si algún día deja de revisarse a diario, esto hay
    // que devolverlo: el panel es pasivo y no busca a nadie.

    return NextResponse.json({ ok: true, blocked: true });
  }
  // Marcar leído o no leído desde la lista, como el deslizamiento de WhatsApp.
  // «No leído» pone el contador en 1: la bandeja y la campana ya lo leen así, y
  // el siguiente mensaje real lo vuelve a subir sin que nada más cambie.
  const leido = typeof body.read === "boolean" ? body.read : null;
  const archived = body.status === "archived" ? true : body.status === "open" ? false : null;
  if (!conversationId || (archived === null && leido === null)) return NextResponse.json({ error: mensajeDeError(req, { es: "Acción inválida.", en: "Invalid action." }) }, { status: 400 });
  const db = createAdminClient();
  const { fila: conversation, copiada, enVivo } = await paraEscribir(db, conversationId, user.id);
  if (!conversation || !participant(conversation, user.id)) return NextResponse.json({ error: mensajeDeError(req, { es: "Conversación no encontrada", en: "Conversation not found" }) }, { status: 404 });
  const now = new Date().toISOString();
  const primero = await cambiarPrimeroEnObjeto(db, conversation, user.id, leido !== null ? { tipo: "marcar", datos: { leido } } : { tipo: "archivar", datos: { si: archived === true } });
  if (primero) return primero.error ? respuestaDeFallo(req, "direct-chat", primero.error) : NextResponse.json({ ok: true, ...(leido !== null ? { read: leido } : {}) });
  // Not through its object: whose it is, from Supabase. Who takes part never changes, so the rest of this goes on with the same row.
  if (copiada) { const ahora = await enVivo(); if (!ahora || !participant(ahora, user.id)) return NextResponse.json({ error: mensajeDeError(req, { es: "Conversación no encontrada", en: "Conversation not found" }) }, { status: 404 }); }
  if (leido !== null) {
    const campo = conversation.client_id === user.id ? "client_unread_count" : "professional_unread_count";
    const aviso = await avisarCambio([user.id]);
    const { error: errorDeLectura } = await cambiandoHilo(conversationId, () => db.from("direct_conversations")
      .update({ [campo]: leido ? 0 : 1, updated_at: now })
      .eq("id", conversationId));
    if (aviso) despuesDeResponder(cambioHecho(aviso, false), "direct-chat:copia");
    if (errorDeLectura) return respuestaDeFallo(req, "direct-chat", errorDeLectura);
    avisarBandeja(user.id, conversationId);
    return NextResponse.json({ ok: true, read: leido });
  }
  const archiveField = conversation.client_id === user.id ? "client_archived_at" : "professional_archived_at";
  const { error } = await writeArea("chat", () => db.from("direct_conversations").update({ [archiveField]: archived ? now : null, updated_at: now }).eq("id", conversationId));
  if (error) return respuestaDeFallo(req, "direct-chat", error);
  avisarBandeja(user.id, conversationId);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const conversationId = String(body.conversationId ?? "");
  if (!conversationId) return NextResponse.json({ error: mensajeDeError(req, { es: "Acción inválida.", en: "Invalid action." }) }, { status: 400 });

  const db = createAdminClient();
  const { fila: conversation, copiada, enVivo } = await paraEscribir(db, conversationId, user.id);
  if (!conversation || !participant(conversation, user.id)) return NextResponse.json({ error: mensajeDeError(req, { es: "Conversación no encontrada", en: "Conversation not found" }) }, { status: 404 });

  const isClient = conversation.client_id === user.id;
  const deleteField = isClient ? "client_deleted_at" : "professional_deleted_at";
  // Eliminar ya no exige archivar primero: el menú de la fila lo ofrece en
  // cualquier conversación, como WhatsApp, y la confirmación vive en la
  // pantalla. El borrado sigue siendo POR PERSONA —la otra parte conserva su
  // hilo—, así que no destruye nada de nadie más.

  const primero = await cambiarPrimeroEnObjeto(db, conversation, user.id, { tipo: "borrar", datos: {} });
  if (primero) return primero.error ? respuestaDeFallo(req, "direct-chat", primero.error) : NextResponse.json({ ok: true });
  // Not through its object: whose it is, from Supabase. Who takes part never changes, so the rest of this goes on with the same row.
  if (copiada) { const ahora = await enVivo(); if (!ahora || !participant(ahora, user.id)) return NextResponse.json({ error: mensajeDeError(req, { es: "Conversación no encontrada", en: "Conversation not found" }) }, { status: 404 }); }
  const now = new Date().toISOString();
  const { error } = await cambiandoHilo(conversationId, () => writeArea("chat", () => db.from("direct_conversations").update({ [deleteField]: now, updated_at: now }).eq("id", conversationId)));
  if (error) return respuestaDeFallo(req, "direct-chat", error);
  avisarBandeja(user.id, conversationId);
  return NextResponse.json({ ok: true });
}

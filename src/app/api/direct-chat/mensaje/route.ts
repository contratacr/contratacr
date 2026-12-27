import { cuentaCerrada } from "@/lib/direct-chat/cuenta-cerrada";
import { fileBucket } from "@/lib/files";
import { respuestaDeFallo } from "@/lib/api-failure";
import { TEXTO_MENSAJE_ELIMINADO as TEXTO_ELIMINADO } from "@/lib/direct-chat/deleted-message";
import { NextResponse } from "next/server";
import { idiomaDeLaPeticion, mensajeDeError } from "@/lib/api-errors";
import { createClient } from "@/lib/supabase/server";
import { writeArea } from "@/lib/data-d1";
import { knownPerson } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { avisarBandeja, avisarHilo } from "@/lib/realtime/emitir";
import { cambiarPrimeroEnObjeto, quitarNoEnviado } from "@/lib/direct-chat/buzon";
import { cuentaQueNoLee } from "@/lib/direct-chat/copia";
import { mensajeParaCambiar } from "@/lib/direct-chat/permiso-copia";
import { cambiandoHilo } from "@/lib/direct-chat/hilo-objeto";
import { cambiarEnObjeto } from "@/lib/direct-chat/objeto";
import { validateDirectMessage } from "@/lib/moderation/messages";
import { borrarNotasDeVoz } from "@/lib/direct-chat/voz-r2";
import { dentroDeLaVentanaDeEdicion } from "@/lib/direct-chat/edicion-de-mensajes";

// Editar y anular UN mensaje, como WhatsApp (migración 224).
//
// · Editar y eliminar PARA TODOS: solo el autor y solo en los primeros 15
//   minutos. La regla vive aquí, no en la pantalla: la pantalla solo esconde el
//   botón, quien decide es el servidor.
// · Eliminar PARA MÍ: cualquiera de las dos partes, sin límite de tiempo. Solo
//   lo esconde de su lado; la otra persona lo sigue viendo.
//
// Lo que ya salió no se recoge: si el push o el correo ya se enviaron, la otra
// persona pudo leer el texto original. Lo que sí se corrige es lo que vive en
// la app: la vista previa de la bandeja y el aviso de la campana sin leer.

const ATTACHMENT_BUCKET = "direct-message-attachments";

type Conversacion = {
  id: string;
  client_id: string;
  professional_profile_id: string;
  status?: string | null;
  last_message_at?: string | null;
};
type Mensaje = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  attachment_urls: unknown;
  read_at: string | null;
  created_at: string;
  deleted_at: string | null;
  hidden_for: string[] | null;
  message_type?: string | null;
  voice_key?: string | null;
};

type Cargado = { mensaje: Mensaje; conversacion: Conversacion };
type Revisado = Cargado & { db: ReturnType<typeof createAdminClient>; userId: string };
type Rechazado = { respuesta: NextResponse };

async function cargar(req: Request, messageId: string): Promise<Rechazado | Revisado & { /** Only when it came from D1. */ enVivo: (() => Promise<Revisado | Rechazado>) | null }> {
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  if (!user || (await cuentaCerrada(user))) return { respuesta: NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Unauthorized" }) }, { status: 401 }) };
  const noEncontrado = NextResponse.json({ error: mensajeDeError(req, { es: "Mensaje no encontrado", en: "Message not found" }) }, { status: 404 });
  if (!messageId) return { respuesta: noEncontrado };
  const db = createAdminClient();
  const COLUMNAS = "id, conversation_id, sender_id, body, attachment_urls, read_at, created_at, deleted_at, hidden_for";
  const leer = async () => {
    // Notas de voz (migración 776): sin las columnas, como antes.
    const primera = await db.from("direct_messages").select(`${COLUMNAS}, message_type, voice_key`).eq("id", messageId).maybeSingle();
    let mensaje: unknown = primera.data;
    if (primera.error && /message_type|voice_key/.test(primera.error.message)) ({ data: mensaje } = await db.from("direct_messages").select(COLUMNAS).eq("id", messageId).maybeSingle());
    if (!mensaje) return null;
    const { data: conversacion } = await db.from("direct_conversations")
      .select("id, client_id, professional_profile_id, status, last_message_at")
      .eq("id", (mensaje as Mensaje).conversation_id).maybeSingle();
    return { mensaje: mensaje as Mensaje, conversacion: conversacion as Conversacion | null };
  };
  const revisado = (leido: Awaited<ReturnType<typeof leer>>): Revisado | Rechazado => {
    const c = leido?.conversacion;
    return leido && c && (c.client_id === user.id || c.professional_profile_id === user.id) ? { db, userId: user.id, mensaje: leido.mensaje, conversacion: c } : { respuesta: noEncontrado };
  };
  const { fila, copiada } = await mensajeParaCambiar(messageId, user.id, leer), cargado = revisado(fila);
  // From D1 it may only be a yes: a no, and what does not go through the object, is read in Supabase (docs/infra/mensajes-do.md, section 16).
  return "respuesta" in cargado ? cargado : { ...cargado, enVivo: copiada ? async () => revisado(await leer()) : null };
}

function dentroDeLaVentana(mensaje: Mensaje) {
  return dentroDeLaVentanaDeEdicion(mensaje.created_at);
}

// ¿Es el último mensaje del hilo? Entonces la vista previa de la bandeja y el
// aviso sin leer de la otra persona muestran su texto y hay que corregirlos.
async function corregirVistaPrevia(
  db: ReturnType<typeof createAdminClient>,
  conversacion: Conversacion,
  mensaje: Mensaje,
  texto: string,
) {
  const { data: ultimo } = await db.from("direct_messages")
    .select("id").eq("conversation_id", conversacion.id)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if ((ultimo as { id: string } | null)?.id !== mensaje.id) return;
  const resumen = texto.length > 240 ? `${texto.slice(0, 240).trimEnd()}…` : texto;
  const receptor = mensaje.sender_id === conversacion.client_id ? conversacion.professional_profile_id : conversacion.client_id;
  await Promise.all([
    db.from("direct_conversations").update({ last_message: texto }).eq("id", conversacion.id),
    db.from("notifications").update({ message: resumen })
      .eq("user_id", receptor).eq("type", "direct_message").eq("read", false)
      .eq("data->>conversation_id", conversacion.id),
  ]);
}

/** One that was refused ("No se envió"): it is not in Supabase, only in the object of its conversation, and only whoever wrote it sees it (docs/infra/mensajes-do.md, section 22). */
async function quitarDeSuVista(req: Request, conversationId: string, messageId: string) {
  const user = await knownPerson(await createClient());
  if (!user || (await cuentaCerrada(user))) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Unauthorized" }) }, { status: 401 });
  const rechazo = await cuentaQueNoLee(req);
  if (rechazo) return rechazo;
  try {
    return await quitarNoEnviado(conversationId, user.id, messageId) ? NextResponse.json({ ok: true, scope: "unsent" })
      : NextResponse.json({ error: mensajeDeError(req, { es: "Mensaje no encontrado", en: "Message not found" }) }, { status: 404 });
  } catch (error) { return respuestaDeFallo(req, "direct-chat/mensaje", error); }
}

export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  const cargado = await cargar(req, String(body.messageId ?? ""));
  if ("respuesta" in cargado) return cargado.respuesta;
  const { db, userId, enVivo } = cargado;
  let { mensaje, conversacion } = cargado;
  const moderacion = validateDirectMessage(body.body, idiomaDeLaPeticion(req));
  const texto = moderacion.ok ? moderacion.message : "";
  const revisar = ({ mensaje: m, conversacion: c }: Cargado): NextResponse | null => {
    if (m.sender_id !== userId || m.deleted_at) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Solo puede editar sus propios mensajes.", en: "You can only edit your own messages." }) }, { status: 403 });
    }
    if (m.message_type === "voz") {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Las notas de voz no se pueden editar.", en: "Voice notes cannot be edited." }) }, { status: 400 });
    }
    if (c.status === "blocked") {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Esta conversación está bloqueada.", en: "This conversation is blocked." }) }, { status: 403 });
    }
    if (!dentroDeLaVentana(m)) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Solo se puede editar durante los primeros 15 minutos.", en: "Messages can only be edited within 15 minutes." }) }, { status: 403 });
    }
    if (!moderacion.ok) return NextResponse.json({ error: moderacion.error }, { status: 400 });
    const tieneAdjuntos = Array.isArray(m.attachment_urls) && m.attachment_urls.length > 0;
    if (!texto && !tieneAdjuntos) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "El mensaje no puede quedar vacío.", en: "The message cannot be empty." }) }, { status: 400 });
    }
    if (texto === m.body.trim()) return NextResponse.json({ ok: true, unchanged: true });
    return null;
  };
  const otraVez = async () => {
    const ahora = await enVivo!();
    if ("respuesta" in ahora) return ahora.respuesta;
    ({ mensaje, conversacion } = ahora);
    return revisar(ahora);
  };
  let no = revisar(cargado);
  if (no && enVivo) no = await otraVez();
  if (no) return no;

  const editadoEn = new Date().toISOString();
  // First in the object of the conversation (docs/infra/mensajes-do.md, section 13), which also corrects the list and the notice.
  const primero = await cambiarPrimeroEnObjeto(db, conversacion, userId, { tipo: "editar", texto, datos: { id: mensaje.id, de: mensaje.created_at } });
  if (primero) return primero.error ? respuestaDeFallo(req, "direct-chat/mensaje", primero.error) : NextResponse.json({ ok: true, body: texto, edited_at: editadoEn });
  // Not through its object: what D1 said is not enough to write.
  if (enVivo && (no = await otraVez())) return no;
  // In the database first, then in the copies, before answering: the previous text does not stay readable there. The unread
  // notice of the other person carries the same text (corregirVistaPrevia), so its copy goes too.
  const error = await cambiandoHilo(conversacion.id, () => writeArea(["chat", "avisos"], async () => {
    const { error: fallo } = await db.from("direct_messages")
      .update({ body: texto, edited_at: editadoEn })
      .eq("id", mensaje.id);
    if (!fallo) await corregirVistaPrevia(db, conversacion, mensaje, texto || "Archivo adjunto");
    return fallo;
  }));
  if (error) return respuestaDeFallo(req, "direct-chat/mensaje", error);
  cambiarEnObjeto(conversacion.id, userId, mensaje.id, { body: texto, files: mensaje.attachment_urls });
  avisarHilo(conversacion, userId);
  return NextResponse.json({ ok: true, body: texto, edited_at: editadoEn });
}

export async function DELETE(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (body.scope === "unsent") return quitarDeSuVista(req, String(body.conversationId ?? ""), String(body.messageId ?? ""));
  const cargado = await cargar(req, String(body.messageId ?? ""));
  if ("respuesta" in cargado) return cargado.respuesta;
  const { db, userId, enVivo } = cargado;
  let { mensaje, conversacion } = cargado;
  const otraVez = async () => {
    const ahora = await enVivo!();
    if ("respuesta" in ahora) return ahora.respuesta;
    ({ mensaje, conversacion } = ahora);
    return null;
  };

  if (body.scope === "me") {
    const primero = await cambiarPrimeroEnObjeto(db, conversacion, userId, { tipo: "ocultar", datos: { id: mensaje.id } });
    if (primero) return primero.error ? respuestaDeFallo(req, "direct-chat/mensaje", primero.error) : NextResponse.json({ ok: true, scope: "me" });
    // Not through its object: what D1 said is not enough to write.
    const no = enVivo && await otraVez();
    if (no) return no;
    const ocultos = new Set(mensaje.hidden_for ?? []);
    ocultos.add(userId);
    const { error } = await cambiandoHilo(conversacion.id, () => writeArea("chat", () => db.from("direct_messages").update({ hidden_for: [...ocultos] }).eq("id", mensaje.id)));
    if (error) return respuestaDeFallo(req, "direct-chat/mensaje", error);
    cambiarEnObjeto(conversacion.id, userId, mensaje.id, "ocultar");
    avisarBandeja(userId, conversacion.id);
    return NextResponse.json({ ok: true, scope: "me" });
  }

  if (body.scope !== "everyone") {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Acción inválida.", en: "Invalid action." }) }, { status: 400 });
  }
  if (mensaje.sender_id !== userId) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Solo puede eliminar para todos sus propios mensajes.", en: "You can only delete your own messages for everyone." }) }, { status: 403 });
  }
  if (mensaje.deleted_at) return NextResponse.json({ ok: true, scope: "everyone" });
  if (!dentroDeLaVentana(mensaje)) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Solo se puede eliminar para todos durante los primeros 15 minutos.", en: "Messages can only be deleted for everyone within 15 minutes." }) }, { status: 403 });
  }

  // Los adjuntos se borran de verdad: «eliminar para todos» que deje el archivo
  // accesible no sería eliminar.
  const rutas = Array.isArray(mensaje.attachment_urls)
    ? mensaje.attachment_urls.flatMap((item) => (item && typeof item === "object" && typeof (item as { path?: unknown }).path === "string" ? [(item as { path: string }).path] : []))
    : [];
  const esVoz = mensaje.message_type === "voz";
  // First in the object: nobody sees it from there on, and its files go when Supabase has the deletion too.
  const primero = await cambiarPrimeroEnObjeto(db, conversacion, userId, { tipo: "eliminar", datos: { id: mensaje.id, de: mensaje.created_at, leida: !!mensaje.read_at, vista: TEXTO_ELIMINADO, rutas, voz: esVoz ? mensaje.voice_key : null } });
  if (primero?.error) return respuestaDeFallo(req, "direct-chat/mensaje", primero.error);
  if (primero) {
    // The one that waits is told now too: the other person already sees it deleted.
    if (primero.espera) avisarHilo(conversacion, userId);
    return NextResponse.json({ ok: true, scope: "everyone" });
  }
  const no = enVivo && await otraVez();
  if (no) return no;
  if (mensaje.deleted_at) return NextResponse.json({ ok: true, scope: "everyone" });
  if (rutas.length) await fileBucket(db, ATTACHMENT_BUCKET).remove(rutas);
  // La nota de voz también: se borra el audio de R2 y la fila ya no apunta a él.
  if (esVoz) await borrarNotasDeVoz([mensaje.voice_key]);

  const error = await cambiandoHilo(conversacion.id, () => writeArea(["chat", "avisos"], async () => {
    const { data: borrados, error: fallo } = await db.from("direct_messages")
      .update({ body: "", attachment_urls: [], deleted_at: new Date().toISOString(), ...(esVoz ? { voice_key: null } : {}) })
      .eq("id", mensaje.id).is("deleted_at", null).select("id");
    if (fallo) return fallo;
    // Deleted meanwhile, by its object or by the same request twice: the rest is already done, and the count goes down only once.
    if (!borrados?.length) return null;
    // Before the count: at zero the database marks the notice as read (806), and only an unread one is corrected.
    await corregirVistaPrevia(db, conversacion, mensaje, TEXTO_ELIMINADO);
    // Si la otra persona todavía no lo leía, deja de contar como pendiente.
    if (!mensaje.read_at) {
      const campo = mensaje.sender_id === conversacion.client_id ? "professional_unread_count" : "client_unread_count";
      const { data: actual } = await db.from("direct_conversations").select(campo).eq("id", conversacion.id).maybeSingle();
      const pendientes = Number((actual as Record<string, unknown> | null)?.[campo] ?? 0);
      if (pendientes > 0) await db.from("direct_conversations").update({ [campo]: pendientes - 1 }).eq("id", conversacion.id);
    }
    return null;
  }));
  if (error) return respuestaDeFallo(req, "direct-chat/mensaje", error);
  cambiarEnObjeto(conversacion.id, userId, mensaje.id, "eliminar");
  avisarHilo(conversacion, userId);
  return NextResponse.json({ ok: true, scope: "everyone" });
}

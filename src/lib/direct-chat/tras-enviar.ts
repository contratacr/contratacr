import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { despuesDeResponder } from "@/lib/after-response";
import { recordServerInteraction } from "@/lib/analytics/server-interactions";
import { nombreVisible } from "@/lib/display-name";
import { empujarGuardado } from "@/lib/notifications/avisar";
import { drainPushOutbox } from "@/lib/push/worker";
import { notifyRecipientOutsideApp, usersWithFreshPush } from "@/lib/direct-chat/outside-app-notify";

// What follows a message that Supabase already has: the first contact is counted and whoever gets it hears of it. The same for the message that the request
// saved and for the one that its object brought later (docs/infra/mensajes-do.md, section 12).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;
export type Conversada = { id: string; client_id: string; professional_profile_id: string; professional_id?: string | null; project_id?: string | null; proposal_id?: string | null };

export async function trasEnviar(db: Db, conversation: Conversada, sent: {
  id: string; senderId: string; text: string; replayed: boolean;
  /** What the other person had unread before this message; in a retry, now. */
  unread: number;
  /** The conversation already had messages: this one is not its first contact, and they are not counted. */
  siguiente?: boolean;
  /** Null when nobody is waiting: without the request nobody knows whether this person lets their visit be counted, so it is not. */
  req: Request | null;
}): Promise<void> {
  const { senderId, replayed, req } = sent;
  // El mensaje interno es un CANAL DE CONTACTO más, como WhatsApp o la
  // llamada, y no se medía: el chat solo existe en la app, así que sin esto
  // no había forma de saber si la app sirve para algo. Solo el primero de la
  // conversación cuenta como contacto; los demás son la conversación.
  if (req && !sent.siguiente && conversation.client_id === senderId) {
    const { count } = await db
      .from("direct_messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conversation.id);
    if ((count ?? 0) <= 1) {
      await recordServerInteraction(db, req as unknown as NextRequest, {
        type: "internal_message_sent",
        professionalId: conversation.professional_id ?? null,
        viewerUserId: senderId,
        source: "profile",
        metadata: { platform: "native" },
        // One per message: a retry does not count again.
        id: sent.id,
      });
    }
  }
  const recipientId = conversation.client_id === senderId
    ? conversation.professional_profile_id
    : conversation.client_id;
  const pushPreview = sent.text.length > 120
    ? `${sent.text.slice(0, 117)}...`
    : sent.text;
  // Avisar al destinatario (push, y correo/WhatsApp si no tiene la app) son
  // llamadas HTTP externas que no cambian lo que ve quien escribe: salen del
  // camino de la respuesta.
  if (!replayed) despuesDeResponder(empujarGuardado({
    user_id: recipientId,
    title: "Nuevo mensaje",
    message: pushPreview,
    data: {
      link: "/mensajes",
      conversation_id: conversation.id,
      project_id: conversation.project_id,
      proposal_id: conversation.proposal_id,
    },
  }), "direct-chat:push");
  // El push de este mensaje ya está en la cola (lo encola un trigger al
  // insertar el aviso). El cron la vacía cada 10 minutos; para un chat eso es
  // una eternidad, así que se vacía AHORA. El trabajador reclama cada fila con
  // un arriendo, de modo que pisarse con el cron no duplica envíos. Sin
  // `PUSH_DELIVERY_ENABLED` no hace nada.
  despuesDeResponder(drainPushOutbox({ limit: 10 }), "direct-chat:drain");
  // Push only lands on installed apps. Someone without one hears about the
  // first unread message by email (professionals also by WhatsApp); later
  // messages in the same unread run stay quiet so a long exchange is one notice.
  const recipientIsProfessional = recipientId === conversation.professional_profile_id;
  // Depende de QUIEN RECIBE, no de quien escribe. Antes exigía que el
  // remitente viniera de la app: si escribía desde la web, al otro no le
  // llegaba ni correo ni WhatsApp aunque no tuviera la app. La pregunta
  // correcta es si el destinatario puede enterarse por push, y eso solo lo
  // dice su token.
  // A retry of a message that is still the only unread one: the first call may have been cut before the e-mail. It goes with the
  // key of the message, so it is never sent twice; WhatsApp has no key and is not repeated.
  if (sent.unread === (replayed ? 1 : 0)) {
    despuesDeResponder((async () => {
      const reachable = await usersWithFreshPush(db, [recipientId]);
      if (!reachable.has(recipientId)) {
        const [{ data: senderProfile }, { data: senderProfessional }] = await Promise.all([
          db.from("profiles").select("full_name").eq("id", senderId).maybeSingle(),
          recipientIsProfessional
            ? Promise.resolve({ data: null })
            : db.from("professionals").select("business_name").eq("profile_id", senderId).maybeSingle(),
        ]);
        const senderName = nombreVisible(senderProfile?.full_name, (senderProfessional as { business_name?: string | null } | null)?.business_name)
          || "Alguien";
        await notifyRecipientOutsideApp({
          db,
          origin: process.env.NEXT_PUBLIC_APP_URL || (req ? new URL(req.url).origin : "https://contratacr.com"),
          conversationId: conversation.id, messageId: sent.id,
          recipientId,
          recipientIsProfessional,
          senderName,
          preview: pushPreview,
          onlyEmail: replayed,
        }).catch((error) => console.error("[direct-chat] outside-app notice failed:", error));
      }
    })(), "direct-chat:aviso-fuera-de-la-app");
  }
}

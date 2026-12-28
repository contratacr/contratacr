import { UNAVAILABLE_TEXT } from "@/lib/contact/unavailable";
import { mensajeDeError } from "@/lib/api-errors";
import { recordGrowthConversion } from "@/lib/analytics/growth-server";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { recordServerInteraction } from "@/lib/analytics/server-interactions";
import { enforceRateLimit, enforceRateLimitKey } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { contactEnv, readRequestContact } from "@/lib/contact/door";
import { respaldoDeWhatsapp } from "@/lib/projects/respaldo-whatsapp";
import { knownPerson } from "@/lib/supabase/get-user";
import { nombreDeSaludo } from "@/lib/nombres";
import { TABLERO_PUBLICO_DESDE } from "@/lib/queries/proyectos-publicos";

/**
 * El WhatsApp del cliente que publicó un proyecto, para el profesional que
 * quiere responderle.
 *
 * Esta es la ÚNICA puerta de contacto del app que pide cuenta, y pide una
 * cuenta profesional. La razón no es cobrar registros —eso ya se midió y cuesta
 * clientes—: es que aquí el número es el de un vecino que pidió un trabajo, no
 * el de un negocio que se anuncia. Quien responde una oferta de trabajo ya está
 * registrado, así que el roce cae del lado que no nos cuesta clientes.
 *
 * El número nunca viaja con la página del tablero; sale de aquí, de a uno, con
 * tope por hora.
 */
export async function POST(req: Request) {
  const limited = await enforceRateLimit(req, "contacto-proyecto", 15, 3_600_000);
  if (limited) return limited;

  const { projectId, channel } = (await req.json().catch(() => ({}))) as { projectId?: string; channel?: string };
  if (!projectId || !/^[0-9a-f-]{36}$/i.test(projectId)) {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const supabase = await createClient();
  const user = await knownPerson(supabase);
  if (!user) return NextResponse.json({ error: "Necesita una cuenta profesional." }, { status: 401 });
  // Per account as well as per address: the numbers behind this route belong to people who asked for a job, and one
  // account must not collect them from many addresses.
  const limitedAccount = await enforceRateLimitKey(`project-lead:${user.id}`, 20, 3_600_000, req);
  if (limitedAccount) return limitedAccount;

  const db = createAdminClient();
  const { data: pro } = await db
    .from("professionals")
    .select("id, business_name, is_banned, profiles(full_name, is_disabled)")
    .eq("profile_id", user.id)
    .maybeSingle();
  if ((pro as { is_banned?: boolean | null } | null)?.is_banned) {
    return NextResponse.json({ error: mensajeDeError(req, UNAVAILABLE_TEXT.suspended), unavailable: true }, { status: 403 });
  }
  if (!pro) {
    return NextResponse.json({ error: "Necesita una cuenta profesional." }, { status: 403 });
  }
  // A closed account can still hold an open session: it is not given the phone of anybody.
  if ((pro as { profiles?: { is_disabled?: boolean | null } | null }).profiles?.is_disabled) {
    return NextResponse.json({ error: mensajeDeError(req, UNAVAILABLE_TEXT.closed), unavailable: true }, { status: 403 });
  }

  // Las mismas dos condiciones que el tablero: publicado después de que el
  // tablero existe, y sin que el cliente haya quitado el permiso.
  const traer = (extra: string) => db
    .from("projects")
    .select(`id, title, status, client_id, created_at, client_phone_snapshot, profiles:client_id(is_disabled)${extra}`)
    .eq("id", projectId)
    .maybeSingle();
  let hayColumna = true;
  let respuesta = await traer(", allow_direct_contact, allow_phone_contact, contact_mode, accepted_professional_id") as { data: unknown; error: { code?: string } | null };
  if (respuesta.error?.code === "42703") respuesta = await traer(", allow_direct_contact, allow_phone_contact") as { data: unknown; error: { code?: string } | null };
  if (respuesta.error?.code === "42703") {
    hayColumna = false;
    respuesta = await traer("") as { data: unknown; error: { code?: string } | null };
  }
  const fila = respuesta.data as {
    title?: string; status?: string; client_id?: string; created_at?: string;
    allow_direct_contact?: boolean | null; allow_phone_contact?: boolean | null; client_phone_snapshot?: string | null;
    contact_mode?: string | null; accepted_professional_id?: string | null; profiles?: { is_disabled?: boolean | null } | null;
  } | null;
  // SOLICITUD CON PROPUESTAS (migración 650): el teléfono del cliente es privado hasta que elige, y entonces solo lo
  // recibe el profesional elegido. Nadie más lo pide por aquí, ni antes ni después.
  // Salvo que el cliente lo haya aceptado al publicar y lleve tres días sin contestarle a este profesional (respaldo-whatsapp.ts).
  let respaldo = false;
  if (fila?.contact_mode === "proposals") {
    if (fila.client_id === user.id) return NextResponse.json({ error: "Esta solicitud es suya." }, { status: 409 });
    if (!fila.accepted_professional_id || fila.accepted_professional_id !== (pro as { id?: string }).id) {
      respaldo = channel !== "llamada" && await respaldoDeWhatsapp(db, { projectId, proId: String((pro as { id?: string }).id), profileId: user.id }) === "puede";
      if (!respaldo) return NextResponse.json({ error: "El cliente comparte su WhatsApp cuando elige una propuesta.", code: "privado_hasta_elegir" }, { status: 403 });
    }
  }
  // EXACTAMENTE la regla del tablero, ni una condición más. Antes aquí se
  // exigían las dos cosas —permiso Y fecha— mientras el tablero pedía una sola,
  // así que un proyecto anterior al 15 de septiembre que su dueño sacó al
  // tablero a mano SE VEÍA pero su botón de WhatsApp fallaba siempre. Y como
  // ese rechazo compartía el 404 con «no dejó WhatsApp», la pantalla le echaba
  // la culpa al teléfono del cliente. La fecha solo manda donde la columna no
  // existe todavía, que es como se comportaba antes de la migración 207.
  const admitido = hayColumna
    ? fila?.allow_direct_contact === true
    : String(fila?.created_at ?? "") >= TABLERO_PUBLICO_DESDE;
  const elegido = fila?.contact_mode === "proposals" && fila.status === "in_progress";
  // Whoever published it closed their account: it is not on the board. Whoever was already chosen goes on with their job.
  const clienteCerrado = fila?.profiles?.is_disabled === true;
  if (!fila || (fila.status !== "open" && !elegido) || (!admitido && !elegido) || (clienteCerrado && !elegido)) {
    return NextResponse.json({ error: "Esta solicitud ya no recibe mensajes.", code: "no_publicado" }, { status: 404 });
  }
  if (channel === "llamada" && fila.allow_phone_contact !== true) {
    return NextResponse.json({ error: "Esta solicitud no permite llamadas." }, { status: 403 });
  }
  // Nadie se escribe a sí mismo: un profesional también puede publicar proyectos.
  if (fila.client_id === user.id) {
    return NextResponse.json({ error: "Esta solicitud es suya." }, { status: 409 });
  }
  // El proyecto guarda el teléfono del momento de publicarlo; si cambió después,
  // manda el del perfil, que es el que la persona mantiene al día.
  // The encrypted base already keeps that same number, and notes who receives it (docs/infra/datos-de-contacto.md). It decides the permission again with
  // what was just read here; the middleware already asked for the second factor. Null (off, old, or it fails): it comes from Supabase, as always.
  const guardado = await readRequestContact(await contactEnv(), {
    user: { id: user.id }, disabled: false, missing: !(pro as { profiles?: unknown }).profiles, enrolled: false, level: "aal1",
  }, projectId.toLowerCase(), Date.now(), { pro: { id: String((pro as { id?: string }).id), is_banned: (pro as { is_banned?: boolean | null }).is_banned ?? null }, request: {
    client_id: fila.client_id ?? "", status: fila.status ?? "", contact_mode: fila.contact_mode ?? null, allow_direct_contact: fila.allow_direct_contact ?? null,
    allow_phone_contact: fila.allow_phone_contact ?? null, accepted_professional_id: fila.accepted_professional_id ?? null }, backup: respaldo });
  if (guardado && !guardado.given) return NextResponse.json({ error: "Esta solicitud ya no recibe mensajes.", code: "no_publicado" }, { status: 404 });
  const { data: cliente } = await db.from("profiles").select(guardado?.given ? "full_name" : "phone, full_name").eq("id", fila.client_id ?? "").maybeSingle();
  const perfil = cliente as { phone?: string | null; full_name?: string | null } | null;
  let telefono = guardado?.given ? guardado.phone : perfil?.phone || fila.client_phone_snapshot || "";
  // Y si la cuenta no guardó teléfono —proyectos viejos, cuentas creadas con
  // Google—, el de su ficha profesional: quien publica un proyecto puede tener
  // también perfil de profesional, y ahí el WhatsApp es obligatorio.
  if (!guardado?.given && !clienteCerrado && telefono.replace(/\D/g, "").length < 8) {
    const { data: comoPro } = await db.from("professionals").select("whatsapp").eq("profile_id", fila.client_id ?? "").maybeSingle();
    telefono = (comoPro as { whatsapp?: string | null } | null)?.whatsapp || telefono;
  }
  const crudo = telefono.replace(/\D/g, "");
  if (crudo.length < 8) return NextResponse.json({ error: "Este cliente no dejó un WhatsApp.", code: "sin_whatsapp" }, { status: 404 });
  const numero = crudo.length === 8 ? `506${crudo}` : crudo;

  const perfilPro = pro as { business_name?: string | null; profiles?: { full_name?: string | null } | null };
  const negocio = (perfilPro.business_name ?? "").trim();
  const quien = nombreDeSaludo(negocio || perfilPro.profiles?.full_name, !!negocio) || "un profesional";
  // A quien publicó se le dice por su primer nombre, no por los cuatro del
  // padrón y en mayúsculas.
  const saludo = nombreDeSaludo(perfil?.full_name);
  const texto = `Hola${saludo ? ` ${saludo}` : ""}, soy ${quien}. ${respaldo ? "Le envié una propuesta para" : "Vi su solicitud"} "${(fila.title ?? "").slice(0, 60)}" en ContrataCR y puedo ayudarle. ¿Lo conversamos?`;
  // LA ÚNICA MEDIDA DE SI EL TABLERO SIRVE. Se publican proyectos y se
  // notifica a toda la categoría, pero no había forma de saber cuántos
  // profesionales llegan a escribirle al cliente: el tablero podía estar
  // vacío de respuestas y el panel se veía igual.
  await recordServerInteraction(db, req as NextRequest, {
    type: channel === "llamada" ? "project_lead_phone" : "project_lead_whatsapp",
    professionalId: (perfilPro as { id?: string }).id ?? null,
    viewerUserId: user.id,
    source: "project",
    metadata: { project_id: projectId, channel: channel === "llamada" ? "phone" : "whatsapp" },
  });
  const metaConversion = await recordGrowthConversion(req,"professional_project_contact",`${pro.id}:${projectId}`,user.id);
  return NextResponse.json(
    {
      href: `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`,
      metaConversion,
      // El mismo número, para llamar, SOLO si quien publicó lo autorizó. No se
      // puede saber si un número está en WhatsApp —Meta no lo expone—, así que
      // cuando no lo está el proyecto queda sin contacto; esto lo resuelve, pero
      // con permiso. Va también aquí y no solo en la pantalla: si el permiso
      // viviera únicamente en el botón, bastaría llamar a esta ruta para
      // obtener el número igual.
      ...(fila.allow_phone_contact === true && !respaldo ? { tel: `tel:+${numero}` } : {}),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

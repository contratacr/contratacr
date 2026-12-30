import { openAccount, refuseClosed } from "@/lib/session/closed";
import {requestQuoteCreateSchema,requestQuoteResponseSchema,requestQuoteDto,requestQuoteFailure,isRequestQuote} from '@/lib/pro/request-quotes';
import {proApiAccess} from '@/lib/pro/api-access';
import {onlyInBase} from '@/lib/pro/core/door';
import {coreOn} from '@/lib/pro/core/switch';
import {crTodayISO} from '@/lib/time-cr';
import { formatFullPersonName, getProfessionalDisplayName } from "@/lib/display-name";
import { recordGrowthConversion } from "@/lib/analytics/growth-server";
import { NextRequest, NextResponse } from "next/server";
import { respuestaDeFallo } from "@/lib/api-failure";
import { projectForProfessional } from "@/lib/projects/project-access-server";
import { mensajeDeError } from "@/lib/api-errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordServerInteraction } from "@/lib/analytics/server-interactions";
import { auditUserAction } from "@/lib/audit/user-action";
import { writeSourceColumns } from "@/lib/security/write-guard";
import { QUOTE_MAX_CLIENT, codigoDeCotizacion, hastaPalabra, quoteTotals, sanitizeQuoteItems, type QuoteItem, type QuoteTaxMode } from "@/lib/quotes";
import { invitarAResenaAhora } from "@/lib/notifications/invitar-ahora";
import { quoteValidUntil } from "@/lib/quote-validity";
import {PRO_ENABLED} from '@/lib/pro/enabled';
import { areaWasFirst, settleArea } from "@/lib/data-d1";
import { answersOf } from "@/lib/quote-answers";
import { cuentaQueNoLee } from "@/lib/account/copia";
import { contactEnv, forgetQuote, readQuoteContacts, saveQuoteContact, type Asker } from "@/lib/contact/door";

/**
 * Cotizaciones: el profesional las crea desde su sección (a cualquier cliente,
 * con nombre y WhatsApp) o sobre un proyecto; el cliente las acepta o
 * rechaza desde su panel o desde el enlace público. Las escrituras usan la
 * llave de servicio tras verificar quién es quién.
 */
/** Las columnas son enteras; los centavos de una cotización en dólares salen de sus renglones. */
const enterosDe = (t: ReturnType<typeof quoteTotals>) => ({ subtotal: Math.round(t.subtotal), tax_amount: Math.round(t.tax_amount), total: Math.round(t.total) });
const TAX_MODES = new Set<QuoteTaxMode>(["incluido", "mas_iva", "exento"]);
const SELECT = "id, professional_id, client_id, client_name, client_phone, client_cedula, client_email, public_code, quote_number, project_id, proposal_id, title, items, tax_mode, subtotal, tax_amount, total, notes, valid_until, status, accepted_at, declined_at, created_at, updated_at";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function tableMissing(message?: string | null) {
  return /relation .*quotes.* does not exist|Could not find the table|schema cache/i.test(message ?? "");
}

/** For the encrypted base of contacts: every caller of this has already refused a closed account. */
const asker = (id: string): Asker => ({ user: { id }, disabled: false, missing: false, enrolled: false, level: "aal1" });

async function whoAmI() {
  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  if (!user) return null;
  const admin = createAdminClient();
  // A failed read is not "this person is not a professional": it told a professional that only professionals send quotes.
  const leer = () => admin.from("professionals").select("id, slug, business_name, is_banned, profiles(full_name, avatar_url, is_disabled)").eq("profile_id", user.id).maybeSingle();
  let { data: pro, error } = await leer();
  if (error) ({ data: pro, error } = await leer());
  if (error) { console.error("[quotes] professional lookup failed", error.message); return "sin-datos" as const; }
  const proName = (pro?.profiles as { full_name?: string | null } | null)?.full_name ?? null;
  // La foto o logo del profesional va en el PDF de la cotización (14-dic-2026).
  const proPhoto = (pro?.profiles as { avatar_url?: string | null } | null)?.avatar_url ?? null;
  const proFullName = (pro?.business_name as string | null)?.trim() || formatFullPersonName(proName) || null;
  const proDisplayName = getProfessionalDisplayName(proName ?? "", pro?.business_name ?? undefined).primaryDesktop;
  // That same read says whether the account of a professional is open: refuseClosed does not ask again.
  const profile = pro?.profiles as { is_disabled?: boolean | null } | null | undefined, open = profile && profile.is_disabled !== true ? { open: true as const } : {};
  return { user: { ...user, ...open } as typeof user & { open?: true }, banned: !!pro?.is_banned, admin, proId: pro?.id ?? null, proSlug: (pro?.slug as string | null) ?? null, proName, proDisplayName, proFullName, proPhoto };
}

export async function GET(req: NextRequest) {
  const me = await whoAmI();
  if (!me) return NextResponse.json({ error: mensajeDeError(req, { es: "Inicie sesión.", en: "Sign in." }) }, { status: 401 });
  if (me === "sin-datos") return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos conectar con su cuenta. Inténtelo de nuevo.", en: "We could not reach your account. Please try again." }) }, { status: 503 });
  const closed = await refuseClosed(me.user, req);
  if (closed) return closed;
  // La cuenta cerrada y el segundo paso se miran igual que en los números de la cuenta, con su mismo interruptor.
  const negada = await cuentaQueNoLee("estadisticas", req);
  if (negada) return negada;
  const url = new URL(req.url);
  const projectId = url.searchParams.get("projectId");
  // Con el nombre de quien cotiza: el cliente lo ve en "De X" y el profesional
  // lo necesita para la imagen que manda por WhatsApp.
  // Sin el anidado professionals→profiles: ese embed de dos niveles sobre hasta
  // 100 filas era lo caro de esta consulta, y el nombre casi siempre ya se
  // conoce (las cotizaciones propias son del profesional que pregunta). Solo
  // las recibidas como cliente necesitan buscar el nombre, en UNA consulta.
  let q = me.admin.from("quotes").select(SELECT).is("deleted_at", null).order("created_at", { ascending: false }).limit(100);
  if (projectId) q = q.eq("project_id", projectId);
  // Una sola, para armar su PDF en la conversación con el asistente. Vale el mismo filtro de lo propio.
  const soloId = url.searchParams.get("id");
  if (soloId !== null) {
    if (!UUID.test(soloId)) return NextResponse.json({ quotes: [] });
    q = q.eq("id", soloId);
  }
  // Solo lo propio: lo que envié como profesional o lo que me enviaron como cliente.
  q = me.proId ? q.or(`client_id.eq.${me.user.id},professional_id.eq.${me.proId}`) : q.eq("client_id", me.user.id);
  // Siempre de Supabase: el nombre, el teléfono y el correo del cliente salen en la lista y no van a D1 (docs/infra/datos-personales-en-d1.md).
  const { data, error } = await q;
  if (error) {
    if (tableMissing(error.message)) return NextResponse.json({ quotes: [], unavailable: true });
    return respuestaDeFallo(req, "quotes", error);
  }
  // What D1 saved and Supabase does not have yet (docs/infra/estados-primero-d1.md).
  const leidas = (data ?? []) as Array<Record<string, unknown>>;
  const filas = areaWasFirst("estados") ? (await (await import("@/lib/account/estados-primero")).quotesNow(leidas, me.user.id)).filter((row) => !projectId || row.project_id === projectId) : leidas;
  const ajenos = [...new Set(
    filas.map((row) => row.professional_id as string | null)
      .filter((id): id is string => !!id && id !== me.proId),
  )];
  const nombres = new Map<string, string | null>();
  const completos = new Map<string, string | null>();
  const fotos = new Map<string, string | null>();
  if (ajenos.length) {
    const { data: otros } = await me.admin
      .from("professionals")
      .select("id, business_name, profiles(full_name, avatar_url)")
      .in("id", ajenos);
    for (const pro of (otros ?? []) as Array<Record<string, unknown>>) {
      const perfil = pro.profiles as { full_name?: string | null; avatar_url?: string | null } | null;
      fotos.set(pro.id as string, perfil?.avatar_url ?? null);
      completos.set(pro.id as string, (pro.business_name as string | null)?.trim() || formatFullPersonName(perfil?.full_name) || null);
      nombres.set(pro.id as string, getProfessionalDisplayName(perfil?.full_name ?? "", pro.business_name as string | undefined).primaryDesktop);
    }
  }
  // What was answered to the ones without an account (950): only of the own ones, which are the ones that show it.
  const sueltas = filas.filter((row) => !!me.proId && row.professional_id === me.proId && !row.client_id && !row.project_id).map((row) => String(row.id));
  const respuestas = sueltas.length ? await answersOf(me.admin, sueltas) : null;
  // The client's phone and e-mail of the own ones, from the encrypted base when it answers (docs/infra/datos-de-contacto.md, "Cotizaciones"). Off, or without them, as Supabase says.
  const propias = filas.filter((row) => !!me.proId && row.professional_id === me.proId).map((row) => String(row.id));
  const contactos = propias.length ? await readQuoteContacts(await contactEnv(), asker(me.user.id), propias) : null;
  const quotes = filas.map((row) => ({
    ...row,
    ...(contactos?.has(String(row.id)) ? { client_phone: contactos.get(String(row.id))!.phone, client_email: contactos.get(String(row.id))!.email } : {}),
    ...(respuestas && sueltas.includes(String(row.id)) ? { answer: respuestas.get(String(row.id)) ?? null } : {}),
    professional_full_name: row.professional_id === me.proId ? me.proFullName : completos.get(row.professional_id as string) ?? null,
    professional_photo: row.professional_id === me.proId ? me.proPhoto : fotos.get(row.professional_id as string) ?? null,
    professional_name: row.professional_id === me.proId
      ? me.proDisplayName
      : nombres.get(row.professional_id as string) ?? null,
    ...(soloId !== null && row.professional_id === me.proId ? { professional_slug: me.proSlug } : {}),
  }));
  return NextResponse.json({ quotes, conAsistente: process.env.ASISTENTE_COTIZACIONES?.trim() === "on" });
}

/** El monto en rangos: el tamaño típico de una cotización sin guardar el
 *  precio exacto de cada trabajo en la tabla de métricas. */
function rangoDeMonto(total: number): string {
  if (!Number.isFinite(total) || total <= 0) return "sin_monto";
  if (total < 25_000) return "menos_de_25k";
  if (total < 100_000) return "25k_100k";
  if (total < 500_000) return "100k_500k";
  return "mas_de_500k";
}

export async function POST(req: NextRequest) {
  const me = await whoAmI();
  if (!me) return NextResponse.json({ error: mensajeDeError(req, { es: "Inicie sesión.", en: "Sign in." }) }, { status: 401 });
  if (me === "sin-datos") return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos conectar con su cuenta. Inténtelo de nuevo.", en: "We could not reach your account. Please try again." }) }, { status: 503 });
  const closed = await refuseClosed(me.user, req);
  if (closed) return closed;
  if (!me.proId) return NextResponse.json({ error: mensajeDeError(req, { es: "Solo los profesionales envían cotizaciones.", en: "Only professionals send quotes." }) }, { status: 403 });
  const limited = await enforceRateLimit(req, `quotes-${me.user.id}`, 40, 3_600_000);
  if (limited) return limited;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  // `documentLang` ("es" | "en", opcional): el idioma del documento. Va en los renglones, que es donde se guarda; sin él, el de quien lo mira.
  const documentLang = body.documentLang === "es" || body.documentLang === "en" ? body.documentLang : null;
  let items = sanitizeQuoteItems(documentLang && Array.isArray(body.items) ? body.items.map((i) => (i && typeof i === "object" ? { ...i, lang: documentLang } : i)) : body.items);
  if (items.length === 0) return NextResponse.json({ error: mensajeDeError(req, { es: "Agregue al menos un renglón con descripción y precio.", en: "Add at least one line with a description and a price." }) }, { status: 400 });
  const taxMode = TAX_MODES.has(body.taxMode as QuoteTaxMode) ? (body.taxMode as QuoteTaxMode) : "incluido";
  const title = String(body.title ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || null;
  const notes = String(body.notes ?? "").trim().slice(0, 1000) || null;
  const validDays = Math.min(90, Math.max(1, Number(body.validDays) || 15));
  const projectId = typeof body.projectId === "string" ? body.projectId : null;
  const clientName = hastaPalabra(String(body.clientName ?? ""), QUOTE_MAX_CLIENT) || null;
  const clientPhone = String(body.clientPhone ?? "").replace(/[^\d+]/g, "").slice(0, 20) || null;
  const clientCedula = String(body.clientCedula ?? "").replace(/\D/g, "").slice(0, 20) || null;
  const clientEmail = String(body.clientEmail ?? "").trim().slice(0, 120).toLowerCase() || null;
  if (!projectId && !clientName) return NextResponse.json({ error: mensajeDeError(req, { es: "Escriba para quién es la cotización.", en: "Enter who the quote is for." }) }, { status: 400 });

  if(body.sourceRequestId!==undefined&&(projectId||body.proProjectContext===true))return NextResponse.json({error:mensajeDeError(req, { es: "No mezcle una solicitud con un proyecto.", en: "Do not mix a request with a project." })},{status:400});

  // El contexto: un proyecto que el profesional está atendiendo.
  let clientId: string | null = null; let contextTitle = "";
  if (projectId) {
    // Quien cotiza una solicitud es quien la está atendiendo: la que el cliente le envió o le adjudicó, una abierta
    // en el tablero, o una en la que los dos ya tienen algo (project-access.ts). El id solo no alcanza.
    let p;
    try { p = await projectForProfessional(me.admin, projectId, me.proId); }
    catch (error) { return respuestaDeFallo(req, "quotes", error, { status: 503 }); }
    if (!p?.allowed) return NextResponse.json({ error: mensajeDeError(req, { es: "Solicitud no encontrada.", en: "Request not found." }) }, { status: 404 });
    clientId = p.clientId; contextTitle = p.title;
  }
  if(PRO_ENABLED&&body.proProjectContext===true){
    const access=await proApiAccess(req);if(access.error)return access.error;
    const closed=await onlyInBase(access.user.id,req);if(closed)return closed;
    if(me.banned)return NextResponse.json({error:mensajeDeError(req, { es: "Sin acceso", en: "No access" })},{status:403});
    const project=projectId?await me.admin.from('projects').select('status,allow_direct_contact,client_id').eq('id',projectId).maybeSingle():null;
    if(!project?.data||project.error||project.data.status!=='open'||!project.data.allow_direct_contact)return NextResponse.json({error:mensajeDeError(req, { es: "Solicitud no disponible", en: "Request not available" })},{status:404});
    if(project.data.client_id===me.user.id)return NextResponse.json({error:mensajeDeError(req, { es: "No puede cotizar su propia solicitud", en: "You cannot quote your own request" })},{status:403});
    const contact=await me.admin.from('pro_clients').select('id,archived').eq('user_id',me.user.id).eq('id','reservation-'+project.data.client_id).maybeSingle();
    if(contact.error||!contact.data||contact.data.archived)return NextResponse.json({error:mensajeDeError(req, { es: "Prepare el cliente desde la solicitud", en: "Prepare the client from the request" })},{status:409});
  }
  if (projectId && !clientId) return NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud no tiene una cuenta de cliente a la que enviarle la cotización.", en: "This request has no client account to send the quote to." }) }, { status: 400 });

  // A request-backed quote is a local-only, causal transaction, never an email/name match.
  if(body.sourceRequestId!==undefined){
    if(!PRO_ENABLED)return NextResponse.json({error:mensajeDeError(req, { es: "No disponible", en: "Not available" })},{status:404});
    if(projectId||body.proProjectContext===true)return NextResponse.json({error:mensajeDeError(req, { es: "No mezcle una solicitud con un proyecto.", en: "Do not mix a request with a project." })},{status:400});
    const access=await proApiAccess(req);if(access.error)return access.error;
    const closed=await onlyInBase(access.user.id,req);if(closed)return closed;
    const parsed=requestQuoteCreateSchema.safeParse({sourceRequestId:body.sourceRequestId,clientActionId:body.clientActionId,clientName,clientPhone,clientCedula,clientEmail,title,items,taxMode,notes,validDays});
    if(!parsed.success)return NextResponse.json({error:mensajeDeError(req, { es: "Revise la solicitud y los datos de la cotización.", en: "Check the request and the quote details." })},{status:400});
    const saved=await access.db.rpc('pro_request_quote_create',{p_actor:access.user.id,p_input:parsed.data,p_source:{...writeSourceColumns(req),public_code:codigoDeCotizacion()}});
    if(saved.error)return requestQuoteFailure(saved.error);
    if(!saved.data?.quote||typeof saved.data.sourceRequestId!=='string')return requestQuoteFailure(null);
    return NextResponse.json({quote:{...requestQuoteDto(saved.data.quote,saved.data.sourceRequestId),professional_name:me.proDisplayName,professional_full_name:me.proFullName}},{headers:{'Cache-Control':'no-store, private'}});
  }

  // `documentId`: el asistente fija el id antes de guardar. Confirmar dos veces no hace dos cotizaciones, y cambiar
  // algo después de entregarla actualiza la misma. Solo la propia, suelta y que nadie ha respondido.
  const documentId = typeof body.documentId === "string" ? body.documentId : null;
  if (documentId !== null) {
    if (!UUID.test(documentId) || projectId) return NextResponse.json({ error: mensajeDeError(req, { es: "Revise los datos de la cotización.", en: "Check the quote details." }) }, { status: 400 });
    // What was done with it reaches Supabase first: a change of what it says never goes over it.
    if (!await settleArea("estados", [documentId])) return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo guardar la cotización. Intente de nuevo.", en: "The quote could not be saved. Try again." }) }, { status: 503 });
    const previa = await me.admin.from("quotes").select(`${SELECT}, deleted_at`).eq("id", documentId).maybeSingle();
    if (previa.error) return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo guardar la cotización. Intente de nuevo.", en: "The quote could not be saved. Try again." }) }, { status: 503 });
    if (previa.data) {
      const p = previa.data as unknown as Record<string, unknown>;
      const cerrada = () => NextResponse.json({ error: mensajeDeError(req, { es: "Esta cotización ya no se puede cambiar. Haga una nueva.", en: "This quote can no longer be changed. Make a new one." }) }, { status: 409 });
      if (p.professional_id !== me.proId || p.status !== "sent" || p.project_id || p.client_id || p.deleted_at) return cerrada();
      if (PRO_ENABLED) {
        const ligada = await isRequestQuote(me.admin, documentId);
        if (ligada.data || (ligada.error && !["42P01", "PGRST205"].includes(ligada.error.code))) return cerrada();
      }
      // Quien la cambia sin decir el idioma no se lo quita.
      const antes = (p.items as QuoteItem[] | null)?.find((i) => i.lang)?.lang;
      if (antes && !items.some((i) => i.lang)) items = items.map((i) => ({ ...i, lang: antes }));
      const cambio = { client_name: clientName, client_phone: clientPhone, client_cedula: clientCedula, client_email: clientEmail, title, items, tax_mode: taxMode, ...enterosDe(quoteTotals(items, taxMode)), notes, valid_until: quoteValidUntil(validDays), updated_at: new Date().toISOString() };
      const { data: nueva, error: fallo } = await me.admin.from("quotes").update(cambio).eq("id", documentId).eq("professional_id", me.proId).eq("status", "sent").is("project_id", null).is("client_id", null).is("deleted_at", null).select(SELECT).maybeSingle();
      if (fallo) return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo guardar la cotización. Intente de nuevo.", en: "The quote could not be saved. Try again." }) }, { status: 500 });
      if (!nueva) return cerrada();
      await saveQuoteContact(await contactEnv(), asker(me.user.id), documentId, { phone: clientPhone, email: clientEmail });
      await auditUserAction(me.admin, req, { actorUserId: me.user.id, actorRole: "professional", action: "quote.update", entityTable: "quotes", entityId: documentId, entityOwnerUserId: me.user.id, afterData: cambio });
      return NextResponse.json({ quote: { ...nueva, professional_name: me.proDisplayName, professional_full_name: me.proFullName, professional_photo: me.proPhoto } });
    }
  }

  // El consecutivo del profesional: 1, 2, 3… Si dos cotizaciones salen al mismo
  // tiempo, la segunda choca con el índice único y se reintenta con el siguiente.
  const admin = me.admin; const proId = me.proId;
  async function siguienteNumero() {
    const { data } = await admin.from("quotes").select("quote_number").eq("professional_id", proId).order("quote_number", { ascending: false }).limit(1).maybeSingle();
    return Number(data?.quote_number ?? 0) + 1;
  }

  const validUntil = quoteValidUntil(validDays);
  const totals = enterosDe(quoteTotals(items, taxMode));
  const insert = {
    ...(documentId ? { id: documentId } : {}),
    professional_id: me.proId, client_id: clientId, client_name: clientName, client_phone: clientPhone, client_cedula: clientCedula, client_email: clientEmail, public_code: codigoDeCotizacion(),
    project_id: projectId,
    title: title ?? (contextTitle || null), items, tax_mode: taxMode, ...totals, notes, valid_until: validUntil, status: "sent",
    ...writeSourceColumns(req),
  };
  let data: Record<string, unknown> | null = null; let error: { message: string } | null = null;
  for (let intento = 0; intento < 3 && !data; intento++) {
    const numero = await siguienteNumero();
    const res = await me.admin.from("quotes").insert({ ...insert, quote_number: numero }).select(SELECT).single();
    // Dos toques a la vez con el mismo id: la segunda encuentra la que ya se guardó.
    if (res.error && documentId && /quotes_pkey/i.test(res.error.message)) {
      const ya = await me.admin.from("quotes").select(SELECT).eq("id", documentId).eq("professional_id", proId).is("deleted_at", null).maybeSingle();
      if (ya.data) return NextResponse.json({ quote: { ...ya.data, professional_name: me.proDisplayName, professional_full_name: me.proFullName, professional_photo: me.proPhoto } });
    }
    if (res.error && /idx_quotes_number_per_pro|duplicate key/i.test(res.error.message)) continue;
    data = res.data as Record<string, unknown> | null; error = res.error;
  }
  if (data) {
    await saveQuoteContact(await contactEnv(), asker(me.user.id), String(data.id), { phone: clientPhone, email: clientEmail });
    // Cuántas cotizaciones se mandan, por profesional y servicio. El monto va
    // en rangos, no exacto: sirve para ver el tamaño típico sin guardar el
    // precio de cada trabajo en la tabla de métricas.
    const totalCrc = Number((data as Record<string, unknown>).total ?? 0);
    await recordServerInteraction(me.admin, req, {
      type: "quote_created",
      professionalId: me.proId,
      viewerUserId: me.user.id,
      source: "api",
      metadata: { rango: items.some((i) => i.currency) ? "en_dolares" : rangoDeMonto(totalCrc), tiene_proyecto: !!projectId },
    });
  }
  if (error || !data) {
    if (error && tableMissing(error.message)) return NextResponse.json({ error: mensajeDeError(req, { es: "Las cotizaciones todavía no están habilitadas.", en: "Quotes are not enabled yet." }) }, { status: 503 });
    return respuestaDeFallo(req, "quotes", error ?? "no row", { textos: { es: "No se pudo crear la cotización. Inténtelo de nuevo.", en: "The quote could not be created. Please try again." } });
  }

  await auditUserAction(me.admin, req, { actorUserId: me.user.id, actorRole: "professional", action: "quote.create", entityTable: "quotes", entityId: String(data.id), entityOwnerUserId: me.user.id, afterData: insert });

  // No automatic client notice. Local Pro project quotes remain available in
  // the existing client project view; loose documents can be shared explicitly.

  const [respuestas] = await Promise.all([projectId ? null : answersOf(me.admin, [String(data.id)]), invitarAResenaAhora(me.user.id)]);
  return NextResponse.json({ quote: { ...data, ...(respuestas ? { answer: null } : {}), professional_name: me.proDisplayName, professional_full_name: me.proFullName, professional_photo: me.proPhoto } });
}

type Cambio = { id?: string; action?: string; projectId?: string; clientActionId?:string; expectedUpdatedAt?:string };
/** Retirar, quitar, borrar, aceptar y rechazar cambian solo el estado: con D1 primero (docs/infra/estados-primero-d1.md) se guardan ahí. Lo demás, y todo con eso apagado, como siempre. */
export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as Cambio;
  let account: Account | undefined;
  const comoSiempre = () => cambiarCotizacion(req, body, account);
  const user = areaWasFirst("estados") ? await safeGetUser(await createClient()) : null;
  if (!user) return comoSiempre();
  // With the database down D1 still keeps the change (docs/infra/estados-primero-d1.md): only an account known to be closed stops here.
  const known = await openAccount<object>(user, req, "id");
  if (known.refused?.status === 403) return known.refused;
  if (!known.refused) account = known;
  const { changeState, quoteAct } = await import("@/lib/account/estados-primero");
  const id = String(body.id ?? "").toLowerCase(), action = String(body.action ?? "");
  const propia = action === "withdraw" || action === "detach" || action === "delete";
  // Quien responde lo hace desde el sitio, como lo pide la ruta con Pro.
  const responde = (action === "accept" || action === "decline") && req.headers.get("origin") === `${req.nextUrl.protocol}//${req.headers.get("host") || req.nextUrl.host}`;
  const r = await changeState("quotes", user.id, id, propia || responde ? (row) => (row.updated_at ? quoteAct(user.id.toLowerCase(), id, action as Parameters<typeof quoteAct>[2], String(row.updated_at)) : null) : null, comoSiempre);
  if (r instanceof Response) return r;
  if (!r) return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos guardar el cambio. Inténtelo de nuevo.", en: "We could not save the change. Please try again." }) }, { status: 503 });
  const { before, at, again } = r;
  if (action === "delete") await forgetQuote(await contactEnv(), asker(user.id), id);
  const patch = action === "withdraw" ? { status: "withdrawn" } : action === "detach" ? { project_id: null, proposal_id: null, client_id: null } : action === "delete" ? { deleted_at: at }
    : action === "accept" ? { status: "accepted", accepted_at: at } : { status: "declined", declined_at: at };
  const admin = createAdminClient();
  if (!again) await auditUserAction(admin, req, { actorUserId: user.id, actorRole: propia ? "professional" : "client", action: `quote.${action}`, entityTable: "quotes", entityId: id, entityOwnerUserId: action === "withdraw" || !propia ? before.client_id as string | null : user.id, afterData: { ...patch, updated_at: at } });
  if (action === "accept" && before.maker_id) await recordGrowthConversion(req, "professional_project_accepted", `project:${before.project_id}`, String(before.maker_id), { metaAllowed: false });
  // Lo que la cotización dice no está en D1: la pantalla ya lo tiene, y le suma esto.
  return NextResponse.json(action === "delete" ? { deleted: true } : { quote: { id, ...patch, updated_at: at } });
}

type Account = Awaited<ReturnType<typeof openAccount<object>>>;
async function cambiarCotizacion(req: NextRequest, body: Cambio, known?: Account) {
  const me = await whoAmI();
  if (!me) return NextResponse.json({ error: mensajeDeError(req, { es: "Inicie sesión.", en: "Sign in." }) }, { status: 401 });
  if (me === "sin-datos") return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos conectar con su cuenta. Inténtelo de nuevo.", en: "We could not reach your account. Please try again." }) }, { status: 503 });
  const account = known ?? await openAccount<object>(me.user, req, "id");
  if (account.refused) return account.refused;
  const id = String(body.id ?? ""); const action = String(body.action ?? "");
  if (!id || !["accept", "decline", "withdraw", "attach", "detach", "delete"].includes(action)) return NextResponse.json({ error: mensajeDeError(req, { es: "Acción no válida.", en: "Invalid action." }) }, { status: 400 });
  const { data: q, error } = await me.admin.from("quotes").select(SELECT).eq("id", id).is("deleted_at", null).maybeSingle();
  if (error || !q) return NextResponse.json({ error: mensajeDeError(req, { es: "Cotización no encontrada.", en: "Quote not found." }) }, { status: 404 });

  if(PRO_ENABLED){
    const linked=await isRequestQuote(me.admin,id);
    if(linked.error&&!['42P01','PGRST205'].includes(linked.error.code))return requestQuoteFailure(linked.error);
    if(linked.data&&q.status==='accepted'&&q.professional_id===me.proId&&['withdraw','delete'].includes(action))return NextResponse.json({error:mensajeDeError(req,{es:'La cotización ya fue aceptada y se conserva como parte del acuerdo. Proponga los cambios desde la cita.',en:'This quote has been accepted and is kept as part of the agreement. Propose changes from the appointment.'})},{status:409});
    if(linked.data&&['accept','decline'].includes(action)){
      const expected=`${req.nextUrl.protocol}//${req.headers.get('host')||req.nextUrl.host}`;
      if(req.headers.get('origin')!==expected)return NextResponse.json({error:mensajeDeError(req, { es: "Origen no autorizado", en: "Origin not allowed" })},{status:403});
      const parsed=requestQuoteResponseSchema.safeParse({id,action,clientActionId:body.clientActionId,expectedUpdatedAt:body.expectedUpdatedAt});
      if(!parsed.success)return NextResponse.json({error:mensajeDeError(req, { es: "Actualice la cotización antes de responder.", en: "Refresh the quote before answering." })},{status:400});
      // The answer changes the appointment of the business: only where that business is.
      if(coreOn()){const asked=await me.admin.from('pro_appointment_requests').select('owner_id').eq('id',linked.data.request_id).maybeSingle();if(asked.error||!asked.data)return requestQuoteFailure(asked.error);const closed=await onlyInBase(asked.data.owner_id,req);if(closed)return closed;}
      const response=await me.admin.rpc('pro_request_quote_respond',{p_actor:me.user.id,p_input:parsed.data});
      if(response.error)return requestQuoteFailure(response.error);
      if(!response.data?.quote||typeof response.data.sourceRequestId!=='string')return requestQuoteFailure(null);
      return NextResponse.json({quote:requestQuoteDto(response.data.quote,response.data.sourceRequestId)},{headers:{'Cache-Control':'no-store, private'}});
    }
  }

  const localProjectResponse=PRO_ENABLED&&!!q.project_id&&['accept','decline'].includes(action);
  if(localProjectResponse){
    const profile=me.user.open?{error:null,data:{is_disabled:false}}:await account.profile();if(profile.error)return NextResponse.json({error:mensajeDeError(req, { es: "No disponible", en: "Not available" })},{status:503});if(!profile.data||profile.data.is_disabled)return NextResponse.json({error:mensajeDeError(req, { es: "Sin acceso", en: "No access" })},{status:403});
    if(q.client_id!==me.user.id)return NextResponse.json({error:mensajeDeError(req,{es:'Solo el cliente puede responder la cotización.',en:'Only the client can answer the quote.'})},{status:403});
    const expected=`${req.nextUrl.protocol}//${req.headers.get('host')||req.nextUrl.host}`;
    if(req.headers.get('origin')!==expected)return NextResponse.json({error:mensajeDeError(req, { es: "Origen no autorizado", en: "Origin not allowed" })},{status:403});
    if(q.valid_until&&q.valid_until<crTodayISO())return NextResponse.json({error:mensajeDeError(req,{es:'La cotización está vencida.',en:'The quote has expired.'})},{status:409});
  }

  // Local Pro choice quotes must be answered against their immutable version.
  // The production and ordinary quote paths retain their existing behavior.
  if (PRO_ENABLED && ["accept", "decline"].includes(action)) {
    const choices = await me.admin.from("pro_quote_choices").select("quote_id").eq("quote_id", id).maybeSingle();
    if (choices.error && !["42P01", "PGRST205"].includes(choices.error.code)) return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo comprobar la versión de la cotización.", en: "The quote version could not be checked." }) }, { status: 503 });
    if (choices.data) return NextResponse.json({ error: mensajeDeError(req, { es: "Revise y responda los complementos desde Citas antes de aceptar esta cotización.", en: "Review and answer the add-ons in Appointments before accepting this quote." }) }, { status: 409 });
  }

  // Borrar: solo las que no están en un proyecto (ahí se retira, que
  // deja rastro) y solo si nadie respondió. El número NO se reutiliza.
  if (action === "delete") {
    if (q.professional_id !== me.proId) return NextResponse.json({ error: mensajeDeError(req, { es: "Solo quien la hizo puede borrarla.", en: "Only the person who made it can delete it." }) }, { status: 403 });
    if (q.project_id) return NextResponse.json({ error: mensajeDeError(req, { es: "Está en una solicitud: quítela de ahí primero.", en: "It belongs to a request: remove it from there first." }) }, { status: 409 });
    const patch = { deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    const { error: upErr } = await me.admin.from("quotes").update(patch).eq("id", id);
    if (upErr) return respuestaDeFallo(req, "quotes", upErr);
    await forgetQuote(await contactEnv(), asker(me.user.id), id);
    await auditUserAction(me.admin, req, { actorUserId: me.user.id, actorRole: "professional", action: "quote.delete", entityTable: "quotes", entityId: id, entityOwnerUserId: me.user.id, afterData: patch });
    return NextResponse.json({ deleted: true });
  }

  if (q.status !== "sent") return NextResponse.json({ error: mensajeDeError(req, { es: "Esta cotización ya se cerró.", en: "This quote is already closed." }) }, { status: 409 });

  // Quitarla del proyecto: vuelve a ser un documento suelto. Solo
  // mientras nadie la haya respondido (arriba ya se exige status "sent").
  if (action === "detach") {
    if (q.professional_id !== me.proId) return NextResponse.json({ error: mensajeDeError(req, { es: "Solo quien la hizo puede quitarla.", en: "Only the person who made it can remove it." }) }, { status: 403 });
    const patch = { project_id: null, proposal_id: null, client_id: null, updated_at: new Date().toISOString() };
    let update=me.admin.from("quotes").update(patch).eq("id", id).eq("status", "sent");
  if(PRO_ENABLED&&q.project_id)update=update.eq('project_id',q.project_id).is('deleted_at',null);
  const { data: updated, error: upErr } = await update.select(SELECT).maybeSingle();
  if(!upErr&&!updated)return NextResponse.json({error:mensajeDeError(req,{es:'La cotización cambió. Actualice antes de responder.',en:'The quote changed. Refresh before responding.'})},{status:409});
    if (upErr) return respuestaDeFallo(req, "quotes", upErr);
    await auditUserAction(me.admin, req, { actorUserId: me.user.id, actorRole: "professional", action: "quote.detach", entityTable: "quotes", entityId: id, entityOwnerUserId: me.user.id, afterData: patch });
    return NextResponse.json({ quote: updated });
  }

  // Mandarla a un proyecto del app: la cotización queda pegada a
  // ese trabajo y el cliente la ve (y la acepta) desde su panel.
  if (action === "attach") {
    if (q.professional_id !== me.proId) return NextResponse.json({ error: mensajeDeError(req, { es: "Solo quien la hizo puede enviarla.", en: "Only the person who made it can send it." }) }, { status: 403 });
    const projectId = typeof body.projectId === "string" ? body.projectId : null;
    if (!projectId) return NextResponse.json({ error: mensajeDeError(req, { es: "Elija una solicitud.", en: "Choose a request." }) }, { status: 400 });
    let p;
    try { p = await projectForProfessional(me.admin, projectId, me.proId ?? ""); }
    catch (error) { return respuestaDeFallo(req, "quotes", error, { status: 503 }); }
    if (!p?.allowed) return NextResponse.json({ error: mensajeDeError(req, { es: "Solicitud no encontrada.", en: "Request not found." }) }, { status: 404 });
    const clientId: string | null = p.clientId;
    if (!clientId) return NextResponse.json({ error: mensajeDeError(req, { es: "Ese trabajo no tiene una cuenta de cliente a la que enviarle la cotización.", en: "That job has no client account to send the quote to." }) }, { status: 400 });
    const patch = { project_id: projectId, client_id: clientId, updated_at: new Date().toISOString() };
    let update=me.admin.from("quotes").update(patch).eq("id", id).eq("status", "sent");
  if(PRO_ENABLED&&q.project_id)update=update.eq('project_id',q.project_id).is('deleted_at',null);
  const { data: updated, error: upErr } = await update.select(SELECT).maybeSingle();
  if(!upErr&&!updated)return NextResponse.json({error:mensajeDeError(req,{es:'La cotización cambió. Actualice antes de responder.',en:'The quote changed. Refresh before responding.'})},{status:409});
    if (upErr) return respuestaDeFallo(req, "quotes", upErr);
    await auditUserAction(me.admin, req, { actorUserId: me.user.id, actorRole: "professional", action: "quote.attach", entityTable: "quotes", entityId: id, entityOwnerUserId: me.user.id, afterData: patch });
    return NextResponse.json({ quote: updated });
  }

  const now = new Date().toISOString();
  let patch: Record<string, unknown>;
  if (action === "withdraw") {
    if (q.professional_id !== me.proId) return NextResponse.json({ error: mensajeDeError(req, { es: "Solo quien la envió puede retirarla.", en: "Only whoever sent it can withdraw it." }) }, { status: 403 });
    patch = { status: "withdrawn", updated_at: now };
  } else {
    if (q.client_id !== me.user.id) return NextResponse.json({ error: mensajeDeError(req, { es: "Solo el cliente puede responder la cotización.", en: "Only the client can answer the quote." }) }, { status: 403 });
    patch = action === "accept" ? { status: "accepted", accepted_at: now, updated_at: now } : { status: "declined", declined_at: now, updated_at: now };
  }
  // The client may be answering by the link at this moment: what is already answered is not written over.
  let update=me.admin.from("quotes").update(patch).eq("id", id).eq("status", "sent");
  if(PRO_ENABLED&&q.project_id)update=update.eq('project_id',q.project_id).is('deleted_at',null);
  const { data: updated, error: upErr } = await update.select(SELECT).maybeSingle();
  if(!upErr&&!updated)return NextResponse.json({error:mensajeDeError(req,{es:'La cotización cambió. Actualice antes de responder.',en:'The quote changed. Refresh before responding.'})},{status:409});
  if (upErr) return respuestaDeFallo(req, "quotes", upErr);
  await auditUserAction(me.admin, req, { actorUserId: me.user.id, actorRole: action === "withdraw" ? "professional" : "client", action: `quote.${action}`, entityTable: "quotes", entityId: id, entityOwnerUserId: q.client_id, afterData: patch });
  if (action === "accept" && q.project_id) {
    const { data: winner } = await me.admin.from("professionals").select("profile_id").eq("id",q.professional_id).maybeSingle();
    // The client accepted. Do not send their browser identity as a professional acquisition.
    // The winner's separate consent/context is unavailable, so keep this result first-party only.
    if (winner?.profile_id) await recordGrowthConversion(req,"professional_project_accepted",`project:${q.project_id}`,winner.profile_id,{ metaAllowed: false });
  }
  // Record the response without automatic messages or notifications. Local
  // project approval does not book a time, close the project or create debt.
  return NextResponse.json({ quote: updated });
}

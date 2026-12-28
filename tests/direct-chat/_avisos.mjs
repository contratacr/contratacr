// What the tests of the one door of the notices share (docs/infra/puerta-de-avisos.md); not a test. Every place of the server that tells somebody
// something, with its real code; the notices and the queue of the phone on an in-memory Postgres (PGlite) with the real trigger. Never a hosted database.
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

/** AVISOS_ROOT points at another copy of the sources, to write down what an earlier version stored (AVISOS_GUARDAR=1). */
export const ROOT = process.env.AVISOS_ROOT || process.cwd();
export const uid = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
export const [ANA, BETO, CARLA, ADMIN, OTRO] = [1, 2, 3, 4, 5].map(uid);
const PRO = uid(50), PRO2 = uid(51), COSA = uid(100), T0 = "2026-10-01T10:00:00.123456+00:00";
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co", NEXT_PUBLIC_APP_URL: "https://site.test", DIR_ENABLED: "true", NEXT_PUBLIC_DIRECTORY_ENABLED: "true" });

const STUBS = {
  "server-only": "", "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>globalThis.__db;", "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__who;export const knownPerson=safeGetUser;",
  "@/lib/data-d1": "export const writeArea=async(_a,f)=>f(),readArea=(_a,db)=>db,refreshAreas=async()=>{},areaWrite=()=>false,areaRead=()=>false,settleArea=async()=>true,areaWasFirst=()=>false,queryArea=async()=>null,writeLed=(_a,_o,_c,f)=>f();",
  "@/lib/auth/admin": "export const getApiAdmin=async()=>({id:globalThis.__admin,fullName:'Equipo'});", "@/lib/moderation/admin": "export const getSupportAdmin=async()=>({id:globalThis.__admin,fullName:'Equipo'});",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null,enforceRateLimitKey=async(k,n)=>globalThis.__cupo?.(k,n)??null;", "@/lib/projects/copia": "export const cuentaQueNoLeeSolicitudes=async()=>null,lectorDeSolicitudes=()=>globalThis.__db,solicitudesEnCopia=()=>false;",
  "@/lib/projects/project-recipients-server": "export const projectRecipients=async()=>globalThis.__tables.destinatarios;", "@/lib/projects/project-identity": "export const projectIdentity=()=>'101110111';",
  "@/lib/projects/proposals-server": "export const loadProjectExtras=async()=>globalThis.__tables.projects[0].extras;", "@/lib/projects/project-conversation": "export const ensureProjectConversation=async()=>null,postCardMessage=async()=>null;",
  "@/lib/verification/identity-verifier": "export const getIdentityVerifier=()=>({lookup:async()=>({unavailable:true})});", "@/lib/verification/account-identity": "export const syncProfessionalVerificationFromAccount=async()=>{};",
  "@/lib/notifications/aviso-por-correo": "const f=(n)=>async(a)=>{globalThis.__mail.push([n,a.campana,a.eventId,a.destinatarios,a.asunto]);return 1;};export const avisarPorCorreo=f('correo'),avisarPorCorreoSinApp=f('sin app');",
  "@/lib/support-notify": "export const notifyUserOfReply=async(a)=>{globalThis.__mail.push(['soporte',a.toEmail,a.subject,a.body]);};", "@/lib/direct-chat/buzon": "export const guardarPrimeroEnObjeto=async()=>null,vaciar=async()=>true,conLosMios=(a)=>a,misMensajesEnEspera=async()=>[],atenderBuzones=async()=>({});", "@/lib/email/send": "export const sendBrevoEmail=async(o)=>{globalThis.__mail.push(['cuenta',o.to,o.subject,o.eventKey]);return {ok:true};},brandedEmailDocument=()=>'',emailLogoMarkup=()=>'',EMAIL_LOGO_DARK_MODE_STYLES='';",
  "./launch-email": "export const sendLaunchEmail=async(m)=>{globalThis.__mail.push(['lugar',m.kind,m.eventId,m.to]);return {status:'sent'};};",
  "@/lib/push/send": "export const sendUserPush=async(p)=>{globalThis.__directos.push(p);};", "@/lib/contact/seguimientos-escritura": "export const contactosParaResena=async()=>true;", "@/lib/contact-followup": "export const WHATSAPP_CONTACT_COOKIE='c',hashContactToken=()=>'h';",
  "@/lib/translation/service-labels": "export const normalizeServiceDisplayName=(x)=>x,suggestEnglishServiceLabel=async(x)=>x,suggestSpanishServiceLabel=async(x)=>x;",
  "@/lib/notifications/invitar-ahora": "export const invitarAResenaAhora=async()=>{};", "@/lib/after-response": "export const despuesDeResponder=(p)=>{globalThis.__luego.push(p);};",
  "next/server": "export class NextResponse extends Response{static json(b,i){return Response.json(b,i)}};export class NextRequest extends Request{};export const after=(f)=>{globalThis.__luego.push(f());};",
  "next/cache": "export const revalidatePath=()=>{},revalidateTag=()=>{};",
};
// Statistics, audit and caches: whatever they are asked for is a function that answers nothing.
const ANY = /^@\/lib\/(analytics|audit|cache|data\/approved-catalog-cache|contact\/no-response-server|admin\/users-data)/;
const NOTHING = "module.exports=Object.create(new Proxy({},{get:(_,k)=>typeof k==='string'&&k!=='__esModule'&&k!=='then'?async()=>null:undefined}));";
const FILES = { ...(existsSync(join(ROOT, "src/lib/notifications/avisar.ts")) ? { puerta: "lib/notifications/avisar" } : {}), verificacion: "lib/verification-notify", partes: "lib/account-deletion/counterparties", duenos: "lib/directory/owner-notices", anuncio: "lib/directory/listing-request-notice", lugar: "lib/directory/place-request-notice", silencio: "lib/support/cierre-por-silencio", empleo: "lib/jobs/aviso-de-cierre", vacante: "lib/jobs/aviso-de-vacante", promo: "lib/notifications/aviso-de-promocion", unaVez: "lib/notifications/once", solicitudes: "app/api/projects/route", propuestas: "app/api/projects/proposals/route", resenas: "app/api/reviews/route", soporte: "app/api/admin/support/route", servicios: "app/api/admin/categories/route" };

export async function cargar() {
  const out = await build({
    stdin: { contents: Object.entries(FILES).map(([n, f]) => `export * as ${n} from "./src/${f}";`).join("\n"), resolveDir: ROOT, loader: "ts" }, absWorkingDir: ROOT, nodePaths: [join(process.cwd(), "node_modules")],
    bundle: true, write: false, format: "esm", platform: "node", tsconfig: join(ROOT, "tsconfig.json"), logLevel: "error", external: ["react", "sharp"], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` },
    plugins: [{ name: "stubs", setup(b) {
      b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(STUBS, a.path) ? { path: a.path, namespace: "stub" } : ANY.test(a.path) ? { path: a.path, namespace: "any" } : undefined));
      b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] })); b.onLoad({ filter: /.*/, namespace: "any" }, () => ({ contents: NOTHING, loader: "js" }));
    } }],
  });
  const file = join(mkdtempSync(join(tmpdir(), "avisos-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "react"/g, `from "${import.meta.resolve("react")}"`));
  return import(file);
}

const migration = (n) => readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8");
const part = (sql, re) => { const m = re.exec(sql); if (!m) throw new Error(String(re)); return m[0]; };
export async function base() {
  const pg = new PGlite();
  await pg.exec(`set timezone='UTC';create table profiles(id uuid primary key,is_disabled boolean default false);insert into profiles select ('0000000'||n||'-0000-4000-8000-000000000000')::uuid from generate_series(1,5) n;
   create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid not null references profiles(id) on delete cascade,type text not null,title text not null,message text not null,data jsonb,read boolean not null default false,created_at timestamptz default now());`);
  await pg.exec(part(migration("167"), /create table if not exists public\.notification_push_outbox \([\s\S]*?\n\);/));
  await pg.exec(part(migration("806"), /create or replace function public\.capture_notification_push_outbox\(\)[\s\S]*?\$\$;/));
  await pg.exec(part(migration("167"), /create trigger trg_capture_notification_push_outbox[\s\S]*?;/));
  await pg.exec("create table notification_once_receipts(user_id uuid,type text,status text,sent_at timestamptz,primary key(user_id,type))"); await pg.exec(part(migration("236"), /create function public\.capture_once_notification_receipt\(\)[\s\S]*?\$\$;/)); await pg.exec(part(migration("236"), /create trigger trg_capture_once_notification_receipt[\s\S]*?;/));
  return pg;
}

/** The notices are real; every other table answers what the case says, whatever it is asked. */
export function client(s) {
  const from = (table) => {
    const pasos = []; let write = null, one = false, cols = null;
    const answer = async () => {
      if (table === "notification_push_outbox") return s.sinCola ? { data: null, error: { code: "42P01", message: "no table" } } : { data: [], error: null };
      if (table === "notifications" && write) {
        if (s.falla) return { data: null, error: s.falla };
        const rows = [write.rows].flat(), names = [...new Set(rows.flatMap((r) => Object.keys(r)))];
        s.escritos += 1;
        try {
          const r = await s.pg.query(`insert into notifications(${names}) select ${names} from jsonb_populate_recordset(null::notifications,$1)${write.once ? " on conflict(id) do nothing" : ""} returning id,user_id`, [JSON.stringify(rows)]);
          return { data: cols ? r.rows : null, error: null };
        } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
      }
      const rows = write ? (globalThis.__tables[`+${table}`] ?? [{ id: COSA }]) : (globalThis.__tables[table] ?? []);
      return { data: one ? rows[0] ?? null : rows, error: null, count: rows.length };
    };
    const q = new Proxy({}, { get: (_, paso) => (paso === "then" ? (si, no) => answer().then(si, no) : (...a) => {
      pasos.push(paso);
      if (paso === "insert") write = { rows: a[0] }; else if (paso === "upsert") write = { rows: a[0], once: a[1]?.onConflict === "id" && a[1]?.ignoreDuplicates === true }; else if (paso === "update" || paso === "delete") write = {};
      else if (paso === "select") cols = a[0] ?? "*"; else if (paso === "single" || paso === "maybeSingle") one = true;
      return q;
    }) });
    return q;
  };
  return { from, rpc: async () => ({ data: null, error: { code: "PGRST202", message: "function not found" } }), auth: { admin: { getUserById: async () => ({ data: {} }), updateUserById: async () => ({}) } } };
}

const pedir = (app, ruta, metodo, body, query = "", cookie) => {
  const r = new Request(`https://site.test/api/x${query}`, { method: metodo, headers: { "content-type": "application/json", origin: "https://site.test" }, ...(metodo === "GET" ? {} : { body: JSON.stringify(body) }) });
  Object.defineProperty(r, "cookies", { value: { get: () => (cookie ? { value: cookie } : undefined) } }); Object.defineProperty(r, "nextUrl", { value: new URL(r.url) });
  return app[ruta][metodo](r).then((x) => { if (x.status !== 200) return x.text().then((t) => { throw new Error(`${ruta} ${metodo} ${x.status} ${t}`); }); });
};
const pro = { id: PRO, profile_id: BETO, slug: "beto-pinta", business_name: "Beto Pinta", whatsapp: "88887777", verification_updated_at: T0, profiles: { full_name: "Beto Rojas", email: "beto@correo.test" }, provincia_id: "san-jose", canton_id: "san-jose-escazu", coverage_country: true };
const solicitud = { id: COSA, client_id: ANA, status: "open", title: "Pintar la sala", description: "Dos paredes", category_id: "pintura", provincia_id: null, canton_id: null, created_at: T0, updated_at: T0, target_professional_id: null, extras: { id: COSA, clientId: ANA, contactMode: "proposals", status: "open", targetProfessionalId: null } };
const caso = { id: COSA, user_id: ANA, name: "Ana", email: "ana@correo.test", subject: "No puedo entrar", topic: "cuenta", status: "in_progress", created_at: T0, last_reply_at: T0, last_reply_role: "admin" };
const perfil = { id: ANA, role: "client", full_name: "Ana Mora", email: "ana@correo.test", phone: "88887777" };
const sugerencia = { id: "techos-verdes", label: "Techos verdes", suggested_by: BETO };
/** Published, with nothing since `desde`. */
const abrir = () => Object.assign(solicitud, { status: "open", updated_at: globalThis.__tables.desde ?? T0 });
const una = (type, data) => [CARLA, BETO].map((user_id) => ({ user_id, type, title: "Titulo", message: "Texto", data, read: false }));

/** name: [who asks, what the database holds, what happens]. `fijo`: its id already came from the fact before the door. */
export const CASOS = {
  ...Object.fromEntries(["verified", "pending", "rejected", "reverted"].map((kind) => [`verificacion ${kind}`, [ADMIN, { professionals: [pro] }, (a) => a.verificacion.notifyVerificationDecision({ professionalId: PRO, kind, reason: kind === "verified" ? null : "La foto no se lee" })]])),
  "apelacion": [BETO, { profiles: [{ id: ADMIN }, { id: OTRO }] }, (a) => a.verificacion.notifyAppealReceived(PRO, "Beto", "Reviso de nuevo")],
  "cuenta eliminada": [null, {}, (a) => a.partes.notifyCounterparties(globalThis.__db, "Ana Mora", [{ userId: BETO, what: "una conversación abierta" }, { userId: CARLA, what: "una conversación abierta" }], COSA)],
  "resena de un negocio": [CARLA, { dir_reviews: [{ id: COSA, place_id: PRO, author_id: CARLA, rating: 5, revision: 1, moderation_status: "published" }], dir_places: [{ id: PRO, slug: "soda-ana", name: "Soda Ana", claim_status: "claimed" }], dir_place_managers: [{ user_id: ANA }, { user_id: BETO }, { user_id: CARLA }] }, (a) => a.duenos.notifyReviewReceived(globalThis.__db, COSA), "fijo"],
  "respuesta a una resena": [ANA, { dir_reviews: [{ id: COSA, place_id: PRO, author_id: CARLA, owner_reply_revision: 1 }], dir_places: [{ slug: "soda-ana", name: "Soda Ana" }] }, (a) => a.duenos.notifyReviewReplied(globalThis.__db, COSA), "fijo"],
  "reserva": [CARLA, { dir_places: [{ id: PRO, name: "Soda Ana" }], dir_place_managers: [{ user_id: ANA }, { user_id: BETO }] }, (a) => a.duenos.notifyReservationReceived(globalThis.__db, { slug: "soda-ana", reservationId: COSA, waitlist: false, day: "2026-12-30", time: "19:00", partySize: 4 }), "fijo"],
  "lista de espera": [CARLA, { dir_places: [{ id: PRO, name: "Soda Ana" }], dir_place_managers: [{ user_id: ANA }] }, (a) => a.duenos.notifyReservationReceived(globalThis.__db, { slug: "soda-ana", reservationId: COSA, waitlist: true, partySize: 2 }), "fijo"],
  "solicitud en un anuncio": [CARLA, { dir_listing_requests: [{ id: COSA, kind: "visit", listing_id: PRO }], dir_listings: [{ seller_profile_id: ANA, title: "Casa en Escazú", public_code: "A1", vertical: "inmuebles" }] }, (a) => a.anuncio.notifyListingRequestReceived(globalThis.__db, COSA), "fijo"],
  ...Object.fromEntries(["publish", "reject"].map((decision) => [`lugar ${decision}`, [ADMIN, { dir_place_actions: [{ actor_id: ANA }], dir_places: [{ slug: "soda-ana", name: "Soda Ana", claim_status: "unclaimed" }], profiles: [perfil] }, (a) => a.lugar.notifyPlaceRequestDecision(globalThis.__db, { placeId: PRO, decision }), "fijo"]])),
  "caso cerrado por silencio": [null, { support_tickets: [caso], profiles: [{ role: "professional" }] }, (a) => a.silencio.cerrarCasosSinRespuesta()],
  "caso cerrado por el equipo": [ADMIN, { support_tickets: [caso], profiles: [perfil] }, (a) => pedir(a, "soporte", "PATCH", { id: COSA, status: "resolved", reason: "no_reply" })],
  "respuesta de soporte": [ADMIN, { support_tickets: [caso], profiles: [perfil], "+support_ticket_messages": [{ id: uid(301) }] }, (a) => pedir(a, "soporte", "POST", { id: COSA, body: "Ya puede entrar" })],
  "empleo cerrado": [ANA, { job_applications: [{ id: uid(401), applicant_id: BETO, status: "pending" }, { id: uid(402), applicant_id: CARLA, status: "reviewed" }, { id: uid(403), applicant_id: OTRO, status: "rejected" }] }, (a) => a.empleo.avisarCierreDeEmpleo(COSA, "Ayudante", T0, ANA)],
  ...Object.fromEntries([true, false].map((aprobado) => [`empleo ${aprobado ? "aprobado" : "devuelto"}`, [ADMIN, {}, (a) => a.empleo.avisarRevisionDeEmpleo({ jobId: COSA, titulo: "Ayudante", duenoId: ANA, aprobado, motivo: "Falta el lugar", revision: T0 })]])),
  "vacante": [ANA, { professionals: [{ profile_id: BETO }, { profile_id: CARLA }, { profile_id: ANA }] }, (a) => a.vacante.avisarVacanteAProfesionales({ jobId: COSA, serviceCategoryId: "pintura", title: "Pintor", employerProfileId: ANA })],
  "promocion": [BETO, { professionals: [pro], interaction_events: [{ viewer_user_id: ANA, event_type: "search_performed", metadata: { provincia: "san-jose" } }, { viewer_user_id: CARLA, event_type: "search_performed", metadata: { provincia: "san-jose" } }] }, (a) => a.promo.avisarPromocionNueva({ offerId: COSA, professionalId: PRO, categoryId: "pintura", title: "Dos por uno" })],
  "invitacion de una vez": [null, {}, (a) => a.unaVez.insertOnceNotifications(globalThis.__db, una("invita_proyecto", { link: "/solicitudes" }))],
  "solicitud nueva": [ANA, { profiles: [perfil], destinatarios: [BETO, CARLA], "+projects": [{ id: COSA, created_at: T0 }] }, (a) => pedir(a, "solicitudes", "POST", { description: "Dos paredes de la sala", categoryId: "pintura", phone: "88887777" })],
  "solicitud sin movimiento": [ANA, { projects: [solicitud] }, (a) => { abrir(); return pedir(a, "solicitudes", "GET", null, "?role=client"); }],
  "solicitud cerrada": [ANA, { projects: [solicitud], proposals: [{ professional_id: PRO }, { professional_id: PRO2 }], professionals: [{ profile_id: BETO }, { profile_id: CARLA }] }, (a) => { abrir(); return pedir(a, "solicitudes", "PATCH", { id: COSA, status: "cancelled" }); }],
  "propuesta nueva": [BETO, { projects: [solicitud], professionals: [pro], "+proposals": [{ id: uid(501) }] }, (a) => pedir(a, "propuestas", "POST", { projectId: COSA, mode: "price", price: 50000, startWhen: "this_week", message: "Con gusto" })],
  "propuesta cambiada": [BETO, { projects: [solicitud], professionals: [pro], proposals: [{ id: uid(501), status: "pending" }] }, (a) => pedir(a, "propuestas", "POST", { projectId: COSA, mode: "price", price: 60000, startWhen: "this_week", message: "Con gusto", sendKey: uid(900) })],
  "propuesta elegida": [ANA, { projects: [solicitud], proposals: [{ id: uid(501), project_id: COSA, professional_id: PRO, status: "pending" }], "+projects": [{ id: COSA, title: "Pintar la sala" }], "+proposals": [{ professional_id: PRO2 }], professionals: [pro, { id: PRO2, profile_id: CARLA }] }, (a) => pedir(a, "propuestas", "PATCH", { proposalId: uid(501), action: "choose" })],
  "resena": [ANA, { profiles: [perfil], professionals: [pro], "+reviews": [{ id: uid(601) }] }, (a) => pedir(a, "resenas", "POST", { professionalId: PRO, rating: 4.5, comment: "Muy buen trabajo, puntual y ordenado." })],
  "resena sin cuenta": [null, { professionals: [pro], whatsapp_contact_followups: [{ id: COSA, professional_id: PRO, client_id: null, anonymous_token_hash: "h", service_name: "Pintura" }], "+reviews": [{ id: uid(601) }] }, (a) => pedir(a, "resenas", "POST", { professionalId: PRO, rating: 5, comment: "Muy buen trabajo, puntual y ordenado.", contactId: COSA, clientName: "Luis Mora" }, "", "token")],
  "servicio aprobado": [ADMIN, { category_suggestions: [sugerencia], service_suggestion_requests: [{ profile_id: ANA }], professionals: [] }, (a) => pedir(a, "servicios", "PATCH", { id: "techos-verdes", status: "approved" }), "fijo"],
  "servicio rechazado": [ADMIN, { category_suggestions: [sugerencia], service_suggestion_requests: [{ profile_id: ANA }] }, (a) => pedir(a, "servicios", "PATCH", { id: "techos-verdes", status: "rejected", reviewReason: "Ya existe" }), "fijo"],
};

const orden = (a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
/** Runs one case `veces` times at once and says what is left: notices, queue of the phone, pushes sent directly, e-mails. */
export async function correr(app, pg, nombre, { veces = 1, sinCola = false, seguidas = false, falla = null, tablas = {} } = {}) {
  const [quien, tables, hecho, fijo] = CASOS[nombre], s = { pg, sinCola, falla, escritos: 0 };
  await pg.exec("delete from notifications;delete from notification_push_outbox;delete from notification_once_receipts");
  Object.assign(globalThis, { __db: client(s), __who: quien && { id: quien, email: "x@correo.test", user_metadata: {} }, __admin: quien, __tables: { ...tables, ...tablas }, __mail: [], __directos: [], __luego: [] });
  if (seguidas) for (let i = 0; i < veces; i++) await hecho(app); else await Promise.all(Array.from({ length: veces }, () => hecho(app)));
  for (let i = 0; i < 3; i++) { await new Promise((r) => setTimeout(r, 1)); await Promise.all(globalThis.__luego.splice(0)); }
  const avisos = (await pg.query("select id,user_id,type,title,message,data,read from notifications")).rows, cola = (await pg.query("select notification_id,user_id,status from notification_push_outbox")).rows;
  const porId = new Map(avisos.map((a) => [a.id, a]));
  return {
    avisos: avisos.map(({ id, ...a }) => (fijo ? { id, ...a } : a)).sort(orden), cola: cola.map((c) => [c.user_id, porId.get(c.notification_id)?.type, c.status]).sort(orden),
    directos: [...globalThis.__directos].sort(orden), correos: [...globalThis.__mail].map((m) => JSON.parse(JSON.stringify(m).replace(/support-close:[^"]*/g, "support-close"))).sort(orden), escritos: s.escritos,
  };
}
export const ANTES = "tests/direct-chat/_avisos-de-antes.json";
export const antes = () => (existsSync(ANTES) ? JSON.parse(readFileSync(ANTES, "utf8")) : null);

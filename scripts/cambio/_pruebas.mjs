// What the rehearsal (ensayo.mjs) asks of the site (_sitio.mjs). Everything answers the list of what is wrong, with the names of the routes and of the kind of account, never what somebody
// wrote nor who it is: empty is right.
import { randomUUID } from "node:crypto";

export const stable = (v) => (Array.isArray(v) ? `[${v.map(stable)}]` : v && typeof v === "object" ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)}}` : JSON.stringify(Object.is(v, -0) ? 0 : v ?? null));
/** Where two answers stop being the same: only the names of the fields. */
export function where(a, b, path = "") {
  if (stable(a) === stable(b)) return null;
  if (a && b && typeof a === "object" && typeof b === "object") for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = where(a[k], b[k], `${path}.${Array.isArray(a) ? "*" : k}`); if (d) return d; }
  // Two moments are told as they are; anything else only by its place: it may be of somebody.
  const moment = (x) => x === null || (typeof x === "string" && /^\d{4}-\d\d-\d\d[T ][\d:.+Z-]*$/.test(x));
  return (path || ".") + (moment(a) && moment(b) ? ` [${a} / ${b}]` : "");
}
const twice = async (f) => { const first = await f(); return first ? f() : null; }; // a minute that ends between the two questions is not a difference

/** The search of businesses and their pages: the database against the copy, for all that is published. */
export async function compareDirectory({ site, rows, rpc, dir }) {
  const { buscador, secciones, paginas, tarjetas, cerca } = site.libs, wrong = [], n = { searches: 0, pages: 0, cards: 0, near: 0 }, options = () => ({ now: Date.now(), source: "127.0.0.1", maxAgeMs: Number.MAX_SAFE_INTEGER });
  const search = async (a) => { n.searches++; const bad = await twice(async () => { const want = await rpc("dir_search", a), got = await buscador.searchFromCopy(dir, a, options()); return got ? where(want, got) : "not answered"; }); if (bad) wrong.push(`search ${a.p_vertical} ${a.p_sort} ${Object.keys(a.p_filters)}${a.p_q ? " text" : ""}${a.p_lat ? " near" : ""}: ${bad}`); };
  const facets = async (a) => { n.searches++; const bad = await twice(async () => { const want = await rpc("dir_facets", a), got = await buscador.facetsFromCopy(dir, a, options()); if (got?.facets) delete got.facets.options; return got ? where(want, got) : "not answered"; }); if (bad) wrong.push(`counts ${a.p_vertical} ${Object.keys(a.p_filters)}: ${bad}`); };
  const zones = rows("select admin_area_1 p,admin_area_2 c from public.dir_places where status='published' and admin_area_2 is not null group by 1,2 order by count(*) desc limit 3"), near = { p_lat: 9.9333, p_lng: -84.0833, p_radius_km: 10 };
  for (const p_vertical of ["lugares", ...Object.keys(secciones.SECTION_VERTICALS)]) for (const more of [{}, { p_filters: { openNow: true } }, { p_filters: { ratingMin: 4 } }, near, ...zones.map((z) => ({ p_filters: { province: z.p, canton: z.c } })), { p_q: "san" }]) {
    const a = { p_vertical, p_q: null, p_filters: {}, p_lat: null, p_lng: null, p_radius_km: null, ...more };
    for (const p_sort of more.p_lat ? ["distance"] : ["relevance", "best_rated"]) await search({ ...a, p_sort, p_cursor: null, p_limit: 20 }); await facets(a);
  }
  const slugs = rows("select slug from public.dir_places where status='published' order by slug").map((r) => r.slug);
  for (const slug of slugs) {
    n.pages++; const want = await rpc("dir_place_public", { p_slug: slug }), got = await paginas.pageFromCopy(dir, { slug }, options()); if (want?.attributes) delete want.attributes.licenseNumber; // it is not copied
    const bad = got ? where(want, got.place) : "not answered"; if (bad) wrong.push(`page of a business: ${bad}`);
  }
  const app = async (name, f) => { n[name]++; const one = async (on) => { process.env.DIRECTORY_D1_READ = on; const before = site.state.asked, v = await f(); return [v, site.state.asked - before]; }, [want] = await one("0"), [got, asked] = await one("1"), bad = where(want, got) ?? (asked ? "the copy asked Supabase" : null); if (bad) wrong.push(`${name}: ${bad}`); };
  const hours = (r) => Object.fromEntries(Object.entries(r).map(([k, e]) => [k, { ...e, ...(e.hours ? { hours: [...e.hours].sort((x, y) => x.weekday - y.weekday || x.opens.localeCompare(y.opens)) } : {}) }]));
  for (let i = 0; i < slugs.length; i += 20) await app("cards", async () => hours(await tarjetas.placeCardExtras(slugs.slice(i, i + 20))));
  for (const r of rows("select distinct on(vertical_id) vertical_id v,slug,lat,lng from public.dir_places where status='published' and lat is not null order by vertical_id,slug")) await app("near", () => cerca.nearPlaces(r.v, { lat: +r.lat, lng: +r.lng }, r.slug));
  return { wrong, says: `${n.searches} búsquedas y conteos, ${n.pages} fichas, ${n.cards + n.near} grupos de tarjetas` };
}

/** The search of professionals and their pages: the application's own functions, with the copy off and on. */
export async function compareProfessionals({ site, rows }) {
  const { profesionales, ofertas, horas, contacto } = site.libs, wrong = [], n = { searches: 0, pages: 0 };
  // The catalogue is an area of its own (`catalogo`), still off here, and the application keeps it.
  const ask = async (on, f) => { process.env.PROFESSIONALS_D1_READ = on; site.state.tables.clear(); const v = await f(); return [v, [...site.state.tables.keys()].filter((t) => !/^categor(ies|y_)/.test(t))]; };
  const both = async (what, f, leaves) => { const [want] = await ask("0", f), [got, asked] = await ask("1", f), bad = where(want, got) ?? (asked.length && !leaves ? `the copy asked Supabase (${asked})` : null); if (bad) wrong.push(`${what}: ${bad}`); };
  const search = (f) => { n.searches++; return both(`search of professionals ${Object.keys(f)}`, async () => { const l = (await profesionales.searchProfessionals(f, { throwOnError: true })).map(contacto.redactContactEnListado); /* as a visitor receives it */ return f.sortBy === "rating" ? l : [...l].sort((a, b) => a.id.localeCompare(b.id)); }); };
  for (const sortBy of [undefined, "rating", "reviews", "priceAsc", "newest"]) await search({ sortBy });
  for (const { c } of rows("select distinct category_id c from public.professionals where category_id is not null")) await search({ categoryId: c, sortBy: "rating" });
  for (const { id } of rows("select id from public.provincias")) await search({ provinceId: id, sortBy: "rating" });
  for (const f of [{ query: "san josé" }, { query: "a" }, { verifiedOnly: true }, { modalities: ["in_person"] }, { nearLat: 9.93, nearLng: -84.08 }]) await search({ ...f, sortBy: "rating" });
  const reviews = (l) => [...l].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  for (const p of rows("select p.slug,p.id in(select public.prof_sync_public(array[p.id])) listed from public.professionals p order by 1")) {
    n.pages++; await both(p.listed ? "page of a professional" : "page of a professional, not listed", async () => {
      const pro = await profesionales.getProfessionalBySlug(p.slug); if (!pro) return null; const copy = await profesionales.copiedProfile(p.slug);
      return { pro: { ...contacto.redactContact(pro, false), reviews: reviews(pro.reviews) }, posts: copy ? ofertas.publicacionesVigentes(copy.ofertas, copy.empleos) : await ofertas.publicacionesDelProfesional(pro.id), hours: (copy ? copy.horario : await horas.profileWorkHours(pro.id))?.hours ?? null };
    }, !p.listed);
  }
  return { wrong, says: `${n.searches} búsquedas, ${n.pages} fichas` };
}

/** Everybody of the base, by kind, one that is closed and nobody. */
export const people = (rows) => [...rows("select p.id,p.role,p.is_disabled closed,u.email,u.created_at since from public.profiles p join auth.users u on u.id=p.id where p.role<>'admin' order by p.id"), null];
const kind = (who) => (!who ? "sin sesión" : who.closed ? "cerrada" : who.role === "professional" ? "profesional" : "cliente");

/** The database gives in any order what has the same moment, and the services, which are not ordered. */
const settled = (v) => {
  if (Array.isArray(v)) { const l = v.map(settled); return l.every((x) => x && typeof x === "object" && x.id && x.created_at) ? l.map((x, i) => [x, i]).sort(([a, i], [b, j]) => (a.created_at === b.created_at ? String(a.id).localeCompare(String(b.id)) : i - j)).map(([x]) => x) : l; }
  return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "categoryFlags" ? [...x].sort((a, b) => a.id.localeCompare(b.id)) : settled(x)])) : v;
};
/** What only pages read, for every business that is published: the function of the database against the copy, which has to answer. */
export async function readPages({ site, rows, rpc, areas }) {
  const { copiaFicha, copiaNegocio, copiaAnuncios, copiaPrecios } = site.libs, wrong = new Map(), n = {}, slugs = rows("select slug from public.dir_places where status='published' order by slug").map((r) => r.slug);
  const of = { ficha: [copiaFicha.placeFromCopy, [...slugs.flatMap((p_slug) => ["dir_order_link_public", "dir_place_about_public", "dir_place_brand_public", "dir_place_events_public", "dir_place_offers_public", "dir_place_menu_public", "dir_reservation_public_config"].map((f) => [f, { p_slug }])),
      ["dir_events_public", { p_from: null, p_province: null, p_vertical: null, p_limit: 30, p_offset: 0 }]]],
    negocio: [copiaNegocio.businessFromCopy, slugs.flatMap((p_slug) => [["dir_place_hours_source", { p_slug }], ["dir_place_attribute_state", { p_slug, p_actor: null }]])],
    precios: [copiaPrecios.pricesFromCopy, [null, ...slugs].map((p_place_slug) => ["public_price_current", { p_place_slug, p_item_slug: null }])] };
  for (const area of areas) if (of[area]) { const [copy, list] = of[area]; n[area] = 0; for (const [f, args] of list) { n[area]++; const bad = await twice(async () => { const want = await rpc(f, args), got = await copy(f, args); for (const x of [want, got?.data]) if (x?.asOf) delete x.asOf; /* when it was asked */ return got ? where(settled(want), settled(got.data)) : "not answered"; }); if (bad) wrong.set(`${f}: ${bad}`, (wrong.get(`${f}: ${bad}`) ?? 0) + 1); } }
  if (areas.includes("anuncios")) { n.anuncios = 0; const db = { rpc: async () => ({ data: null, error: "asked" }) }; for (const { code } of rows("select code from public.dir_listing_pages order by code")) { n.anuncios++; const bad = await twice(async () => { const want = await rpc("dir_listing_public", { p_code: code }), got = await copiaAnuncios.readListings(db).rpc("dir_listing_public", { p_code: code }); return got.error ? "not answered" : where(settled(want), settled(got.data)); }); if (bad) wrong.set(`dir_listing_public: ${bad}`, 1); } }
  return { wrong: [...wrong].map(([k, x]) => `${k} · ${x}`), says: Object.entries(n).map(([k, x]) => `${k} ${x}`).join(", ") || "ninguna de estas áreas" };
}

/** What each account reads of its own and of others, with the copies off and on: the same answer. `copied`: the columns of a request that go to D1; the others (contact, budget, identity) are left out on purpose. `set(on)`: switches them. */
export async function readAsEveryone({ site, rows, set, copied }) {
  const wrong = new Map(), all = people(rows), n = { off: 0, on: 0, reads: 0 }, answered = new Set(), some = (q) => rows(q).map((r) => r.id), slugs = some("select slug id from public.dir_places where status='published' order by claim_status,slug limit 3");
  const pros = some("select id from public.professionals order by id limit 3"), places = some("select distinct place_id id from public.dir_place_managers where status='active' order by 1 limit 3"), own = ["/api/saved?tipo=items", "/api/saved?tipo=profesionales", "/api/listas", "/api/notifications?limite=100", "/api/notifications?vista=total", "/api/client/connections", "/api/quotes", "/api/support", "/api/projects?role=client",
    "/api/projects?role=professional", "/api/projects/recibidas", "/api/jobs/posts?mine=1", "/api/jobs/applications", "/api/reviews?mine=1", "/api/dashboard/activity?days=30", "/api/negocio", "/api/mis-mensajes", "/api/mis-reservas", "/api/direct-chat", "/api/direct-chat?conteo=1", "/api/offers?mine=1", "/api/me/professional", "/api/me/profile", "/api/anuncios/guardados"];
  // With the ids of others: whoever may not see them must be told the same with the copies.
  const others = [...some("select id from public.quotes where deleted_at is null order by id limit 4").map((id) => `/api/quotes?id=${id}`), ...some("select id from public.support_tickets order by id limit 4").map((id) => `/api/support?id=${id}`), ...some("select id from public.direct_conversations order by id").map((id) => `/api/direct-chat?id=${id}`),
    ...places.flatMap((id) => ["perfil", "ofertas", "menu", "reservas", "mensajes", "lugar"].map((x) => `/api/negocio/${x}?placeId=${id}`).concat(`/api/negocio/perfil?placeId=${id}&parte=atributos`, `/api/negocio/perfil?placeId=${id}&parte=descripcion`)), ...pros.flatMap((id) => [`/api/reviews?professionalId=${id}`, `/api/reviews/votos?professionalId=${id}`]),
    ...slugs.flatMap((s) => ["preguntas", "resenas", "checkin"].map((x) => `/api/lugar/${s}/${x}`)), "/api/categories/approved", "/api/marketplace/results?tab=jobs", "/api/marketplace/results?tab=projects"];
  const columns = new Set(rows("select column_name c from information_schema.columns where table_schema='public' and table_name='projects'").map((r) => r.c));
  for (const who of all) for (const path of [...own, ...others]) {
    const bad = await twice(async () => {
      const one = async (on) => { set(on); const before = site.state.asked, r = await site.call(who, "GET", path); await site.settle(); n[on ? "on" : "off"] += site.state.asked - before; return r; };
      n.reads++; const want = await one(false), got = await one(true); if (want.status < 400) answered.add(path);
      if (path === "/api/projects?role=client" && got.status === 200) for (const x of want.body.projects ?? []) for (const k of Object.keys(x)) if (columns.has(k) && !copied.has(k)) delete x[k];
      // What was saved in the same moment, without saying the moment.
      if (path.startsWith("/api/saved")) for (const r of [want, got]) for (const l of [r.body.items, r.body.current]) l?.sort((x, y) => String(x.id ?? x.professional_id).localeCompare(String(y.id ?? y.professional_id)));
      // With the copies a closed account is told so sooner, and gets nothing.
      if (who?.closed && [401, 403].includes(got.status)) return null;
      return want.status >= 500 ? `${want.status} without the copies` : want.status !== got.status ? `${want.status} and ${got.status}` : where(settled(want.body), settled(got.body));
    });
    if (bad) { const k = `${path.replace(/[0-9a-f-]{36}/g, "<id>").replace(/\/lugar\/[^/]+/, "/lugar/<negocio>")} (${kind(who)}): ${bad}`; wrong.set(k, (wrong.get(k) ?? 0) + 1); }
  }
  for (const path of own) if (!answered.has(path)) wrong.set(`${path}: nobody got an answer`, 1);
  const by = {}; for (const w of all) by[kind(w)] = (by[kind(w)] ?? 0) + 1;
  return { wrong: [...wrong].map(([k, x]) => `${k} · ${x}`), says: `${n.reads} lecturas de ${all.length} cuentas (${Object.entries(by).map(([k, x]) => `${x} ${k}`).join(", ")}): iguales; a Supabase, ${n.off} pedidos sin copias y ${n.on} con ellas` };
}

/** One change in each area where D1 saves first, by whoever may, after another account, a closed one and nobody tried the same. `send`: what brings to Supabase what D1 has. */
export async function writeByArea({ site, rows, sql, send, areas }) {
  const one = (q) => rows(`${q} limit 1`)[0], person = (id) => rows(`select p.id,p.role,p.is_disabled closed,u.email,u.created_at since from public.profiles p join auth.users u on u.id=p.id where p.id='${id}'`)[0], open = "p.is_disabled is not true and p.role<>'admin'";
  const client = person(one(`select p.id from public.profiles p where ${open} and p.role='client' order by p.id`).id), pro = person(one(`select p.id from public.profiles p join public.professionals r on r.profile_id=p.id where ${open} and p.role='professional' order by p.id`).id), closed = person(one("select p.id from public.profiles p where p.is_disabled and p.role<>'admin' order by p.id").id);
  const not = (...ids) => [client, pro].find((x) => !ids.includes(x.id)) ?? person(one(`select p.id from public.profiles p where ${open} and p.id not in(${ids.map((i) => `'${i}'`)}) order by p.id`).id), yes = (q) => () => sql(`select exists(${q})`) === "t", cases = [], id = randomUUID;
  const add = (area, what, who, request, saved, o = {}) => cases.push({ area, what, who, request, saved, other: o.other === undefined ? not(who.id) : o.other, nobody: o.nobody ?? true });
  for (const who of [client, pro]) {
    const target = one(`select r.id from public.professionals r where r.profile_id<>'${who.id}' and not exists(select 1 from public.saved_professionals s where s.client_id='${who.id}' and s.professional_id=r.id) order by r.id desc`).id, list = id(), question = id(), place = one("select id,slug from public.dir_places p where status='published' and not exists(select 1 from public.dir_place_managers m where m.place_id=p.id) order by slug");
    // What each one does with its own account: for another one the same request is another row, so it is not a refusal.
    add("favoritos", "guardar un profesional", who, ["POST", "/api/saved", { profesionales: [{ id: target, snapshot: { id: target } }] }], yes(`select 1 from public.saved_professionals where client_id='${who.id}' and professional_id='${target}'`), { other: null });
    add("guardados", "crear una lista", who, ["POST", "/api/listas", { actionId: id(), action: "create", listId: list, name: "Lista del ensayo" }], yes(`select 1 from public.dir_saved_lists where id='${list}' and owner_id='${who.id}' and revision=1`), { other: null });
    add("guardados", "cambiarle el nombre", who, ["POST", "/api/listas", { actionId: id(), action: "rename", listId: list, revision: 1, name: "Otro nombre" }], yes(`select 1 from public.dir_saved_lists where id='${list}' and revision=2`));
    add("preguntas", "preguntar en un negocio", who, ["POST", `/api/lugar/${place.slug}/preguntas`, { type: "question", actionId: id(), questionId: question, body: "¿Tienen parqueo para clientes?" }], yes(`select 1 from public.dir_questions where id='${question}' and author_id='${who.id}'`), { other: null });
    const review = one(`select r.id from public.reviews r join public.professionals x on x.id=r.professional_id where r.client_id is distinct from '${who.id}' and x.profile_id<>'${who.id}' order by r.id`); if (review) add("votos", "votar una reseña", who, ["POST", "/api/reviews/votos", { reviewId: review.id, helpful: true }], yes(`select 1 from public.review_helpful_votes where review_id='${review.id}' and voter_id='${who.id}'`), { other: null });
    const contact = one(`select r.id from public.professionals r where r.profile_id<>'${who.id}' and coalesce(r.whatsapp,'')<>'' and r.is_banned is not true and not exists(select 1 from public.whatsapp_contact_followups f where f.client_id='${who.id}' and f.professional_id=r.id) order by r.id`); if (contact) add("seguimientos", "contactar a un profesional", who, ["POST", "/api/contact/whatsapp-link", { professionalId: contact.id }], yes(`select 1 from public.whatsapp_contact_followups where client_id='${who.id}' and professional_id='${contact.id}'`), { other: null, nobody: false }); // anybody may, also without an account
  }
  for (const role of ["client", "professional"]) {
    const notice = one(`select n.id,n.user_id from public.notifications n join public.profiles p on p.id=n.user_id where n.read is not true and ${open} and p.role='${role}' order by n.id`); if (notice) add("avisos", "marcar un aviso leído", person(notice.user_id), ["PATCH", "/api/notifications", { ids: [notice.id] }], yes(`select 1 from public.notifications where id='${notice.id}' and read`), { other: "same answer" });
    const quote = one(`select q.id,${role === "client" ? "q.client_id" : "x.profile_id"} who from public.quotes q join public.professionals x on x.id=q.professional_id join public.profiles p on p.id=${role === "client" ? "q.client_id" : "x.profile_id"} where q.status='sent' and q.deleted_at is null and ${open} and q.client_id is distinct from x.profile_id order by q.id ${role === "client" ? "" : "desc"}`);
    if (quote) add("estados", role === "client" ? "rechazar una cotización" : "retirar una cotización", person(quote.who), ["PATCH", "/api/quotes", { id: quote.id, action: role === "client" ? "decline" : "withdraw" }], yes(`select 1 from public.quotes where id='${quote.id}' and status='${role === "client" ? "declined" : "withdrawn"}'`));
  }
  const project = one(`select j.id,j.client_id who from public.projects j join public.profiles p on p.id=j.client_id where j.status='open' and ${open} order by j.id`); if (project) add("solicitudes", "cerrar una solicitud", person(project.who), ["PATCH", "/api/projects", { id: project.id, status: "cancelled" }], yes(`select 1 from public.projects where id='${project.id}' and status='cancelled'`));
  const job = one(`select j.id,x.profile_id who from public.job_posts j join public.professionals x on x.id=j.employer_id join public.profiles p on p.id=x.profile_id where j.status='published' and ${open} order by j.id`); if (job) add("empleos", "pausar un empleo", person(job.who), ["PATCH", "/api/jobs/posts", { id: job.id, status: "paused" }], yes(`select 1 from public.job_posts where id='${job.id}' and status='paused'`));
  for (const role of ["client", "professional"]) {
  const manager = one(`select m.place_id id,m.user_id who,d.revision from public.dir_place_managers m join public.dir_places d on d.id=m.place_id join public.profiles p on p.id=m.user_id where m.status='active' and d.status='published' and d.claim_status='claimed' and p.role='${role}' and ${open} order by (select count(*) from public.dir_reviews r where r.place_id=m.place_id and r.moderation_status='published' and r.owner_reply is null) desc,m.place_id`);
  if (manager) {
    const who = person(manager.who), offer = id(), day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10), review = one(`select r.id from public.dir_reviews r where r.place_id='${manager.id}' and r.moderation_status='published' and r.owner_reply is null and r.author_id is distinct from '${manager.who}' order by r.id`), other = person(one(`select p.id from public.profiles p where ${open} and not exists(select 1 from public.dir_place_managers m where m.place_id='${manager.id}' and m.user_id=p.id) order by p.id`).id);
    add("ficha", "crear una oferta", who, ["POST", "/api/negocio/ofertas", { op: "create", offerId: offer, placeId: manager.id, title: "Oferta del ensayo", terms: "Un día por persona.", startsOn: day(0), endsOn: day(5), onCheckin: false }], yes(`select 1 from public.dir_place_offers where id='${offer}' and place_id='${manager.id}'`), { other });
    add("horarios", "guardar el horario", who, ["POST", "/api/negocio/perfil", { action: "hours", actionId: id(), placeId: manager.id, revision: manager.revision, hours: [{ weekday: 1, opens: "08:05", closes: "17:05" }] }], yes(`select 1 from public.dir_places where id='${manager.id}' and revision>${manager.revision}`), { other });
    if (review) add("respuestas", "contestar una reseña", who, ["POST", "/api/negocio/respuestas", { actionId: id(), reviewId: review.id, reply: "Gracias por su visita.", replyRevision: 0 }], yes(`select 1 from public.dir_reviews where id='${review.id}' and owner_reply='Gracias por su visita.'`), { other });
  }
  }
  const wrong = [], done = new Map(), first = new Map(), leave = new Set(areas.filter((a) => !cases.some((c) => c.area === a)));
  for (const c of cases) {
    const say = (x) => wrong.push(`${c.area}, ${c.what} (${kind(c.who)}): ${x}`), [method, path, body] = c.request;
    if (c.saved()) { say("it was already so"); continue; }
    for (const [name, who] of [...(c.nobody ? [["una cuenta cerrada", closed]] : []), ...(c.nobody ? [["nadie con sesión", null]] : []), ...(c.other ? [["otra cuenta", c.other === "same answer" ? not(c.who.id) : c.other]] : [])]) {
      const r = await site.call(who, method, path, body); await site.settle(); if (r.status < 400 && c.other !== "same answer") say(`${name} got ${r.status}`); if (r.status >= 500) say(`${name} got ${r.status}`);
      await send(); if (c.saved()) say(`${name} did it`);
    }
    await site.settle(); site.state.tables.clear(); const r = await site.call(c.who, method, path, body); if (r.status >= 400) { say(`got ${r.status} ${r.body?.reason ?? r.body?.code ?? ""}`); continue; }
    await site.settle(); await send(); if ([...site.state.tables.keys()].some((t) => /^rpc\/(area|favorites)_apply$/.test(t))) first.set(c.area, true); if (!c.saved()) say("it did not reach Supabase"); done.set(c.area, (done.get(c.area) ?? 0) + 1);
  }
  for (const a of done.keys()) if (!first.has(a)) wrong.push(`${a}: it did not go through D1 first`);
  return { wrong, says: `${[...done].map(([a, n]) => `${a} ${n}`).join(", ")}; otra cuenta, una cerrada y sin sesión, rechazadas${leave.size ? `. Sin datos para probar: ${[...leave].join(", ")}` : ""}`, first: [...first.keys()], leave: [...leave] };
}

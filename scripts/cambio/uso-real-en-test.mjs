// Uses the site of test the way people do, on the parts that wait in `compare` or that D1 saves first, so that nobody has to wait for visitors to decide (docs/infra/encender-d1-en-test.md, section 8).
//   node scripts/cambio/uso-real-en-test.mjs --env=<file> [--areas=preguntas,estados,...]   use it, compare both bases row by row, and delete what it made
//   node scripts/cambio/uso-real-en-test.mjs --env=<file> --ver                             only the counts, and whether each switch can be turned on
//   node scripts/cambio/uso-real-en-test.mjs --env=<file> --copias=catalogo,resenas         the comparator of every row (scripts/data-d1/compare.mjs), with the keys of that file
//   node scripts/cambio/uso-real-en-test.mjs --env=<file> --limpiar=<state file>            finish the cleaning of a run that was cut
// Only test: the project and the address are fixed here. Three accounts of its own (@contratacr.test, which never receive e-mail), one request at a time (the list of messages, up to six). It turns no switch on or off: it prints the
// command. Of D1 it only reads. Of the file it takes three names, by their exact name, and prints none. What it prints is counts, ids of its own and names of columns.
import { execFile, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const ALLOWED = /^--(env=.+|areas=[a-z,]+|copias=[a-z,]+|limpiar=.+|ver)$/, odd = process.argv.slice(2).filter((a) => !ALLOWED.test(a));
if (odd.length) throw new Error(`I do not know ${odd.join(" ").replace(/=.*/, "=…")}`);
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const root = resolve(import.meta.dirname, "../.."), SITE = "https://test.contratacr.com", REF = "oqheayqqprpciqdvdaqo", ACCOUNT = "5caf14b53df75c99c1356e3ada70768c";
const NAMES = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"], file = resolve(arg("env") ?? join(root, ".env.test"));
if (!existsSync(file)) throw new Error("--env: the file with the keys of test");
const text = readFileSync(file, "utf8"), keys = Object.fromEntries(NAMES.map((n) => [n, new RegExp(`^${n}=(.*)$`, "m").exec(text)?.[1].trim().replace(/^(["'])(.*)\1$/, "$2") ?? ""]));
if (NAMES.some((n) => !keys[n])) throw new Error(`the file does not have ${NAMES.filter((n) => !keys[n]).join(", ")}`);
if (keys.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "") !== `https://${REF}.supabase.co`) throw new Error("these keys are not those of test: nothing was done");
Object.assign(process.env, keys, { CLOUDFLARE_ACCOUNT_ID: ACCOUNT, WRANGLER_SEND_METRICS: "false" });

if (arg("copias")) process.exit(spawnSync(process.execPath, ["scripts/data-d1/compare.mjs", `--project=${REF}`, `--areas=${arg("copias")}`], { cwd: root, stdio: "inherit" }).status ?? 1);

const run = promisify(execFile), wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Only a select: this never writes in D1. `base`: the copies, or `contacto`, the encrypted one, of which only its switches and counts are asked. */
async function d1(sql, base = "datos") {
  if (!/^\s*select\b/i.test(sql) || /;/.test(sql)) throw new Error("only a select");
  const { stdout } = await run("npx", ["--no-install", "wrangler", "d1", "execute", `contratacr-${base}-test`, "--remote", "--json", "-c", `cloudflare/d1/${base}/wrangler.jsonc`, "--command", sql], { cwd: root, maxBuffer: 1 << 26 }).catch(() => { throw new Error("D1 did not answer"); });
  return JSON.parse(stdout)[0].results;
}

/** Each switch that compares: its counts, how many equal ones are enough, and what turns it on. `bad`: any of them stops it. */
const SWITCHES = {
  "preguntas.visits": { area: "preguntas", same: "visits_same", bad: ["visits_other", "visits_db_no", "visits_d1_no"], min: 15, from: "copy_state", on: "update copy_state set v='1' where area='preguntas' and k='visits'" },
  "preguntas.asks": { area: "preguntas", same: "asks_same", bad: ["asks_other", "asks_db_no", "asks_d1_no"], min: 15, from: "copy_state", on: "update copy_state set v='1' where area='preguntas' and k='asks'" },
  "avisos.push": { area: "avisos", same: "push_same", bad: ["push_other", "push_only_db", "push_only_d1"], min: 10, from: "copy_state", on: "update copy_state set v='1' where area='avisos' and k='push'" },
  "sesiones.doors": { area: "sesiones", same: "puerta_igual", bad: ["dif_puerta"], min: 20, from: "message_shadow", on: "update copy_state set v='on' where area='sesiones' and k='doors'" },
  "mensajes.list": { area: "mensajes", same: "lista_igual", bad: ["dif_lista"], min: 8, from: "message_shadow", on: "update message_object_state set v='on' where k='list'" },
  "estados.quotes": { area: "estados", same: "quotes_same", bad: ["quotes_db_no", "quotes_d1_no"], min: 10, from: "copy_state", on: null },
  "estados.cases": { area: "estados", same: "cases_same", bad: ["cases_db_no", "cases_d1_no"], min: 4, from: "copy_state", on: null },
  // In the encrypted base (docs/infra/negocio-primero-d1.md). `_d1_no` does not stop it: it goes to Supabase as always, and a request sent twice gives one, since its receipt is only there.
  "contacto.places": { same: "first:places_same", bad: ["first:places_db_no"], min: 10, from: "contact_state", on: "update contact_state set v='1' where k='first:places'" },
  "contacto.claims": { same: "first:claims_same", bad: ["first:claims_db_no"], min: 8, from: "contact_state", on: "update contact_state set v='1' where k='first:claims'" },
  "contacto.reservations": { same: "first:reservations_same", bad: ["first:reservations_db_no"], min: 10, from: "contact_state", on: "update contact_state set v='1' where k='first:reservations'" },
  "contacto.support": { same: "first:support_same", bad: ["first:support_db_no"], min: 10, from: "contact_state", on: "update contact_state set v='1' where k='first:support'" },
  "contacto.guests": { same: "first:guests_same", bad: ["first:guests_db_no"], min: 10, from: "contact_state", on: "update contact_state set v='1' where k='first:guests'" },
  "contacto.listings": { same: "first:listings_same", bad: ["first:listings_db_no"], min: 10, from: "contact_state", on: "update contact_state set v='1' where k='first:listings'" },
  "contacto.team": { same: "first:team_same", bad: ["first:team_db_no"], min: 10, from: "contact_state", on: "update contact_state set v='1' where k='first:team'" },
};
const STAFF = "c0a7f0e5-0000-4000-8000-000000000536";
/** Its switches and counts. Without that base, or without its 0004, there is nothing to look at. */
const sealed = async () => new Map((await d1("select k,v from contact_state where k like 'first:%'", "contacto").catch(() => [])).map((r) => [r.k, r.v]));
async function counts() {
  const rows = await d1(`select area||'.'||k k,cast(v as integer) n from copy_state where k in(${Object.values(SWITCHES).filter((s) => s.from === "copy_state").flatMap((s) => [s.same, ...s.bad]).map((x) => `'${x}'`)}) union all select what,sum(n) from message_shadow where what in('puerta_igual','dif_puerta','lista_igual','dif_lista') group by what`);
  const all = new Map(rows.map((r) => [r.k, r.n])); for (const [k, v] of await sealed()) all.set(k, Number(v) || 0);
  return Object.fromEntries(Object.entries(SWITCHES).map(([name, s]) => { const n = (k) => all.get(s.from === "copy_state" ? `${s.area}.${k}` : k) ?? 0; return [name, { same: n(s.same), bad: Object.fromEntries(s.bad.map((b) => [b, n(b)]).filter(([, x]) => x)) }]; }));
}
const states = async () => Object.fromEntries((await d1("select area||'.'||k k,v from copy_state where (area='preguntas' and k in('asks','visits')) or (area='avisos' and k='push') or (area='sesiones' and k='doors') or (area='estados' and k in('quotes','cases')) or (area='votos' and k='scope') union all select 'mensajes.'||k,v from message_object_state where k='list'")).map((r) => [r.k, r.v]));
async function verdict(before) {
  const [now, how] = [await counts(), await states()]; for (const [k, v] of await sealed()) how[k.replace("first:", "contacto.")] = v;
  console.log("\nInterruptor · valor · iguales · distintas · ¿alcanza?");
  for (const [name, s] of Object.entries(SWITCHES)) {
    const c = now[name], bad = Object.entries(c.bad), plus = before ? ` (+${c.same - before[name].same})` : "", ok = !bad.length && c.same >= s.min;
    console.log(`${name} · ${how[name] ?? "?"} · ${c.same}${plus} · ${bad.map(([k, n]) => `${k} ${n}`).join(", ") || 0} · ${ok ? "sí" : bad.length ? "no: mirar las distintas" : `no: faltan ${s.min - c.same}`}`);
    const base = s.from === "contact_state" ? "contacto" : "datos";
    if (ok && s.on && how[name] === "compare") console.log(`    encender: npx wrangler d1 execute contratacr-${base}-test --remote -c cloudflare/d1/${base}/wrangler.jsonc --command "${s.on}"`);
  }
  console.log(`votos.scope · ${how["votos.scope"] ?? "?"} · no tiene modo de comparar (docs/infra/votos-d1.md, sección 6)`);
}
if (process.argv.includes("--ver")) { await verdict(); process.exit(0); }

// ---------------------------------------------------------------- the accounts, and what this run makes
const { createClient } = await import("@supabase/supabase-js"), { createServerClient } = await import("@supabase/ssr"), { build } = await import("esbuild");
const db = createClient(keys.NEXT_PUBLIC_SUPABASE_URL, keys.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const must = async (q) => { const r = await q; if (r.error) throw new Error(`Supabase: ${r.error.code ?? ""} ${r.error.message}`); return r.data; };
const bundled = await build({ entryPoints: [join(root, "tests/e2e/disposable-account.ts")], bundle: true, write: false, format: "esm", platform: "node", external: ["@supabase/supabase-js"], absWorkingDir: root });
const dir = join(root, "test-results"), helper = join(dir, `cuentas-${randomUUID()}.mjs`); mkdirSync(dir, { recursive: true });
writeFileSync(helper, bundled.outputFiles[0].text); const accounts = await import(helper).finally(() => rmSync(helper));
const state = arg("limpiar") ? JSON.parse(readFileSync(resolve(arg("limpiar")), "utf8")) : { at: new Date().toISOString(), accounts: [], questions: [], answers: [], projects: [], quotes: [], cases: [], places: [] }; state.places ??= [];
const saved = arg("limpiar") ? resolve(arg("limpiar")) : join(dir, `uso-real-${Date.now()}.json`), save = () => writeFileSync(saved, JSON.stringify(state)); // ids only, never a password or a key
const all = !arg("areas") ? null : new Set(arg("areas").split(",")), wants = (a) => !all || all.has(a);
const fails = [], check = (what, ok, more = "") => { if (!ok) fails.push(what); console.log(`${ok ? "ok " : "MAL"} ${what}${more ? ` · ${more}` : ""}`); return ok; };

async function signIn(who) {
  const jar = new Map(), client = createServerClient(keys.NEXT_PUBLIC_SUPABASE_URL, keys.NEXT_PUBLIC_SUPABASE_ANON_KEY, { cookies: { getAll: () => [], setAll: async (cs) => { for (const c of cs) jar.set(c.name, c.value); } } });
  const { error } = await client.auth.signInWithPassword({ email: who.email, password: who.password }); if (error) throw new Error(`sign in: ${error.message}`);
  return { ...who, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") };
}
async function enter(kind, options) {
  const a = await accounts.createDisposableAccount({ prefix: `uso-real-${kind}`, ...options });
  state.accounts.push({ id: a.id, professionalId: a.professionalId }); save(); return signIn({ ...a, kind });
}
/** The accounts of a run that was cut, with another password: only the disposable ones, by their address. */
async function again() {
  const people = [];
  for (const a of state.accounts) {
    const { data } = await db.auth.admin.getUserById(a.id), email = data?.user?.email; if (!email) continue; if (!email.endsWith("@contratacr.test")) throw new Error("an account that is not disposable");
    const password = `${randomUUID()}Aa1!`, { error } = await db.auth.admin.updateUserById(a.id, { password }); if (error) throw error; people.push(await signIn({ ...a, email, password, kind: "de antes" }));
  }
  return people;
}
/** One request at a time, as a browser sends it. */
async function ask(who, method, path, body) {
  const form = body instanceof FormData;
  const r = await fetch(SITE + path, { method, redirect: "manual", headers: { origin: SITE, accept: "application/json", "user-agent": "contratacr-uso-real-en-test", ...(who ? { cookie: who.cookie } : {}), ...(body && !form ? { "content-type": "application/json" } : {}) }, body: form ? body : body && JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  const t = await r.text(); let json = null; try { json = JSON.parse(t); } catch { /* a page */ }
  return { status: r.status, body: json };
}
const good = async (what, r) => { const x = await r; if (x.status !== 200) check(what, false, `${x.status} ${JSON.stringify(x.body)?.slice(0, 160)}`); return x; };
const refused = async (what, r, codes = [400, 401, 403, 404, 409]) => { const x = await r; check(`${what}: rechazado`, codes.includes(x.status), String(x.status)); };
const inQuotes = (ids) => ids.map((x) => `'${String(x).replaceAll("'", "''")}'`).join(",");
const plain = (c, v) => (v === null || v === undefined ? null : /_at$|_until$/.test(c) ? Date.parse(v) : typeof v === "boolean" ? Number(v) : v);
/** The same rows in both bases: the same ids and, in each one, the same columns. */
async function same(what, table, columns, column, ids, more = "") {
  if (!ids.length) return;
  for (let i = 0; ; i++) {
    const [a, b] = [await must(db.from(table).select(columns.join(",")).in(column, ids)), await d1(`select ${columns} from ${table} where ${column} in(${inQuotes(ids)})${more}`)];
    const key = (r) => JSON.stringify(columns.map((c) => plain(c, r[c]))), [x, y] = [a.map(key).sort(), b.map(key).sort()];
    const equal = x.length === y.length && x.every((r, n) => r === y[n]);
    // The copy is of each minute.
    if (equal || i === 5) { const off = columns.filter((c) => JSON.stringify(a.map((r) => plain(c, r[c])).sort()) !== JSON.stringify(b.map((r) => plain(c, r[c])).sort())); return check(`${what}: Supabase y D1`, equal && a.length > 0, equal ? `${a.length} filas iguales` : `${a.length} y ${b.length}; ${off}`); }
    await wait(20_000);
  }
}

/** A restaurant of its own, published only while this runs: at the end it is taken out. */
async function restaurant(ana) {
  const made = await good("crear el restaurante", ask(ana, "POST", "/api/negocio/crear", { actionId: randomUUID(), place: { vertical: "restaurant", adminArea1: "Guanacaste", adminArea2: "Hojancha", phone: "2000-0000", name: `Negocio de prueba ${randomUUID().slice(0, 8)}` } })), id = made.body?.placeId;
  if (!check("tiene su identificador", !!id)) return null; state.places.push(id); save();
  for (let i = 0; i < 8 && !(await must(db.from("dir_places").select("id").eq("id", id))).length; i++) await wait(15_000);
  const place = (await must(db.from("dir_places").select("slug,revision").eq("id", id)))[0]; await must(db.rpc("dir_place_mutate", { p_actor: STAFF, p_input: { actionId: randomUUID(), placeId: id, revision: place.revision, source: { id: "contratacr" }, action: "status", status: "published" } })); return { id, place };
}

// ---------------------------------------------------------------- each part
const PARTS = {
  /** Questions, answers and "Estoy aquí" on pages that nobody manages: nobody is told. */
  async preguntas({ ana, beto, pro }) {
    const managed = new Set((await must(db.from("dir_place_managers").select("place_id"))).map((m) => m.place_id));
    const places = (await must(db.from("dir_places").select("id,slug,lat,lng").eq("status", "published").order("slug").limit(40))).filter((p) => !managed.has(p.id)).slice(0, 6), pace = () => wait(6_500); // ten a minute
    if (places.length < 6) throw new Error("no six places without a manager");
    const question = (who, place, id = randomUUID()) => { state.questions.push(id); save(); return ask(who, "POST", `/api/lugar/${place.slug}/preguntas`, { type: "question", actionId: randomUUID(), questionId: id, body: "¿Atienden los sábados por la tarde?" }).then((r) => ({ ...r, id })); };
    const answer = (who, place, questionId) => { const id = randomUUID(); state.answers.push(id); save(); return ask(who, "POST", `/api/lugar/${place.slug}/preguntas`, { type: "answer", actionId: randomUUID(), answerId: id, questionId, body: "Sí, hasta las cinco." }); };
    const asked = [];
    for (const [who, n] of [[ana, 4], [beto, 4]]) for (let i = 0; i < n; i++) { const r = await good("preguntar", question(who, places[i])); if (r.status === 200) asked.push({ who, place: places[i], id: r.id }); await pace(); }
    for (const q of asked) { await good("contestar", answer(q.who === ana ? beto : ana, q.place, q.id)); await pace(); }
    await refused("preguntar sin sesión", question(null, places[0])); await pace();
    await refused("usar la pregunta de otra cuenta como propia", question(beto, places[0], asked[0].id)); await pace();
    await refused("contestar una pregunta desde otra ficha", answer(beto, places[5], asked[0].id)); await pace();
    for (const who of [ana, beto, pro]) for (const [i, p] of places.entries()) await good("estoy aquí", ask(who, "POST", `/api/lugar/${p.slug}/checkin`, i === 5 && p.lat !== null ? { lat: Number(p.lat), lng: Number(p.lng) } : {}));
    await good("estoy aquí, otra vez", ask(ana, "POST", `/api/lugar/${places[0].slug}/checkin`, {}));
    await refused("estoy aquí sin sesión", ask(null, "POST", `/api/lugar/${places[0].slug}/checkin`, {}));
    await same("preguntas", "dir_questions", ["id", "place_id", "body", "status", "created_at"], "id", asked.map((q) => q.id));
    await same("respuestas", "dir_answers", ["id", "question_id", "body", "status", "created_at"], "question_id", asked.map((q) => q.id));
    await same("visitas a un lugar", "dir_place_checkins", ["id", "place_id", "user_id", "day", "verified", "created_at"], "user_id", [ana, beto, pro].map((x) => x.id));
    const other = await must(db.from("dir_questions").select("author_id").eq("id", asked[0].id).single()); check("la pregunta sigue siendo de quien la hizo", other.author_id === ana.id);
  },
  /** Votes and reactions on the reviews that test already has. The ones of a business still go to Supabase first (`scope`). */
  async votos({ ana, beto }) {
    const pro = await must(db.from("reviews").select("id,professional_id").order("created_at", { ascending: false }).limit(4)), biz = (await must(db.from("dir_reviews").select("id,dir_places!inner(slug)").eq("moderation_status", "published").limit(3)));
    const vote = (who, r, helpful) => ask(who, "POST", "/api/reviews/votos", { reviewId: r.id, helpful }), react = (who, kind, r, on) => ask(who, "POST", "/api/review-reactions", { kind, reviewId: r.id, reaction: "gracias", on });
    for (const r of pro) { await good("votar", vote(ana, r, true)); await good("reaccionar", react(ana, "pro", r, true)); }
    await good("quitar un voto", vote(ana, pro[0], false)); await good("quitar una reacción", react(ana, "pro", pro[0], false));
    for (const r of biz) { await good("votar en un negocio", ask(ana, "POST", `/api/lugar/${r.dir_places.slug}/resenas/votos`, { reviewId: r.id, helpful: true })); await good("reaccionar en un negocio", react(ana, "place", r, true)); }
    await refused("votar sin sesión", vote(null, pro[1], true));
    const seen = await ask(beto, "GET", `/api/reviews/votos?professionalId=${pro[1].professional_id}`); check("otra cuenta no ve el voto como suyo", seen.status === 200 && !seen.body?.voted?.includes(pro[1].id));
    await vote(beto, pro[1], false); // of somebody who never voted: it does not remove the one of the other
    await same("votos de profesionales", "pro_review_votes", ["review_id", "voter_id"], "voter_id", [ana.id, beto.id]);
    if (biz.length) await same("votos de negocios", "dir_review_helpful_votes", ["review_id", "voter_id", "active"], "voter_id", [ana.id, beto.id]);
    await same("reacciones", "review_reactions", ["review_kind", "review_id", "user_id", "reaction"], "user_id", [ana.id, beto.id]);
    check("quedó el voto de la otra cuenta", (await must(db.from("pro_review_votes").select("review_id").eq("voter_id", ana.id))).length === pro.length - 1);
  },
  /** Proposals sent, taken back and chosen: each one gives a notice, which is what `push` compares. The requests are only for this professional, so they are on no board. */
  async push({ ana, beto, pro }) {
    const projects = []; for (let i = 0; i < 6; i++) projects.push(await project(ana, pro));
    const send = (who, p) => ask(who, "POST", "/api/projects/proposals", { projectId: p.id, mode: "price", price: 25_000, startWhen: "this_week", message: "Puedo llegar esta semana.", sendKey: randomUUID() }), change = (who, action, proposalId) => ask(who, "PATCH", "/api/projects/proposals", { action, proposalId });
    await refused("proponer sin cuenta profesional", send(beto, projects[0])); await refused("proponer sin sesión", send(null, projects[0]));
    const sent = []; for (const p of projects) { const r = await good("proponer", send(pro, p)); if (r.body?.proposalId) sent.push(r.body.proposalId); }
    await refused("elegir en la solicitud de otra cuenta", change(beto, "choose", sent[0])); await refused("retirar la propuesta de otra cuenta", change(beto, "withdraw", sent[0]));
    for (const id of sent.slice(0, 3)) await good("elegir", change(ana, "choose", id));
    for (const id of sent.slice(3)) await good("retirar", change(pro, "withdraw", id));
    await same("solicitudes", "projects", ["id", "client_id", "status", "accepted_professional_id", "contact_mode"], "id", projects.map((p) => p.id));
    await same("propuestas", "proposals", ["id", "project_id", "professional_id", "price", "status", "withdrawn_at"], "id", sent);
    await same("avisos", "notifications", ["id", "user_id", "type", "title", "message", "read", "created_at"], "user_id", [ana.id, pro.id]);
    const theirs = await ask(beto, "GET", "/api/notifications"); check("otra cuenta no ve esos avisos", theirs.status === 200 && !sent.some((id) => JSON.stringify(theirs.body).includes(id)));
    // Which accounts have the app. The token is invented and leaves before any notice: nothing is sent to anybody.
    const token = `uso-real-${randomUUID()}-${"x".repeat(40)}`;
    await good("anotar un teléfono", ask(beto, "POST", "/api/push/register", { token, platform: "android", deviceId: "uso-real", appVersion: "0.0.0", locale: "es" }));
    await same("cuentas con la aplicación", "app_phone_accounts", ["id"], "id", [beto.id]);
    await good("quitar el teléfono", ask(beto, "DELETE", "/api/push/register", { token }));
    let left = 1; for (let i = 0; left && i < 6; i++) { left = (await d1(`select id from app_phone_accounts where id='${beto.id}'`)).length; if (left) await wait(20_000); } check("sin teléfono, sale de D1", !left);
    // What was noted is compared two minutes later, by the task of each minute.
    for (let i = 0, due = 1; due && i < 14; i++) { due = (await d1(`select count(*) n from push_dues where mode='compare' and persona in(${inQuotes([ana.id, pro.id])})`))[0].n; if (due) await wait(20_000); else console.log("ok  los avisos ya se compararon"); }
  },
  /** Quotes and support cases. The case is put here as the team leaves it: solved. */
  async estados({ ana, beto, pro }) {
    const p = await project(ana, pro), quote = (who, action, id, more = {}) => ask(who, "PATCH", "/api/quotes", { id, action, ...more });
    for (let i = 0; i < 6; i++) { const r = await good("cotizar", ask(pro, "POST", "/api/quotes", { title: "Cotización de prueba", clientName: "Cliente de prueba", taxMode: "incluido", validDays: 15, items: [{ description: "Revisión", quantity: 1, unit_price: 20_000 + i }] })); if (r.body?.quote?.id) { state.quotes.push(r.body.quote.id); save(); } }
    const q = state.quotes; for (const id of q.slice(0, 5)) await good("ponerla en la solicitud", quote(pro, "attach", id, { projectId: p.id }));
    const ready = async (table, ids, more) => { for (let i = 0; i < 8; i++) { if ((await d1(`select count(*) n from ${table} where id in(${inQuotes(ids)})${more}`))[0].n === ids.length) return; await wait(15_000); } throw new Error(`${table} did not arrive to D1`); };
    await ready("quote_states", q.slice(0, 5), " and client_id is not null");
    for (const action of ["accept", "decline", "withdraw", "detach", "delete"]) await refused(`${action} en la cotización de otra cuenta`, quote(beto, action, q[0]));
    await refused("aceptar sin sesión", quote(null, "accept", q[0])); await refused("aceptar la propia", quote(pro, "accept", q[0]));
    for (const [who, action, id] of [[ana, "accept", q[0]], [ana, "decline", q[1]], [pro, "withdraw", q[2]], [pro, "detach", q[3]], [pro, "delete", q[5]], [ana, "accept", q[4]]]) await good(`cotización: ${action}`, quote(who, action, id));
    await refused("rechazar una ya aceptada", quote(ana, "decline", q[0]));
    const deleted = await must(db.from("quotes").select("id,status,accepted_at,declined_at,deleted_at,project_id").in("id", q)), of = (i) => deleted.find((x) => x.id === q[i]);
    check("cotizaciones en Supabase", of(0).status === "accepted" && !!of(0).accepted_at && of(1).status === "declined" && of(2).status === "withdrawn" && of(3).status === "sent" && !of(3).project_id && !!of(5).deleted_at);
    await same("estado de las cotizaciones", "quote_states", ["id", "professional_id", "maker_id", "client_id", "project_id", "status", "valid_until", "accepted_at", "declined_at", "updated_at"], "id", q);

    const now = new Date().toISOString(), cases = await must(db.from("support_tickets").insert(Array.from({ length: 4 }, () => ({ user_id: ana.id, name: "Cuenta de prueba", email: ana.email, subject: "Caso de prueba", message: "Creado por el guion de uso real.", status: "resolved", last_reply_at: now, last_reply_role: "support" }))).select("id"));
    const c = cases.map((x) => x.id); state.cases.push(...c); save(); await ready("case_states", c, "");
    const support = (who, action, ticketId) => ask(who, "POST", "/api/support", { ticketId, action, ...(action === "reopen" ? { sendKey: randomUUID() } : {}) });
    await refused("confirmar el caso de otra cuenta", support(beto, "confirm", c[0])); await refused("reabrir el caso de otra cuenta", support(beto, "reopen", c[1])); await refused("confirmar sin sesión", support(null, "confirm", c[0]));
    check("otra cuenta no ve el caso", (await ask(beto, "GET", `/api/support?id=${c[0]}`)).status === 404);
    for (const [action, id] of [["confirm", c[0]], ["reopen", c[1]], ["confirm", c[2]], ["reopen", c[3]]]) await good(`caso: ${action}`, support(ana, action, id));
    await same("estado de los casos", "case_states", ["id", "user_id", "status", "user_confirmed", "last_reply_at", "last_reply_role"], "id", c);
    const rows = await must(db.from("case_states").select("id,status,user_confirmed").in("id", c)); check("casos en Supabase", [0, 2].every((i) => rows.find((r) => r.id === c[i])?.user_confirmed) && [1, 3].every((i) => rows.find((r) => r.id === c[i])?.status === "in_progress"));
  },
  /** Support cases that are opened, and what is written in them. No e-mail leaves: the addresses are of an ending that nothing is sent to, and none has files when it is opened. */
  async soporte({ ana, beto }) {
    const open = async (who, more = {}) => { const body = { name: "Cuenta de prueba", email: who?.email ?? "sin-cuenta@contratacr.test", topic: "subject5", locale: "es", subject: "Caso de prueba", message: "Creado por el guion de uso real.", sendKey: randomUUID(), ...more }, r = await ask(who, "POST", "/api/contact", body); await wait(13_000); return { ...r, sent: body }; };
    const mark = `Caso de prueba ${randomUUID().slice(0, 8)}`, keep = async () => { state.cases = [...new Set([...state.cases, ...(await must(db.from("support_tickets").select("id").eq("subject", mark))).map((c) => c.id)])]; save(); return state.cases; };
    const first = await good("abrir un caso", open(ana, { subject: mark })); await good("el mismo caso, otra vez", open(ana, first.sent)); await good("otro caso", open(ana, { subject: mark })); await good("abrir un caso sin cuenta", open(null, { subject: mark })); await keep();
    const mine = ((await good("ver mis casos", ask(ana, "GET", "/api/support"))).body?.tickets ?? []).filter((c) => c.subject === mark); if (!check("son dos, con su número", mine.length === 2 && mine.every((c) => c.case_number))) return;
    check("otra cuenta no los ve", !JSON.stringify((await ask(beto, "GET", "/api/support")).body).includes(mark)); const ids = mine.map((c) => c.id); await ready("case_states", ids, "");
    const say = async (who, ticketId, body, more = {}) => { const sent = { ticketId, body, sendKey: randomUUID(), ...more }, r = await ask(who, "POST", "/api/support", sent); await wait(6_500); return { ...r, sent }; };
    const up = new FormData(); up.append("ticketId", ids[0]); up.append("file", new File(["%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"], "prueba.pdf", { type: "application/pdf" })); const file = (await good("subir un archivo", ask(ana, "POST", "/api/support/adjuntos", up))).body?.attachment;
    const one = await good("escribir", say(ana, ids[0], "Primero")); await good("lo mismo, otra vez", say(ana, ids[0], "Primero", one.sent)); await good("escribir con un archivo", say(ana, ids[0], "Segundo", { attachments: file ? [file] : [] })); for (const text of ["Tercero", "Cuarto", "Quinto"]) await good("escribir", say(ana, ids[1], text));
    await refused("escribir en el caso de otra cuenta", say(beto, ids[0], "No")); await refused("escribir sin sesión", say(null, ids[0], "No")); await refused("un mensaje vacío", say(ana, ids[0], " "));
    const texts = async (id) => ((await ask(ana, "GET", `/api/support?id=${id}`)).body?.messages ?? []).filter((m) => m.sender_role === "user").map((m) => m.body).slice(1).join(); check("los mensajes están una vez y en orden", await texts(ids[0]) === "Primero,Segundo" && await texts(ids[1]) === "Tercero,Cuarto,Quinto");
    await same("estado de los casos", "case_states", ["id", "user_id", "status", "user_confirmed", "last_reply_at", "last_reply_role"], "id", ids);
  },
  /** A business that is created, asked for and corrected, with contact details of its own that say nothing. They stay as drafts: nobody else sees them. */
  async negocios({ ana, beto }) {
    const name = () => `Negocio de prueba ${randomUUID().slice(0, 8)}`, base = { vertical: "restaurant", adminArea1: "Guanacaste", adminArea2: "Hojancha", phone: "2000-0000" }, keep = (id) => { if (id && !state.places.includes(id)) { state.places.push(id); save(); } };
    const create = (who, body) => ask(who, "POST", "/api/negocio/crear", body), body = { actionId: randomUUID(), place: { ...base, name: name() }, hours: [{ weekday: 1, opens: "08:00", closes: "17:00" }] };
    const first = await good("crear un negocio", create(ana, body)), id = first.body?.placeId; keep(id); if (!check("tiene su identificador", !!id)) return;
    const twice = await good("la misma solicitud, otra vez", create(ana, body)); check("es el mismo negocio", twice.body?.placeId === id);
    await refused("crear sin sesión", create(null, { ...body, actionId: randomUUID() }));
    const other = await good("crear, la otra cuenta", create(beto, { ...body, actionId: randomUUID(), place: { ...base, name: name() } })); keep(other.body?.placeId);
    const asked = { actionId: randomUUID(), place: { ...base, name: name() } }; await good("pedir que se agregue un negocio", ask(beto, "POST", "/api/negocio/solicitud", asked));
    const requested = await must(db.from("dir_place_actions").select("result").eq("actor_id", beto.id).eq("action_id", asked.actionId)); keep(requested[0]?.result?.placeId);
    const arrives = async (revision) => { for (let i = 0; i < 8; i++) { if ((await d1(`select d.revision r from dir_place_details d join dir_place_managers m on m.place_id=d.id where m.user_id='${ana.id}' and d.id='${id}'`))[0]?.r === revision) return; await wait(15_000); } throw new Error("the business did not arrive to D1"); };
    const read = (who) => ask(who, "GET", `/api/negocio/perfil?placeId=${id}`), edit = (who, revision, place, actionId = randomUUID()) => ask(who, "POST", "/api/negocio/perfil", { action: "contact", actionId, placeId: id, revision, place });
    let now = (await good("abrir su contacto", read(ana))).body.revision; await arrives(now);
    await refused("ver el contacto de otra cuenta", read(beto)); await refused("corregir el de otra cuenta", edit(beto, now, { phone: "2000-0009" })); await refused("corregir sin sesión", edit(null, now, { phone: "2000-0009" }));
    for (let i = 1; i <= 8; i++) {
      const act = randomUUID(), place = { phone: `2000-000${i}`, addressLine: `Calle ${i}` }, r = await good("corregir su contacto", edit(ana, now, place, act)); check("sube una revisión", r.body?.revision === now + 1);
      if (i === 1) check("repetido, no cambia otra vez", (await good("la misma corrección", edit(ana, now, place, act))).body?.revision === now + 1);
      now = r.body?.revision ?? now; const form = (await read(ana)).body; check("su formulario muestra lo último", form?.phone === place.phone && form?.revision === now); await arrives(now);
    }
    await refused("corregir con una revisión vieja", edit(ana, now - 1, { phone: "2000-0009" }));
    for (let i = 0; i < 6; i++) { if (!(await d1(`select count(*) n from sealed_writes where actor in(${inQuotes([ana.id, beto.id])})`, "contacto").catch(() => [{ n: 0 }]))[0].n) break; await wait(20_000); }
    const row = (await must(db.from("dir_places").select("phone,address_line,revision,status").eq("id", id)))[0]; check("en Supabase, una sola vez y en borrador", row?.phone === "2000-0008" && row.address_line === "Calle 8" && row.revision === now && row.status === "draft");
    await good("quitar el contacto", edit(ana, now, { phone: null, addressLine: null }));
    check("la otra cuenta no lo ve entre los suyos", !JSON.stringify((await ask(beto, "GET", "/api/negocio/perfil")).body).includes(id));
  },
  /** Claims with a document, of businesses that nobody manages. When the accounts are deleted, the claims end and the businesses are free again (817). The documents say nothing. */
  async reclamos({ ana, beto }) {
    const managed = new Set((await must(db.from("dir_place_managers").select("place_id"))).map((m) => m.place_id));
    const free = (await must(db.from("dir_places").select("id,slug").eq("status", "published").eq("claim_status", "unclaimed").order("slug", { ascending: false }).limit(40))).filter((p) => !managed.has(p.id)).slice(0, 6), pace = () => wait(6_500);
    if (free.length < 6) throw new Error("no six businesses to claim");
    const upload = async (who, place, claimId) => {
      const form = new FormData(); form.set("claimId", claimId); form.set("kind", "other"); form.set("file", new File(["%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"], "prueba.pdf", { type: "application/pdf" }));
      const r = await fetch(`${SITE}/api/lugar/${place.slug}/reclamo/documentos`, { method: "POST", headers: { origin: SITE, cookie: who.cookie }, body: form, signal: AbortSignal.timeout(30_000) }); return { status: r.status, body: await r.json().catch(() => null) };
    };
    const claim = (who, place, body) => ask(who, "POST", `/api/lugar/${place.slug}/reclamo`, body), made = [];
    // Three each: with more waiting, it is Supabase that decides.
    for (const [who, places] of [[ana, free.slice(0, 3)], [beto, free.slice(3)]]) for (const place of places) {
      const claimId = randomUUID(), doc = await good("subir el documento", upload(who, place, claimId)); if (!doc.body?.path) continue;
      const body = { actionId: randomUUID(), claimId, method: "document_review", documents: [{ kind: "other", path: doc.body.path }] }, r = await good("reclamar", claim(who, place, body)); if (r.status === 200) made.push({ who, place, body }); await pace();
    }
    if (!check("seis reclamos", made.length === 6)) return;
    const again = await good("el mismo reclamo, otra vez", claim(ana, made[0].place, made[0].body)); check("es el mismo", again.body?.claimId === made[0].body.claimId); await pace();
    await refused("reclamar sin sesión", claim(null, made[0].place, { ...made[0].body, actionId: randomUUID() })); await pace();
    await refused("reclamar el que otra cuenta ya reclamó", claim(beto, made[0].place, { ...made[0].body, actionId: randomUUID(), claimId: randomUUID() })); await pace();
    for (const m of made.slice(3, 5)) { await refused("reclamarlo dos veces", claim(m.who, m.place, { ...m.body, actionId: randomUUID() })); await pace(); }
    const list = async (who) => JSON.stringify((await ask(who, "GET", "/api/negocio")).body); const [hers, his] = [await list(ana), await list(beto)];
    check("cada cuenta ve los suyos y no los ajenos", made.every((m) => (m.who === ana ? hers : his).includes(m.place.slug) && !(m.who === ana ? his : hers).includes(m.place.slug)));
    await same("reclamos en espera", "dir_claim_states", ["id", "place_id", "claimant_id", "method", "status"], "id", made.map((m) => m.body.claimId));
    check("nadie administra nada por reclamar", !(await must(db.from("dir_place_managers").select("id").in("user_id", [ana.id, beto.id]).in("place_id", free.map((p) => p.id)))).length);
  },
  /** Tables of a restaurant of its own, which is published only while this runs. By phone, never by e-mail: no message leaves. The bookings stay as history, with the name and the number of a test. */
  async reservas({ ana, beto }) {
    const mine1 = await restaurant(ana); if (!mine1) return; const { id, place } = mine1;
    const slots = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => ["12:00", "19:00"].map((time) => ({ weekday, time, capacity: 12 }))), own = "/api/negocio/reservas", day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    await good("recibir reservas", ask(ana, "POST", own, { op: "settings", input: { actionId: randomUUID(), placeId: id, revision: 0, enabled: true, waitlistEnabled: false, partyMax: 6, horizonDays: 30, minNoticeMinutes: 60, slots } }));
    for (let i = 0; ; i++) { if ((await d1(`select count(*) n from dir_reservation_settings s join dir_places p on p.id=s.place_id where s.place_id='${id}' and s.enabled=1 and p.status='published'`))[0].n) break; if (i === 10) throw new Error("the restaurant did not arrive to D1"); await wait(15_000); }
    const book = async (who, more = {}) => { const body = { kind: "booking", actionId: randomUUID(), reservationId: randomUUID(), day, time: "12:00", partySize: 1, name: "Reserva de prueba", phone: "2000-0000", ...more }, r = await ask(who, "POST", `/api/lugar/${place.slug}/reservas`, body); await wait(6_500); return { ...r, sent: body }; };
    const list = []; for (const who of [beto, beto, null, null, null]) { const r = await good(who ? "reservar" : "reservar sin cuenta", book(who)); if (r.status === 200) list.push(r); } if (!check("cinco reservas", list.length === 5)) return;
    const twice = await good("la misma reserva, otra vez", book(beto, list[0].sent)); check("es la misma", twice.body?.reference === list[0].body.reference);
    await refused("una hora que no ofrece", book(beto, { time: "13:00" })); await refused("más personas de las que acepta", book(beto, { partySize: 9 }));
    const see = await good("abrir su enlace", ask(null, "GET", `/api/reservas/${list[2].body.accessToken}`)); check("el enlace la muestra, sin el teléfono", see.body?.reference === list[2].body.reference && !JSON.stringify(see.body).includes("2000-0000")); await refused("un enlace inventado", ask(null, "GET", `/api/reservas/${"x".repeat(43)}`), [404]);
    const decide = (who, r, action, revision) => ask(who, "POST", own, { op: "decide", input: { actionId: randomUUID(), reservationId: r.sent.reservationId, revision, action } });
    await refused("confirmar con otra cuenta", decide(beto, list[0], "confirm", 1)); await refused("confirmar sin sesión", decide(null, list[0], "confirm", 1)); await refused("ver las reservas con otra cuenta", ask(beto, "GET", `${own}?placeId=${id}&day=${day}`));
    for (const r of list.slice(0, 3)) await good("confirmar", decide(ana, r, "confirm", 1)); await good("rechazar", decide(ana, list[3], "decline", 1)); await good("anotar que llegó", decide(ana, list[0], "seated", 2)); await refused("confirmar con una revisión vieja", decide(ana, list[1], "cancel", 1));
    await good("cancelar por el enlace", ask(null, "POST", `/api/reservas/${list[4].body.accessToken}`, { actionId: randomUUID(), revision: 1 }));
    const now = (await good("ver el día", ask(ana, "GET", `${own}?placeId=${id}&day=${day}`))).body?.items ?? [], how = (r) => now.find((i) => i.id === r.sent.reservationId)?.status; check("el negocio las ve como quedaron", JSON.stringify(list.map(how)) === JSON.stringify(["seated", "confirmed", "confirmed", "declined", "cancelled"]), String(list.map(how)));
    const mine = JSON.stringify((await ask(beto, "GET", "/api/mis-reservas")).body); check("cada quien ve las suyas", mine.includes(list[0].body.reference) && !mine.includes(list[2].body.reference));
    await same("reservas", "dir_reservation_book", ["id", "place_id", "status", "revision", "party_size"], "id", list.map((r) => r.sent.reservationId));
    await good("dejar de recibir", ask(ana, "POST", own, { op: "settings", input: { actionId: randomUUID(), placeId: id, revision: 1, enabled: false, waitlistEnabled: false, partyMax: 6, horizonDays: 30, minNoticeMinutes: 60, slots } }));
  },
  /** Reviews without an account in a restaurant of its own: each device contacts it and reviews it. They stay as history of a business that nobody sees. */
  async resenas({ ana }) {
    const mine = await restaurant(ana); if (!mine) return; const { id, place } = mine, text = "Reseña del guion de uso real.", path = `/api/lugar/${place.slug}`;
    for (let i = 0; ; i++) { if ((await d1(`select count(*) n from dir_places p join dir_place_details d on d.id=p.id where p.id='${id}' and p.status='published'`))[0].n) break; if (i === 10) throw new Error("the restaurant did not arrive to D1"); await wait(15_000); }
    const send = async (jar, to, body) => { const r = await fetch(`${SITE}${path}/${to}`, { method: "POST", headers: { origin: SITE, "content-type": "application/json", "user-agent": "contratacr-uso-real-en-test", cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) }); for (const c of r.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(c); jar.set(k, v); } const b = await r.json().catch(() => null); await wait(6_500); return { status: r.status, body: b }; };
    const review = (jar, more = {}) => send(jar, "resenas", { actionId: randomUUID(), rating: 5, comment: text, authorName: "Prueba de uso", ...more }), ids = [];
    await refused("reseñar sin haber contactado", review(new Map()));
    for (let i = 0; i < 6; i++) { const jar = new Map(); await good("contactar", send(jar, "contacto", { channel: "whatsapp" })); const sent = { actionId: randomUUID() }, r = await good("reseñar", review(jar, sent)); if (r.status !== 200) continue; ids.push(r.body.reviewId);
      if (!i) { check("la misma, otra vez, es la misma", (await good("la misma reseña, otra vez", review(jar, sent))).body?.reviewId === r.body.reviewId); await refused("otra reseña del mismo aparato", review(jar)); await refused("con el contacto de otro aparato", review(new Map([...jar, ["ccr_dir_device", randomUUID()]]))); } }
    if (check("seis reseñas, una por aparato", new Set(ids).size === 6)) await same("reseñas", "dir_reviews", ["id", "place_id", "author_id", "rating", "moderation_status", "revision"], "place_id", [id]);
  },
  /** Messages, with the list read while each one is on its way: only then there is something to compare. */
  async mensajes({ ana, beto, pro }) {
    const first = await good("abrir una conversación", ask(ana, "POST", "/api/direct-chat", { professionalId: pro.professionalId, message: "Buenas, ¿me puede ayudar con una instalación?" })), id = first.body?.conversationId ?? first.body?.conversation?.id;
    if (!check("la conversación tiene su identificador", !!id)) return;
    const list = (who) => ask(who, "GET", "/api/direct-chat");
    // It is compared two seconds after each reading, and not if somebody wrote meanwhile. A message only waits for an instant while Supabase answers, so few readings find one.
    for (let i = 0; i < 12; i++) { const who = i % 2 ? pro : ana, sent = ask(who, "POST", "/api/direct-chat", { conversationId: id, message: `Mensaje de prueba ${i + 1}`, sendKey: randomUUID() }), reads = []; for (let j = 0; j < 6; j++) { await wait(120); reads.push(list(who)); } await good("escribir", sent); await Promise.all(reads); await wait(5_000); }
    await refused("escribir en la conversación de otras cuentas", ask(beto, "POST", "/api/direct-chat", { conversationId: id, message: "No debería entrar" }));
    await refused("abrir la conversación de otras cuentas", ask(beto, "GET", `/api/direct-chat?id=${id}`)); await refused("la lista sin sesión", list(null));
    check("otra cuenta no la ve en su lista", !JSON.stringify((await list(beto)).body).includes(id));
    await same("mensajes", "direct_messages", ["id", "conversation_id", "sender_id", "body", "created_at"], "conversation_id", [id]);
  },
  /** The routes that ask who the person is. */
  async sesiones({ ana, beto, pro }) {
    for (let i = 0; i < 4; i++) for (const who of [ana, beto, pro]) { await good("actividad", ask(who, "GET", `/api/dashboard/activity?days=${[7, 30, 90, 0][i]}`)); await wait(300); await good("bajar en la búsqueda", ask(who, "GET", `/api/buscar/results?page=${i + 2}&category=plomeria`)); await wait(300); }
    await refused("actividad sin sesión", ask(null, "GET", "/api/dashboard/activity?days=7"), [401]);
    await refused("actividad con una sesión alterada", ask({ cookie: ana.cookie.replace(/=(?:base64-)?(.{60}).{12}/, (m) => `${m.slice(0, -12)}AAAAAAAAAAAA`) }, "GET", "/api/dashboard/activity?days=7"), [401]);
  },
};
async function project(client, pro) {
  const row = await must(db.from("projects").insert({ client_id: client.id, title: "Solicitud de prueba", description: "Creada por el guion de uso real.", category_id: "plomeria", provincia_id: "al", canton_id: "al-al", status: "open", contact_mode: "proposals", target_professional_id: pro.professionalId, allow_direct_contact: true, allow_phone_contact: false }).select("id").single());
  state.projects.push(row.id); save(); return row;
}

// ---------------------------------------------------------------- cleaning: only what is written in the state file
async function clean(people = []) {
  console.log("\nLimpiar lo propio");
  const drop = async (table, column, ids) => { if (ids.length) await must(db.from(table).delete().in(column, ids)); };
  // Each account deletes itself, as a person does: that also empties its conversations in their object, its queues in D1 and the text of its questions. The key of the server may not delete a question:
  // they stay as those of anybody who leaves, hidden, without a text or a name.
  for (const who of people) { const r = await ask(who, "POST", "/api/account/delete").catch((e) => ({ status: 0, body: { error: e.message } })); check(`la cuenta ${who.kind} se elimina a sí misma`, r.status === 200 || r.status === 202, `${r.status}${r.body?.status ? ` ${r.body.status}` : ""}`); }
  await drop("quotes", "id", state.quotes); await drop("support_ticket_messages", "ticket_id", state.cases); await drop("support_tickets", "id", state.cases); await drop("proposals", "project_id", state.projects); await drop("projects", "id", state.projects);
  // A business keeps its history: it is not deleted, it is taken out, and nobody sees it.
  for (const id of state.places) {
    const p = (await must(db.from("dir_places").select("revision,status").eq("id", id)))[0]; if (!p || p.status === "removed") continue;
    const actor = STAFF, source = { id: "contratacr" }, step = (revision, more) => must(db.rpc("dir_place_mutate", { p_actor: actor, p_input: { actionId: randomUUID(), placeId: id, revision, source, ...more } }));
    const r = await step(p.revision, { action: "update", place: { phone: null, addressLine: null } }); await step(r.revision, { action: "status", status: "removed" });
  }
  for (const a of state.accounts) await accounts.cleanupDisposableAccount(a);
  const ids = state.accounts.map((a) => a.id), left = {};
  for (const [t, c, x] of [["profiles", "id", ids], ["professionals", "profile_id", ids], ["notifications", "user_id", ids], ["quotes", "id", state.quotes], ["projects", "id", state.projects], ["support_tickets", "id", state.cases], ["dir_place_checkins", "user_id", ids], ["direct_conversations", "client_id", ids]]) if (x.length) { const n = (await must(db.from(t).select(c).in(c, x))).length; if (n) left[t] = n; }
  if (state.places.length) check("los negocios de prueba quedan retirados y sin contacto", (await must(db.from("dir_places").select("status,phone,address_line").in("id", state.places))).every((p) => p.status === "removed" && !p.phone && !p.address_line));
  check("en Supabase no queda nada", !Object.keys(left).length, JSON.stringify(left));
  if (state.questions.length) for (const t of ["dir_questions", "dir_answers"]) { const seen = await must(db.from(t).select("id").in("id", t === "dir_questions" ? state.questions : state.answers).neq("status", "hidden")); check(`${t}: ninguna se ve, y quedan sin texto`, !seen.length, String(seen.length)); }
  const list = inQuotes(ids); let there = [];
  for (let i = 0; ids.length && i < 8; i++) {
    there = (await d1(`select 'avisos' t,count(*) n from notifications where user_id in(${list}) union all select 'cuentas',count(*) from account_states where id in(${list}) union all select 'visitas',count(*) from dir_place_checkins where user_id in(${list}) union all select 'solicitudes',count(*) from projects where client_id in(${list}) union all select 'votos',count(*) from pro_review_votes where voter_id in(${list})`)).filter((r) => r.n);
    if (!there.length) break; await wait(20_000);
  }
  check("en D1 no queda nada", !there.length, there.map((r) => `${r.t} ${r.n}`).join(", "));
  if (!fails.some((f) => /queda nada|se ve/.test(f))) rmSync(saved, { force: true }); else console.log(`para terminar de limpiar: --limpiar=${saved}`);
}

if (arg("limpiar")) { await clean(await again()); process.exit(fails.length ? 1 : 0); }
if ([...(all ?? [])].some((a) => !Object.hasOwn(PARTS, a))) throw new Error(`--areas: ${Object.keys(PARTS).join(", ")}`);
const health = await fetch(`${SITE}/api/health`).then((r) => r.json()); if (health?.supabase?.projectRef !== REF || health.mantenimiento) throw new Error("the site of test does not answer with its base: nothing was done");
const before = await counts(), people = {};
try {
  people.ana = await enter("ana", {}); people.beto = await enter("beto", {}); people.pro = await enter("pro", { professional: true, publicDiscoverable: true });
  const ids = Object.values(people).map((p) => p.id);
  for (let i = 0; ; i++) { if ((await d1(`select count(*) n from account_states where id in(${inQuotes(ids)}) and is_disabled=0`))[0].n === 3) break; if (i === 10) throw new Error("the accounts did not arrive to D1"); await wait(15_000); }
  console.log("Tres cuentas propias, ya en las dos bases");
  for (const [name, part] of Object.entries(PARTS)) if (wants(name)) { console.log(`\n${name}`); try { await part(people); } catch (e) { check(name, false, e.message); } }
} finally {
  await wait(3_000); await clean(Object.values(people)).catch((e) => { check("limpiar", false, `${e.message}; para terminar: --limpiar=${saved}`); });
}
await verdict(before);
console.log(fails.length ? `\n${fails.length} sin pasar: ${[...new Set(fails)].join("; ")}` : "\nTodo pasó");
process.exit(fails.length ? 1 : 0);

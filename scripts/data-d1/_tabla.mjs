// Compares one table of the copies in D1 with Supabase, row by row, and its sums (compare.mjs; docs/infra/salida-de-supabase.md, section 9). It only reads. What it says of a row that
// differs is its id and the names of the columns, never what they say.
import { createHash } from "node:crypto";

const PAGE = 200;
export const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical)}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)}}` : JSON.stringify(v ?? null));
export const quoted = (s) => `'${s.replaceAll("'", "''")}'`;
const PLAIN = /^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|-?\d{1,12}|\d{4}-\d\d-\d\d([T ][\d:.]+(Z|[+-][\d:]+)?)?)$/i;
/** The id of a row, as it can be shown: ids, numbers and dates. Any other text (an address, a name in a slug) is a mark, the same in each run. The catalogue is not about anybody. */
export function safeId(area, k) {
  let parts; try { parts = JSON.parse(k); } catch { parts = [k]; }
  return [parts].flat().map((v) => { const x = String(v ?? ""); return x === "" || PLAIN.test(x) || area === "catalogo" ? x : `#${createHash("sha256").update(x).digest("hex").slice(0, 10)}`; }).join(" · ");
}
/** Nothing that writes goes out of here, whatever is asked. */
export const only = {
  query: (query) => async (sql) => { if (!/^\s*select\b/i.test(sql) || /;/.test(sql.replace(/'(?:[^']|'')*'/g, ""))) throw new Error("only a select"); return query(sql); },
  rpc: (rpc) => async (name, args) => { if (!["area_sync_list", "area_sync_rows"].includes(name)) throw new Error("only the two readings"); return rpc(name, args); },
};
/** What is printed of a table with differences. `max`: how many ids of each kind. */
export function lines(area, r, max = 50) {
  const out = [];
  for (const [what, says] of [["missing", "only in Supabase"], ["extra", "only in D1"], ["different", "different"]]) {
    const rows = r.rows.filter((x) => x.what === what); if (!rows.length) continue;
    out.push(`  ${says}, ${rows.length}:`, ...rows.slice(0, max).map((x) => `    ${x.id}${x.columns.length ? ` (${x.columns.join(", ")})` : ""}`)); if (rows.length > max) out.push(`    and ${rows.length - max} more`);
  }
  if (r.sumsOff.length) out.push(`  the sum is not the same: ${r.sumsOff.join(", ")}`);
  return out;
}

/** `code`: the application's own (tables.ts, areas.ts, sync.ts). `wait`: read again after 70 seconds what differs. */
export function tableComparer(code, { wait }) {
/** What D1 saved first and has not sent: its keys, as pending_writes writes them. */
async function queueOf(query, area) {
  if (!code.LED[area] || !(await query("select name from sqlite_master where name='pending_writes'")).length) return null;
  const rows = await query(`select k,at,tries from pending_writes where area='${area}'`), leads = (await query(`select v from copy_state where area='${area}' and k='leads'`))[0]?.v === "1";
  return { leads, keys: new Set(rows.map((r) => r.k)), oldest: Math.min(...rows.map((r) => r.at)), tries: Math.max(0, ...rows.map((r) => r.tries)) };
}
/** `query`: a select on D1, its rows. */
async function compareTable(rpc, query, area, table) {
  const led = code.ledBy(table) ?? area; // the queue of a table is that of the area that decides its writes
  const report = { table, source: 0, copy: 0, same: 0, missing: 0, different: 0, extra: 0, waiting: 0, rows: [], sums: 0, sumsOff: [] }, wrong = [], seen = new Set(), queue = (await queueOf(query, led))?.keys ?? new Set(), unique = code.LED[led]?.tables[table];
  // A column that the source does not give yet is null here; when it gives it, empty is empty in both.
  const given = (r) => Object.fromEntries(Object.entries(r).filter(([c, v]) => v !== null || !code.LATER_COLUMNS[table]?.includes(c)));
  const read = async (keys) => {
    const from = (await rpc("area_sync_rows", { p_table: table, p_keys: keys })).rows, to = (await query(`select * from ${table} where _k in(${keys.map(quoted)})`)).map((r) => ({ k: r._k, r: given(code.decodeRow(table, r)) }));
    const rows = new Map(from.map((x) => [x.k, canonical(given(x.r))])), copy = new Map(to.map((x) => [x.k, canonical(x.r)]));
    const queued = new Map(unique ? [...from, ...to].map((x) => [x.k, JSON.stringify([table, ...unique.map((c) => x.r[c])])]) : []);
    const raw = (list) => new Map(list.map((x) => [x.k, given(x.r)])), [a, b] = [raw(from), raw(to)];
    return keys.map((k) => [k, rows.get(k), copy.get(k), queued.get(k), a.get(k), b.get(k)]);
  };
  let leftOut = 0;
  const total = new Map(Object.entries(code.TABLES[table]).filter(([, kind]) => kind === "num" || kind === "bool").map(([c]) => [c, 0]));
  const add = (r) => { for (const c of total.keys()) total.set(c, total.get(c) + Number(r?.[c] ?? 0)); };
  for (let after = null; ;) {
    const page = await rpc("area_sync_list", { p_table: table, p_after: after, p_limit: PAGE }), keys = page.rows.map((r) => r[0]);
    report.source += keys.length; keys.forEach((k) => seen.add(k));
    if (keys.length) for (const [k, a, b, , r] of await read(keys)) { add(r); if (a === b) report.same++; else wrong.push(k); }
    if (!(after = page.next)) break;
  }
  for (let last = ""; ;) {
    const keys = (await query(`select _k from ${table} where _k>${quoted(last)} order by _k limit 5000`)).map((r) => r._k);
    report.copy += keys.length; wrong.push(...keys.filter((k) => !seen.has(k)));
    if (keys.length < 5000) break;
    last = keys.at(-1);
  }
  // A listing that ended by the clock is no longer shown, and leaves the copy with the comparison of each day: it is not a difference.
  if (table.startsWith("dir_listing_p")) {
    const at = new Date().toISOString(), ended = new Set((await query(`select f._k from ${table} f join dir_listing_pages p on p.id=f.${table === "dir_listing_pages" ? "id" : "listing_id"} where p.expires_at<='${at}'`)).map((r) => r._k));
    const kept = wrong.filter((k) => seen.has(k) || !ended.has(k)); report.copy -= wrong.length - kept.length; leftOut += wrong.length - kept.length; wrong.splice(0, wrong.length, ...kept);
  }
  // The same for a job or a promotion whose last day passed.
  if (table === "board_jobs" || table === "board_offers") {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date()), ended = new Set((await query(`select _k from ${table} where ends_on<'${today}'`)).map((r) => r._k));
    const kept = wrong.filter((k) => seen.has(k) || !ended.has(k)); report.copy -= wrong.length - kept.length; leftOut += wrong.length - kept.length; wrong.splice(0, wrong.length, ...kept);
  }
  if (wrong.length && wait) { console.log(`${table}: ${wrong.length} rows are read again in 70 seconds`); await new Promise((r) => setTimeout(r, 70_000)); }
  if (wrong.length && unique) for (const k of (await queueOf(query, led))?.keys ?? []) queue.add(k);
  for (let i = 0; i < wrong.length; i += PAGE) for (const [k, a, b, q, from, to] of await read(wrong.slice(i, i + PAGE))) {
    if (a === b) { report.same++; continue; }
    if (queue.has(q)) { report.waiting++; continue; }
    // Gone from both while this was running.
    const what = a === undefined ? "extra" : b === undefined ? "missing" : "different"; report[what]++;
    report.rows.push({ what, id: safeId(area, k), columns: what === "different" ? [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((c) => canonical(from[c]) !== canonical(to[c])).sort() : [] });
  }
  // The sums, each side its own: D1 adds what it keeps and here what Supabase gave. Where rows moved meanwhile, wait in the queue or are left out, they cannot be equal: the rows already say it.
  if (total.size && !wrong.length && !leftOut) {
    const names = [...total.keys()], [there] = await query(`select ${names.map((c) => `coalesce(sum("${c}"),0) "${c}"`)} from ${table}`);
    for (const c of names) { report.sums++; if (Math.abs(total.get(c) - Number(there[c])) > 1e-9 * Math.max(1, Math.abs(total.get(c)))) report.sumsOff.push(c); }
  }
  return report;
}
return { compareTable, queueOf, quoted, only, lines };
}

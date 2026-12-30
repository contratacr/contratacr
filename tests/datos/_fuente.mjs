// Supabase for the engine in the tests: the few questions that src/lib/datos/fuera.ts makes, answered from the seeds (AJENAS). Not a test. With the real one they are compared by scripts/datos/comparador.mjs.
import { createServer } from "node:http";

const LLAVE = "llave-del-sitio-de-prueba", PUBLICA = "llave-de-cualquiera";
/** `pedidas`: what was asked. `corta`: it does not answer. */
export async function fuente() {
  const { ajenas } = await import("./_siembra.mjs"), { funciones } = await import("./_siembra.mjs"), all = await ajenas(), fs = await funciones(), pedidas = [], state = { corta: false };
  const held = (id) => all.moderation_holds.some((h) => h.active && h.target_id === id);
  // What the policies show to somebody without a session.
  const visible = { profiles: () => true, professionals: (r) => !held(r.id), employer_profiles: (r) => (all.job_posts ?? []).some((j) => j.employer_profile_id === r.id && j.status === "published") };
  const parts = (s) => { const out = [""]; let deep = 0; for (const c of s) { if (c === "(") deep++; if (c === ")") deep--; if (c === "," && !deep) out.push(""); else out[out.length - 1] += c; } return out; };
  const shape = (table, row, select, who) => Object.fromEntries(parts(select).map((p) => {
    const child = /^(?:(\w+):)?(\w+)(?:!(\w+))?\((.*)\)$/.exec(p); if (!child) { const [k, c = k] = p.split(":"); if (!(c in row) && !(table in PERSONALES && c in PERSONALES[table])) throw new Error(`${table}.${c} is not in the seeds`); return [k, c in row ? row[c] : PERSONALES[table][c]]; }
    const [, k, t, llave, inner] = child, key = /_(profile_id|place_id|question_id|user_id)_fkey$/.exec(llave)[1], r = all[t].find((x) => x.id === row[key]); return [k ?? t, r && (who || visible[t]?.(r)) ? shape(t, r, inner, who) : null];
  }));
  const server = createServer(async (q, s) => {
    const body = []; for await (const c of q) body.push(c); const u = new URL(q.url, "http://x"), what = u.pathname.replace("/rest/v1/", ""), site = q.headers.apikey === LLAVE; pedidas.push(`${q.method} ${what}`);
    const answer = (status, v) => { s.writeHead(status, { "content-type": "application/json" }); s.end(JSON.stringify(v)); };
    if (state.corta) return answer(503, {}); if (!site && q.headers.apikey !== PUBLICA) return answer(401, {});
    try {
      if (what.startsWith("rpc/")) { const f = fs[what.slice(4)]; return f ? answer(200, f(JSON.parse(Buffer.concat(body)), all)) : answer(404, {}); }
      let rows = (all[what] ?? []).filter((r) => site || visible[what]?.(r));
      for (const [k, v] of u.searchParams) { if (["select", "limit", "order", "offset"].includes(k)) continue; const m = /^(eq|in|is)\.\(?([^)]*)\)?$/.exec(v); if (!m) throw new Error(`the filter ${k}=${v}`); const vs = m[1] === "in" ? m[2].split(",") : [m[2]]; rows = rows.filter((r) => vs.includes(String(r[k]))); }
      rows = rows.slice(+(u.searchParams.get("offset") ?? 0)).slice(0, +(u.searchParams.get("limit") ?? 1000)); answer(200, rows.map((r) => shape(what, r, u.searchParams.get("select"), site)));
    } catch (e) { console.error(`tests/datos/_fuente.mjs: ${e.message}`); answer(500, {}); }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${server.address().port}`, llave: LLAVE, publica: PUBLICA, pedidas, state, filas: all, cierra: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }) };
}
/** What the tables put by themselves, for the columns that the seeds do not say. */
const PERSONALES = { profiles: { avatar_url: null }, professionals: { business_name: null, public_business_name_only: false } };

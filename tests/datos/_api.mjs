// The filters of the API of Supabase that the engine sends there, for the two pretended ones of these tests (_puerta.mjs, _fuente.mjs). Not a test.
const corta = (s) => { const out = [""]; let deep = 0, q = false; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q && c === "\\") { out[out.length - 1] += c + s[++i]; continue; } if (c === '"') q = !q; if (!q && c === "(") deep++; if (!q && c === ")") deep--; if (!q && c === "," && !deep) out.push(""); else out[out.length - 1] += c; } return out; };
const claro = (v) => (v[0] === '"' ? v.slice(1, -1).replace(/\\(.)/g, "$1") : v), SIGNO = { eq: "=", gt: ">" };
/** `(…)` of an and or an or, or `eq.x` of a column. */
function arbol(k, v) {
  if (k === "and" || k === "or") return { [k]: corta(v.slice(1, -1)).map((s) => { const g = /^(and|or)(\(.*\))$/.exec(s); if (g) return arbol(g[1], g[2]); const m = /^(.+?)\.((?:not\.)?(?:eq|gt|in|is)\..*)$/.exec(s); if (!m) throw new Error(`the filter ${s}`); return arbol(m[1], m[2]); }) };
  const m = /^(not\.)?(eq|gt|in|is)\.(.*)$/.exec(v); if (!m) throw new Error(`the filter ${k}=${v}`); return { col: k, no: !!m[1], op: m[2], vs: m[2] === "in" ? corta(m[3].slice(1, -1)).map(claro) : [claro(m[3])] };
}
const NO = ["select", "order", "limit", "offset"], de = (p) => [...p].filter(([k]) => !NO.includes(k)).map(([k, v]) => arbol(k, v));
const lit = (s) => `'${s.replaceAll("'", "''")}'`;
const sql = (x) => (x.and || x.or ? `(${(x.and ?? x.or).map(sql).join(x.and ? " and " : " or ")})` : `(${x.no ? "not " : ""}${((c) => (x.op === "is" ? `${c} is ${x.vs[0]}` : x.op === "in" ? `${c}::text in(${x.vs.map(lit).join(",")})` : `${c}${SIGNO[x.op]}${lit(x.vs[0])}`))(x.col.replace(/->>(\w+)$/, "->>'$1'"))})`);
const cumple = (x, r) => { if (x.and) return x.and.every((y) => cumple(y, r)); if (x.or) return x.or.some((y) => cumple(y, r)); const [c, k] = x.col.split("->>"), v = k ? r[c]?.[k] ?? null : r[c]; return (x.op === "is" ? String(v) === x.vs[0] : v !== null && (x.op === "gt" ? (Date.parse(v) || v) > (Date.parse(x.vs[0]) || x.vs[0]) : x.vs.includes(String(v)))) !== x.no; };
export const enSql = (p) => de(p).map(sql).join(" and ") || "true";
export const filtra = (p, rows) => { const all = de(p); return rows.filter((r) => all.every((x) => cumple(x, r))); };

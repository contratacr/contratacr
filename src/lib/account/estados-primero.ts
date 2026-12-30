import type { SupabaseClient } from "@supabase/supabase-js";
import { areaWasFirst, refreshAreas, writeLed } from "@/lib/data-d1";
import { database } from "@/lib/data-d1/copy";
import { arg, type Act } from "@/lib/data-d1/first";
import { value } from "@/lib/data-d1/read";
import { avisarNoSeGuardo } from "@/lib/notifications/no-se-guardo";
import { withPromiseTimeout } from "@/lib/promise-timeout";

// How a quote or a support case is, saved first in D1 (docs/infra/estados-primero-d1.md). Only its state: whoever the quote is for, what it says, and what is written or attached in a case are
// written, and read, in Supabase. Only loaded where STATES_D1_WRITE was ever set; without it, the routes do what they always did.
// D1 takes only what is clearly allowed. What is not in `rule` goes to the route as always, which gives its own answer. The queue is by quote or case (`?1`); the person is `actor`.
type Row = Record<string, unknown>;
export type Part = "quotes" | "cases";
export type QuoteAction = "withdraw" | "detach" | "delete" | "accept" | "decline";
type Ruled = { rule: string; act: Act };
/** `again`: it had already been done, and this is a retry or the other of two taps. */
export type Changed = { before: Row; at: string; again: boolean };
type Usual = () => Promise<Response>;

const TABLE = { quotes: "quote_states", cases: "case_states" } as const, ESPERA_MS = 1_500;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** As the database writes it. */
const momento = (ms: number) => String(value("id", new Date(ms).toISOString(), "time"));
const ask = async <T = Row>(sql: string, ...values: (string | number)[]): Promise<T[] | undefined> => {
  const db = await database();
  return db ? await withPromiseTimeout(db.prepare(sql).bind(...values).all<T>(), ESPERA_MS, "read timeout").then((r) => r.results).catch(() => undefined) : undefined;
};

/** `change`: what goes to Supabase, and must be the same when the same action is asked again. */
const ruled = (part: Part, act: string, actor: string, id: string, change: Row, args: Row, rule: string, set: string): Ruled => ({
  rule,
  act: {
    act, input: JSON.stringify({ actor, change }), wait: true, /* `try`: of this attempt only. The hour does not tell two taps of the same millisecond apart. */ args: { ...args, actor, try: crypto.randomUUID() }, keys: [`json_array('${TABLE[part]}',?1)`],
    when: `exists(select 1 from copy_state s where s.area='estados' and s.k='${part}' and s.v='1') and ${rule}`,
    steps: [(done) => `update ${TABLE[part]} set _h='',${set} where id=?1 and ${done}`],
    answer: `select json_object('at',${arg("at")},'try',${arg("try")})`,
  },
});

const MAKER = `q.maker_id=${arg("actor")}`, CLIENT = `q.client_id=${arg("actor")} and q.project_id is not null and (q.valid_until is null or q.valid_until>=${arg("day")})`;
const QUOTE: Record<QuoteAction, readonly [rule: string, set: string]> = {
  withdraw: [MAKER, `status='withdrawn'`],
  detach: [`${MAKER} and q.project_id is not null`, "project_id=null,client_id=null"],
  // Without a status it is not shown to anybody, and it leaves when Supabase has it.
  delete: [`${MAKER} and q.project_id is null`, "status=''"],
  accept: [CLIENT, `status='accepted',accepted_at=${arg("at")}`],
  decline: [CLIENT, `status='declined',declined_at=${arg("at")}`],
};
/** What the route of quotes allows, of one that waits for an answer. `seen`: when it had last changed; what this leaves is always later, since that hour is how Supabase
 * knows which change it already has. Costa Rica is UTC-6 all year. */
export function quoteAct(actor: string, id: string, action: QuoteAction, seen: string, now = Date.now()): Ruled {
  const [rule, set] = QUOTE[action];
  return ruled("quotes", `${action}:${id}:${seen}`, actor, id, { action, seen }, { seen, at: momento(Math.max(now, (Date.parse(seen) || 0) + 1)), day: new Date(now - 6 * 3_600_000).toISOString().slice(0, 10) },
    `exists(select 1 from quote_states q where q.id=?1 and q.status='sent' and q.pro=0 and q.updated_at=${arg("seen")} and ${rule})`, `updated_at=${arg("at")},${set}`);
}
/** Of a case that the team left as solved. `key`: the one of the send; `content`: what support_reply_once compares. */
export function caseAct(actor: string, id: string, what: { action: "confirm"; seen: string } | { action: "reopen"; key: string; content: string }, now = Date.now()): Ruled {
  const confirm = what.action === "confirm";
  return ruled("cases", confirm ? `confirm:${id}:${what.seen}` : what.key.toLowerCase(), actor, id, what, { at: momento(now), ...(confirm ? { seen: what.seen } : {}) },
    `exists(select 1 from case_states c where c.id=?1 and c.user_id=${arg("actor")} and c.status='resolved' and c.user_confirmed=0${confirm ? ` and c.last_reply_at=${arg("seen")}` : ""})`,
    confirm ? "user_confirmed=1" : `status='in_progress',user_confirmed=0,last_reply_at=${arg("at")},last_reply_role='user'`);
}

/** One more in the count of what was compared: `same`, `db_no` (D1 would have taken it, Supabase did not), `d1_no` (the other way: it would have gone to Supabase as always). */
const counted = async (part: Part, how: "same" | "db_no" | "d1_no") => {
  await (await database())?.prepare("insert into copy_state(area,k,v) values('estados',?1,'1') on conflict(area,k) do update set v=cast(cast(copy_state.v as integer)+1 as text)").bind(`${part}_${how}`).run();
};
/** Refused while they waited: they hear it now, and not again later. */
async function refusedNow(actor: string, part: Part, id: string, act: string): Promise<boolean> {
  const rows = await ask("select 1 x from first_actions where area='estados' and owner=?1 and id=?2 and refused=1", id, act.toLowerCase());
  if (!rows?.length) return false;
  await (await database())?.prepare("delete from refused_changes where actor=?1 and part=?2 and place_id=?3").bind(actor, part, id).run().catch(() => {});
  return true;
}

/**
 * Changes how a quote or a case is. `actor` comes from the session. `make`: the change, with the row that D1 has of it, or null: only the route decides it. `usual`: the whole of what the route
 * does without D1. A `Response` is its answer; `Changed`, D1 did it; null, nothing was written and it is not known: to be tried again.
 * With nothing to change here (`make` null), what D1 saved before of this quote or case reaches Supabase first.
 */
export async function changeState(part: Part, actor: string, id: string, make: ((row: Row) => Ruled | null) | null, usual: Usual): Promise<Response | Changed | null> {
  actor = actor.toLowerCase(); id = id.toLowerCase();
  if (!UUID.test(id)) return usual();
  const row = make ? (await ask(`select t.*,(select s.v from copy_state s where s.area='estados' and s.k='${part}') mode from ${TABLE[part]} t where t.id=?1`, id))?.[0] : undefined;
  // With its switch back in 0 the change goes as well: D1 does not take it, but it says whether it had already done it.
  const mode = row?.mode, change = row && make ? make(row) : null;
  if (change && mode === "compare") {
    const would = (await ask<{ ok: number }>(`select (${change.rule.replaceAll("?4", "?2")}) ok`, id, JSON.stringify(change.act.args)))?.[0]?.ok;
    const response = await usual();
    // The next one is compared with how it is now, not with how it was a minute ago.
    if (response.ok) await refreshAreas("estados");
    // Nothing to compare when either of them did not say.
    if (would !== undefined && response.status < 500) {
      const how = (would === 1) === response.ok ? "same" : would ? "db_no" : "d1_no";
      if (how !== "same") console.warn("[areas-d1] compared", part, how, response.status);
      await counted(part, how).catch(() => {});
    }
    return response;
  }
  const asAlways = async (): Promise<{ response: Response; error: null }> => ({ response: await usual(), error: null });
  const r: { response?: Response; value?: unknown; error: { code?: string } | null } = await writeLed("estados", id, change?.act ?? null, asAlways, []);
  if (r.response) return r.response;
  if (r.error?.code === "22023") return usual();
  if (r.error || !change || !row) return null;
  if (await refusedNow(actor, part, id, change.act.act)) return usual();
  const done = r.value as Row;
  return { before: row, at: String(done.at), again: done.try !== change.act.args.try };
}

/** What is saved in D1 and Supabase does not have yet, of these. Nothing, not even a question, while D1 was never first. */
async function waiting(part: Part, ids: readonly unknown[]): Promise<Map<string, Row>> {
  if (!ids.length || !areaWasFirst("estados")) return new Map();
  const rows = await ask(`select t.* from pending_writes w join ${TABLE[part]} t on t.id=json_extract(w.k,'$[1]') where w.area='estados' and json_extract(w.k,'$[0]')='${TABLE[part]}' and w.owner in(select value from json_each(?1))`, JSON.stringify(ids.map((x) => String(x).toLowerCase())));
  return new Map((rows ?? []).map((r) => [String(r.id), r]));
}
/** The quotes, just read by somebody who may see them, as they are now. `viewer`: whose the list is; null, whoever has the link. */
export async function quotesNow<T extends Row>(quotes: T[], viewer: string | null): Promise<T[]> {
  const now = await waiting("quotes", quotes.map((q) => q.id));
  return !now.size ? quotes : quotes.flatMap((q) => {
    const s = now.get(String(q.id).toLowerCase());
    if (!s) return [q];
    // Deleted; or taken out of the request, and then it is no longer of whoever it had been sent to.
    if (s.status === "" || (viewer && s.maker_id !== viewer.toLowerCase() && s.client_id !== viewer.toLowerCase())) return [];
    return [{ ...q, status: s.status, project_id: s.project_id, client_id: s.client_id, accepted_at: s.accepted_at, declined_at: s.declined_at, updated_at: s.updated_at, ...(s.project_id ? {} : { proposal_id: null }) }];
  });
}
/** The same for the cases of an account. */
export async function casesNow<T extends Row>(cases: T[]): Promise<T[]> {
  const now = await waiting("cases", cases.map((c) => c.id));
  return !now.size ? cases : cases.map((c) => {
    const s = now.get(String(c.id).toLowerCase());
    return s ? { ...c, status: s.status, user_confirmed: s.user_confirmed === 1, last_reply_at: s.last_reply_at, last_reply_role: s.last_reply_role } : c;
  });
}

const GROUP = 20, /** Six hours of trying are enough. */ LATE_MS = 6 * 3_600_000;
/** What somebody was told that was done and Supabase refused later: they hear it once, in their notices. How many. */
export async function tellRefusedStates(admin: Pick<SupabaseClient, "from">, now = Date.now()): Promise<number> {
  const db = await database();
  if (!db) return 0;
  const { results } = await db.prepare("select r.actor,r.part,r.place_id id,r.at,(select q.maker_id=r.actor from quote_states q where q.id=r.place_id) maker,(select q.project_id from quote_states q where q.id=r.place_id) project from refused_changes r where r.part in('quotes','cases') and r.at<=?1 order by r.at limit ?2")
    .bind(now, GROUP).all<{ actor: string; part: Part; id: string; at: number; maker: number | null; project: string | null }>();
  let told = 0;
  for (const r of results) {
    // Where each one sees it: the panel of support depends on the kind of account.
    const link = r.part === "quotes" ? (r.maker === 0 && r.project ? `/solicitudes/${r.project}` : "/dashboard/profesional?tab=quotes")
      : `/dashboard/${(await admin.from("profiles").select("role").eq("id", r.actor).maybeSingle()).data?.role === "professional" ? "profesional" : "cliente"}?tab=soporte&ticket=${r.id}`;
    const said = await avisarNoSeGuardo(admin, { que: r.part === "cases" ? "caso" : "cotizacion", llave: `${r.part}:${r.id}:${r.at}`, userId: r.actor, nombre: null, link });
    if (!said && now - r.at < LATE_MS) continue;
    await db.prepare("delete from refused_changes where actor=?1 and part=?2 and place_id=?3 and at=?4").bind(r.actor, r.part, r.id, r.at).run();
    if (said) told++;
  }
  return told;
}

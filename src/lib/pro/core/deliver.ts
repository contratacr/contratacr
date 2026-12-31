import { tellPhotos } from "./handover";
import { KEPT_MS } from "./jobinvites";
import type { Request } from "./requests";
import type { Store } from "./store";

// From one business to the index outside (cloudflare/d1/datos/migrations/0074_pro_index.sql): what its `outbox` says, in order, as many times as it takes. It runs in the
// Worker of the business. The index says where to ask; whether somebody may is decided by the business each time.

export type Message = { n: number; topic: string; key: string; value: string; at: number };
type Statement = { bind(...values: unknown[]): Statement };
export type IndexDatabase = { prepare(sql: string): Statement; batch(all: Statement[]): Promise<unknown> };
/** For how long what is gone is remembered: longer than any message that got lost on its way may take. */
const REMEMBER_MS = 2 * 86_400_000;

/** Whoever left a team stays in the index without being of it: the day their account is deleted, that business is told too. */
type Row = { kind: string; key: string; person: string | null; status: string | null; place: number; live: 0 | 1; n: number; drop: number | null };
/** Two that were made in the same millisecond do not share a place. */
const placeOf = (at: number, key: string) => at * 1000 + ([...key].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7) % 1000);
function rowOf({ n, topic, key, value, at }: Message): Row {
  const v = JSON.parse(value) as { client?: string; status?: string; until?: number; made?: number; left?: true } | null, gone = at + REMEMBER_MS;
  if (!v) return { kind: topic, key, person: null, status: null, place: placeOf(at, key), live: 0, n, drop: gone };
  return { kind: topic, key, person: topic === "member" ? key : (v.client ?? null), status: v.status ?? null, place: placeOf(v.made ?? at, key), live: v.left ? 0 : 1, n, drop: topic === "invite" ? v.until! + REMEMBER_MS : null };
}
const INDEXED = ["member", "crew", "invite", "request", "quote", "given"], TASKS = ["notice", "file"];

/** One message after another gives the same as all of them again: each row remembers from which one it is, and an older one does not touch it. */
export async function deliver(db: IndexDatabase, owner: string, life: number, messages: Message[], now: number): Promise<void> {
  const rows = messages.filter((m) => INDEXED.includes(m.topic)).map(rowOf), tasks = messages.filter((m) => TASKS.includes(m.topic)), all: Statement[] = [];
  // What came with another arrival of the same business (section 8) is not there any more.
  if (messages.some((m) => m.topic === "start")) all.push(db.prepare("delete from pro_index where owner = ?1 and life < ?2").bind(owner, life));
  if (rows.length) all.push(db.prepare(`insert into pro_index(kind, key, owner, person, status, place, live, life, n, drop_at)
    select value->>'$.kind', value->>'$.key', ?1, value->>'$.person', value->>'$.status', value->>'$.place', value->>'$.live', ?2, value->>'$.n', value->>'$.drop' from json_each(?3)
    where not exists(select 1 from pro_index_closed where owner = ?1 and life >= ?2) order by key
    on conflict(kind, key, owner) do update set person = excluded.person, status = excluded.status, place = excluded.place, live = excluded.live, life = excluded.life, n = excluded.n, drop_at = excluded.drop_at
    where excluded.life > pro_index.life or (excluded.life = pro_index.life and excluded.n > pro_index.n)`).bind(owner, life, JSON.stringify(rows)));
  if (tasks.length) all.push(db.prepare(`insert into pro_tasks(owner, life, n, topic, key, value, at, next)
    select ?1, ?2, value->>'$.n', value->>'$.topic', value->>'$.key', value->>'$.value', value->>'$.at', ?4 from json_each(?3) where true on conflict(owner, life, n) do nothing`).bind(owner, life, JSON.stringify(tasks), now));
  all.push(db.prepare("delete from pro_index where drop_at < ?1").bind(now), db.prepare("delete from pro_index_closed where drop_at < ?1").bind(now), db.prepare("delete from pro_tasks where done = 1 and at < ?1").bind(now - REMEMBER_MS));
  await db.batch(all);
}
/** The business is not there any more. Its files still have to go, and what it had to say to somebody is not said. */
export async function deliverClosed(db: IndexDatabase, owner: string, life: number, now: number): Promise<void> {
  await db.batch([
    db.prepare("insert into pro_index_closed(owner, life, drop_at) values(?1, ?2, ?3) on conflict(owner) do update set life = max(life, excluded.life), drop_at = excluded.drop_at").bind(owner, life, now + REMEMBER_MS),
    db.prepare("delete from pro_index where owner = ?1 and life <= ?2").bind(owner, life),
    db.prepare("update pro_tasks set done = 1 where owner = ?1 and life <= ?2 and topic = 'notice'").bind(owner, life),
  ]);
}

/** What a business that has just arrived from the database has to tell (section 8): the same as if it had been said one by one. */
export function tellEverything(store: Store, now: number): void {
  const tell = (topic: string, key: string, value: unknown) => store.insert("outbox", { topic, key, value: JSON.stringify(value), at: now });
  tell("start", "", null);
  for (const m of store.all<{ person: string; role: string; active: number; created_at: number }>("select person, role, active, created_at from members order by created_at, id")) tell("member", m.person, { made: m.created_at, ...(m.active === 1 ? { role: m.role } : { left: true }) });
  for (const g of store.all<{ id: string; person: string; active: number; created_at: number }>("select id, person, active, created_at from crew order by created_at, id")) tell("crew", g.id, { client: g.person, made: g.created_at, ...(g.active === 1 ? {} : { left: true }) });
  for (const i of store.all<{ code_hash: string; expires_at: number }>("select code_hash, expires_at from crew_invites where status = 'pending' and expires_at > ? order by id", now)) tell("invite", i.code_hash, { until: i.expires_at });
  for (const i of store.all<{ code_hash: string; expires_at: number }>("select code_hash, expires_at from invites where status = 'pending' and expires_at > ? order by id", now)) tell("invite", i.code_hash, { until: i.expires_at });
  for (const i of store.all<{ code_hash: string; expires_at: number }>("select code_hash, expires_at from job_invites where expires_at > ? order by id", now - KEPT_MS)) tell("invite", i.code_hash, { until: i.expires_at + KEPT_MS });
  for (const r of store.all<Request>("select * from requests order by position")) tell("request", r.id, { client: r.client, status: r.status, made: r.created_at });
  for (const v of store.all<{ id: string; recipient: string; status: string; created_at: number }>("select v.id, v.recipient, v.status, v.created_at from quote_versions v join quotes q on q.id = v.quote_id where v.recipient = q.recipient order by v.created_at, v.id")) tell("quote", v.id, { client: v.recipient, status: v.status, made: v.created_at });
  for (const f of store.all<{ file_id: string; client: string; shared_at: number }>("select file_id, client, shared_at from job_files where client is not null and shared_at is not null order by shared_at, file_id")) tell("given", f.file_id, { client: f.client, made: f.shared_at });
  for (const f of store.all<{ id: string; client: string; created_at: number }>("select f.id, r.client, f.created_at from files f join requests r on r.id = f.entity_id where f.entity = 'message' order by f.created_at, f.id")) tell("given", f.id, { client: f.client, made: f.created_at });
  tellPhotos(store, now);
}

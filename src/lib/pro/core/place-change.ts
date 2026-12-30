import type { Home } from "./place-today";
import { forgetPlaces, STALLED_MS } from "./place-today";
import { datos } from "./where-today";

// Who changes where a business is: only its transfer (transfer-today.ts). Each step says from where to where, and with which trip: one that is not in that point changes nothing.

/** After this a trip that started does not arrive any more, long before the others take it for lost. */
export const ARRIVES_MS = STALLED_MS - 90_000;
type Statement = { bind(...values: unknown[]): Statement; all<T>(): Promise<{ results: T[] }> };
type Database = { prepare(sql: string): Statement; batch<T>(all: Statement[]): Promise<{ results: T[] }[]> };
const database = (): Database => { const db = datos() as unknown as Database | undefined; if (!db) throw new Error("pro_place: no database"); return db; };
async function one(sql: string, ...values: unknown[]): Promise<boolean> {
  try { return (await database().prepare(sql).bind(...values).all()).results.length > 0; } finally { forgetPlaces(); }
}

export async function placeNow(owner: string): Promise<{ home: Home; token: string | null; since: number | null }> {
  const r = (await database().prepare("select place, token, since from pro_place where owner = ?1").bind(owner).all<{ place: Home; token: string; since: number }>()).results[0];
  // A trip that was lost is one that did not go (place-today.ts).
  return r ? { home: r.place === "to_object" && Date.now() - r.since > STALLED_MS ? "base" : r.place, token: r.token, since: r.since } : { home: "base", token: null, since: null };
}
/** It goes. False: it already went, or somebody is taking it. */
export const leave = (owner: string, token: string, now: number) =>
  one("insert into pro_place(owner, place, token, since) values(?1, 'to_object', ?2, ?3) on conflict(owner) do update set token = excluded.token, since = excluded.since where pro_place.place = 'to_object' and pro_place.since < ?4 returning owner", owner, token, now, now - STALLED_MS);
/** It arrived: from here on it is read and written there. Everybody who has something in it is written down in the same step. */
export async function arrive(owner: string, token: string, now: number): Promise<boolean> {
  const db = database();
  try {
    const [, done] = await db.batch<{ owner: string }>([
      db.prepare("insert into pro_place_people(person, owner) select distinct i.person, i.owner from pro_index i join pro_place p on p.owner = i.owner where i.owner = ?1 and i.person is not null and p.place = 'to_object' and p.token = ?2 on conflict do nothing").bind(owner, token),
      db.prepare("update pro_place set place = 'object', since = ?3 where owner = ?1 and token = ?2 and place = 'to_object' and since > ?4 returning owner").bind(owner, token, now, now - ARRIVES_MS),
    ]);
    return done.results.length > 0;
  } finally { forgetPlaces(); }
}
/** It did not arrive: it is where it was. False: that trip is not there any more. */
export const stay = (owner: string, token: string) => one("delete from pro_place where owner = ?1 and token = ?2 and place = 'to_object' returning owner", owner, token);
/** It starts to come back; again, it goes on coming back. */
export const turn = (owner: string, token: string, now: number) => one("update pro_place set place = 'to_base', token = case when place = 'to_base' then token else ?2 end, since = case when place = 'to_base' then since else ?3 end where owner = ?1 and place in ('object', 'to_base') returning owner", owner, token, now);
/** It does not come back after all. */
export const remain = (owner: string, now: number) => one("update pro_place set place = 'object', since = ?2 where owner = ?1 and place = 'to_base' returning owner", owner, now);
/** It came back: it is in the database, as before going. */
export async function returned(owner: string, token: string): Promise<boolean> {
  const db = database();
  try {
    const [, done] = await db.batch<{ owner: string }>([
      db.prepare("delete from pro_place_people where owner = ?1 and exists(select 1 from pro_place where owner = ?1 and token = ?2 and place = 'to_base')").bind(owner, token),
      db.prepare("delete from pro_place where owner = ?1 and token = ?2 and place = 'to_base' returning owner").bind(owner, token),
    ]);
    return done.results.length > 0;
  } finally { forgetPlaces(); }
}
/** An account that is deleted: its business is nowhere, and it has nothing in those of others. */
export async function forgetPlace(person: string): Promise<void> {
  const db = database();
  try { await db.batch([db.prepare("delete from pro_place where owner = ?1").bind(person), db.prepare("delete from pro_place_people where owner = ?1 or person = ?1").bind(person)]); } finally { forgetPlaces(); }
}

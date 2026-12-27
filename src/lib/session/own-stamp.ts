import "server-only";
import { despuesDeResponder } from "@/lib/after-response";
import { database } from "@/lib/data-d1/copy";
import { queryArea } from "@/lib/data-d1";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { knownPerson, livePerson } from "@/lib/session/gateway";
import { ownFail, ownJson, type Own } from "@/lib/session/own-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Whether the own account and professional rows changed since the browser read them (docs/infra/ficha-propia-d1.md). D1 keeps one mark per account and
// nothing of what the rows say: the rows carry contact and identity data, so they are always read from Supabase. The same mark: the browser keeps what it
// has and nothing is asked. Loaded only with its two variables (own-rows.ts). The person is always the one of the session, and D1 only answers for an
// account that D1 itself confirmed open in this request (`open`, gateway.ts); any doubt is the reading of always.

type Stamp = { rev: string; mode: string };
/** What changed by a way that does not refresh the copy is seen at most this late; usually, in a minute. */
const FRESH_MS = 3 * 60_000, READ_MS = 800, AGAIN_MS = 2_000;

async function stamp(userId: string): Promise<Stamp | null> {
  const rows = await withPromiseTimeout(queryArea("propia", "stamp", [{
    sql: `select o.rev,s.v mode from own_row_stamps o join copy_state s on s.area='propia' and s.k='scope' and s.v in('all','compare')
     where o.id=?1 and exists(select 1 from copy_state f where f.area='propia' and f.k='fresh_at' and cast(f.v as integer)>=?2)`,
    args: [userId.toLowerCase(), Date.now() - FRESH_MS],
  }]), READ_MS, "own rows: read timeout").catch(() => null);
  return (rows?.[0]?.[0] as Stamp | undefined) ?? null;
}

/** With `scope` in `compare`: whether "nothing changed" would have been right. Only counted, without saying whose. */
async function compare(userId: string, said: string): Promise<void> {
  const live = async () => {
    const { data, error } = await createAdminClient().from("own_row_stamps").select("rev").eq("id", userId).maybeSingle();
    return error ? null : (data as { rev?: string } | null)?.rev ?? "";
  };
  const now = await live();
  if (now === null) return;
  let what = "igual";
  if (now !== said) {
    await new Promise((done) => setTimeout(done, AGAIN_MS));
    const again = await stamp(userId), then = await live();
    what = !again || then === null || again.rev === then ? "tarde" : "distinta";
  }
  await (await database())?.prepare("insert into own_row_checks(day,what,n) values(?1,?2,1) on conflict(day,what) do update set n=n+1").bind(new Date().toISOString().slice(0, 10), what).run();
}

/**
 * Whoever reads their whole rows. A Response: it is already answered (`{igual:true}`, or nobody). Otherwise the person, confirmed by the accounts server as
 * always, and the mark to give with the rows. The mark is read BEFORE the rows: they are never older than what it says.
 */
export async function readerWithStamp(req: Request): Promise<Own | Response> {
  const db = await createClient(), person = await knownPerson(db);
  if (!person) return ownFail(401, "Inicie sesión.", req);
  const mark = person.open ? await stamp(person.id) : null;
  if (mark && new URL(req.url).searchParams.get("rev") === mark.rev) {
    if (mark.mode === "all") return ownJson({ igual: true });
    despuesDeResponder(compare(person.id, mark.rev), "own-rows:compare");
  }
  const live = person.live ?? await livePerson(db);
  return live && live.id === person.id ? { db, userId: live.id, ...(mark ? { rev: mark.rev } : {}) } : ownFail(401, "Inicie sesión.", req);
}

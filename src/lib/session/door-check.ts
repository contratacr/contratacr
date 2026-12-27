import type { AuthError } from "@supabase/supabase-js";
import { despuesDeResponder } from "@/lib/after-response";
import type { KnownSession } from "./local-person";
import { knownState } from "./session-copy";

// `doors` in `compare` (docs/infra/sesion-en-d1.md, section 8): the accounts server answered, and here it is counted whether D1 said the same. Only a "yes" of D1
// gets here, which is the only thing that it can say. Two counts a day in message_shadow (0029), without whose they are.

type Database = { prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<unknown> } } };
const AGAIN_MS = 2_000;

export function compareDoor(known: KnownSession, user: { id: string } | null, error: AuthError | null): void {
  const same = !error && user?.id === known.id;
  // The accounts server down, slow or busy did not say no: there is nothing to compare.
  if (error && !(error.status && error.status >= 400 && error.status < 500 && error.status !== 429)) return;
  despuesDeResponder((async () => {
    if (!same) {
      // Closed in this same moment: looked at again before it is counted.
      await new Promise((resolve) => setTimeout(resolve, AGAIN_MS));
      if (!await knownState(known.claims)) return;
    }
    const { getCloudflareContext } = await import("@opennextjs/cloudflare"), { DATOS_D1: db } = getCloudflareContext().env as unknown as { DATOS_D1?: Database };
    await db?.prepare("insert into message_shadow(day,what,n) values(?1,?2,1) on conflict(day,what) do update set n=n+1").bind(new Date().toISOString().slice(0, 10), same ? "puerta_igual" : "dif_puerta").run();
  })(), "session-doors");
}

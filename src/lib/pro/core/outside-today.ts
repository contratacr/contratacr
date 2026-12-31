import { createAdminClient } from "@/lib/supabase/admin";
import { accountsToday } from "./accounts-today";
import { askCore, type CoreResult } from "./client";
import { AGAIN, MOVING, refused } from "./place-say";
import { homeOf, onItsWay } from "./place-today";
import { coreOn } from "./switch";

/**
 * What somebody without an account leaves in a business from one of its pages (arrivals.ts), once the route looked at the page. The site asks as the business: whoever sent it does not
 * reach the object. `null`: the business is in the database, and it is written there as always. An answer: it cannot be now.
 */
export async function leftInBusiness(req: Request, owner: string, ask: { command: `arrivals.${string}`; id: string; args: Record<string, unknown> }): Promise<CoreResult | Response | null> {
  if (!coreOn()) return null;
  const home = await homeOf(owner); if (!home) return refused(req, AGAIN); if (home === "base") return null; if (onItsWay(home)) return refused(req, MOVING, { code: "business_moving" });
  const db = createAdminClient(); return askCore(() => accountsToday(db, { id: owner, email: null }, owner, {}, () => true), { owner, ...ask });
}

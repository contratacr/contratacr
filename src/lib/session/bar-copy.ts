import "server-only";
import { queryArea } from "@/lib/data-d1";

// What the bar shows of its own account, from its copy in D1 (docs/infra/barra-d1.md). Off unless BAR_D1_SYNC and BAR_D1_READ are 1 and `scope` is
// `all` in D1. Null: the caller asks the database, as always. The copy has no permissions of its own: `userId` is the person of the session, never
// what a request says, once the caller knows that the account is open and lacks no second factor. Only to show it, never to decide.

export type BarAccount = { avatar_url: string | null; professional: { id: string; business_name: string | null; verification_status: string | null } | null };

export async function barAccount(userId: string): Promise<BarAccount | null> {
  const rows = await queryArea("barra", "account", [
    { sql: "select avatar_url,professional_id,business_name,verification_status from bar_accounts where id=?1 and whole=1 and exists(select 1 from copy_state where area='barra' and k='scope' and v='all')", args: [userId.toLowerCase()] },
  ]);
  const row = rows?.[0]?.[0] as { avatar_url: string | null; professional_id: string | null; business_name: string | null; verification_status: string | null } | undefined;
  // An account that the copy does not know, or with something too long for it, is asked about in the database.
  return row ? { avatar_url: row.avatar_url, professional: row.professional_id ? { id: row.professional_id, business_name: row.business_name, verification_status: row.verification_status } : null } : null;
}

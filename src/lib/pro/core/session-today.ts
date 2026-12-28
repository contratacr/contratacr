import { getApiAdmin } from "@/lib/auth/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { accountsToday } from "./accounts-today";
import type { SessionSource } from "./session";

// The accounts of today. When they move, this file, accounts-today.ts and gate-today.ts are replaced and nothing else (session.ts).

export const sessionToday: SessionSource = async (asked, needs = {}) => {
  const user = needs.unsigned ? null : await safeGetUser(await createClient());
  if (!user && !((needs.anybody || needs.unsigned) && asked)) return null;
  return accountsToday(createAdminClient(), user && { id: user.id, email: user.email_confirmed_at && user.email ? user.email : null }, (asked ?? user?.id)!, needs, async () => !!(await getApiAdmin()));
};

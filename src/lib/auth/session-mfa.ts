import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { liveSession } from "@/lib/session/gateway";

/** Live factors and the database role decide policy, never editable user metadata. */
export const getSessionMfa = cache(async () => {
  const session = await liveSession(await createClient());
  if (!session) return { userId: null, authenticated: false, isAdmin: false, enrolled: false, required: false };
  const isAdmin = session.role === "admin" && !session.disabled;
  const required = (session.enrolled || isAdmin) && session.level !== "aal2";
  return { userId: session.user.id, authenticated: true, isAdmin, enrolled: session.enrolled, required };
});

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { liveSession } from "@/lib/session/gateway";

/** One answer per page render: the layout, the second factor and the page share it. */
const currentSession = cache(async () => liveSession(await createClient()));

/** The account was closed and this session is still open: whoever asks shows it as signed out. */
export const sessionClosed = async () => Boolean((await currentSession())?.disabled);

/** Live factors and the database role decide policy, never editable user metadata. */
export const getSessionMfa = cache(async () => {
  const session = await currentSession();
  if (!session) return { userId: null, authenticated: false, isAdmin: false, enrolled: false, required: false };
  const isAdmin = session.role === "admin" && !session.disabled;
  const required = (session.enrolled || isAdmin) && session.level !== "aal2";
  return { userId: session.user.id, authenticated: true, isAdmin, enrolled: session.enrolled, required };
});

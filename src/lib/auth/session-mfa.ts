import { headers } from "next/headers";
import { cache } from "react";
import { sinPrefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { isAlwaysLivePath } from "@/lib/session/session-copy";
import { createClient } from "@/lib/supabase/server";
import { knownSession, liveSession } from "@/lib/session/gateway";

/** One answer per page render: the layout, the second factor and the page share it. */
const currentSession = cache(async () => {
  // The address, from the middleware, which overwrites any other: the second factor of Pro, payments or the account is always asked live.
  const path = ((await headers()).get("x-ccr-app-path") ?? "").split("?")[0];
  return (isAlwaysLivePath(sinPrefijoDeIdioma(path)) ? liveSession : knownSession)(await createClient());
});

/** The account was closed and this session is still open: whoever asks shows it as signed out. */
export const sessionClosed = async () => Boolean((await currentSession())?.disabled);

/** The factors and the role of the database decide policy, never editable user metadata. */
const policy = (session: Awaited<ReturnType<typeof knownSession>>) => {
  if (!session) return { userId: null, authenticated: false, isAdmin: false, enrolled: false, required: false };
  const isAdmin = session.role === "admin" && !session.disabled;
  const required = (session.enrolled || isAdmin) && session.level !== "aal2";
  return { userId: session.user.id, authenticated: true, isAdmin, enrolled: session.enrolled, required };
};
export const getSessionMfa = cache(async () => policy(await currentSession()));
/** For the browser, which asks right after signing in or changing its second factor: always live. */
export const liveSessionMfa = async () => policy(await liveSession(await createClient()));

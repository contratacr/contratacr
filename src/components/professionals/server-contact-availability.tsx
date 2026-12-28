import "server-only";
import { cache, type ReactNode } from "react";
import { createClient, hasSupabaseServerConfig } from "@/lib/supabase/server";
import { readingPerson } from "@/lib/session/gateway";
import { copiedAvailability, initialContactAvailability, onlyBlocked, writesFromTheWeb } from "@/lib/direct-chat/availability";
import { ContactAvailabilityProvider } from "@/hooks/use-profesional-con-app";

// Request-scoped only: channel decisions must never leak between viewers.
const resolveContact = cache(async (professionalId: string, publication: boolean) => {
  if (!hasSupabaseServerConfig()) return initialContactAvailability(undefined, []);
  const db = await createClient();
  const user = await readingPerson(db);
  if (!user) return initialContactAvailability(undefined, []);
  // From a promotion, whoever only uses the web writes by WhatsApp; not known, the browser asks again.
  if (publication) {
    const web = await writesFromTheWeb(user.id).catch(() => null);
    if (web !== false) return { viewerId: user.id, values: web ? await onlyBlocked(user.id, [professionalId]).catch(() => ({})) : {}, resolvedAt: Date.now() };
  }
  const values = await copiedAvailability(user.id, [professionalId]);
  if (values) return { viewerId: user.id, values, resolvedAt: Date.now() };
  const { data } = await db.from("professionals").select("id,profile_id").eq("id", professionalId).maybeSingle();
  return initialContactAvailability(user.id, data ? [{ id: data.id, profileId: data.profile_id }] : []);
});

export async function ServerContactAvailability({professionalId, publication = false, children}: {professionalId: string; /** Around a promotion or a job, not a profile. */ publication?: boolean; children: ReactNode}) {
  const initial = await resolveContact(professionalId, publication);
  return <ContactAvailabilityProvider {...initial} publication={publication}>{children}</ContactAvailabilityProvider>;
}

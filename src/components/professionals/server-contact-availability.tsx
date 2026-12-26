import "server-only";
import { cache, type ReactNode } from "react";
import { createClient, hasSupabaseServerConfig } from "@/lib/supabase/server";
import { readingPerson } from "@/lib/session/gateway";
import { copiedAvailability, initialContactAvailability } from "@/lib/direct-chat/availability";
import { ContactAvailabilityProvider } from "@/hooks/use-profesional-con-app";

// Request-scoped only: channel decisions must never leak between viewers.
const resolveContact = cache(async (professionalId: string) => {
  if (!hasSupabaseServerConfig()) return initialContactAvailability(undefined, []);
  const db = await createClient();
  const user = await readingPerson(db);
  if (!user) return initialContactAvailability(undefined, []);
  const values = await copiedAvailability(user.id, [professionalId]);
  if (values) return { viewerId: user.id, values, resolvedAt: Date.now() };
  const { data } = await db.from("professionals").select("id,profile_id").eq("id", professionalId).maybeSingle();
  return initialContactAvailability(user.id, data ? [{ id: data.id, profileId: data.profile_id }] : []);
});

export async function ServerContactAvailability({professionalId, children}: {professionalId: string; children: ReactNode}) {
  const initial = await resolveContact(professionalId);
  return <ContactAvailabilityProvider {...initial}>{children}</ContactAvailabilityProvider>;
}

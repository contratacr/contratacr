import { notFound, redirect } from "next/navigation";
import { DIR_ENABLED } from "@/lib/directory/feature-flags";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";

// The session check lives above loading.tsx (instant load, 2026-11-29): a visitor without a session still gets a real
// redirect to the login (307), and with the directory off a real 404, instead of the account skeleton followed by a client-side jump.
export default async function MeLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  if (!DIR_ENABLED) notFound();
  const { locale } = await params;
  const prefix = prefijoDeIdioma(locale);
  const user = await safeGetUser(await createClient());
  if (!user) redirect(`${prefix}/login?redirect=${encodeURIComponent(prefix + "/yo")}`);
  return children;
}

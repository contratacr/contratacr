// The short journey writes (a request, a contact): it may only run when every address involved is this computer.
const loopback = (value: string) => {
  try { return ["127.0.0.1", "localhost"].includes(new URL(value).hostname); } catch { return false; }
};

/**
 * Why the run is refused, or null. `envFile` is the text of .env.test when there is one: the dev server
 * (scripts/dev-local-test-env.js) puts that file ON TOP of the environment, so it must be local too.
 */
export function refusal(env: Record<string, string | undefined>, envFile: string | null): string | null {
  if (!loopback(env.NEXT_PUBLIC_SUPABASE_URL ?? "")) return "El recorrido corto solo corre contra la base local (NEXT_PUBLIC_SUPABASE_URL en 127.0.0.1).";
  // A server already running can point at any database, and from here there is no way to tell.
  if (env.PLAYWRIGHT_BASE_URL) return "El recorrido corto arranca su propio servidor: quite PLAYWRIGHT_BASE_URL.";
  for (const [, value] of (envFile ?? "").matchAll(/^\s*(?:export\s+)?(?:NEXT_PUBLIC_)?SUPABASE_URL\s*=(.*)$/gm)) {
    if (!loopback(value!.trim().replace(/^["']|["']$/g, ""))) return "El .env.test de esta copia apunta a otra base: el servidor lo pondría por encima. El recorrido corto no corre aquí.";
  }
  return null;
}

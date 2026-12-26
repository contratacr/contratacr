/**
 * The origin written into links that go out by e-mail (password recovery).
 *
 * It comes from the configuration of the deployment (NEXT_PUBLIC_APP_URL), not from the headers of the request that asked
 * for the e-mail. Headers are used only where there is no configuration to read: a development server on this computer,
 * or a deployment without the variable, and then only for the application's own hosts.
 */
const PRODUCTION = "https://contratacr.com";

function originOf(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

function isLoopback(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

function isOwnHost(hostname: string) {
  return hostname === "contratacr.com" || hostname.endsWith(".contratacr.com");
}

export function linkOrigin(input: { configured?: string | null; seen?: string | null; development?: boolean }): string {
  const configured = originOf(input.configured);
  const seen = originOf(input.seen);
  const seenHost = seen ? new URL(seen).hostname : "";
  if (seen && input.development && isLoopback(seenHost)) return seen;
  if (configured) return configured;
  if (seen && (isLoopback(seenHost) || (isOwnHost(seenHost) && seen.startsWith("https://")))) return seen;
  return PRODUCTION;
}

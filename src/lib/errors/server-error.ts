// A server render or route that fails leaves only a digest on the phone ("Minified React error #441"). This turns it into
// one row of client_errors. No personal data: the route is the pattern of the file (no parameters) and the message is
// scrubbed. Never throws: reporting a failure must not add another one.

export type ServerErrorRow = { pathname: string | null; message: string; stack: string | null; origen: "boundary"; native: false; app_environment: string | null };

const scrub = (text: string) => text
  .replace(/https?:\/\/[^\s"')]+/g, (url) => url.split(/[?#]/)[0])
  .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[correo]")
  .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[token]")
  .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[id]")
  .replace(/=\([^)]*\)/g, "=([valor])")
  .replace(/"[^"]*"|'[^']*'/g, '"[valor]"')
  .replace(/\+?\d[\d ()-]{5,}\d/g, "[número]");

export function serverErrorRow(error: unknown, route: string, environment: string | null = null): ServerErrorRow {
  // Database errors are plain objects ({message, code}), not instances of Error.
  const e = (error && typeof error === "object" ? error : {}) as { message?: unknown; code?: unknown; digest?: unknown; stack?: unknown };
  const text = scrub(String(e.message ?? (typeof error === "string" ? error : "sin mensaje")));
  const code = typeof e.code === "string" && /^[\w.-]{1,20}$/.test(e.code) ? ` (${e.code})` : "";
  const digest = /^[\w;-]{1,60}$/.test(String(e.digest ?? "")) ? `digest:${e.digest}` : "";
  // Only the frames: the first lines of a stack repeat the message.
  const frames = String(e.stack ?? "").split("\n").filter((line) => /^\s+at /.test(line)).slice(0, 12).map((line) => line.replace(/\?[^:)]*/g, ""));
  return {
    pathname: route.split(/[?#]/)[0].slice(0, 200) || null,
    message: `servidor: ${text}${code}`.slice(0, 500),
    stack: [digest, ...frames].filter(Boolean).join("\n").slice(0, 4000) || null,
    origen: "boundary",
    native: false,
    app_environment: environment,
  };
}

// One isolate never writes a storm: the same failure once a minute, and twenty rows a minute at most.
const seen = new Map<string, number>();
export async function saveServerError(error: unknown, route: string, insert: (row: ServerErrorRow) => PromiseLike<unknown>, environment: string | null = null, now = Date.now()): Promise<void> {
  try {
    const row = serverErrorRow(error, route, environment), key = `${row.pathname} ${row.message}`;
    for (const [old, at] of seen) if (now - at >= 60_000) seen.delete(old);
    if (seen.has(key) || seen.size >= 20) return;
    seen.set(key, now);
    await insert(row);
  } catch (failure) {
    console.error("[server-error] not saved", failure instanceof Error ? failure.message : "failed");
  }
}

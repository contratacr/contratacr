// Opt-in request journal for the CI release regression (CI_REQUEST_LOG=1).
// Every HTTP request handled by the Node.js server is logged when it starts and
// when it finishes, so a request that never answers can be identified from the
// job log. Off everywhere else: the Worker runtime and the dev server skip it.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.CI_REQUEST_LOG !== "1") return;
    const { registerRequestJournal } = await import("./instrumentation-node");
    await registerRequestJournal();
  }
}

/**
 * Next calls this for every error of a server render, route handler or action (also in the Worker: OpenNext requires this
 * file in place of Next's dynamic load). It keeps one row in client_errors with the route pattern, the digest the person's
 * screen shows and a scrubbed message. It never throws.
 */
export async function onRequestError(error: unknown, _request: unknown, context?: { routePath?: string }) {
  try {
    if (process.env.NEXT_RUNTIME === "nodejs") {
      const { reportServerError } = await import("./lib/errors/report-server-error");
      await reportServerError(error, context?.routePath ?? "");
    }
  } catch {
    // Reporting must never add an error.
  }
}

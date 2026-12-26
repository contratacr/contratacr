type Env = { NOTICES_FROM_SITE?: string; NEXT_PUBLIC_APP_URL?: string; PUSH_WORKER_SECRET?: string; CRON_SECRET?: string };

/** Every minute (cloudflare-worker.js): the notices that the site still has to give (docs/infra/avisos-del-sitio.md). `nothing`: the question of the minute already said that there are none. */
export async function runSiteNotices<E extends Env, C>(handleRequest: (request: Request, env: E, ctx: C) => Promise<Response>, env: E, ctx: C, nothing = false): Promise<"off" | "empty" | "done"> {
  if (env.NOTICES_FROM_SITE !== "1") return "off";
  if (nothing) return "empty";
  const secret = env.PUSH_WORKER_SECRET || env.CRON_SECRET;
  if (!secret) throw new Error("site_notices_not_configured");
  const response = await handleRequest(new Request(`${(env.NEXT_PUBLIC_APP_URL || "https://contratacr.com").replace(/\/$/, "")}/api/internal/push/drain`, {
    method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, body: JSON.stringify({ avisos: true }),
  }), env, ctx);
  if (!response.ok) throw new Error("site_notices_failed");
  return ((await response.json()) as { avisos?: number }).avisos ? "done" : "empty";
}

type D1 = { prepare(sql: string): { bind(...v: unknown[]): { all(): Promise<{ results: unknown[] }> } } };
type Env = { DATOS_D1?: unknown; NEXT_PUBLIC_APP_URL?: string; PUSH_WORKER_SECRET?: string; CRON_SECRET?: string };

/** Every minute (cloudflare-worker.js): the proposals that D1 saved and whose client was not told yet (docs/infra/solicitudes-d1.md, section 12). It looks only
 * at D1, also with REQUESTS_D1_WRITE off, so that nothing that was accepted is left behind. */
export async function runProposalTells<E extends Env, C>(handleRequest: (request: Request, env: E, ctx: C) => Promise<Response>, env: E, ctx: C, now = Date.now()): Promise<"off" | "empty" | "done"> {
  if (!env.DATOS_D1) return "off";
  try {
    const { results } = await (env.DATOS_D1 as D1).prepare("select 1 x from proposal_tells where next<=?1 limit 1").bind(now).all();
    if (!results.length) return "empty";
  } catch (error) { if (/no such table/i.test(String(error))) return "off"; throw error; }
  const secret = env.PUSH_WORKER_SECRET || env.CRON_SECRET;
  if (!secret) throw new Error("proposal_tells_not_configured");
  const response = await handleRequest(new Request(`${(env.NEXT_PUBLIC_APP_URL || "https://contratacr.com").replace(/\/$/, "")}/api/internal/push/drain`, {
    method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, body: JSON.stringify({ propuestas: true }),
  }), env, ctx);
  if (!response.ok) throw new Error("proposal_tells_failed");
  return "done";
}

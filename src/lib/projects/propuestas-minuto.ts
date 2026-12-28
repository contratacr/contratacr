type D1 = { prepare(sql: string): { bind(...v: unknown[]): { all(): Promise<{ results: unknown[] }> } } };
type Env = { DATOS_D1?: unknown; NEXT_PUBLIC_APP_URL?: string; PUSH_WORKER_SECRET?: string; CRON_SECRET?: string };

type Handle<E, C> = (request: Request, env: E, ctx: C) => Promise<Response>;
/** Every minute (cloudflare-worker.js): the proposals that D1 saved and whose client was not told yet (docs/infra/solicitudes-d1.md, section 12). It looks only
 * at D1, also with REQUESTS_D1_WRITE off, so that nothing that was accepted is left behind. */
export const runProposalTells = <E extends Env, C>(handleRequest: Handle<E, C>, env: E, ctx: C, now?: number) => runTells("proposal_tells", "propuestas", handleRequest, env, ctx, now);
/** The same for the applications to a job (docs/infra/empleos-d1.md, section 11). */
export const runApplicationTells = <E extends Env, C>(handleRequest: Handle<E, C>, env: E, ctx: C, now?: number) => runTells("application_tells", "postulaciones", handleRequest, env, ctx, now);

/** The same for the reviews (docs/infra/votos-d1.md, section 6). */
export const runReviewTells = <E extends Env, C>(handleRequest: Handle<E, C>, env: E, ctx: C, now?: number) => runTells("review_tells", "resenas", handleRequest, env, ctx, now);

/** The same for the votes that Supabase refused (docs/infra/escrituras-d1.md, section 12). */
export const runVoteTells = <E extends Env, C>(handleRequest: Handle<E, C>, env: E, ctx: C, now?: number) => runTells("refused_votes", "votos", handleRequest, env, ctx, now);

/** The same for the answers of a business to its reviews (docs/infra/lo-del-dueno-primero-d1.md, section 7). */
export const runReplyTells = <E extends Env, C>(handleRequest: Handle<E, C>, env: E, ctx: C, now?: number) => runTells("reply_tells", "respuestas", handleRequest, env, ctx, now);

/** The same for what somebody left on the page of a business, or did with a quote or a support case, and Supabase refused (docs/infra/comunidad-primero-d1.md, estados-primero-d1.md). */
export const runCommunityTells = <E extends Env, C>(handleRequest: Handle<E, C>, env: E, ctx: C, now?: number) => runTells("refused_changes", "aportes", handleRequest, env, ctx, now, "part in('community','quotes','cases') and at<=?1");

/** What the businesses of "Administrar mi negocio" left to do: to tell somebody, or to delete a file (docs/infra/negocio-en-objetos.md, section 9). */
export const runBusinessTasks = <E extends Env, C>(handleRequest: Handle<E, C>, env: E, ctx: C, now?: number) => runTells("pro_tasks", "negocios", handleRequest, env, ctx, now, "done=0 and next<=?1");

/** The pushes that D1 gave to their object and have not reached it, once Supabase has their notice (docs/infra/push-directo.md). */
export const runPushDues = <E extends Env, C>(handleRequest: Handle<E, C>, env: E, ctx: C, now?: number) => runTells("push_dues", "pushes", handleRequest, env, ctx, now, "next_at<=?1 and not exists(select 1 from pending_writes w where w.area='avisos' and w.k=push_dues.k)");

async function runTells<E extends Env, C>(table: "proposal_tells" | "application_tells" | "review_tells" | "refused_votes" | "reply_tells" | "refused_changes" | "push_dues" | "pro_tasks", what: "propuestas" | "postulaciones" | "resenas" | "votos" | "respuestas" | "aportes" | "pushes" | "negocios", handleRequest: Handle<E, C>, env: E, ctx: C, now = Date.now(), due = "next<=?1"): Promise<"off" | "empty" | "done"> {
  if (!env.DATOS_D1) return "off";
  try {
    const { results } = await (env.DATOS_D1 as D1).prepare(`select 1 x from ${table} where ${due} limit 1`).bind(now).all();
    if (!results.length) return "empty";
  } catch (error) { if (/no such table/i.test(String(error))) return "off"; throw error; }
  const secret = env.PUSH_WORKER_SECRET || env.CRON_SECRET;
  if (!secret) throw new Error(`${table}_not_configured`);
  const response = await handleRequest(new Request(`${(env.NEXT_PUBLIC_APP_URL || "https://contratacr.com").replace(/\/$/, "")}/api/internal/push/drain`, {
    method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, body: JSON.stringify({ [what]: true }),
  }), env, ctx);
  if (!response.ok) throw new Error(`${table}_failed`);
  return "done";
}

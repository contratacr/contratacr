import type { CronEnv } from "./ask";

/** For the routes of the ten-minute jobs (docs/infra/tareas-con-una-pregunta.md), after their secret: true only when the database said that
 * this queue has nothing to do. Off, or with any doubt, false: the job does everything as always. Never throws. */
export async function queueIsEmpty(queue: "email" | "meta" | "push"): Promise<boolean> {
  if (process.env.CRON_ONE_QUESTION !== "1") return false;
  try {
    const [{ getCloudflareContext }, { nothingFor }] = await Promise.all([import("@opennextjs/cloudflare"), import("./ask")]);
    return await nothingFor(queue, { ...process.env, DATOS_D1: (getCloudflareContext().env as CronEnv).DATOS_D1 });
  } catch { return false; /* next dev, next start: no Worker */ }
}

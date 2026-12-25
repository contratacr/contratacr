// The way to the object of each person (cloudflare-worker-push.js, docs/infra/push-do.md). Small: the closing of an account carries it.
export type ObjetoDePush = {
  ofrecer(push: { envio: string; aviso: string; persona: string; nacio: number }): Promise<void>;
  confirmar(envio: string): Promise<void>;
  borrar(): Promise<void>;
};
export type EnlaceDePush = { idFromName(name: string): unknown; get(id: unknown): ObjetoDePush };
const TOPE_MS = 5_000;

export async function enlaceDePush(): Promise<EnlaceDePush | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return (getCloudflareContext().env as { PUSH_COLA?: EnlaceDePush }).PUSH_COLA ?? null;
  } catch { return null; /* next dev, next start: no Worker */ }
}

/** A call to the object of `persona` that never waits longer than TOPE_MS. A late one may have been done: repeating any of them is harmless. */
export async function alObjeto(enlace: EnlaceDePush, persona: string, llamar: (objeto: ObjetoDePush) => Promise<void>): Promise<void> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    const tarde = new Promise<never>((_, no) => { reloj = setTimeout(() => no(new Error("timeout")), TOPE_MS); });
    await Promise.race([llamar(enlace.get(enlace.idFromName(persona))), tarde]);
  } finally { clearTimeout(reloj); }
}

/** The account was deleted. Without an answer nothing is lost: with no notice left nothing is sent, and the object empties itself in a day. */
export async function olvidarPush(persona: string): Promise<void> {
  const enlace = await enlaceDePush();
  if (enlace) await alObjeto(enlace, persona, (objeto) => objeto.borrar()).catch(() => console.error("[push] a queue was not erased with its account"));
}

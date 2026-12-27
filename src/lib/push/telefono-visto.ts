import { createHmac } from "node:crypto";

// The application records its phone for the notices each time it starts, almost always with what Supabase already has (docs/infra/push-directo.md, last section).
// With PHONE_SEEN_D1=1 and `scope` in `on` (D1, 0073), the second start of the same day, of the same account, installation, version and language, asks nothing of Supabase.
// Any doubt records it as always: another day, another account, anything different, D1 slow or missing. It decides no permission: the route already knows who asks.

type Fila = { v: string | null; mia: number | null; hoy: number };
type D1 = { prepare(sql: string): { bind(...v: unknown[]): { all<T>(): Promise<{ results: T[] }> } }; batch(l: unknown[]): Promise<unknown> };
export type Telefono = { token: string; platform: string; deviceId?: string; appVersion?: string; locale?: string };
const TOPE_MS = 300;
/** register_user_push_token keeps the ten most recent of each account: with more than ten in one day, one of today may be off. */
const TOPE_POR_CUENTA = 10;

const encendido = () => process.env.PHONE_SEEN_D1 === "1" && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
const marca = (...partes: string[]) => createHmac("sha256", `ccr-phone-seen-v1:${process.env.SUPABASE_SERVICE_ROLE_KEY}`).update(JSON.stringify(partes)).digest("base64url");
const deLaInstalacion = (token: string) => marca("t", token), deLaCuenta = (userId: string) => marca("u", userId);
const deLoAnotado = (userId: string, x: Telefono) => marca("s", userId, x.token, x.platform, x.deviceId ?? "", x.appVersion ?? "", x.locale ?? "");
const dia = (ms = 0) => new Date(Date.now() + ms).toISOString().slice(0, 10);

/** Null: off, without D1, slow or failing. */
async function conD1<T>(hacer: (d1: D1) => Promise<T>): Promise<T | null> {
  if (!encendido()) return null;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const d1 = (getCloudflareContext().env as { DATOS_D1?: D1 }).DATOS_D1;
    if (!d1) return null;
    return await Promise.race([hacer(d1), new Promise<null>((si) => { reloj = setTimeout(() => si(null), TOPE_MS); })]);
  } catch { return null; } finally { clearTimeout(reloj); }
}

/** Supabase already recorded exactly this today, and nobody else recorded that phone after. */
export async function yaVistoHoy(userId: string, x: Telefono): Promise<boolean> {
  const u = encendido() ? deLaCuenta(userId) : "";
  const fila = await conD1((d1) => d1.prepare("select (select v from phone_seen_state where k='scope') v,(select 1 from phone_seen where t=?1 and u=?2 and s=?3 and day=?4) mia,(select count(*) from phone_seen where u=?2 and day=?4) hoy")
    .bind(deLaInstalacion(x.token), u, deLoAnotado(userId, x), dia()).all<Fila>());
  const r = fila?.results?.[0];
  return r?.v === "on" && r.mia === 1 && r.hoy <= TOPE_POR_CUENTA;
}
/** Before Supabase changes who has this phone, or turns it off: whatever happens after, it is not believed. */
export async function olvidarTelefono(token: string): Promise<void> {
  const borrar = () => conD1(async (d1) => { await d1.prepare("delete from phone_seen where t=?1").bind(deLaInstalacion(token)).all(); return true; });
  if (encendido() && !await borrar()) await borrar();
}
/** Supabase turned off some phone of these accounts because the notices do not reach it: the next start records it again. */
export async function olvidarTelefonosDe(userIds: readonly string[]): Promise<void> {
  if (encendido() && userIds.length) await conD1((d1) => d1.batch([...new Set(userIds)].slice(0, 100).map((id) => d1.prepare("delete from phone_seen where u=?1").bind(deLaCuenta(id)))));
}
/** Supabase said that it recorded it. Each recording forgets first: finding another account here means that two of them crossed, and then neither is believed. */
export async function anotarTelefono(userId: string, x: Telefono): Promise<void> {
  if (encendido()) await conD1((d1) => d1.batch([
    d1.prepare("insert into phone_seen(t,u,s,day) values(?1,?2,?3,?4) on conflict(t) do update set day=case when phone_seen.u=excluded.u then excluded.day else '' end,s=excluded.s").bind(deLaInstalacion(x.token), deLaCuenta(userId), deLoAnotado(userId, x), dia()),
    d1.prepare("delete from phone_seen where day<?1").bind(dia(-86_400_000)),
  ]));
}

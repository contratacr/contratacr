import {accountsFetch} from "@/lib/cuentas/puerta";
import {areaDe} from "@/lib/datos/puerta";
import {timingSafeEqualText} from "@/lib/maintenance";

// The door of the data for the scripts of the team (docs/infra/puerta-de-datos.md): the engine has no public address, so a script that loads businesses asks the site what it would ask
// Supabase, and the site asks whoever keeps those rows. Only with the key of the service, only what belongs to an area, and off unless DATA_DOOR_D1=1 and DATA_SCRIPTS_D1=1.
export const dynamic = "force-dynamic";

const PREFIX = "/api/datos/rest/v1/";
const noStore = { "Cache-Control": "no-store" };
// Off, without the key or outside the areas it is the same answer: whoever asks learns nothing.
const nobody = () => new Response(null, { status: 404, headers: noStore });
const GIVEN = ["accept", "prefer", "range", "accept-profile", "content-profile", "content-type"], BACK = ["content-type", "content-range"];

async function answer(request: Request): Promise<Response> {
  if (process.env.DATA_DOOR_D1 !== "1" || process.env.DATA_SCRIPTS_D1 !== "1") return nobody();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY, base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const asked = request.headers.get("apikey") ?? "", bearer = /^Bearer (.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!key || !base || !timingSafeEqualText(asked, key) || !timingSafeEqualText(bearer, key)) return nobody();
  const url = new URL(request.url), path = url.pathname.slice(url.pathname.indexOf(PREFIX) + PREFIX.length);
  if (!url.pathname.includes(PREFIX) || !areaDe(path, request.method)) return nobody();
  const headers: Record<string, string> = { apikey: key, authorization: `Bearer ${key}` };
  for (const name of GIVEN) { const value = request.headers.get(name); if (value) headers[name] = value; }
  const reads = request.method === "GET" || request.method === "HEAD";
  const said = await accountsFetch()(`${base.replace(/\/+$/, "")}/rest/v1/${path}${url.search}`, { method: request.method, headers, body: reads ? undefined : await request.text(), cache: "no-store" });
  const back = new Headers(noStore);
  for (const name of BACK) { const value = said.headers.get(name); if (value) back.set(name, value); }
  return new Response(request.method === "HEAD" || said.status === 204 || said.status === 304 ? null : await said.arrayBuffer(), { status: said.status, headers: back });
}

export { answer as GET, answer as HEAD, answer as POST, answer as PATCH, answer as DELETE };
// Named so that the framework does not answer them by itself: the same nothing as any other.
export { nobody as PUT, nobody as OPTIONS };

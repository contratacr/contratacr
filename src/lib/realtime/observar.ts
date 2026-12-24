import { areaEncendida } from "./areas-server";
import { avisar } from "./emitir";

// About twenty places of the server write in `notifications`. Instead of a call in each one, which the next one would forget,
// the server's database client is watched: after a write that worked, its owner is told. With TIEMPO_REAL_AVISOS off the
// client gets the same fetch it had. The notices written by SQL (triggers, Pro) are told by their route or found by the poll.
const direccion = (input: RequestInfo | URL) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

export function conAvisos(base: typeof fetch): typeof fetch {
  if (!areaEncendida("avisos")) return base;
  return async (input, init) => {
    const respuesta = await base(input, init);
    try {
      const metodo = (init?.method ?? "GET").toUpperCase();
      if (respuesta.ok && metodo !== "GET" && metodo !== "HEAD") {
        const url = new URL(direccion(input));
        if (url.pathname.endsWith("/rest/v1/notifications")) {
          if (metodo === "POST" && typeof init?.body === "string") {
            const filas = [JSON.parse(init.body)].flat() as { user_id?: unknown }[];
            avisar(filas.map((f) => (typeof f?.user_id === "string" ? f.user_id : null)), { tema: "avisos", que: "nuevo" });
          } else {
            const dueno = url.searchParams.get("user_id");
            if (dueno?.startsWith("eq.")) avisar(dueno.slice(3), { tema: "avisos", que: "cambio" });
          }
        }
      }
    } catch { /* the write is done: a signal that cannot be told is found by the poll */ }
    return respuesta;
  };
}

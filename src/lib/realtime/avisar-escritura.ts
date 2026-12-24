import { avisar } from "./emitir";

const direccion = (input: RequestInfo | URL) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

/** A write in `notifications` that worked: its owner is told. The notices written by SQL (triggers, Pro) are told by their route or found by the poll. */
export function avisarEscritura(input: RequestInfo | URL, metodo: string, cuerpo: unknown): void {
  const url = new URL(direccion(input));
  if (!url.pathname.endsWith("/rest/v1/notifications")) return;
  if (metodo === "POST" && typeof cuerpo === "string") {
    const filas = [JSON.parse(cuerpo)].flat() as { user_id?: unknown }[];
    avisar(filas.map((f) => (typeof f?.user_id === "string" ? f.user_id : null)), { tema: "avisos", que: "nuevo" });
  } else {
    const dueno = url.searchParams.get("user_id");
    if (dueno?.startsWith("eq.")) avisar(dueno.slice(3), { tema: "avisos", que: "cambio" });
  }
}

import type { NextRequest } from "next/server";
import { mensajeDeError } from "@/lib/api-errors";

/**
 * The answer to a request that failed for a reason of the server (the database, a provider).
 *
 * The cause is written to the log, with the name of the route, and never sent: the text of a database error names
 * tables, columns and rules, and the person can do nothing with it. They receive a plain sentence in their language.
 */
export function respuestaDeFallo(
  req: NextRequest | Request,
  origen: string,
  causa: unknown,
  opciones: { status?: number; textos?: { es: string; en: string } } = {},
): Response {
  const detalle = causa && typeof causa === "object"
    ? `${(causa as { code?: unknown }).code ?? ""} ${(causa as { message?: unknown }).message ?? ""}`.trim()
    : String(causa ?? "");
  console.error(`[${origen}]`, detalle || "unknown failure");
  return Response.json(
    { error: mensajeDeError(req, opciones.textos ?? { es: "No pudimos completar la acción. Inténtelo de nuevo.", en: "We could not complete the action. Please try again." }) },
    { status: opciones.status ?? 500, headers: { "Cache-Control": "no-store, private" } },
  );
}

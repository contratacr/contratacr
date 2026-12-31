import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { databaseAnswered } from "@/lib/contact/answered";
import { sealedFirst } from "@/lib/contact/parts";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { createAdminClient } from "@/lib/supabase/admin";
import { firmaValida, normalizarCorreo } from "@/lib/email/baja";

/**
 * DARSE DE BAJA DE LAS NOVEDADES.
 *
 * Dos entradas, porque hay dos visitantes distintos:
 *
 * - `POST` lo llama el SERVIDOR DE GMAIL, sin que nadie mire nada: es el
 *   botón «Cancelar suscripción» que el buzón pinta arriba del mensaje. Tiene
 *   que dar de baja de una, sin página intermedia ni confirmación; eso es lo
 *   que pide `List-Unsubscribe-Post` (RFC 8058) y lo que Gmail verifica.
 * - `GET` lo abre una PERSONA que tocó el enlace del pie. Da de baja y la
 *   manda a una pantalla que se lo confirma.
 *
 * No hay sesión que revisar: quien llama puede ser un servidor ajeno. Lo que
 * autoriza es la firma del correo (ver `@/lib/email/baja`).
 */

async function darDeBaja(url: URL, motivo: string) {
  const correo = normalizarCorreo(url.searchParams.get("c") ?? "");
  const firma = url.searchParams.get("f") ?? "";
  if (!correo.includes("@") || !firmaValida(correo, firma)) return false;

  const db = createAdminClient();
  // `upsert` y no `insert`: darse de baja dos veces no es un error, y la
  // primera fecha es la que vale.
  const save = db
    .from("email_bajas")
    .upsert({ correo, motivo }, { onConflict: "correo", ignoreDuplicates: true });
  // Con la cola de correo encendida no se espera sin fin: sin respuesta, la baja espera en ella.
  const { error, status } = sealedFirst("mail")
    ? await withPromiseTimeout(Promise.resolve(save), 6_000, "baja-timeout").catch(() => ({ error: { code: "", message: "timeout" }, status: 0 }))
    : await save;
  if (error) {
    console.error("[baja-correos] no se pudo guardar:", error.message);
    return keepForLater(error, status, correo, motivo);
  }
  return true;
}

/** Darse de baja es un derecho: si la base no contestó, la baja queda cifrada y la tarea de cada minuto la
 * anota cuando vuelva (docs/infra/correo-do.md, sección 8). Apagado, o si la base sí contestó: como siempre. */
async function keepForLater(error: { code?: string }, status: number | undefined, correo: string, motivo: string) {
  if (!sealedFirst("mail") || databaseAnswered(error.code ?? "", status)) return false;
  // El mismo número para la misma dirección, sin que la dirección se pueda leer de él.
  const h = createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY || "").update(`baja-en-espera:${correo}`).digest("hex");
  const act = `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  const { keepSealed, visitorActor } = await import("@/lib/contact/first");
  return keepSealed({ part: "mail", actor: visitorActor("mail"), act, item: `baja:${act}`, call: "email_baja", answer: null, name: null, input: { correo, motivo } });
}

export async function POST(request: Request) {
  const ok = await darDeBaja(new URL(request.url), "un-clic");
  // Al buzón se le contesta 200 aunque la firma no cuadre: un error lo haría
  // reintentar y marcaría el remitente como poco confiable.
  return NextResponse.json({ ok });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const ok = await darDeBaja(url, "enlace");
  const idioma = url.pathname.startsWith("/en") ? "en" : "es";
  return NextResponse.redirect(new URL(`${prefijoDeIdioma(idioma)}/baja-correos?ok=${ok ? "1" : "0"}`, url.origin));
}

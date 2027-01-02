import { mensajeDeError } from "@/lib/api-errors";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { askSupabaseAbout } from "@/lib/session/session-copy";
import { createAdminClient } from "@/lib/supabase/admin";
import { cerrarCanales } from "@/lib/realtime/emitir";
import { cerrarEnTodos } from "@/lib/session/cerrar-en-todos";
import { processAccountDeletion } from "@/lib/account-deletion/process";

function isTransientDeletionError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /statement timeout|canceling statement|timeout|temporarily unavailable/i.test(message);
}

async function processWithOneTransientRetry(requestId: string) {
  try {
    return await processAccountDeletion(requestId);
  } catch (error) {
    if (!isTransientDeletionError(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 250));
    return processAccountDeletion(requestId);
  }
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // From here on no device is recognised without asking (docs/infra/sesion-en-d1.md); if that cannot be promised, nothing is done.
  if (!await askSupabaseAbout(user.id)) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "La eliminación no está disponible en este momento. Inténtelo de nuevo.", en: "Deletion is not available right now. Try again." }) }, { status: 503 });
  }

  const { data: requestId, error: requestError } = await supabase.rpc("request_my_account_deletion");
  if (requestError || !requestId) {
    console.error("[account-delete] Request failed", {
      userId: user.id,
      code: requestError?.code,
      message: requestError?.message,
    });
    const reserved = /Regression accounts cannot be deleted/i.test(requestError?.message ?? "");
    return NextResponse.json(
      { error: reserved ? mensajeDeError(req, { es: "Esta cuenta está reservada para las pruebas de regresión.", en: "This account is reserved for regression tests." }) : mensajeDeError(req, { es: "La eliminación no está disponible todavía. Intente más tarde.", en: "Deletion is not available yet. Try again later." }) },
      { status: reserved ? 409 : 503 },
    );
  }

  const admin = createAdminClient();
  // With the listings in D1 (src/lib/datos/anuncios) the request above cannot take them off: the site asks it through the door. In Supabase it does the same as the request already did.
  if (process.env.DATA_DOOR_D1 === "1") {
    const { error } = await admin.rpc("dir_account_close_listings", { p_user: user.id, p_all: false });
    // PGRST202 / 42883: a base without listings, or before 999.
    if (error && !["PGRST202", "42883", "42501"].includes(error.code ?? "")) console.warn("[account-delete] Listings still published", { userId: user.id, code: error.code });
  }
  // If cleanup needs a retry, prevent new sessions while the account remains
  // hidden. The finalizer removes this Auth user once its own assets are gone.
  const { error: banError } = await admin.auth.admin.updateUserById(user.id, { ban_duration: "876000h" });
  cerrarCanales(user.id);
  // Before the cleanup, that may be left for later: no other device goes on with the account meanwhile.
  await cerrarEnTodos(supabase, admin);
  if (banError) {
    console.error("[account-delete] Could not block new sessions before cleanup", {
      requestId,
      userId: user.id,
      message: banError.message,
    });
  }

  try {
    await processWithOneTransientRetry(requestId as string);
    return NextResponse.json({ ok: true, status: "completed" });
  } catch (error) {
    console.error("[account-delete] Queued for retry", {
      requestId,
      userId: user.id,
      message: error instanceof Error ? error.message : String(error),
    });
    // The account is already hidden and blocked. Do not tell the user the whole
    // request failed just because provider cleanup needs an administrative retry.
    if (banError) {
      return NextResponse.json(
        { error: mensajeDeError(req, { es: "No pudimos bloquear la cuenta de forma segura. Intente nuevamente.", en: "We could not lock the account safely. Try again." }) },
        { status: 503 },
      );
    }
    return NextResponse.json({ ok: true, status: "pending" }, { status: 202 });
  }
}

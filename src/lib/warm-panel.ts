"use client";
import { loadDashboardBootstrap } from "@/lib/dashboard-bootstrap-cache";
import { warmProAccess } from "@/components/pro/use-local-pro-access";
import { warmTieneReservas } from "@/components/dashboard/panel-directorio";
import { warmMyBusinesses } from "@/hooks/use-manages-business";
import { fotoDeFicha } from "@/lib/r2-image-url";
import { anotarFotoVista, copiaQueExiste } from "@/lib/ui/fotos-vistas";

/** The longest the sign-in button keeps waiting for what Mi panel needs; what is missing then loads in the panel, as before. */
const LIMIT_MS = 2_500;

/**
 * Signing in ends on Mi panel, which loaded a new document with nothing saved: it painted the list, then moved the name, added the
 * rating, the pending steps, rows and cards as each answer arrived (owner 2026-12-30). Everything it draws is asked for here, behind the
 * «Ingresando…» button, and left where the panel reads it before its first paint. It grants nothing: routes and sections check as always.
 */
export async function warmPanelBeforeOpening(userId: string): Promise<void> {
  const record = loadDashboardBootstrap(userId, true).then(async ({ pro, profile }) => {
    const own = pro?.profiles as { avatar_url?: string } | { avatar_url?: string }[] | undefined;
    const source = profile?.avatar_url || (Array.isArray(own) ? own[0] : own)?.avatar_url;
    const url = source ? copiaQueExiste(fotoDeFicha(source)) : undefined;
    if (!url) return;
    const image = new Image();
    image.src = url;
    await image.decode();
    anotarFotoVista(image.src);
  });
  let timer: number | undefined;
  await Promise.race([
    Promise.allSettled([record, warmProAccess(userId), warmTieneReservas(userId), warmMyBusinesses(userId)]),
    new Promise<void>((resolve) => { timer = window.setTimeout(resolve, LIMIT_MS); }),
  ]);
  window.clearTimeout(timer);
}

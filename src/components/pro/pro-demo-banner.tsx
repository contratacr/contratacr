// Public Pro demo (test only, src/lib/pro/demo.ts): the band shown on every /dashboard page while the visitor is in
// the shared demo session. Server-painted (no flicker), no network: it reads the session e-mail from the auth cookie.
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { PRO_DEMO_ENABLED, isDemoSession } from "@/lib/pro/demo";

export async function ProDemoBanner() {
  if (!PRO_DEMO_ENABLED) return null;
  if (!isDemoSession((await cookies()).getAll())) return null;
  const en = (await getLocale()) === "en";
  return (
    <div data-pro-demo-banner role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-[#162543] px-4 py-1 sm:py-2 text-center text-[14px] leading-5 text-white">
      <span className="hidden break-words sm:inline">{en ? "Demo with sample data: look around freely, changes are not saved." : "Demostración con datos de ejemplo: recorra todo con libertad, los cambios no se guardan."}</span>
      <span className="break-words sm:hidden">{en ? "Demo: nothing is saved." : "Demostración: no se guarda."}</span>
      <form method="post" action="/api/pro/demo">
        <input type="hidden" name="accion" value="salir" />
        <input type="hidden" name="idioma" value={en ? "en" : "es"} />
        <button type="submit" className="min-h-8 rounded-full bg-white px-3 text-[13px] font-bold text-[#162543]"><span className="sm:hidden">{en ? "Leave" : "Salir"}</span><span className="sr-only sm:not-sr-only">{en ? "Leave the demo" : "Salir de la demostración"}</span></button>
      </form>
    </div>
  );
}

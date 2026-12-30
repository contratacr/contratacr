"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useLocale } from "next-intl";
import { ShieldCheck } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { recheckMySessions } from "@/lib/session/recheck";
import { SESSION_KEY_PREFIX, getDashboardCache, setDashboardCache, subscribeDashboardCache } from "@/lib/dashboard-prefetch-cache";
import { AdminMfa } from "@/components/admin/admin-mfa";
import { cn } from "@/lib/utils";

type SecurityState = { isAdmin: boolean; enrolled: boolean };
const nothing = () => null;

/**
 * Two-step verification in the account section. What is shown is remembered per account while the session lasts (only whether it is on
 * and whether the account is an administrator, never anything of the key), so coming back paints it at once and only then asks again.
 * The first time, the status and the button keep their size empty until the answer: nothing changes its text or height.
 */
export function TwoFactorSecurity({ accountId }: { accountId?: string }) {
  const en = useLocale() === "en";
  const router = useRouter();
  const key = accountId ? `${SESSION_KEY_PREFIX}mfa:${accountId}` : null;
  const subscribe = useCallback((update: () => void) => key ? subscribeDashboardCache(key, update) : () => {}, [key]);
  const read = useCallback(() => key ? getDashboardCache<SecurityState>(key) : null, [key]);
  const remembered = useSyncExternalStore(subscribe, read, nothing);
  const [answer, setAnswer] = useState<SecurityState | null>(null);
  const state = answer ?? remembered;
  const [mode, setMode] = useState<"enable" | "disable" | null>(null);
  const [error, setError] = useState(false);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch("/api/auth/session-mfa", { cache: "no-store", signal });
    if (!response.ok) throw new Error("Security unavailable");
    const { isAdmin, enrolled } = await response.json() as SecurityState;
    if (signal?.aborted) return;
    setAnswer({ isAdmin, enrolled });
    setError(false);
    if (key) setDashboardCache(key, { isAdmin, enrolled });
  }, [key]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void refresh(controller.signal).catch(() => { if (!controller.signal.aborted) setError(true); });
    }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [refresh]);
  const action = "inline-flex min-h-11 w-full items-center justify-center rounded-full px-6 text-sm font-semibold transition sm:w-auto";
  return <section data-account-mfa data-security-group="mfa" className="border-t border-[#e5e7eb] bg-white pt-6">
    <div className="rounded-2xl border border-[#e5e7eb] p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden className="ccr-caja-icono flex h-11 w-11 shrink-0 items-center justify-center rounded-full"><ShieldCheck className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold leading-5 text-[#162543]">{en ? "Two-factor authentication" : "Verificación en dos pasos"}</h3>
          <div className="mt-1 h-6" aria-live="polite">
            {state ? <span data-mfa-status className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold", state.enrolled ? "bg-[#e7f7ee] text-[#146c43]" : "bg-[#f1f4f8] text-[#52627a]")}>{state.enrolled ? (en ? "Enabled" : "Activada") : (en ? "Disabled" : "Desactivada")}</span>
              : !error && <span aria-label={en ? "Status" : "Estado"} className="ccr-skeleton-shimmer block h-6 w-24 rounded-full" />}
          </div>
        </div>
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-[#52627a]">{en
        ? "Besides your password, signing in asks for a 6-digit code from an app on your phone. Even if someone learns your password, they cannot get in."
        : "Además de la contraseña, al ingresar se le pide un código de 6 dígitos de una app en su teléfono. Aunque alguien sepa su contraseña, no puede entrar."}</p>
      {!mode && <div className="mt-4 flex min-h-11 items-center">
        {!state ? (error
          ? <button type="button" className={cn(action, "border border-[#d7e1ea] text-[#162543]")} onClick={() => { setError(false); void refresh().catch(() => setError(true)); }}>{en ? "Try again" : "Reintentar"}</button>
          : <span aria-hidden className="ccr-skeleton-shimmer block h-11 w-full rounded-full sm:w-32" />)
          : !state.enrolled ? <button type="button" className={cn(action, "bg-[#009FD9] text-white hover:bg-[#0088bb]")} onClick={() => setMode("enable")}>{en ? "Enable" : "Activar"}</button>
          : !state.isAdmin ? <button type="button" className={cn(action, "border border-[#d7e1ea] text-[#162543] hover:bg-[#f6f9fb]")} onClick={() => setMode("disable")}>{en ? "Disable" : "Desactivar"}</button>
          : <p className="text-[13px] leading-snug text-[#52627a]">{en ? "Administrator accounts always keep it on." : "Las cuentas de administrador la mantienen siempre activada."}</p>}
      </div>}
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{en ? "Could not update security. Try again." : "No se pudo actualizar la seguridad. Inténtelo de nuevo."}</p>}
      {state && mode && <div className="mt-4 border-t border-[#eef2f6] pt-4"><AdminMfa embedded administrator={state.isAdmin} enrolled={mode === "disable"} onCancel={() => setMode(null)} onVerified={async () => {
        if (mode === "disable") {
          if (state.isAdmin) throw new Error("Administrator MFA must remain enabled");
          const auth = createClient().auth;
          const { data, error } = await auth.mfa.listFactors();
          if (error) throw error;
          await recheckMySessions();
          for (const factor of data.totp) {
            const { error } = await auth.mfa.unenroll({ factorId: factor.id });
            if (error) throw error;
          }
          const { error: refreshError } = await auth.refreshSession();
          if (refreshError) throw refreshError;
        }
        await refresh(); setMode(null); router.refresh();
      }} /></div>}
    </div>
  </section>;
}

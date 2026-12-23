"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { AuthenticationLoading } from "@/components/auth/authentication-loading";
import { AdminMfa } from "@/components/admin/admin-mfa";
import { useTranslations } from "next-intl";
import { AlertTriangle, Loader2 } from "lucide-react";
import { SinConexion } from "@/components/ui/sin-conexion";
import { ContrataCRLogo } from "@/components/landing/landing-navbar";
import { useRouter, usePathname } from "@/i18n/navigation";

const CLEARED_KEY = "ccr:session-cleared";
// The 503 of maintenance mode (src/lib/maintenance.ts) carries this header. During the 2026-12-20 promotion the app
// showed «No pudimos verificar la sesión · Revise su conexión» because the check got that 503: now it shows the same
// maintenance message as the site, keeps the session and checks again every minute.
const MAINTENANCE_HEADER = "x-ccr-mantenimiento";
const MAINTENANCE_RECHECK_MS = 60_000;
const CONNECTION_RECHECK_MS = 5_000;
type Failure = "session" | "connection" | "server" | "maintenance";
class CheckFailure extends Error { constructor(readonly kind: Failure) { super(kind); } }
type State = { userId: string | null; authenticated: boolean; isAdmin: boolean; enrolled: boolean; required: boolean };
export function SessionMfaGate({ children, initialState }: { children: ReactNode; initialState: State }) {
  const { user } = useAuth();
  const t = useTranslations("sessionRecovery");
  const router = useRouter();
  const pathname = usePathname();
  const authenticationForm = pathname === "/login" || pathname === "/registro/cliente" || pathname === "/registro/profesional";
  // Login and verified signup start a session here. Keep their public form mounted
  // while checking security, otherwise OTP/success state disappears and the
  // registration guard mistakes it for an existing account (or login loses its
  // redirect). Never show or allow
  // interaction with that form while the session is blocked; protected routes
  // still replace their children completely.
  const content = (blocked: ReactNode = null, pending = false) => authenticationForm ? <>
    <div style={{ display: blocked ? "none" : "contents" }} inert={blocked || pending ? true : undefined} aria-hidden={blocked ? true : undefined} aria-busy={pending || undefined}>{children}</div>
    {blocked}
  </> : blocked ?? children;
  const [state, setState] = useState(initialState);
  useEffect(() => { try { if (initialState.authenticated && !initialState.required && initialState.userId) sessionStorage.setItem(CLEARED_KEY, initialState.userId); } catch { /* ignore */ } }, [initialState]);
  const [error, setError] = useState(false);
  const [failureKind, setFailureKind] = useState<Failure>("session");
  const [checking, setChecking] = useState(false);
  const sequence = useRef({ value: 0 });
  // Launch fix I4: a slow first answer (dev on-demand compile took up to 15 s, over the 8 s abort) or one
  // transient 5xx showed «No pudimos verificar la sesión» until Retry. Two quiet automatic retries first.
  async function check(attempt = 0) {
    const request = ++sequence.current.value;
    setChecking(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch("/api/auth/session-mfa", { cache: "no-store", signal: controller.signal });
      if (response.headers.get(MAINTENANCE_HEADER) === "1") throw new CheckFailure("maintenance");
      if (response.status >= 500) throw new CheckFailure("server");
      if (!response.ok) throw new Error("Security unavailable");
      const next: State = await response.json();
      if (!next.authenticated && user) throw new Error("Session unavailable");
      if (request === sequence.current.value) { setState(next); setError(false); if (error) router.refresh(); }
      try { if (next.authenticated && !next.required && next.userId) sessionStorage.setItem(CLEARED_KEY, next.userId); else sessionStorage.removeItem(CLEARED_KEY); } catch { /* storage off: the loader shows as before */ }
      return next;
    } catch (failure) {
      if (request === sequence.current.value) {
        // Maintenance: no quick retries (it lasts minutes); the session and its stored state stay as they are.
        if (failure instanceof CheckFailure && failure.kind === "maintenance") { setError(true); setFailureKind("maintenance"); }
        else if (attempt < 2 && navigator.onLine) window.setTimeout(() => { if (request === sequence.current.value) void check(attempt + 1).catch(() => {}); }, 1500 * (attempt + 1));
        else { setError(true); setFailureKind(!navigator.onLine || failure instanceof TypeError || controller.signal.aborted ? "connection" : failure instanceof CheckFailure ? failure.kind : "session"); }
      }
      throw failure;
    } finally {
      window.clearTimeout(timeout);
      if (request === sequence.current.value) setChecking(false);
    }
  }
  useEffect(() => {
    if (!user || !error) return;
    const retry = () => { void check().catch(() => {}); };
    const visible = () => { if (document.visibilityState === "visible") retry(); };
    window.addEventListener("online", retry);
    window.addEventListener("focus", retry);
    document.addEventListener("visibilitychange", visible);
    // Maintenance and server trouble clear up on their own: check again every minute while the tab is visible.
    // Without internet it keeps trying on its own, 5 s after each failed try (owner 2026-12-23: no screen with a button).
    const again = failureKind === "connection" && !checking ? window.setTimeout(retry, CONNECTION_RECHECK_MS) : 0;
    const interval = failureKind === "maintenance" || failureKind === "server" ? window.setInterval(() => { if (document.visibilityState === "visible") retry(); }, MAINTENANCE_RECHECK_MS) : 0;
    return () => { window.clearTimeout(again); if (interval) window.clearInterval(interval); window.removeEventListener("online", retry); window.removeEventListener("focus", retry); document.removeEventListener("visibilitychange", visible); };
  }, [error, failureKind, checking, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user) return;
    let active = true;
    const lifecycle = sequence.current;
    const update = () => { if (active) { void check().catch(() => {}); } };
    const { data } = createClient().auth.onAuthStateChange(event => {
      // Defer SDK calls until its auth lock has been released.
      if (event === "SIGNED_IN" || event === "MFA_CHALLENGE_VERIFIED" || event === "USER_UPDATED") window.setTimeout(update, 0);
    });
    if (user.id !== initialState.userId) update();
    return () => { active = false; lifecycle.value++; data.subscription.unsubscribe(); };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // While the session is re-checked, a user this tab already cleared (no MFA pending) keeps the page on screen
  // (owner 2026-12-11: a full-screen logo with a spinner showed up now and then). Only a first check in the tab, or
  // an account that needs MFA, waits behind the loader.
  const yaVerificado = () => { try { return !!user && sessionStorage.getItem(CLEARED_KEY) === user.id; } catch { return false; } };
  // Opening the app with a slow server (more than 3 s to confirm the session) still covered the home page (owner
  // 2026-12-22). Screens anyone can see without an account do not wait; personal ones do. A required MFA replaces both.
  const publicScreen = /^\/(?:$|(?:servicios|profesionales|buscar|restaurantes|tiendas|empleos|promociones|solicitudes)(?:$|\/(?!publicar|mis-)))/.test(pathname);
  const pendingContent = () => authenticationForm ? content(null, true) : publicScreen || yaVerificado() ? content() : <AuthenticationLoading />;
  const withStrip = (view: ReactNode) => <>{view}<SinConexion fallo={error && failureKind === "connection"} /></>;
  if (!user) return withStrip(content());
  // A failed check never covers what was already open, nor a public screen (owner 2026-12-23): it stays, with the strip when it
  // is the connection, and the check goes on by itself. A personal screen not yet cleared waits on the loading screen. Only
  // maintenance, and a server problem on a personal screen, have something to say in full. A required MFA always comes first.
  const needsMfa = state.userId === user.id && state.required;
  if (error && !needsMfa && failureKind !== "maintenance") {
    if (publicScreen || yaVerificado()) return withStrip(content());
    if (failureKind === "connection") return withStrip(pendingContent());
  }
  const failureTitle = failureKind === "maintenance" ? "maintenanceTitle" : failureKind === "server" ? "serverTitle" : "title";
  const failureText = failureKind === "maintenance" ? "maintenanceDescription" : failureKind === "server" ? "serverDescription" : "description";
  if (error && !(needsMfa && failureKind === "connection")) return withStrip(content(<main data-session-recovery={failureKind} className="flex min-h-dvh items-center justify-center bg-white px-6 py-[max(2rem,env(safe-area-inset-top))]">
    <div className="w-full max-w-sm text-center">
      <div className="mb-10 flex justify-center"><ContrataCRLogo /></div>
      {/* 2026-12-21 (Isaac): maintenance shows only the logo, no extra icon; problems keep their icon. */}
      {failureKind === "maintenance" ? null : <AlertTriangle className="mx-auto mb-5 h-8 w-8 text-[#68778d]" aria-hidden />}
      <h1 className="text-xl font-bold text-[#162543]">{t(failureTitle)}</h1>
      <p role="alert" className="mt-3 text-sm leading-6 text-[#68778d]">{t(failureText)}</p>
      <button type="button" disabled={checking} aria-busy={checking} onClick={() => { void check().catch(() => {}); }} className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#009FD9] px-5 font-semibold text-white disabled:opacity-60">
        {checking && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t(checking ? "checking" : "retry")}
      </button>
    </div>
  </main>));
  if (state.userId !== user.id) return withStrip(pendingContent());
  if (state.required) return withStrip(content(<AdminMfa enrolled={state.enrolled} administrator={state.isAdmin} onVerified={async () => { const next = await check(); if (next.required) throw new Error("MFA required"); router.refresh(); }} />));
  if (checking && !state.authenticated) return withStrip(pendingContent());
  return withStrip(content());
}

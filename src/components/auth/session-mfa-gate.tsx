"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { AuthenticationLoading } from "@/components/auth/authentication-loading";
import { AdminMfa } from "@/components/admin/admin-mfa";
import { useTranslations } from "next-intl";
import { Loader2, WifiOff } from "lucide-react";
import { ContrataCRLogo } from "@/components/landing/landing-navbar";
import { useRouter, usePathname } from "@/i18n/navigation";

const CLEARED_KEY = "ccr:session-cleared";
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
  const [offline, setOffline] = useState(false);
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
      if (!response.ok) throw new Error("Security unavailable");
      const next: State = await response.json();
      if (!next.authenticated && user) throw new Error("Session unavailable");
      if (request === sequence.current.value) { setState(next); setError(false); if (error) router.refresh(); }
      try { if (next.authenticated && !next.required && next.userId) sessionStorage.setItem(CLEARED_KEY, next.userId); else sessionStorage.removeItem(CLEARED_KEY); } catch { /* storage off: the loader shows as before */ }
      return next;
    } catch (failure) {
      if (request === sequence.current.value) {
        if (attempt < 2 && navigator.onLine) window.setTimeout(() => { if (request === sequence.current.value) void check(attempt + 1).catch(() => {}); }, 1500 * (attempt + 1));
        else { setError(true); setOffline(!navigator.onLine || failure instanceof TypeError); }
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
    return () => { window.removeEventListener("online", retry); window.removeEventListener("focus", retry); document.removeEventListener("visibilitychange", visible); };
  }, [error, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const pendingContent = () => authenticationForm ? content(null, true) : yaVerificado() ? content() : <AuthenticationLoading />;
  if (!user) return content();
  if (error) return content(<main data-session-recovery className="flex min-h-dvh items-center justify-center bg-white px-6 py-[max(2rem,env(safe-area-inset-top))]">
    <div className="w-full max-w-sm text-center">
      <div className="mb-10 flex justify-center"><ContrataCRLogo /></div>
      <WifiOff className="mx-auto mb-5 h-8 w-8 text-[#68778d]" aria-hidden />
      <h1 className="text-xl font-bold text-[#162543]">{t(offline ? "connectionTitle" : "title")}</h1>
      <p role="alert" className="mt-3 text-sm leading-6 text-[#68778d]">{t("description")}</p>
      <button type="button" disabled={checking} aria-busy={checking} onClick={() => { void check().catch(() => {}); }} className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#009FD9] px-5 font-semibold text-white disabled:opacity-60">
        {checking && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t(checking ? "checking" : "retry")}
      </button>
    </div>
  </main>);
  if (state.userId !== user.id) return pendingContent();
  if (state.required) return content(<AdminMfa enrolled={state.enrolled} administrator={state.isAdmin} onVerified={async () => { const next = await check(); if (next.required) throw new Error("MFA required"); router.refresh(); }} />);
  if (checking && !state.authenticated) return pendingContent();
  return content();
}

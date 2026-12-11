"use client";

import { withBar } from "@/components/layout/tap-feedback";
import { rememberSignIn, readLastSignIn } from "@/lib/auth/last-sign-in";
import { useTranslations, useLocale } from "next-intl";
import { rutaConIdioma } from "@/lib/prefijo-de-idioma";
import { Link } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { CabeceraDeEntrada, MotivoDeEntrada, useFlujoDeEntrada } from "@/components/auth/cabecera-de-entrada";
import { rutaInternaSegura } from "@/lib/navigation/ruta-interna";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { createClient, hasSupabaseBrowserConfig } from "@/lib/supabase/client";
import { FooterSoloWeb } from "@/components/landing/footer-solo-web";
import { detectSocialOnly, providerLabel } from "@/lib/auth-method";
import { isNativeAppRuntime } from "@/hooks/use-native-app";
import { nativeSocialSignIn } from "@/lib/auth/native-social-login";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { OtpVerification } from "@/components/auth/otp-verification";
import { AuthenticationLoading } from "@/components/auth/authentication-loading";
import type { User } from "@supabase/supabase-js";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import { PRO_DEMO_UI_ENABLED } from "@/lib/pro/enabled-client";
import { isProOnlyPath } from "@/lib/pro/enabled";
import { ProDemoEntry } from "@/components/pro/pro-demo-entry";

// Public Pro demo (test only, src/lib/pro/demo.ts): a signed-out visitor sent here from a Pro tool also gets the demo entry.
function esDestinoPro(raw: string | null): boolean {
  if (!PRO_DEMO_UI_ENABLED || !raw) return false;
  const [path, query = ""] = raw.replace(/^\/en(?=\/|$)/, "").split("?");
  if (isProOnlyPath(path || "/")) return true;
  return path === "/dashboard/profesional" && /(?:^|&)tab=(?:pro|tools)/.test(query);
}

type FormData = { email: string; password: string };

// After a CLIENT-side sign-in the @supabase/ssr browser client writes the session
// COOKIE, but a hard navigation can race that write — the server proxy would then
// see no session and bounce the user back to /login (manual login "doesn't reach the
// panel", while OAuth does because its callback sets the cookie server-side). Wait
// (briefly) for the auth cookie to be present before navigating. Resolves instantly
// once it's set; bounded so it never hangs.
async function waitForAuthCookie(maxMs = 2000): Promise<void> {
  const has = () =>
    typeof document !== "undefined" &&
    document.cookie.split(";").some((c) => {
      const n = c.trim();
      return n.startsWith("sb-") && n.includes("-auth-token");
    });
  const start = Date.now();
  while (!has() && Date.now() - start < maxMs) {
    await new Promise((r) => setTimeout(r, 40));
  }
}

// A post-login `?redirect=` is honored only for authenticated-area deep links, the
// mobile direct-message inbox, plus the explicit guest-review continuation marker.
// Generic public redirects still return null so the navbar "Ingresar" flow keeps
// landing in the role-aware panel.
function meaningfulRedirect(raw: string | null): string | null {
  if (!raw) return null;
  if (raw === "projects") return "projects";
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  const path = raw.replace(/^\/(?:es|en)(?=\/|$)/, "") || "/";
  if (path.startsWith("/dashboard")) return raw;
  const [pathname, query = ""] = path.split(/[?#]/, 2);
  // La campana del menú de abajo sin sesión pide entrar y debe VOLVER a
  // Notificaciones; antes caía en el panel.
  if (pathname === "/mensajes" || pathname === "/notificaciones" || pathname === "/continuar-perfil") return raw;
  // Acciones que EXIGEN cuenta: quien llegó a publicar un empleo, una oferta o
  // una solicitud —o a reservar una cita— tiene que volver ahí después de
  // entrar. Antes se le devolvía al panel y perdía lo que iba a hacer.
  if (
    pathname === "/empleos/publicar"
    || pathname === "/promociones/publicar"
    || pathname === "/publicar-solicitud"
    || pathname === "/cotizar"
  ) return raw;
  const params = new URLSearchParams(query);
  // «¿Ya tiene cuenta? Iniciar sesión» desde la caja de reseña: vuelve a las reseñas de esa ficha.
  if (raw.endsWith("#resenas") && /^\/(profesionales|negocios)\/[a-z0-9][a-z0-9-]*$/.test(pathname)) return raw;
  if (pathname.startsWith("/profesionales/") && params.get("pendingReview") === "1") return raw;
  // Appointment drafts return through the existing professional route.
  if (/^\/profesionales\/[a-z0-9][a-z0-9-]*$/.test(pathname) && params.get("pendingAppointment") === "1") return raw;
  // Quien quiso escribirle al cliente de un proyecto vuelve a ese proyecto.
  if (/^\/solicitudes\/[^/]+$/.test(pathname)) return raw;
  // Reclamar un negocio: entra una sola vez y vuelve directo al paso de verificación de ese negocio.
  if (/^\/negocios\/[a-z0-9][a-z0-9-]*\/reclamar$/.test(pathname)) return raw;
  return null;
}

function withPostLoginActivity(path: string): string {
  const normalized = path.replace(/^\/(?:es|en)(?=\/|$)/, "") || "/";
  if (!normalized.startsWith("/dashboard")) return path;

  const [pathAndQuery, hash = ""] = path.split("#");
  const [pathname, query = ""] = pathAndQuery.split("?");
  const params = new URLSearchParams(query);
  params.set("postLogin", "1");
  const qs = params.toString();
  return `${pathname}${qs ? `?${qs}` : ""}${hash ? `#${hash}` : ""}`;
}

const POST_LOGIN_PROMPT_KEY = "contratacr:post-login-prompt";

function authUnavailableMessage(locale: string) {
  return locale === "en"
    ? "Login is not available in this local preview because Supabase environment variables are missing."
    : "El inicio de sesión no está disponible en este localhost porque faltan las variables de Supabase.";
}

function setPostLoginPrompt(userId = "") {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      POST_LOGIN_PROMPT_KEY,
      JSON.stringify({ ts: Date.now(), userId }),
    );
  } catch {
    /* ignore */
  }
}

async function reactivateSignedInAccount(): Promise<"ok" | "deletion-pending"> {
  try {
    const response = await fetch("/api/account/disable", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reactivate" }),
      signal: AbortSignal.timeout(4_000),
    });
    if (response.status === 409) return "deletion-pending";
    if (!response.ok) {
      console.warn("[account-reactivation] Could not reactivate the signed-in account");
    }
  } catch {
    // Keep login available. The account screen still provides a manual recovery
    // action if this best-effort request is interrupted.
  }
  return "ok";
}

export default function LoginPage() {
  const t = useTranslations("auth.login");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const ta = useTranslations("auth.appleAccount");
  const connectingApple = searchParams.get("redirect") === "/dashboard/profesional?tab=cuenta&connect=apple";
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  // Session created, handing off to /auth/callback: cover the form so the person
  // never sees the login screen again between Google's window and their panel.
  const [leaving, setLeaving] = useState(false);
  const [otpEmail, setOtpEmail] = useState<string | null>(null);
  // When a manual login fails because the email is a Google-only account, highlight
  // the provider button and show a specific message.
  const [socialHint, setSocialHint] = useState<"google" | "apple" | null>(null);
  const registerRedirect = searchParams.get("redirect");
  // Directory on (owner 2026-11-27): reached from a gated section, sign-in is an interruption (cabecera-de-entrada.tsx)
  // and, once signed in, the person lands on what they were opening — any safe in-app address, by `replace` so Back
  // does not return to this screen. Directory off (production): the panel / meaningful targets, as always.
  const { directoryOn, enFlujo } = useFlujoDeEntrada();
  const destinoTrasEntrar = (raw: string | null) => meaningfulRedirect(raw) ?? (directoryOn ? rutaInternaSegura(raw) : null);
  const forgotHref = enFlujo && registerRedirect ? `/olvide-contrasena?redirect=${encodeURIComponent(registerRedirect)}` : "/olvide-contrasena";
  const registerHref = registerRedirect ? `/registro?redirect=${encodeURIComponent(registerRedirect)}` : "/registro";

  // Built inside the component so the validation messages are localized.
  const schema = useMemo(
    () =>
      z.object({
        email: z.string().email(t("emailInvalid")),
        password: z.string().min(1, t("passwordRequired")),
      }),
    [t]
  );

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  // Show safe, actionable OAuth errors without exposing provider details.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get("autherror") === "oauth_expired") {
        setError(t("oauthExpired"));
      } else if (params.get("autherror") === "oauth_failed") {
        setError(t("oauthFailed"));
      }
      if (params.get("autherror") === "account_deletion_pending") {
        setError(t("accountDeletionPending"));
      }
      if (params.get("emailChanged") === "1") {
        setSuccessNotice(t("emailChangedLogin"));
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [t, locale]);

  async function finishPasswordLogin(supabase: ReturnType<typeof createClient>, signedInUser?: User | null) {
    const redirect = destinoTrasEntrar(new URLSearchParams(window.location.search).get("redirect"));
    await waitForAuthCookie();

    let resolvedUser = signedInUser ?? null;
    if (!resolvedUser) {
      try {
        const { data } = await withPromiseTimeout(supabase.auth.getUser(), 5_000, "post-login-user-timeout");
        resolvedUser = data.user ?? null;
      } catch {
        // The successful sign-in already wrote the session. Navigation must not
        // remain blocked just because this optional confirmation timed out.
      }
    }
    if (resolvedUser) {
      const reactivation = await reactivateSignedInAccount();
      if (reactivation === "deletion-pending") {
        await supabase.auth.signOut();
        setError(t("accountDeletionPending"));
        setSubmitting(false);
        return;
      }
    }
    setPostLoginPrompt(resolvedUser?.id);
    // Entrar lleva al panel, siempre. Antes, una cuenta con el registro
    // profesional a medias caía en el formulario en cada inicio de sesión y no
    // había forma de llegar a su propio panel sin terminarlo.
    if (redirect && redirect !== "projects") {
      const dest = /^\/(es|en)(\/|$)/.test(redirect) ? redirect : rutaConIdioma(locale, redirect);
      if (directoryOn) window.location.replace(withBar(withPostLoginActivity(dest)));
      else window.location.assign(withBar(withPostLoginActivity(dest)));
      return;
    }

    const desde = searchParams.get("desde");
    const dest =
      redirect === "projects"
        // Viene de «Publicar proyecto»: entra directo al formulario, no a la
        // lista, y conserva de dónde venía para la flecha de atrás.
        ? `/dashboard/profesional?tab=sent_projects&openPublish=1${desde === "proyectos" ? "&returnTo=/solicitudes" : ""}`
        : "/dashboard/profesional";
    window.location.assign(withBar(withPostLoginActivity(rutaConIdioma(locale, dest))));
  }

  async function onSubmit(data: FormData) {
    setSubmitting(true);
    setError(null);
    setSocialHint(null);
    setOtpEmail(null);
    if (!hasSupabaseBrowserConfig()) {
      setSubmitting(false);
      setError(authUnavailableMessage(locale));
      return;
    }
    const supabase = createClient();
    let authResult;
    try {
      authResult = await withPromiseTimeout(supabase.auth.signInWithPassword({
        email: data.email,
        password: data.password,
      }), 15_000, "password-login-timeout");
    } catch {
      setSubmitting(false);
      setError(t("loginError"));
      return;
    }
    const { data: authData, error: authError } = authResult;
    if (authError) {
      setSubmitting(false);
      const code = (authError as { code?: string }).code ?? "";
      const message = authError.message.toLowerCase();
      if (code === "email_not_confirmed" || message.includes("email not confirmed") || message.includes("not confirmed")) {
        setOtpEmail(data.email);
        return;
      }
      // The email may belong to an account created with a social provider (no password
      // in our app). Detect that and guide the user to that EXACT method, instead of
      // a dead-end "wrong password". Falls back to the generic message otherwise.
      const provider = await detectSocialOnly(data.email);
      if (provider) {
        if (provider === "facebook") {
          setError(t("facebookUnavailable"));
          return;
        }
        setSocialHint(provider === "apple" ? "apple" : "google");
        setError(t("socialOnly", { provider: providerLabel(provider) }));
        return;
      }
      setError(t("loginError"));
      return;
    }
    rememberSignIn("email");
    await finishPasswordLogin(supabase, authData.user);
    // Keep the button busy during the hard navigation so a second login cannot
    // start while the destination request is being resolved.
  }

  // Carry the post-login destination through the OAuth round-trip via the callback's
  // `next` param. `?redirect=` may be a full in-app PATH (a support email's ticket
  // deep-link, preserved by the proxy) → pass it as an ENCODED `next` so the callback
  // URL stays well-formed (the unencoded query was what broke the OAuth code exchange
  // = auth=error); or the "projects" alias, which the callback role-resolves.
  function oauthCallbackUrl(provider: "google" | "apple" = "google") {
    // Same gate as manual login: carry only a MEANINGFUL target through OAuth (a
    // /dashboard deep-link or "projects"); a generic/public redirect → no `next`, so
    // the callback role-resolves to the right panel instead of bouncing to the page
    // the user came from (e.g. home). The `next` stays URL-ENCODED (an unencoded query
    // previously broke the code exchange = auth=error).
    const next = destinoTrasEntrar(new URLSearchParams(window.location.search).get("redirect")) ?? "";
    return window.location.origin + `/auth/callback?flow=oauth&provider=${provider}&locale=${locale}` + (next ? `&next=${encodeURIComponent(next)}` : "");
  }

  const [appleLoading, setAppleLoading] = useState(false);

  async function handleSocial(provider: "google" | "apple") {
    if (provider === "google") setGoogleLoading(true);
    else setAppleLoading(true);
    setError(null);
    if (!hasSupabaseBrowserConfig()) {
      setError(authUnavailableMessage(locale));
      if (provider === "google") setGoogleLoading(false);
      else setAppleLoading(false);
      return;
    }
    const supabase = createClient();
    // Inside the app the platform sheet signs the user in without leaving
    // ContrataCR; the callback only has to resolve where they land.
    if (isNativeAppRuntime()) {
      // The native sheet covers the page; the moment it closes we are either
      // handing off or back here. Cover the form now so the hand-off never
      // shows the login screen again; uncover only if the person cancelled.
      setLeaving(true);
      try {
        const outcome = await nativeSocialSignIn(provider, supabase);
        if (outcome === "signed-in") {
          // Same-origin path, never the absolute callback URL: the server origin
          // can differ from the one the WebView loaded (0.0.0.0 vs localhost),
          // and an absolute URL would push the user out of the app mid-login.
          rememberSignIn(provider);
          await waitForAuthCookie();
          const callback = oauthCallbackUrl(provider).replace("flow=oauth", "flow=native");
          window.location.assign(callback.slice(callback.indexOf("/auth/callback")));
          return;
        }
        setLeaving(false);
        if (outcome === "cancelled") {
          if (provider === "google") setGoogleLoading(false);
          else setAppleLoading(false);
          return;
        }
        // A native provider must never continue into browser OAuth.
        throw new Error("native-social-unavailable");
      } catch (error) {
        setLeaving(false);
        setError((error as Error)?.message === "native-apple-update-required"
          ? t("nativeAppleUpdateRequired")
          : t("nativeSocialError", { provider: provider === "google" ? "Google" : "Apple" }));
        if (provider === "google") setGoogleLoading(false);
        else setAppleLoading(false);
        return;
      }
    }
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: oauthCallbackUrl(provider) },
    });
    if (oauthError) {
      const message = oauthError.message.toLowerCase();
      const providerUnavailable =
        message.includes("provider is not enabled") ||
        message.includes("unsupported provider") ||
        message.includes("validation_failed");
      setError(
        provider === "apple" && providerUnavailable
          ? locale === "en"
            ? "Sign in with Apple is temporarily unavailable. Please use Google or your email while we finish configuring it."
            : "Iniciar sesión con Apple no está disponible temporalmente. Use Google o su correo mientras terminamos de configurarlo."
          : oauthError.message
      );
    }
    if (provider === "google") setGoogleLoading(false);
    else setAppleLoading(false);
  }

  async function handleGoogle() { await handleSocial("google"); }

  // Web: Google Identity Services signed the person in on this page and handed
  // us an ID token; Supabase verifies it directly, and /auth/callback resolves
  // the destination from the session exactly as it does for the native sheet.
  // No hop through <project>.supabase.co, so Google's screen names our domain.
  // Cover the form the moment the Google button is pressed — BEFORE Google's
  // window opens. iOS restores a frozen snapshot of the page when the person
  // comes back, and that snapshot must already be the loading mark, not the
  // login form. The cover is visual only (pointer events pass through) and never
  // sticks: if Google's window does not open within 1.5s it lifts at once; if the
  // person comes back without choosing an account it lifts 2.5s after the return
  // (a credential arrives well within that); touching the page lifts it too.
  const googleCredentialSeen = useRef(false);
  // The "touch the page to lift" listener of the current press; retired on
  // return or on the next press so a stale one never lifts a fresh cover.
  const googleTapLift = useRef<(() => void) | null>(null);
  function retireGoogleTapLift() {
    if (googleTapLift.current) document.removeEventListener("pointerdown", googleTapLift.current);
    googleTapLift.current = null;
  }
  function handleGoogleOpen() {
    googleCredentialSeen.current = false;
    retireGoogleTapLift();
    setLeaving(true);
    const lift = () => {
      if (googleTapLift.current === lift) googleTapLift.current = null;
      if (!googleCredentialSeen.current) setLeaving(false);
    };
    googleTapLift.current = lift;
    window.setTimeout(() => {
      if (googleTapLift.current === lift) document.addEventListener("pointerdown", lift, { once: true });
    }, 400);
  }
  function handleGoogleLeave() {
    // Google's window is up; nothing to do — the cover is already in place.
  }
  function handleGoogleReturn(opened: boolean) {
    const lift = () => {
      retireGoogleTapLift();
      if (!googleCredentialSeen.current) setLeaving(false);
    };
    if (!opened) { lift(); return; }
    window.setTimeout(lift, 2500);
  }

  async function handleGoogleCredential(idToken: string, nonce: string) {
    googleCredentialSeen.current = true;
    retireGoogleTapLift();
    // Google's window has just closed: cover the form right now, not after the
    // token exchange — the person must never see the login screen again.
    setLeaving(true);
    setGoogleLoading(true);
    setError(null);
    const supabase = createClient();
    const { error: tokenError } = await supabase.auth.signInWithIdToken({ provider: "google", token: idToken, nonce });
    if (tokenError) {
      setLeaving(false);
      setError(tokenError.message);
      setGoogleLoading(false);
      return;
    }
    rememberSignIn("google");
    await waitForAuthCookie();
    const callback = oauthCallbackUrl().replace("flow=oauth", "flow=native");
    window.location.assign(callback.slice(callback.indexOf("/auth/callback")));
  }

  // Google keeps its native sheet in the app and its browser button on the web.
  const runtime = useSyncExternalStore(
    () => () => {},
    () => (isNativeAppRuntime() ? "native" : "browser"),
    () => "unknown" as const,
  );
  const browserRuntime = runtime === "browser";
  // Read only this device's successful-login cookie after hydration.
  const lastSignIn = useSyncExternalStore(
    () => () => {},
    readLastSignIn,
    () => null,
  );
  function lastUsed(method: "email" | "google" | "apple") {
    if (lastSignIn !== method) return null;
    return <span data-last-used={method} className="pointer-events-none absolute -top-2 -right-2 z-10 rounded-full bg-[#edf8fb] px-2 py-0.5 text-[10px] font-medium leading-3 text-[#087b9b]">{locale === "en" ? "Last used" : "Último usado"}</span>;
  }
  async function handleApple() { await handleSocial("apple"); }

  if (otpEmail) {
    return (
      <div className="ccr-account-page ccr-paso-codigo min-h-dvh flex flex-col bg-white">
        <CabeceraDeEntrada title={t("verifyEmailHeader")} onBack={() => setOtpEmail(null)} />
        <main className="flex-1 ccr-centrado-seguro py-12 px-4">
          <div className="w-full max-w-sm">
            <div className="rounded-3xl border border-[#e5e7eb] bg-white p-6 sm:p-8 shadow-[0_18px_44px_-28px_rgba(15,23,42,0.45)]">
                            <OtpVerification
                email={otpEmail}
                autoResendOnMount
                onVerified={async () => {
                  if (!hasSupabaseBrowserConfig()) {
                    setError(authUnavailableMessage(locale));
                    return;
                  }
                  await finishPasswordLogin(createClient());
                }}
              />
            </div>
          </div>
        </main>
        <FooterSoloWeb soloEscritorio />
      </div>
    );
  }

  return (
    <div className="ccr-account-page min-h-dvh flex flex-col bg-white">
      {/* Visual only: the press that opens Google's window must still reach its
          iframe underneath, so the cover never intercepts pointer events. */}
      {leaving && <div className="contents pointer-events-none"><AuthenticationLoading /></div>}

      <CabeceraDeEntrada title={t("headerTitle")} inicio />
      <main className="flex-1 ccr-centrado-seguro py-12 px-4">
        <div className="w-full max-w-md">
          {/* Same card container as the client ("Crear cuenta de cliente") and
              professional registrations — clean white card, hairline border, soft
              shadow, p-8 — so the whole auth flow (login + both signups) is consistent. */}
          <div className="rounded-3xl border border-[#e5e7eb] bg-white p-8 shadow-[0_18px_44px_-28px_rgba(15,23,42,0.45)]">
          {/* Un solo encabezado: "Ingresa a tu cuenta" decía lo mismo que
              "Ingresa a tu cuenta" justo debajo. */}
          <MotivoDeEntrada />
          <div className="text-center mb-8">
            <h1 className="text-2xl font-bold text-[#162543]">{t("title")}</h1>
          </div>
          {esDestinoPro(registerRedirect) ? <ProDemoEntry en={locale === "en"} /> : null}

          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-100 rounded-xl text-sm text-red-600 mb-4">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {successNotice && (
            <div className="flex items-start gap-3 p-3.5 bg-[#f0f9ff] border border-[#bae6fd] rounded-xl text-sm text-[#075985] mb-4">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#009FD9]" />
              <div>
                <p className="font-semibold text-[#0f172a]">{t("emailChangedTitle")}</p>
                <p>{successNotice}</p>
              </div>
            </div>
          )}

          <form method="post" onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
            <Input
              label={t("email")}
              type="email"
              disabled={runtime === "unknown"}
              // Con estos dos el llavero de iPhone/Android ofrece rellenar y
              // guardar la cuenta (en la app, además, con webcredentials).
              autoComplete="username"
              placeholder={t("emailPlaceholder")}
              error={errors.email?.message}
              {...register("email")}
            />
            <div>
              <Input
                label={t("password")}
                type="password"
                disabled={runtime === "unknown"}
                autoComplete="current-password"
                // Sin «••••••••»: parecía una contraseña ya escrita.
                placeholder={t("passwordPlaceholder")}
                error={errors.password?.message}
                {...register("password")}
              />
              <div className="flex justify-end mt-1">
                <Link href={forgotHref} className="text-xs text-[#009FD9] hover:underline">
                  {t("forgotPassword")}
                </Link>
              </div>
            </div>
            <div className="relative mt-2 rounded-xl">
            {lastUsed("email")}
            <Button type="submit" size="lg" loading={submitting} disabled={submitting || runtime === "unknown"} className="w-full">
              {/* Solo «Ingresar», centrado y sin flecha, como el resto de los
                  botones del app y las apps grandes: la flecha sugería «ir a
                  otra pantalla» y no «entrar» (9-oct-2026). */}
              {submitting ? t("submitting") : t("submit")}
            </Button>
            </div>
          </form>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#e5e7eb]" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-white px-4 text-xs text-[#68778d]">{t("or")}</span>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {connectingApple && <p role="status" className="rounded-xl bg-[#eff9fd] p-3 text-sm text-[#374151]">{ta("loginHelp")}</p>}
            {!connectingApple && <div className="relative rounded-xl">
            {lastUsed("apple")}
            <button
              type="button"
              onClick={() => { void handleApple(); }}
              disabled={runtime === "unknown" || appleLoading || googleLoading}
              className={`w-full flex items-center justify-center gap-3 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${socialHint === "apple" ? "border-[#009FD9] bg-black text-white ring-2 ring-[#009FD9]/30" : "border-black bg-black text-white hover:bg-[#202020]"}`}
            >
              <svg aria-hidden="true" className="h-5 w-5 fill-current" viewBox="0 0 24 24"><path d="M17.05 12.54c-.03-3.01 2.46-4.48 2.57-4.55a5.5 5.5 0 0 0-4.33-2.34c-1.82-.19-3.58 1.09-4.5 1.09-.94 0-2.36-1.07-3.9-1.04A5.73 5.73 0 0 0 2.08 8.6c-2.09 3.62-.53 8.95 1.47 11.88 1 1.43 2.17 3.03 3.71 2.97 1.51-.06 2.08-.95 3.91-.95 1.81 0 2.35.95 3.92.91 1.62-.02 2.64-1.44 3.6-2.88a11.78 11.78 0 0 0 1.65-3.36 5.2 5.2 0 0 1-3.29-4.63ZM14.1 3.72A5.28 5.28 0 0 0 15.3 0a5.35 5.35 0 0 0-3.46 1.77 5.02 5.02 0 0 0-1.23 3.58 4.4 4.4 0 0 0 3.49-1.63Z" /></svg>
              {appleLoading ? t("redirecting") : t("continueApple")}
            </button></div>}
            {/* Google */}
            <div className="relative rounded-xl">
            {lastUsed("google")}
            {browserRuntime ? (
              <GoogleSignInButton
                locale={locale}
                disabled={googleLoading || appleLoading}
                onCredential={handleGoogleCredential}
                onReturn={handleGoogleReturn}
                onOpen={handleGoogleOpen}
                onLeave={handleGoogleLeave}
                fallback={
                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={googleLoading || appleLoading}
                  className={`w-full flex items-center justify-center gap-3 px-4 py-2.5 bg-white border rounded-xl text-sm font-medium text-[#374151] hover:bg-[#f9fafb] transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${socialHint === "google" ? "border-[#009FD9] ring-2 ring-[#009FD9]/30" : "border-[#e5e7eb]"}`}
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                  </svg>
                  {googleLoading ? t("redirecting") : t("continueGoogle")}
                </button>
                }
              />
            ) : (
                // Hasta hidratar, el servidor pinta esta rama («unknown»): sin
                // el disabled, un toque antes de hidratar no hacía nada.
                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={runtime === "unknown" || googleLoading || appleLoading}
                  className={`w-full flex items-center justify-center gap-3 px-4 py-2.5 bg-white border rounded-xl text-sm font-medium text-[#374151] hover:bg-[#f9fafb] transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${socialHint === "google" ? "border-[#009FD9] ring-2 ring-[#009FD9]/30" : "border-[#e5e7eb]"}`}
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                  </svg>
                  {googleLoading ? t("redirecting") : t("continueGoogle")}
                </button>
            )}
            </div>
          </div>

          {/* Links inform returning users; signing in is not a fresh legal acceptance. */}
          <p className="mt-4 text-center text-xs leading-relaxed text-[#8a9aab]">
            {locale === "en" ? "Consult our " : "Consulte nuestros "}
            <Link href="/terminos" className="font-semibold text-[#009FD9]">{locale === "en" ? "Terms" : "Términos"}</Link>
            {locale === "en" ? " and the " : " y la "}
            <Link href="/privacidad" className="font-semibold text-[#009FD9]">{locale === "en" ? "Privacy Policy" : "Política de Privacidad"}</Link>
            {locale === "en" ? " of ContrataCR." : " de ContrataCR."}
          </p>

          <p className="text-center text-sm text-[#6b7280] mt-6">
            {t("noAccount")}{" "}
            <Link href={registerHref} className="text-[#009FD9] font-medium hover:underline">
              {t("signUp")}
            </Link>
          </p>
          </div>
        </div>
      </main>
      <FooterSoloWeb soloEscritorio />
    </div>
  );
}

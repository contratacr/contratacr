import { refreshAreas } from "@/lib/data-d1";
import { invalidateProfessionalCache } from "@/lib/cache/professional-revision";
import { pendingRegistrationPath, registrationComplete } from "@/lib/auth/registration-state";
import { androidOAuthReturnResponse } from "@/lib/auth/android-oauth-return";
import { LAST_SIGN_IN_COOKIE, signInMethod } from "@/lib/auth/last-sign-in";
import { NextRequest, NextResponse } from "next/server";
import { claimGuestTicketsByEmail } from "@/lib/support/claim-guest-tickets";
import { rutaInternaSegura } from "@/lib/navigation/ruta-interna";
import { createServerClient } from "@supabase/ssr";
import { accountsFetch } from "@/lib/cuentas/puerta";
import type { EmailOtpType, SupabaseClient, User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { askSupabaseAbout } from "@/lib/session/session-copy";
import { createAdminClient } from "@/lib/supabase/admin";
import { isLocalRequest, isProductionSupabaseTarget } from "@/lib/security/write-guard";
import { isUnsafeProductionSupabaseRuntime } from "@/lib/security/supabase-target";
import { resolveAuthCallbackLocale } from "@/lib/auth/callback-locale";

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

async function reactivateAccount(userId: string): Promise<"ok" | "deletion-pending"> {
  try {
    const admin = createAdminClient();
    const { data: deletion } = await admin
      .from("account_deletion_requests")
      .select("id")
      .eq("user_id", userId)
      .in("status", ["pending", "processing", "failed"])
      .maybeSingle();
    if (deletion) return "deletion-pending";

    const { data: reopened, error } = await admin
      .from("profiles")
      .update({ is_disabled: false, disabled_reason: null, disabled_at: null })
      .eq("id", userId)
      .eq("is_disabled", true)
      .select("id");

    if (error) {
      console.error("[account-reactivation] OAuth callback update failed", {
        userId,
        code: error.code,
      });
    }
    // Its profile and what it published are back now, not with the next minute.
    if (reopened?.length) {
      await refreshAreas("propia", "tableros");
      await invalidateProfessionalCache().catch(() => undefined);
    }
  } catch (error) {
    console.error("[account-reactivation] OAuth callback failed", { userId, error });
  }
  return "ok";
}

/** `session`: what this browser had when it came back from a provider (src/lib/cuentas/puerta.ts). */
async function serverSupabase(session?: () => string | null) {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: accountsFetch(undefined, session) },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        },
      },
    }
  );
}

type SignedInContext = { origin: string; callbackLocale: string; safeNext: string | null; next: string | null; flow: string | null; provider?: string | null };

// Everything that happens once Supabase has a user: shared by the PKCE code
// exchange (web OAuth, password reset) and the native app's id-token sign-in.
async function finishSignedIn(
  user: User,
  supabase: SupabaseClient,
  ctx: SignedInContext,
): Promise<NextResponse> {
  if (await reactivateAccount(user.id) === "deletion-pending") {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${ctx.origin}/${ctx.callbackLocale}/login?autherror=account_deletion_pending`);
  }

  const method = signInMethod(ctx.provider) ?? signInMethod(user.app_metadata?.provider) ?? "email";
  function authenticatedRedirect(url: string) {
    const response = NextResponse.redirect(url);
    if (ctx.flow !== "link") response.cookies.set(LAST_SIGN_IN_COOKIE, method, { path: "/", maxAge: 7776000, sameSite: "lax", secure: ctx.origin.startsWith("https:") });
    return response;
  }

  // Guest→account linking: attach prior GUEST tickets with this (now
  // verified) email to the account so the history continues in-app.
  if (user.email && user.email_confirmed_at) {
    try {
      const admin = createAdminClient();
      await claimGuestTicketsByEmail(admin, user.id, user.email);
    } catch { /* best-effort */ }
  }

  // Explicit next PATH (e.g. password reset → /es/reset-password, or a support
  // email's ticket deep-link /es/dashboard/…?tab=soporte&ticket=…). `next` was
  // URL-encoded by the login page, so `searchParams.get` returns it decoded and
  // whole. Only INTERNAL paths (single leading "/", never "//") to avoid an
  // open-redirect. The "projects" alias is NOT a path — it falls through to the
  // role-aware resolution below.
  if (ctx.safeNext) {
    return authenticatedRedirect(`${ctx.origin}${withPostLoginActivity(ctx.safeNext)}`);
  }

  // ── Onboarding decision ──
  // CANONICAL signal = `user_metadata.onboarding_completed` (same as the proxy +
  // the onboarding page). DO NOT select `profiles.onboarding_completed`/`cedula`
  // here: migration 047 COLUMN-restricts them from the authenticated role, so the
  // select ERRORS → null → EVERY existing OAuth user was wrongly sent to
  // /onboarding (then bounced to the panel = the onboarding "flash"). For accounts
  // whose metadata predates the flag, fall back to the SECURITY DEFINER RPC
  // (`get_my_profile`) which returns the full row regardless of column grants.
  let onboardingDone = user.user_metadata?.onboarding_completed === true;
  {
    const { data: prof } = await supabase.rpc("get_my_profile");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p = prof as any;
    onboardingDone = registrationComplete(user.user_metadata, p?.onboarding_completed);
  }

  if (!onboardingDone) {
    // Genuinely new OAuth user, no role chosen yet → onboarding. A short-lived
    // cookie tells that page so (a query string can be dropped on the way), and it
    // skips its own "is this an existing account?" round trip.
    const toOnboarding = authenticatedRedirect(`${ctx.origin}/${ctx.callbackLocale}${pendingRegistrationPath(user.user_metadata)}`);
    toOnboarding.cookies.set("ccr_onboarding_new", "1", { path: "/", maxAge: 120, sameSite: "lax" });
    return toOnboarding;
  }

  // Haber empezado el registro profesional NO desvía a nadie al entrar. El
  // registro por Google vuelve a su formulario por `next` (lo pone el propio
  // botón), que es el camino legítimo; fuera de eso, quien lo empezó y se
  // arrepintió entra a su panel como cualquiera y ahí decide si lo retoma.
  // The "Publicar proyecto" CTA carries ?next=projects → land on "Solicitudes
  // publicadas" after authenticating. Everyone lands on the ONE unified panel; it
  // opens in the right mode itself.
  // "sent_projects" is a use-mode tab, so it works for any account.
  const wantProjects = ctx.next === "projects";
  const destPath = wantProjects
    ? `/${ctx.callbackLocale}/dashboard/profesional?tab=sent_projects`
    : `/${ctx.callbackLocale}/dashboard/profesional`;

  // Cédula is NOT required up-front for clients — it is requested later, at
  // the moment they book/request a service (see the booking flow). So we no
  // longer force clients to a profile-completion screen here. Professionals
  // provide their cédula during professional registration.
  return authenticatedRedirect(`${ctx.origin}${withPostLoginActivity(destPath)}`);
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  if (searchParams.get("flow") === "android-apple") return androidOAuthReturnResponse(searchParams);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const next = searchParams.get("next");
  const safeNext = rutaInternaSegura(next);
  const callbackLocale = resolveAuthCallbackLocale(searchParams.get("locale"), safeNext);

  // Native app: Apple/Google already signed in through signInWithIdToken, so
  // there is no code to exchange — resolve the destination from the session.
  if (!code && !tokenHash && searchParams.get("flow") === "native") {
    const supabase = await serverSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.redirect(`${origin}/${callbackLocale}/login?autherror=native`);
    return finishSignedIn(user, supabase, { origin, callbackLocale, safeNext, next, flow: "native", provider: searchParams.get("provider") });
  }

  if (code || tokenHash) {
    if (isUnsafeProductionSupabaseRuntime() || (isLocalRequest(request) && isProductionSupabaseTarget())) {
      return NextResponse.redirect(`${origin}/${callbackLocale}?auth=unsafe_prod_env_blocked`);
    }

    let had: string | null = null;
    const supabase = await serverSupabase(() => had);

    // Finalize the session. OAuth + password reset arrive with a PKCE `code`
    // (exchangeCodeForSession). Email-link OTP flows — notably EMAIL CHANGE
    // (change-email.html links to /auth/callback?token_hash=…&type=email_change) —
    // MUST be finalized with verifyOtp, or the change is NEVER applied and the user
    // lands on the error page (= the main page). The token_hash flow needs NO PKCE
    // code_verifier (so it works from any browser/device) and NO redirect_to allowlist.
    const hadSessionBeforeVerification = !!(await supabase.auth.getUser()).data.user;
    if (code && hadSessionBeforeVerification) had = (await supabase.auth.getSession()).data.session?.access_token ?? null;
    const { data, error } = tokenHash
      ? await supabase.auth.verifyOtp({ type: (type ?? "email") as EmailOtpType, token_hash: tokenHash })
      : await supabase.auth.exchangeCodeForSession(code!);

    // ── Email change confirmation — handle FIRST and TOLERANTLY ─────────────────
    // The change is applied by `verifyOtp`, but email security scanners can prefetch
    // the single-use token before the human click. Be tolerant, but never show success
    // unless Auth really reports the expected new email; otherwise the old email would
    // still be reserved while the UI claims it changed.
    if (tokenHash && type === "email_change") {
      const u = data.user ?? (await supabase.auth.getUser()).data.user;
      if (u) {
        const lc = u.user_metadata?.email_change_locale === "en" ? "en" : "es";
        const expectedEmail =
          typeof u.user_metadata?.email_change_pending_to === "string"
            ? u.user_metadata.email_change_pending_to.trim().toLowerCase()
            : "";
        const authEmail = (u.email ?? "").trim().toLowerCase();
        const emailChanged = !!authEmail && (!expectedEmail ? !error : authEmail === expectedEmail);

        if (!emailChanged) {
          return NextResponse.redirect(`${origin}/${lc}/dashboard/profesional?tab=cuenta&emailChangePending=1`);
        }

        // Keep public.profiles.email IN SYNC with the new auth email. The unique index
        // on profiles.email (migration 007) would otherwise keep the OLD email reserved
        // and wrongly block a future signup from reusing the freed email. This mirrors
        // migration 065's auth.users trigger — belt-and-suspenders, harmless if both run.
        if (u.email) {
          try {
            const admin = createAdminClient();
            await admin.from("profiles").update({ email: u.email }).eq("id", u.id);
            await refreshAreas("propia");
          } catch { /* best-effort — never block the redirect over the email mirror */ }
        }
        if (!hadSessionBeforeVerification) {
          await askSupabaseAbout(u.id); // it closes every device (docs/infra/sesion-en-d1.md)
          await supabase.auth.signOut();
          return NextResponse.redirect(`${origin}/${lc}/login?emailChanged=1`);
        }

        // One unified panel for everyone — land on "Cuenta y seguridad" with the
        // success flag intact (a single hop keeps the emailChanged banner).
        return NextResponse.redirect(`${origin}/${lc}/dashboard/profesional?tab=cuenta&emailChanged=1`);
      }
      // No session in THIS browser (token consumed AND logged out here) → the change is
      // already applied, so route to login to sign in with the new email (not main).
      return NextResponse.redirect(`${origin}/${callbackLocale}/login`);
    }

    if (!error && data.user) {
      return finishSignedIn(data.user, supabase, { origin, callbackLocale, safeNext, next, flow: searchParams.get("flow"), provider: searchParams.get("provider") });
    }
  }

  // Password recovery links from Supabase can arrive with the session in the URL
  // fragment (#access_token=...), which a server route cannot read. Older emails used
  // this callback as a bridge with ?next=/es/reset-password; send those requests to
  // the client page so Supabase JS can finish reading the fragment in the browser.
  if (safeNext && /^\/(es|en)\/reset-password$/.test(safeNext)) {
    return NextResponse.redirect(`${origin}${safeNext}`);
  }

  return NextResponse.redirect(`${origin}/${callbackLocale}?auth=error`);
}

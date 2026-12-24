"use client";

import { withBar } from "@/components/layout/tap-feedback";
import { nombreDeSaludo } from "@/lib/nombres";

import { pendingRegistrationPath, registrationComplete } from "@/lib/auth/registration-state";

import { providerDisplayName } from "@/lib/auth/provider-display-name";
import { useState, useEffect, useRef } from "react";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { useLocale, useTranslations } from "next-intl";
import { UserRoundSearch, BriefcaseBusiness, UserRound } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { isSigningOut } from "@/lib/auth/sign-out";
import { CabeceraDeTramite } from "@/components/layout/focused-header";
import { PanelSkeleton } from "@/components/ui/section-skeletons";

export default function OnboardingPage() {
  const { user, avatarUrl, loading: authLoading } = useAuth();
  const t = useTranslations("onboarding");
  // Sin esto, quien venía en inglés terminaba en español al elegir su rol.
  const locale = useLocale();
  const tc = useTranslations("registerChoice");
  const router = useRouter();
  const [selecting, setSelecting] = useState<"client" | "professional" | null>(null);
  // One registration (owner 2026-12-16): «Ofrezco servicios» goes straight to the professional form (its optional
  // business-name field finds and claims a directory business); the old «Profesional / Negocio» question is gone.
  // While we determine whether this is an EXISTING account, render a loader — never
  // the role cards — so an existing user logging in never sees the onboarding "flash".
  const [checkingExisting, setCheckingExisting] = useState(true);
  // Prevents the "already done" check from competing with selectRole's navigation
  const completing = useRef(false);

  // Decide, BEFORE rendering the role cards, whether this user already has an account:
  //  - canonical signal = `user_metadata.onboarding_completed`;
  //  - fallback = the SECURITY DEFINER RPC `get_my_profile` (covers accounts whose
  //    metadata predates the flag — `profiles.onboarding_completed` is column-restricted
  //    by migration 047, so it can't be selected directly).
  // Existing users go STRAIGHT to their panel (after healing the metadata flag so the
  // proxy doesn't bounce them back here → avoids a redirect loop). Only genuinely new
  // users see the cards.
  useEffect(() => {
    if (authLoading) return;
    if (!user) { if (!isSigningOut()) router.replace("/login"); return; }
    if (completing.current) return;
    // /auth/callback already established that this is a brand-new account when it
    // sent the person here with ?new=1: no need for another round trip before the
    // cards — the loading mark would only linger for nothing.
    const declaredNew = /(?:^|;\s*)ccr_onboarding_new=1(?:;|$)/.test(document.cookie) || new URLSearchParams(window.location.search).get("new") === "1";
    if (declaredNew && user.user_metadata?.onboarding_completed !== true && pendingRegistrationPath(user.user_metadata) === "/onboarding") {
      document.cookie = "ccr_onboarding_new=; Max-Age=0; path=/";
      queueMicrotask(() => setCheckingExisting(false));
      return;
    }
    let cancelled = false;
    (async () => {
      let done = user.user_metadata?.onboarding_completed === true;
      let role = user.user_metadata?.role as string | undefined;
      let hasProfessionalProfile = false;
      const supabase = createClient();
      {
        try {
          const { data: prof } = await supabase.rpc("get_my_profile");
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const p = prof as any;
          if (p) {
            done = registrationComplete(user.user_metadata, p.onboarding_completed);
            if (!role && (p.role === "professional" || p.role === "client")) role = p.role;
          }
        } catch { /* ignore — treat as a new user */ }
      }
      if (role === "professional" || user.user_metadata?.intended_role === "professional" || user.user_metadata?.is_provider === true) {
        try {
          const { data: proRow } = await supabase
            .from("professionals")
            .select("id")
            .eq("profile_id", user.id)
            .maybeSingle();
          hasProfessionalProfile = !!proRow;
        } catch { /* let the normal flow continue */ }
      }
      if (cancelled) return;
      if (done) {
        if ((role === "professional" || user.user_metadata?.intended_role === "professional") && !hasProfessionalProfile) {
          window.location.replace(withBar(`${prefijoDeIdioma(locale)}/registro/profesional`));
          return;
        }
        // Heal the metadata flag (best-effort) so the proxy stops sending this account
        // here, THEN hard-navigate to the panel so the refreshed session cookie is read.
        if (user.user_metadata?.onboarding_completed !== true) {
          try {
            await supabase.auth.updateUser({ data: { onboarding_completed: true, ...(role ? { role } : {}) } });
          } catch { /* best-effort */ }
        }
        // Directo al panel único: /dashboard/cliente solo redirige (otra carga
        // de documento y un salto más en JS) y la cuenta existente miraba el
        // lienzo en blanco todo ese tiempo. Misma pestaña que elige esa ruta.
        // replace (as below): this screen only forwards an existing account; «atrás» must not land on it again.
        window.location.replace(withBar(`${prefijoDeIdioma(locale)}/dashboard/profesional${role === "professional" ? "" : "?tab=sent_projects"}`));
        return;
      }
      const pendingPath = pendingRegistrationPath(user.user_metadata);
      if (pendingPath !== "/onboarding") {
        window.location.replace(`${prefijoDeIdioma(locale)}${pendingPath}`);
        return;
      }
      setCheckingExisting(false); // genuinely new → show the role cards
    })();
    return () => { cancelled = true; };
  }, [user, authLoading, locale, router]);

  async function selectRole(role: "client" | "professional") {
    if (!user || selecting) return;
    completing.current = true; // freeze the useEffect redirect above
    setSelecting(role);
    const supabase = createClient();

    // Choosing "Ofrezco" is only an intent until the professional profile is
    // created. Do not mark the account as a provider here; otherwise the dashboard
    // can treat a half-created account as professional and bounce between pages.
    const nextMetadata =
      role === "professional"
        ? { role: "client", intended_role: "professional", onboarding_completed: false }
        : { role, onboarding_completed: false };
    try {
      await supabase.auth.updateUser({ data: nextMetadata });
    } catch (err) {
      console.error("[onboarding] updateUser failed:", err);
    }
    try {
      await supabase.from("profiles").upsert(
        {
          id: user.id,
          email: user.email ?? "",
          full_name:
            providerDisplayName(user.user_metadata, user.email),
          avatar_url:
            (user.user_metadata?.avatar_url as string) ??
            (user.user_metadata?.picture as string) ??
            null,
          role: role === "professional" ? "client" : role,
          onboarding_completed: false,
        },
        { onConflict: "id" }
      );
    } catch (err) {
      console.error("[onboarding] profile upsert failed:", err);
    }

    // Google and Apple verify identity, not a contact number. Both roles finish
    // the existing registration form before the account is marked complete.
    window.location.replace(withBar(role === "professional" ? `${prefijoDeIdioma(locale)}/registro/profesional`
      : `${prefijoDeIdioma(locale)}/registro/cliente`));
  }

  // Loader until we KNOW this is a new user (existing users are redirected above) —
  // so the role-selection cards never flash for someone who already has an account.
  // Almost everyone who waits here goes on to the panel (a new account skips the check, see above): the skeleton is the one
  // of the screen that comes next, so it reads as one wait and never as a blank page (2026-12-23).
  if (authLoading || !user || checkingExisting) return user?.user_metadata?.role === "professional" ? <PanelSkeleton /> : <PanelSkeleton seccion tab="sent_projects" />;

  const displayName = providerDisplayName(user.user_metadata, user.email);

  const photoUrl =
    avatarUrl ??
    (user.user_metadata?.avatar_url as string | undefined) ??
    (user.user_metadata?.picture as string | undefined) ??
    null;

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <CabeceraDeTramite />

      <main className="flex-1 ccr-centrado-seguro px-4 py-12">
        <div className="w-full max-w-xl">

          {/* OAuth user info card */}
          <div className="flex flex-col items-center mb-10">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={displayName}
                className="h-20 w-20 rounded-full object-cover border-4 border-white shadow-md mb-4"
              />
            ) : (
              <div className="h-20 w-20 ccr-caja-icono rounded-full flex items-center justify-center text-2xl font-bold mb-4">
                {displayName ? displayName.charAt(0).toUpperCase() : <UserRound className="h-9 w-9" aria-hidden="true" />}
              </div>
            )}

            {(
              <p className="text-sm text-[#009FD9] font-semibold mb-1 uppercase tracking-wide">
                {displayName ? t("greeting", { name: nombreDeSaludo(displayName) }) : t("greetingGeneric")}
              </p>
            )}
            <p className="text-xs text-gray-400">{user.email}</p>

            <h1 className="text-3xl font-bold text-[#162543] mt-6 mb-2 text-center">
              {t("title")}
            </h1>
            <p className="text-[#6b7280] text-base text-center">
              {t("subtitle")}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-6">

            {/* Client card */}
            <button
              onClick={() => selectRole("client")}
              disabled={!!selecting}
              className="ccr-tarjeta-rol group disabled:opacity-60"
            >
              <span className={`ccr-tarjeta-rol-mosaico ccr-mosaico-cliente`} aria-hidden>
                {selecting === "client" ? (
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#162543] border-t-transparent" />
                ) : (
                  <UserRoundSearch className="h-16 w-16 text-[#162543] sm:h-24 sm:w-24" strokeWidth={1.4} />
                )}
              </span>
              <span className="mt-4 block text-center text-[17px] font-bold leading-tight text-[#162543] sm:text-[22px]">
                {tc("clientTitle")}
              </span>
            </button>

            {/* Professional card */}
            <button
              onClick={() => selectRole("professional")}
              disabled={!!selecting}
              className="ccr-tarjeta-rol group disabled:opacity-60"
            >
              <span className={`ccr-tarjeta-rol-mosaico ccr-mosaico-pro`} aria-hidden>
                {selecting === "professional" ? (
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#162543] border-t-transparent" />
                ) : (
                  <BriefcaseBusiness className="h-16 w-16 text-[#162543] sm:h-24 sm:w-24" strokeWidth={1.4} />
                )}
              </span>
              <span className="mt-4 block text-center text-[17px] font-bold leading-tight text-[#162543] sm:text-[22px]">
                {tc("proTitle")}
              </span>
            </button>

          </div>
        </div>
      </main>

    </div>
  );
}

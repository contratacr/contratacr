"use client";

import { withBar } from "@/components/layout/tap-feedback";
import { nombreDeSaludo } from "@/lib/nombres";

import { pendingRegistrationPath, registrationComplete } from "@/lib/auth/registration-state";

import { providerDisplayName } from "@/lib/auth/provider-display-name";
import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { abrirPasoProfesional, cerrarPasoProfesional } from "@/lib/navigation/paso-profesional";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { useLocale, useTranslations } from "next-intl";
import { UserRoundSearch, BriefcaseBusiness, ArrowRight, UserRound, ChevronLeft, HardHat, Store } from "lucide-react";
import { useSiteFeatures } from "@/components/site-features";
import { useRouter } from "@/i18n/navigation";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { isSigningOut } from "@/lib/auth/sign-out";
import { CabeceraDeTramite } from "@/components/layout/focused-header";
import { LienzoNeutro } from "@/components/ui/section-skeletons";

export default function OnboardingPage() {
  const { user, avatarUrl, loading: authLoading } = useAuth();
  const t = useTranslations("onboarding");
  // Sin esto, quien venía en inglés terminaba en español al elegir su rol.
  const locale = useLocale();
  const tc = useTranslations("registerChoice");
  const router = useRouter();
  const [selecting, setSelecting] = useState<"client" | "professional" | "business" | null>(null);
  // Directory on (2026-11-27): «Ofrezco servicios» asks one more thing, like /registro: «Profesional»
  // (the professional form, as before) or «Negocio» (client account first, then «Agregar o reclamar mi
  // negocio» on /registro/empresa). Directory off: unchanged.
  const directoryOn = useSiteFeatures().directorySections.length > 0;
  // A history entry (?paso=profesional), as on /registro: Back returns to the first question instead of leaving.
  const proStep = useSearchParams().get("paso") === "profesional";
  const pasoAbiertoAqui = useRef(false);
  const abrirPaso = () => { pasoAbiertoAqui.current = true; abrirPasoProfesional(); };
  const cerrarPaso = () => { cerrarPasoProfesional(pasoAbiertoAqui.current); pasoAbiertoAqui.current = false; };
  // Step change: focus the new heading (no ring), never a card, so nothing looks pre-selected on touch.
  const kindHeading = useRef<HTMLHeadingElement>(null);
  // While we determine whether this is an EXISTING account, render a loader — never
  // the role cards — so an existing user logging in never sees the onboarding "flash".
  const [checkingExisting, setCheckingExisting] = useState(true);
  // Prevents the "already done" check from competing with selectRole's navigation
  const completing = useRef(false);
  useEffect(() => { if (proStep && !checkingExisting) kindHeading.current?.focus({ preventScroll: true }); }, [proStep, checkingExisting]);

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
    if (!user) { if (!isSigningOut()) router.push("/login"); return; }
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
          window.location.assign(withBar(`${prefijoDeIdioma(locale)}/registro/profesional`));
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
        window.location.assign(withBar(`${prefijoDeIdioma(locale)}/dashboard/profesional${role === "professional" ? "" : "?tab=sent_projects"}`));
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

  async function selectRole(role: "client" | "professional", business = false) {
    if (!user || selecting) return;
    completing.current = true; // freeze the useEffect redirect above
    setSelecting(business ? "business" : role);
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
    window.location.assign(withBar(role === "professional" ? `${prefijoDeIdioma(locale)}/registro/profesional`
      : business ? `${prefijoDeIdioma(locale)}/registro/cliente?redirect=${encodeURIComponent(`${prefijoDeIdioma(locale)}/registro/empresa`)}`
      : `${prefijoDeIdioma(locale)}/registro/cliente`));
  }

  // Loader until we KNOW this is a new user (existing users are redirected above) —
  // so the role-selection cards never flash for someone who already has an account.
  // The same brand mark the previous screen was showing, so the hand-off from
  // Google reads as one continuous wait rather than logo → spinner → cards.
  if (authLoading || !user || checkingExisting) return <LienzoNeutro />;

  const displayName = providerDisplayName(user.user_metadata, user.email);

  const photoUrl =
    avatarUrl ??
    (user.user_metadata?.avatar_url as string | undefined) ??
    (user.user_metadata?.picture as string | undefined) ??
    null;

  return (
    <div className="min-h-screen flex flex-col bg-white">
      {/* «Profesional» → the kind question is a step (owner 2026-11-27): «← Ofrezco servicios» on phones, back to the
          first question; the in-page «Volver» stays from lg. */}
      {directoryOn && proStep ? <CabeceraDeTramite title={tc("proTitle")} onBack={() => { if (!selecting) cerrarPaso(); }} backLabel={tc("back")} /> : <CabeceraDeTramite />}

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

          {directoryOn && proStep ? (
          <div data-onboarding-pro-kind>
            <div className="mb-4 text-center">
              <button type="button" onClick={cerrarPaso} disabled={!!selecting} data-onboarding-kind-back className="hidden lg:inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[#009FD9] hover:underline">
                <ChevronLeft className="h-4 w-4" aria-hidden />{tc("back")}
              </button>
              <h2 ref={kindHeading} tabIndex={-1} data-pro-kind-heading className="mt-1 text-xl font-bold text-[#162543] outline-none">{tc("proKindTitle")}</h2>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-6">
              {([
                { id: "independiente", Icon: HardHat, title: tc("independentTitle"), role: tc("independentRole"), mosaic: "ccr-mosaico-pro", busy: selecting === "professional" },
                { id: "empresa", Icon: Store, title: tc("businessTitle"), role: tc("businessRole"), mosaic: "ccr-mosaico-cliente", busy: selecting === "business" },
              ] as const).map(({ id, Icon, title, role, mosaic, busy }) => (
                <button key={id} type="button" data-onboarding-pro-kind-option={id} onClick={() => (id === "empresa" ? selectRole("client", true) : selectRole("professional"))} disabled={!!selecting} className="ccr-tarjeta-rol group disabled:opacity-60">
                  <span className={`ccr-tarjeta-rol-mosaico ${mosaic}`} aria-hidden>
                    {busy ? <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#162543] border-t-transparent" /> : <Icon className="h-16 w-16 text-[#162543] sm:h-24 sm:w-24" strokeWidth={1.4} />}
                  </span>
                  <span className="mt-4 block text-center text-[17px] font-bold leading-tight text-[#162543] sm:text-[22px]">
                    {title}
                    <ArrowRight className="ccr-tarjeta-rol-flecha ml-1.5 hidden h-6 w-6 align-[-4px] sm:inline-block" strokeWidth={2.4} />
                  </span>
                  <span className="mt-1 block text-center text-[13px] font-semibold text-[#009FD9] sm:text-[15px]">{role}</span>
                </button>
              ))}
            </div>
            <p className="mx-auto mt-6 max-w-md text-center text-[13px] leading-relaxed text-[#8a94a6] sm:text-sm">{tc("proKindNote")}</p>
          </div>
          ) : (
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
                <ArrowRight className="ccr-tarjeta-rol-flecha ml-1.5 hidden h-6 w-6 align-[-4px] sm:inline-block" strokeWidth={2.4} />
              </span>
              <span className="mt-1 block text-center text-[13px] font-semibold text-[#009FD9] sm:text-[15px]">{tc("clientRole")}</span>
            </button>

            {/* Professional card */}
            <button
              onClick={() => (directoryOn ? abrirPaso() : selectRole("professional"))}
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
                <ArrowRight className="ccr-tarjeta-rol-flecha ml-1.5 hidden h-6 w-6 align-[-4px] sm:inline-block" strokeWidth={2.4} />
              </span>
              <span className="mt-1 block text-center text-[13px] font-semibold text-[#009FD9] sm:text-[15px]">{tc("proRole")}</span>
            </button>

          </div>
          )}
        </div>
      </main>

    </div>
  );
}

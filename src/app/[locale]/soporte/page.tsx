"use client";

import { FooterSoloWeb } from "@/components/landing/footer-solo-web";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { useAuth } from "@/hooks/use-auth";
import { ArrowLeft, Headset, Home } from "lucide-react";
import { SuccessIcon } from "@/components/ui/success-icon";
import { Link } from "@/i18n/navigation";
import { SupportForm } from "@/components/support/support-form";
import { ModerationDecisions, ModerationDecisionsSkeleton } from "@/components/support/moderation-decisions";
import { Skeleton } from "@/components/ui/content-loading";
import { SpamNotice } from "@/components/ui/spam-notice";
import { canOffer } from "@/lib/auth/capabilities";
import { irAlInicio } from "@/lib/ir-al-inicio";

export default function SoportePage() {
  const tSeccion = useTranslations("sectionTitles");
  const t = useTranslations("soporte");
  const { user, loading: authLoading } = useAuth();
  const panelHref = "/dashboard/profesional?tab=soporte";
  const panelHomeHref = canOffer(user) ? "/dashboard/profesional" : "/dashboard/profesional?mode=use";
  // Phones (owner 2026-11-27): Soporte is a screen of its own, «← Soporte» in the bar (web too, painted by the server);
  // the arrow goes back, or with no history to the panel's support section (signed in) or home. The in-page «Volver al
  // panel» stays only from lg.
  const backHref = user ? panelHref : "/";

  const [success, setSuccess] = useState(false);
  const [successEmail, setSuccessEmail] = useState("");

  useEffect(() => {
    if (!success) return;
    // irAlInicio insiste: en el iPhone un scrollTo suelto lo deshacía Safari.
    irAlInicio();
  }, [success]);

  if (success) {
    return (
      <div className="min-h-screen flex flex-col bg-white">
        <LandingNavbar seccionInicial={{ title: tSeccion("support") }} />
      <SectionHeaderTitle title={tSeccion("support")} fallbackHref={backHref} tambienEnLaWeb />
        <div className="ccr-navbar-spacer h-16" aria-hidden />
        <main className="flex-1 ccr-centrado-seguro px-4 pb-20 pt-4 lg:pt-8">
          {/* Confirmation — tight visual hierarchy: prominent title + ONE concise
              reply line (email emphasized), then the actions, then the spam note +
              (guest) follow-tickets hint demoted to small muted footnotes. Avoids the
              old wall of four equal-weight lines. */}
          <div className="text-center max-w-md">
            <SuccessIcon size={80} className="mx-auto mb-5" />
            <h1 className="text-2xl font-bold text-[#162543] mb-2">{t("successTitle")}</h1>

            {/* Primary message (one line) */}
            {/* Invitado o con cuenta se decide cuando la sesión ya se resolvió:
                antes se pintaban los botones de invitado y luego se cambiaban. */}
            <p className="text-[#6b7280]">
              {authLoading
                ? <Skeleton className="mx-auto h-6 w-64 max-w-full rounded-full" />
                : user
                ? t("successUserDesc")
                : t.rich("successGuestDesc", {
                    email: successEmail,
                    b: (c) => <span className="font-semibold text-[#162543]">{c}</span>,
                  })}
            </p>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
              {authLoading ? (
                <>
                  <Skeleton className="h-11 w-full rounded-full sm:w-44" />
                  <Skeleton className="h-11 w-full rounded-full sm:w-44" />
                </>
              ) : user ? (
                <>
                  <Link
                    href={panelHref}
                    className="inline-flex items-center justify-center gap-2 bg-[#009FD9] hover:bg-[#0089bb] text-white font-bold px-6 py-3 rounded-full transition-all text-sm"
                  >
                    <Headset className="h-4 w-4" /> {t("viewTickets")}
                  </Link>
                  <Link
                    href={panelHomeHref}
                    className="inline-flex items-center justify-center gap-2 bg-white border border-[#e5e7eb] text-[#374151] font-bold px-6 py-3 rounded-full transition-all text-sm hover:bg-gray-50"
                  >
                    {t("goPanel")}
                  </Link>
                </>
              ) : (
                <>
                  {/* Primary: leave / continue (so the user is never stranded). */}
                  <Link
                    href="/"
                    className="inline-flex items-center justify-center gap-2 bg-[#009FD9] hover:bg-[#0089bb] text-white font-bold px-6 py-3 rounded-full transition-all text-sm"
                  >
                    <Home className="h-4 w-4" /> {t("backHome")}
                  </Link>
                  {/* Secondary: follow tickets — sign in OR create an account (the /login
                      page offers both). */}
                  <Link
                    href="/login"
                    className="inline-flex items-center justify-center gap-2 bg-white border border-[#e5e7eb] text-[#374151] font-bold px-6 py-3 rounded-full transition-all text-sm hover:bg-gray-50"
                  >
                    {t("guestSignInOrRegister")}
                  </Link>
                </>
              )}
            </div>

            {/* Secondary, subtle footnotes (spam note + guest follow-tickets hint) */}
            <div className="mt-6 space-y-1">
              <SpamNotice />
              {!authLoading && !user && <p className="text-xs text-[#68778d]">{t("guestFollow")}</p>}
            </div>
          </div>
        </main>
        </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <LandingNavbar seccionInicial={{ title: tSeccion("support") }} />
      <SectionHeaderTitle title={tSeccion("support")} fallbackHref={backHref} tambienEnLaWeb />
      <div className="ccr-navbar-spacer h-16" aria-hidden />
      <main className="ccr-native-compact-page flex-1 px-4 pb-0 pt-4 lg:pt-8">
        <div className="mx-auto max-w-xl">
          {authLoading && <div className="mb-5 max-lg:hidden"><Skeleton className="h-[38px] w-40 rounded-full" /></div>}
          {user && !authLoading && (
            <div className="mb-5 max-lg:hidden">
              <Link
                href={panelHref}
                data-support-back-to-panel
                className="inline-flex items-center gap-2 rounded-full border border-[#d8eef8] bg-white px-4 py-2 text-sm font-semibold text-[#0089bb] shadow-sm transition-colors hover:bg-[#f5fbfe]"
              >
                <ArrowLeft className="h-4 w-4" />
                {t("backToPanel")}
              </Link>
            </div>
          )}

          {/* Header */}
          <div className="text-center mb-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-full mx-auto mb-3 ccr-caja-icono">
              <Headset className="h-6 w-6" strokeWidth={1.8} />
            </div>
            <h1 className="text-2xl font-bold text-[#162543] mb-1">{t("headerTitle")}</h1>
            <p className="text-sm text-[#6b7280]">{t("headerSubtitle")}</p>
          </div>

          {/* Primary: support ticket form (shared SupportForm component) */}
          <SupportForm onSuccess={(email) => { setSuccessEmail(email); setSuccess(true); }} />
          {authLoading ? <ModerationDecisionsSkeleton/> : user&&<ModerationDecisions/>}

        </div>
      </main>
      {/* El pie, solo en computadora. En el teléfono esta pantalla es un
          trámite: el pie ponía una lista de salidas —Servicios, Soporte,
          redes— justo debajo del botón que hay que tocar, y rompía la barra
          pegajosa de abajo, que dejaba de pegarse y cortaba el botón. En
          computadora no hay barra pegajosa y el pie cierra el documento. */}
      <FooterSoloWeb soloEscritorio />
    </div>
  );
}

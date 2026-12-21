"use client";

import { useLocale, useTranslations } from "next-intl";
import { rutaInternaSegura } from "@/lib/navigation/ruta-interna";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { UserRoundSearch, BriefcaseBusiness } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { CabeceraDeEntrada } from "@/components/auth/cabecera-de-entrada";
import { FooterSoloWeb } from "@/components/landing/footer-solo-web";
import { useRedirectIfRegistered } from "@/hooks/use-redirect-if-registered";
import { useSiteFeatures } from "@/components/site-features";
import { slugDeRutaDeReclamo } from "@/lib/directory/reclamo-pendiente";

export default function RegisterPage() {
  const t = useTranslations("registerChoice");
  const searchParams = useSearchParams();
  const router = useRouter();
  const redirect = rutaInternaSegura(searchParams.get("redirect"));
  const redirectSuffix = redirect ? `?redirect=${encodeURIComponent(redirect)}` : "";
  // A logged-in user with an existing account must never see the "choose account
  // type" screen — send them to their panel. Genuinely-new visitors see the chooser.
  const { checking } = useRedirectIfRegistered();
  // One registration (owner 2026-12-16): «Ofrezco servicios» goes straight to the professional form, whose optional
  // «Nombre comercial o de su negocio» finds and claims a directory business. The old second question
  // («¿Cómo ofrece sus servicios?», ?paso=profesional) is gone: links that still carry it land on that form with the
  // business-name field focused, so they keep working.
  const oldProStep = searchParams.get("paso") === "profesional";
  const proHref = `/registro/profesional${redirectSuffix}`;
  const businessHref = `/registro/profesional?negocio=1${redirect ? `&redirect=${encodeURIComponent(redirect)}` : ""}`;
  useEffect(() => { if (oldProStep && !checking) router.replace(businessHref); }, [oldProStep, checking, router, businessHref]);
  // Came from «Reclamar negocio» (owner test 2026-12-21): the account is only the way into the claim, and the business
  // is verified IN the claim (cédula jurídica or documents, reviewed by the team). So no «Ofrezco / Busco» question and
  // no personal ID: the short account form (name, phone, e-mail), which ends complete and returns to that claim.
  // Offering services stays one tap away later («Ofrecer mis servicios»), with its own identity step.
  const claimSignup = !!slugDeRutaDeReclamo(redirect);
  useEffect(() => { if (claimSignup && !checking) router.replace(`/registro/cliente${redirectSuffix}`); }, [claimSignup, checking, router, redirectSuffix]);
  const directoryOn = useSiteFeatures().directorySections.length > 0;
  const en = useLocale() === "en";
  const createTitle = en ? "Create account" : "Crear cuenta";

  if (checking || oldProStep || claimSignup) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-white">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#009FD9] border-t-transparent" />
      </div>
    );
  }

  // The first choice speaks the person's language (owner 2026-12-16): «Ofrezco servicios» / «Busco servicios», with no
  // «Profesional» / «Cliente» label under them.
  const proCard = (
    <>
      <span className="ccr-tarjeta-rol-mosaico ccr-mosaico-pro" aria-hidden>
        <BriefcaseBusiness className="h-16 w-16 text-[#162543] sm:h-24 sm:w-24" strokeWidth={1.4} />
      </span>
      <span className="mt-4 block text-center text-[17px] font-bold leading-tight text-[#162543] sm:text-[22px]">
        {t("proTitle")}
      </span>
    </>
  );
  const proCardClass = "ccr-entrada ccr-tarjeta-rol group [animation-delay:80ms] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#009FD9]/35";

  return (
    <div className="ccr-account-page min-h-dvh flex flex-col bg-white">
      {/* Misma envoltura que ingresar: navbar y pie en todo tamaño. La salida
          es el propio menú, no un botón de volver. */}
      <CabeceraDeEntrada title={createTitle} parentHref={`/login${redirectSuffix}`} />
      <main className="flex-1 ccr-centrado-seguro px-4 py-12 lg:py-20">
        <div className="w-full max-w-2xl">
          {/* El saludo va arriba y pequeño: la marca ya está en el navbar y en el
              pie, así que no necesita el tamaño grande. Lo grande es la pregunta,
              porque «Ofrezco servicios» y «Busco servicios» son respuestas: con la
              pregunta a la vista se leen como una decisión y no como un menú. */}
          <div className="ccr-entrada text-center mb-8 lg:mb-12">
            <p className="mb-1.5 text-[15px] font-semibold text-[#009FD9] lg:text-base">{t("welcome")}</p>
            <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-[#162543] sm:text-4xl lg:text-[2.75rem]">{t("title")}</h1>
          </div>

          {/* Dos tarjetas iguales, como eligen rol Upwork o Airbnb: un mosaico con
              el icono a línea, la acción en grande y el rol debajo. Profesional
              primero porque es quien más se registra —288 cuentas contra 108—,
              pero las dos pesan lo mismo y por eso se ven igual: la del cliente
              es la puerta de quien llega decidido a publicar, guardar o reseñar.

              (Estuvo un rato como una sola tarjeta con el cliente en una línea
              debajo. Se leía torcido: si las dos puertas hacen falta, no se
              pueden dibujar con distinto peso.) */}
          <div className="grid grid-cols-2 gap-3 sm:gap-6">
            <Link href={proHref} data-register-pro className={proCardClass}>{proCard}</Link>

            <Link
              href={`/registro/cliente${redirectSuffix}`}
              data-register-client
              className="ccr-entrada ccr-tarjeta-rol group [animation-delay:160ms] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#009FD9]/35"
            >
              <span className="ccr-tarjeta-rol-mosaico ccr-mosaico-cliente" aria-hidden>
                <UserRoundSearch className="h-16 w-16 text-[#162543] sm:h-24 sm:w-24" strokeWidth={1.4} />
              </span>
              <span className="mt-4 block text-center text-[17px] font-bold leading-tight text-[#162543] sm:text-[22px]">
                {t("clientTitle")}
              </span>
            </Link>
          </div>

          {/* Una sola cuenta sirve para las dos cosas. Dicho una vez y DEBAJO de
              las tarjetas: dentro de cada una competía con la elección y hacía
              dudar de si las dos hacían lo mismo. */}
          <p className="ccr-entrada [animation-delay:240ms] mx-auto mt-6 max-w-md text-center text-[13px] leading-relaxed text-[#8a94a6] sm:text-sm">
            {t("reassurance")}
          </p>
          <p className="ccr-entrada [animation-delay:300ms] text-center text-sm text-[#6b7280] mt-6 lg:mt-8">
            {t("haveAccount")}{" "}
            <Link href={directoryOn ? `/login${redirectSuffix}` : "/login"} className="text-[#009FD9] font-semibold hover:underline">
              {t("signIn")}
            </Link>
          </p>
        </div>
      </main>
      <FooterSoloWeb soloEscritorio />
    </div>
  );
}

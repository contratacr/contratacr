"use client";
import { InlineIdentityName } from "@/components/ui/inline-identity-name";
import { ContrataCRLogo } from "@/components/brand/brand-logo";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Printer } from "lucide-react";
import { VerificationInfo } from "@/components/ui/verification-info";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getInitials } from "@/lib/utils";
import { formatFullPersonName } from "@/lib/display-name";
import { r2Thumb } from "@/lib/r2-image-url";
import { cantidadDeRenglon, conIdioma, isQuoteExpired, montoDeRenglon, numeroCotizacion, type Quote } from "@/lib/quotes";
import { Totales } from "@/components/quotes/quote-detail-modal";

export type PublicQuoteData = {
  quote: Quote;
  pro: { name: string; avatarUrl: string | null; verified: boolean; whatsapp: string; profileUrl: string | null; oficio: string };
};

const DATE_LOCALE: Record<string, string> = { es: "es-CR", en: "en-US" };

/**
 * Lo que ve el cliente al abrir el enlace: quién cotiza, qué incluye y cuánto
 * es. Sin cuenta que crear. Es también la puerta por la que ese cliente entra
 * a ContrataCR.
 *
 * NO hay botón de aceptar: aceptar y rechazar salieron del producto. Una
 * cotización se envía, se comparte y se descarga; el trato se cierra por
 * WhatsApp, que es donde la gente ya está hablando.
 */
export function PublicQuote({ locale, data }: { locale: string; data: PublicQuoteData | null }) {
  const t = useTranslations("quotes");
  if (!data) {
    return (
      <Marco>
        <div className="rounded-3xl border border-[#e5e7eb] bg-white px-6 py-12 text-center shadow-sm">
          <h1 className="text-[22px] font-extrabold text-[#162543]">{t("publicNotFound")}</h1>
          <p className="mt-2 text-[15px] leading-6 text-[#52627a]">{t("publicNotFoundBody")}</p>
        </div>
      </Marco>
    );
  }
  const { pro } = data, quote = conIdioma(data.quote, locale);
  const vencida = isQuoteExpired(quote);
  const fecha = quote.valid_until ? new Date(`${quote.valid_until}T12:00:00`).toLocaleDateString(DATE_LOCALE[locale] ?? "es-CR", { day: "numeric", month: "long", year: "numeric" }) : null;
  const wa = pro.whatsapp ? `https://wa.me/${pro.whatsapp}` : null;
  const oficio = pro.oficio;

  return (
    <Marco>
      {vencida && (
        <div className="print:hidden mb-4 rounded-3xl border border-[#e5e7eb] bg-white px-6 py-5 text-center">
          <h2 className="text-[18px] font-extrabold text-[#162543]">{t("publicExpiredTitle")}</h2>
          <p className="mt-1 text-[14px] leading-6 text-[#52627a]">{t("publicExpiredBody", { name: pro.name })}</p>
        </div>
      )}

      <article className="overflow-hidden rounded-3xl border border-[#e5e7eb] bg-white shadow-sm print:border-0 print:shadow-none">
        {/* Quién cotiza. */}
        <div className="flex items-center gap-4 border-b border-[#eef2f6] px-6 py-5">
          <Avatar className="h-16 w-16 shrink-0">
            <AvatarImage src={pro.avatarUrl ? r2Thumb(pro.avatarUrl, 160) : undefined} alt={pro.name} className="object-cover" />
            <AvatarFallback className="text-lg font-bold">{getInitials(pro.name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-[#52627a]">{t("publicFrom")}</p>
            <div className="mt-0.5 text-[19px] font-extrabold leading-tight text-[#162543]">
              <InlineIdentityName name={pro.name} badge={pro.verified ? <VerificationInfo /> : null} />
            </div>
            {oficio && <p className="mt-0.5 text-[13px] text-[#52627a]">{oficio}</p>}
          </div>
        </div>

        <div className="px-6 py-5">
          {(quote.quote_number || quote.title || quote.client_name) && (
            <div className="mb-4">
              {/* El mismo número que lleva el PDF: con dos cotizaciones del mismo negocio, es lo que las distingue. */}
              {quote.quote_number ? <p className="text-[13px] font-semibold text-[#68778d]">{t("publicNumber", { number: numeroCotizacion(quote) })}</p> : null}
              {quote.title && <h1 className="text-[20px] font-extrabold leading-snug text-[#162543]">{quote.title}</h1>}
              {quote.client_name && <p className="mt-1 text-[14px] text-[#52627a]">{t("clientLabel")}: <span className="font-semibold text-[#162543]">{formatFullPersonName(quote.client_name)}</span></p>}
            </div>
          )}
          <div className="divide-y divide-[#eef2f6] overflow-hidden rounded-2xl border border-[#e5e7eb]">
            {quote.items.map((it, i) => (
              <div key={i} className="flex items-start justify-between gap-3 px-4 py-3 text-[15px]">
                <span className="min-w-0 flex-1 break-words text-[#162543]">{it.description}{" "}<span className="ml-0.5 whitespace-nowrap text-[13px] text-[#52627a]">{cantidadDeRenglon(quote, it)}</span></span>
                <span className="shrink-0 font-bold text-[#162543]">{montoDeRenglon(quote, it) ?? t("itemFree")}</span>
              </div>
            ))}
          </div>
          <div className="mt-3"><Totales quote={quote} /></div>
          {quote.notes && (
            <div className="mt-4">
              <p className="text-[13px] font-bold text-[#52627a]">{t("notesHeading")}</p>
              <p className="ccr-justificado mt-0.5 whitespace-pre-line text-[14px] leading-6 text-[#52627a]">{quote.notes}</p>
            </div>
          )}
          {fecha && !vencida && <p className="mt-4 text-[13px] text-[#68778d]">{t("validUntil", { date: fecha })}</p>}
        </div>

        {/* La conversación sigue por WhatsApp: es como el profesional y el
            cliente ya se hablan. */}
        {wa && !vencida && (
          <div className="print:hidden border-t border-[#eef2f6] bg-white px-6 py-5">
            <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#009FD9] px-5 text-[15px] font-bold text-white transition-colors hover:bg-[#0089bb]">{t("publicWhatsApp")}</a>
          </div>
        )}
      </article>

      <div className="print:hidden mt-4 flex flex-col gap-2 sm:flex-row">
        {pro.profileUrl && <a href={pro.profileUrl} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-5 text-[14px] font-bold text-[#162543] hover:bg-[#f6f9fb]">{t("publicViewProfile")}</a>}
        <button type="button" onClick={() => window.print()} className="hidden min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-[#d7e1ea] bg-white px-5 text-[14px] font-bold text-[#162543] hover:bg-[#f6f9fb] sm:inline-flex"><Printer className="h-4 w-4" />{t("publicPrint")}</button>
      </div>

      <p className="print:hidden mt-8 text-center text-[13px] leading-6 text-[#68778d]">
        {t("publicFooter")} <Link href="/registro/profesional" className="inline-block py-3 font-bold text-[#007fae] hover:underline">{t("publicFooterCta")}</Link>
      </p>
    </Marco>
  );
}

function Marco({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white print:bg-white">
      <header className="print:hidden border-b border-[#e5e7eb] bg-white">
        <div className="mx-auto flex h-16 max-w-2xl items-center px-5">
          <Link href="/" aria-label="ContrataCR"><ContrataCRLogo /></Link>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-6 sm:px-6 sm:py-10">{children}</main>
    </div>
  );
}

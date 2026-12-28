"use client";
import { InlineIdentityName } from "@/components/ui/inline-identity-name";
import { ContrataCRLogo } from "@/components/brand/brand-logo";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { CheckCircle2, Printer } from "lucide-react";
import { VerificationInfo } from "@/components/ui/verification-info";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getInitials } from "@/lib/utils";
import { formatFullPersonName } from "@/lib/display-name";
import { r2Thumb } from "@/lib/r2-image-url";
import { cantidadDeRenglon, conIdioma, montoDeRenglon, numeroCotizacion, totalDeQuote, type Quote } from "@/lib/quotes";
import { Totales } from "@/components/quotes/quote-detail-modal";
import { ResponderCotizacion } from "@/components/quotes/public-quote-answer";

/** `open`: se puede responder aquí. `readonly`: se lee, y se responde en otra parte (o esta base todavía no guarda respuestas). */
export type EstadoDelEnlace = "open" | "readonly" | "expired" | "withdrawn" | "superseded" | "unavailable" | "accepted" | "declined";
export type PublicQuoteData = {
  /** Solo lo que se ve: esto llega entero al teléfono de quien abre el enlace. */
  quote: Pick<Quote, "title" | "client_name" | "quote_number" | "items" | "tax_mode" | "subtotal" | "tax_amount" | "total" | "notes" | "valid_until">;
  estado: EstadoDelEnlace;
  code: string;
  /** La versión que se está viendo: si cambia, lo que se acepte aquí no vale para la nueva. */
  seen: string;
  respondida: string | null;
  /** Una de Mi negocio: sus líneas y sus totales ya escritos. */
  version?: { lineas: { grupo: string | null; descripcion: string; cantidad: string; monto: string | null }[]; subtotal: string | null; descuento: string | null; impuesto: string | null; total: string };
  pro: { name: string; avatarUrl: string | null; verified: boolean; whatsapp: string; profileUrl: string | null; oficio: string };
};

const DATE_LOCALE: Record<string, string> = { es: "es-CR", en: "en-US" };

/**
 * Lo que ve el cliente al abrir el enlace: quién cotiza, qué incluye y cuánto
 * es. Sin cuenta que crear. Es también la puerta por la que ese cliente entra
 * a ContrataCR.
 *
 * Aquí mismo la acepta o dice que no le interesa (28-dic-2026): sin eso, la que se
 * mandaba por WhatsApp se quedaba para siempre en "enviada".
 */
export function PublicQuote({ locale, data, limite = false }: { locale: string; data: PublicQuoteData | null; limite?: boolean }) {
  const t = useTranslations("quotes");
  // Lo que acaba de responder quien la tiene abierta.
  const [respuesta, setRespuesta] = useState<{ estado: EstadoDelEnlace; at: string | null } | null>(null);
  if (!data) return <Marco><Mensaje titulo={t(limite ? "publicBusyTitle" : "publicNotFound")} texto={t(limite ? "publicBusyBody" : "publicNotFoundBody")} h1 /></Marco>;
  const { pro, version } = data, quote = conIdioma(data.quote, locale);
  const estado = respuesta?.estado ?? data.estado, respondida = respuesta ? respuesta.at : data.respondida;
  const dia = (valor: string, zona?: string) => new Date(valor).toLocaleDateString(DATE_LOCALE[locale] ?? "es-CR", { day: "numeric", month: "long", year: "numeric", ...(zona ? { timeZone: zona } : {}) });
  const fecha = quote.valid_until ? dia(`${quote.valid_until}T12:00:00`) : null;
  const wa = pro.whatsapp ? `https://wa.me/${pro.whatsapp}` : null;
  const oficio = pro.oficio;
  const total = version ? version.total : totalDeQuote(quote as Quote);
  const boton = "inline-flex min-h-12 w-full items-center justify-center rounded-full px-5 text-center text-[15px] font-bold transition-colors ";

  // Retirada o cambiada por otra: lo que decía ya no vale, y no se enseña.
  if (estado === "withdrawn" || estado === "superseded") return (
    <Marco>
      <Mensaje titulo={t(estado === "withdrawn" ? "publicWithdrawnTitle" : "publicReplacedTitle")} texto={t(estado === "withdrawn" ? "publicWithdrawnBody" : "publicReplacedBody", { name: pro.name })} h1>
        {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={boton + "mt-5 bg-[#009FD9] text-white hover:bg-[#0089bb] sm:w-auto"}>{t("publicWhatsApp")}</a>}
      </Mensaje>
    </Marco>
  );

  return (
    <Marco>
      {estado === "expired" && <Mensaje titulo={t("publicExpiredTitle")} texto={t("publicExpiredBody", { name: pro.name })} />}
      {estado === "unavailable" && <Mensaje titulo={t("publicUnavailableTitle")} texto={t("publicUnavailableBody")} />}
      {(estado === "accepted" || estado === "declined") && (
        <div role="status" data-cotizacion-respuesta={estado} className={`mb-4 flex items-start gap-3 rounded-3xl px-5 py-4 ${estado === "accepted" ? "bg-[#ecfdf3]" : "border border-[#e5e7eb] bg-white"}`}>
          {estado === "accepted" && <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#067647]" aria-hidden />}
          <span className="min-w-0 flex-1">
            <span className={`block text-[17px] font-extrabold ${estado === "accepted" ? "text-[#067647]" : "text-[#162543]"}`}>{t(estado === "accepted" ? "publicAcceptedTitle" : "publicDeclinedTitle")}</span>
            <span className={`mt-0.5 block text-[14px] leading-6 ${estado === "accepted" ? "text-[#1f5c40]" : "text-[#52627a]"}`}>
              {estado === "accepted" ? (respondida ? t("publicAcceptedOn", { total, date: dia(respondida, "America/Costa_Rica") }) : t("publicAcceptedTotal", { total })) : t("publicDeclinedBody", { name: pro.name })}
              {estado === "accepted" && <>{" "}{t("publicAgreementNote")}</>}
            </span>
          </span>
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
            {version ? version.lineas.map((l, i) => (
              <div key={i} className="px-4 py-3 text-[15px]">
                {l.grupo && l.grupo !== version.lineas[i - 1]?.grupo && <p className="mb-1 break-words text-[13px] font-bold text-[#52627a]">{l.grupo}</p>}
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 flex-1 break-words text-[#162543]">{l.descripcion}<span className="block text-[13px] text-[#52627a]">{l.cantidad}</span></span>
                  <span className="shrink-0 font-bold text-[#162543]">{l.monto ?? t("itemFree")}</span>
                </div>
              </div>
            )) : quote.items.map((it, i) => (
              <div key={i} className="flex items-start justify-between gap-3 px-4 py-3 text-[15px]">
                <span className="min-w-0 flex-1 break-words text-[#162543]">{it.description}{" "}<span className="ml-0.5 whitespace-nowrap text-[13px] text-[#52627a]">{cantidadDeRenglon(quote, it)}</span></span>
                <span className="shrink-0 font-bold text-[#162543]">{montoDeRenglon(quote, it) ?? t("itemFree")}</span>
              </div>
            ))}
          </div>
          <div className="mt-3">{version ? (
            <dl className="rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3.5 text-[14px]">
              {([["subtotal", version.subtotal], ["publicDiscount", version.descuento && `−${version.descuento}`], ["publicTax", version.impuesto]] as const).map(([clave, monto]) => monto && <div key={clave} className="mb-1 flex justify-between gap-3 text-[#52627a]"><dt>{t(clave)}</dt><dd>{monto}</dd></div>)}
              <div className="flex items-baseline justify-between gap-3 text-[17px] font-extrabold text-[#162543]"><dt>{t("total")}</dt><dd>{version.total}</dd></div>
            </dl>
          ) : <Totales quote={quote} />}</div>
          {quote.notes && (
            <div className="mt-4">
              <p className="text-[13px] font-bold text-[#52627a]">{t("notesHeading")}</p>
              <p className="ccr-justificado mt-0.5 whitespace-pre-line text-[14px] leading-6 text-[#52627a]">{quote.notes}</p>
            </div>
          )}
          {fecha && (estado === "open" || estado === "readonly") && <p className="mt-4 text-[13px] text-[#68778d]">{t("validUntil", { date: fecha })}</p>}
        </div>

        {estado === "open" ? (
          <div className="print:hidden border-t border-[#eef2f6] bg-white px-6 py-5">
            <ResponderCotizacion code={data.code} seen={data.seen} total={total} pro={pro.name} whatsapp={wa} onRespondida={(e, at) => { setRespuesta({ estado: e, at }); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
          </div>
        ) : wa && estado !== "expired" && estado !== "unavailable" && (
          /* La conversación sigue por WhatsApp: es como el profesional y el cliente ya se hablan. */
          <div className="print:hidden border-t border-[#eef2f6] bg-white px-6 py-5">
            <a href={wa} target="_blank" rel="noopener noreferrer" className={boton + "bg-[#009FD9] text-white hover:bg-[#0089bb]"}>{t("publicWhatsApp")}</a>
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

function Mensaje({ titulo, texto, h1 = false, children }: { titulo: string; texto: string; h1?: boolean; children?: React.ReactNode }) {
  const Titulo = h1 ? "h1" : "h2";
  return (
    <div className={h1 ? "rounded-3xl border border-[#e5e7eb] bg-white px-6 py-12 text-center shadow-sm" : "print:hidden mb-4 rounded-3xl border border-[#e5e7eb] bg-white px-6 py-5 text-center"}>
      <Titulo className={`${h1 ? "text-[22px]" : "text-[18px]"} font-extrabold text-[#162543]`}>{titulo}</Titulo>
      <p className={h1 ? "mt-2 text-[15px] leading-6 text-[#52627a]" : "mt-1 text-[14px] leading-6 text-[#52627a]"}>{texto}</p>
      {children}
    </div>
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

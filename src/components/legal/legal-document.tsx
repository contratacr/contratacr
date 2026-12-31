import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { getLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { LandingFooter } from "@/components/landing/landing-footer";
import { SUPPORT_EMAIL } from "@/lib/constants";

// ── Content model ──────────────────────────────────────────────────────────
// Legal text is stored as data (verbatim Spanish) and rendered consistently.
// Inline emphasis uses **bold**; the support email is auto-linked.
type LegalBlock =
  | { k: "p"; text: string }
  | { k: "sub"; text: string }
  | { k: "ul"; items: string[] }
  | { k: "note"; text: string };

export type LegalSection = { id: string; h: string; body: LegalBlock[] };

export interface LegalDocumentProps {
  title: string;
  updated: string;
  intro: string;
  summary: string[];
  sections: LegalSection[];
  footer: React.ReactNode;
}

const INTERNAL_LEGAL_LINKS = [
  { text: "página pública de Eliminación de cuenta", href: "/eliminar-cuenta" },
  { text: "página pública de eliminación de cuenta o datos", href: "/eliminar-cuenta" },
  { text: "public Account Deletion page", href: "/eliminar-cuenta" },
  { text: "public account deletion page", href: "/eliminar-cuenta" },
  { text: "public account or data deletion page", href: "/eliminar-cuenta" },
  // Ley 10.946: the ranking parameters stay one tap away from the Terms (section 13.1, places directory).
  { text: "Cómo ordenamos los resultados", href: "/como-ordenamos" },
  { text: "How we rank results", href: "/como-ordenamos" },
] as const;
// ODbL: the Terms' «Origen de los datos» credits OpenStreetMap with links to its copyright page and the licence (2026-11-27,
// the place pages no longer carry a footer credit; the map keeps its own attribution control).
const EXTERNAL_LEGAL_LINKS = [
  { text: "© colaboradores de OpenStreetMap", href: "https://www.openstreetmap.org/copyright" },
  { text: "© OpenStreetMap contributors", href: "https://www.openstreetmap.org/copyright" },
  { text: "licencia ODbL", href: "https://opendatacommons.org/licenses/odbl/" },
  { text: "ODbL licence", href: "https://opendatacommons.org/licenses/odbl/" },
  // Overture Maps and the licence of each of its contributors («Origen de los datos»).
  { text: "overturemaps.org", href: "https://overturemaps.org" },
  { text: "CDLA Permissive 2.0", href: "https://cdla.dev/permissive-2-0/" },
  { text: "Apache 2.0", href: "https://www.apache.org/licenses/LICENSE-2.0" },
  { text: "CC0 1.0", href: "https://creativecommons.org/publicdomain/zero/1.0/" },
  { text: "aviso NOTICE de Foursquare", href: "https://opensource.foursquare.com/places-notice-txt/" },
  { text: "Foursquare NOTICE file", href: "https://opensource.foursquare.com/places-notice-txt/" },
  { text: "página de atribución de Overture Maps", href: "https://docs.overturemaps.org/attribution/" },
  { text: "Overture Maps attribution page", href: "https://docs.overturemaps.org/attribution/" },
] as const;

// Render a run of text: **bold** segments + legal contact/internal links.
function renderInline(text: string, keyBase: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, i) => {
    const key = `${keyBase}-${i}`;
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={key} className="font-semibold text-[#162543]">{linkifyLegalText(part.slice(2, -2), key)}</strong>;
    }
    return <span key={key}>{linkifyLegalText(part, key)}</span>;
  });
}

function linkifyLegalText(text: string, keyBase: string): React.ReactNode[] {
  const matches = [
    ...INTERNAL_LEGAL_LINKS.map((link) => ({ ...link, type: "internal" as const })),
    ...EXTERNAL_LEGAL_LINKS.map((link) => ({ ...link, type: "external" as const })),
    { text: SUPPORT_EMAIL, href: `mailto:${SUPPORT_EMAIL}`, type: "email" as const },
  ]
    .map((link) => ({ ...link, index: text.indexOf(link.text) }))
    .filter((link) => link.index >= 0)
    .sort((a, b) => a.index - b.index);

  if (matches.length === 0) return [text];

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  matches.forEach((match, index) => {
    if (match.index < cursor) return;
    if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
    const label = text.slice(match.index, match.index + match.text.length);
    nodes.push(
      match.type === "internal" ? (
        <Link key={`${keyBase}-l${index}`} href={match.href} className="text-[#009FD9] hover:underline">{label}</Link>
      ) : (
        <a key={`${keyBase}-l${index}`} href={match.href} className="text-[#009FD9] hover:underline" {...(match.type === "external" ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{label}</a>
      ),
    );
    cursor = match.index + match.text.length;
  });
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

export async function LegalDocument({ title, updated, intro, summary, sections, footer }: LegalDocumentProps) {
  const locale = await getLocale();
  const en = locale === "en";

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <LandingNavbar seccionInicial={{ title: title }} />
      <SectionHeaderTitle title={title} fallbackHref="/" tambienEnLaWeb />
      <main id="top" className="flex-1 pt-20 lg:pt-24 pb-20 px-4">
        <div className="mx-auto max-w-3xl">
          {en && (
            <div className="rounded-xl border border-[#e5e7eb] bg-white px-4 py-3 text-sm text-[#6b7280]">
              This English translation is provided for convenience. If there is any difference, the Spanish version prevails.
            </div>
          )}

          {/* Title */}
          <header className={locale === "en" ? "mt-6" : ""}>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#162543]">{title}</h1>
            <p className="mt-2 text-[#6b7280]">{en ? "Last updated" : "Última actualización"}: {updated}</p>
          </header>

          {/* Intro */}
          <p className="mt-6 text-[#374151] leading-relaxed">{renderInline(intro, "intro")}</p>

          <section aria-labelledby="legal-summary" className="mt-8 rounded-xl border border-[#cfe6f1] bg-white p-5">
            <h2 id="legal-summary" className="text-base font-bold text-[#162543]">{en ? "Key points" : "Lo más importante"}</h2>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-[#374151]">
              {summary.map((item, index) => (
                <li key={index} className="flex gap-2.5">
                  <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#009FD9]" />
                  <span>{renderInline(item, `summary-${index}`)}</span>
                </li>
              ))}
            </ul>
          </section>

          <details className="group mt-6 rounded-xl border border-[#e5e7eb] bg-white open:pb-1 sm:hidden">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-bold text-[#162543]">
              {en ? "View contents" : "Ver contenido"}
              <span aria-hidden="true" className="text-lg font-normal text-[#708095] transition-transform group-open:rotate-45">+</span>
            </summary>
            <ol className="list-none border-t border-[#e5e7eb] px-4 py-3">
              {sections.map((s) => (
                <li key={s.id} className="mb-2 last:mb-0">
                  <a href={`#${s.id}`} className="text-sm leading-snug text-[#0089BB] hover:underline">{s.h}</a>
                </li>
              ))}
            </ol>
          </details>

          <nav aria-label={en ? "Contents" : "Contenido"} className="mt-6 hidden rounded-xl border border-[#e5e7eb] bg-white p-5 sm:block">
            <p className="mb-3 text-xs font-bold uppercase tracking-widest text-[#68778d]">{en ? "Contents" : "Contenido"}</p>
            <ol className="list-none columns-1 sm:columns-2 gap-x-6">
              {sections.map((s) => (
                <li key={s.id} className="mb-2 break-inside-avoid">
                  <a href={`#${s.id}`} className="text-sm leading-snug text-[#009FD9] hover:underline">{s.h}</a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="mt-10 flex flex-col gap-10">
            {sections.map((s) => (
              <section key={s.id} id={s.id} className="scroll-mt-24">
                <h2 className="text-xl font-bold text-[#162543] mb-3">{s.h}</h2>
                <div className="space-y-3 text-[#374151] leading-relaxed">
                  {s.body.map((b, i) => {
                    const key = `${s.id}-${i}`;
                    if (b.k === "p") return <p key={key}>{renderInline(b.text, key)}</p>;
                    if (b.k === "sub") return <h3 key={key} className="text-base font-semibold text-[#162543] pt-1">{renderInline(b.text, key)}</h3>;
                    if (b.k === "note")
                      return (
                        <p key={key} className="rounded-xl border-l-4 border-[#009FD9] bg-[#EBF5FB] px-4 py-3 text-[#374151]">
                          {renderInline(b.text, key)}
                        </p>
                      );
                    return (
                      <ul key={key} className="list-disc pl-5 space-y-1.5 marker:text-[#68778d]">
                        {b.items.map((it, j) => <li key={`${key}-${j}`}>{renderInline(it, `${key}-${j}`)}</li>)}
                      </ul>
                    );
                  })}
                </div>
              </section>
            ))}

            <div className="rounded-2xl border border-[#e5e7eb] bg-white p-5 text-sm text-[#6b7280]">
              {footer}
            </div>

            <p className="text-center text-sm italic text-[#68778d]">
              ContrataCR - {en ? "Offer and find services in Costa Rica." : "Ofrezca y encuentre servicios en Costa Rica."}
            </p>
          </div>
        </div>
      </main>
      <LandingFooter />
    </div>
  );
}

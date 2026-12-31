import type { Metadata } from "next";
import { notFound, redirect, RedirectType } from "next/navigation";
import { ArrowLeft, Briefcase, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { DirectoryShell } from "@/components/directory/directory-shell";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { createClient } from "@/lib/supabase/server";
import { readingPerson } from "@/lib/session/gateway";
import { PRO_ENABLED, PRO_PUBLIC_ENABLED } from "@/lib/pro/enabled";
import { rutaDeImagenDeSeccion, tarjetaSocial } from "@/lib/seo/imagen-social";
import { PRO_OPEN_BUTTON } from "@/lib/pro/tools-catalog";
import { rowIconTono } from "@/lib/visuals/row-icon";
import { PRO_ROW_TITLE, PRO_TOOLS_HEADING, PRO_TOOLS_SUB, TOOLS_TITLE, freeTools, isToolsGroupId, proToolGroups, toolsCatalog } from "@/lib/pro/tools-catalog";

// Herramientas (owner, 2026-11-26): five groups by what the person wants to do (not by how the panel is built); a group
// opens its list of tools with the Pro panel's names. Pro-only page: 404 while PRO_ENABLED is off (production).
// Owner, 2026-11-27: signed in, Herramientas is a section of «Mi panel» (?tab=tools[&grupo=]): this page redirects there
// (replace). Signed out, it stays public and explains the tools; the middleware sends a tool to login with ?redirect=.
// A group screen has no second header: the phone bar itself reads «← <group>» (server-painted) and goes back to the list.
export const dynamic = "force-dynamic";

// Flat rows, as «Herramientas» inside «Mi panel» (owner 2026-12-31): no box and no circle, one thin line between rows. Its own
// classes because TOOLS_ROW is also the row of panels that flatten it with their own rules (globals.css «Todo plano»).
const FILA = "flex min-h-[60px] w-full items-center gap-3 px-1 py-2.5 text-left text-[15px] font-semibold text-[#162543] ccr-toque hover:bg-[#f8fbfd]";
const LISTA = "divide-y divide-[#eceef1]";
const ICONO = `${rowIconTono("hielo")} !bg-none !bg-transparent !shadow-none`;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const en = locale === "en";
  const title = en ? TOOLS_TITLE.en : TOOLS_TITLE.es;
  const description = en ? "Tools to run your business: clients, quotes, jobs and payments." : "Herramientas para llevar su negocio: clientes, cotizaciones, trabajos y cobros.";
  return { title: `${title} | ContrataCR`, description, robots: { index: false, follow: false }, ...tarjetaSocial(locale, title, description, rutaDeImagenDeSeccion("herramientas")) };
}

export default async function ToolsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ grupo?: string; vista?: string }> }) {
  if (!PRO_ENABLED) notFound();
  const [{ locale }, { grupo, vista }] = await Promise.all([params, searchParams]);
  const en = locale === "en";
  const prefix = en ? "/en" : "";
  // PRO_ACCESS=admins (owner 2026-12-16): the page stays for everyone with its free tools; the Pro row, the ?vista=pro
  // screen and the Pro groups only show while Pro is open to all. A signed-in admin reaches Pro from Mi panel.
  const showPro = PRO_PUBLIC_ENABLED;
  const grupoValido = isToolsGroupId(grupo) && (showPro || grupo === "free") ? grupo : null;
  const user = await readingPerson(await createClient());
  // The Pro row takes a signed-in person straight into Pro (owner 2026-12-11), not to a list inside «Mi panel».
  if (user && !grupoValido && vista === "pro" && showPro) redirect(`${prefix}/dashboard/pro`, RedirectType.replace);
  if (user) redirect(`${prefix}/dashboard/profesional?tab=tools${grupoValido ? `&grupo=${grupoValido}` : ""}`, RedirectType.replace);
  const title = en ? TOOLS_TITLE.en : TOOLS_TITLE.es;
  const groups = toolsCatalog(en);
  const open = groups.find((g) => g.id === grupoValido) ?? null;
  // «ContrataCR Pro» is ONE row in Herramientas (owner 2026-12-10); its entry button and groups live on their own screen (?vista=pro).
  const proView = showPro && !open && vista === "pro";
  const proTitle = en ? PRO_TOOLS_HEADING.en : PRO_TOOLS_HEADING.es;
  return (
    <DirectoryShell section={open ? { title: open.label } : proView ? { title: proTitle } : undefined}>
      {open ? <SectionHeaderTitle title={open.label} fallbackHref={open.id === "free" ? "/herramientas" : "/herramientas?vista=pro"} tambienEnLaWeb />
        : proView ? <SectionHeaderTitle title={proTitle} fallbackHref="/herramientas" tambienEnLaWeb />
        : <SectionHeaderTitle title={title} raiz tambienEnLaWeb />}
      <main id="contenido" className="mx-auto w-full max-w-2xl px-4 pb-10 pt-4">
        <h1 className="sr-only">{open ? open.label : proView ? proTitle : title}</h1>
        {open ? (
          <section data-tools-group={open.id}>
            {/* Desktop only: on phones the bar is «← group» and already goes back. */}
            <Link href={open.id === "free" ? "/herramientas" : "/herramientas?vista=pro"} prefetch={false} data-tools-back className="mb-3 hidden items-center gap-1.5 text-[15px] font-bold text-[#0083b0] lg:inline-flex">
              <ArrowLeft className="h-4 w-4" aria-hidden />{open.id === "free" ? title : proTitle}
            </Link>
            <h2 data-tools-group-heading className="mb-3 hidden text-[20px] font-extrabold text-[#162543] lg:block">{open.label}</h2>
            <ul className={LISTA}>
              {open.tools.map(({ key, label, href, icon: Icon }) => (
                <li key={key}>
                  <Link href={href} prefetch={false} data-tools-entry={key} className={FILA}>
                    <span className={ICONO}><Icon aria-hidden /></span>
                    <span className="min-w-0 flex-1 break-words">{label}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : proView ? (
          <div className="space-y-4">
            <section data-tools-pro aria-labelledby="tools-pro-heading">
              <h2 id="tools-pro-heading" className="hidden text-[17px] font-extrabold text-[#162543] lg:block">{en ? PRO_TOOLS_HEADING.en : PRO_TOOLS_HEADING.es}</h2>
              <p className="mb-3 text-[14px] text-[#52627a]">{en ? PRO_TOOLS_SUB.en : PRO_TOOLS_SUB.es}</p>
              {/* Signed out: sign in (or create the account) and land in Pro. */}
              <Link href={`/login?redirect=${encodeURIComponent(`${prefix}/dashboard/pro`)}`} prefetch={false} data-pro-open className={PRO_OPEN_BUTTON}>{en ? "Open My business" : "Entrar a Mi negocio"}</Link>
              <p className="mb-4 mt-2 text-center text-[13px] text-[#68778d]">{en ? "Free. Sign in or create your account." : "Es gratis. Ingrese o cree su cuenta."}</p>
              <ul className={LISTA}>
                {proToolGroups(en).map(({ id, label, icon: Icon }) => (
                  <li key={id}>
                    <Link href={`/herramientas?grupo=${id}`} prefetch={false} data-tools-group-tile={id} className={FILA}>
                      <span className={ICONO}><Icon aria-hidden /></span>
                      <span className="min-w-0 flex-1 break-words">{label}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        ) : (
          // Owner 2026-12-10: the free tools first (signed out they go to the login and come back), then
          // «ContrataCR Pro · Herramientas para su negocio» with the entry button and the Pro groups.
          <div className="space-y-6">
            {/* Desktop title (parity audit 2026-12-11): the phone bar says «Herramientas»; the computer showed the rows alone. */}
            <h2 data-tools-heading className="!mb-3 hidden items-center gap-2.5 text-lg font-bold leading-tight text-[#162543] lg:flex"><span className="h-5 w-1.5 shrink-0 rounded-full bg-[#009FD9]" aria-hidden />{title}</h2>
            <ul className={LISTA} data-tools-free>
              {freeTools(en, true).map(({ key, label, help, href, icon: Icon }) => (
                <li key={key}>
                  <Link href={href} prefetch={false} data-tools-entry={key} className={FILA}>
                    <span className={ICONO}><Icon aria-hidden /></span>
                    <span className="min-w-0 flex-1 break-words">{label}{help && <span className="mt-0.5 hidden text-[13px] font-normal leading-5 text-[#52627a] lg:block">{help}</span>}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
                  </Link>
                </li>
              ))}
              {/* Same list, same spacing as the free tools (owner 2026-12-10: it looked set apart). */}
              {showPro && <li>
              <Link href="/herramientas?vista=pro" prefetch={false} data-tools-pro-row className={FILA}>
                <span className={ICONO}><Briefcase aria-hidden /></span>
                <span className="min-w-0 flex-1 break-words">{en ? PRO_ROW_TITLE.en : PRO_ROW_TITLE.es}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
              </Link>
              </li>}
            </ul>
          </div>
        )}
      </main>
    </DirectoryShell>
  );
}

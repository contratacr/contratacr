import type { Metadata } from "next";
import { notFound, redirect, RedirectType } from "next/navigation";
import { ArrowLeft, Briefcase, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { DirectoryShell } from "@/components/directory/directory-shell";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { PRO_ENABLED } from "@/lib/pro/enabled";
import { PRO_DEMO_ENABLED } from "@/lib/pro/demo";
import { ProDemoEntry, ProDemoToolButton } from "@/components/pro/pro-demo-entry";
import { PRO_TOOLS_HEADING, PRO_TOOLS_SUB, TOOLS_ROW, TOOLS_ROW_ICON, TOOLS_TITLE, freeTools, isToolsGroupId, proToolGroups, toolsCatalog } from "@/lib/pro/tools-catalog";

// Herramientas (owner, 2026-11-26): five groups by what the person wants to do (not by how the panel is built); a group
// opens its list of tools with the Pro panel's names. Pro-only page: 404 while PRO_ENABLED is off (production).
// Owner, 2026-11-27: signed in, Herramientas is a section of «Mi panel» (?tab=tools[&grupo=]): this page redirects there
// (replace). Signed out, it stays public and explains the tools; the middleware sends a tool to login with ?redirect=.
// A group screen has no second header: the phone bar itself reads «← <group>» (server-painted) and goes back to the list.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const en = locale === "en";
  return { title: `${en ? TOOLS_TITLE.en : TOOLS_TITLE.es} | ContrataCR`, robots: { index: false, follow: false } };
}

export default async function ToolsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ grupo?: string; demo?: string; vista?: string }> }) {
  if (!PRO_ENABLED) notFound();
  const [{ locale }, { grupo, demo, vista }] = await Promise.all([params, searchParams]);
  const en = locale === "en";
  const prefix = en ? "/en" : "";
  const grupoValido = isToolsGroupId(grupo) ? grupo : null;
  const user = await safeGetUser(await createClient());
  if (user) redirect(`${prefix}/dashboard/profesional?tab=tools${grupoValido ? `&grupo=${grupoValido}` : ""}`, RedirectType.replace);
  const title = en ? TOOLS_TITLE.en : TOOLS_TITLE.es;
  const groups = toolsCatalog(en);
  const open = groups.find((g) => g.id === grupoValido) ?? null;
  // «ContrataCR Pro» is ONE row in Herramientas (owner 2026-12-10); its demo and groups live on their own screen (?vista=pro).
  const proView = !open && vista === "pro";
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
            <ul className="space-y-2">
              {open.tools.map(({ key, label, href, icon: Icon }) => (
                <li key={key}>
                  {/* Demo on (test): the tool opens right away in the sample business, no login (owner 2026-12-10). */}
                  {PRO_DEMO_ENABLED ? (
                    <ProDemoToolButton en={en} href={href} toolKey={key} className={TOOLS_ROW}>
                      <span className={TOOLS_ROW_ICON}><Icon aria-hidden /></span>
                      <span className="min-w-0 flex-1 break-words">{label}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
                    </ProDemoToolButton>
                  ) : (
                    <Link href={href} prefetch={false} data-tools-entry={key} className={TOOLS_ROW}>
                      <span className={TOOLS_ROW_ICON}><Icon aria-hidden /></span>
                      <span className="min-w-0 flex-1 break-words">{label}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : proView ? (
          <div className="space-y-4">
            <section data-tools-pro aria-labelledby="tools-pro-heading">
              <h2 id="tools-pro-heading" className="hidden text-[17px] font-extrabold text-[#162543] lg:block">{en ? PRO_TOOLS_HEADING.en : PRO_TOOLS_HEADING.es}</h2>
              <p className="mb-3 text-[14px] text-[#52627a]">{en ? PRO_TOOLS_SUB.en : PRO_TOOLS_SUB.es}</p>
              {PRO_DEMO_ENABLED ? <ProDemoEntry en={en} error={demo === "error"} /> : null}
              <ul className="space-y-2">
                {proToolGroups(en).map(({ id, label, icon: Icon }) => (
                  <li key={id}>
                    <Link href={`/herramientas?grupo=${id}`} prefetch={false} data-tools-group-tile={id} className={TOOLS_ROW}>
                      <span className={TOOLS_ROW_ICON}><Icon aria-hidden /></span>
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
          // «ContrataCR Pro · Herramientas para su negocio» with the demo and the Pro groups.
          <div className="space-y-6">
            <ul className="space-y-2" data-tools-free>
              {freeTools(en, true).map(({ key, label, href, icon: Icon }) => (
                <li key={key}>
                  <Link href={href} prefetch={false} data-tools-entry={key} className={TOOLS_ROW}>
                    <span className={TOOLS_ROW_ICON}><Icon aria-hidden /></span>
                    <span className="min-w-0 flex-1 break-words">{label}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
                  </Link>
                </li>
              ))}
              {/* Same list, same spacing as the free tools (owner 2026-12-10: it looked set apart). */}
              <li>
              <Link href="/herramientas?vista=pro" prefetch={false} data-tools-pro-row className={TOOLS_ROW}>
                <span className={TOOLS_ROW_ICON}><Briefcase aria-hidden /></span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="break-words">{proTitle}</span>
                  <span className="break-words text-[13px] font-normal text-[#68778d]">{en ? PRO_TOOLS_SUB.en : PRO_TOOLS_SUB.es}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
              </Link>
              </li>
            </ul>
          </div>
        )}
      </main>
    </DirectoryShell>
  );
}

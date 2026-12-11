"use client";
import { ArrowLeft, BriefcaseBusiness, ChevronRight } from "lucide-react";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PRO_TOOLS_HEADING, PRO_TOOLS_SUB, TOOLS_ROW, TOOLS_ROW_ICON, TOOLS_TITLE, freeTools, toolsCatalogFor, type ToolsGroupId } from "@/lib/pro/tools-catalog";

/**
 * «Herramientas» inside «Mi panel» while Pro is on (owner, 2026-11-27): the five groups of the public page, with the
 * panel's own rows. A group is ?tab=tools&grupo=<id>; on phones its title is the bar's «← <group>» (no second header
 * here), on desktop the section keeps an in-page back link and heading. Pro tools open the Pro space; the CV and the
 * letter open their panel sections.
 */
export function HerramientasCatalogo({ grupo, esProfesional, alAbrirGrupo, alAbrirSeccion, alVolver }: {
  grupo: ToolsGroupId | null;
  // A professional keeps «Cotizaciones» in the panel (its own section, free like production), not in the Pro space.
  esProfesional: boolean;
  alAbrirGrupo: (id: ToolsGroupId) => void;
  alAbrirSeccion: (tab: "cv" | "carta" | "quotes") => void;
  alVolver: () => void;
}) {
  const en = useLocale() === "en";
  // A client account never sees a tool that opens the Pro space (owner, 2026-11-27).
  const groups = toolsCatalogFor(en, esProfesional);
  const open = groups.find((g) => g.id === grupo) ?? null;
  if (open) {
    return (
      <section data-tools-group={open.id} data-tools-panel>
        <button type="button" onClick={alVolver} data-tools-back className="mb-3 hidden items-center gap-1.5 text-[15px] font-bold text-[#0083b0] lg:inline-flex">
          <ArrowLeft className="h-4 w-4" aria-hidden />{en ? TOOLS_TITLE.en : TOOLS_TITLE.es}
        </button>
        <h2 data-tools-group-heading className="mb-3 hidden text-[20px] font-extrabold text-[#162543] lg:block">{open.label}</h2>
        <ul className="space-y-2">
          {open.tools.map(({ key, label, href, icon: Icon, panelTab: seccion }) => {
            const panelTab = seccion ?? (key === "quotes" && esProfesional ? "quotes" as const : undefined);
            const contenido = <>
              <span className={TOOLS_ROW_ICON}><Icon aria-hidden /></span>
              <span className="min-w-0 flex-1 break-words">{label}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
            </>;
            return (
              <li key={key}>
                {panelTab
                  ? <button type="button" data-tools-entry={key} onClick={() => alAbrirSeccion(panelTab)} className={TOOLS_ROW}>{contenido}</button>
                  : <Link href={href} prefetch={false} data-tools-entry={key} className={TOOLS_ROW}>{contenido}</Link>}
              </li>
            );
          })}
        </ul>
      </section>
    );
  }
  // Root (owner 2026-12-10): the free tools first, as direct rows; then «ContrataCR Pro · Herramientas para su negocio»
  // with its groups (professionals only: a client account never sees a tool that opens the Pro space).
  const fila = (Icon: React.ComponentType<{ "aria-hidden"?: boolean }>, label: string) => <>
    <span className={TOOLS_ROW_ICON}><Icon aria-hidden /></span>
    <span className="min-w-0 flex-1 break-words">{label}</span>
    <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
  </>;
  return (
    <div className="space-y-6" data-tools-panel>
      <ul className="space-y-2" data-tools-free>
        {freeTools(en, esProfesional).map(({ key, label, icon: Icon, panelTab }) => (
          <li key={key}>
            <button type="button" data-tools-entry={key} onClick={() => panelTab && alAbrirSeccion(panelTab)} className={TOOLS_ROW}>{fila(Icon, label)}</button>
          </li>
        ))}
      </ul>
      {/* ContrataCR Pro is ONE row here (owner 2026-12-11); its sections live inside Pro. */}
      {esProfesional && (
        <ul className="space-y-2" data-tools-pro>
          <li>
            <Link href="/dashboard/pro" prefetch={false} data-pro-open data-tools-pro-row className={TOOLS_ROW}>
              <span className={TOOLS_ROW_ICON}><BriefcaseBusiness aria-hidden /></span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="break-words">{en ? PRO_TOOLS_HEADING.en : PRO_TOOLS_HEADING.es}</span>
                <span className="break-words text-[13px] font-normal text-[#68778d]">{en ? PRO_TOOLS_SUB.en : PRO_TOOLS_SUB.es}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
            </Link>
          </li>
        </ul>
      )}
    </div>
  );
}

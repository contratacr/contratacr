import { Mail, MessageSquareText, BarChart3, Boxes, Briefcase, Building2, CalendarDays, ClipboardList, Clock, FileSignature, FileText, FolderOpen, HandCoins, Inbox, Layers, ListChecks, MapPinned, Receipt, ReceiptText, Repeat, Truck, UserRound, Users, Wallet, type LucideIcon } from "lucide-react";
import { proHubGroups } from "@/lib/pro/hub-sections";
import { ROW_ICON } from "@/lib/visuals/row-icon";

// «Herramientas» (owner, 2026-11-26/27): ONE catalogue for the public page (/herramientas, logged out) and the section of
// «Mi panel» (?tab=tools, logged in). Five groups by what the person wants to do; each tool keeps the Pro panel's name.
// Pure data (no server imports): the panel is a client component.
export type ToolsGroupId = "sales" | "work" | "money" | "company" | "free";
export type ToolsTool = { key: string; label: string; href: string; icon: LucideIcon; panelTab?: "cv" | "carta" | "quotes" };
export type ToolsGroup = { id: ToolsGroupId; label: string; icon: LucideIcon; tools: ToolsTool[] };

export const PRO_TOOL_ICONS: Record<string, LucideIcon> = {
  leads: Inbox, customers: UserRound, agenda: CalendarDays, quotes: FileSignature, projects: ClipboardList, tasks: ListChecks,
  hours: Clock, preparation: MapPinned, payments: Wallet, expenses: Receipt, billing: ReceiptText, statistics: BarChart3,
  company: Building2, team: Users, suppliers: Truck, files: FolderOpen, catalog: Boxes, services: Repeat, editions: Layers,
  cv: FileText, letter: FileText, assistant: MessageSquareText,
};
// The four Pro groups come from the one map of Pro (hub-sections); this file only adds their icon.
const GROUP_ICONS: Record<string, LucideIcon> = { sales: Users, work: Briefcase, money: HandCoins, company: Building2 };
export const TOOLS_TITLE = { es: "Herramientas", en: "Tools" } as const;
export const TOOLS_GROUP_IDS: readonly ToolsGroupId[] = ["sales", "work", "money", "company", "free"];
export function isToolsGroupId(value: string | null | undefined): value is ToolsGroupId {
  return !!value && (TOOLS_GROUP_IDS as readonly string[]).includes(value);
}

/** The five groups with their tools (hrefs without locale prefix; the i18n Link adds it). */
export function toolsCatalog(en: boolean): ToolsGroup[] {
  const pro: ToolsGroup[] = proHubGroups(en, true, null).filter((g) => g.key !== "directory").map((g) => ({
    id: g.key as ToolsGroupId, icon: GROUP_ICONS[g.key], label: g.label,
    tools: g.items.filter((i) => !i.href && !i.team).map((i) => ({ key: i.key, label: i.label, icon: PRO_TOOL_ICONS[i.key] ?? Briefcase, href: `/dashboard/pro?${new URLSearchParams({ tab: i.tab, ...(i.extra ?? {}) }).toString()}` })),
  }));
  return [...pro, { id: "free", icon: FileText, label: en ? "Job search" : "Búsqueda de empleo", tools: [
    { key: "cv", label: en ? "Resume" : "Currículum", icon: FileText, href: "/dashboard/profesional?tab=cv", panelTab: "cv" },
    { key: "letter", label: en ? "Cover letter" : "Carta de presentación", icon: Mail, href: "/dashboard/profesional?tab=carta", panelTab: "carta" },
  ] }];
}

/**
 * What a signed-in account sees in «Mi panel». A client account (not a professional) keeps only the tools it can use
 * — the CV and the letter, as the old three-row list did — and a group left empty is hidden; a professional sees them all.
 */
export function toolsCatalogFor(en: boolean, professional: boolean): ToolsGroup[] {
  const groups = toolsCatalog(en);
  if (professional) return groups;
  return groups.map((g) => ({ ...g, tools: g.tools.filter((t) => t.panelTab) })).filter((g) => g.tools.length);
}

/**
 * Owner 2026-12-10: «Herramientas» shows first the free tools everyone uses (Cotizaciones for those who offer services,
 * Currículum, Carta de presentación) and then «ContrataCR Pro · Herramientas para su negocio» with its groups.
 */
export function freeTools(en: boolean, professional: boolean): ToolsTool[] {
  return [
    ...(professional ? [{ key: "quotes-free", label: en ? "Quotes" : "Cotizaciones", icon: FileSignature, href: "/dashboard/profesional?mode=offer&tab=quotes", panelTab: "quotes" as const }] : []),
    { key: "cv", label: en ? "Create a resume" : "Crear currículum", icon: FileText, href: "/dashboard/profesional?tab=cv", panelTab: "cv" },
    { key: "letter", label: en ? "Create a cover letter" : "Crear carta de presentación", icon: Mail, href: "/dashboard/profesional?tab=carta", panelTab: "carta" },
  ];
}
/** The Pro groups (everything but the free job-search group, whose tools are listed on their own above). */
export function proToolGroups(en: boolean): ToolsGroup[] {
  return toolsCatalog(en).filter((g) => g.id !== "free");
}
/** The one button that opens the Pro space. */
export const PRO_OPEN_BUTTON = "flex min-h-12 w-full items-center justify-center rounded-full bg-[#0083b0] px-4 py-2 text-center text-[15px] font-bold leading-5 text-white";
export const PRO_TOOLS_HEADING = { es: "ContrataCR Pro", en: "ContrataCR Pro" } as const;
export const PRO_TOOLS_SUB = { es: "Herramientas para su negocio", en: "Tools for your business" } as const;
/** The entry row says what it does, not a product name (owner 2026-12-11): «Pro» alone sounds paid and says nothing. */
export const PRO_ROW_TITLE = { es: "Administrar mi negocio", en: "Run my business" } as const;
// A shortcut to Mi panel's business groups (owner 2026-12-12): the subtitle does not say «Pro».
export const PRO_ROW_SUB = { es: "Clientes, cotizaciones, facturas y citas, dentro de Mi panel.", en: "Clients, quotes, invoices and appointments, inside My panel." } as const;

// Same row as «Mi panel»: separate rounded rows, the improved icon, name that wraps (never cut), chevron.
export const TOOLS_ROW = "flex min-h-[60px] w-full items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white px-4 py-2.5 text-left text-[15px] font-semibold text-[#162543] transition-colors hover:bg-[#f8fbfd]";
export const TOOLS_ROW_ICON = ROW_ICON;

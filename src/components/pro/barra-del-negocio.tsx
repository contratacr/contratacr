"use client";
import { useRef, type MouseEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CalendarDays, House, Menu, ReceiptText, UserRound, type LucideIcon } from "lucide-react";
import { useBarraQueSeRetira } from "@/hooks/use-barra-que-se-retira";
import { useNativeApp } from "@/hooks/use-native-app";
import { CAPA_BARRA_ABAJO } from "@/lib/capas";
import { proMenuItemModule, proMenuStartLabel, type ProMenuItem } from "@/lib/pro/pro-menu";
import { cn } from "@/lib/utils";

const DIARIAS: { key: string; icon: LucideIcon; es: string; en: string }[] = [
  { key: "customers", icon: UserRound, es: "Clientes", en: "Customers" },
  { key: "agenda", icon: CalendarDays, es: "Citas", en: "Appointments" },
  { key: "billing", icon: ReceiptText, es: "Cobros", en: "Invoices" },
];

/**
 * The bar of «Mi negocio» in the downloaded app (owner 2026-12-29 and 30): the home, the three sections of every day and the whole menu.
 * The shape and the size of the bar of ContrataCR (native-bottom-nav.tsx), which steps aside here, in the colours of this panel, and it
 * slides away and comes back exactly like it (use-barra-que-se-retira.ts). In the browser of a phone no bar floats: the ☰ of the header
 * opens the menu. It is always in the page and CSS decides by the class of <html> set before the first paint, so it never appears or
 * leaves after loading. Its room and what each member may see are in globals.css, `[data-barra-negocio]`.
 */
export function BarraDelNegocio({ pantalla, miembro, items, activo, enInicio, menuAbierto, rutaInicio, direccion, alTocar, abrirMenu }: {
  pantalla: string; miembro: boolean; items: ProMenuItem[]; activo: (item: ProMenuItem) => boolean; enInicio: boolean; menuAbierto: boolean; rutaInicio: string;
  direccion: (item: ProMenuItem) => string; alTocar: (item: ProMenuItem | null) => (e: MouseEvent) => void; abrirMenu: () => void;
}) {
  const t = useTranslations("NegocioPanel");
  const en = useLocale() === "en";
  const navRef = useRef<HTMLElement>(null);
  useBarraQueSeRetira(navRef, { activa: useNativeApp(), permiteRetirarse: true, pantalla, documento: true, claseOculta: "ccr-barra-negocio-oculta" });
  const celda = (actual: boolean) => cn("ccr-toque-barra flex h-full min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-0.5 rounded-full", actual ? "bg-white/15 text-white" : "text-white/70");
  const texto = "max-w-full whitespace-nowrap text-[10px] font-semibold leading-[11px]";
  return (
    <nav ref={navRef} aria-label={t("dailyBar")} data-barra-negocio data-negocio-miembro={miembro ? "" : undefined} className={cn("pointer-events-none fixed inset-x-0 bottom-0 px-4 lg:hidden", CAPA_BARRA_ABAJO)}>
      <div className="pointer-events-auto mx-auto flex h-11 w-full max-w-[420px] items-stretch rounded-full bg-[#0f172a] p-0.5 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.6),0_0_0_1px_rgba(255,255,255,0.12)]">
        <a href={rutaInicio} data-barra-negocio-opcion="home" aria-current={enInicio ? "page" : undefined} onClick={alTocar(null)} className={celda(enInicio)}>
          <House aria-hidden className="h-[18px] w-[18px]" /><span className={texto}>{proMenuStartLabel(en)}</span>
        </a>
        {DIARIAS.map(({ key, icon: Icono, es, en: ingles }) => {
          const item = items.find((uno) => uno.key === key);
          if (!item) return null;
          const actual = activo(item);
          return (
            <a key={key} href={direccion(item)} data-barra-negocio-opcion={key} data-pro-view={proMenuItemModule(item)} aria-current={actual ? "page" : undefined} onClick={alTocar(item)} className={celda(actual)}>
              <Icono aria-hidden className="h-[18px] w-[18px]" /><span className={texto}>{en ? ingles : es}</span>
            </a>
          );
        })}
        <button type="button" data-barra-negocio-opcion="menu" aria-haspopup="dialog" aria-expanded={menuAbierto} onClick={abrirMenu} className={celda(false)}>
          <Menu aria-hidden className="h-[18px] w-[18px]" /><span className={texto}>{t("menuShort")}</span>
        </button>
      </div>
    </nav>
  );
}

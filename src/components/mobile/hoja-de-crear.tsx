"use client";

import { useEffect, useRef } from "react";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { createPortal } from "react-dom";
import { Briefcase, BriefcaseBusiness, ClipboardList, ImagePlus, FileSignature, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { useLinkStatus } from "next/link";
import { OfferTagPercentIcon } from "@/components/icons/offer-tag-percent-icon";
import { EMPLEOS_VISIBLE } from "@/lib/feature-flags";
import { lockBodyScroll } from "@/lib/body-scroll-lock";

/**
 * LO QUE ABRE EL «+» DEL MENÚ DE ABAJO, como el «Crear» de Facebook: tres
 * opciones en lista —proyecto, promoción y empleo, en ese orden— cada una con
 * una línea que explica qué hace. A quien no es profesional se le dice en cada una; al
 * tocarla, esas páginas lo llevan a registrarse como profesional.
 */
export function HojaDeCrear({ abierta, onCerrar, esProfesional }: { abierta: boolean; onCerrar: () => void; esProfesional: boolean; avatarUrl?: string | null }) {
  const t = useTranslations("bottomNav");
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const arrastre = useRef<{ y: number } | null>(null);
  const hojaRef = useRef<HTMLDivElement | null>(null);
  // The phone's back closes the sheet instead of leaving the screen with it open.
  useCerrarConAtras(abierta, onCerrar);

  useEffect(() => {
    if (!abierta) return;
    const soltar = lockBodyScroll();
    const alTeclado = (event: KeyboardEvent) => { if (event.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", alTeclado);
    return () => { soltar(); window.removeEventListener("keydown", alTeclado); };
  }, [abierta, onCerrar]);

  if (!abierta || typeof document === "undefined") return null;

  // LAS MISMAS TARJETAS DE «¿CÓMO QUIERES EMPEZAR?» del registro: mosaico con
  // degradado, ícono a línea, título y una línea celeste debajo. Dos por fila.
  // Tono (dueño 2026-12-21): todas en hielo; cielo solo en «Ofrecer servicios», la entrada destacada.
  // Cliente o sin sesión: proyecto y ofrecer servicios. Profesional: caso de
  // éxito, proyecto, promoción (y empleo si está visible).
  const icono = "h-10 w-10 text-[#162543]";
  const opciones = esProfesional
    ? [
        { href: "/dashboard/profesional?tab=photos&nuevo=1", titulo: t("tileCase"), linea: t("tileCaseSub"), mosaico: "ccr-mosaico-cliente", Icono: ImagePlus },
        { href: "/publicar-solicitud", titulo: t("tileProject"), linea: t("createProjectAsk"), mosaico: "ccr-mosaico-cliente", Icono: ClipboardList },
        { href: "/promociones/publicar", titulo: t("tileDeal"), linea: t("tileDealSub"), mosaico: "ccr-mosaico-cliente", Icono: OfferTagPercentIcon },
        ...(EMPLEOS_VISIBLE ? [{ href: "/empleos/publicar", titulo: t("tileJob"), linea: t("tileJobSub"), mosaico: "ccr-mosaico-cliente", Icono: Briefcase }] : []),
      ]
    : [
        { href: "/publicar-solicitud", titulo: t("tileProjectPost"), linea: t("createProjectAsk"), mosaico: "ccr-mosaico-cliente", Icono: ClipboardList },
        { href: "/cotizar", titulo: t("tileQuote"), linea: t("tileQuoteSub"), mosaico: "ccr-mosaico-cliente", Icono: FileSignature, Loader2 },
        // 2026-12-21: clients can post jobs too (migration 775); «Empleo» here instead of a notice inside the request form.
        ...(EMPLEOS_VISIBLE ? [{ href: "/empleos/publicar", titulo: t("tileJob"), linea: t("tileJobSub"), mosaico: "ccr-mosaico-cliente", Icono: Briefcase }] : []),
        { href: "/registro/profesional", titulo: t("tileOffer"), linea: t("tileOfferSub"), mosaico: "ccr-mosaico-pro", Icono: BriefcaseBusiness },
      ];

  return createPortal(
    <div data-testid="native-create-sheet" className="app-modal-screen app-sheet-compact-screen fixed inset-0 z-[240] flex items-end justify-center" role="dialog" aria-modal="true" aria-label={t("createTitle")}>
      <div className="absolute inset-0 bg-[#071426]/40" onClick={onCerrar} />
      <div
        ref={hojaRef}
        className="app-bottom-sheet app-sheet-compact relative z-10 w-full max-w-md rounded-t-[26px] bg-white px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-2 shadow-[0_-18px_48px_-24px_rgba(15,23,42,0.55)]"
        // Arrastrar la hoja hacia abajo la cierra, como en Facebook.
        onPointerDown={(event) => { if (event.pointerType !== "mouse") arrastre.current = { y: event.clientY }; }}
        onPointerMove={(event) => {
          const inicio = arrastre.current; const hoja = hojaRef.current;
          if (!inicio || !hoja) return;
          const dy = Math.max(0, event.clientY - inicio.y);
          hoja.style.transform = `translateY(${dy}px)`;
        }}
        onPointerUp={(event) => {
          const inicio = arrastre.current; const hoja = hojaRef.current;
          arrastre.current = null;
          if (!inicio || !hoja) return;
          if (event.clientY - inicio.y > 90) onCerrar();
          else hoja.style.transform = "";
        }}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#cfd8e2]" aria-hidden />
        <p className="sr-only">{t("createTitle")}</p>

        <div className="grid grid-cols-2 gap-3">
          {opciones.map(({ href, titulo, linea, mosaico, Icono }, n) => (
            <Link
              key={href}
              href={href === "/publicar-solicitud" ? `${href}?returnTo=${encodeURIComponent(pathname + (searchParams.size ? `?${searchParams}` : ""))}` : href}
              prefetch={href === "/publicar-solicitud" ? true : false}
              onNavigate={() => {
                // Cerrar solo si ya estamos en ese destino; en los demás casos
                // la barra cierra la hoja cuando llega la ruta nueva.
                const destino = new URL(href, window.location.origin);
                if (pathname === destino.pathname && searchParams.toString() === destino.searchParams.toString()) onCerrar();
              }}
              className={`ccr-tarjeta-rol ${opciones.length === 3 && n === 0 ? "col-span-2" : ""} min-w-0 transition-transform active:scale-[0.98]`}
            >
              <span className={`ccr-tarjeta-rol-mosaico relative ${mosaico}`} style={{ aspectRatio: "auto", height: 96 }}>
                <Icono aria-hidden className={icono} strokeWidth={1.4} />
                <CreateNavigationPending />
              </span>
              <span className="mt-3 block break-words text-center text-[15px] font-bold leading-tight text-[#162543]">{titulo}</span>
              {linea && <span className="mt-1 block break-words text-center text-[13px] font-semibold leading-snug text-[#009FD9]">{linea}</span>}
            </Link>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function CreateNavigationPending() {
  const { pending } = useLinkStatus();
  const t = useTranslations("loading");
  return pending ? <span role="status" aria-label={t("generic")} className="absolute bottom-2 right-2 rounded-full bg-white/90 p-1.5 text-[#009FD9]"><Loader2 aria-hidden className="h-4 w-4 animate-spin" /></span> : null;
}

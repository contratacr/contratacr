"use client";

import Image from "next/image";
import { Smartphone, X } from "lucide-react";
import { useId, useRef } from "react";
import { useLocale } from "next-intl";
import { cn } from "@/lib/utils";
import { AppStoreLinks } from "./app-download";

/**
 * «Descargar app» in the desktop header: the only place with the QR (owner 2026-12-24). The code opens /descargar, which
 * sends an iPhone to the App Store and an Android phone to Google Play (app/descargar/route.ts).
 */
export function DesktopAppMenu({ open, onOpenChange, conSesion = false }: { open: boolean; onOpenChange: (open: boolean) => void; conSesion?: boolean }) {
  const en = useLocale() === "en";
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => { onOpenChange(false); trigger.current?.focus(); };
  return <div data-testid="desktop-app-menu" className="ccr-solo-web relative hidden shrink-0 lg:block" onKeyDown={event => {
    if (event.key === "Escape" && open) { event.stopPropagation(); close(); }
  }}>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls={id} aria-haspopup="dialog" onClick={() => onOpenChange(!open)}
      className={cn("inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold text-[#00688f] transition-colors hover:bg-[#d8f0fa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009fd9]", open ? "bg-[#d8f0fa]" : "bg-[#eaf8fd]")}>
      {/* 1024–1279 px: icon only, so the header search keeps room for its whole hint (owner 2026-12-11). Signed in, the
          account icons take that room too: icon only up to 1439 px. */}
      <Smartphone className="h-4 w-4" aria-hidden="true" /><span className={cn("sr-only", conSesion ? "min-[1440px]:not-sr-only" : "xl:not-sr-only")}>{en ? "Download app" : "Descargar app"}</span>
    </button>
    {open && <div id={id} role="dialog" aria-labelledby={`${id}-title`} className="ccr-desplegable ccr-desplegable-der absolute right-0 top-full z-[80] mt-2 w-[328px] rounded-2xl border border-[#e3e8ec] bg-white p-6 text-center shadow-[0_18px_45px_-18px_rgba(22,37,67,0.35)]">
      <button type="button" onClick={close} aria-label={en ? "Close app window" : "Cerrar ventana de la app"} className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full text-[#687386] hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-[#009fd9]"><X className="h-4 w-4" aria-hidden="true" /></button>
      <h2 id={`${id}-title`} className="px-6 text-lg font-extrabold leading-6 text-[#162543]">{en ? "Get the app" : "Descargue la app"}</h2>
      <div className="mx-auto mt-4 w-fit rounded-2xl bg-[#eaf8fd] p-3">
        <Image src="/stores/download-app-qr.svg?v=20261013-store-redirect" width={160} height={160} alt={en ? "QR code to download ContrataCR" : "Código QR para descargar ContrataCR"} className="rounded-lg bg-white" />
      </div>
      <p className="mb-4 mt-3 text-sm leading-5 text-[#52627a]">{en ? "Scan it with your phone: it opens the App Store on iPhone or Google Play on Android." : "Escanéelo con su celular: abre App Store en iPhone o Google Play en Android."}</p>
      <AppStoreLinks compacto />
    </div>}
  </div>;
}

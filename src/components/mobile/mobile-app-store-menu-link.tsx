"use client";

import { Download } from "lucide-react";
import { useLocale } from "next-intl";
import { useNativeApp } from "@/hooks/use-native-app";
import { rowIconTono } from "@/lib/visuals/row-icon";
import type { TonoIcono } from "@/lib/iconos-tonos";

/** A permanent store entry when Safari remembers dismissing its own banner. */
/** `tono`: the menu that lists it decides it (hielo by default, lib/iconos-tonos.ts). */
export function MobileAppStoreMenuLink({ onClick, className, tono = "hielo", icono }: { onClick: () => void; className: string; tono?: TonoIcono; icono?: React.ReactNode }) {
  const native = useNativeApp();
  const en = useLocale() === "en";
  if (native) return null;
  // Store redirects need a full document request, never an RSC prefetch.
  // eslint-disable-next-line @next/next/no-html-link-for-pages
  return <a data-testid="mobile-menu-store-link" href="/descargar" onClick={onClick} className={className}>
    {icono ?? <span className={rowIconTono(tono)} aria-hidden="true"><Download /></span>}
    <span className="min-w-0 flex-1">{en ? "Download app" : "Descargar app"}</span>
  </a>;
}

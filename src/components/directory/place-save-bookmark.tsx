"use client";
import { CandadoDeFondo } from "@/hooks/use-candado-de-fondo";
import { withBar } from "@/components/layout/tap-feedback";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bookmark, X } from "lucide-react";
import { useRouter, usePathname } from "@/i18n/navigation";
import { manageModalFocus } from "@/lib/modal-focus";
import { SaveToList } from "./save-to-list";

/**
 * «Guardar» on a place card (owner 2026-11-26, like the professionals' bookmark): opens the lists sheet (He estado, Quiero
 * ir and the person's own lists). Logged out, it goes to login and comes back to the same page.
 */
export function PlaceSaveBookmark({ slug, name, locale, className = "" }: { slug: string; name: string; locale: string; className?: string }) {
  const en = locale === "en";
  const t = (es: string, e: string) => (en ? e : es);
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Back closes the picker instead of leaving the results with it open.
  useCerrarConAtras(open, () => setOpen(false));
  useEffect(() => {
    if (open && dialogRef.current) return manageModalFocus(dialogRef.current, () => setOpen(false));
  }, [open]);
  const start = async () => {
    setBusy(true);
    try {
      const r = await fetch(`/api/listas?slug=${encodeURIComponent(slug)}`, { cache: "no-store" });
      if (r.status === 401) { router.push(withBar(`/login?redirect=${encodeURIComponent(pathname + (typeof location !== "undefined" ? location.search : ""))}`)); return; }
      setOpen(true);
    } catch { setOpen(true); } finally { setBusy(false); }
  };
  return (
    <>
      <button type="button" onClick={start} disabled={busy} aria-label={t(`Guardar ${name}`, `Save ${name}`)} data-place-save={slug}
        className={`ccr-boton-tactil relative z-10 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#009FD9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9] ${className}`}>
        <Bookmark className="h-5 w-5" aria-hidden />
      </button>
      {/* On <body>: the card lives inside the results sheet, which moves with a CSS transform, and there «fixed» is relative
          to the sheet: the list picker opened below the screen and only its dimmer showed. It only opens from a tap, so
          `document` exists. React still bubbles its clicks to the card, hence the stopPropagation. */}
      {open && createPortal(
        <div ref={dialogRef} tabIndex={-1} className="fixed inset-0 z-[10070] flex items-end bg-black/40 outline-none lg:items-center lg:justify-center lg:p-6" onClick={(e) => { e.stopPropagation(); setOpen(false); }} role="dialog" aria-modal="true" aria-label={t("Guardar en una lista", "Save to a list")}><CandadoDeFondo />
          <div className="max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(2rem+env(safe-area-inset-bottom))] text-left text-[#162543] lg:max-w-md lg:rounded-3xl lg:pb-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between"><p className="text-[16px] font-extrabold">{name}</p>
              <button type="button" onClick={() => setOpen(false)} aria-label={t("Cerrar", "Close")} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full"><X className="h-5 w-5" aria-hidden /></button></div>
            <SaveToList slug={slug} locale={locale} signedIn loginHref={null} />
          </div>
        </div>, document.body)}
    </>
  );
}

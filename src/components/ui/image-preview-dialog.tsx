"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, X, ZoomIn } from "lucide-react";
import { cn } from "@/lib/utils";
import { DarkStatusBar } from "@/lib/native-status-bar";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";

type ImagePreviewDialogProps = {
  src?: string | null;
  alt: string;
  children?: ReactNode;
  className?: string;
  imageClassName?: string;
  openLabel?: string;
  closeLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * Para una galería: moverse entre fotos SIN cerrar. Sin estas dos, el visor
   * se queda como estaba —una sola foto— y no pinta flechas.
   */
  onPrev?: () => void;
  onNext?: () => void;
  /** «2/3», al pie, como en la galería de la que viene. */
  counter?: string;
  prevLabel?: string;
  nextLabel?: string;
};

/** La app tiene el zoom bloqueado; con una foto en grande se vuelve a permitir.
 *  Al cerrar se restaura, y con eso la pantalla regresa a su tamaño normal. */
function AllowPhotoZoom() {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const original = meta?.content;
    if (!meta || !original || !/user-scalable=no/.test(original)) return;
    meta.content = original.replace(/maximum-scale=[\d.]+/, "maximum-scale=5").replace("user-scalable=no", "user-scalable=yes");
    return () => { meta.content = original; };
  }, []);
  return null;
}

export function ImagePreviewDialog({
  src,
  alt,
  children,
  className,
  imageClassName,
  openLabel = "Ver foto en grande",
  closeLabel = "Cerrar",
  open,
  onOpenChange,
  onPrev,
  onNext,
  counter,
  prevLabel = "Ver imagen anterior",
  nextLabel = "Ver siguiente imagen",
}: ImagePreviewDialogProps) {
  const galeria = Boolean(onPrev && onNext);
  const inicio = useRef<number | null>(null);
  // Con o sin dueño de fuera, el visor sabe si está abierto: «atrás» del teléfono lo cierra, no saca de la página.
  const [abiertoPropio, setAbiertoPropio] = useState(false);
  const abierto = Boolean(src) && (open ?? abiertoPropio);
  const cambiar = (siguiente: boolean) => { setAbiertoPropio(siguiente); onOpenChange?.(siguiente); };
  useCerrarConAtras(abierto, () => cambiar(false));
  // Without a photo there is nothing to open, but the slot keeps the caller's classes (its place, or «hidden»).
  if (!src) return className ? <span className={cn("relative inline-flex shrink-0", className)}>{children}</span> : <>{children}</>;

  return (
    <Dialog.Root open={abierto} onOpenChange={cambiar}>
      {children ? <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={openLabel}
          className={cn(
            "group relative inline-flex shrink-0 cursor-zoom-in rounded-full text-left outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9] focus-visible:ring-offset-2",
            className
          )}
        >
          {children}
          {/* Solo con puntero fino: en el teléfono el :hover se queda pegado tras el
              toque y la foto parecía cambiar (capa oscura + lupa encima). */}
          <span className="pointer-events-none absolute inset-0 grid place-items-center rounded-full bg-[#111827]/0 text-white opacity-0 transition [@media(hover:hover)]:group-hover:bg-[#111827]/35 [@media(hover:hover)]:group-hover:opacity-100 group-focus-visible:bg-[#111827]/35 group-focus-visible:opacity-100">
            <ZoomIn className="h-5 w-5 drop-shadow" />
          </span>
        </button>
      </Dialog.Trigger> : null}
      <Dialog.Portal>
        <DarkStatusBar />
        <AllowPhotoZoom />
        {/* Full screen, as large as the photo allows (owner 2026-12-10, like the social networks): black, edge to edge on
            phones, swipe or arrows to move, a tap beside the photo closes it. */}
        <Dialog.Overlay className="fixed inset-0 z-[220] bg-black/95 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          className="fixed inset-0 z-[221] flex items-center justify-center outline-none"
          // Con la foto en grande, las flechas del teclado son lo primero que
          // uno intenta. Radix ya se queda con Escape.
          onKeyDown={(event) => {
            if (!galeria) return;
            if (event.key === "ArrowLeft") { event.preventDefault(); onPrev?.(); }
            if (event.key === "ArrowRight") { event.preventDefault(); onNext?.(); }
          }}
          onTouchStart={(event) => { inicio.current = event.touches.length === 1 ? event.touches[0]!.clientX : null; }}
          onTouchEnd={(event) => {
            const x = inicio.current;
            inicio.current = null;
            // Con la foto ampliada, arrastrar es moverse por ella, no pasar a otra.
            if (!galeria || x == null || (window.visualViewport?.scale ?? 1) > 1.01) return;
            const movido = (event.changedTouches[0]?.clientX ?? x) - x;
            if (movido > 50) onPrev?.();
            else if (movido < -50) onNext?.();
          }}
        >
          <Dialog.Title className="sr-only">{alt}</Dialog.Title>
          <Dialog.Close aria-hidden tabIndex={-1} className="absolute inset-0 cursor-default" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            className={cn(
              "relative h-auto max-h-[86dvh] w-full object-contain sm:w-auto sm:max-h-[90vh] sm:max-w-[92vw]",
              imageClassName
            )}
          />
          <Dialog.Close
            aria-label={closeLabel}
            className="absolute right-3 top-[calc(env(safe-area-inset-top)+12px)] grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="h-6 w-6" />
          </Dialog.Close>
          {galeria && (
            <>
              <button
                type="button"
                aria-label={prevLabel}
                onClick={onPrev}
                className="absolute left-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white transition hover:bg-black/75"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                aria-label={nextLabel}
                onClick={onNext}
                className="absolute right-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white transition hover:bg-black/75"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
              {counter && (
                <span className="absolute bottom-[calc(env(safe-area-inset-bottom)+16px)] left-1/2 -translate-x-1/2 rounded-full bg-white/15 px-3 py-1 text-[13px] font-extrabold text-white">
                  {counter}
                </span>
              )}
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

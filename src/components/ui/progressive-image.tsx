"use client";

import { useEffect, useRef, useState, type CSSProperties, type ImgHTMLAttributes, type SyntheticEvent } from "react";
import { cldPreview } from "@/lib/cloudinary";
import { originalDeMiniatura } from "@/lib/r2-image-url";
import { anotarCopiaAusente, anotarFotoVista, copiaAusente, fotoYaVista } from "@/lib/ui/fotos-vistas";
import { cn } from "@/lib/utils";

// One way to show a picture everywhere in the product: something sensible is on
// screen from the first paint, and the real file fades in instead of popping.
//
// - Cloudinary and Unsplash sources get a ~1 KB blurred derivative painted
//   underneath (the same picture, soft). Anything else gets a quiet neutral tone.
// - LO QUE PUSO EL SERVIDOR NO SE TOCA. Una imagen que venía en el HTML la
//   pinta el navegador por su cuenta en cuanto llega; esconderla al hidratar
//   solo podía empeorar las cosas: o no hacía nada, o apagaba una foto que ya
//   se estaba viendo para volver a encenderla 260 ms después —visible, se va,
//   vuelve: dos parpadeos—. Pasa al recargar con la red de verdad, cuando la
//   hidratación cae a mitad de la descarga.
// - El fundido queda para las imágenes que nacen DESPUÉS, ya con la app viva
//   (una lista que llega, una ventana que se abre): ahí no hay nada pintado
//   antes, así que aparecen una sola vez, suaves.
// - UNA FOTO QUE YA SE VIO NO SE FUNDE OTRA VEZ (2026-12-23): al volver a una
//   lista todas sus fotos quedaban en blanco y subían de nuevo. Sale en el acto.
// - Sizing is the caller's: pass the already-transformed URL (cldThumb/cldLarge)
//   and the usual className; `fit` decides cover vs contain.
// Falso en el servidor y durante la hidratación (los efectos aún no corrieron),
// así que el primer render del cliente coincide con el HTML. Verdadero después.
let appYaHidratada = false;
// "known": seen before in this document. Painted at once, without a transition.
type Fase = "ssr" | "known" | "waiting" | "loaded";
const faseInicial = (src: string): Fase => (!appYaHidratada ? "ssr" : fotoYaVista(src) ? "known" : "waiting");
/** Phases in which the browser paints the picture by itself. */
const quieta = (fase: Fase) => fase === "ssr" || fase === "known";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onLoad" | "onError"> & {
  src: string;
  alt: string;
  /** cover: the preview fills the box and the photo lands exactly on it.
   *  contain: letterboxed images (logos, offer covers on white) — no blurred
   *  preview, only a soft neutral tone and the fade. */
  fit?: "cover" | "contain";
  /** Above-the-fold pictures: eager + high priority instead of lazy. */
  priority?: boolean;
  /** Paint the blurred preview underneath (Cloudinary sources only). */
  preview?: boolean;
  wrapperClassName?: string;
  wrapperStyle?: CSSProperties;
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
  onError?: (event: SyntheticEvent<HTMLImageElement>) => void;
};

export function ProgressiveImage({
  src: pedida,
  alt,
  fit = "cover",
  priority = false,
  preview = fit === "cover",
  className,
  wrapperClassName,
  wrapperStyle,
  onLoad,
  onError,
  style,
  ...rest
}: Props) {
  const ref = useRef<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState<string | null>(() => (appYaHidratada && copiaAusente(pedida) ? pedida : null));
  // A small copy that does not exist: the original instead.
  const original = originalDeMiniatura(pedida);
  const src = original && failed === pedida ? original : pedida;
  const [phase, setPhase] = useState<Fase>(() => faseInicial(src));
  const previewUrl = preview ? cldPreview(src) ?? unsplashPreview(src) : null;

  useEffect(() => {
    appYaHidratada = true;
    const img = ref.current;
    if (!img) return;
    // The file can fail before React is alive: no broken-image icon, the neutral tone stays (2026-12-22).
    if (img.complete && img.currentSrc && img.naturalWidth === 0) { anotarCopiaAusente(src); setFailed(src); }
    if (img.complete && img.naturalWidth > 0) anotarFotoVista(src);
    // Solo las que nacieron con la app ya viva esperan escondidas. Una que vino
    // del servidor se queda como está: visible, a cargo del navegador.
    setPhase((fase) => (quieta(fase) ? fase : img.complete && img.naturalWidth > 0 ? "loaded" : "waiting"));
  }, [src]);

  return (
    <span
      className={cn("relative block overflow-hidden", !previewUrl && "bg-[#eef2f6]", wrapperClassName)}
      style={{
        ...(previewUrl ? { backgroundImage: `url("${previewUrl}")`, backgroundSize: "cover", backgroundPosition: "center" } : null),
        ...wrapperStyle,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={ref}
        src={src}
        alt={alt}
        loading={priority || phase === "known" ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding={phase === "known" ? "sync" : "async"}
        data-ccr-fundido=""
        onLoad={(event) => { anotarFotoVista(src); if (src === pedida) setFailed(null); setPhase((fase) => (quieta(fase) ? fase : "loaded")); onLoad?.(event); }}
        onError={(event) => { anotarCopiaAusente(src); setFailed(src); setPhase((fase) => (quieta(fase) ? fase : "loaded")); onError?.(event); }}
        className={cn("h-full w-full", fit === "cover" ? "object-cover" : "object-contain", className)}
        style={{
          opacity: phase === "waiting" ? 0 : 1,
          transition: quieta(phase) ? undefined : "opacity 250ms cubic-bezier(.23, 1, .32, 1)",
          ...style,
          ...(failed === src ? { visibility: "hidden" as const } : null),
        }}
        {...rest}
      />
    </span>
  );
}

/** Unsplash serves its own blurred tiny derivative through imgix params. */
function unsplashPreview(src: string): string | null {
  if (!src.startsWith("https://images.unsplash.com/")) return null;
  const url = new URL(src);
  url.searchParams.set("w", "24");
  url.searchParams.set("q", "30");
  url.searchParams.set("blur", "200");
  url.searchParams.set("auto", "format");
  return url.toString();
}


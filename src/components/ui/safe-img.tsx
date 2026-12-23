"use client";

import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";
import { originalDeMiniatura } from "@/lib/r2-image-url";
import { anotarCopiaAusente, anotarFotoVista, copiaAusente, enElActo } from "@/lib/ui/fotos-vistas";

/**
 * A photo whose file fails (503, 404) is hidden instead of showing the browser's broken-image icon (2026-12-22): the
 * tinted box behind it stays, at the same size. It is the plain <img> otherwise, painted by the server as always. The
 * file can fail before React is alive, so it is also checked on mount; a later load shows the photo again.
 */
export function SafeImg({ src: pedida, alt, style, onError, onLoad, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { src: string; alt: string }) {
  const ref = useRef<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // A small copy that does not exist: the original instead.
  const original = originalDeMiniatura(pedida);
  const src = original && (failed === pedida || copiaAusente(pedida)) ? original : pedida;
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.currentSrc && img.naturalWidth === 0) { anotarCopiaAusente(src); setFailed(src); }
    if (img?.complete && img.naturalWidth > 0) anotarFotoVista(src);
  }, [src]);
  // Seen before (coming back to the screen): painted with its frame.
  const [conocida] = useState(() => enElActo(src));
  return (
    // eslint-disable-next-line @next/next/no-img-element -- approved photo via the same-origin / Cloudinary helpers of the caller
    <img
      {...rest}
      {...conocida}
      ref={ref}
      src={src}
      alt={alt}
      data-img-failed={failed === src || undefined}
      style={failed === src ? { ...style, visibility: "hidden" } : style}
      onError={(e) => { anotarCopiaAusente(src); setFailed(src); onError?.(e); }}
      onLoad={(e) => { anotarFotoVista(src); if (src === pedida) setFailed(null); onLoad?.(e); }}
    />
  );
}

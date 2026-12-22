"use client";

import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";
import { originalDeMiniatura } from "@/lib/r2-image-url";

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
  const src = original && failed === pedida ? original : pedida;
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.currentSrc && img.naturalWidth === 0) setFailed(src);
  }, [src]);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- approved photo via the same-origin / Cloudinary helpers of the caller
    <img
      {...rest}
      ref={ref}
      src={src}
      alt={alt}
      data-img-failed={failed === src || undefined}
      style={failed === src ? { ...style, visibility: "hidden" } : style}
      onError={(e) => { setFailed(src); onError?.(e); }}
      onLoad={(e) => { if (src === pedida) setFailed(null); onLoad?.(e); }}
    />
  );
}

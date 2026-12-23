"use client";

import { useCallback, useState, type ReactNode } from "react";
import { anotarFotoVista, enElActo } from "@/lib/ui/fotos-vistas";
import { cn } from "@/lib/utils";

/**
 * The profile photo inside its round box, painted by the server as a plain <img>. A banner-shaped logo (wider than twice
 * its height, the same rule as the result cards) is shown whole instead of losing its ends, and a file that is gone
 * leaves the initials instead of the browser's broken-image icon.
 */
export function FotoDeAvatar({ src, alt = "", iniciales, priority = false, className }: {
  src: string;
  alt?: string;
  /** What shows when the photo does not load. */
  iniciales?: ReactNode;
  priority?: boolean;
  className?: string;
}) {
  const [ancha, setAncha] = useState<string | null>(null);
  const [fallida, setFallida] = useState<string | null>(null);
  const medir = useCallback((img: HTMLImageElement) => {
    if (img.naturalHeight > 0) anotarFotoVista(src);
    if (img.naturalHeight > 0 && img.naturalWidth > img.naturalHeight * 2) setAncha(src);
  }, [src]);
  // It can load, or fail, before React is alive: `onLoad` and `onError` do not come then.
  const alMontar = useCallback((img: HTMLImageElement | null) => {
    if (!img?.complete || !img.currentSrc) return;
    if (img.naturalWidth === 0) setFallida(src);
    else medir(img);
  }, [src, medir]);
  const [conocida] = useState(() => enElActo(src));
  if (fallida === src) return <>{iniciales}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={alMontar}
      src={src}
      alt={alt}
      loading="eager"
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      {...conocida}
      onLoad={(e) => medir(e.currentTarget)}
      onError={() => setFallida(src)}
      className={cn("absolute inset-0 h-full w-full bg-white", ancha === src ? "object-contain p-[8%]" : "object-cover", className)}
    />
  );
}

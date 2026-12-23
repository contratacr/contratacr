"use client";

import * as React from "react";
import * as AvatarPrimitive from "@radix-ui/react-avatar";
import { fotoDeFicha, originalDeMiniatura } from "@/lib/r2-image-url";
import { anotarCopiaAusente, anotarFotoVista, copiaQueExiste, enElActo } from "@/lib/ui/fotos-vistas";
import { cn } from "@/lib/utils";

const Avatar = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Root>
>(({ className, ...props }, ref) => (
  <AvatarPrimitive.Root
    ref={ref}
    className={cn("relative isolate flex h-12 w-12 shrink-0 overflow-hidden rounded-full", className)}
    {...props}
  />
));
Avatar.displayName = AvatarPrimitive.Root.displayName;

// La foto va como <img> de verdad, no como `AvatarPrimitive.Image`: ese no
// pinta NADA hasta que la imagen termina de cargar —ni en el servidor—, así que
// cada tarjeta salía primero con el círculo de iniciales y después saltaba a la
// foto, cambiando de nodo. Aquí la foto ya viene en el HTML (el navegador la
// pide mientras lee la página) y se pinta ENCIMA de las iniciales, que quedan
// debajo como relleno. No hay cambio de nodo ni salto de tamaño.
// El `z-10` vive dentro del avatar gracias al `isolate` de la raíz: sin él la
// foto le ganaba también a la insignia de la cámara que va ENCIMA del avatar
// (el panel del profesional), y el aro blanco salía mordido.
// Un logo con fondo transparente dejaba ver las iniciales a través (2026-12-22): ya cargada, la foto lleva fondo blanco.
// Antes de cargar, o si falla, no: ahí las iniciales son lo que se ve.
const taparIniciales = (img: HTMLImageElement) => {
  if (img.complete && img.naturalWidth > 0) { anotarFotoVista(img.src); img.style.backgroundColor = "#fff"; img.style.visibility = ""; }
};

// An avatar never downloads the original photo (2026-12-22): its small copy, and the original only when there is no copy.
const volverAlOriginal = (img: HTMLImageElement) => {
  const original = originalDeMiniatura(img.src);
  if (original) { anotarCopiaAusente(img.src); img.src = original; }
  // The original is gone too: the initials behind show, not the browser's broken-image icon.
  else img.style.visibility = "hidden";
};

const AvatarImage = React.forwardRef<
  HTMLImageElement,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Image>
>(({ className, src, alt = "", onLoad, onError, ...props }, ref) => {
  // The name is written next to it (or in the fallback): without an explicit text the photo is decorative.
  const setRef = React.useCallback((node: HTMLImageElement | null) => {
    if (node) { taparIniciales(node); if (node.complete && node.currentSrc && node.naturalWidth === 0) volverAlOriginal(node); }
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  }, [ref]);
  // Seen before: it comes back with its frame, never the initials first (2026-12-23).
  const foto = typeof src === "string" ? copiaQueExiste(fotoDeFicha(src)) : undefined;
  const [conocida] = React.useState(() => enElActo(foto));
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={setRef}
      onLoad={(event) => { taparIniciales(event.currentTarget); (onLoad as React.ReactEventHandler<HTMLImageElement> | undefined)?.(event); }}
      onError={(event) => { volverAlOriginal(event.currentTarget); (onError as React.ReactEventHandler<HTMLImageElement> | undefined)?.(event); }}
      src={foto}
      alt={alt}
      loading="lazy"
      decoding="async"
      {...conocida}
      className={cn(
        "ccr-img-reveal absolute inset-0 z-10 aspect-square h-full w-full object-cover",
        className,
      )}
      {...(props as React.ImgHTMLAttributes<HTMLImageElement>)}
    />
  );
});
AvatarImage.displayName = "AvatarImage";

// Radix waits a timer with `delayMs` (even 0): the circle was empty for a frame every time a list came back. Never passed on.
const AvatarFallback = React.forwardRef<
  React.ElementRef<typeof AvatarPrimitive.Fallback>,
  React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Fallback>
>(({ className, delayMs: _delayMs, ...props }, ref) => (
  <AvatarPrimitive.Fallback
    ref={ref}
    className={cn(
      "ccr-caja-icono !shadow-none flex h-full w-full items-center justify-center rounded-full font-semibold text-sm",
      className
    )}
    {...props}
  />
));
AvatarFallback.displayName = AvatarPrimitive.Fallback.displayName;

export { Avatar, AvatarImage, AvatarFallback };

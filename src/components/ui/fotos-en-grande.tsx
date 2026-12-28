"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ImagePreviewDialog } from "@/components/ui/image-preview-dialog";
import { cn } from "@/lib/utils";

type Foto = { url: string; /** What is shown small; without it, the same file. */ mini?: string; alt?: string };

/**
 * Photos that somebody sent or uploaded: small, and in the viewer of the app when touched, one after the other. Never a link to the
 * file: in the app that leaves for the browser of the phone, at assets.contratacr.com (owner, 2026-12-27).
 */
export function FotosEnGrande({ fotos, className, tileClassName, titulo, children }: {
  fotos: Foto[];
  /** The grid. Without it the tiles go straight in the parent. */
  className?: string;
  tileClassName?: string;
  /** What the viewer says for a photo without its own text. */
  titulo?: string;
  /** Something else than the small photo to touch (a row with the name of the file). Only with one photo. */
  children?: ReactNode;
}) {
  const t = useTranslations("uiControls");
  const [abierta, setAbierta] = useState<number | null>(null);
  // The last one stays while the viewer closes.
  const [ultima, setUltima] = useState(0);
  const total = fotos.length;
  if (!total) return null;
  const ir = (n: number) => { const siguiente = (n + total) % total; setUltima(siguiente); setAbierta(siguiente); };
  const actual = Math.min(ultima, total - 1), foto = fotos[actual]!;
  const alt = (f: Foto, n: number) => f.alt || titulo || t("viewPhoto", { n: n + 1 });
  const botones = fotos.map((f, n) => (
    <button key={`${f.url}-${n}`} type="button" data-foto-en-grande onClick={() => ir(n)} aria-label={children ? undefined : `${total > 1 ? t("viewPhoto", { n: n + 1 }) : t("viewPhotoLarge")}${f.alt ? `. ${f.alt}` : ""}`}
      className={cn("cursor-zoom-in overflow-hidden text-left outline-none focus-visible:ring-2 focus-visible:ring-[#009FD9] focus-visible:ring-offset-2", tileClassName)}>
      {children ?? (
        // eslint-disable-next-line @next/next/no-img-element -- uploaded or private photo, already sized
        <img src={f.mini ?? f.url} alt={f.alt ?? ""} loading="lazy" className="h-full w-full object-cover" />
      )}
    </button>
  ));
  return (
    <>
      {className ? <div className={className}>{botones}</div> : botones}
      <ImagePreviewDialog open={abierta !== null} onOpenChange={(si) => { if (!si) setAbierta(null); }} src={foto.url} alt={alt(foto, actual)}
        {...(total > 1 ? { onPrev: () => ir(actual - 1), onNext: () => ir(actual + 1), counter: `${actual + 1}/${total}`, prevLabel: t("previousPhoto"), nextLabel: t("nextPhoto") } : {})} />
    </>
  );
}

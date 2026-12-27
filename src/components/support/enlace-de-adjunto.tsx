"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { FotosEnGrande } from "@/components/ui/fotos-en-grande";
import { isNativeAppRuntime } from "@/hooks/use-native-app";
import { downloadChatAttachment } from "@/lib/chat-download";
import type { AdjuntoDeSoporte } from "@/lib/support/adjuntos";

/**
 * Una foto se abre en el visor. Lo demás, en otra pestaña. En la app eso sale al navegador del teléfono, que no tiene la sesión: los archivos
 * servidos por la ruta propia (/api/…) se bajan ahí mismo y se abren con la hoja del teléfono, como en Mensajes.
 */
export function EnlaceDeAdjunto({ adjunto, className, children }: { adjunto: AdjuntoDeSoporte; className: string; children: ReactNode }) {
  const t = useTranslations("directChat");
  const [error, setError] = useState("");
  // A photo opens in the viewer of the app, as everywhere else. HEIC stays as a file: most browsers cannot show it.
  if (adjunto.url && (/^image\/(jpe?g|png|webp|avif|gif)$/i.test(adjunto.type) || /\.(jpe?g|png|webp|avif|gif)$/i.test(adjunto.name)))
    return <FotosEnGrande fotos={[{ url: adjunto.url, alt: adjunto.name }]} tileClassName={className}>{children}</FotosEnGrande>;
  return (
    <>
      <a href={adjunto.url ?? undefined} target="_blank" rel="noopener noreferrer" className={className} onClick={(event) => {
        if (!adjunto.url?.startsWith("/api/") || !isNativeAppRuntime()) return;
        event.preventDefault();
        setError("");
        downloadChatAttachment(adjunto).catch((fallo) => {
          if (fallo instanceof Error && /cancel/i.test(fallo.message)) return;
          setError(fallo instanceof Error && fallo.message === "native-update-required" ? t("downloadUpdateRequired") : t("downloadFailed"));
        });
      }}>{children}</a>
      {error && <span role="alert" className="block w-full text-[12px] font-semibold">{error}</span>}
    </>
  );
}

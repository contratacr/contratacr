"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "@/i18n/navigation";
import { cerrarPaginaDeFormulario } from "@/lib/volver-por-historial";
import { QuoteEditorModal } from "@/components/quotes/quote-editor-modal";

/** El editor de cotización para quien aún no tiene cuenta (ver /cotizar). */
export function CotizarSinSesion({ volverA }: { volverA: string }) {
  const router = useRouter();
  // The editor is the page: closing it leaves. The history tells the editor once more while the page goes away, and one
  // exit must stay one step back.
  const saliendo = useRef(false);
  const ruta = useRef<string | null>(null);
  useEffect(() => { ruta.current = window.location.pathname; }, []);
  return (
    <div className="min-h-dvh bg-white">
      <QuoteEditorModal
        open
        sinSesion
        onClose={() => { if (saliendo.current || (ruta.current !== null && window.location.pathname !== ruta.current)) return; saliendo.current = true; cerrarPaginaDeFormulario(() => router.replace(volverA)); }}
        onSent={() => {}}
      />
    </div>
  );
}

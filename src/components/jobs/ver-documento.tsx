"use client";

import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { ownFetch } from "@/lib/session/own-fetch";
import { normalizarCv } from "@/lib/cv/normalizar";
import type { Carta, CvDocumento } from "@/lib/cv/documento";

const VistaPrevia = dynamic(() => import("@/components/dashboard/cv-hoja").then((m) => m.VistaPrevia), { ssr: false });

/** Lo que se quiere ver antes de enviar: un documento guardado o el PDF recién elegido. */
export type DocumentoAVer = { titulo: string; id: string; tipo: "cv" | "carta" } | { titulo: string; archivo: File };

const HOJA = "mx-auto block h-auto w-full max-w-[720px] rounded-md bg-white shadow-sm";
const MAX_PAGINAS = 15;

/**
 * VER EL CV O LA CARTA ANTES DE POSTULARSE (dueño, 22-dic-2026). Se dibuja
 * dentro de la misma pantalla: un PDF en otra pestaña saca de la app y ahí no
 * hay sesión. El guardado usa la misma hoja del generador; el archivo subido
 * se lee en el teléfono, sin enviarlo a ningún lado.
 */
export function VerDocumento({ documento, en, alCerrar }: { documento: DocumentoAVer; en: boolean; alCerrar: () => void }) {
  useCerrarConAtras(true, alCerrar);
  return (
    <Modal historial={false} onClose={alCerrar} title={documento.titulo} size="lg" mobilePresentation="fullscreen" closeLabel={en ? "Close" : "Cerrar"}>
      <div className="min-w-0" data-testid="ver-documento">
        {"archivo" in documento
          ? <PaginasDelPdf archivo={documento.archivo} en={en} />
          : <DocumentoGuardado id={documento.id} tipo={documento.tipo} en={en} />}
      </div>
    </Modal>
  );
}

const Aviso = ({ en }: { en: boolean }) => (
  <p role="alert" className="py-10 text-center text-sm font-semibold text-[#52627a]">{en ? "We could not show this document. You can still send it." : "No pudimos mostrar este documento. Igual puede enviarlo."}</p>
);
const Cargando = () => <div aria-busy="true" className="mx-auto aspect-[8.5/11] w-full max-w-[720px] animate-pulse rounded-md bg-[#eef2f6]" />;

function DocumentoGuardado({ id, tipo, en }: { id: string; tipo: "cv" | "carta"; en: boolean }) {
  const [datos, setDatos] = useState<{ cv: CvDocumento; carta?: Carta } | "error" | null>(null);
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const data = await ownFetch<{ datos: unknown }>(`/api/cv/documento/${id}?datos=1`);
      if (!vivo) return;
      const d = data?.datos as { cv?: Partial<CvDocumento>; carta?: Carta } | undefined;
      const cv = normalizarCv(d?.cv);
      setDatos(cv && (tipo === "cv" || d?.carta) ? { cv, carta: tipo === "carta" ? d?.carta : undefined } : "error");
    })().catch(() => { if (vivo) setDatos("error"); });
    return () => { vivo = false; };
  }, [id, tipo]);
  if (datos === "error") return <Aviso en={en} />;
  return datos ? <VistaPrevia cv={datos.cv} carta={datos.carta} en={en} /> : <Cargando />;
}

function PaginasDelPdf({ archivo, en }: { archivo: File; en: boolean }) {
  const caja = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<"cargando" | "listo" | "error">("cargando");
  useEffect(() => {
    let vivo = true;
    let cerrar: (() => void) | undefined;
    // Nunca queda cargando sin fin: si en 15 s no hay una página, se dice.
    const limite = window.setTimeout(() => { if (vivo) setEstado((e) => (e === "cargando" ? "error" : e)); }, 15_000);
    void (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker-6.5.438.min.mjs";
      const tarea = pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), verbosity: 0 });
      cerrar = () => { void tarea.destroy(); };
      // Un PDF con contraseña no se puede mostrar: se dice, sin pedirla.
      tarea.onPassword = () => { if (vivo) setEstado("error"); cerrar?.(); };
      const pdf = await tarea.promise;
      if (!pdf.numPages) throw new Error("PDF sin páginas");
      for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGINAS); n++) {
        const pagina = await pdf.getPage(n);
        const base = pagina.getViewport({ scale: 1 });
        const viewport = pagina.getViewport({ scale: 1400 / base.width });
        const lienzo = document.createElement("canvas");
        lienzo.width = Math.round(viewport.width);
        lienzo.height = Math.round(viewport.height);
        lienzo.className = HOJA;
        lienzo.setAttribute("role", "img");
        lienzo.setAttribute("aria-label", en ? `Page ${n}` : `Página ${n}`);
        await pagina.render({ canvas: lienzo, viewport }).promise;
        if (!vivo) return;
        caja.current?.append(lienzo);
        setEstado("listo");
      }
    })().catch(() => { if (vivo) setEstado("error"); });
    const nodo = caja.current;
    return () => { vivo = false; window.clearTimeout(limite); cerrar?.(); nodo?.replaceChildren(); };
  }, [archivo, en]);
  return (
    <>
      {estado === "cargando" && <Cargando />}
      {estado === "error" && <Aviso en={en} />}
      <div ref={caja} className={estado === "listo" ? "grid gap-3 rounded-2xl bg-[#eef2f6] p-2 sm:p-4" : "hidden"} />
    </>
  );
}

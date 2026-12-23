"use client";

import { abrirArchivos } from "@/lib/ui/abrir-archivos";
import { soloNavegador } from "@/lib/solo-navegador";
import { useRef, useState, useSyncExternalStore } from "react";
import { Camera, Download, FileText, Loader2, Share2 } from "lucide-react";
import { archivoComoFile } from "@/components/asistente/archivos";
import type { ArchivoDeRespuesta, PedidoDeFlujo } from "@/lib/asistente/types";

type Lang = "es" | "en";
const COPIA = {
  es: { descargar: "Descargar PDF", descargarOtro: "Descargar", compartir: "Compartir", fallo: "No se pudo preparar el archivo. Inténtelo de nuevo.", agregar: "Agregar fotos", agregarUna: "Agregar foto", subiendo: "Subiendo", grande: "Esa foto es muy grande. Pruebe con otra.", noSube: "No se pudo agregar esa foto. Inténtelo de nuevo o elija otra." },
  en: { descargar: "Download PDF", descargarOtro: "Download", compartir: "Share", fallo: "The file could not be prepared. Try again.", agregar: "Add photos", agregarUna: "Add photo", subiendo: "Uploading", grande: "That photo is too large. Try another one.", noSube: "That photo could not be added. Try again or choose another." },
} as const;

const BOTON = "ccr-boton-tactil inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-[14px] font-bold disabled:opacity-70";
const sinCambios = () => () => {};
const puedeCompartir = () => typeof navigator !== "undefined" && typeof navigator.share === "function" && typeof navigator.canShare === "function";

/** The file an action made: its name, «Descargar PDF» and, where the device can, «Compartir». */
export function ArchivoCard({ archivo, lang }: { archivo: ArchivoDeRespuesta; lang: Lang }) {
  const t = COPIA[lang];
  const [ocupado, setOcupado] = useState<"" | "descargar" | "compartir">("");
  const [error, setError] = useState(false);
  const comparte = useSyncExternalStore(sinCambios, puedeCompartir, () => false);
  const listo = useRef<File | null>(null);
  async function usar(que: "descargar" | "compartir") {
    setOcupado(que); setError(false);
    try {
      const file = listo.current ??= await archivoComoFile(archivo, lang);
      if (que === "compartir" && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: archivo.name });
      else {
        const url = URL.createObjectURL(file), a = document.createElement("a");
        a.href = url; a.download = archivo.name; document.body.append(a); a.click(); a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch (e) {
      // Closing the share sheet is not a failure.
      if ((e as Error)?.name !== "AbortError") setError(true);
    } finally { setOcupado(""); }
  }
  return (
    <section data-asistente-archivo aria-label={archivo.name} className="overflow-hidden rounded-2xl border border-[#cfe3f0] bg-white">
      <p className="flex items-center gap-3 px-4 py-3 text-[15px] font-bold leading-snug text-[#162543]">
        <FileText aria-hidden className="h-5 w-5 shrink-0 text-[#009FD9]" /><span className="min-w-0 break-words [overflow-wrap:anywhere]">{archivo.name}</span>
      </p>
      <div className="flex flex-wrap gap-2 border-t border-[#eef2f6] p-3">
        <button type="button" data-asistente-descargar disabled={!!ocupado} onClick={() => void usar("descargar")} className={`${BOTON} bg-[#009FD9] text-white hover:bg-[#008fca]`}>
          {ocupado === "descargar" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Download aria-hidden className="h-4 w-4" />}{archivo.mime === "application/pdf" ? t.descargar : t.descargarOtro}
        </button>
        {comparte && (
          <button type="button" data-asistente-compartir disabled={!!ocupado} onClick={() => void usar("compartir")} className={`${BOTON} border border-[#cfdbe4] bg-white text-[#162543] hover:bg-[#f3f8fb]`}>
            {ocupado === "compartir" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Share2 aria-hidden className="h-4 w-4" />}{t.compartir}
          </button>
        )}
      </div>
      {error && <p role="alert" className="px-4 pb-3 text-[13px] font-semibold text-[#b42318]">{t.fallo}</p>}
    </section>
  );
}

/** Photos inside the chat, with the same preparation and the same upload as the forms (/api/upload/photo). */
export function SubirFotos({ pedido, lang, disabled, onListo }: { pedido: NonNullable<PedidoDeFlujo["subida"]>; lang: Lang; disabled?: boolean; onListo: (campo: string, urls: string[]) => void }) {
  const t = COPIA[lang];
  const input = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(0);
  const [error, setError] = useState("");
  async function subir(files: FileList | null) {
    const lista = Array.from(files ?? []).slice(0, pedido.max);
    if (!lista.length) return;
    setError(""); setSubiendo(lista.length);
    const { getImageUploadPreparationErrorCode, preparePublicPhotoForUpload, uploadPhotoFormDataWithRetry } = await (typeof window === "undefined" ? soloNavegador() : import("@/lib/client-image-upload"));
    const urls: string[] = [];
    let mal = "";
    for (const file of lista) {
      try {
        const form = new FormData();
        form.set("file", await preparePublicPhotoForUpload(file));
        form.set("type", "portfolio");
        const r = await uploadPhotoFormDataWithRetry(form);
        if (!r.ok || !r.data.url) throw new Error("upload");
        urls.push(r.data.url);
      } catch (e) { mal = getImageUploadPreparationErrorCode(e) === "too_large" ? t.grande : t.noSube; }
      setSubiendo((n) => n - 1);
    }
    setSubiendo(0); setError(mal);
    if (input.current) input.current.value = "";
    if (urls.length) onListo(pedido.campo, urls);
  }
  return (
    <div data-asistente-fotos className="relative">
      <input ref={input} type="file" accept="image/*" multiple={pedido.max > 1} className="pointer-events-none absolute left-0 top-0 h-10 w-40 opacity-0" tabIndex={-1} aria-hidden onChange={(e) => void subir(e.target.files)} />
      <button type="button" disabled={disabled || subiendo > 0} onClick={() => abrirArchivos(input.current)} className={`${BOTON} bg-[#009FD9] text-white hover:bg-[#008fca]`}>
        {subiendo > 0 ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Camera aria-hidden className="h-4 w-4" />}{subiendo > 0 ? t.subiendo : pedido.max > 1 ? t.agregar : t.agregarUna}
      </button>
      {error && <p role="alert" className="mt-2 text-[13px] font-semibold text-[#b42318]">{error}</p>}
    </div>
  );
}

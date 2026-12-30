"use client";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Check, Copy, Loader2, Play, Square } from "lucide-react";
import { copiarTexto } from "@/lib/copiar-texto";
import { alternarLectura, detenerLectura, estadoDeLectura, suscribirLectura } from "@/lib/voz/leer-en-voz-alta";

const BOTON = "relative grid h-7 w-7 place-items-center rounded-full text-[#5b6b80] transition after:absolute after:-inset-x-1.5 after:-inset-y-2 after:content-[''] hover:bg-[#eef3f7] hover:text-[#162543] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]";
const noSubscribe = () => () => {};

function useCopiar(texto: string) {
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!copiado) return;
    const id = window.setTimeout(() => setCopiado(false), 1600);
    return () => window.clearTimeout(id);
  }, [copiado]);
  return { copiado, copiar: async () => setCopiado(await copiarTexto(texto)) };
}

/** Under each answer: copy it and listen to it, with the server's voice or, when it cannot answer, the phone's own. */
export function AccionesDeRespuesta({ texto, lang }: { texto: string; lang: "es" | "en" }) {
  const { copiado, copiar } = useCopiar(texto);
  const id = useId();
  const enCliente = useSyncExternalStore(noSubscribe, () => true, () => false);
  const fase = useSyncExternalStore(suscribirLectura, () => { const e = estadoDeLectura(); return e.id === id ? e.fase : "quieto"; }, () => "quieto" as const);
  useEffect(() => () => { if (estadoDeLectura().id === id) detenerLectura(); }, [id]);
  const activo = fase !== "quieto";
  const en = lang === "en";
  return (
    <span className="-ml-1.5 inline-flex items-center gap-3" data-acciones-de-mensaje>
      <button type="button" data-copiar-mensaje onClick={() => void copiar()} aria-label={copiado ? (en ? "Copied" : "Copiado") : en ? "Copy answer" : "Copiar respuesta"} className={BOTON}>
        {copiado ? <Check className="h-[15px] w-[15px] text-[#007bb0]" aria-hidden /> : <Copy className="h-[15px] w-[15px]" aria-hidden />}
      </button>
      {enCliente && (
        <button type="button" data-escuchar-mensaje onClick={() => alternarLectura(id, texto, lang)} aria-pressed={activo} aria-busy={fase === "esperando"} aria-label={activo ? (en ? "Stop reading" : "Detener la lectura") : en ? "Listen to the answer" : "Escuchar respuesta"} className={BOTON}>
          {fase === "esperando" ? <Loader2 className="h-[15px] w-[15px] animate-spin motion-reduce:animate-none" aria-hidden /> : activo ? <Square className="h-[13px] w-[13px] fill-current" aria-hidden /> : <Play className="h-[15px] w-[15px]" aria-hidden />}
        </button>
      )}
    </span>
  );
}

/** Press and hold a bubble on the phone: «Copiar» appears over it, as in Messages. With a mouse the text is selected as usual. */
export function BurbujaConCopia({ texto, lang, className, children }: { texto: string; lang: "es" | "en"; className: string; children: React.ReactNode }) {
  const { copiado, copiar } = useCopiar(texto);
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement | null>(null);
  const pulsacion = useRef<number | undefined>(undefined);
  const soltar = () => window.clearTimeout(pulsacion.current);
  useEffect(() => () => window.clearTimeout(pulsacion.current), []);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: Event) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("scroll", fuera, true);
    return () => { document.removeEventListener("pointerdown", fuera); document.removeEventListener("scroll", fuera, true); };
  }, [abierto]);
  return (
    <div ref={caja} className="relative max-w-full">
      <div data-burbuja className={`${className} [@media(pointer:coarse)]:select-none [@media(pointer:coarse)]:[-webkit-touch-callout:none]`}
        onPointerDown={(e) => { if (e.pointerType === "mouse") return; soltar(); pulsacion.current = window.setTimeout(() => setAbierto(true), 450); }}
        onPointerMove={(e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) soltar(); }} onPointerUp={soltar} onPointerCancel={soltar}
        onContextMenu={(e) => { if (window.matchMedia("(pointer: coarse)").matches) e.preventDefault(); }}>
        {children}
      </div>
      {(abierto || copiado) && (
        <button type="button" data-copiar-burbuja onClick={() => { void copiar(); setAbierto(false); }}
          className="absolute right-0 top-full z-10 mt-1.5 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#e5e7eb] bg-white px-4 text-sm font-bold text-[#162543] shadow-[0_16px_36px_-18px_rgba(15,23,42,0.55)]">
          {copiado ? <Check className="h-4 w-4 text-[#007bb0]" aria-hidden /> : <Copy className="h-4 w-4 text-[#526277]" aria-hidden />}
          {copiado ? (lang === "en" ? "Copied" : "Copiado") : lang === "en" ? "Copy" : "Copiar"}
        </button>
      )}
    </div>
  );
}

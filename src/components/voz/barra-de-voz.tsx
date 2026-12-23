"use client";
import { useEffect, useRef } from "react";
import { ArrowUp, Square, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The one bar for the microphone (owner 2026-12-23), the same in the assistant and in Mensajes, whether it dictates or
 * records a voice note: X cancels · waves · square stops to review · arrow sends. `nivel` (0 to 1) is read on every frame
 * and painted straight on the bars, without rendering React again.
 */
const BARRAS = 28;
const PASO_MS = 70;
const BOTON = "relative grid h-10 w-10 shrink-0 place-items-center rounded-full transition after:absolute after:-inset-0.5 after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9] disabled:opacity-50";

export type TextosDeVoz = { grupo: string; cancelar: string; detener: string; enviar?: string };

export function BarraDeVoz({ nivel, tiempo, textos, onCancelar, onDetener, onEnviar, ocupada, className }: {
  nivel: () => number;
  tiempo?: string;
  textos: TextosDeVoz;
  onCancelar: () => void;
  onDetener: () => void;
  onEnviar?: () => void;
  ocupada?: boolean;
  className?: string;
}) {
  const ondas = useRef<HTMLDivElement | null>(null);
  const leer = useRef(nivel);
  useEffect(() => { leer.current = nivel; });
  useEffect(() => {
    const barras = Array.from(ondas.current?.children ?? []) as HTMLElement[];
    const alturas = new Array<number>(barras.length).fill(0);
    let cuadro = 0, ultimo = 0;
    const pintar = (ahora: number) => {
      if (ahora - ultimo >= PASO_MS) {
        ultimo = ahora;
        alturas.shift();
        alturas.push(Math.max(0, Math.min(1, leer.current())));
        barras.forEach((b, i) => { b.style.transform = `scaleY(${(0.12 + alturas[i]! * 0.88).toFixed(3)})`; });
      }
      cuadro = requestAnimationFrame(pintar);
    };
    cuadro = requestAnimationFrame(pintar);
    return () => cancelAnimationFrame(cuadro);
  }, []);
  return (
    <div role="group" aria-label={textos.grupo} data-barra-de-voz
      className={cn("flex min-h-12 w-full items-center gap-1.5 rounded-[26px] border border-[#cfdbe4] bg-white px-1", className)}>
      <button type="button" data-voz-cancelar onClick={onCancelar} disabled={ocupada} aria-label={textos.cancelar} className={cn(BOTON, "bg-[#eef3f7] text-[#162543] hover:bg-[#e2eaf0]")}><X className="h-5 w-5" aria-hidden /></button>
      <div ref={ondas} aria-hidden className="flex h-7 min-w-0 flex-1 items-center justify-center gap-[3px] overflow-hidden px-1">
        {Array.from({ length: BARRAS }, (_, i) => <span key={i} className="h-full w-[3px] shrink-0 rounded-full bg-[#009FD9]" style={{ transform: "scaleY(0.12)" }} />)}
      </div>
      {tiempo && <span role="timer" aria-live="off" className="shrink-0 text-[14px] font-bold tabular-nums text-[#162543]">{tiempo}</span>}
      <button type="button" data-voz-detener onClick={onDetener} disabled={ocupada} aria-label={textos.detener} className={cn(BOTON, "bg-[#eef3f7] text-[#162543] hover:bg-[#e2eaf0]")}><Square className="h-4 w-4 fill-current" aria-hidden /></button>
      {onEnviar && <button type="button" data-voz-enviar onClick={onEnviar} disabled={ocupada} aria-label={textos.enviar} className={cn(BOTON, "bg-[#009FD9] text-white hover:bg-[#008fca]")}><ArrowUp className="h-5 w-5" strokeWidth={2.5} aria-hidden /></button>}
    </div>
  );
}

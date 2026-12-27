"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { APP_RESUME_EVENT } from "@/lib/app-events";
import { areaEnCanal, escucharCanal } from "@/lib/realtime/canal";

/** A signal can be lost (the object did not answer, the area was just switched off): an open inbox is read again this often. */
const REPASO_MS = 2 * 60_000;

/** Two reasons to read again in the same instant (coming back, and the channel saying that something may be missing) are one read. */
const JUNTAR_MS = 50;

/**
 * What the inbox asked the server for since the last time something could have been missed. Whatever was asked BEFORE the channel was ready may
 * lack a message that arrived in between, so it is read again; what was asked after already has it, and from then on every message is signalled.
 */
export type Pedidas = { lista: boolean; hilo: string | null };

type Mensaje = { sender_id: string; created_at: string; read_at?: string | null; delivered_at?: string | null };

/** My messages up to `hasta` were delivered, and read if `leidos`. Marks already there stay as they are. */
export function marcarHasta<T extends Mensaje>(mensajes: T[], userId: string | null, hasta: number, leidos: boolean): T[] {
  const fecha = new Date(hasta).toISOString();
  let cambio = false;
  const nuevos = mensajes.map((m) => {
    if (m.sender_id !== userId || Date.parse(m.created_at) > hasta || (m.delivered_at && (m.read_at || !leidos))) return m;
    cambio = true;
    return { ...m, delivered_at: m.delivered_at ?? fecha, read_at: m.read_at ?? (leidos ? fecha : null) };
  });
  return cambio ? nuevos : mensajes;
}

/**
 * The inbox through the site's own WebSocket (docs/infra/tiempo-real-do.md). True while it is in charge; false when the area is
 * off or the channel does not open, and then the inbox opens its Supabase channel, which reads list and thread when it joins.
 */
export function useMensajesPorCanal({ userId, hilo, leerLista, leerHilo, alMarcar, pedidasRef }: {
  userId: string | null;
  hilo: string | null;
  leerLista: () => void;
  leerHilo: (id: string) => void;
  alMarcar: (hasta: number, leidos: boolean) => void;
  /** The inbox writes here each read as it leaves. */
  pedidasRef: { current: Pedidas };
}): boolean {
  const [enRespaldo, setEnRespaldo] = useState(false);
  const encendido = userId !== null && areaEnCanal("chat");
  const abierto = useEffectEvent((c?: string) => { if (hilo && (!c || c === hilo)) leerHilo(hilo); });
  const hiloAbierto = useEffectEvent(() => hilo);
  const olvidarLista = useEffectEvent(() => { pedidasRef.current.lista = false; });
  const olvidarHilo = useEffectEvent(() => { pedidasRef.current.hilo = null; });
  const listaSiFalta = useEffectEvent(() => { if (!pedidasRef.current.lista) leerLista(); });
  const hiloSiFalta = useEffectEvent((c: string) => { if (hilo === c && pedidasRef.current.hilo !== c) leerHilo(c); });
  const marcar = useEffectEvent((c: string | undefined, hasta: number, leidos: boolean) => { if (c && c === hilo) alMarcar(hasta, leidos); });

  useEffect(() => {
    if (!encendido || !userId) return;
    let pendiente: number | null = null, juntando: number | null = null;
    // Signals come in bursts, as the Supabase changes do: one read for all of them.
    const listaPronto = (olvidar = true) => {
      if (olvidar) olvidarLista();
      if (pendiente !== null) window.clearTimeout(pendiente);
      pendiente = window.setTimeout(() => { pendiente = null; listaSiFalta(); }, 750);
    };
    const todo = (olvidar = true) => {
      listaPronto(olvidar);
      if (olvidar) olvidarHilo();
      // A conversation that opens later is read after this moment by itself.
      const c = hiloAbierto();
      if (juntando !== null) window.clearTimeout(juntando);
      juntando = window.setTimeout(() => { juntando = null; if (c) hiloSiFalta(c); }, JUNTAR_MS);
    };
    let respaldo = false, abrio = false, salio = false;
    const dejar = escucharCanal(userId, {
      senal: (s) => {
        if (s.tema !== "chat") return;
        if (s.que === "visto" || s.que === "recibido") { marcar(s.c, s.a ?? 0, s.que === "visto"); return; }
        if (s.que !== "bandeja") abierto(s.c);
        listaPronto();
      },
      alDia: () => todo(),
      estado: (estado) => {
        respaldo = estado === "respaldo";
        abrio ||= estado === "abierto";
        setEnRespaldo(respaldo);
        // Same readiness mark as the Supabase channel (data-realtime on the shell).
        if (!respaldo) window.dispatchEvent(new CustomEvent("ccr:chat-realtime", { detail: estado === "abierto" ? "SUBSCRIBED" : "CLOSED" }));
      },
    });
    // The page that has just been loaded also says that it came back. Its channel has not opened yet, and when it does everything is read again:
    // until then only what nobody asked for yet, or what failed, is asked.
    const alReanudar = () => { if (!respaldo) todo(abrio || salio); };
    const alOcultar = () => { salio ||= document.visibilityState === "hidden"; };
    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener(APP_RESUME_EVENT, alReanudar);
    const repaso = window.setInterval(() => { if (!respaldo && document.visibilityState === "visible") todo(); }, REPASO_MS);
    return () => {
      dejar();
      window.clearInterval(repaso);
      window.removeEventListener(APP_RESUME_EVENT, alReanudar);
      document.removeEventListener("visibilitychange", alOcultar);
      if (pendiente !== null) window.clearTimeout(pendiente);
      if (juntando !== null) window.clearTimeout(juntando);
    };
  }, [encendido, userId]);

  return encendido && !enRespaldo;
}

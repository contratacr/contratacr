"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { APP_RESUME_EVENT } from "@/lib/app-events";
import { areaEnCanal, escucharCanal } from "@/lib/realtime/canal";

/** A signal can be lost (the object did not answer, the area was just switched off): an open inbox is read again this often. */
const REPASO_MS = 2 * 60_000;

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
export function useMensajesPorCanal({ userId, hilo, leerLista, leerHilo, alMarcar }: {
  userId: string | null;
  hilo: string | null;
  leerLista: () => void;
  leerHilo: (id: string) => void;
  alMarcar: (hasta: number, leidos: boolean) => void;
}): boolean {
  const [enRespaldo, setEnRespaldo] = useState(false);
  const encendido = userId !== null && areaEnCanal("chat");
  const lista = useEffectEvent(leerLista);
  const abierto = useEffectEvent((c?: string) => { if (hilo && (!c || c === hilo)) leerHilo(hilo); });
  const marcar = useEffectEvent((c: string | undefined, hasta: number, leidos: boolean) => { if (c && c === hilo) alMarcar(hasta, leidos); });

  useEffect(() => {
    if (!encendido || !userId) return;
    let pendiente: number | null = null;
    // Signals come in bursts, as the Supabase changes do: one read for all of them.
    const listaPronto = () => {
      if (pendiente !== null) window.clearTimeout(pendiente);
      pendiente = window.setTimeout(() => { pendiente = null; lista(); }, 750);
    };
    const todo = () => { listaPronto(); abierto(); };
    let respaldo = false;
    const dejar = escucharCanal(userId, {
      senal: (s) => {
        if (s.tema !== "chat") return;
        if (s.que === "visto" || s.que === "recibido") { marcar(s.c, s.a ?? 0, s.que === "visto"); return; }
        if (s.que !== "bandeja") abierto(s.c);
        listaPronto();
      },
      alDia: todo,
      estado: (estado) => {
        respaldo = estado === "respaldo";
        setEnRespaldo(respaldo);
        // Same readiness mark as the Supabase channel (data-realtime on the shell).
        if (!respaldo) window.dispatchEvent(new CustomEvent("ccr:chat-realtime", { detail: estado === "abierto" ? "SUBSCRIBED" : "CLOSED" }));
      },
    });
    const alReanudar = () => { if (!respaldo) todo(); };
    window.addEventListener(APP_RESUME_EVENT, alReanudar);
    const repaso = window.setInterval(() => { if (!respaldo && document.visibilityState === "visible") todo(); }, REPASO_MS);
    return () => {
      dejar();
      window.clearInterval(repaso);
      window.removeEventListener(APP_RESUME_EVENT, alReanudar);
      if (pendiente !== null) window.clearTimeout(pendiente);
    };
  }, [encendido, userId]);

  return encendido && !enRespaldo;
}

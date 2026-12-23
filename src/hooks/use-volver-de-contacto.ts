"use client";

import { useEffect, useState } from "react";

/** Menos que esto fuera de la página es un toque sin querer: no se intentó contactar a nadie. */
const FUERA_MS = 3_000;
/** El aviso se quita solo. */
const VISIBLE_MS = 30_000;

/**
 * «¿Quiere comparar más opciones?» al volver de WhatsApp, de una llamada o de un sitio web. Sale una vez por visita y solo si la
 * persona de verdad salió de la página un rato (dueño, 2026-12-23: salía de más y tapaba la ficha).
 * Si salió a WhatsApp se guarda el enlace, con su mensaje: a veces WhatsApp se abre sin conexión («Couldn't look up phone number»)
 * y no llega al chat; así se vuelve a abrir sin llenar la cotización otra vez.
 * `escuchar` avisa cuando se abre un contacto; devuelve cómo dejar de escuchar. Debe ser estable.
 */
export function useVolverDeContacto(escuchar: (alAbrir: (whatsapp?: string) => void) => () => void) {
  const [visible, setVisible] = useState(false);
  const [whatsapp, setWhatsapp] = useState<string | undefined>();
  useEffect(() => {
    let abrio = false, yaSalio = false, salida = 0;
    const alCambiar = () => {
      if (document.visibilityState === "hidden") { if (abrio && !salida) salida = Date.now(); return; }
      if (!salida || yaSalio) return;
      const fuera = Date.now() - salida;
      salida = 0;
      if (fuera < FUERA_MS) return;
      yaSalio = true;
      setVisible(true);
    };
    const soltar = escuchar((enlace) => { abrio = true; setWhatsapp(enlace); });
    document.addEventListener("visibilitychange", alCambiar);
    return () => { soltar(); document.removeEventListener("visibilitychange", alCambiar); };
  }, [escuchar]);
  useEffect(() => {
    if (!visible) return;
    const quitar = window.setTimeout(() => setVisible(false), VISIBLE_MS);
    return () => window.clearTimeout(quitar);
  }, [visible]);
  return { visible, whatsapp, cerrar: () => setVisible(false) };
}

/** Avisa que se abrió WhatsApp (`href`: el enlace completo, con su mensaje). */
export function avisarWhatsappAbierto(href: string) {
  window.dispatchEvent(new CustomEvent("ccr:whatsapp-abierto", { detail: { href } }));
}

/** Solo enlaces de WhatsApp: el evento lo puede lanzar cualquier parte de la página. */
export function enlaceDeWhatsapp(href: unknown): string | undefined {
  return typeof href === "string" && /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//.test(href) ? href : undefined;
}

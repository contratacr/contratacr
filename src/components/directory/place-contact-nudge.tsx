"use client";

import { useEffect, useRef, useState } from "react";
import { activityOfElement } from "@/lib/directory/place-activity";
import { AvisoNoLogroContactar } from "@/components/professionals/aviso-no-logro-contactar";

// «¿No logró contactar al negocio?» (2026-12-16): la misma idea que en la ficha
// del profesional. Tras tocar WhatsApp, Llamar o el sitio web de un negocio,
// al volver a la página se ofrece publicar una solicitud. Una vez por visita.
// El botón no preselecciona servicio: no hay un mapa fiable de sección del
// directorio a categoría de solicitud (los enlaces de service-business-sections
// son de varios a uno y apuntan a categorías que no aceptan solicitudes).
// Reconoce los botones con los mismos data-* que cuenta PlaceActivityBeacon.
const CONTACTOS = new Set(["whatsapp", "call", "website"]);

export function PlaceContactNudge() {
  const [visible, setVisible] = useState(false);
  const yaSalio = useRef(false);
  useEffect(() => {
    let abrio = false;
    const alTocar = (e: MouseEvent) => {
      const m = activityOfElement(e.target instanceof Element ? e.target : null);
      if (m && CONTACTOS.has(m)) abrio = true;
    };
    const alVolver = () => {
      if (!abrio || yaSalio.current || document.visibilityState !== "visible") return;
      yaSalio.current = true;
      setVisible(true);
    };
    document.addEventListener("click", alTocar, true);
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    return () => {
      document.removeEventListener("click", alTocar, true);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, []);
  if (!visible) return null;
  return <AvisoNoLogroContactar contexto="negocio" href="/publicar-solicitud" onCerrar={() => setVisible(false)} />;
}

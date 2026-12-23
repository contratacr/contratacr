"use client";

import { activityOfElement } from "@/lib/directory/place-activity";
import { AvisoNoLogroContactar } from "@/components/professionals/aviso-no-logro-contactar";
import { enlaceDeWhatsapp, useVolverDeContacto } from "@/hooks/use-volver-de-contacto";

// La misma franja que en la ficha del profesional, tras tocar WhatsApp, Llamar o el sitio web de un negocio.
// El enlace no preselecciona servicio: no hay un mapa fiable de sección del
// directorio a categoría de solicitud (los enlaces de service-business-sections
// son de varios a uno y apuntan a categorías que no aceptan solicitudes).
// Reconoce los botones con los mismos data-* que cuenta PlaceActivityBeacon.
const CONTACTOS = new Set(["whatsapp", "call", "website"]);

function escuchar(alAbrir: (whatsapp?: string) => void) {
  const alTocar = (e: MouseEvent) => {
    const tocado = e.target instanceof Element ? e.target : null;
    const m = activityOfElement(tocado);
    if (m && CONTACTOS.has(m)) alAbrir(enlaceDeWhatsapp(tocado?.closest("a")?.href));
  };
  document.addEventListener("click", alTocar, true);
  return () => document.removeEventListener("click", alTocar, true);
}

export function PlaceContactNudge() {
  const { visible, whatsapp, cerrar } = useVolverDeContacto(escuchar);
  if (!visible) return null;
  return <AvisoNoLogroContactar href="/publicar-solicitud" whatsapp={whatsapp} onCerrar={cerrar} />;
}

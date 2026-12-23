"use client";

import { useEffect, useLayoutEffect } from "react";
import { useRouter } from "@/i18n/navigation";
import { useNativeApp } from "@/hooks/use-native-app";
import { hayPantallaAnterior, volverHastaSalir } from "@/lib/volver-por-historial";
import { confirmarSalidaSinGuardar } from "@/lib/confirmar-salida";

// Destinos personales de la app (Mensajes, Notificaciones, Soporte, Ayuda…):
// la barra dice dónde estás y ofrece volver, en vez de repetir la marca.
//
// En la web esas páginas conservan el navbar del sitio, salvo que se pida
// `tambienEnLaWeb`: entonces la barra del teléfono también toma el título, que
// es como se ven Ofertas y Empleos —menú, marca y el nombre de la pantalla— y
// así la pantalla no dibuja un segundo encabezado debajo del primero.
export function SectionHeaderTitle({
  title,
  fallbackHref = "/",
  raiz = false,
  menu = false,
  tambienEnLaWeb = false,
  centrado = false,
  alVolver,
  volverSiempreA = false,
}: {
  title: string;
  fallbackHref?: string;
  // Acción general de la pantalla, a la derecha de la barra.
  menu?: boolean;
  // Índice propio (Mensajes): ☰ + marca + nombre, como Ofertas y Empleos.
  raiz?: boolean;
  // La barra del teléfono también toma el título en la web.
  tambienEnLaWeb?: boolean;
  // Ficha de detalle (lugar): título centrado de verdad entre la flecha y el
  // hueco de la derecha (solo en la web; la app no cambia).
  centrado?: boolean;
  // Una vista DENTRO de la pantalla (Archivados en Mensajes): la flecha vuelve
  // a la pantalla, no a la anterior del historial.
  alVolver?: () => void;
  // La flecha va SIEMPRE a `fallbackHref`, sin mirar el historial (Reclamar
  // negocio: detrás pueden quedar las pantallas del registro, que rebotan).
  volverSiempreA?: boolean;
}) {
  const nativeApp = useNativeApp();
  const publica = nativeApp || tambienEnLaWeb;
  const router = useRouter();

  // De capa: la barra cambia en el MISMO cuadro que la pantalla (al volver se
  // veía un cuadro con el «← título» de la pantalla que se iba).
  useLayoutEffect(() => {
    if (!publica) return;
    const global = window as unknown as {
      __ccrSectionHeader?: string | null;
      __ccrSectionActive?: boolean;
      __ccrSectionRoot?: boolean;
      __ccrSectionShare?: boolean;
      __ccrSectionMenu?: boolean;
      __ccrSectionCentrado?: boolean;
    };
    global.__ccrSectionHeader = title;
    global.__ccrSectionActive = true;
    global.__ccrSectionRoot = raiz;
    global.__ccrSectionShare = false;
    global.__ccrSectionMenu = menu;
    global.__ccrSectionCentrado = centrado;
    window.dispatchEvent(new CustomEvent("ccr:section-header", { detail: { title, root: raiz, menu, centrado } }));
    return () => {
      global.__ccrSectionHeader = null;
      global.__ccrSectionActive = false;
      global.__ccrSectionRoot = false;
      global.__ccrSectionMenu = false;
      global.__ccrSectionCentrado = false;
      window.dispatchEvent(new CustomEvent("ccr:section-header", { detail: null }));
    };
  }, [centrado, menu, publica, raiz, title]);

  useEffect(() => {
    if (!publica) return;
    // Con cambios sin guardar en la pantalla, la flecha pregunta antes (sin ellos, sigue de una).
    const volver = () => confirmarSalidaSinGuardar(() => {
      // Back to the previous SCREEN of the app (entries inside this screen —#fotos, the big map— are skipped); opened
      // directly (no in-app screen behind), the arrow goes to `fallbackHref` instead of leaving the site or staying.
      if (alVolver) alVolver();
      else if (!volverSiempreA && hayPantallaAnterior()) volverHastaSalir();
      else router.push(fallbackHref);
    });
    window.addEventListener("ccr:section-back", volver);
    return () => window.removeEventListener("ccr:section-back", volver);
  }, [alVolver, fallbackHref, publica, router, volverSiempreA]);

  return null;
}

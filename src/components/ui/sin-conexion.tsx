"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { useTranslations } from "next-intl";

/** Un corte más corto que esto no se anuncia. */
const ESPERA_MS = 1_500;

/**
 * SIN INTERNET (dueño, 2026-12-23), como en las apps conocidas: lo que ya estaba en pantalla se queda, una franja pequeña lo dice
 * y la app sigue intentando sola. Nunca una pantalla completa con un botón. `fallo`: una consulta no pudo salir aunque el teléfono
 * diga que hay red (Wi-Fi sin internet).
 */
export function SinConexion({ fallo = false }: { fallo?: boolean }) {
  const t = useTranslations("sessionRecovery");
  const [sinRed, setSinRed] = useState(false);
  useEffect(() => {
    let espera = 0;
    const medir = () => {
      window.clearTimeout(espera);
      if (navigator.onLine) setSinRed(false);
      else espera = window.setTimeout(() => setSinRed(true), ESPERA_MS);
    };
    medir();
    window.addEventListener("online", medir);
    window.addEventListener("offline", medir);
    return () => { window.clearTimeout(espera); window.removeEventListener("online", medir); window.removeEventListener("offline", medir); };
  }, []);
  if (!sinRed && !fallo) return null;
  return (
    <div role="status" data-sin-conexion="" className="pointer-events-none fixed inset-x-0 z-[1390] flex justify-center px-4"
      style={{ bottom: "calc(max(var(--ccr-native-live-bottom-nav-height, 0px), max(env(safe-area-inset-bottom), 1rem)) + 12px)" }}>
      <span className="inline-flex max-w-[92vw] items-center gap-2 rounded-full bg-[#162543] px-4 py-2 text-[13px] font-semibold text-white shadow-lg">
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden />{t("offlineStrip")}
      </span>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Activity, Clock } from "lucide-react";
import type { EnVivo, VentanaEnVivo } from "@/lib/en-vivo/contador";

const CADA_MS = 30_000;

function detalle(dato: EnVivo, ventana: VentanaEnVivo | null): string {
  if (!dato.disponible || !ventana) return "Dato no disponible por ahora";
  const desde = dato.contandoDesde && new Date(dato.contandoDesde).toLocaleTimeString("es-CR", { timeZone: "America/Costa_Rica", hour: "numeric", minute: "2-digit" });
  // The counter restarted less than one window ago: what it shows is a minimum, or still nothing.
  if (ventana.total === null) return `Aún sin dato: contando desde las ${desde}`;
  const partes = `${ventana.telefono} en teléfono · ${ventana.computadora} en computadora`;
  return ventana.completa ? partes : `${partes} · contando desde las ${desde}`;
}

function Conteo({ icon: Icon, label, color, dato, ventana }: { icon: typeof Clock; label: string; color: string; dato: EnVivo; ventana: VentanaEnVivo | null }) {
  return (
    <div className="rounded-2xl border border-[#e5e7eb] bg-white p-4">
      <div className="flex items-center gap-2 text-[#64748b]">
        <Icon className="h-4 w-4" style={{ color }} />
        <span className="text-xs font-medium">{label}</span>
      </div>
      <p className="mt-2 text-3xl font-bold leading-none text-[#0f172a] tabular-nums">{ventana?.total == null ? "—" : ventana.total.toLocaleString("es-CR")}</p>
      <p className="mt-1.5 text-[11px] text-[#94a3b8]">{detalle(dato, ventana)}</p>
    </div>
  );
}

/** How many people are using the site now (docs/infra/prod-worker-split.md, "Contador en vivo"). The first value comes with the page, so nothing
 *  loads or moves; then it is read again every 30 s, only while the tab is visible. */
export function AdminLiveCount({ inicial }: { inicial: EnVivo }) {
  const [dato, setDato] = useState(inicial);
  useEffect(() => {
    let vivo = true;
    let ultima = Date.now();
    const revisar = () => {
      if (document.visibilityState !== "visible") return;
      ultima = Date.now();
      fetch("/api/admin/en-vivo", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<EnVivo>) : { disponible: false as const }))
        .catch(() => ({ disponible: false as const }))
        .then((nuevo) => { if (vivo) setDato(nuevo); });
    };
    const alVolver = () => { if (Date.now() - ultima >= CADA_MS) revisar(); };
    const reloj = setInterval(revisar, CADA_MS);
    document.addEventListener("visibilitychange", alVolver);
    return () => { vivo = false; clearInterval(reloj); document.removeEventListener("visibilitychange", alVolver); };
  }, []);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="admin-en-vivo">
      <Conteo icon={Activity} label="Usando la app ahora (últimos 5 minutos)" color="#16a34a" dato={dato} ventana={dato.disponible ? dato.ultimos5 : null} />
      <Conteo icon={Clock} label="Últimos 30 minutos" color="#008ce0" dato={dato} ventana={dato.disponible ? dato.ultimos30 : null} />
    </div>
  );
}

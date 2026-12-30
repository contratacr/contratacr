"use client";
import { useEffect, useLayoutEffect, useState } from "react";
import { CalendarCheck } from "lucide-react";
import { useLocale } from "next-intl";
import { PanelEmptyState, PanelListSkeleton } from "@/components/ui/content-loading";
import { MyListsTabs, type ListSuggestion } from "@/components/directory/my-lists-tabs";
import { MyReservationsList } from "@/components/directory/my-reservations-list";
import { SavedListingsSection } from "@/components/directory/saved-listings-section";
import type { SavedList } from "@/lib/directory/place-features";
import type { MyReservationRow } from "@/lib/directory/my-reservations";

// Directory pages of the signed-in person that live inside «Mi panel» (owner, 2026-11-27; directory on only):
// «Mis listas» (Guardados → ?tab=saved&vista=listas) and «Mis reservas» (?tab=mis_reservas). Same content as the old
// /listas and /mis-reservas pages, which now redirect here when there is a session.
type Carga<T> = { estado: "cargando" } | { estado: "error" } | { estado: "listo"; datos: T };

function useCarga<T>(url: string, leer: (j: unknown) => T | null): Carga<T> {
  const [carga, setCarga] = useState<Carga<T>>({ estado: "cargando" });
  useEffect(() => {
    let vivo = true;
    fetch(url, { cache: "no-store" })
      .then(async (r) => { const datos = r.ok ? leer(await r.json().catch(() => null)) : null; if (vivo) setCarga(datos ? { estado: "listo", datos } : { estado: "error" }); })
      .catch(() => { if (vivo) setCarga({ estado: "error" }); });
    return () => { vivo = false; };
    // `leer` is a pure parser; the address alone decides the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  return carga;
}

export function PanelMisListas() {
  const locale = useLocale();
  const en = locale === "en";
  const carga = useCarga(`/api/listas?sugerencias=${en ? "en" : "es"}`, (j) => {
    const v = j as { items?: SavedList[]; suggestions?: ListSuggestion[] } | null;
    return Array.isArray(v?.items) ? { items: v.items, suggestions: Array.isArray(v.suggestions) ? v.suggestions : [] } : null;
  });
  if (carga.estado === "cargando") return <PanelListSkeleton rows={3} withTabs />;
  if (carga.estado === "error") return <p role="alert" className="p-4">{en ? "Could not load your lists. Please reload." : "No se pudieron cargar sus listas. Recargue la página."}</p>;
  return (
    <div data-lists-page data-panel-lists className="text-[#162543]">
      <MyListsTabs locale={locale} initial={carga.datos.items} origin={window.location.origin} suggestions={carga.datos.suggestions} embedded />
      <SavedListingsSection locale={locale} />
    </div>
  );
}

const EXPLICACION_RESERVAS = {
  es: "Reservas de mesa y listas de espera que hizo en restaurantes de ContrataCR.",
  en: "Table reservations and waitlist entries you made at restaurants on ContrataCR.",
};

export function PanelMisReservas() {
  const locale = useLocale();
  const en = locale === "en";
  const carga = useCarga(`/api/mis-reservas?locale=${en ? "en" : "es"}`, (j) => {
    const v = j as { items?: MyReservationRow[] } | null;
    return Array.isArray(v?.items) ? v.items : null;
  });
  // Sin reservas (un enlace viejo a ?tab=mis_reservas): el vacío del app con la
  // frase que dice para qué es, no un «Todavía no tiene reservas» suelto.
  if (carga.estado === "listo" && carga.datos.length === 0) {
    return (
      <div data-my-reservations data-panel-reservations data-my-reservations-empty className="text-[#162543]">
        <PanelEmptyState icon={CalendarCheck} title={en ? "You have no reservations yet" : "Todavía no tiene reservas"} description={en ? EXPLICACION_RESERVAS.en : EXPLICACION_RESERVAS.es} />
      </div>
    );
  }
  return (
    <div data-my-reservations data-panel-reservations className="space-y-4 text-[#162543]">
      <p className="text-[15px] text-slate-700">{en ? EXPLICACION_RESERVAS.en : EXPLICACION_RESERVAS.es}</p>
      {carga.estado === "cargando" ? <PanelListSkeleton rows={2} /> : <MyReservationsList rows={carga.estado === "listo" ? carga.datos : null} failed={carga.estado === "error"} en={en} />}
    </div>
  );
}

const claveReservas = (userId: string) => `ccr:tiene-reservas:${userId}`;
/** Whether the account has any reservation, saved for the row «Mis reservas» (also asked while signing in, warm-panel.ts). */
export async function warmTieneReservas(userId: string): Promise<boolean | null> {
  const r = await fetch("/api/mis-reservas?locale=es", { cache: "no-store" });
  const j = r.ok ? ((await r.json().catch(() => null)) as { items?: unknown[] } | null) : null;
  if (!Array.isArray(j?.items)) return null;
  const si = j.items.length > 0;
  try { window.localStorage.setItem(claveReservas(userId), si ? "1" : "0"); } catch { /* sin almacenamiento */ }
  return si;
}

/**
 * ¿Tiene esta cuenta alguna reserva o lista de espera? «Mis reservas» solo sale
 * en el menú del panel cuando sí (Isaac, 2026-12-11: vacía no se entendía para
 * qué era). La respuesta se guarda en el navegador y se lee antes de pintar, así
 * que la fila no aparece y desaparece en cada visita; la consulta se repite
 * detrás para la próxima vez y solo cambia algo si la cuenta cambió.
 */
export function useTieneReservas(userId: string | null | undefined, activo: boolean): boolean {
  const [tiene, setTiene] = useState(false);
  const clave = userId ? claveReservas(userId) : null;
  useLayoutEffect(() => {
    if (!clave) return;
    try { setTiene(window.localStorage.getItem(clave) === "1"); } catch { /* sin almacenamiento */ }
  }, [clave]);
  useEffect(() => {
    if (!userId || !activo) return;
    let vivo = true;
    warmTieneReservas(userId).then((si) => { if (vivo && si !== null) setTiene(si); }).catch(() => {});
    return () => { vivo = false; };
  }, [userId, activo]);
  return tiene;
}


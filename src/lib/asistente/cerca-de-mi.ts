import { getCantonsByProvince, haversineKm, nombreDeLugar, PROVINCES } from "@/lib/data/cr-geography";
import { areaView } from "@/lib/maps/cr-area-centers";

// «Cerca de mí» in the assistant. The phone's position never leaves the phone: here it becomes a canton («Escazú, San José»)
// and only that name is sent.
const plano = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const CERCA = /\b(cerca de (mi|aqui|donde estoy|mi casa|mi ubicacion)|por aqui|near me|near here|close to me|around here)\b/;
export const pideCercania = (texto: string) => CERCA.test(plano(texto));
/** The question asks for the place: its answers are the provinces, as text or as the buttons of a guided conversation. */
export const preguntaPorZona = (chips: readonly unknown[] | undefined) => !!chips && ["Alajuela", "Heredia", "Limón"].every((p) => chips.some((c) => (typeof c === "string" ? c : (c as { label?: unknown } | null)?.label) === p));

/** The canton of a point: the nearest centre, measured against the size of each canton whose box holds the point. */
export function cantonDelPunto(lat: number, lng: number): string | null {
  let mejor: { nombre: string; puntaje: number } | null = null;
  for (const provincia of PROVINCES) for (const canton of getCantonsByProvince(provincia.id)) {
    const area = areaView(`canton:${canton.id}`);
    if (!area) continue;
    const [oeste, sur, este, norte] = area.bbox;
    if (lng < oeste || lng > este || lat < sur || lat > norte) continue;
    const puntaje = haversineKm(lat, lng, area.center[1], area.center[0]) / Math.max(1, haversineKm(sur, oeste, norte, este));
    if (!mejor || puntaje < mejor.puntaje) mejor = { nombre: nombreDeLugar(canton, provincia), puntaje };
  }
  return mejor?.nombre ?? null;
}

export type Ubicacion = { lugar: string } | { falla: "permiso" | "fuera" | "sin-senal" };
export function ubicarme(): Promise<Ubicacion> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({ falla: "sin-senal" });
    navigator.geolocation.getCurrentPosition(
      (p) => { const lugar = cantonDelPunto(p.coords.latitude, p.coords.longitude); resolve(lugar ? { lugar } : { falla: "fuera" }); },
      (e) => resolve({ falla: e.code === 1 ? "permiso" : "sin-senal" }),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  });
}

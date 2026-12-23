"use client";

import { createClient } from "@/lib/supabase/client";
import { prepararTiempoReal } from "@/lib/supabase/realtime-auth";

/** La campana avisa cuando abre o cierra su lista, para que el aviso flotante no quede encima. */
export const NOTIFICATION_BELL_EVENT = "contratacr:notification-bell";

export type Aviso = {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  created_at: string;
  data?: Record<string, unknown> | null;
};

/**
 * Un solo canal de avisos por persona, y una sola consulta a la vez.
 *
 * La campana se dibuja dos veces —la del escritorio y la del teléfono viven en
 * la misma barra— y cada copia abría su propio canal de tiempo real y repetía
 * la consulta en cada evento: dos canales y cuatro lecturas por cada aviso.
 * Aquí viven ambas cosas una sola vez y las campanas se cuelgan; la última en
 * irse cierra el canal.
 *
 * Presupuesto de disco (2026-11-30, docs/infra/supabase-io-budget.md 2.7): el canal solo está abierto mientras la
 * pestaña se ve. Al ocultarse se cierra; al volver se abre de nuevo y avisa «resync» para que cada campana vuelva a
 * pedir sus avisos una vez (lo que llegó mientras tanto no se pierde).
 */

type Cambio =
  | { tipo: "insert"; aviso: Aviso }
  | { tipo: "update"; aviso: Aviso }
  | { tipo: "delete"; id: string }
  | { tipo: "resync" };

type Suscripcion = {
  oyentes: Set<(cambio: Cambio) => void>;
  cerrar: () => void;
};

const suscripciones = new Map<string, Suscripcion>();
const enVuelo = new Map<string, Promise<Aviso[] | null>>();

export function suscribirseAAvisos(userId: string, alCambiar: (cambio: Cambio) => void) {
  let suscripcion = suscripciones.get(userId);
  if (!suscripcion) {
    const oyentes = new Set<(cambio: Cambio) => void>();
    const supabase = createClient();
    const avisar = (cambio: Cambio) => { for (const oyente of oyentes) oyente(cambio); };
    let canal: ReturnType<typeof supabase.channel> | null = null;
    let abriendo = false;
    const abrir = () => {
      if (canal || abriendo) return;
      abriendo = true;
      void prepararTiempoReal(supabase, userId).then((listo) => {
        abriendo = false;
        if (!listo || canal || !visible() || suscripciones.get(userId) !== suscripcion) return;
        canal = crearCanal();
      });
    };
    const crearCanal = () => supabase
        .channel(`notifications-${userId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
          (payload) => avisar({ tipo: "insert", aviso: payload.new as Aviso }))
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
          (payload) => avisar({ tipo: "update", aviso: payload.new as Aviso }))
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
          (payload) => avisar({ tipo: "delete", id: (payload.old as { id: string }).id }))
        .subscribe();
    const cerrarCanal = () => { if (canal) { void supabase.removeChannel(canal); canal = null; } };
    const visible = () => typeof document === "undefined" || document.visibilityState !== "hidden";
    const alCambiarVisibilidad = () => {
      if (!visible()) { cerrarCanal(); return; }
      if (!canal) { abrir(); avisar({ tipo: "resync" }); }
    };
    if (visible()) abrir();
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", alCambiarVisibilidad);
    suscripcion = { oyentes, cerrar: () => {
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      cerrarCanal();
    } };
    suscripciones.set(userId, suscripcion);
  }
  suscripcion.oyentes.add(alCambiar);
  return () => {
    const actual = suscripciones.get(userId);
    if (!actual) return;
    actual.oyentes.delete(alCambiar);
    if (actual.oyentes.size === 0) {
      actual.cerrar();
      suscripciones.delete(userId);
    }
  };
}

/**
 * Una consulta hecha antes de que el SDK lea la sesión de las cookies sale como anónima y, con RLS, devuelve una
 * lista vacía sin error: la campana guardaba [] en el caché y el globo bajaba a 0 aunque hubiera avisos sin leer
 * (2026-12-17). Igual que el tiempo real (realtime-auth.ts): primero la sesión de ESA cuenta, si no, no se pregunta.
 */
async function conSesion(userId: string): Promise<ReturnType<typeof createClient> | null> {
  const supabase = createClient();
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id === userId ? supabase : null;
  } catch {
    return null;
  }
}

/** Los últimos 20 avisos (null si no se pudo preguntar con la sesión). Dos campanas pidiendo a la vez comparten la lectura. */
export function pedirAvisos(userId: string): Promise<Aviso[] | null> {
  const pendiente = enVuelo.get(userId);
  if (pendiente) return pendiente;
  const promesa = conSesion(userId).then(async (supabase) => {
    if (!supabase) return null;
    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", userId)
      // Los mensajes del chat van en el icono de Mensajes, no en la campana.
      .neq("type", "direct_message")
      .order("created_at", { ascending: false })
      .limit(20);
    return error ? null : ((data ?? []) as Aviso[]);
  }).catch(() => null).finally(() => { enVuelo.delete(userId); });
  enVuelo.set(userId, promesa);
  return promesa;
}

/** Cuántos hay sin leer cuando la página de 20 vino llena. */
export function pedirTotalSinLeer(userId: string): Promise<number | null> {
  return conSesion(userId).then((supabase) => supabase && supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("read", false)
    .neq("type", "direct_message")
    .then(({ count, error }) => (!error && typeof count === "number" ? count : null), () => null));
}

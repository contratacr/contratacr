"use client";

import { useEffect, useState } from "react";
import { ownRequest } from "@/lib/session/own-fetch";
import { actorKey, createActorPhotos, idsOfKey } from "@/lib/notifications/actor-photos-store";

// Las fotos ya resueltas viven fuera del componente y en el navegador: al volver
// a Notificaciones las filas se pintan con la foto desde el primer cuadro, en vez
// de mostrar el icono y cambiarlo un segundo después. Solo se consulta lo nuevo.
const CLAVE_ALMACEN = "ccr:notification-actor-photos";
let cargadoDelAlmacen = false;

const almacen = createActorPhotos({
  request: async (ids) => (await ownRequest<{ photos: Record<string, string> }>("/api/me/actor-photos", { method: "POST", body: ids })).data?.photos ?? null,
  save: (fotos) => {
    try {
      // Se guardan las últimas 200: son ids cortos y urls, no crece sin control.
      window.localStorage.setItem(CLAVE_ALMACEN, JSON.stringify(Object.fromEntries(Object.entries(fotos).slice(-200))));
    } catch {
      // Sin espacio de almacenamiento, el caché en memoria sigue sirviendo.
    }
  },
});

function leerAlmacen(): void {
  if (cargadoDelAlmacen || typeof window === "undefined") return;
  cargadoDelAlmacen = true;
  try {
    const crudo = window.localStorage.getItem(CLAVE_ALMACEN);
    if (crudo) almacen.remember(Object.fromEntries(Object.entries(JSON.parse(crudo) as Record<string, unknown>).filter((fila): fila is [string, string] => typeof fila[1] === "string")));
  } catch {
    // El caché es una comodidad: sin él solo se vuelve a consultar.
  }
}

// La notificación no guarda al autor, pero deja rastros para llegar a él: el
// profesional de una publicación, la propuesta que apunta a su profesional, o
// el perfil de quien empezó a seguirte. Se resuelve por lotes, nunca por fila.
type ConDatos = { data?: Record<string, unknown> | null };

export function notificationActorInitials(item: ConDatos): string | null {
  const datos = item.data ?? {};
  const nombre = [datos.actor_name, datos.client_name, datos.sender_name]
    .find((value): value is string => typeof value === "string" && value.trim().length > 0);
  if (!nombre) return null;
  return nombre.trim().split(/\s+/u).slice(0, 2).map((parte) => Array.from(parte)[0]?.toLocaleUpperCase("es-CR") ?? "").join("");
}

export function useActorPhotos(items: ConDatos[]) {
  leerAlmacen();
  const [fotos, setFotos] = useState(almacen.current);
  // Text, not the list: the bell passes a new list on every render.
  const clave = actorKey(items);

  useEffect(() => {
    const pintar = () => setFotos(almacen.current());
    pintar();
    return almacen.subscribe(pintar);
  }, []);
  useEffect(() => { almacen.ask(idsOfKey(clave)); }, [clave]);

  return (item: ConDatos) => {
    const datos = (item.data ?? {}) as Record<string, unknown>;
    for (const clave of [datos.actor_profile_id, datos.professional_id, datos.proposal_id, datos.follower_id]) {
      if (typeof clave === "string" && fotos[clave]) return fotos[clave];
    }
    return null;
  };
}

"use client";

import { useEffect, useState } from "react";
import { ownRequest } from "@/lib/session/own-fetch";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Las fotos ya resueltas viven fuera del componente y en el navegador: al volver
// a Notificaciones las filas se pintan con la foto desde el primer cuadro, en vez
// de mostrar el icono y cambiarlo un segundo después. Solo se consulta lo nuevo.
const CLAVE_ALMACEN = "ccr:notification-actor-photos";
const cacheFotos = new Map<string, string>();
let cargadoDelAlmacen = false;

function leerAlmacen(): void {
  if (cargadoDelAlmacen || typeof window === "undefined") return;
  cargadoDelAlmacen = true;
  try {
    const crudo = window.localStorage.getItem(CLAVE_ALMACEN);
    if (!crudo) return;
    for (const [id, url] of Object.entries(JSON.parse(crudo) as Record<string, string>)) {
      if (typeof url === "string") cacheFotos.set(id, url);
    }
  } catch {
    // El caché es una comodidad: sin él solo se vuelve a consultar.
  }
}

function guardarAlmacen(): void {
  if (typeof window === "undefined") return;
  try {
    // Se guardan las últimas 200: son ids cortos y urls, no crece sin control.
    const recientes = [...cacheFotos.entries()].slice(-200);
    window.localStorage.setItem(CLAVE_ALMACEN, JSON.stringify(Object.fromEntries(recientes)));
  } catch {
    // Sin espacio de almacenamiento, el caché en memoria sigue sirviendo.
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
  const [fotos, setFotos] = useState<Record<string, string>>(() => Object.fromEntries(cacheFotos));

  useEffect(() => {
    const idsProfesional = new Set<string>();
    const idsPropuesta = new Set<string>();
    const idsPerfil = new Set<string>();
    for (const item of items) {
      const datos = (item.data ?? {}) as Record<string, unknown>;
      // Lo ya conocido no se vuelve a pedir.
      if (typeof datos.actor_profile_id === "string" && !cacheFotos.has(datos.actor_profile_id)) idsPerfil.add(datos.actor_profile_id);
      if (typeof datos.professional_id === "string" && !cacheFotos.has(datos.professional_id)) idsProfesional.add(datos.professional_id);
      if (typeof datos.proposal_id === "string" && !cacheFotos.has(datos.proposal_id)) idsPropuesta.add(datos.proposal_id);
      if (typeof datos.follower_id === "string" && !cacheFotos.has(datos.follower_id)) idsPerfil.add(datos.follower_id);
    }
    if (idsProfesional.size === 0 && idsPropuesta.size === 0 && idsPerfil.size === 0) return;

    let cancelado = false;
    void (async () => {
      // One malformed value in a notice must not leave the others without their photo.
      const primeros = (ids: Set<string>) => [...ids].filter((id) => UUID.test(id)).slice(0, 200);
      const { data } = await ownRequest<{ photos: Record<string, string> }>("/api/me/actor-photos", {
        method: "POST", body: { proposals: primeros(idsPropuesta), professionals: primeros(idsProfesional), profiles: primeros(idsPerfil) },
      });
      if (!data || cancelado) return;
      for (const [id, url] of Object.entries(data.photos)) cacheFotos.set(id, url);
      guardarAlmacen();
      setFotos((previas) => ({ ...previas, ...data.photos }));
    })();

    return () => {
      cancelado = true;
    };
  }, [items]);

  return (item: ConDatos) => {
    const datos = (item.data ?? {}) as Record<string, unknown>;
    for (const clave of [datos.actor_profile_id, datos.professional_id, datos.proposal_id, datos.follower_id]) {
      if (typeof clave === "string" && fotos[clave]) return fotos[clave];
    }
    return null;
  };
}
